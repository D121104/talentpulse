import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { FindOptionsWhere, IsNull, Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import {
  EVIDENCE_MATCH_SCORING_VERSION,
  READABLE_MATCH_SCORING_VERSIONS,
  CURRENT_SKILL_NORMALIZATION_VERSION,
  hasCurrentMatchingVersions,
} from './matching-versions';
import {
  ELIGIBLE_AI_MATCH_APPLICATION_STATUSES,
  isEligibleAiMatchApplicationStatus,
  persistedEvidenceAssessment,
} from './hr-matching-analysis';
import { Application } from 'src/applications/entities/application.entity';
import { Job } from 'src/jobs/entities/job.entity';
import { Company } from 'src/companies/entities/company.entity';
import { UserCV } from 'src/usercvs/entities/usercv.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import {
  buildOnlineCvText,
  onlineCvContentHash,
  onlineCvContentVersion,
} from 'src/online-cvs/online-cv-snapshot.utils';
import { CVParseStatus } from 'src/usercvs/cv-parse-status';
import { getJobSourceVersion } from 'src/job-indexing/job-indexing.normalization';
import { areQueueWorkersEnabled } from 'src/config/runtime-flags';
import {
  CVMatchResult,
  CVProcessingStatus,
} from './entities/cv-match-result.entity';
import {
  CVProcessingJobData,
  consentIdempotencyKey,
  hasAutomaticMatchingEntitlement,
} from './cv-processing.processor';

const retryOptions = {
  attempts: 3,
  backoff: { type: 'exponential' as const, delay: 5000 },
};

@Injectable()
export class CVProcessingService {
  private readonly logger = new Logger(CVProcessingService.name);

  constructor(
    @InjectRepository(CVMatchResult)
    private readonly cvMatchResultRepo: Repository<CVMatchResult>,
    @InjectQueue('cv-processing')
    private readonly cvProcessingQueue: Queue,
  ) {}

  async enqueueEligibleApplication(applicationId: string): Promise<void> {
    const manager = this.cvMatchResultRepo.manager;
    const application = await manager
      .getRepository(Application)
      .findOne({ where: { _id: applicationId } });
    if (
      !application ||
      application.isDeleted ||
      application.deletedAt ||
      !isEligibleAiMatchApplicationStatus(application.status) ||
      !application.aiRankingConsentGranted ||
      !application.aiRankingConsentVersion ||
      !application.aiRankingConsentPolicyHash ||
      !application.aiRankingConsentAt
    )
      return;

    const job = await manager
      .getRepository(Job)
      .findOne({ where: { _id: application.jobId } });
    if (
      !job ||
      job.isDeleted ||
      job.deletedAt ||
      !job.company?._id ||
      application.companyId !== job.company._id
    )
      return;

    let cvId: string | null = null;
    let onlineCvId: string | null = null;
    let cvContentVersion: string | null = null;
    let contentHash: string | null = null;

    if (application.cvId && !application.onlineCvId) {
      const cv = await manager
        .getRepository(UserCV)
        .findOne({ where: { _id: application.cvId } });
      if (
        !cv ||
        cv.isDeleted ||
        cv.deletedAt ||
        cv.userId !== application.userId ||
        cv.parseStatus !== CVParseStatus.READY ||
        !cv.contentHash ||
        !cv.contentVersion
      )
        return;
      cvId = cv._id;
      cvContentVersion = cv.contentVersion;
      contentHash = cv.contentHash;
    } else if (!application.cvId && application.onlineCvId) {
      const onlineCv = await manager
        .getRepository(OnlineCV)
        .findOne({ where: { _id: application.onlineCvId } });
      if (
        !onlineCv ||
        onlineCv.isDeleted ||
        onlineCv.deletedAt ||
        onlineCv.userId !== application.userId
      )
        return;
      const text = buildOnlineCvText(onlineCv);
      if (!text.trim()) return;
      onlineCvId = onlineCv._id;
      cvContentVersion = onlineCvContentVersion(onlineCv);
      contentHash = onlineCvContentHash(onlineCv);
    } else {
      return;
    }

    const company = await manager
      .getRepository(Company)
      .findOne({ where: { _id: job.company._id } });
    if (
      !company ||
      !(await hasAutomaticMatchingEntitlement(
        manager,
        job,
        company,
        application.userId,
      ))
    )
      return;

    const version = getJobSourceVersion(job, company);
    await this.queueCVProcessing({
      cvId,
      onlineCvId,
      userId: application.userId,
      applicationId,
      cvContentVersion,
      contentHash,
      jobId: job._id,
      jobSourceVersion: version,
      aiRankingConsentGranted: true,
      aiRankingConsentVersion: application.aiRankingConsentVersion,
      aiRankingConsentPolicyHash: application.aiRankingConsentPolicyHash,
      consentIdempotencyKey: consentIdempotencyKey(
        applicationId,
        cvContentVersion,
        version,
      ),
    });
  }

