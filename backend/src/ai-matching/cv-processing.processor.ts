import { Process, Processor } from '@nestjs/bull';
import {
  EVIDENCE_MATCH_SCORING_VERSION,
  CURRENT_SKILL_NORMALIZATION_VERSION,
  hasCurrentMatchingVersions,
} from './matching-versions';
import { Logger, Optional } from '@nestjs/common';
import { Job as BullJob } from 'bull';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'crypto';
import { EntityManager, In, IsNull, Repository } from 'typeorm';
import {
  AiServiceClient,
  AiServiceError,
  AiExperienceLevel,
  AiWorkMode,
  minimizeMatchEvidenceText,
  buildMatchingCVEvidence,
  GroundedCVFact,
  validateRequirementEvidenceAssessment,
} from './ai-service.client';
import {
  CVMatchResult,
  CVProcessingStatus,
} from './entities/cv-match-result.entity';
import { UserCV, USER_CV_AI_SELECT } from 'src/usercvs/entities/usercv.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import {
  buildOnlineCvText,
  extractOnlineCvStructuredFields,
  onlineCvContentHash,
  onlineCvContentVersion,
  onlineCvGroundedFacts,
} from 'src/online-cvs/online-cv-snapshot.utils';
import { CVParseStatus } from 'src/usercvs/cv-parse-status';
import { Job as RecruitmentJob } from 'src/jobs/entities/job.entity';
import { Company } from 'src/companies/entities/company.entity';
import { Application } from 'src/applications/entities/application.entity';
import { getJobSourceVersion } from 'src/job-indexing/job-indexing.normalization';
import {
  isEligibleAiMatchApplicationStatus,
  persistedEvidenceAssessment,
} from './hr-matching-analysis';
import { User, PremiumPlan } from 'src/users/entities/user.entity';
import { Role } from 'src/decorator/customize';

export async function hasAutomaticMatchingEntitlement(
  manager: EntityManager,
  job: RecruitmentJob,
  company: Company,
  candidateId: string,
): Promise<boolean> {
  if (
    !job.createdBy?._id ||
    !company ||
    company.isDeleted ||
    company.deletedAt ||
    !company.isActive
  )
    return false;
  const users = manager.getRepository(User);
  const [creator, candidate] = await Promise.all([
    users.findOne({ where: { _id: job.createdBy._id } }),
    users.findOne({ where: { _id: candidateId } }),
  ]);
  return Boolean(
    candidate &&
      !candidate.isDeleted &&
      !candidate.deletedAt &&
      creator &&
      !creator.isDeleted &&
      !creator.deletedAt &&
      !creator.isLocked &&
      creator.company?._id === company._id &&
      company._id === job.company?._id &&
      (creator.role === Role.ADMIN ||
        (creator.role === Role.HR &&
          ((creator.isPremium &&
            creator.premiumPlan === PremiumPlan.HR_PREMIUM &&
            creator.premiumExpiresAt &&
            new Date(creator.premiumExpiresAt).getTime() > Date.now()) ||
            (company.isPremium &&
              (!company.premiumExpiresAt ||
                new Date(company.premiumExpiresAt).getTime() > Date.now()))))),
  );
}

/**
 * Queue data is deliberately an opaque capability: workers use these IDs and
 * fences to reload canonical records. CV text, URLs and profile/JD content
 * must never be serialized into Bull/Valkey.
 */
export interface CVProcessingJobData {
  cvMatchResultId: string;
  cvId?: string | null;
  onlineCvId?: string | null;
  applicationId: string;
  userId: string;
  jobId: string;
  cvContentVersion: string;
  contentHash: string;
  jobSourceVersion: string;
  aiRankingConsentGranted: true;
  aiRankingConsentVersion: string;
  aiRankingConsentPolicyHash: string;
  consentIdempotencyKey: string;
}

