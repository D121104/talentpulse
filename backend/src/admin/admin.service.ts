import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Repository } from 'typeorm';
import { isUUID } from 'class-validator';
import { User } from '../users/entities/user.entity';
import { Company } from '../companies/entities/company.entity';
import { Job } from '../jobs/entities/job.entity';
import { Application } from '../applications/entities/application.entity';
import { UserCV } from '../usercvs/entities/usercv.entity';
import { OnlineCV } from '../online-cvs/entities/online-cv.entity';
import { Role } from '../decorator/customize';
import { PaymentsService } from '../payments/payments.service';
import { RedisService } from '../redis/redis.service';
import { ElasticsearchService } from '../elasticsearch/elasticsearch.service';
import { JobSyncPayload } from '../elasticsearch/job-sync.processor';
import { JobIndexingService } from '../job-indexing/job-indexing.service';
import { ModerationService } from '../moderation/moderation.service';
import { IUser } from '../users/users.interface';

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    @InjectRepository(Job)
    private readonly jobRepo: Repository<Job>,
    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,
    private readonly paymentsService: PaymentsService,
    @Optional()
    private readonly redisService?: RedisService,
    @Optional()
    private readonly elasticsearchService?: ElasticsearchService,
    @Optional()
    private readonly jobIndexingService?: JobIndexingService,
    @Optional()
    @InjectQueue('job-sync-es')
    private readonly jobSyncQueue?: Queue<JobSyncPayload>,
    @Optional()
    private readonly moderationService?: ModerationService,
    @Optional()
    @InjectRepository(UserCV)
    private readonly userCvRepo?: Repository<UserCV>,
    @Optional()
    @InjectRepository(OnlineCV)
    private readonly onlineCvRepo?: Repository<OnlineCV>,
  ) {}

  /**
   * Thống kê tổng hợp cho Admin Dashboard Overview
   */
  async getDashboardStats() {
    // 1. User metrics
    const totalUsers = await this.userRepo.count({
      where: { isDeleted: false },
    });
    const totalCandidates = await this.userRepo.count({
      where: { role: Role.USER, isDeleted: false },
    });
    const totalHrs = await this.userRepo.count({
      where: { role: Role.HR, isDeleted: false },
    });
    const pendingHrsCount = await this.userRepo.count({
      where: { role: Role.HR, isApproved: false, isDeleted: false },
    });
    const lockedUsersCount = await this.userRepo.count({
      where: { isLocked: true, isDeleted: false },
    });

    // 2. Company metrics
    const totalCompanies = await this.companyRepo.count({
      where: { isDeleted: false },
    });
    const verifiedCompanies = await this.companyRepo.count({
      where: { isActive: true, isDeleted: false },
    });

    // 3. Job metrics
    const totalJobs = await this.jobRepo.count({ where: { isDeleted: false } });
    const activeJobs = await this.jobRepo.count({
      where: { isActive: true, isDeleted: false },
    });
    const hotJobs = await this.jobRepo.count({
      where: { isHot: true, isDeleted: false },
    });

    // 4. Application metrics
    const totalApplications = await this.applicationRepo.count({
      where: { isDeleted: false },
    });

    // 5. Revenue metrics from PaymentsService
    const revenueStats = await this.paymentsService.getAdminRevenueStats();
    const activeSubscriptions = await this.userRepo.count({
      where: { isPremium: true, isDeleted: false },
    });

    // 6. Recent Pending HRs list
    const pendingHrs = await this.userRepo.find({
      where: { role: Role.HR, isApproved: false, isDeleted: false },
      order: { createdAt: 'DESC' },
      take: 5,
    });

    // 7. Recent Registrations
    const recentUsers = await this.userRepo.find({
      where: { isDeleted: false },
      order: { createdAt: 'DESC' },
      take: 6,
    });

    return {
      users: {
        total: totalUsers,
        candidates: totalCandidates,
        hrs: totalHrs,
        pendingApprovalHrs: pendingHrsCount,
        lockedUsers: lockedUsersCount,
      },
      companies: {
        total: totalCompanies,
        verified: verifiedCompanies,
      },
      jobs: {
        total: totalJobs,
        active: activeJobs,
        hot: hotJobs,
      },
      applications: {
        total: totalApplications,
      },
      revenue: {
        ...revenueStats,
        activeSubscriptions,
      },
      pendingHrApprovals: pendingHrs.map((hr) => ({
        _id: hr._id,
        name: hr.name,
        email: hr.email,
        avatar: hr.avatar || null,
        isVerified: Boolean(hr.isVerified),
        isApproved: Boolean(hr.isApproved),
        isLocked: Boolean(hr.isLocked),
        createdAt: hr.createdAt,
        companyName: hr.company?.name || hr.registrationCompany?.name || null,
        registrationCompany: hr.registrationCompany || null,
      })),
      recentUsers: recentUsers.map((u) => ({
        _id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        createdAt: u.createdAt,
        companyName: u.company?.name || u.registrationCompany?.name || null,
      })),
    };
  }

  /**
   * Lấy thông tin chi tiết phục vụ Admin kiểm duyệt tài khoản HR / xác minh tài khoản Ứng viên
   * Không trả về mật khẩu, token hoặc nội dung chi tiết CV cá nhân.
   */
  async getUserDetail(userId: string) {
    if (!userId || !isUUID(userId)) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    const user = await this.userRepo.findOne({
      where: { _id: userId, isDeleted: false },
    });
    if (!user) {
      throw new NotFoundException('Người dùng không tồn tại');
    }

    const baseDetail = {
      _id: user._id,
      name: user.name,
      email: user.email,
      avatar: user.avatar || null,
      role: user.role,
      age: user.age ?? null,
      gender: user.gender || null,
      address: user.address || null,
      isVerified: Boolean(user.isVerified),
      verifiedAt: user.verifiedAt || null,
      isApproved: Boolean(user.isApproved),
      isLocked: Boolean(user.isLocked),
      lockedAt: user.lockedAt || null,
      lockedReason: user.lockedReason || null,
      isPremium: Boolean(user.isPremium),
      premiumPlan: user.premiumPlan,
      premiumExpiresAt: user.premiumExpiresAt || null,
      hasRefreshSession: Boolean(user.refreshToken),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    if (user.role === Role.HR) {
      let jobsPostedCount = 0;
      if (this.jobRepo && typeof this.jobRepo.createQueryBuilder === 'function') {
        jobsPostedCount = await this.jobRepo
          .createQueryBuilder('job')
          .where("job.createdBy->>'_id' = :userId", { userId })
          .andWhere('job.isDeleted = :isDeleted', { isDeleted: false })
          .getCount();
      }

      const regName = user.registrationCompany?.name?.trim() || '';
      const regTax = user.registrationCompany?.taxCode?.trim() || '';
      let matchingCompanies: {
        _id: string;
        name: string;
        taxCode: string | null;
        scale: string | null;
        address: string | null;
        isActive: boolean;
      }[] = [];

      if (
        (regName || regTax) &&
        this.companyRepo &&
        typeof this.companyRepo.createQueryBuilder === 'function'
      ) {
        const qb = this.companyRepo
          .createQueryBuilder('company')
          .select([
            'company._id',
            'company.name',
            'company.taxCode',
            'company.scale',
            'company.address',
            'company.isActive',
          ])
          .where('company.isDeleted = :isDeleted', { isDeleted: false });

        if (regName && regTax) {
          qb.andWhere(
            '(company.name ILIKE :regNameLike OR LOWER(TRIM(company.taxCode)) = LOWER(TRIM(:regTax)))',
            { regNameLike: `%${regName}%`, regTax },
          );
        } else if (regName) {
          qb.andWhere('company.name ILIKE :regNameLike', {
            regNameLike: `%${regName}%`,
          });
        } else {
          qb.andWhere('LOWER(TRIM(company.taxCode)) = LOWER(TRIM(:regTax))', {
            regTax,
          });
        }

        const matched = await qb.take(5).getMany();
        matchingCompanies = matched.map((c) => ({
          _id: c._id,
          name: c.name,
          taxCode: c.taxCode || null,
          scale: c.scale || null,
          address: c.address || null,
          isActive: Boolean(c.isActive),
        }));
      }

      return {
        ...baseDetail,
        company: user.company || null,
        registrationCompany: user.registrationCompany || null,
        hrStats: {
          jobsPostedCount,
        },
        matchingCompanies,
      };
    }

    if (user.role === Role.USER) {
      const [uploadedCvCount, onlineCvCount, applicationsCount] =
        await Promise.all([
          this.userCvRepo
            ? this.userCvRepo.count({ where: { userId, isDeleted: false } })
            : Promise.resolve(0),
          this.onlineCvRepo
            ? this.onlineCvRepo.count({ where: { userId, isDeleted: false } })
            : Promise.resolve(0),
          this.applicationRepo
            ? this.applicationRepo.count({
                where: { userId, isDeleted: false },
              })
            : Promise.resolve(0),
        ]);

      return {
        ...baseDetail,
        candidateStats: {
          uploadedCvCount,
          onlineCvCount,
          totalCvCount: uploadedCvCount + onlineCvCount,
          applicationsCount,
          isJobSeeking: user.isJobSeeking ?? true,
          isJobRecommendation: user.isJobRecommendation ?? true,
          allowRecruiterSearch: user.allowRecruiterSearch ?? true,
        },
      };
    }

    return baseDetail;
  }

  /**
   * Lấy danh sách toàn bộ tin tuyển dụng chưa xóa mềm cho Admin (bao gồm cả tin đang ẩn/hết hạn)
   */
  async getJobs(qs: any) {
    const rawPage = parseInt(qs?.current, 10);
    const rawLimit = parseInt(qs?.pageSize, 10);
    const current = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const pageSize =
      Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 15;
    const skip = (current - 1) * pageSize;

    const qb = this.jobRepo
      .createQueryBuilder('job')
      .where('job.isDeleted = :isDeleted', { isDeleted: false })
      .andWhere('job.deletedAt IS NULL');

    if (qs?.companyId) {
      qb.andWhere("job.company->>'_id' = :companyId", {
        companyId: String(qs.companyId).trim(),
      });
    }

    if (qs?.status === 'ACTIVE') {
      qb.andWhere('job.isActive = true');
    } else if (qs?.status === 'INACTIVE') {
      qb.andWhere('job.isActive = false');
    }

    const search = typeof qs?.search === 'string' ? qs.search.trim() : '';
    if (search) {
      qb.andWhere(
        "(job.name ILIKE :search OR job.company->>'name' ILIKE :search OR CAST(job.location AS TEXT) ILIKE :search)",
        { search: `%${search}%` },
      );
    }

    qb.orderBy('job.createdAt', 'DESC');
    const [result, total] = await qb.skip(skip).take(pageSize).getManyAndCount();
    const riskMap = this.moderationService
      ? await this.moderationService.getJobRiskMap(result.map((j) => j._id))
      : {};

    return {
      meta: {
        current,
        pageSize,
        pages: Math.max(1, Math.ceil(total / pageSize)),
        total,
      },
      result: result.map((job) => ({
        ...job,
        scamRiskScore: riskMap[job._id]?.scamRiskScore ?? 0,
        reportCount: riskMap[job._id]?.reportCount ?? 0,
      })),
    };
  }

  private async syncJobIndices(job: Job): Promise<void> {
    if (this.jobIndexingService) {
      await this.jobIndexingService.enqueue(job._id).catch(() => undefined);
    }

    try {
      if (this.jobSyncQueue) {
        await this.jobSyncQueue.add(
          'sync-job',
          { jobId: job._id },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: true,
          },
        );
      } else if (this.elasticsearchService) {
        await this.elasticsearchService.indexJob(job);
      }
    } catch {
      // Non-blocking sync dispatch
    }
  }

  /**
   * Bật / Tắt trạng thái hiển thị của Job (Kiểm duyệt tin tuyển dụng)
   */
  async toggleJobActive(id: string, reason?: string, admin?: IUser) {
    const job = await this.jobRepo.findOne({ where: { _id: id } });
    if (!job) {
      throw new NotFoundException('Không tìm thấy tin tuyển dụng');
    }
    if (this.moderationService) {
      return this.moderationService.setJobActiveState(
        id,
        !job.isActive,
        reason,
        admin,
        job.isActive ? 'HIDE_JOB' : 'SHOW_JOB',
      );
    }
    job.isActive = !job.isActive;
    const savedJob = await this.jobRepo.save(job);
    await this.syncJobIndices(savedJob);
    await this.redisService?.invalidateJobsCache();
    return savedJob;
  }

  /**
   * Bật / Tắt trạng thái hoạt động của Công ty (Kiểm duyệt doanh nghiệp)
   */
  async toggleCompanyActive(id: string, reason?: string, admin?: IUser) {
    const company = await this.companyRepo.findOne({ where: { _id: id } });
    if (!company) {
      throw new NotFoundException('Không tìm thấy doanh nghiệp');
    }
    if (this.moderationService) {
      return this.moderationService.setCompanyActiveState(
        id,
        !company.isActive,
        reason,
        admin,
        company.isActive ? 'LOCK_COMPANY' : 'UNLOCK_COMPANY',
      );
    }
    company.isActive = !company.isActive;
    // Triggers JobIndexingSubscriber.afterUpdate once for all jobs of this company.
    const savedCompany = await this.companyRepo.save(company);

    const companyJobs = await this.jobRepo
      .createQueryBuilder('job')
      .select(['job._id', 'job.company'])
      .where("job.company->>'_id' = :companyId", { companyId: id })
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
          job.company = updatedSnapshot;
          return this.jobRepo.update(job._id, { company: updatedSnapshot });
        }),
      );

      await this.dispatchCompanyJobsEsSync(companyJobs);
    }

    await Promise.all([
      this.redisService?.invalidateCompaniesCache(),
      this.redisService?.invalidateJobsCache(),
    ]);
    return savedCompany;
  }

  private async dispatchCompanyJobsEsSync(jobs: Job[]): Promise<void> {
    const queueOpts = {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: true,
    };

    try {
      const queue = this.jobSyncQueue;
      const es = this.elasticsearchService;
      if (queue) {
        if (typeof queue.addBulk === 'function') {
          await queue.addBulk(
            jobs.map((job) => ({
              name: 'sync-job',
              data: { jobId: job._id },
              opts: queueOpts,
            })),
          );
        } else {
          await Promise.all(
            jobs.map((job) =>
              queue.add('sync-job', { jobId: job._id }, queueOpts),
            ),
          );
        }
      } else if (es) {
        await Promise.all(jobs.map((job) => es.indexJob(job)));
      }
    } catch {
      // Non-blocking sync dispatch
    }
  }
}