  private async enqueueApplicationsForCvTarget(
    column: 'cvId' | 'onlineCvId',
    targetId: string,
  ): Promise<void> {
    // Keyset pages keep each query bounded even for a heavily reused CV.
    let cursor = '00000000-0000-0000-0000-000000000000';
    for (;;) {
      const applications = await this.cvMatchResultRepo.manager
        .getRepository(Application)
        .createQueryBuilder('application')
        .where(`application.${column} = :targetId`, { targetId })
        .andWhere('application._id > :cursor', { cursor })
        .orderBy('application._id', 'ASC')
        .take(100)
        .getMany();
      for (const application of applications)
        await this.enqueueEligibleApplication(application._id);
      if (applications.length < 100) return;
      cursor = applications[applications.length - 1]._id;
    }
  }

  async enqueueReadyCV(cvId: string): Promise<void> {
    return this.enqueueApplicationsForCvTarget('cvId', cvId);
  }

  async enqueueReadyOnlineCV(onlineCvId: string): Promise<void> {
    return this.enqueueApplicationsForCvTarget('onlineCvId', onlineCvId);
  }

  private reconciliationCursor = '00000000-0000-0000-0000-000000000000';
  private reconciling = false;

  @Cron('*/1 * * * *')
  async reconcileAutomaticMatches(): Promise<void> {
    if (!areQueueWorkersEnabled() || this.reconciling) return;
    this.reconciling = true;
    try {
      // Recover apply/READY races and transient queue failures, at most 100
      // recent applications per tick. Never scan historical applications.
      const applications = await this.cvMatchResultRepo.manager
        .getRepository(Application)
        .createQueryBuilder('application')
        .leftJoin(UserCV, 'cv', 'cv._id = application.cvId')
        .leftJoin(OnlineCV, 'onlineCv', 'onlineCv._id = application.onlineCvId')
        .leftJoin(
          CVMatchResult,
          'result',
          'result.applicationId = application._id',
        )
        .where(
          '(application.createdAt >= :since OR cv.parsedAt >= :since OR onlineCv.updatedAt >= :since)',
          {
            since: new Date(Date.now() - 86400000),
          },
        )
        .andWhere('application.isDeleted = false')
        .andWhere('application.deletedAt IS NULL')
        .andWhere('application.status IN (:...rankableStatuses)', {
          rankableStatuses: [...ELIGIBLE_AI_MATCH_APPLICATION_STATUSES],
        })
        .andWhere(
          '((application.cvId IS NOT NULL AND cv.parseStatus = :ready) OR (application.onlineCvId IS NOT NULL AND onlineCv.isDeleted = false AND onlineCv.deletedAt IS NULL))',
          { ready: CVParseStatus.READY },
        )
        .andWhere('application.aiRankingConsentGranted = true')
        .andWhere(
          '(result._id IS NULL OR result.isDeleted = true OR result.status IN (:...statuses))',
          {
            statuses: [
              CVProcessingStatus.PENDING,
              CVProcessingStatus.COMPLETED,
            ],
          },
        )
        .andWhere('application._id > :cursor', {
          cursor: this.reconciliationCursor,
        })
        .orderBy('application._id', 'ASC')
        .take(100)
        .getMany();
      for (const application of applications) {
        try {
          await this.enqueueEligibleApplication(application._id);
        } catch {
          this.logger.warn(
            `Automatic matching enqueue deferred: ${application._id}`,
          );
        }
      }
      this.reconciliationCursor =
        applications.length === 100
          ? applications[99]._id
          : '00000000-0000-0000-0000-000000000000';
    } catch {
      this.logger.warn('Automatic matching reconciliation unavailable');
    } finally {
      this.reconciling = false;
    }
  }