export interface CanonicalMatchingCv {
  evidenceText: string;
  groundedFacts?: GroundedCVFact[];
  source: 'upload' | 'online';
  _id: string;
  userId: string;
  contentVersion: string;
  contentHash: string | null;
  isDeleted: boolean;
  deletedAt: Date | null;
  ready: boolean;
  skills: string[];
  raw: Record<string, unknown>;
}

export function consentIdempotencyKey(
  applicationId: string,
  cvContentVersion: string,
  jobSourceVersion: string,
): string {
  const fingerprint = createHash('sha256')
    .update(
      `${applicationId}:${cvContentVersion}:${jobSourceVersion}:${EVIDENCE_MATCH_SCORING_VERSION}:${CURRENT_SKILL_NORMALIZATION_VERSION}`,
      'utf8',
    )
    .digest('hex');
  return `cv-match:${applicationId}:${fingerprint}`;
}

export interface CVMatchIdentity {
  request_id: string;
  trace_id: string;
  operation_attempt_id: string;
}

function deterministicUuid(value: string): string {
  const digest = createHash('sha256').update(value, 'utf8').digest('hex');
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(
    13,
    16,
  )}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

export function cvMatchIdentity(
  data: Pick<
    CVProcessingJobData,
    'applicationId' | 'cvContentVersion' | 'jobSourceVersion'
  >,
  attempt = 0,
): CVMatchIdentity {
  const stableKey = consentIdempotencyKey(
    data.applicationId,
    data.cvContentVersion,
    data.jobSourceVersion,
  );
  const requestId = deterministicUuid(`cv-match:request:${stableKey}`);
  return {
    request_id: requestId,
    trace_id: deterministicUuid(`cv-match:trace:${stableKey}`),
    operation_attempt_id: deterministicUuid(
      `cv-match:attempt:${requestId}:${Math.max(0, attempt)}`,
    ),
  };
}

export function isCurrentMatchJob(
  result: Pick<
    CVMatchResult,
    | 'cvId'
    | 'jobId'
    | 'contentHash'
    | 'jobSourceVersion'
    | 'isDeleted'
    | 'deletedAt'
  > & { onlineCvId?: string | null },
  cv: Pick<
    UserCV,
    | '_id'
    | 'userId'
    | 'contentVersion'
    | 'contentHash'
    | 'isDeleted'
    | 'deletedAt'
  >,
  job: Pick<RecruitmentJob, '_id' | 'isDeleted' | 'deletedAt'>,
  data: Pick<
    CVProcessingJobData,
    | 'cvId'
    | 'onlineCvId'
    | 'userId'
    | 'cvContentVersion'
    | 'contentHash'
    | 'jobId'
    | 'jobSourceVersion'
  >,
  currentJobSourceVersion: string,
): boolean {
  const hasUploadTarget = Boolean(data.cvId && !data.onlineCvId);
  const hasOnlineTarget = Boolean(data.onlineCvId && !data.cvId);
  const targetId = hasUploadTarget
    ? data.cvId
    : hasOnlineTarget
    ? data.onlineCvId
    : null;
  const targetMatches = hasUploadTarget
    ? (result.cvId ?? null) === data.cvId &&
      (result.onlineCvId ?? null) === null
    : hasOnlineTarget
    ? (result.onlineCvId ?? null) === data.onlineCvId &&
      (result.cvId ?? null) === null
    : false;

  return Boolean(
    !result.isDeleted &&
      targetId &&
      targetMatches &&
      result.jobId === data.jobId &&
      cv._id === targetId &&
      cv.userId === data.userId &&
      job._id === data.jobId &&
      !job.isDeleted &&
      !job.deletedAt &&
      result.contentHash === data.contentHash &&
      result.jobSourceVersion === data.jobSourceVersion &&
      !cv.isDeleted &&
      !cv.deletedAt &&
      cv.contentVersion === data.cvContentVersion &&
      cv.contentHash === data.contentHash &&
      currentJobSourceVersion === data.jobSourceVersion,
  );
}

