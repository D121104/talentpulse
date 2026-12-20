import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  Notification,
  NotificationTargetType,
  NotificationType,
} from 'src/notifications/entities/notification.entity';
import { NotificationsGateway } from 'src/notifications/notifications.gateway';
import { NotificationsService } from 'src/notifications/notifications.service';
import { User } from 'src/users/entities/user.entity';
import { UsersService } from 'src/users/users.service';
import { Company } from 'src/companies/entities/company.entity';
import { Job } from 'src/jobs/entities/job.entity';
import { RedisService } from 'src/redis/redis.service';
import { ElasticsearchService } from 'src/elasticsearch/elasticsearch.service';
import { JobSyncPayload } from 'src/elasticsearch/job-sync.processor';
import { JobIndexingService } from 'src/job-indexing/job-indexing.service';
import { Role } from 'src/decorator/customize';
import { IUser } from 'src/users/users.interface';
import { SlackAlertService } from './slack-alert.service';
import {
  AdminAuditLogData,
  CompanyTrustRatingEntry,
  CompanyTrustState,
  JobReportEntry,
  JobReportState,
  ModerationAction,
  ModerationAlertData,
  ModerationAlertKind,
  ModerationResolutionStatus,
  ModerationSeverity,
} from './moderation.types';
import {
  JobReportReason,
  ReportJobDto,
  ResolveActionEnum,
  ResolveModerationAlertDto,
  SubmitCompanyRatingDto,
} from './dto/moderation.dto';

const REPORT_REASON_LABELS: Record<JobReportReason, string> = {
  [JobReportReason.SCAM_FEE]: 'Yêu cầu đóng phí / đặt cọc',
  [JobReportReason.FAKE_COMPANY]: 'Mạo danh doanh nghiệp / thông tin sai',
  [JobReportReason.WRONG_SALARY_OR_DESC]: 'Sai lệch mức lương hoặc mô tả công việc',
  [JobReportReason.OFF_PLATFORM_SOLICITATION]: 'Dẫn dụ giao dịch ngoài nền tảng',
  [JobReportReason.INAPPROPRIATE_CONTENT]: 'Nội dung phản cảm / vi phạm pháp luật',
  [JobReportReason.OTHER]: 'Lý do khác',
};

