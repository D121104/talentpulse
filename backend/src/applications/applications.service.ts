import {
  applicationAiScore,
  mapHRMatchingAnalysis,
  persistedEvidenceAssessment,
} from 'src/ai-matching/hr-matching-analysis';
import { EVIDENCE_MATCH_SCORING_VERSION } from 'src/ai-matching/matching-versions';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import {
  AiServiceClient,
  AiServiceError,
} from 'src/ai-matching/ai-service.client';
import {
  analysisVersionKey,
  narrativeFacts,
  fallbackNarrative,
  NarrativeRequest,
  MatchNarrative,
} from 'src/ai-matching/match-narrative';
import {
  MatchAnalysisDto,
  MatchAnalysisResponse,
} from './dto/match-analysis.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Application, ApplicationStatus } from './entities/application.entity';
import { Company } from 'src/companies/entities/company.entity';
import { ApplicationStateMachine } from './application-state-machine';
import { CVMatchResult } from 'src/ai-matching/entities/cv-match-result.entity';
import { ApplicationAiScoreSummary } from './dto/application-ai-score.dto';
import { IUser } from 'src/users/users.interface';
import { PremiumPlan } from 'src/users/entities/user.entity';
import { CreateApplicationDto } from './dto/create-application.dto';
import {
  UpdateApplicationStatusDto,
  WithdrawApplicationDto,
} from './dto/update-application.dto';
import { UsersService } from 'src/users/users.service';
import { UserCVsService } from 'src/usercvs/usercvs.service';
import { UserCV } from 'src/usercvs/entities/usercv.entity';
import { OnlineCVsService } from 'src/online-cvs/online-cvs.service';
import {
  OnlineCV,
  OnlineCvGenerationMode,
} from 'src/online-cvs/entities/online-cv.entity';
import { extractOnlineCvStructuredFields } from 'src/online-cvs/online-cv-snapshot.utils';
import { Role } from 'src/decorator/customize';
import aqp from 'api-query-params';
import { NotificationsService } from 'src/notifications/notifications.service';
import {
  NotificationTargetType,
  NotificationType,
} from 'src/notifications/entities/notification.entity';
import { CVProcessingService } from 'src/ai-matching/cv-processing.service';
import { getJobSourceVersion } from 'src/job-indexing/job-indexing.normalization';
import { JobsService } from 'src/jobs/jobs.service';
import { Job } from 'src/jobs/entities/job.entity';
import {
  ICandidateMatchResult,
  IAIRankingResponse,
  INoConsentCandidateItem,
} from 'src/ai-matching/dto/ai-match-result.dto';
import { CreateNotificationDto } from 'src/notifications/dto/create-notification.dto';
import { ApplicationAiConsentEvent } from './entities/application-ai-consent-event.entity';
import {
  APPLICATION_AI_RANKING_CONSENT_SOURCE,
  getApplicationAiRankingConsentPolicy,
} from './application-ai-consent.policy';
import { AiCvConsentsService } from 'src/ai-consents/ai-cv-consents.service';
import {
  AiCvConsentScope,
  AI_CV_CONSENT_ERROR_MESSAGES,
} from 'src/ai-consents/ai-cv-consent.policy';

@Injectable()
export class ApplicationsService implements OnModuleInit {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,

    @InjectRepository(CVMatchResult)
    private readonly cvMatchResultRepo: Repository<CVMatchResult>,

    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,

    @InjectRepository(ApplicationAiConsentEvent)
    private readonly applicationConsentEventRepo: Repository<ApplicationAiConsentEvent>,
    private readonly dataSource: DataSource,

    private readonly usersService: UsersService,
    private readonly userCVsService: UserCVsService,
    private readonly notificationsService: NotificationsService,
    private readonly cvProcessingService: CVProcessingService,
    _configService: ConfigService,
    @Inject(forwardRef(() => JobsService))
    private readonly jobsService: JobsService,

    @InjectQueue('mail-queue')
    private readonly mailQueue: Queue,
    private readonly aiCvConsentsService: AiCvConsentsService,