function asLevel(value: string | null | undefined): AiExperienceLevel | null {
  return ['intern', 'junior', 'mid', 'senior', 'lead', 'principal'].includes(
    value || '',
  )
    ? (value as AiExperienceLevel)
    : null;
}
function skills(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .map((item) =>
          typeof item === 'string'
            ? item
            : item && typeof item === 'object' && 'name' in item
            ? String(item.name)
            : '',
        )
        .filter(Boolean)
    : [];
}

@Processor('cv-processing')
export class CVProcessingProcessor {
  private readonly logger = new Logger(CVProcessingProcessor.name);

  constructor(
    private readonly aiServiceClient: AiServiceClient,
    @InjectRepository(CVMatchResult)
    private readonly cvMatchResultRepo: Repository<CVMatchResult>,
    @InjectRepository(UserCV) private readonly userCvRepo: Repository<UserCV>,
    @InjectRepository(RecruitmentJob)
    private readonly jobRepo: Repository<RecruitmentJob>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,
    @Optional()
    @InjectRepository(OnlineCV)
    private readonly onlineCvRepo?: Repository<OnlineCV>,
  ) {}

  private toCanonicalUploadedCv(cv: UserCV | null): CanonicalMatchingCv | null {
    if (!cv) return null;
    return {
      evidenceText: minimizeMatchEvidenceText(cv.parsedText || ''),
      groundedFacts: cv.parserVersion?.startsWith('llm-facts-v2')
        ? cv.groundedFacts ?? undefined
        : undefined,
      source: 'upload',
      _id: cv._id,
      userId: cv.userId,
      contentVersion: cv.contentVersion,
      contentHash: cv.contentHash,
      isDeleted: Boolean(cv.isDeleted),
      deletedAt: cv.deletedAt ?? null,
      ready: cv.parseStatus === CVParseStatus.READY,
      skills: skills(cv.skills),
      raw: cv as unknown as Record<string, unknown>,
    };
  }

  private toCanonicalOnlineCv(
    onlineCv: OnlineCV | null,
  ): CanonicalMatchingCv | null {
    if (!onlineCv) return null;
    const fields = extractOnlineCvStructuredFields(onlineCv);
    const text = buildOnlineCvText(onlineCv, fields);
    return {
      evidenceText: minimizeMatchEvidenceText(
        buildOnlineCvText({ ...onlineCv, fullName: '' }, fields),
      ),
      source: 'online',
      groundedFacts: onlineCvGroundedFacts(onlineCv, text),
      _id: onlineCv._id,
      userId: onlineCv.userId,
      contentVersion: onlineCvContentVersion(onlineCv),
      contentHash: text.trim() ? onlineCvContentHash(onlineCv) : null,
      isDeleted: Boolean(onlineCv.isDeleted),
      deletedAt: onlineCv.deletedAt ?? null,
      ready: Boolean(text.trim()),
      skills: fields.skills,
      raw: {
        ...(onlineCv as unknown as Record<string, unknown>),
        location: onlineCv.address ?? null,
      },
    };
  }

  private async loadCanonicalCv(data: CVProcessingJobData) {
    if (data.onlineCvId && !data.cvId) {
      const repo =
        this.onlineCvRepo ??
        this.cvMatchResultRepo?.manager?.getRepository(OnlineCV);
      if (!repo) return null;
      const onlineCv = await repo.findOne({ where: { _id: data.onlineCvId } });
      return this.toCanonicalOnlineCv(onlineCv);
    }
    if (data.cvId && !data.onlineCvId) {
      const userCv = await this.userCvRepo.findOne({
        where: { _id: data.cvId },
        select: USER_CV_AI_SELECT,
      });
      return this.toCanonicalUploadedCv(userCv);
    }
    return null;
  }