const SEVERITY_RANK: Record<ModerationSeverity, number> = {
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

@Injectable()
export class ModerationService {
  private readonly logger = new Logger(ModerationService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepo: Repository<Notification>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(Job)
    private readonly jobRepo: Repository<Job>,
    private readonly slackAlertService: SlackAlertService,
    private readonly usersService: UsersService,
    private readonly notificationsService: NotificationsService,
    private readonly notificationsGateway: NotificationsGateway,
    @Optional() private readonly redisService?: RedisService,
    @Optional() private readonly elasticsearchService?: ElasticsearchService,
    @Optional() private readonly jobIndexingService?: JobIndexingService,
    @Optional()
    @InjectQueue('job-sync-es')
    private readonly jobSyncQueue?: Queue<JobSyncPayload>,
    @Optional()
    @InjectDataSource()
    private readonly dataSource?: DataSource,
  ) {}

  private async runWithAdvisoryLock<T>(
    lockKey: string,
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    if (this.dataSource && typeof this.dataSource.transaction === 'function') {
      return this.dataSource.transaction(async (manager) => {
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
          lockKey,
        ]);
        return work(manager);
      });
    }
    return work(this.notificationRepo.manager);
  }

  private async resolveAnchorUserId(manager: EntityManager): Promise<string | null> {
    const userRepo = manager.getRepository(User);
    const admin = await userRepo.findOne({
      where: { role: Role.ADMIN, isDeleted: false },
      order: { createdAt: 'ASC' },
    });
    if (admin?._id) return admin._id;
    const anyUser = await userRepo.findOne({
      where: { isDeleted: false },
      order: { createdAt: 'ASC' },
    });
    return anyUser?._id || null;
  }

  private async findInternalRecord(
    manager: EntityManager,
    recordKind: string,
    targetType: NotificationTargetType,
    targetId: string,
    extraFilter?: { field: string; value: string },
  ): Promise<Notification | null> {
    const qb = manager
      .getRepository(Notification)
      .createQueryBuilder('n')
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('n.targetType = :targetType', { targetType })
      .andWhere('n.targetId = :targetId', { targetId })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = :recordKind", { recordKind });

    if (extraFilter) {
      qb.andWhere(`n.data->>'${extraFilter.field}' = :extraValue`, {
        extraValue: extraFilter.value,
      });
    }
    return qb.orderBy('n.createdAt', 'DESC').getOne();
  }

  private async saveInternalRecord(
    manager: EntityManager,
    params: {
      existing?: Notification | null;
      anchorUserId: string;
      title: string;
      content: string;
      type: NotificationType;
      targetType: NotificationTargetType;
      targetId: string;
      data: Record<string, any>;
    },
  ): Promise<Notification> {
    const repo = manager.getRepository(Notification);
    if (params.existing) {
      params.existing.title = params.title;
      params.existing.content = params.content;
      params.existing.data = params.data;
      params.existing.isRead = true;
      return repo.save(params.existing);
    }
    const created = repo.create({
      userId: params.anchorUserId,
      title: params.title,
      content: params.content,
      type: params.type,
      targetType: params.targetType,
      targetId: params.targetId,
      isRead: true,
      readAt: new Date(),
      data: params.data,
    });
    return repo.save(created);
  }

  private emptyBreakdown(): Record<'1' | '2' | '3' | '4' | '5', number> {
    return { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
  }

  private summarizeCompanyTrust(
    companyId: string,
    companyName: string,
    ratings: CompanyTrustRatingEntry[],
  ): CompanyTrustState {
    const breakdown = this.emptyBreakdown();
    let sum = 0;
    let lowRatingCount = 0;
    for (const r of ratings) {
      const score = Math.min(5, Math.max(1, Math.round(r.rating)));
      const key = String(score) as '1' | '2' | '3' | '4' | '5';
      breakdown[key] += 1;
      sum += score;
      if (score <= 2) lowRatingCount += 1;
    }
    const totalVotes = ratings.length;
    const avgRating =
      totalVotes > 0 ? Math.round((sum / totalVotes) * 100) / 100 : 0;

    return {
      isInternalRecord: true,
      recordKind: 'COMPANY_TRUST_STATE',
      companyId,
      companyName,
      ratings,
      avgRating,
      totalVotes,
      lowRatingCount,
      breakdown,
      updatedAt: new Date().toISOString(),
    };
  }

  // =========================================================================
  // 1. COMPANY TRUST RATING ("Bạn thấy công ty này như nào?")
  // =========================================================================

  async getCompanyTrustRating(companyId: string, viewerUserId?: string) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId, isDeleted: false },
    });
    if (!company) {
      throw new NotFoundException('Không tìm thấy doanh nghiệp');
    }

    const stateRecord = await this.findInternalRecord(
      this.notificationRepo.manager,
      'COMPANY_TRUST_STATE',
      NotificationTargetType.COMPANY,
      companyId,
    );
    const state = stateRecord?.data as CompanyTrustState | undefined;
    const ratings = Array.isArray(state?.ratings) ? state.ratings : [];
    const myEntry = viewerUserId
      ? ratings.find((r) => r.userId === viewerUserId)
      : undefined;

    const recentFeedbacks = ratings
      .filter((r) => !r.hidden && r.comment && r.comment.trim().length > 0)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
      .slice(0, 10)
      .map((r) => ({
        userId: r.userId,
        userName: r.userName,
        rating: r.rating,
        comment: r.comment,
        updatedAt: r.updatedAt,
      }));

    return {
      companyId,
      companyName: company.name,
      avgRating: state?.avgRating ?? 0,
      totalVotes: state?.totalVotes ?? 0,
      lowRatingCount: state?.lowRatingCount ?? 0,
      breakdown: state?.breakdown ?? this.emptyBreakdown(),
      myRating: myEntry
        ? {
            rating: myEntry.rating,
            comment: myEntry.comment || '',
            updatedAt: myEntry.updatedAt,
          }
        : null,
      recentFeedbacks,
    };
  }

  async submitCompanyTrustRating(
    companyId: string,
    dto: SubmitCompanyRatingDto,
    user: IUser,
  ) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId, isDeleted: false },
    });
    if (!company) {
      throw new NotFoundException('Không tìm thấy doanh nghiệp');
    }

    if (user.role === Role.HR && user.company?._id === companyId) {
      throw new ForbiddenException(
        'Bạn không thể tự đánh giá doanh nghiệp của mình.',
      );
    }

    const commentText = dto.comment ? dto.comment.trim().slice(0, 500) : '';

    const result = await this.runWithAdvisoryLock(
      `company_trust:${companyId}`,
      async (manager) => {
        const anchorUserId = await this.resolveAnchorUserId(manager);
        if (!anchorUserId) {
          throw new BadRequestException('Hệ thống chưa sẵn sàng lưu đánh giá');
        }

        const existingRecord = await this.findInternalRecord(
          manager,
          'COMPANY_TRUST_STATE',
          NotificationTargetType.COMPANY,
          companyId,
        );
        const prevState = existingRecord?.data as CompanyTrustState | undefined;
        const ratings = Array.isArray(prevState?.ratings)
          ? [...prevState.ratings]
          : [];

        const nowIso = new Date().toISOString();
        const existingIndex = ratings.findIndex((r) => r.userId === user._id);
        const entry: CompanyTrustRatingEntry = {
          userId: user._id,
          userName: user.name || 'Ứng viên',
          userEmail: user.email,
          rating: dto.rating,
          ...(commentText ? { comment: commentText } : {}),
          hidden:
            existingIndex >= 0 ? Boolean(ratings[existingIndex].hidden) : false,
          createdAt:
            existingIndex >= 0 ? ratings[existingIndex].createdAt : nowIso,
          updatedAt: nowIso,
        };
        if (existingIndex >= 0) {
          ratings[existingIndex] = entry;
        } else {
          ratings.push(entry);
        }

        const nextState = this.summarizeCompanyTrust(
          companyId,
          company.name,
          ratings,
        );

        const lowRatio =
          nextState.totalVotes > 0
            ? nextState.lowRatingCount / nextState.totalVotes
            : 0;
        const criticalRatingThreshold =
          nextState.lowRatingCount >= 5 && lowRatio >= 0.7;
        const shouldAlert =
          criticalRatingThreshold ||
          nextState.lowRatingCount >= 2 ||
          (nextState.totalVotes >= 3 && nextState.avgRating <= 2.5);

        await this.saveInternalRecord(manager, {
          existing: existingRecord,
          anchorUserId,
          title: `[TRUST] ${company.name}`,
          content: `Điểm tin cậy: ${nextState.avgRating}/5 (${nextState.totalVotes} lượt)`,
          type: NotificationType.COMPANY,
          targetType: NotificationTargetType.COMPANY,
          targetId: companyId,
          data: nextState,
        });

        let alertResult: { alertId: string; shouldDispatch: boolean; payload: ModerationAlertData } | null = null;
        if (shouldAlert) {
          const severity: ModerationSeverity = criticalRatingThreshold
            ? 'CRITICAL'
            : nextState.avgRating <= 2.0 || nextState.lowRatingCount >= 3
              ? 'HIGH'
              : 'MEDIUM';
          const riskScore = Math.min(
            100,
            Math.round(lowRatio * 70 + nextState.lowRatingCount * 10),
          );
          const reasons = [
            `Điểm trung bình ${nextState.avgRating}/5 trên ${nextState.totalVotes} đánh giá (${nextState.lowRatingCount} lượt đánh giá 1-2 sao).`,
          ];
          if (criticalRatingThreshold) {
            reasons.push(
              `Tỷ lệ đánh giá thấp đạt ${Math.round(lowRatio * 100)}%, vượt ngưỡng cảnh báo nghiêm trọng — Admin cần kiểm tra và quyết định có khóa doanh nghiệp hay không.`,
            );
          }
          const evidenceSnippets = ratings
            .filter((r) => !r.hidden && r.rating <= 2 && r.comment)
            .slice(-3)
            .map((r) => `${r.rating}★: "${r.comment}"`);

          alertResult = await this.upsertModerationAlert(manager, anchorUserId, {
            alertKind: 'LOW_COMPANY_RATING',
            severity,
            riskScore,
            targetType: NotificationTargetType.COMPANY,
            targetId: companyId,
            targetName: company.name,
            companyId,
            companyName: company.name,
            reasons,
            evidenceSnippets,
          });
        }

        return { nextState, alertResult };
      },
    );

    if (result.alertResult?.shouldDispatch) {
      await this.dispatchAdminAlert(
        result.alertResult.alertId,
        result.alertResult.payload,
        `Cảnh báo đánh giá thấp: ${company.name}`,
      );
    }

    return this.getCompanyTrustRating(companyId, user._id);
  }

  async getCompanyFeedbacksForAdmin(companyId: string) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId, isDeleted: false },
    });
    if (!company) {
      throw new NotFoundException('Không tìm thấy doanh nghiệp');
    }

    const stateRecord = await this.findInternalRecord(
      this.notificationRepo.manager,
      'COMPANY_TRUST_STATE',
      NotificationTargetType.COMPANY,
      companyId,
    );
    const state = stateRecord?.data as CompanyTrustState | undefined;
    const ratings = Array.isArray(state?.ratings)
      ? [...state.ratings].sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        )
      : [];

    return {
      company: {
        _id: company._id,
        name: company.name,
        isActive: company.isActive,
        logo: company.logo,
      },
      summary: {
        avgRating: state?.avgRating ?? 0,
        totalVotes: state?.totalVotes ?? 0,
        lowRatingCount: state?.lowRatingCount ?? 0,
        breakdown: state?.breakdown ?? this.emptyBreakdown(),
      },
      feedbacks: ratings,
    };
  }

  async toggleHideCompanyFeedback(
    companyId: string,
    targetUserId: string,
    admin: IUser,
  ) {
    const updated = await this.runWithAdvisoryLock(
      `company_trust:${companyId}`,
      async (manager) => {
        const record = await this.findInternalRecord(
          manager,
          'COMPANY_TRUST_STATE',
          NotificationTargetType.COMPANY,
          companyId,
        );
        if (!record) {
          throw new NotFoundException('Chưa có đánh giá nào cho công ty này');
        }
        const state = record.data as CompanyTrustState;
        const ratings = [...(state.ratings || [])];
        const idx = ratings.findIndex((r) => r.userId === targetUserId);
        if (idx === -1) {
          throw new NotFoundException('Không tìm thấy đánh giá của người dùng này');
        }
        const nextHidden = !ratings[idx].hidden;
        ratings[idx] = { ...ratings[idx], hidden: nextHidden };
        const nextState = {
          ...state,
          ratings,
          updatedAt: new Date().toISOString(),
        };
        record.data = nextState;
        await manager.getRepository(Notification).save(record);

        await this.appendAuditLog(manager, {
          actorId: admin._id,
          actorEmail: admin.email,
          actorName: admin.name,
          action: nextHidden ? 'HIDE_COMPANY_FEEDBACK' : 'SHOW_COMPANY_FEEDBACK',
          targetType: 'company',
          targetId: companyId,
          targetName: state.companyName || companyId,
          reason: `${nextHidden ? 'Ẩn' : 'Hiện'} đánh giá của ${ratings[idx].userName}`,
          newState: { targetUserId, hidden: nextHidden },
        });
        return ratings[idx];
      },
    );

    return updated;
  }

  // =========================================================================
  // 2. USER JOB REPORTING
  // =========================================================================

  async reportJob(jobId: string, dto: ReportJobDto, user: IUser) {
    const job = await this.jobRepo.findOne({
      where: { _id: jobId, isDeleted: false },
    });
    if (!job) {
      throw new NotFoundException('Không tìm thấy tin tuyển dụng');
    }

    if (user.role === Role.HR && user.company?._id === job.company?._id) {
      throw new ForbiddenException(
        'Bạn không thể báo cáo tin tuyển dụng của chính công ty mình.',
      );
    }

    const noteText = dto.note ? dto.note.trim().slice(0, 600) : '';

    const result = await this.runWithAdvisoryLock(
      `job_report:${jobId}`,
      async (manager) => {
        const anchorUserId = await this.resolveAnchorUserId(manager);
        if (!anchorUserId) {
          throw new BadRequestException('Hệ thống chưa sẵn sàng nhận báo cáo');
        }

        const existingRecord = await this.findInternalRecord(
          manager,
          'JOB_REPORT_STATE',
          NotificationTargetType.JOB,
          jobId,
        );
        const prevState = existingRecord?.data as JobReportState | undefined;
        const reports = Array.isArray(prevState?.reports)
          ? [...prevState.reports]
          : [];
        const nowIso = new Date().toISOString();

        const entry: JobReportEntry = {
          userId: user._id,
          userName: user.name || 'Ứng viên',
          userEmail: user.email,
          reason: dto.reason,
          ...(noteText ? { note: noteText } : {}),
          reportedAt: nowIso,
        };
        const idx = reports.findIndex((r) => r.userId === user._id);
        if (idx >= 0) {
          reports[idx] = entry;
        } else {
          reports.push(entry);
        }

        const reportCount = reports.length;
        const combinedRiskScore = Math.min(100, reportCount * 35);
        const criticalReportThreshold = reportCount >= 3;

        const nextState: JobReportState = {
          isInternalRecord: true,
          recordKind: 'JOB_REPORT_STATE',
          jobId,
          jobName: job.name,
          companyId: job.company?._id,
          companyName: job.company?.name,
          reports,
          reportCount,
          scamRiskScore: combinedRiskScore,
          updatedAt: nowIso,
        };

        await this.saveInternalRecord(manager, {
          existing: existingRecord,
          anchorUserId,
          title: `[REPORT] ${job.name}`,
          content: `${reportCount} báo cáo từ người dùng`,
          type: NotificationType.JOB,
          targetType: NotificationTargetType.JOB,
          targetId: jobId,
          data: nextState,
        });

        const severity: ModerationSeverity = criticalReportThreshold
          ? 'CRITICAL'
          : reportCount >= 2
            ? 'HIGH'
            : 'MEDIUM';
        const distinctReasons = Array.from(
          new Set(
            reports.map(
              (r) =>
                REPORT_REASON_LABELS[r.reason as JobReportReason] || r.reason,
            ),
          ),
        );
        const reasons = [
          `Nhận ${reportCount} báo cáo từ người dùng (${distinctReasons.join(', ')}).`,
        ];
        if (criticalReportThreshold) {
          reasons.push(
            'Tin tuyển dụng nhận nhiều báo cáo từ người dùng — Admin cần kiểm tra và quyết định ẩn tin hoặc khóa công ty.',
          );
        }

        const evidenceSnippets = reports
          .filter((r) => r.note)
          .slice(-3)
          .map((r) => `Báo cáo: "${r.note}"`);

        const alertResult = await this.upsertModerationAlert(
          manager,
          anchorUserId,
          {
            alertKind: 'JOB_SCAM_REPORT',
            severity,
            riskScore: combinedRiskScore,
            targetType: NotificationTargetType.JOB,
            targetId: jobId,
            targetName: job.name,
            companyId: job.company?._id,
            companyName: job.company?.name,
            ownerUserId: job.createdBy?._id,
            ownerEmail: job.createdBy?.email,
            reasons,
            evidenceSnippets,
          },
        );

        return { nextState, alertResult };
      },
    );

    if (result.alertResult.shouldDispatch) {
      await this.dispatchAdminAlert(
        result.alertResult.alertId,
        result.alertResult.payload,
        `Báo cáo tin tuyển dụng: ${job.name}`,
      );
    }

    return {
      jobId,
      reportCount: result.nextState.reportCount,
      message: 'Báo cáo của bạn đã được ghi nhận để Ban Quản trị kiểm tra.',
    };
  }

  // =========================================================================
  // 3. ADMIN ALERT UPSERT, QUEUE, RESOLVE & AUDIT LOGS
  // =========================================================================

  private async upsertModerationAlert(
    manager: EntityManager,
    anchorUserId: string,
    input: {
      alertKind: ModerationAlertKind;
      severity: ModerationSeverity;
      riskScore: number;
      targetType: NotificationTargetType;
      targetId: string;
      targetName: string;
      secondaryLabel?: string;
      companyId?: string;
      companyName?: string;
      ownerUserId?: string;
      ownerEmail?: string;
      reasons: string[];
      evidenceSnippets: string[];
    },
  ): Promise<{
    alertId: string;
    shouldDispatch: boolean;
    payload: ModerationAlertData;
  }> {
    const repo = manager.getRepository(Notification);
    const existing = await repo
      .createQueryBuilder('n')
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('n.targetId = :targetId', { targetId: input.targetId })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'MODERATION_ALERT'")
      .andWhere("n.data->>'alertKind' = :alertKind", {
        alertKind: input.alertKind,
      })
      .andWhere("n.data->>'resolutionStatus' = 'PENDING'")
      .orderBy('n.createdAt', 'DESC')
      .getOne();

    const nowIso = new Date().toISOString();
    const prev = existing?.data as ModerationAlertData | undefined;
    const prevRank = prev?.severity ? SEVERITY_RANK[prev.severity] : 0;
    const nextRank = SEVERITY_RANK[input.severity];
    const shouldDispatch = !existing || nextRank > prevRank;

    const mergedReasons = Array.from(
      new Set([...(prev?.reasons || []), ...input.reasons]),
    ).slice(0, 6);
    const mergedSnippets = Array.from(
      new Set([...(prev?.evidenceSnippets || []), ...input.evidenceSnippets]),
    ).slice(0, 5);

    const payload: ModerationAlertData = {
      isInternalRecord: true,
      recordKind: 'MODERATION_ALERT',
      alertKind: input.alertKind,
      severity: nextRank >= prevRank ? input.severity : prev!.severity,
      riskScore: Math.max(prev?.riskScore ?? 0, input.riskScore),
      targetName: input.targetName,
      secondaryLabel: input.secondaryLabel ?? prev?.secondaryLabel,
      companyId: input.companyId ?? prev?.companyId,
      companyName: input.companyName ?? prev?.companyName,
      ownerUserId: input.ownerUserId ?? prev?.ownerUserId,
      ownerEmail: input.ownerEmail ?? prev?.ownerEmail,
      reasons: mergedReasons,
      evidenceSnippets: mergedSnippets,
      resolutionStatus: 'PENDING',
      triggerCount: (prev?.triggerCount ?? 0) + 1,
      lastTriggeredAt: nowIso,
    };

    const saved = await this.saveInternalRecord(manager, {
      existing,
      anchorUserId,
      title: `[ALERT] ${input.targetName}`,
      content: mergedReasons[0] || input.alertKind,
      type:
        input.targetType === NotificationTargetType.COMPANY
          ? NotificationType.COMPANY
          : input.targetType === NotificationTargetType.JOB
            ? NotificationType.JOB
            : NotificationType.RESUME,
      targetType: input.targetType,
      targetId: input.targetId,
      data: payload,
    });

    return {
      alertId: saved._id,
      shouldDispatch,
      payload,
    };
  }

  private async dispatchAdminAlert(
    alertId: string,
    payload: ModerationAlertData,
    title: string,
  ): Promise<void> {
    try {
      const admins = await this.userRepo.find({
        where: { role: Role.ADMIN, isDeleted: false, isLocked: false },
      });
      const content = payload.reasons[0] || `Phát hiện rủi ro mức ${payload.severity}`;
      await Promise.all(
        admins.map(async (admin) => {
          const saved = await this.notificationsService.create({
            userId: admin._id,
            title,
            content,
            type: NotificationType.SYSTEM,
            targetType: NotificationTargetType.NONE,
            targetId: alertId,
            data: {
              alertId,
              alertKind: payload.alertKind,
              severity: payload.severity,
              riskScore: payload.riskScore,
              targetId: alertId,
              route: '/admin/moderation',
            },
          });
          const unread = await this.notificationsService.getUnreadCount(admin._id);
          this.notificationsGateway.sendToUser(
            admin._id,
            'notification_unread_count',
            { count: unread },
          );
          return saved;
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Failed dispatching realtime admin alert: ${(error as Error)?.message}`,
      );
    }

    await this.slackAlertService.sendModerationAlert({
      severity: payload.severity,
      alertKind: payload.alertKind,
      title,
      targetName: payload.targetName,
      riskScore: payload.riskScore,
      reasons: payload.reasons,
      targetId: alertId,
    });
  }

  async getModerationAlerts(qs: {
    current?: number | string;
    pageSize?: number | string;
    alertKind?: string;
    severity?: string;
    resolutionStatus?: string;
    search?: string;
  }) {
    const page = Math.max(1, Number(qs?.current) || 1);
    const limit = Math.max(1, Math.min(100, Number(qs?.pageSize) || 15));
    const skip = (page - 1) * limit;

    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'MODERATION_ALERT'")
      .andWhere(
        "n.data->>'alertKind' IN ('JOB_SCAM_REPORT', 'LOW_COMPANY_RATING')",
      );

    if (qs?.alertKind && qs.alertKind !== 'ALL') {
      qb.andWhere("n.data->>'alertKind' = :alertKind", {
        alertKind: qs.alertKind,
      });
    }
    if (qs?.severity && qs.severity !== 'ALL') {
      qb.andWhere("n.data->>'severity' = :severity", {
        severity: qs.severity,
      });
    }
    if (qs?.resolutionStatus && qs.resolutionStatus !== 'ALL') {
      qb.andWhere("n.data->>'resolutionStatus' = :resolutionStatus", {
        resolutionStatus: qs.resolutionStatus,
      });
    }
    const search = typeof qs?.search === 'string' ? qs.search.trim() : '';
    if (search) {
      qb.andWhere(
        "(n.data->>'targetName' ILIKE :search OR n.data->>'companyName' ILIKE :search OR n.data->>'ownerEmail' ILIKE :search)",
        { search: `%${search}%` },
      );
    }

    qb.orderBy('n.updatedAt', 'DESC');
    const [rows, total] = await qb.skip(skip).take(limit).getManyAndCount();

    const result = rows.map((row) => ({
      _id: row._id,
      targetType: row.targetType,
      targetId: row.targetId,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      ...(row.data as ModerationAlertData),
    }));

    return {
      meta: {
        current: page,
        pageSize: limit,
        pages: Math.max(1, Math.ceil(total / limit)),
        total,
      },
      result,
    };
  }

  async getModerationSummary() {
    const rows = await this.notificationRepo
      .createQueryBuilder('n')
      .select([
        "n.data->>'alertKind' AS alertkind",
        "n.data->>'severity' AS severity",
        "n.data->>'resolutionStatus' AS status",
        'COUNT(*)::int AS cnt',
      ])
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'MODERATION_ALERT'")
      .andWhere(
        "n.data->>'alertKind' IN ('JOB_SCAM_REPORT', 'LOW_COMPANY_RATING')",
      )
      .groupBy("n.data->>'alertKind'")
      .addGroupBy("n.data->>'severity'")
      .addGroupBy("n.data->>'resolutionStatus'")
      .getRawMany();

    const pendingByKind: Record<ModerationAlertKind, number> = {
      JOB_SCAM_REPORT: 0,
      LOW_COMPANY_RATING: 0,
    };
    let pendingTotal = 0;
    let criticalPendingCount = 0;
    let resolvedTotal = 0;

    for (const r of rows) {
      const count = Number(r.cnt) || 0;
      if (r.status === 'PENDING') {
        pendingTotal += count;
        if (r.alertkind in pendingByKind) {
          pendingByKind[r.alertkind as ModerationAlertKind] += count;
        }
        if (r.severity === 'CRITICAL') {
          criticalPendingCount += count;
        }
      } else {
        resolvedTotal += count;
      }
    }

    return {
      pendingTotal,
      criticalPendingCount,
      resolvedTotal,
      pendingByKind,
    };
  }

  async resolveAlert(
    alertId: string,
    dto: ResolveModerationAlertDto,
    admin: IUser,
  ) {
    const alertRow = await this.notificationRepo
      .createQueryBuilder('n')
      .where('n._id = :alertId', { alertId })
      .andWhere('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'MODERATION_ALERT'")
      .getOne();

    if (!alertRow) {
      throw new NotFoundException('Không tìm thấy cảnh báo kiểm duyệt');
    }

    const alertData = alertRow.data as ModerationAlertData;
    const note = dto.note.trim();

    switch (dto.action) {
      case ResolveActionEnum.LOCK_COMPANY: {
        const companyId = alertData.companyId || alertRow.targetId;
        await this.setCompanyActiveState(
          companyId,
          false,
          note,
          admin,
          'LOCK_COMPANY',
          alertId,
        );
        break;
      }
      case ResolveActionEnum.UNLOCK_COMPANY: {
        const companyId = alertData.companyId || alertRow.targetId;
        await this.setCompanyActiveState(
          companyId,
          true,
          note,
          admin,
          'UNLOCK_COMPANY',
          alertId,
        );
        break;
      }
      case ResolveActionEnum.HIDE_JOB: {
        await this.setJobActiveState(
          alertRow.targetId,
          false,
          note,
          admin,
          'HIDE_JOB',
          alertId,
        );
        break;
      }
      case ResolveActionEnum.SHOW_JOB: {
        await this.setJobActiveState(
          alertRow.targetId,
          true,
          note,
          admin,
          'SHOW_JOB',
          alertId,
        );
        break;
      }
      case ResolveActionEnum.LOCK_USER: {
        const targetUserId = alertData.ownerUserId;
        if (!targetUserId) {
          throw new BadRequestException(
            'Không xác định được tài khoản chủ sở hữu để khóa',
          );
        }
        await this.usersService.lockUser(targetUserId, note, admin);
        await this.appendAuditLog(this.notificationRepo.manager, {
          actorId: admin._id,
          actorEmail: admin.email,
          actorName: admin.name,
          action: 'LOCK_USER',
          targetType: 'user',
          targetId: targetUserId,
          targetName: alertData.ownerEmail || targetUserId,
          reason: note,
          alertId,
        });
        break;
      }
      case ResolveActionEnum.WARN_USER: {
        const targetUserId = alertData.ownerUserId;
        if (!targetUserId) {
          throw new BadRequestException(
            'Không xác định được người dùng để gửi cảnh báo',
          );
        }
        await this.notificationsService.create({
          userId: targetUserId,
          title: 'Cảnh báo vi phạm nội dung từ Ban Quản trị',
          content: `Nội dung "${alertData.targetName}" cần được chỉnh sửa: ${note}`,
          type: NotificationType.SYSTEM,
          targetType: alertRow.targetType,
          targetId: alertRow.targetId,
        });
        await this.appendAuditLog(this.notificationRepo.manager, {
          actorId: admin._id,
          actorEmail: admin.email,
          actorName: admin.name,
          action: 'WARN_USER',
          targetType: 'user',
          targetId: targetUserId,
          targetName: alertData.ownerEmail || targetUserId,
          reason: note,
          alertId,
        });
        break;
      }
      case ResolveActionEnum.DISMISS: {
        await this.appendAuditLog(this.notificationRepo.manager, {
          actorId: admin._id,
          actorEmail: admin.email,
          actorName: admin.name,
          action: 'DISMISS_ALERT',
          targetType: alertRow.targetType,
          targetId: alertRow.targetId,
          targetName: alertData.targetName,
          reason: note,
          alertId,
        });
        break;
      }
    }

    const nextStatus: ModerationResolutionStatus =
      dto.action === ResolveActionEnum.DISMISS ? 'DISMISSED' : 'ACTION_TAKEN';

    alertRow.data = {
      ...alertData,
      resolutionStatus: nextStatus,
      resolvedBy: {
        _id: admin._id,
        email: admin.email,
        name: admin.name,
      },
      resolvedAt: new Date().toISOString(),
      actionTaken: dto.action as ModerationAction,
      actionNote: note,
    };
    const saved = await this.notificationRepo.save(alertRow);

    // Clear unread alert bell entries pointing to this alertId
    await this.notificationRepo
      .createQueryBuilder()
      .update(Notification)
      .set({ isRead: true, readAt: new Date() })
      .where("data->>'alertId' = :alertId", { alertId })
      .andWhere("COALESCE(data->>'isInternalRecord', 'false') != 'true'")
      .execute();

    return {
      _id: saved._id,
      ...(saved.data as ModerationAlertData),
    };
  }

  async setCompanyActiveState(
    companyId: string,
    isActive: boolean,
    reason: string | undefined,
    actor: IUser | undefined,
    auditAction: string,
    alertId?: string,
  ): Promise<Company> {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId, isDeleted: false },
    });
    if (!company) {
      throw new NotFoundException('Không tìm thấy doanh nghiệp');
    }

    const prevActive = company.isActive;
    company.isActive = isActive;
    const savedCompany = await this.companyRepo.save(company);

    const companyJobs = await this.jobRepo
      .createQueryBuilder('job')
      .select(['job._id', 'job.company'])
      .where("job.company->>'_id' = :companyId", { companyId })
      .andWhere('job.isDeleted = false')
      .getMany();

    if (companyJobs.length > 0) {
      await Promise.all(
        companyJobs.map((job) => {
          const updatedSnapshot = {
            ...(job.company || ({} as any)),
            _id: savedCompany._id,
            name: savedCompany.name,
            logo: savedCompany.logo,
            isActive: savedCompany.isActive,
          };
          return this.jobRepo.update(job._id, { company: updatedSnapshot });
        }),
      );
      await this.dispatchJobsEsSync(companyJobs);
    }

    await Promise.all([
      this.redisService?.invalidateCompaniesCache(),
      this.redisService?.invalidateJobsCache(),
    ]);

    const companyHrs = await this.usersService.findAllByCompanyId(companyId);
    const cleanReason =
      reason?.trim() ||
      (isActive
        ? 'Doanh nghiệp đã được mở khóa hoạt động trở lại.'
        : 'Doanh nghiệp tạm khóa bởi Ban Quản trị.');

    await Promise.all(
      companyHrs.map((hr) =>
        this.notificationsService
          .create({
            userId: hr._id,
            title: isActive
              ? 'Doanh nghiệp đã được mở khóa'
              : 'Thông báo tạm khóa doanh nghiệp',
            content: `${company.name}: ${cleanReason}`,
            type: NotificationType.COMPANY,
            targetType: NotificationTargetType.COMPANY,
            targetId: companyId,
          })
          .catch(() => undefined),
      ),
    );

    await this.appendAuditLog(this.notificationRepo.manager, {
      actorId: actor?._id || 'SYSTEM',
      actorEmail: actor?.email || 'system@talentpulse.vn',
      actorName: actor?.name || 'System Moderation',
      action: auditAction,
      targetType: 'company',
      targetId: companyId,
      targetName: company.name,
      reason: cleanReason,
      previousState: { isActive: prevActive },
      newState: { isActive },
      alertId,
    });

    return savedCompany;
  }

  async setJobActiveState(
    jobId: string,
    isActive: boolean,
    reason: string | undefined,
    actor: IUser | undefined,
    auditAction: string,
    alertId?: string,
  ): Promise<Job> {
    const job = await this.jobRepo.findOne({
      where: { _id: jobId, isDeleted: false },
    });
    if (!job) {
      throw new NotFoundException('Không tìm thấy tin tuyển dụng');
    }

    const prevActive = job.isActive;
    job.isActive = isActive;
    const savedJob = await this.jobRepo.save(job);
    await this.dispatchJobsEsSync([savedJob]);
    await this.redisService?.invalidateJobsCache();

    const cleanReason =
      reason?.trim() ||
      (isActive
        ? 'Tin tuyển dụng đã được hiển thị lại.'
        : 'Tin tuyển dụng tạm ẩn bởi Ban Quản trị.');

    if (job.createdBy?._id) {
      await this.notificationsService
        .create({
          userId: job.createdBy._id,
          title: isActive
            ? 'Tin tuyển dụng đã được hiển thị lại'
            : 'Tin tuyển dụng đã bị tạm ẩn',
          content: `"${job.name}": ${cleanReason}`,
          type: NotificationType.JOB,
          targetType: NotificationTargetType.JOB,
          targetId: jobId,
        })
        .catch(() => undefined);
    }

    await this.appendAuditLog(this.notificationRepo.manager, {
      actorId: actor?._id || 'SYSTEM',
      actorEmail: actor?.email || 'system@talentpulse.vn',
      actorName: actor?.name || 'System Moderation',
      action: auditAction,
      targetType: 'job',
      targetId: jobId,
      targetName: job.name,
      reason: cleanReason,
      previousState: { isActive: prevActive },
      newState: { isActive },
      alertId,
    });

    return savedJob;
  }

  async appendAuditLog(
    manager: EntityManager,
    input: Omit<AdminAuditLogData, 'isInternalRecord' | 'recordKind' | 'createdAt'>,
  ): Promise<void> {
    try {
      const anchorUserId =
        input.actorId && input.actorId !== 'SYSTEM'
          ? input.actorId
          : await this.resolveAnchorUserId(manager);
      if (!anchorUserId) return;

      const data: AdminAuditLogData = {
        isInternalRecord: true,
        recordKind: 'ADMIN_AUDIT_LOG',
        createdAt: new Date().toISOString(),
        ...input,
      };

      const repo = manager.getRepository(Notification);
      await repo.save(
        repo.create({
          userId: anchorUserId,
          title: `[AUDIT] ${input.action}`,
          content: `${input.actorEmail}: ${input.reason}`,
          type: NotificationType.SYSTEM,
          targetType: NotificationTargetType.NONE,
          targetId: input.targetId,
          isRead: true,
          readAt: new Date(),
          data,
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Failed saving admin audit log: ${(error as Error)?.message}`,
      );
    }
  }

  async getAuditLogs(qs: {
    current?: number | string;
    pageSize?: number | string;
    action?: string;
    targetType?: string;
  }) {
    const page = Math.max(1, Number(qs?.current) || 1);
    const limit = Math.max(1, Math.min(100, Number(qs?.pageSize) || 20));
    const skip = (page - 1) * limit;

    const qb = this.notificationRepo
      .createQueryBuilder('n')
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'ADMIN_AUDIT_LOG'");

    if (qs?.action && qs.action !== 'ALL') {
      qb.andWhere("n.data->>'action' = :action", { action: qs.action });
    }
    if (qs?.targetType && qs.targetType !== 'ALL') {
      qb.andWhere("n.data->>'targetType' = :targetType", {
        targetType: qs.targetType,
      });
    }

    qb.orderBy('n.createdAt', 'DESC');
    const [rows, total] = await qb.skip(skip).take(limit).getManyAndCount();

    return {
      meta: {
        current: page,
        pageSize: limit,
        pages: Math.max(1, Math.ceil(total / limit)),
        total,
      },
      result: rows.map((r) => ({
        _id: r._id,
        ...(r.data as AdminAuditLogData),
      })),
    };
  }

  // Fast enrichment maps for Admin Companies & Admin Jobs tables (avoids N+1 queries)
  async getCompanyTrustMap(companyIds: string[]): Promise<
    Record<
      string,
      { avgRating: number; totalVotes: number; lowRatingCount: number }
    >
  > {
    if (!companyIds.length) return {};
    const rows = await this.notificationRepo
      .createQueryBuilder('n')
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('n.targetId IN (:...companyIds)', { companyIds })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'COMPANY_TRUST_STATE'")
      .getMany();

    const map: Record<
      string,
      { avgRating: number; totalVotes: number; lowRatingCount: number }
    > = {};
    for (const r of rows) {
      const d = r.data as CompanyTrustState;
      map[r.targetId] = {
        avgRating: d?.avgRating ?? 0,
        totalVotes: d?.totalVotes ?? 0,
        lowRatingCount: d?.lowRatingCount ?? 0,
      };
    }
    return map;
  }

  async getJobRiskMap(jobIds: string[]): Promise<
    Record<string, { scamRiskScore: number; reportCount: number }>
  > {
    if (!jobIds.length) return {};
    const rows = await this.notificationRepo
      .createQueryBuilder('n')
      .where('n.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('n.targetId IN (:...jobIds)', { jobIds })
      .andWhere("n.data->>'isInternalRecord' = 'true'")
      .andWhere("n.data->>'recordKind' = 'JOB_REPORT_STATE'")
      .getMany();

    const map: Record<string, { scamRiskScore: number; reportCount: number }> =
      {};
    for (const r of rows) {
      const d = r.data as JobReportState;
      const reportCount = d?.reportCount ?? 0;
      map[r.targetId] = {
        scamRiskScore: reportCount > 0 ? (d?.scamRiskScore ?? 0) : 0,
        reportCount,
      };
    }
    return map;
  }

  private async dispatchJobsEsSync(jobs: Job[]): Promise<void> {
    for (const job of jobs) {
      if (this.jobIndexingService) {
        await this.jobIndexingService.enqueue(job._id).catch(() => undefined);
      }
    }
    const queueOpts = {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
    };
    try {
      if (this.jobSyncQueue) {
        await Promise.all(
          jobs.map((job) =>
            this.jobSyncQueue!.add('sync-job', { jobId: job._id }, queueOpts),
          ),
        );
      } else if (this.elasticsearchService) {
        await Promise.all(jobs.map((job) => this.elasticsearchService!.indexJob(job)));
      }
    } catch {
      // Non-blocking sync dispatch
    }
  }
}