    @Optional()
    private readonly onlineCVsService?: OnlineCVsService,
    @Optional()
    private readonly aiServiceClient?: AiServiceClient,
  ) {}

  async onModuleInit() {
    try {
      await this.applicationRepo.query(
        `ALTER TYPE "applications_status_enum" ADD VALUE IF NOT EXISTS 'CONSIDERING';`,
      );
    } catch (e) {
      // Ignore if not supported or already added
    }
  }

  // User applies for a job with selected CV (supports both UserCV & OnlineCV independently)
  async create(createApplicationDto: CreateApplicationDto, user: IUser) {
    const { cvId, cvSource, jobId, companyId, coverLetter } =
      createApplicationDto;

    // 1. Resolve CV independently: check uploaded UserCV or OnlineCV without bridging rows
    let userCv: UserCV | null = null;
    let onlineCv: OnlineCV | null = null;

    if (cvSource !== 'online') {
      try {
        userCv = await this.userCVsService.findOne(cvId, user);
      } catch {
        userCv = null;
      }
    }

    if (!userCv && cvSource !== 'upload' && this.onlineCVsService) {
      try {
        onlineCv = await this.onlineCVsService.findOne(cvId, user);
      } catch {
        onlineCv = null;
      }
    }

    if (!userCv && !onlineCv) {
      throw new NotFoundException('CV không tồn tại hoặc không thuộc về bạn');
    }

    // If online CV does not have exported pdfUrl yet, trigger background export
    if (
      onlineCv &&
      onlineCv.generationMode !== OnlineCvGenerationMode.EDITOR_ONLY &&
      !onlineCv.pdfUrl
    ) {
      this.onlineCVsService
        ?.exportToPdf(onlineCv._id, user)
        .catch((err) =>
          this.logger.warn(
            `Background PDF generation on apply failed: ${err?.message}`,
          ),
        );
    }

    const job = await this.jobsService.findOne(jobId);
    if (!job) {
      throw new BadRequestException('Công việc không tồn tại');
    }
    const canonicalCompanyId = job.company?._id;
    if (!canonicalCompanyId) {
      throw new BadRequestException('Công việc chưa có công ty hợp lệ');
    }
    if (companyId !== canonicalCompanyId) {
      throw new BadRequestException('Công ty không khớp với công việc');
    }

    const existingApps =
      typeof this.applicationRepo.find === 'function'
        ? await this.applicationRepo.find({
            where: {
              userId: user._id,
              jobId,
              isDeleted: false,
              deletedAt: IsNull(),
            },
            order: { createdAt: 'DESC', updatedAt: 'DESC' },
          })
        : [];
    const passedApp = existingApps.find((app) =>
      ApplicationStateMachine.isPassed(app.status),
    );
    if (passedApp) {
      throw new BadRequestException(
        'Hồ sơ của bạn đã đạt yêu cầu cho vị trí này, không thể ứng tuyển lại.',
      );
    }
    const latestApp = existingApps[0];
    if (latestApp && !ApplicationStateMachine.canReapply(latestApp.status)) {
      throw new BadRequestException(
        'Bạn đã ứng tuyển công việc này rồi. Chỉ có thể ứng tuyển lại khi đơn trước đó đã rút hoặc bị từ chối.',
      );
    }

    const application = this.applicationRepo.create({
      cvId: userCv ? userCv._id : null,
      onlineCvId: onlineCv ? onlineCv._id : null,
      userId: user._id,
      jobId,
      companyId: canonicalCompanyId,
      coverLetter,
      status: ApplicationStatus.PENDING,
      history: [
        {
          status: ApplicationStatus.PENDING,
          updatedAt: new Date(),
          updatedBy: {
            _id: user._id,
            email: user.email,
          },
        },
      ],
      createdBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const aiConsentGranted = createApplicationDto.aiRankingConsent === true;
    const policy = getApplicationAiRankingConsentPolicy();
    const submittedAt = new Date();
    application.aiRankingConsentGranted = aiConsentGranted;
    application.aiRankingConsentVersion = aiConsentGranted
      ? policy.consentVersion
      : null;
    application.aiRankingConsentPolicyHash = aiConsentGranted
      ? policy.policyHash
      : null;
    application.aiRankingConsentAt = aiConsentGranted ? submittedAt : null;

    const savedApplication = await this.dataSource.transaction(
      async (manager) => {
        const applicationRepo = manager.getRepository(Application);
        const consentEventRepo = manager.getRepository(
          ApplicationAiConsentEvent,
        );
        const saved = await applicationRepo.save(application);
        await consentEventRepo.save(
          consentEventRepo.create({
            applicationId: saved._id,
            userId: user._id,
            granted: aiConsentGranted,
            consentVersion: aiConsentGranted ? policy.consentVersion : null,
            policyHash: aiConsentGranted ? policy.policyHash : null,
            source: APPLICATION_AI_RANKING_CONSENT_SOURCE,
            occurredAt: submittedAt,
          }),
        );
        return saved;
      },
    );

    // Queue only opaque IDs and version/hash consent fences when consented. The
    // worker reloads all CV, application and job content from PostgreSQL.
    if (aiConsentGranted) {
      try {
        await this.cvProcessingService.enqueueEligibleApplication(
          savedApplication._id,
        );
      } catch {
        this.logger.warn(
          `Failed to queue CV processing for application ${savedApplication._id}`,
        );
      }
    }

    const applicationInDb = await this.applicationRepo.findOne({
      where: { _id: savedApplication._id },
      relations: ['job', 'company', 'user'],
    });

    if (applicationInDb) {
      const recipientUserIds = new Set<string>();

      if (applicationInDb.companyId) {
        const hrs = await this.usersService.findAllByCompanyId(
          applicationInDb.companyId,
        );
        if (hrs && hrs.length > 0) {
          hrs.forEach((hr: any) => {
            if (hr?._id) recipientUserIds.add(hr._id.toString());
          });
        }
      }

      if (applicationInDb.job?.createdBy?._id) {
        recipientUserIds.add(applicationInDb.job.createdBy._id.toString());
      }

      for (const hrUserId of recipientUserIds) {
        const notiObj: CreateNotificationDto = {
          userId: hrUserId,
          title: 'Đơn ứng tuyển mới',
          content: `Ứng viên ${
            applicationInDb.user?.name || 'mới'
          } vừa nộp hồ sơ ứng tuyển vào vị trí "${
            applicationInDb.job?.name || ''
          }".`,
          type: NotificationType.RESUME,
          targetType: NotificationTargetType.APPLICATION,
          targetId: savedApplication._id.toString(),
          data: {
            applicationId: savedApplication._id.toString(),
            jobId: applicationInDb.jobId.toString(),
          },
        };

        await this.notificationsService.create(notiObj);
      }
    }

    return {
      _id: savedApplication._id,
      createdAt: savedApplication.createdAt,
    };
  }

  // Get all applications (Admin/HR)
  async findAll(qs: any, user: IUser) {
    user = { ...user, role: await this.assertApplicationListRole(user) };
    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;

    const userInfo = await this.usersService.findOne(user._id);

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.applicationRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.cv', 'cv')
      .leftJoinAndSelect('app.onlineCv', 'onlineCv')
      .leftJoinAndSelect('app.user', 'user')
      .leftJoinAndSelect('app.company', 'company')
      .leftJoinAndSelect('app.job', 'job')
      .where('app.isDeleted = :isDeleted', { isDeleted: false });
    this.includeSoftDeletedRelations(queryBuilder);

    if (user.role === Role.HR) {
      if (!userInfo.company || !userInfo.company._id) {
        return {
          meta: {
            current,
            pageSize: limit,
            pages: 0,
            total: 0,
          },
          result: [],
        };
      }
      queryBuilder.andWhere('app.companyId = :companyId', {
        companyId: userInfo.company._id,
      });
    } else if (filter.companyId) {
      queryBuilder.andWhere('app.companyId = :companyId', {
        companyId: filter.companyId,
      });
    }

    if (filter.status) {
      queryBuilder.andWhere('app.status = :status', { status: filter.status });
    }

    if (sort) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `app.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
    } else {
      queryBuilder.orderBy('app.createdAt', 'DESC');
    }

    const [applications, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);
    const scores = await this.loadApplicationScores(applications);

    // Format fields with populated aliases for backward compatibility
    const formatted = applications.map((app) => ({
      ...this.applicationListFields(app),
      aiScore: scores.get(app._id),
      ...this.formatSafeApplicationRelations(app),
    }));

    return {
      meta: {
        current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: formatted,
    };
  }

  // Get applications by job (for HR to review)
  async findByJob(jobId: string, qs: any, user: IUser) {
    user = { ...user, role: await this.assertApplicationListRole(user) };
    const job = await this.jobsService.findOneForInternal(jobId);

    if (user.role === Role.HR) {
      const userInfo = await this.usersService.findOne(user._id);
      if (!userInfo.company || !userInfo.company._id) {
        return {
          meta: {
            current: 1,
            pageSize: 10,
            pages: 0,
            total: 0,
          },
          result: [],
        };
      }
      if (job.company?._id?.toString() !== userInfo.company._id.toString()) {
        throw new BadRequestException(
          'Bạn không có quyền xem ứng viên của công việc này',
        );
      }
    }

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.applicationRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.cv', 'cv')
      .leftJoinAndSelect('app.onlineCv', 'onlineCv')
      .leftJoinAndSelect('app.user', 'user')
      .where('app.jobId = :jobId', { jobId })
      .leftJoinAndSelect('app.company', 'company')
      .leftJoinAndSelect('app.job', 'job')
      .andWhere('app.isDeleted = :isDeleted', { isDeleted: false });
    this.includeSoftDeletedRelations(queryBuilder);

    if (qs.status) {
      queryBuilder.andWhere('app.status = :status', { status: qs.status });
    }

    queryBuilder.orderBy('app.createdAt', 'DESC');

    const [applications, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);
    const scores = await this.loadApplicationScores(
      applications.map((app) => Object.assign(app, { job })),
    );

    const formatted = applications.map((app) => ({
      ...this.applicationListFields(app),
      aiScore: scores.get(app._id),
      ...this.formatSafeApplicationRelations(app, job),
    }));

    return {
      meta: {
        current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: formatted,
    };
  }

  private async assertApplicationListRole(user: IUser): Promise<Role> {
    const { role, limits } = await this.usersService.getUserEntitlements(user);
    if (
      (role !== Role.HR && role !== Role.ADMIN) ||
      !limits.canExportAiScores
    ) {
      throw new ForbiddenException('Only HR and admins can list applications');
    }
    return role;
  }

  private applicationListFields(app: Application) {
    return {
      _id: app._id,
      cvId: app.cvId,
      onlineCvId: app.onlineCvId ?? null,
      userId: app.userId,
      companyId: app.companyId,
      jobId: app.jobId,
      coverLetter: app.coverLetter,
      status: app.status,
      version: app.version,
      withdrawnAt: app.withdrawnAt,
      withdrawReason: app.withdrawReason,
      history: app.history,
      createdAt: app.createdAt,
      updatedAt: app.updatedAt,
      createdBy: app.createdBy,
      updatedBy: app.updatedBy,
      deletedBy: app.deletedBy,
      isDeleted: app.isDeleted,
      deletedAt: app.deletedAt,
      aiRankingConsentGranted: app.aiRankingConsentGranted,
      aiRankingConsentVersion: app.aiRankingConsentVersion,
      aiRankingConsentPolicyHash: app.aiRankingConsentPolicyHash,
      aiRankingConsentAt: app.aiRankingConsentAt,
    };
  }

  private async loadApplicationScores(
    applications: Application[],
  ): Promise<Map<string, ApplicationAiScoreSummary>> {
    const summaries = new Map<string, ApplicationAiScoreSummary>();
    if (!applications.length) return summaries;
    const results = await this.cvMatchResultRepo.find({
      where: {
        applicationId: In(applications.map((app) => app._id)),
        isDeleted: false,
      },
      select: {
        applicationId: true,
        cvId: true,
        onlineCvId: true,
        userId: true,
        jobId: true,
        status: true,
        matchScore: true,
        contentHash: true,
        jobSourceVersion: true,
        scoringVersion: true,
        normalizationVersion: true,
        compatibility: true,
      },
    });
    const byApplication = new Map(results.map((r) => [r.applicationId, r]));
    for (const app of applications) {
      const result = byApplication.get(app._id);
      summaries.set(app._id, applicationAiScore(app, result));
    }
    return summaries;
  }

  private includeSoftDeletedRelations(queryBuilder: any): void {
    if (typeof queryBuilder?.withDeleted === 'function') {
      queryBuilder.withDeleted();
      queryBuilder.andWhere('app.deletedAt IS NULL');
    }
  }

  private formatSafeApplicationRelations(
    app: Application,
    fallbackJob?: Partial<Job> | null,
  ) {
    const effectiveJob = app.job || fallbackJob;
    const onlineFields = app.onlineCv
      ? extractOnlineCvStructuredFields(app.onlineCv)
      : null;
    return {
      onlineCvId: app.onlineCvId ?? null,
      cvId: app.cv
        ? {
            _id: app.cv._id,
            url: app.cv.url,
            title: app.cv.title,
            fileType: app.cv.fileType,
            skills: Array.isArray(app.cv.skills) ? app.cv.skills : [],
            education: Array.isArray(app.cv.education) ? app.cv.education : [],
            experience: Array.isArray(app.cv.experience)
              ? app.cv.experience
              : [],
            certificates: Array.isArray(app.cv.certificates)
              ? app.cv.certificates
              : [],
          }
        : app.onlineCv && onlineFields
        ? {
            _id: app.onlineCv._id,
            url: app.onlineCv.pdfUrl || '',
            title: onlineFields.title,
            fileType: 'online',
            skills: onlineFields.skills,
            education: onlineFields.education,
            experience: onlineFields.experience,
            certificates: onlineFields.certificates,
          }
        : app.cvId ?? app.onlineCvId ?? null,
      userId: app.user
        ? {
            _id: app.user._id,
            name: app.user.name,
            email: app.user.email,
            avatar: app.user.avatar,
            address: app.user.address,
            gender: app.user.gender,
            age: app.user.age,
          }
        : app.userId,
      companyId: app.company
        ? {
            _id: app.company._id,
            name: app.company.name,
            logo: app.company.logo,
          }
        : app.companyId,
      jobId: effectiveJob
        ? {
            _id: effectiveJob._id,
            name: effectiveJob.name,
            salary: effectiveJob.salary,
            level: effectiveJob.level,
            location: effectiveJob.location,
            workingModel: effectiveJob.workingModel,
            isDeleted: Boolean(
              effectiveJob.isDeleted || effectiveJob.deletedAt,
            ),
            deletedAt: effectiveJob.deletedAt ?? null,
          }
        : app.jobId,
    };
  }

  // Get user's own applications (includes AI match score only for Candidate Premium / Admin)
  async findByUser(user: IUser) {
    const applications = await this.applicationRepo.find({
      where: { userId: user._id, isDeleted: false, deletedAt: IsNull() },
      relations: ['cv', 'onlineCv', 'user', 'company', 'job'],
      withDeleted: true,
      order: { createdAt: 'DESC' },
    });

    const scores = await this.loadApplicationScores(applications);
    const entitlements =
      typeof this.usersService.getUserEntitlements === 'function'
        ? await this.usersService.getUserEntitlements(user._id)
        : null;
    const canViewAiScore = Boolean(
      entitlements &&
        (entitlements.role === Role.ADMIN ||
          (entitlements.isPremium &&
            entitlements.premiumPlan === PremiumPlan.CANDIDATE_PREMIUM)),
    );

    return applications.map((app) => {
      const scoreSummary = scores.get(app._id);
      const isCompleted =
        scoreSummary?.status === 'COMPLETED' &&
        typeof scoreSummary.overallScore === 'number';

      if (canViewAiScore) {
        return {
          ...app,
          ...this.formatSafeApplicationRelations(app),
          aiScore: scoreSummary,
          matchScore: isCompleted
            ? Math.round((scoreSummary.overallScore as number) * 100)
            : undefined,
          aiScoreLocked: false,
        };
      }

      return {
        ...app,
        ...this.formatSafeApplicationRelations(app),
        aiScoreLocked: Boolean(app.aiRankingConsentGranted),
      };
    });
  }

  // Get one application
  async findOne(id: string, user?: IUser) {
    const app = await this.applicationRepo.findOne({
      where: { _id: id, isDeleted: false, deletedAt: IsNull() },
      relations: ['cv', 'onlineCv', 'user', 'company', 'job'],
      withDeleted: true,
    });

    if (!app) {
      throw new NotFoundException('Đơn ứng tuyển không tồn tại');
    }

    if (user) {
      const isAdmin = user.role === Role.ADMIN;
      const isCandidateOwner = app.userId === user._id;
      const isSameCompanyHr =
        user.role === Role.HR &&
        Boolean(user.company?._id) &&
        app.companyId === user.company._id;
      if (!isAdmin && !isCandidateOwner && !isSameCompanyHr) {
        throw new ForbiddenException(
          'Bạn không có quyền xem đơn ứng tuyển này.',
        );
      }
    }

    return {
      ...app,
      ...this.formatSafeApplicationRelations(app),
    };
  }

  // Mark application as viewed by HR (transitions from PENDING -> REVIEWING and sends realtime socket notification)
  async markAsViewed(id: string, user: IUser) {
    const application = await this.applicationRepo.findOne({
      where: { _id: id, isDeleted: false, deletedAt: IsNull() },
      relations: ['job', 'company', 'user'],
      withDeleted: true,
    });

    if (!application) {
      throw new NotFoundException('Đơn ứng tuyển không tồn tại');
    }

    if (application.status === ApplicationStatus.PENDING) {
      const history = application.history || [];
      history.push({
        status: ApplicationStatus.REVIEWING,
        updatedAt: new Date(),
        updatedBy: {
          _id: user._id,
          email: user.email,
        },
      });

      await this.applicationRepo.update(id, {
        status: ApplicationStatus.REVIEWING,
        history,
        updatedBy: {
          _id: user._id,
          email: user.email,
        },
      });

      const notiObj: CreateNotificationDto = {
        userId: application.userId,
        title: 'Nhà tuyển dụng đã xem CV của bạn',
        content: `Nhà tuyển dụng từ công ty ${
          application.company?.name || 'Doanh nghiệp'
        } đã mở xem hồ sơ ứng tuyển của bạn cho vị trí ${
          application.job?.name || ''
        }.`,
        type: NotificationType.RESUME,
        targetType: NotificationTargetType.APPLICATION,
        targetId: application._id,
        data: {
          applicationId: application._id,
          jobId: application.jobId,
          companyId: application.companyId,
          status: ApplicationStatus.REVIEWING,
        },
      };

      await this.notificationsService.create(notiObj);
    }

    return await this.findOne(id);
  }

  // Update application status (HR/Admin) -> sends realtime socket notification + pushes to Bull Queue for email
  // Update application status (HR/Admin) -> validates state machine, sends realtime socket notification + optional email
  async updateStatus(
    id: string,
    updateDto: UpdateApplicationStatusDto,
    user: IUser,
  ) {
    const application = await this.applicationRepo.findOne({
      where: { _id: id, isDeleted: false, deletedAt: IsNull() },
      relations: ['job', 'company', 'user'],
      withDeleted: true,
    });

    if (!application) {
      throw new NotFoundException('Đơn ứng tuyển không tồn tại');
    }

    // Authorization: If HR, ensure belongs to the same company
    if (user.role === Role.HR) {
      const userCompanyId = user.company?._id;
      if (!userCompanyId || application.companyId !== userCompanyId) {
        throw new ForbiddenException(
          'Bạn không có quyền thao tác trên đơn ứng tuyển của công ty khác.',
        );
      }
    }

    // Optimistic locking check
    if (
      updateDto.expectedVersion !== undefined &&
      application.version !== updateDto.expectedVersion
    ) {
      throw new ConflictException(
        `Đơn ứng tuyển đã bị cập nhật bởi người khác (phiên bản: ${application.version}). Vui lòng tải lại trang.`,
      );
    }

    // State machine transition validation
    ApplicationStateMachine.validateTransition({
      currentStatus: application.status,
      targetStatus: updateDto.status,
      userRole: user.role,
      isOwner: application.userId === user._id,
      reason: updateDto.reason,
    });

    const history = application.history || [];
    history.push({
      status: updateDto.status,
      updatedAt: new Date(),
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
      reason: updateDto.reason,
      note: updateDto.note,
    });

    application.status = updateDto.status;
    application.history = history;
    application.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.applicationRepo.save(application);

    // Create In-App Notification for candidate
    const notiObj: CreateNotificationDto = {
      userId: application.userId,
      title: '',
      content: '',
      type: NotificationType.RESUME,
      targetType: NotificationTargetType.APPLICATION,
      targetId: application._id,
      data: {
        applicationId: application._id,
        jobId: application.jobId,
        companyId: application.companyId,
        status: updateDto.status,
      },
    };

    switch (updateDto.status) {
      case ApplicationStatus.REVIEWING:
        notiObj.title = 'Nhà tuyển dụng đã xem CV của bạn';
        notiObj.content = `Nhà tuyển dụng từ công ty ${
          application.company?.name || ''
        } đã xem hồ sơ ứng tuyển của bạn cho vị trí ${
          application.job?.name || ''
        }.`;
        await this.notificationsService.create(notiObj);
        break;

      case ApplicationStatus.CONSIDERING:
        notiObj.title = 'Hồ sơ ứng tuyển đang được Cân nhắc';
        notiObj.content = `Nhà tuyển dụng từ công ty ${
          application.company?.name || ''
        } đã đánh giá CV của bạn cho vị trí ${
          application.job?.name || ''
        } là Cân nhắc.`;
        await this.notificationsService.create(notiObj);
        break;

      case ApplicationStatus.INTERVIEWING:
        notiObj.title = 'Hồ sơ đã chuyển sang giai đoạn Phỏng vấn';
        notiObj.content = `Nhà tuyển dụng từ công ty ${
          application.company?.name || ''
        } đã chuyển hồ sơ của bạn cho vị trí ${
          application.job?.name || ''
        } sang vòng phỏng vấn.`;
        await this.notificationsService.create(notiObj);
        break;

      case ApplicationStatus.SUITABLE:
      case ApplicationStatus.APPROVED:
        notiObj.title = 'Hồ sơ của bạn được đánh giá Phù hợp';
        notiObj.content = `Nhà tuyển dụng từ công ty ${
          application.company?.name || ''
        } đã đánh giá CV của bạn cho vị trí ${
          application.job?.name || ''
        } là Phù hợp.`;
        await this.notificationsService.create(notiObj);
        break;

      case ApplicationStatus.REJECTED:
        notiObj.title = 'Thông báo kết quả ứng tuyển';
        notiObj.content = `Nhà tuyển dụng từ công ty ${
          application.company?.name || ''
        } đã gửi thông báo kết quả cho vị trí ${application.job?.name || ''}.`;
        await this.notificationsService.create(notiObj);
        break;
    }

    // Email delivery:
    // 1. If INTERVIEWING: send email only if sendEmail is explicitly true (or custom email provided)
    // 2. If CONSIDERING, SUITABLE, REJECTED: send standard notification email
    const shouldSendEmail =
      updateDto.status === ApplicationStatus.INTERVIEWING
        ? updateDto.sendEmail === true || !!updateDto.customEmailContent
        : [
            ApplicationStatus.CONSIDERING,
            ApplicationStatus.SUITABLE,
            ApplicationStatus.APPROVED,
            ApplicationStatus.REJECTED,
          ].includes(updateDto.status);

    if (shouldSendEmail) {
      try {
        let candidateEmail = application.user?.email;
        let candidateName = application.user?.name;

        if (!candidateEmail) {
          const userEntity = await this.usersService.findOne(
            application.userId,
          );
          candidateEmail = userEntity?.email;
          candidateName = userEntity?.name;
        }

        if (candidateEmail) {
          await this.mailQueue.add(
            'send-application-status-email',
            {
              candidateEmail,
              candidateName: candidateName || 'Ứng viên',
              jobTitle: application.job?.name || 'Vị trí tuyển dụng',
              companyName: application.company?.name || 'Doanh nghiệp',
              status: updateDto.status,
              note: updateDto.note,
              customSubject: updateDto.customEmailSubject,
              customContent: updateDto.customEmailContent,
            },
            {
              attempts: 3,
              backoff: {
                type: 'exponential',
                delay: 2000,
              },
              removeOnComplete: true,
            },
          );
          this.logger.log(
            `Enqueued application status email for ${candidateEmail} (status: ${updateDto.status})`,
          );
        }
      } catch (err) {
        this.logger.error(`Failed to enqueue email job: ${err.message}`);
      }
    }

    return await this.findOne(id);
  }

  // Candidate withdraws application when in PENDING status
  async withdraw(id: string, withdrawDto: WithdrawApplicationDto, user: IUser) {
    const application = await this.applicationRepo.findOne({
      where: { _id: id, isDeleted: false },
      relations: ['job', 'company', 'user'],
    });

    if (!application) {
      throw new NotFoundException('Đơn ứng tuyển không tồn tại');
    }

    // Ownership check
    const isOwner = application.userId === user._id;
    if (!isOwner && user.role !== Role.ADMIN) {
      throw new ForbiddenException('Bạn không có quyền rút đơn ứng tuyển này.');
    }

    // Optimistic lock check
    if (
      withdrawDto?.expectedVersion !== undefined &&
      application.version !== withdrawDto.expectedVersion
    ) {
      throw new ConflictException(
        `Đơn ứng tuyển đã bị thay đổi bởi phiên làm việc khác (phiên bản: ${application.version}). Vui lòng tải lại trang.`,
      );
    }

    // State machine check: only PENDING can be withdrawn
    ApplicationStateMachine.validateTransition({
      currentStatus: application.status,
      targetStatus: ApplicationStatus.WITHDRAWN,
      userRole: user.role,
      isOwner: true,
      reason: withdrawDto?.reason,
    });

    const history = application.history || [];
    history.push({
      status: ApplicationStatus.WITHDRAWN,
      updatedAt: new Date(),
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
      reason: withdrawDto?.reason || 'Ứng viên chủ động rút đơn',
    });

    application.status = ApplicationStatus.WITHDRAWN;
    application.withdrawnAt = new Date();
    application.withdrawReason =
      withdrawDto?.reason || 'Ứng viên chủ động rút đơn';
    application.history = history;
    application.updatedBy = {
      _id: user._id,
      email: user.email,
    };

    await this.applicationRepo.save(application);
    await this.cvMatchResultRepo.delete({ applicationId: id });

    // Notify HR users belonging to the company
    if (application.companyId) {
      try {
        const hrUsers = await this.usersService.findAllByCompanyId(
          application.companyId,
        );
        for (const hr of hrUsers) {
          await this.notificationsService.create({
            userId: hr._id,
            title: 'Ứng viên đã rút hồ sơ ứng tuyển',
            content: `Ứng viên ${
              application.user?.name || ''
            } đã rút hồ sơ ứng tuyển vị trí ${application.job?.name || ''}.`,
            type: NotificationType.APPLICATION,
            targetType: NotificationTargetType.APPLICATION,
            targetId: application._id,
            data: {
              applicationId: application._id,
              jobId: application.jobId,
              status: ApplicationStatus.WITHDRAWN,
            },
          });
        }
      } catch (err) {
        this.logger.error(`Failed to notify HR of withdrawal: ${err.message}`);
      }
    }

    return await this.findOne(id);
  }

  // Delete application (admin soft-delete or legacy user withdrawal fallback)
  async remove(id: string, user: IUser) {
    const application = await this.applicationRepo.findOne({
      where: {
        _id: id,
        isDeleted: false,
      },
    });

    if (!application) {
      throw new BadRequestException('Đơn ứng tuyển không tồn tại');
    }

    // If candidate calls delete and it is still PENDING, treat as proper withdrawal
    if (
      application.userId === user._id &&
      application.status === ApplicationStatus.PENDING
    ) {
      return await this.withdraw(
        id,
        { reason: 'Ứng viên hủy đơn ứng tuyển' },
        user,
      );
    }

    // Only Admin can hard soft-delete non-pending or other user's application
    if (user.role !== Role.ADMIN) {
      throw new ForbiddenException('Bạn không có quyền xóa đơn ứng tuyển này.');
    }

    await this.applicationRepo.update(id, {
      isDeleted: true,
      deletedAt: new Date(),
      deletedBy: {
        _id: user._id,
        email: user.email,
      },
    });

    await this.cvMatchResultRepo.delete({ applicationId: id });

    return await this.applicationRepo.softDelete(id);
  }

  // Count applications by status for a company
  async countByCompany(companyId: string) {
    const stats = await this.applicationRepo
      .createQueryBuilder('app')
      .select('app.status', '_id')
      .addSelect('COUNT(app._id)', 'count')
      .where('app.companyId = :companyId', { companyId })
      .andWhere('app.isDeleted = :isDeleted', { isDeleted: false })
      .groupBy('app.status')
      .getRawMany();

    return stats.map((s) => ({
      _id: s._id,
      count: parseInt(s.count, 10),
    }));
  }

  // Count applications by job
  async countByJob(jobId: string) {
    return await this.applicationRepo.count({
      where: {
        jobId,
        isDeleted: false,
      },
    });
  }

  /**
   * AI-powered ranking of candidates for a specific job
   */
  async getAIRankedCandidates(
    jobId: string,
    topN = 10,
    user: IUser,
  ): Promise<IAIRankingResponse> {
    if (!Number.isInteger(topN) || topN < 1) {
      throw new BadRequestException('topN must be a positive integer');
    }
    const entitlements = await this.usersService.getUserEntitlements(user._id);
    if (!entitlements.limits.canViewAiRanking) {
      throw new ForbiddenException('Bạn không có quyền xem xếp hạng AI');
    }
    const job = await this.jobsService.findOneForInternal(jobId);
    if (!job) {
      throw new NotFoundException('Công việc không tồn tại');
    }

    if (entitlements.role === Role.HR) {
      const userInfo = await this.usersService.findOne(user._id);
      if (
        !userInfo.company ||
        !userInfo.company._id ||
        job.company?._id?.toString() !== userInfo.company._id.toString()
      ) {
        throw new BadRequestException(
          'Bạn không có quyền truy cập dữ liệu của công việc này',
        );
      }
    }

    const totalApplications = await this.applicationRepo.count({
      where: {
        jobId,
        isDeleted: false,
      },
    });

    if (totalApplications === 0) {
      return {
        jobId,
        jobName: job.name,
        totalApplications: 0,
        rankedCandidates: [],
        noConsentCount: 0,
        noConsentCandidates: [],
        processedAt: new Date().toISOString(),
      };
    }

    const canonicalCompany = job.company?._id
      ? await this.companyRepo.findOne({
          where: { _id: job.company._id },
          withDeleted: true,
        })
      : null;
    if (!canonicalCompany) {
      throw new NotFoundException('Công ty của công việc không tồn tại');
    }
    const currentJobSourceVersion = getJobSourceVersion(job, canonicalCompany);
    await this.cvProcessingService.reprocessDegradedCVs(jobId);
    const [rankedResults, noConsentApps] = await Promise.all([
      this.cvProcessingService.getRankedCandidates(
        jobId,
        topN,
        currentJobSourceVersion,
      ),
      this.findUnconsentedApplicationsForJob(jobId),
    ]);

    const candidateResults: ICandidateMatchResult[] = rankedResults.map(
      (result) => {
        const userInfo = result.user;
        const cvInfo = result.cv;
        const onlineCvInfo = result.onlineCv;
        const onlineFields = onlineCvInfo
          ? extractOnlineCvStructuredFields(onlineCvInfo)
          : null;
        const appInfo = result.application;
        const evidenceVersion =
          result.scoringVersion === EVIDENCE_MATCH_SCORING_VERSION;
        const assessment = persistedEvidenceAssessment(result);

        return {
          applicationId: appInfo?._id || result.applicationId || '',
          candidateId: userInfo?._id || '',
          candidateName: userInfo?.name || 'Ẩn danh',
          candidateEmail: userInfo?.email || '',
          candidateAvatar: userInfo?.avatar,
          cvId: cvInfo?._id || onlineCvInfo?._id || '',
          ...(onlineCvInfo ? { onlineCvId: onlineCvInfo._id } : {}),
          cvTitle: cvInfo?.title || onlineFields?.title || 'CV',
          cvUrl: cvInfo?.url || onlineCvInfo?.pdfUrl || '',
          matchScore: evidenceVersion
            ? assessment?.required_score ?? null
            : result.matchScore,
          scoreKind: evidenceVersion
            ? EVIDENCE_MATCH_SCORING_VERSION
            : 'legacy',
          matchedSkills: entitlements.limits.canViewCandidateAiAnalysis
            ? result.matchedSkills || []
            : [],
          missingSkills: entitlements.limits.canViewCandidateAiAnalysis
            ? result.missingSkills || []
            : [],
          shortExplanation: entitlements.limits.canViewCandidateAiAnalysis
            ? result.explanation || ''
            : '',
          analysisAvailable: entitlements.limits.canViewCandidateAiAnalysis,
          ...(entitlements.limits.canViewCandidateAiAnalysis
            ? {
                aiAnalysis: mapHRMatchingAnalysis(result),
                analysisVersionKey: analysisVersionKey(result),
              }
            : {}),
          applicationStatus: appInfo?.status || 'PENDING',
          appliedAt: appInfo?.createdAt
            ? new Date(appInfo.createdAt).toISOString()
            : new Date().toISOString(),
        };
      },
    );

    const noConsentCandidates: INoConsentCandidateItem[] = noConsentApps.map(
      (app) => {
        const onlineFields = app.onlineCv
          ? extractOnlineCvStructuredFields(app.onlineCv)
          : null;
        return {
          applicationId: app._id,
          candidateId: app.user?._id || app.userId || '',
          candidateName: app.user?.name || 'Ẩn danh',
          candidateEmail: app.user?.email || '',
          candidateAvatar: app.user?.avatar,
          cvId: app.cv?._id || app.onlineCv?._id || app.cvId || '',
          ...(app.onlineCvId ? { onlineCvId: app.onlineCvId } : {}),
          cvTitle: app.cv?.title || onlineFields?.title || 'CV',
          cvUrl: app.cv?.url || app.onlineCv?.pdfUrl || '',
          applicationStatus: app.status || ApplicationStatus.PENDING,
          appliedAt: app.createdAt
            ? new Date(app.createdAt).toISOString()
            : new Date().toISOString(),
        };
      },
    );

    const processingStatus = await this.cvProcessingService.getProcessingStatus(
      jobId,
    );

    return {
      jobId,
      jobName: job.name,
      totalApplications,
      rankedCandidates: candidateResults,
      noConsentCount: noConsentCandidates.length,
      noConsentCandidates,
      processedAt: new Date().toISOString(),
      processingStatus,
    };
  }

  private async findUnconsentedApplicationsForJob(
    jobId: string,
  ): Promise<Application[]> {
    if (typeof this.applicationRepo?.createQueryBuilder !== 'function') {
      return [];
    }
    return this.applicationRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.user', 'user')
      .leftJoinAndSelect('app.cv', 'cv')
      .leftJoinAndSelect('app.onlineCv', 'onlineCv')
      .where('app.jobId = :jobId', { jobId })
      .andWhere('app.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('app.deletedAt IS NULL')
      .andWhere('app.status != :withdrawn', {
        withdrawn: ApplicationStatus.WITHDRAWN,
      })
      .andWhere(
        '(app.aiRankingConsentGranted IS NULL OR app.aiRankingConsentGranted = false)',
      )
      .andWhere('user.isDeleted = false')
      .andWhere('user.deletedAt IS NULL')
      .orderBy('app.createdAt', 'DESC')
      .getMany();
  }

  async getMatchAnalysis(
    jobId: string,
    applicationId: string,
    dto: MatchAnalysisDto,
    user: IUser,
  ): Promise<MatchAnalysisResponse> {
    const snapshot = async () => {
      const entitlement = await this.usersService.getUserEntitlements(user._id);
      if (
        ![Role.HR, Role.ADMIN].includes(entitlement.role as Role) ||
        !entitlement.limits.canViewCandidateAiAnalysis
      ) {
        throw new ForbiddenException(
          'Candidate AI analysis requires Premium access',
        );
      }
      const job = await this.jobsService
        .findOneForInternal(jobId)
        .catch((error: unknown) => {
          if (error instanceof NotFoundException)
            throw new ConflictException('Analysis is no longer current');
          throw error;
        });
      if (!job || job.isDeleted || job.deletedAt)
        throw new ConflictException('Analysis is no longer current');
      if (entitlement.role === Role.HR) {
        const hr = await this.usersService.findOne(user._id);
        if (!hr.company?._id || hr.company._id !== job.company?._id)
          throw new ForbiddenException('Job access denied');
      }
      const company = job.company?._id
        ? await this.companyRepo.findOne({
            where: { _id: job.company._id },
            withDeleted: true,
          })
        : null;
      if (!company || company.isDeleted || company.deletedAt)
        throw new ConflictException('Analysis is no longer current');
      const results = await this.cvProcessingService.getRankedCandidates(
        jobId,
        1,
        getJobSourceVersion(job, company),
        applicationId,
      );
      const result = results.find(
        (r) => r.applicationId === applicationId && r.jobId === jobId,
      );
      if (!result || analysisVersionKey(result) !== dto.analysisVersionKey)
        throw new ConflictException('Analysis is no longer current');
      return result;
    };
    const result = await snapshot();
    const policy = this.aiCvConsentsService.getPolicyMetadata(
      AiCvConsentScope.CV_MATCHING,
    );
    if (
      !(await this.aiCvConsentsService.hasValidConsent(
        result.userId,
        policy.scope,
        policy.consentVersion,
        policy.policyHash,
      ))
    ) {
      throw new ForbiddenException(
        AI_CV_CONSENT_ERROR_MESSAGES.INVALID_CONSENT,
      );
    }
    const assessment = persistedEvidenceAssessment(result);
    if (result.scoringVersion === EVIDENCE_MATCH_SCORING_VERSION && !assessment)
      throw new ConflictException('Analysis is no longer current');
    if (assessment) {
      await snapshot();
      const vi = dto.locale === 'vi';
      return {
        assessment,
        scoreKind: 'requirement-evidence-v1',
        analysisVersionKey: dto.analysisVersionKey,
        locale: dto.locale,
        source: 'deterministic_fallback',
        fallbackReason: null,
        narrativeVersion: 'match-narrative-v1',
        analysis: {
          summary: {
            text:
              assessment.required_score === null
                ? vi
                  ? 'Chưa đủ bằng chứng để tính tỷ lệ đáp ứng yêu cầu bắt buộc.'
                  : 'Insufficient evidence to calculate required requirement coverage.'
                : vi
                ? `Có bằng chứng đáp ứng ${assessment.required.met}/${assessment.required.total} yêu cầu bắt buộc.`
                : `Evidence supports ${assessment.required.met}/${assessment.required.total} required requirements.`,
            evidence: [],
          },
          strengths: assessment.criteria
            .filter((row) => row.status === 'met')
            .map((row) => ({ text: row.label, evidence: [row.id] })),
          pointsToVerify: assessment.criteria
            .filter((row) => row.status !== 'met')
            .map((row) => ({
              text: `${row.label} — ${
                row.status === 'unknown'
                  ? vi
                    ? 'Chưa đủ bằng chứng'
                    : 'Insufficient evidence'
                  : vi
                  ? 'Chưa đáp ứng'
                  : 'Not met'
              }`,
              evidence: [row.id],
            })),
        },
        evidenceLabels: Object.fromEntries(
          assessment.criteria.map((row) => [row.id, row.label]),
        ),
      };
    }
    const request: NarrativeRequest = {
      identity: {
        request_id: randomUUID(),
        trace_id: randomUUID(),
        operation_attempt_id: randomUUID(),
      },
      analysis_version_key: dto.analysisVersionKey,
      locale: dto.locale,
      narrative_version: 'match-narrative-v1',
      facts: narrativeFacts(result),
    };
    let analysis: MatchNarrative;
    let fallbackReason:
      | null
      | 'provider_unavailable'
      | 'provider_timeout'
      | 'invalid_output' = null;
    let denied = false;
    try {
      if (!this.aiServiceClient)
        throw new AiServiceError('AI_SERVICE_NOT_CONFIGURED');
      analysis = await this.aiServiceClient.analyzeMatch(request);
    } catch (error) {
      denied =
        error instanceof AiServiceError &&
        error.code === 'AI_SERVICE_AUTH_FAILED';
      fallbackReason =
        error instanceof AiServiceError && error.code === 'AI_SERVICE_TIMEOUT'
          ? 'provider_timeout'
          : error instanceof AiServiceError &&
            error.code === 'AI_INVALID_RESPONSE'
          ? 'invalid_output'
          : 'provider_unavailable';
      analysis = fallbackNarrative(request);
      this.logger.warn({
        event: 'match_narrative_fallback',
        reason: fallbackReason,
        accessDenied: denied,
      });
    }
    await snapshot();
    if (denied) throw new ForbiddenException('AI service access denied');
    const vi = dto.locale === 'vi';
    const evidenceLabels: Record<string, string> = {
      overall: vi ? 'Độ phù hợp tổng thể' : 'Overall match',
    };
    const componentLabels = {
      semantic: vi ? 'Nội dung chuyên môn' : 'Semantic relevance',
      skills: vi ? 'Kỹ năng' : 'Skills',
      experience: vi ? 'Kinh nghiệm' : 'Experience',
      location: vi ? 'Địa điểm (không tính điểm)' : 'Location (not scored)',
      work_mode: vi
        ? 'Hình thức làm việc (không tính điểm)'
        : 'Work mode (not scored)',
    };
    for (const [name, component] of Object.entries({
      ...request.facts.components,
      ...request.facts.compatibility,
    })) {
      if (component.available) evidenceLabels[name] = componentLabels[name];
    }
    const mapped = mapHRMatchingAnalysis(result);
    request.facts.matched_skill_refs.forEach((ref, i) => {
      evidenceLabels[ref] = mapped.matchedSkills[i];
    });
    request.facts.missing_required_skill_refs.forEach((ref, i) => {
      evidenceLabels[ref] = mapped.missingRequiredSkills[i];
    });
    return {
      analysisVersionKey: dto.analysisVersionKey,
      scoreKind: 'legacy',
      locale: dto.locale,
      source: fallbackReason
        ? ('deterministic_fallback' as const)
        : ('llm' as const),
      fallbackReason,
      narrativeVersion: 'match-narrative-v1' as const,
      analysis: {
        summary: analysis.summary,
        strengths: analysis.strengths,
        pointsToVerify: analysis.points_to_verify,
      },
      evidenceLabels,
    };
  }

  /** Search applications by CV content. */
  async searchByCV(
    jobId: string,
    query: {
      skills?: string;
      education?: string;
      address?: string;
      certificates?: string;
    },
    user: IUser,
  ) {
    const entitlements = await this.usersService.getUserEntitlements(user._id);
    if (!entitlements.limits.canUseAdvancedCandidateSearch) {
      throw new ForbiddenException('Tìm kiếm CV nâng cao yêu cầu HR Premium');
    }
    const job = await this.jobsService.findOneForInternal(jobId);
    if (!job) {
      throw new NotFoundException('Công việc không tồn tại');
    }

    if (entitlements.role === Role.HR) {
      const userInfo = await this.usersService.findOne(user._id);
      if (
        !userInfo.company ||
        !userInfo.company._id ||
        job.company?._id?.toString() !== userInfo.company._id.toString()
      ) {
        throw new BadRequestException(
          'Bạn không có quyền tìm kiếm ứng viên của công việc này',
        );
      }
    }

    const skillKeywords = query.skills
      ? query.skills
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const educationKeyword = query.education?.trim() || '';
    const addressKeyword = query.address?.trim() || '';
    const certificatesKeywords = query.certificates
      ? query.certificates
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    if (
      skillKeywords.length === 0 &&
      !educationKeyword &&
      !addressKeyword &&
      certificatesKeywords.length === 0
    ) {
      throw new BadRequestException(
        'Vui lòng nhập ít nhất một tiêu chí tìm kiếm',
      );
    }

    const queryBuilder = this.applicationRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.cv', 'cv')
      .leftJoinAndSelect('app.onlineCv', 'onlineCv')
      .leftJoinAndSelect('app.user', 'user')
      .where('app.jobId = :jobId', { jobId })
      .andWhere('app.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere(
        '(app.cvId IS NULL OR ((cv.isSearchable IS NULL OR cv.isSearchable = :isSearchable) AND (cv.isDeleted IS NULL OR cv.isDeleted = :cvNotDeleted)))',
        { isSearchable: true, cvNotDeleted: false },
      )
      .andWhere(
        '(app.onlineCvId IS NULL OR ((onlineCv.isSearchable IS NULL OR onlineCv.isSearchable = :onlineSearchable) AND (onlineCv.isDeleted IS NULL OR onlineCv.isDeleted = :onlineNotDeleted) AND onlineCv.deletedAt IS NULL))',
        { onlineSearchable: true, onlineNotDeleted: false },
      )
      .andWhere(
        '(user.allowRecruiterSearch IS NULL OR user.allowRecruiterSearch = :allowSearch)',
        { allowSearch: true },
      )
      .andWhere(
        '(user.isJobSeeking IS NULL OR user.isJobSeeking = :isJobSeeking)',
        { isJobSeeking: true },
      )
      .andWhere('user.isDeleted = :userNotDeleted', { userNotDeleted: false });

    // Build conditions for matching in PostgreSQL across uploaded UserCV & OnlineCV
    if (skillKeywords.length > 0) {
      const skillConds = skillKeywords.map(
        (sk, idx) =>
          `(EXISTS (SELECT 1 FROM unnest(cv.skills) s WHERE s ILIKE :sk_${idx}) OR cv.parsedText ILIKE :sk_${idx} OR CAST(onlineCv.skills AS text) ILIKE :sk_${idx} OR onlineCv.careerObjective ILIKE :sk_${idx} OR onlineCv.position ILIKE :sk_${idx})`,
      );
      const params: Record<string, string> = {};
      skillKeywords.forEach((sk, idx) => {
        params[`sk_${idx}`] = `%${sk}%`;
      });
      queryBuilder.andWhere(`(${skillConds.join(' OR ')})`, params);
    }

    if (educationKeyword) {
      queryBuilder.andWhere(
        `(EXISTS (SELECT 1 FROM unnest(cv.education) e WHERE e ILIKE :edu) OR cv.parsedText ILIKE :edu OR CAST(onlineCv.education AS text) ILIKE :edu)`,
        { edu: `%${educationKeyword}%` },
      );
    }

    if (addressKeyword) {
      queryBuilder.andWhere(
        `(user.address ILIKE :addr OR cv.parsedText ILIKE :addr OR onlineCv.address ILIKE :addr)`,
        { addr: `%${addressKeyword}%` },
      );
    }

    if (certificatesKeywords.length > 0) {
      const certConds = certificatesKeywords.map(
        (ct, idx) =>
          `(EXISTS (SELECT 1 FROM unnest(cv.certificates) c WHERE c ILIKE :ct_${idx}) OR cv.parsedText ILIKE :ct_${idx} OR CAST(onlineCv.certificates AS text) ILIKE :ct_${idx})`,
      );
      const params: Record<string, string> = {};
      certificatesKeywords.forEach((ct, idx) => {
        params[`ct_${idx}`] = `%${ct}%`;
      });
      queryBuilder.andWhere(`(${certConds.join(' OR ')})`, params);
    }

    queryBuilder
      .addSelect(
        `(CASE WHEN user.boostExpiresAt > NOW() THEN 1 ELSE 0 END)`,
        'user_is_boosted',
      )
      .orderBy('user_is_boosted', 'DESC')
      .addOrderBy('user.isPremium', 'DESC')
      .addOrderBy('user.createdAt', 'DESC')
      .addOrderBy('user._id', 'DESC')
      .addOrderBy('app.createdAt', 'DESC')
      .addOrderBy('app._id', 'DESC');

    const applications = await queryBuilder.getMany();

    const now = new Date();
    const enrichedResults = applications.map((app) => {
      const matchedSkills: string[] = [];
      const matchedEducation: string[] = [];
      const matchedCertificates: string[] = [];
      let matchedAddress = false;
      let matchedInParsedText = false;

      const onlineFields = app.onlineCv
        ? extractOnlineCvStructuredFields(app.onlineCv)
        : null;
      const cvSkills = app.cv?.skills?.length
        ? app.cv.skills
        : onlineFields?.skills || [];
      const cvEducation = app.cv?.education?.length
        ? app.cv.education
        : onlineFields?.education || [];
      const cvCertificates = app.cv?.certificates?.length
        ? app.cv.certificates
        : onlineFields?.certificates || [];
      const cvEntity = app.cv
        ? {
            _id: app.cv._id,
            title: app.cv.title,
            skills: cvSkills,
            education: cvEducation,
            certificates: cvCertificates,
            fileType: app.cv.fileType,
          }
        : app.onlineCv && onlineFields
        ? {
            _id: app.onlineCv._id,
            title: onlineFields.title,
            skills: cvSkills,
            education: cvEducation,
            certificates: cvCertificates,
            fileType: 'online',
          }
        : null;

      if (skillKeywords.length > 0 && cvSkills.length) {
        for (const skill of cvSkills) {
          if (
            skillKeywords.some((kw) =>
              skill.toLowerCase().includes(kw.toLowerCase()),
            )
          ) {
            matchedSkills.push(skill);
          }
        }
      }

      if (educationKeyword && cvEducation.length) {
        for (const edu of cvEducation) {
          if (edu.toLowerCase().includes(educationKeyword.toLowerCase())) {
            matchedEducation.push(edu);
          }
        }
      }

      if (addressKeyword && app.user?.address) {
        if (
          app.user.address.toLowerCase().includes(addressKeyword.toLowerCase())
        ) {
          matchedAddress = true;
        }
      }

      if (certificatesKeywords.length > 0 && cvCertificates.length) {
        for (const cert of cvCertificates) {
          if (
            certificatesKeywords.some((kw) =>
              cert.toLowerCase().includes(kw.toLowerCase()),
            )
          ) {
            matchedCertificates.push(cert);
          }
        }
      }

      if (
        matchedSkills.length === 0 &&
        matchedEducation.length === 0 &&
        !matchedAddress &&
        matchedCertificates.length === 0
      ) {
        matchedInParsedText = true;
      }

      const isBoosted = Boolean(
        app.user?.boostExpiresAt && new Date(app.user.boostExpiresAt) > now,
      );

      return {
        _id: app._id,
        status: app.status,
        coverLetter: app.coverLetter,
        createdAt: app.createdAt,
        onlineCvId: app.onlineCvId ?? null,
        cvId: cvEntity ?? app.cvId ?? app.onlineCvId ?? null,
        userId: app.user
          ? {
              _id: app.user._id,
              name: app.user.name,
              avatar: app.user.avatar,
              address: app.user.address,
              isVerified: app.user.isVerified || false,
              isPremium: app.user.isPremium || false,
              isBoosted,
              boostExpiresAt: app.user.boostExpiresAt || null,
            }
          : app.userId,
        matchInfo: {
          matchedSkills,
          matchedEducation,
          matchedAddress,
          matchedCertificates,
          matchedInParsedText,
        },
      };
    });

    return {
      total: enrichedResults.length,
      result: enrichedResults,
    };
  }

  // Candidate nudges/reminds HR about their application
  async remindHR(id: string, user: IUser) {
    const application = await this.applicationRepo.findOne({
      where: { _id: id, userId: user._id, isDeleted: false },
      relations: ['job', 'company'],
    });

    if (!application) {
      throw new NotFoundException(
        'Đơn ứng tuyển không tồn tại hoặc không thuộc quyền sở hữu của bạn',
      );
    }

    const recipientUserIds = new Set<string>();
    if (application.companyId) {
      const hrs = await this.usersService.findAllByCompanyId(
        application.companyId,
      );
      if (hrs && hrs.length > 0) {
        hrs.forEach((hr: any) => {
          if (hr?._id) recipientUserIds.add(hr._id.toString());
        });
      }
    }

    if (application.job?.createdBy?._id) {
      recipientUserIds.add(application.job.createdBy._id.toString());
    }

    const candidateName = user.name || 'Ứng viên';
    const jobName = application.job?.name || 'vị trí tuyển dụng';
    const companyName = application.company?.name || 'Doanh nghiệp';

    for (const hrUserId of recipientUserIds) {
      await this.notificationsService.create({
        userId: hrUserId,
        title: 'Lời nhắc phản hồi hồ sơ từ ứng viên',
        content: `Ứng viên ${candidateName} vừa gửi lời nhắc phản hồi cho hồ sơ ứng tuyển vị trí "${jobName}" tại ${companyName}.`,
        type: NotificationType.RESUME,
        targetType: NotificationTargetType.APPLICATION,
        targetId: application._id,
        data: {
          applicationId: application._id,
          jobId: application.jobId,
          isReminder: true,
          remindedAt: new Date().toISOString(),
        },
      });
    }

    return {
      success: true,
      message: 'Đã gửi lời nhắc chuyên nghiệp tới Nhà tuyển dụng',
    };
  }
}