  private async loadCanonical(data: CVProcessingJobData) {
    const [result, cv, recruitmentJob, application] = await Promise.all([
      this.cvMatchResultRepo.findOne({ where: { _id: data.cvMatchResultId } }),
      this.loadCanonicalCv(data),
      this.jobRepo.findOne({ where: { _id: data.jobId } }),
      this.applicationRepo.findOne({ where: { _id: data.applicationId } }),
    ]);
    const company = recruitmentJob?.company?._id
      ? await this.companyRepo.findOne({
          where: { _id: recruitmentJob.company._id },
          withDeleted: true,
        })
      : null;
    const entitled =
      recruitmentJob && company && application
        ? await hasAutomaticMatchingEntitlement(
            this.cvMatchResultRepo.manager,
            recruitmentJob,
            company,
            application.userId,
          )
        : false;
    return { result, cv, recruitmentJob, application, company, entitled };
  }

  private isEligible(
    data: CVProcessingJobData,
    result: CVMatchResult,
    cv: CanonicalMatchingCv,
    recruitmentJob: RecruitmentJob,
    application: Application,
    company: Company,
  ): boolean {
    const applicationTargetMatches =
      cv.source === 'upload'
        ? Boolean(
            data.cvId &&
              !data.onlineCvId &&
              application.cvId === data.cvId &&
              !application.onlineCvId,
          )
        : Boolean(
            data.onlineCvId &&
              !data.cvId &&
              application.onlineCvId === data.onlineCvId &&
              !application.cvId,
          );

    return Boolean(
      application._id === data.applicationId &&
        !application.isDeleted &&
        !application.deletedAt &&
        isEligibleAiMatchApplicationStatus(application.status) &&
        applicationTargetMatches &&
        application.jobId === data.jobId &&
        application.userId === data.userId &&
        application.companyId === company._id &&
        cv.userId === data.userId &&
        result.applicationId === data.applicationId &&
        result.userId === data.userId &&
        application.aiRankingConsentGranted === true &&
        application.aiRankingConsentVersion === data.aiRankingConsentVersion &&
        application.aiRankingConsentPolicyHash ===
          data.aiRankingConsentPolicyHash &&
        application.aiRankingConsentAt != null &&
        data.aiRankingConsentGranted === true &&
        data.consentIdempotencyKey ===
          consentIdempotencyKey(
            data.applicationId,
            data.cvContentVersion,
            data.jobSourceVersion,
          ) &&
        cv.ready &&
        company?._id === recruitmentJob.company?._id &&
        isCurrentMatchJob(
          result,
          {
            _id: cv._id,
            userId: cv.userId,
            contentVersion: cv.contentVersion,
            contentHash: cv.contentHash || '',
            isDeleted: cv.isDeleted,
            deletedAt: cv.deletedAt as Date,
          },
          recruitmentJob,
          data,
          getJobSourceVersion(recruitmentJob, company),
        ),
    );
  }

  private targetWhereCriteria(data: CVProcessingJobData) {
    if (data.onlineCvId && !data.cvId) {
      return {
        cvId: IsNull(),
        onlineCvId: data.onlineCvId,
      };
    }
    return {
      cvId: data.cvId || IsNull(),
    };
  }