  /** Queue only opaque IDs, versions, hashes and consent fencing data. */
  async queueCVProcessing(params: {
    cvId?: string | null;
    onlineCvId?: string | null;
    userId: string;
    applicationId: string;
    cvContentVersion: string;
    contentHash: string;
    jobId: string;
    jobSourceVersion: string;
    aiRankingConsentGranted: true;
    aiRankingConsentVersion: string;
    aiRankingConsentPolicyHash: string;
    consentIdempotencyKey: string;
  }): Promise<CVMatchResult> {
    const hasUpload = Boolean(params.cvId && !params.onlineCvId);
    const hasOnline = Boolean(params.onlineCvId && !params.cvId);
    const targetId = hasUpload ? params.cvId : params.onlineCvId;
    if ((!hasUpload && !hasOnline) || !targetId) {
      throw new Error(
        'queueCVProcessing requires exactly one of cvId or onlineCvId',
      );
    }

    type QueuedJobDispatch =
      | {
          kind: 'process';
          payload: CVProcessingJobData;
          logTarget: string;
        }
      | {
          kind: 'reprocess';
          cvMatchResultId: string;
          jobId: string;
        }
      | null;

    const { savedResult, dispatch } =
      await this.cvMatchResultRepo.manager.transaction<{
        savedResult: CVMatchResult;
        dispatch: QueuedJobDispatch;
      }>(async (manager) => {
        const lockScope = `application:${params.applicationId}`;

        // Serialize both READY and apply events per application across API/worker processes.
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          [lockScope],
        );
        const repo = manager.getRepository(CVMatchResult);
        const existing = await repo.findOne({
          where: { applicationId: params.applicationId },
          withDeleted: true,
        });
        const targetMatches = hasUpload
          ? existing?.cvId === targetId && !existing?.onlineCvId
          : existing?.onlineCvId === targetId && !existing?.cvId;

        if (
          existing &&
          !existing.isDeleted &&
          !existing.deletedAt &&
          existing.applicationId === params.applicationId &&
          targetMatches &&
          existing.jobId === params.jobId &&
          existing.contentHash === params.contentHash &&
          existing.jobSourceVersion === params.jobSourceVersion &&
          (existing.status !== CVProcessingStatus.COMPLETED ||
            (hasCurrentMatchingVersions(existing) &&
              Boolean(persistedEvidenceAssessment(existing))))
        ) {
          this.logger.log(
            `CV match result already exists for Application ${
              params.applicationId
            } (${hasUpload ? 'CV' : 'OnlineCV'} ${targetId}, Job ${
              params.jobId
            })`,
          );
          if (
            existing.status === CVProcessingStatus.FAILED ||
            existing.status === CVProcessingStatus.PENDING
          ) {
            return {
              savedResult: existing,
              dispatch: {
                kind: 'reprocess',
                cvMatchResultId: existing._id,
                jobId: consentIdempotencyKey(
                  params.applicationId,
                  params.cvContentVersion,
                  params.jobSourceVersion,
                ),
              },
            };
          }
          return { savedResult: existing, dispatch: null };
        }

        const savedResult = await repo.save(
          repo.create({
            ...(existing ? { _id: existing._id } : {}),
            cvId: hasUpload ? targetId : null,
            onlineCvId: hasOnline ? targetId : null,
            userId: params.userId,
            jobId: params.jobId,
            applicationId: params.applicationId,
            contentHash: params.contentHash,
            jobSourceVersion: params.jobSourceVersion,
            status: CVProcessingStatus.PENDING,
            matchScore: 0,
            matchedSkills: [],
            missingSkills: [],
            explanation: null as any,
            errorMessage: null as any,
            processedAt: null as any,
            scoringVersion: null as any,
            modelVersion: null as any,
            normalizationVersion: null as any,
            components: null as any,
            compatibility: null as any,
            degraded: false,
            isDeleted: false,
            deletedAt: null,
          }),
        );

        const payload: CVProcessingJobData = {
          cvMatchResultId: savedResult._id,
          ...(hasUpload
            ? { cvId: targetId }
            : { cvId: null, onlineCvId: targetId }),
          userId: params.userId,
          applicationId: params.applicationId,
          jobId: params.jobId,
          cvContentVersion: params.cvContentVersion,
          contentHash: params.contentHash,
          jobSourceVersion: params.jobSourceVersion,
          aiRankingConsentGranted: true,
          aiRankingConsentVersion: params.aiRankingConsentVersion,
          aiRankingConsentPolicyHash: params.aiRankingConsentPolicyHash,
          consentIdempotencyKey: consentIdempotencyKey(
            params.applicationId,
            params.cvContentVersion,
            params.jobSourceVersion,
          ),
        };

        return {
          savedResult,
          dispatch: {
            kind: 'process',
            payload,
            logTarget: `${hasUpload ? 'CV' : 'OnlineCV'} ${targetId} for Job ${
              params.jobId
            }`,
          },
        };
      });