  private aiRequest(
    cv: CanonicalMatchingCv,
    recruitmentJob: RecruitmentJob,
    company: Company,
    identity: CVMatchIdentity,
    idempotencyKey: string,
  ) {
    const candidate = cv.raw;
    const job = recruitmentJob as RecruitmentJob & Record<string, unknown>;
    const canonicalNumber = (...keys: string[]): number | null => {
      const value = keys
        .map((key) => candidate[key])
        .find((item) => item != null);
      return typeof value === 'number' && Number.isFinite(value) && value >= 0
        ? value
        : null;
    };
    const canonicalLocation = (value: unknown): string | null => {
      if (typeof value !== 'string') return null;
      const normalized = value.trim();
      return normalized ? normalized : null;
    };
    const canonicalWorkModes = (value: unknown): AiWorkMode[] => {
      const values = Array.isArray(value)
        ? value
        : value == null
        ? []
        : [value];
      return values.filter((item): item is AiWorkMode =>
        ['onsite', 'hybrid', 'remote'].includes(String(item)),
      );
    };
    const preferredSkills = skills(job.preferredSkills ?? job.preferred_skills);
    return {
      identity,
      cv_id: cv._id,
      job_id: recruitmentJob._id,
      content_hash: cv.contentHash || '',
      content_version: cv.contentVersion,
      job_source_version: getJobSourceVersion(recruitmentJob, company),
      idempotency_key: idempotencyKey,
      locale: 'en',
      evidence_input: {
        ...buildMatchingCVEvidence(cv.groundedFacts, cv.evidenceText),
        jd_text: minimizeMatchEvidenceText(recruitmentJob.description || ''),
      },
      candidate: {
        // Use only explicit structured canonical fields. The free-form
        // experience array and parsed text are never interpreted as years,
        // level, location, or work-mode evidence.
        skills: cv.skills,
        years_experience: canonicalNumber(
          'yearsExperience',
          'years_experience',
          'experienceYears',
        ),
        level: asLevel(
          typeof candidate.level === 'string' ? candidate.level : null,
        ),
        location: canonicalLocation(candidate.location),
        work_modes: canonicalWorkModes(
          candidate.workModes ?? candidate.work_modes,
        ),
      },
      job: {
        required_skills: [],
        preferred_skills: preferredSkills,
        min_years_experience:
          typeof job.minYearsExperience === 'number'
            ? job.minYearsExperience
            : typeof job.min_years_experience === 'number'
            ? job.min_years_experience
            : null,
        max_years_experience:
          typeof job.maxYearsExperience === 'number'
            ? job.maxYearsExperience
            : typeof job.max_years_experience === 'number'
            ? job.max_years_experience
            : null,
        level: asLevel(recruitmentJob.level),
        location: canonicalLocation(recruitmentJob.location),
        work_modes: canonicalWorkModes(
          job.workMode ?? job.work_mode ?? job.workModes ?? job.work_modes,
        ),
      },
    };
  }

  private compatibility(
    match: Awaited<ReturnType<AiServiceClient['matchCv']>>,
  ): Record<string, unknown> {
    const compatibility: Record<string, unknown> = {
      assessment: match.assessment,
      matchedSkills: match.matched_skills,
      missingRequiredSkills: match.missing_required_skills,
      strengths: match.strengths,
      gaps: match.gaps,
      semanticComponentVersion: match.semantic_component_version,
    };
    for (const [responseKey, persistedKey] of [
      ['experience', 'experience'],
      ['location', 'location'],
      ['work_mode', 'workMode'],
    ] as const) {
      const component = match.components[responseKey];
      if (component) compatibility[persistedKey] = component;
    }

    // Keep this allowlist ready for the response contract's explicit fields;
    // never copy an arbitrary provider response into JSONB.
    const response = match as unknown as Record<string, unknown>;
    for (const [responseKey, persistedKey] of [
      ['location_compatibility', 'location'],
      ['work_mode_compatibility', 'workMode'],
      ['locationCompatibility', 'location'],
      ['workModeCompatibility', 'workMode'],
    ] as const) {
      if (response[responseKey] !== undefined)
        compatibility[persistedKey] = response[responseKey];
    }
    return compatibility;
  }

  @Process('process-cv')
  async handleProcessCV(job: BullJob<CVProcessingJobData>) {
    const data = job.data;
    this.logger.log(`Processing CV match: ${data.cvMatchResultId}`);
    const canonical = await this.loadCanonical(data);
    const { result, cv, recruitmentJob, application, company } = canonical;
    if (
      !result ||
      !cv ||
      !recruitmentJob ||
      !application ||
      !company ||
      !canonical.entitled ||
      !this.isEligible(data, result, cv, recruitmentJob, application, company)
    ) {
      this.logger.warn(
        `Skipping stale or ineligible CV match: ${data.cvMatchResultId}`,
      );
      return { success: false, stale: true };
    }

    const processing = await this.cvMatchResultRepo.update(
      {
        _id: data.cvMatchResultId,
        isDeleted: false,
        ...this.targetWhereCriteria(data),
        jobId: data.jobId,
        applicationId: data.applicationId,
        contentHash: data.contentHash,
        jobSourceVersion: data.jobSourceVersion,
        status: In([CVProcessingStatus.PENDING, CVProcessingStatus.FAILED]),
      },
      {
        status: CVProcessingStatus.PROCESSING,
        contentHash: data.contentHash,
        jobSourceVersion: data.jobSourceVersion,
        errorMessage: null,
      },
    );
    if (!processing.affected) return { success: false, stale: true };

    let completed = false;
    try {
      const match = await this.aiServiceClient.matchCv(
        this.aiRequest(
          cv,
          recruitmentJob,
          company,
          cvMatchIdentity(data, job.attemptsMade ?? 0),
          data.consentIdempotencyKey,
        ),
      );
      const latest = await this.loadCanonical(data);
      if (
        !latest.result ||
        !latest.cv ||
        !latest.recruitmentJob ||
        !latest.application ||
        !latest.company ||
        !latest.entitled ||
        !this.isEligible(
          data,
          latest.result,
          latest.cv,
          latest.recruitmentJob,
          latest.application,
          latest.company,
        )
      ) {
        this.logger.warn(
          `Skipping stale AI match result: ${data.cvMatchResultId}`,
        );
        return { success: false, stale: true };
      }
      const assessment = validateRequirementEvidenceAssessment(
        match.assessment,
      );
      const assessmentDegraded = assessment.extraction_degraded;
      const update = await this.cvMatchResultRepo.update(
        {
          _id: data.cvMatchResultId,
          isDeleted: false,
          ...this.targetWhereCriteria(data),
          jobId: data.jobId,
          applicationId: data.applicationId,
          contentHash: data.contentHash,
          jobSourceVersion: data.jobSourceVersion,
          status: CVProcessingStatus.PROCESSING,
        },
        {
          matchScore: assessment.required_score ?? 0,
          matchedSkills: match.matched_skills,
          missingSkills: match.missing_required_skills,
          explanation: match.explanation,
          components: match.components,
          compatibility: this.compatibility(match),
          scoringVersion: match.scoring_version,
          modelVersion: match.semantic_component_version,
          normalizationVersion:
            match.scoring_version === EVIDENCE_MATCH_SCORING_VERSION
              ? CURRENT_SKILL_NORMALIZATION_VERSION
              : null,
          degraded: match.degraded,
          status: assessmentDegraded
            ? CVProcessingStatus.FAILED
            : CVProcessingStatus.COMPLETED,
          processedAt: new Date(),
          errorMessage: assessmentDegraded
            ? 'EVIDENCE_EXTRACTION_DEGRADED_V2'
            : null,
        },
      );
      if (!update.affected) return { success: false, stale: true };
      completed = true;
      return {
        success: !assessmentDegraded,
        matchScore: assessment.required_score,
      };
    } catch (error) {
      const code =
        error instanceof AiServiceError ? error.code : 'AI_MATCH_FAILED';
      const current = await this.loadCanonical(data);
      if (
        current.result &&
        current.cv &&
        current.recruitmentJob &&
        current.application &&
        current.company &&
        current.entitled &&
        this.isEligible(
          data,
          current.result,
          current.cv,
          current.recruitmentJob,
          current.application,
          current.company,
        )
      ) {
        await this.cvMatchResultRepo.update(
          {
            _id: data.cvMatchResultId,
            isDeleted: false,
            contentHash: data.contentHash,
            jobSourceVersion: data.jobSourceVersion,
            status: CVProcessingStatus.PROCESSING,
          },
          { status: CVProcessingStatus.FAILED, errorMessage: code },
        );
      }
      this.logger.warn(`CV matching failed: ${data.cvMatchResultId} (${code})`);
      throw error;
    } finally {
      // Release an abandoned claim (revocation/expiry/version change) without
      // touching a newer generation or any successfully completed result.
      if (!completed)
        await this.cvMatchResultRepo.update(
          {
            _id: data.cvMatchResultId,
            applicationId: data.applicationId,
            contentHash: data.contentHash,
            jobSourceVersion: data.jobSourceVersion,
            status: CVProcessingStatus.PROCESSING,
          },
          { status: CVProcessingStatus.FAILED },
        );
    }
  }