    // Enqueue after COMMIT so the Bull worker never observes uncommitted rows as stale.
    if (dispatch?.kind === 'reprocess') {
      await this.cvProcessingQueue.add(
        'reprocess-cv',
        { cvMatchResultId: dispatch.cvMatchResultId },
        {
          ...retryOptions,
          jobId: dispatch.jobId,
          removeOnComplete: true,
          removeOnFail: true,
        },
      );
    } else if (dispatch?.kind === 'process') {
      await this.cvProcessingQueue.add('process-cv', dispatch.payload, {
        ...retryOptions,
        jobId: dispatch.payload.consentIdempotencyKey,
        removeOnComplete: true,
        removeOnFail: true,
      });
      this.logger.log(`Queued CV processing: ${dispatch.logTarget}`);
    }

    return savedResult;
  }

  async getRankedCandidates(
    jobId: string,
    topN = 10,
    currentJobSourceVersion: string,
    applicationId?: string,
  ): Promise<CVMatchResult[]> {
    const results = await this.cvMatchResultRepo
      .createQueryBuilder('result')
      .leftJoinAndSelect('result.user', 'user')
      .leftJoinAndSelect('result.cv', 'cv')
      .leftJoinAndSelect('result.onlineCv', 'onlineCv')
      .leftJoinAndSelect('result.application', 'application')
      .leftJoin('result.job', 'job')
      .where('result.jobId = :jobId', { jobId })
      .andWhere(
        applicationId ? 'result.applicationId = :applicationId' : '1=1',
        { applicationId },
      )
      .andWhere('result.status = :status', {
        status: CVProcessingStatus.COMPLETED,
      })
      .andWhere('result.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('result.deletedAt IS NULL')
      .andWhere('job.isDeleted = false AND job.deletedAt IS NULL')
      .andWhere("CAST(application.companyId AS text) = job.company->>'_id'")
      .andWhere('result.jobSourceVersion = :jobSourceVersion', {
        jobSourceVersion: currentJobSourceVersion,
      })
      .andWhere(
        '((result.cvId IS NOT NULL AND result.onlineCvId IS NULL AND application.cvId = result.cvId AND cv.userId = result.userId AND (cv.isDeleted = false OR cv.isDeleted IS NULL) AND cv.deletedAt IS NULL AND cv.contentHash IS NOT NULL AND result.contentHash = cv.contentHash) OR (result.onlineCvId IS NOT NULL AND result.cvId IS NULL AND application.onlineCvId = result.onlineCvId AND onlineCv.userId = result.userId AND (onlineCv.isDeleted = false OR onlineCv.isDeleted IS NULL) AND onlineCv.deletedAt IS NULL AND result.contentHash IS NOT NULL))',
      )
      .andWhere('result.scoringVersion IN (:...scoringVersions)', {
        scoringVersions: [...READABLE_MATCH_SCORING_VERSIONS],
      })
      .andWhere('result.normalizationVersion = :normalizationVersion', {
        normalizationVersion: CURRENT_SKILL_NORMALIZATION_VERSION,
      })
      .andWhere(
        'application.userId = result.userId AND application.jobId = result.jobId',
      )
      .andWhere('application.aiRankingConsentGranted = true')
      .andWhere('application.aiRankingConsentVersion IS NOT NULL')
      .andWhere('application.aiRankingConsentPolicyHash IS NOT NULL')
      .andWhere('application.aiRankingConsentAt IS NOT NULL')
      .andWhere('application.isDeleted = false')
      .andWhere('application.deletedAt IS NULL')
      .andWhere('application.status IN (:...eligibleStatuses)', {
        eligibleStatuses: [...ELIGIBLE_AI_MATCH_APPLICATION_STATUSES],
      })
      .andWhere('user.isDeleted = false')
      .andWhere('user.deletedAt IS NULL')
      .addSelect(
        `CASE WHEN result.scoringVersion = :evidenceScoringVersion
          AND result.compatibility->'assessment'->>'version' = :evidenceScoringVersion
          AND jsonb_typeof(result.compatibility->'assessment'->'required_score') = 'number'
          THEN result.matchScore ELSE NULL END`,
        'evidence_rank_score',
      )
      .setParameter('evidenceScoringVersion', EVIDENCE_MATCH_SCORING_VERSION)
      .orderBy('evidence_rank_score', 'DESC', 'NULLS LAST')
      .addOrderBy('result._id', 'ASC')
      .take(topN)
      .getMany();

    return results.filter((result) => {
      if (result.onlineCvId && !result.cvId && result.onlineCv) {
        return result.contentHash === onlineCvContentHash(result.onlineCv);
      }
      return true;
    });
  }

  async getProcessingStatus(jobId: string): Promise<{
    total: number;
    completed: number;
    processing: number;
    pending: number;
    failed: number;
    stale: number;
  }> {
    const reportedStatus = `CASE WHEN result.status = 'COMPLETED' AND
      (result.scoringVersion IS NULL OR result.scoringVersion NOT IN (:...scoringVersions) OR
       result.normalizationVersion IS DISTINCT FROM :normalizationVersion)
      THEN 'STALE' ELSE result.status::text END`;
    const stats = await this.cvMatchResultRepo
      .createQueryBuilder('result')
      .select(reportedStatus, 'status')
      .setParameters({
        scoringVersions: [...READABLE_MATCH_SCORING_VERSIONS],
        normalizationVersion: CURRENT_SKILL_NORMALIZATION_VERSION,
      })
      .addSelect('COUNT(result._id)', 'count')
      .where('result.jobId = :jobId', { jobId })
      .andWhere('result.isDeleted = :isDeleted', { isDeleted: false })
      .groupBy('1')
      .getRawMany();
    const output = {
      total: 0,
      completed: 0,
      processing: 0,
      pending: 0,
      failed: 0,
      stale: 0,
    };
    for (const stat of stats) {
      const count = parseInt(stat.count, 10);
      output.total += count;
      switch (stat.status) {
        case 'STALE':
          output.stale = count;
          break;
        case CVProcessingStatus.COMPLETED:
          output.completed = count;
          break;
        case CVProcessingStatus.PROCESSING:
          output.processing = count;
          break;
        case CVProcessingStatus.PENDING:
          output.pending = count;
          break;
        case CVProcessingStatus.FAILED:
          output.failed = count;
          break;
      }
    }
    return output;
  }

  async reprocessFailedCVs(jobId: string): Promise<number> {
    const failedResults = await this.cvMatchResultRepo.find({
      where: { jobId, status: CVProcessingStatus.FAILED, isDeleted: false },
    });
    for (const result of failedResults) {
      await this.cvProcessingQueue.add(
        'reprocess-cv',
        { cvMatchResultId: result._id },
        retryOptions,
      );
    }
    this.logger.log(
      `Requeued ${failedResults.length} failed CV processing jobs for Job ${jobId}`,
    );
    return failedResults.length;
  }

  async reprocessDegradedCVs(jobId: string): Promise<number> {
    const degradedResults = await this.cvMatchResultRepo
      .createQueryBuilder('result')
      .where('result.jobId = :jobId', { jobId })
      .andWhere(
        `((result.status = :completedStatus AND result.errorMessage IS NULL) ` +
          `OR (result.status = :failedStatus AND result.errorMessage = :legacyMarker))`,
        {
          completedStatus: CVProcessingStatus.COMPLETED,
          failedStatus: CVProcessingStatus.FAILED,
          legacyMarker: 'EVIDENCE_EXTRACTION_DEGRADED',
        },
      )
      .andWhere('result.isDeleted = false')
      .andWhere(
        `result.compatibility -> 'assessment' ->> 'version' = :version`,
        { version: EVIDENCE_MATCH_SCORING_VERSION },
      )
      .andWhere(
        `result.compatibility -> 'assessment' ->> 'extraction_degraded' = 'true'`,
      )
      .andWhere(`result.errorMessage IS DISTINCT FROM :degradedMarker`, {
        degradedMarker: 'EVIDENCE_EXTRACTION_DEGRADED_V2',
      })
      .take(100)
      .getMany();

    let queued = 0;
    for (const result of degradedResults) {
      const claim = await this.cvMatchResultRepo.update(
        {
          _id: result._id,
          jobId,
          status: result.status,
          isDeleted: false,
          errorMessage: result.errorMessage ?? IsNull(),
        },
        { status: CVProcessingStatus.PENDING, errorMessage: null },
      );
      if (!claim.affected) continue;

      try {
        await this.cvProcessingQueue.add(
          'reprocess-cv',
          { cvMatchResultId: result._id },
          {
            ...retryOptions,
            jobId: `evidence-retry-${result._id}`,
            removeOnComplete: true,
            removeOnFail: true,
          },
        );
        queued += 1;
      } catch {
        await this.cvMatchResultRepo.update(
          { _id: result._id, status: CVProcessingStatus.PENDING },
          {
            status: result.status,
            errorMessage: result.errorMessage ?? null,
          },
        );
        this.logger.warn('Failed to enqueue a degraded evidence retry');
      }
    }

    if (queued > 0)
      this.logger.log(
        `Queued ${queued} previously degraded evidence assessments`,
      );
    return queued;
  }

  async deleteByApplication(applicationId: string): Promise<void> {
    await this.cvMatchResultRepo.update({ applicationId }, { isDeleted: true });
  }

  private async reprocessResultsWhere(
    where: FindOptionsWhere<CVMatchResult>,
    logLabel: string,
  ): Promise<number> {
    const allResults = await this.cvMatchResultRepo.find({ where });
    if (allResults.length === 0) return 0;
    for (const result of allResults) {
      await this.cvMatchResultRepo.update(result._id, {
        status: CVProcessingStatus.PENDING,
        matchScore: 0,
        matchedSkills: [],
        missingSkills: [],
        explanation: null as any,
        errorMessage: null as any,
      });
      await this.cvProcessingQueue.add(
        'reprocess-cv',
        { cvMatchResultId: result._id },
        retryOptions,
      );
    }
    this.logger.log(`Requeued ${allResults.length} ${logLabel}`);
    return allResults.length;
  }

  async reprocessAllCVsForJob(jobId: string): Promise<number> {
    return this.reprocessResultsWhere(
      { jobId, isDeleted: false },
      `CV processing jobs for updated Job ${jobId}`,
    );
  }

  async reprocessCVForAllJobs(cvId: string): Promise<number> {
    return this.reprocessResultsWhere(
      { cvId, isDeleted: false },
      `CV processing jobs for updated CV ${cvId}`,
    );
  }

  async reprocessOnlineCVForAllJobs(onlineCvId: string): Promise<number> {
    return this.reprocessResultsWhere(
      { onlineCvId, isDeleted: false },
      `CV processing jobs for updated OnlineCV ${onlineCvId}`,
    );
  }
}