  @Process('reprocess-cv')
  async handleReprocessCV(job: BullJob<{ cvMatchResultId: string }>) {
    const result = await this.cvMatchResultRepo.findOne({
      where: { _id: job.data.cvMatchResultId },
      relations: ['job', 'cv', 'onlineCv', 'application'],
    });
    const canonicalCv = result?.cv
      ? this.toCanonicalUploadedCv(result.cv)
      : result?.onlineCv
      ? this.toCanonicalOnlineCv(result.onlineCv)
      : null;
    if (
      !result ||
      !result.job ||
      result.isDeleted ||
      result.deletedAt ||
      result.status === CVProcessingStatus.PROCESSING ||
      !canonicalCv ||
      !result.application ||
      !canonicalCv.contentHash
    )
      return { success: false, stale: true };
    const recruitmentJob = result.job;
    const company = recruitmentJob.company?._id
      ? await this.companyRepo.findOne({
          where: { _id: recruitmentJob.company._id },
          withDeleted: true,
        })
      : null;
    if (!company) return { success: false, stale: true };
    const jobSourceVersion = getJobSourceVersion(recruitmentJob, company);
    const data: CVProcessingJobData = {
      cvMatchResultId: result._id,
      ...(canonicalCv.source === 'upload'
        ? { cvId: canonicalCv._id, onlineCvId: null }
        : { cvId: null, onlineCvId: canonicalCv._id }),
      applicationId: result.application._id,
      userId: result.application.userId,
      cvContentVersion: canonicalCv.contentVersion,
      contentHash: canonicalCv.contentHash,
      jobId: recruitmentJob._id,
      jobSourceVersion,
      aiRankingConsentGranted: true,
      aiRankingConsentVersion: result.application.aiRankingConsentVersion || '',
      aiRankingConsentPolicyHash:
        result.application.aiRankingConsentPolicyHash || '',
      consentIdempotencyKey: consentIdempotencyKey(
        result.application._id,
        canonicalCv.contentVersion,
        jobSourceVersion,
      ),
    };
    if (
      result.status === CVProcessingStatus.COMPLETED &&
      result.contentHash === data.contentHash &&
      result.jobSourceVersion === data.jobSourceVersion &&
      hasCurrentMatchingVersions(result) &&
      persistedEvidenceAssessment(result)
    )
      return { success: false, stale: true };

    // Invalidate the old score atomically with its fingerprints. A delayed
    // legacy message must not relabel a completed score or a newer claim.
    const invalidated = await this.cvMatchResultRepo.update(
      {
        _id: result._id,
        applicationId: result.applicationId,
        isDeleted: false,
        deletedAt: IsNull(),
        status: result.status,
        contentHash: result.contentHash ?? IsNull(),
        jobSourceVersion: result.jobSourceVersion ?? IsNull(),
      },
      {
        status: CVProcessingStatus.PENDING,
        matchScore: 0,
        errorMessage: null,
        contentHash: data.contentHash,
        jobSourceVersion: data.jobSourceVersion,
      },
    );
    if (!invalidated.affected) return { success: false, stale: true };
    return this.handleProcessCV({
      ...job,
      data,
    } as BullJob<CVProcessingJobData>);
  }
}
