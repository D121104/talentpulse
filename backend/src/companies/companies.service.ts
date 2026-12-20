import {
  BadRequestException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { InjectQueue } from '@nestjs/bull';
import { Queue } from 'bull';
import { Repository } from 'typeorm';
import { CreateCompanyDto } from './dto/create-company.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';
import { Company } from './entities/company.entity';
import { Job } from 'src/jobs/entities/job.entity';
import {
  Application,
  ApplicationStatus,
} from 'src/applications/entities/application.entity';
import { IUser } from 'src/users/users.interface';
import aqp from 'api-query-params';
import { FollowCompanyDto } from './dto/follow-company.dto';
import { RedisService } from 'src/redis/redis.service';
import { UsersService } from 'src/users/users.service';
import { Role } from 'src/decorator/customize';
import { NotificationsService } from 'src/notifications/notifications.service';
import { CreateNotificationDto } from 'src/notifications/dto/create-notification.dto';
import {
  NotificationTargetType,
  NotificationType,
} from 'src/notifications/entities/notification.entity';
import { ActiveJobQueryService } from 'src/active-jobs/active-job-query.service';
import { JobIndexingService } from 'src/job-indexing/job-indexing.service';
import { ElasticsearchService } from 'src/elasticsearch/elasticsearch.service';
import { JobSyncPayload } from 'src/elasticsearch/job-sync.processor';
import { CVProcessingService } from 'src/ai-matching/cv-processing.service';
import { ModerationService } from 'src/moderation/moderation.service';

import { User, PremiumPlan } from 'src/users/entities/user.entity';

@Injectable()
export class CompaniesService {
  constructor(
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,

    @InjectRepository(Job)
    private readonly jobRepo: Repository<Job>,

    @InjectRepository(User)
    private readonly userRepo: Repository<User>,

    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,

    private readonly redisService: RedisService,

    private readonly notificationService: NotificationsService,

    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,

    private readonly activeJobQueryService: ActiveJobQueryService,

    private readonly jobIndexingService: JobIndexingService,

    @Optional()
    private readonly elasticsearchService?: ElasticsearchService,

    @Optional()
    @InjectQueue('job-sync-es')
    private readonly jobSyncQueue?: Queue<JobSyncPayload>,

    @Optional()
    private readonly cvProcessingService?: CVProcessingService,

    @Optional()
    private readonly moderationService?: ModerationService,
  ) {}

  // Create a new company (Admin only), invalidate Redis cache
  async create(createCompanyDto: CreateCompanyDto, user: IUser) {
    const companyExist = await this.companyRepo.findOne({
      where: { name: createCompanyDto.name },
    });

    if (companyExist) throw new BadRequestException('Tên công ty đã tồn tại');

    const newCompany = this.companyRepo.create({
      ...createCompanyDto,
      isActive: true,
      createdBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const savedCompany = await this.companyRepo.save(newCompany);
    await this.redisService.invalidateCompaniesCache();

    return savedCompany;
  }

  async getAll() {
    return await this.companyRepo.find({
      where: { isActive: true, isDeleted: false },
    });
  }

  async getAllByAdmin(qs: any) {
    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.companyRepo
      .createQueryBuilder('company')
      .where('company.isDeleted = :isDeleted', { isDeleted: false });

    if (qs?.status === 'ACTIVE') {
      queryBuilder.andWhere('company.isActive = true');
    } else if (qs?.status === 'INACTIVE') {
      queryBuilder.andWhere('company.isActive = false');
    }

    const search = typeof qs?.search === 'string' ? qs.search.trim() : '';
    if (search) {
      queryBuilder.andWhere(
        '(company.name ILIKE :search OR company.taxCode ILIKE :search OR company.address ILIKE :search)',
        { search: `%${search}%` },
      );
    } else if (filter.name) {
      queryBuilder.andWhere('company.name ILIKE :name', {
        name: `%${filter.name}%`,
      });
    }

    if (sort) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `company.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
    } else {
      queryBuilder.orderBy('company.createdAt', 'DESC');
    }

    const [companies, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const companyIds = companies.map((c) => c._id);
    let jobCountMap: Record<string, number> = {};

    if (companyIds.length > 0) {
      const jobCounts = await this.jobRepo
        .createQueryBuilder('job')
        .select("job.company->>'_id'", 'companyId')
        .addSelect('COUNT(job._id)', 'count')
        .where("job.company->>'_id' IN (:...companyIds)", { companyIds })
        .andWhere('job.isDeleted = :isDeleted', { isDeleted: false })
        .groupBy("job.company->>'_id'")
        .getRawMany();

      jobCountMap = jobCounts.reduce((acc, row) => {
        if (row.companyId) {
          acc[row.companyId] = parseInt(row.count, 10) || 0;
        }
        return acc;
      }, {} as Record<string, number>);
    }

    const trustMap = this.moderationService
      ? await this.moderationService.getCompanyTrustMap(companyIds)
      : {};

    const companiesWithJobCount = companies.map((c) => ({
      ...c,
      jobCount: jobCountMap[c._id] || 0,
      avgRating: trustMap[c._id]?.avgRating ?? 0,
      totalVotes: trustMap[c._id]?.totalVotes ?? 0,
      lowRatingCount: trustMap[c._id]?.lowRatingCount ?? 0,
    }));

    const totalPage = Math.ceil(totalRecord / limit);

    return {
      meta: {
        current: current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: companiesWithJobCount,
    };
  }

  async findAll(qs: any) {
    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;
    delete filter.isActive;

    const limit = qs.pageSize ? parseInt(qs.pageSize, 10) : 9;
    const current = qs.current ? parseInt(qs.current, 10) : 1;
    const skip = Math.max(0, (current - 1) * limit);

    // Extract userId for checking follow status
    const userId = filter.userId || qs.userId;
    delete filter.userId;

    const searchTerm = (
      qs.search ||
      qs.q ||
      qs.name ||
      filter.name ||
      ''
    ).trim();

    const queryBuilder = this.companyRepo
      .createQueryBuilder('company')
      .where('company.isActive = :isActive', { isActive: true })
      .andWhere('company.isDeleted = :isDeleted', { isDeleted: false });

    // Search by both Name and Address / Location / Description
    if (searchTerm) {
      queryBuilder.andWhere(
        '(company.name ILIKE :search OR company.address ILIKE :search OR company.description ILIKE :search)',
        { search: `%${searchTerm}%` },
      );
    }

    const rawScale = (filter.scale || qs.scale) as string | undefined;
    if (rawScale && typeof rawScale === 'string' && rawScale.trim()) {
      const scaleStr = rawScale.trim().toLowerCase();
      if (scaleStr.includes('10-50') || scaleStr.includes('10 - 50')) {
        queryBuilder.andWhere(
          '(company.scale ILIKE :s1 OR company.scale ILIKE :s2 OR company.scale ILIKE :s3)',
          { s1: '%10-50%', s2: '%10 - 50%', s3: '%dưới 50%' },
        );
      } else if (scaleStr.includes('50-100') || scaleStr.includes('50 - 100')) {
        queryBuilder.andWhere(
          '(company.scale ILIKE :s1 OR company.scale ILIKE :s2 OR company.scale ILIKE :s3)',
          { s1: '%50-100%', s2: '%50 - 100%', s3: '%50-200%' },
        );
      } else if (
        scaleStr.includes('100-500') ||
        scaleStr.includes('100 - 500')
      ) {
        queryBuilder.andWhere(
          '(company.scale ILIKE :s1 OR company.scale ILIKE :s2 OR company.scale ILIKE :s3)',
          { s1: '%100-500%', s2: '%100 - 500%', s3: '%50-200%' },
        );
      } else if (
        scaleStr.includes('500+') ||
        scaleStr.includes('500-1000') ||
        scaleStr.includes('trên 500') ||
        scaleStr.includes('tren 500') ||
        scaleStr === '500+' ||
        scaleStr === '500'
      ) {
        queryBuilder.andWhere(
          '(company.scale ILIKE :s1 OR company.scale ILIKE :s2 OR company.scale ILIKE :s3 OR company.scale ILIKE :s4 OR company.scale ILIKE :s5)',
          {
            s1: '%500+%',
            s2: '%500-1000%',
            s3: '%1000+%',
            s4: '%trên 500%',
            s5: '%500%',
          },
        );
      } else {
        const clean = scaleStr.replace(/nhân viên|nhân sự|người/gi, '').trim();
        if (clean) {
          queryBuilder.andWhere(
            '(company.scale ILIKE :cleanPattern OR company.scale = :rawScale)',
            { cleanPattern: `%${clean}%`, rawScale: rawScale.trim() },
          );
        } else {
          queryBuilder.andWhere('company.scale = :rawScale', {
            rawScale: rawScale.trim(),
          });
        }
      }
    }

    // Priority Ordering: Companies with active HR Premium come first, then createdAt DESC
    queryBuilder.addOrderBy(
      `CASE WHEN (company.isPremium = true AND (company.premiumExpiresAt IS NULL OR company.premiumExpiresAt > NOW())) THEN 1 ELSE 0 END`,
      'DESC',
    );

    if (sort && Object.keys(sort).length > 0) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `company.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
    } else {
      queryBuilder.addOrderBy('company.createdAt', 'DESC');
    }

    const [companies, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);

    // Fetch top 2 most recent active jobs (createdAt DESC) & jobCount & isFollowed & isPremium for each company
    const companiesWithDetails = await Promise.all(
      companies.map(async (company) => {
        const isFollowed = userId
          ? (company.usersFollow || []).some(
              (followerId) => followerId === userId,
            )
          : false;

        const isPremium = Boolean(
          company.isPremium &&
            (!company.premiumExpiresAt ||
              new Date(company.premiumExpiresAt) > new Date()),
        );

        const [topJobs, jobCount] = await Promise.all([
          this.jobRepo
            .createQueryBuilder('job')
            .select([
              'job._id',
              'job.name',
              'job.salary',
              'job.level',
              'job.location',
              'job.workingModel',
              'job.createdAt',
            ])
            .where("job.company->>'_id' = :companyId", {
              companyId: company._id,
            })
            .andWhere('job.isActive = :isActive', { isActive: true })
            .andWhere('job.isDeleted = :isDeleted', { isDeleted: false })
            .orderBy('job.createdAt', 'DESC')
            .take(2)
            .getMany(),
          this.jobRepo
            .createQueryBuilder('job')
            .where("job.company->>'_id' = :companyId", {
              companyId: company._id,
            })
            .andWhere('job.isActive = :isActive', { isActive: true })
            .andWhere('job.isDeleted = :isDeleted', { isDeleted: false })
            .getCount(),
        ]);

        return {
          ...company,
          isPremium,
          isFollowed,
          jobCount,
          topJobs,
        };
      }),
    );

    return {
      meta: {
        current: current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: companiesWithDetails,
    };
  }

  // User follows a company. Adds userId to usersFollow array.
  async followCompany(companyDto: FollowCompanyDto, user: IUser) {
    const { companyId } = companyDto;

    const companyExist = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!companyExist) throw new BadRequestException('Không tìm thấy công ty');

    const usersFollow = companyExist.usersFollow || [];
    const userFollow = usersFollow.some((item) => item === user._id);

    if (userFollow) {
      throw new BadRequestException('Bạn đã theo dõi công ty này rồi');
    }

    usersFollow.push(user._id);
    await this.companyRepo.update(companyId, { usersFollow });

    // Send notification to all HRs when user follows company
    const hrsInCompany = await this.usersService.findAllByCompanyId(companyId);
    if (hrsInCompany && hrsInCompany.length > 0) {
      for (const hr of hrsInCompany) {
        const notiObj: CreateNotificationDto = {
          userId: hr._id.toString(),
          title: 'Công ty của bạn có người theo dõi mới',
          content: `Người dùng ${user.name} đã theo dõi công ty của bạn.`,
          type: NotificationType.COMPANY,
          targetType: NotificationTargetType.COMPANY,
          targetId: companyId,
          data: { companyId },
        };
        this.notificationService.create(notiObj);
      }
    }

    return user._id;
  }

  async verifyCompany(companyId: string) {
    const companyExist = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!companyExist) throw new BadRequestException('Không tìm thấy công ty');

    const isAlreadyActive = companyExist.isActive;
    const newActiveStatus = !isAlreadyActive;

    await this.companyRepo.update(companyId, { isActive: newActiveStatus });

    // Update jobs belonging to this company with new isActive status
    const jobs = await this.jobRepo
      .createQueryBuilder('job')
      .where("job.company->>'_id' = :companyId", { companyId })
      .getMany();

    for (const job of jobs) {
      const updatedCompany = { ...job.company, isActive: newActiveStatus };
      await this.jobRepo.update(job._id, { company: updatedCompany });
      job.company = updatedCompany;
      await this.syncSingleCompanyJob(job, 'sync-job');
    }

    await this.redisService.invalidateCompaniesCache();
    await this.redisService.invalidateJobsCache();

    // Notify all HRs in company
    const hrsInCompany = await this.usersService.findAllByCompanyId(companyId);

    if (hrsInCompany && hrsInCompany.length > 0) {
      for (const hr of hrsInCompany) {
        const notiObj: CreateNotificationDto = {
          userId: hr._id.toString(),
          title: isAlreadyActive
            ? 'Công ty của bạn đã bị khóa'
            : 'Công ty của bạn đã được duyệt',
          content: isAlreadyActive
            ? 'Công ty của bạn đã bị khóa bởi quản trị viên. Vui lòng liên hệ để biết thêm chi tiết.'
            : 'Công ty của bạn đã được duyệt bởi quản trị viên. Bây giờ bạn có thể đăng tuyển dụng',
          type: NotificationType.COMPANY,
          targetType: NotificationTargetType.COMPANY,
          targetId: companyId,
          data: { companyId },
        };

        await this.notificationService.create(notiObj);
      }
    }

    return {
      message: 'Xác thực công ty thành công',
      isActive: newActiveStatus,
    };
  }

  async createByHr(createCompanyDto: CreateCompanyDto, user: IUser) {
    const companyExist = await this.companyRepo.findOne({
      where: { name: createCompanyDto.name },
    });

    if (companyExist) throw new BadRequestException('Tên công ty đã tồn tại');

    const newCompany = this.companyRepo.create({
      ...createCompanyDto,
      isActive: true,
      createdBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const savedCompany = await this.companyRepo.save(newCompany);
    await this.redisService.invalidateCompaniesCache();

    return savedCompany;
  }

  async unfollowCompany(companyDto: FollowCompanyDto, user: IUser) {
    const { companyId } = companyDto;

    const companyExist = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!companyExist) throw new BadRequestException('Không tìm thấy công ty');

    const usersFollow = (companyExist.usersFollow || []).filter(
      (item) => item !== user._id,
    );

    await this.companyRepo.update(companyId, { usersFollow });
    return user._id;
  }

  async findOne(id: string) {
    const company = await this.companyRepo.findOne({ where: { _id: id } });

    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    const hrsInCompany = await this.getCompanyHrs(id);

    const jobCount = await this.jobRepo
      .createQueryBuilder('job')
      .where("job.company->>'_id' = :companyId", { companyId: company._id })
      .andWhere('job.isDeleted = :isDeleted', { isDeleted: false })
      .getCount();

    return {
      ...company,
      hrs: hrsInCompany,
      hr: hrsInCompany && hrsInCompany.length > 0 ? hrsInCompany[0] : null,
      jobCount,
    };
  }

  async getCompanyHrs(companyId: string) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    const hrs = await this.usersService.findAllByCompanyId(companyId);
    const creatorId = company.createdBy?._id?.toString();

    return hrs.map((hr) => {
      const isLead = Boolean(creatorId && hr._id?.toString() === creatorId);
      return {
        ...hr,
        isLead,
        hrRole: isLead ? 'LEAD' : 'MEMBER',
      };
    });
  }

  async findWithUserFollow(companyId: string) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    return company;
  }

  async update(id: string, updateCompanyDto: UpdateCompanyDto, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    if (
      userInDb.role !== Role.ADMIN &&
      (!userInDb.company?._id || userInDb.company._id.toString() !== id)
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền cập nhật thông tin công ty này',
      );
    }

    const updatePayload: any = {
      ...updateCompanyDto,
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
    };

    if (
      updateCompanyDto.lat != null &&
      updateCompanyDto.lon != null &&
      !isNaN(Number(updateCompanyDto.lat)) &&
      !isNaN(Number(updateCompanyDto.lon))
    ) {
      const nextLat = Number(updateCompanyDto.lat);
      const nextLon = Number(updateCompanyDto.lon);
      updatePayload.lat = nextLat;
      updatePayload.lon = nextLon;
      updatePayload.location = {
        type: 'Point',
        coordinates: [nextLon, nextLat],
      };
    }

    const result = await this.companyRepo.update(id, updatePayload);
    const updatedCompany = await this.companyRepo.findOne({ where: { _id: id } });

    const companyJobs = await this.jobRepo
      .createQueryBuilder('job')
      .where("job.company->>'_id' = :companyId", { companyId: id })
      .andWhere('job.isDeleted = false')
      .getMany();

    if (updatedCompany && companyJobs.length > 0) {
      const snapshotUpdate = {
        _id: updatedCompany._id,
        name: updatedCompany.name,
        logo: updatedCompany.logo,
        isActive: updatedCompany.isActive,
        scale: updatedCompany.scale,
        address: updatedCompany.address,
      };
      for (const job of companyJobs) {
        const jobPatch: any = { company: snapshotUpdate };
        if (updatePayload.location) {
          jobPatch.lat = updatePayload.lat;
          jobPatch.lon = updatePayload.lon;
          jobPatch.locationPoint = updatePayload.location;
        }
        await this.jobRepo.update(job._id, jobPatch);
      }
    }

    await this.redisService.invalidateCompaniesCache();
    await this.redisService.invalidateJobsCache();
    await this.enqueueCompanyJobs(id);
    return result;
  }

  async remove(id: string, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    if (
      userInDb.role !== Role.ADMIN &&
      (!userInDb.company?._id || userInDb.company._id.toString() !== id)
    ) {
      throw new ForbiddenException(
        'Bạn không có quyền xóa công ty này',
      );
    }

    const company = await this.companyRepo.findOne({ where: { _id: id } });
    if (!company) throw new BadRequestException('Không tìm thấy công ty');

    await this.companyRepo.update(id, {
      isActive: false,
      isDeleted: true,
      deletedAt: new Date(),
      deletedBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const result = await this.companyRepo.softDelete(id);
    await this.redisService.invalidateCompaniesCache();
    await this.redisService.invalidateJobsCache();
    await this.enqueueCompanyJobs(id, 'delete-job');
    return result;
  }

  private async syncSingleCompanyJob(
    job: Job,
    action: 'sync-job' | 'delete-job' = 'sync-job',
  ): Promise<void> {
    await this.jobIndexingService.enqueue(job._id);
    if (action === 'sync-job') {
      try {
        await this.cvProcessingService?.reprocessAllCVsForJob(job._id);
      } catch {
        // Keep company update resilient when queue is unavailable
      }
    }
    try {
      if (this.jobSyncQueue) {
        await this.jobSyncQueue.add(
          action,
          { jobId: job._id },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: true,
          },
        );
      } else if (this.elasticsearchService) {
        if (action === 'delete-job') {
          await this.elasticsearchService.deleteJob(job._id);
        } else {
          await this.elasticsearchService.indexJob(job);
        }
      }
    } catch {
      // Keep company update resilient when queue/ES is unavailable
    }
  }

  private async enqueueCompanyJobs(
    companyId: string,
    action: 'sync-job' | 'delete-job' = 'sync-job',
  ): Promise<void> {
    const jobs = await this.jobRepo
      .createQueryBuilder('job')
      .where("job.company->>'_id' = :companyId", { companyId })
      .getMany();
    for (const job of jobs) {
      await this.syncSingleCompanyJob(job, action);
    }
  }

  async countCompanies() {
    return await this.companyRepo.count({ where: { isDeleted: false } });
  }

  // HR requests to join a company
  async requestJoinCompany(companyId: string, user: IUser) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    // Check if already a member
    const hrsInCompany = await this.usersService.findAllByCompanyId(companyId);
    if (hrsInCompany.some((hr) => hr._id.toString() === user._id.toString())) {
      throw new BadRequestException('Bạn đã là thành viên của công ty này');
    }

    // Check if already pending
    const pending = company.pendingHrs || [];
    if (pending.some((p) => p.userId === user._id.toString())) {
      throw new BadRequestException('Bạn đã gửi yêu cầu tham gia trước đó');
    }

    pending.push({
      userId: user._id.toString(),
      name: user.name,
      email: user.email,
      avatar: user.avatar || '',
      requestedAt: new Date(),
    });

    await this.companyRepo.update(companyId, { pendingHrs: pending });

    // Notify company creator
    const hrId = company.createdBy?._id?.toString();
    if (hrId) {
      const content = `${user.name} (${user.email}) muốn tham gia công ty ${company.name}. Hãy duyệt yêu cầu!`;
      await this.notificationService.create({
        userId: hrId,
        title: 'Yêu cầu tham gia công ty',
        content,
        type: NotificationType.COMPANY,
        targetType: NotificationTargetType.COMPANY,
        targetId: companyId,
        data: { companyId, requestUserId: user._id.toString() },
      });
    }

    return { message: 'Đã gửi yêu cầu tham gia công ty. Vui lòng chờ duyệt!' };
  }

  // Approve HR join request
  async approveHrRequest(companyId: string, userId: string, approver: IUser) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    if (company.createdBy?._id?.toString() !== approver._id.toString()) {
      throw new ForbiddenException(
        'Chỉ HR Trưởng (người tạo công ty) mới có quyền duyệt yêu cầu tham gia',
      );
    }

    const pending = company.pendingHrs || [];
    const request = pending.find((p) => p.userId === userId);
    if (!request) {
      throw new BadRequestException('Không tìm thấy yêu cầu tham gia');
    }

    const updatedPending = pending.filter((p) => p.userId !== userId);
    await this.companyRepo.update(companyId, { pendingHrs: updatedPending });

    // Add user to company
    await this.usersService.updateUserCompany(userId, {
      _id: companyId,
      name: company.name,
      isActive: true,
    });

    // Notify the requesting user
    const content = `Bạn đã được duyệt tham gia công ty ${company.name}!`;
    const notiObj = {
      userId,
      title: 'Đã được duyệt vào công ty',
      content,
      type: NotificationType.COMPANY,
      targetType: NotificationTargetType.COMPANY,
      targetId: companyId,
      data: { companyId },
    };
    await this.notificationService.create(notiObj as CreateNotificationDto);

    return { message: `Đã duyệt ${request.name} vào công ty` };
  }

  // Reject HR join request
  async rejectHrRequest(companyId: string, userId: string, approver: IUser) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    if (company.createdBy?._id?.toString() !== approver._id.toString()) {
      throw new ForbiddenException(
        'Chỉ HR Trưởng (người tạo công ty) mới có quyền từ chối yêu cầu tham gia',
      );
    }

    const pending = company.pendingHrs || [];
    const request = pending.find((p) => p.userId === userId);
    if (!request) {
      throw new BadRequestException('Không tìm thấy yêu cầu tham gia');
    }

    const updatedPending = pending.filter((p) => p.userId !== userId);
    await this.companyRepo.update(companyId, { pendingHrs: updatedPending });

    // Notify the requesting user
    const content = `Yêu cầu tham gia công ty ${company.name} đã bị từ chối.`;
    const notiObj = {
      userId,
      title: 'Yêu cầu tham gia bị từ chối',
      content,
      type: NotificationType.COMPANY,
      targetType: NotificationTargetType.NONE,
      data: { companyId },
    };
    await this.notificationService.create(notiObj as CreateNotificationDto);

    return { message: `Đã từ chối yêu cầu của ${request.name}` };
  }

  // Check if a user is the company creator
  async isCompanyCreator(companyId: string, userId: string): Promise<boolean> {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) return false;
    return company.createdBy?._id?.toString() === userId;
  }

  // Get pending HR requests for a company
  async getPendingHrs(companyId: string, user?: IUser) {
    const company = await this.companyRepo.findOne({
      where: { _id: companyId },
    });
    if (!company) throw new NotFoundException('Không tìm thấy công ty');

    if (user && user.role !== Role.ADMIN) {
      const isCreator =
        company.createdBy?._id?.toString() === user._id?.toString();
      if (!isCreator) {
        const userInDb = await this.usersService.findOneByEmail(user.email);
        if (userInDb?.company?._id?.toString() !== companyId) {
          throw new ForbiddenException(
            'Bạn không có quyền xem danh sách HR chờ duyệt của công ty khác',
          );
        }
      }
    }

    return company.pendingHrs || [];
  }

  // Create company by HR (separate from registration)
  async createCompanyByHr(createCompanyDto: CreateCompanyDto, user: IUser) {
    const companyExist = await this.companyRepo.findOne({
      where: { name: createCompanyDto.name },
    });

    if (companyExist) throw new BadRequestException('Tên công ty đã tồn tại');

    const newCompany = this.companyRepo.create({
      ...createCompanyDto,
      isActive: true,
      createdBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const savedCompany = await this.companyRepo.save(newCompany);

    // Assign company to the HR user
    await this.usersService.updateUserCompany(user._id.toString(), {
      _id: savedCompany._id.toString(),
      name: savedCompany.name,
      isActive: true,
    });

    await this.redisService.invalidateCompaniesCache();

    // Notify all admins about the new company
    const admins = await this.usersService.findAllAdmins();
    if (admins && admins.length > 0) {
      const adminIds = admins.map((admin) => admin._id.toString());
      const title = 'Công ty mới được tạo';
      const content = `Công ty: ${savedCompany.name} đã được tạo bởi HR: ${user.name}. Duyệt ngay!`;
      await this.notificationService.createBulk(
        adminIds,
        title,
        content,
        NotificationType.COMPANY,
        NotificationTargetType.COMPANY,
        savedCompany._id.toString(),
        { companyId: savedCompany._id.toString() },
      );
    }

    return savedCompany;
  }

  // Get comprehensive HR dashboard statistics from PostgreSQL
  async getHrDashboardStats(user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);
    if (!userInDb || !userInDb.company || !userInDb.company._id) {
      const isPrem = userInDb ? this.usersService.isHrPremium(userInDb) : false;
      return {
        hasCompany: false,
        isProfileComplete: false,
        isPremium: isPrem,
        premiumPlan: userInDb?.premiumPlan || 'FREE',
        premiumExpiresAt: userInDb?.premiumExpiresAt || null,
        company: null,
        stats: {
          totalJobs: 0,
          activeJobs: 0,
          todayJobsPostedCount: 0,
          maxActiveJobs: isPrem ? 999999 : 6,
          maxDailyJobs: isPrem ? 999999 : 6,
          totalApplications: 0,
          pendingApplications: 0,
          reviewingApplications: 0,
          approvedApplications: 0,
          rejectedApplications: 0,
          followersCount: 0,
          dailyApplicationStats: [],
          topJobs: [],
          recentApplications: [],
        },
      };
    }

    const companyId = userInDb.company._id;
    const company = await this.companyRepo.findOne({
      where: { _id: companyId, isDeleted: false },
    });

    if (!company) {
      const isPrem = this.usersService.isHrPremium(userInDb);
      return {
        hasCompany: false,
        isProfileComplete: false,
        isPremium: isPrem,
        premiumPlan: userInDb.premiumPlan || 'FREE',
        premiumExpiresAt: userInDb.premiumExpiresAt || null,
        company: null,
        stats: {
          totalJobs: 0,
          activeJobs: 0,
          todayJobsPostedCount: 0,
          maxActiveJobs: isPrem ? 999999 : 6,
          maxDailyJobs: isPrem ? 999999 : 6,
          totalApplications: 0,
          pendingApplications: 0,
          reviewingApplications: 0,
          approvedApplications: 0,
          rejectedApplications: 0,
          followersCount: 0,
          dailyApplicationStats: [],
          topJobs: [],
          recentApplications: [],
        },
      };
    }

    const isProfileComplete = Boolean(
      company.name &&
        company.taxCode &&
        company.scale &&
        company.address &&
        company.description &&
        company.logo,
    );

    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );

    // Total jobs & active jobs & today jobs
    const allCompanyJobs = await this.jobRepo
      .createQueryBuilder('job')
      .where("job.company->>'_id' = :companyId", { companyId })
      .andWhere('job.isDeleted = :isDeleted', { isDeleted: false })
      .orderBy('job.createdAt', 'DESC')
      .getMany();

    const totalJobs = allCompanyJobs.length;
    const activeJobs = await this.activeJobQueryService
      .createActiveQuery(now)
      .andWhere("job.company->>'_id' = :companyId", { companyId })
      .getCount();
    const todayJobsPostedCount = allCompanyJobs.filter(
      (job) => new Date(job.createdAt) >= startOfToday,
    ).length;

    // Applications counts
    const applications = await this.applicationRepo
      .createQueryBuilder('app')
      .leftJoinAndSelect('app.job', 'job')
      .leftJoinAndSelect('app.user', 'user')
      .leftJoinAndSelect('app.cv', 'cv')
      .leftJoinAndSelect('app.onlineCv', 'onlineCv')
      .where('app.companyId = :companyId', { companyId })
      .andWhere('app.isDeleted = :isDeleted', { isDeleted: false })
      .orderBy('app.createdAt', 'DESC')
      .getMany();

    const totalApplications = applications.length;
    const pendingApplications = applications.filter(
      (app) => app.status === ApplicationStatus.PENDING,
    ).length;
    const reviewingApplications = applications.filter(
      (app) => app.status === ApplicationStatus.REVIEWING,
    ).length;
    const consideringApplications = applications.filter(
      (app) => app.status === ApplicationStatus.CONSIDERING,
    ).length;
    const approvedApplications = applications.filter(
      (app) =>
        app.status === ApplicationStatus.APPROVED ||
        app.status === ApplicationStatus.SUITABLE,
    ).length;
    const rejectedApplications = applications.filter(
      (app) => app.status === ApplicationStatus.REJECTED,
    ).length;

    // 7-day breakdown (from 6 days ago up to today)
    const dailyApplicationStats: {
      date: string;
      label: string;
      count: number;
    }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const dayEnd = new Date(
        d.getFullYear(),
        d.getMonth(),
        d.getDate(),
        23,
        59,
        59,
        999,
      );

      const count = applications.filter((app) => {
        const appDate = new Date(app.createdAt);
        return appDate >= dayStart && appDate <= dayEnd;
      }).length;

      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const dateStr = `${d.getFullYear()}-${month}-${day}`;

      dailyApplicationStats.push({
        date: dateStr,
        label: `${day}/${month}`,
        count,
      });
    }

    // Top jobs with application counts
    const jobAppCounts: Record<string, number> = {};
    applications.forEach((app) => {
      if (app.jobId) {
        jobAppCounts[app.jobId] = (jobAppCounts[app.jobId] || 0) + 1;
      }
    });

    const topJobs = allCompanyJobs
      .map((job) => ({
        _id: job._id,
        name: job.name,
        salary: job.salary,
        level: job.level,
        location: job.location,
        createdAt: job.createdAt,
        endDate: job.endDate,
        isActive: job.isActive,
        isHot: job.isHot || false,
        boostedAt: job.boostedAt || null,
        applicationsCount: jobAppCounts[job._id] || 0,
      }))
      .sort((a, b) => b.applicationsCount - a.applicationsCount)
      .slice(0, 5);

    // Recent 5 applications
    const recentApplications = applications.slice(0, 5).map((app) => ({
      _id: app._id,
      status: app.status,
      createdAt: app.createdAt,
      job: app.job
        ? { _id: app.job._id, name: app.job.name }
        : { _id: app.jobId, name: 'Vị trí đã đóng' },
      user: app.user
        ? {
            _id: app.user._id,
            name: app.user.name,
            email: app.user.email,
            avatar: app.user.avatar,
            address: app.user.address,
          }
        : null,
      cv: app.cv
        ? {
            _id: app.cv._id,
            title: app.cv.title,
            url: app.cv.url,
          }
        : app.onlineCv
          ? {
              _id: app.onlineCv._id,
              title:
                app.onlineCv.title ||
                app.onlineCv.position ||
                app.onlineCv.fullName ||
                'Online CV',
              url: app.onlineCv.pdfUrl || '',
            }
          : null,
    }));

    const isPremium = this.usersService.isHrPremium(userInDb);
    const maxActiveJobs = this.usersService.getUserMaxActiveJobs(userInDb);
    const maxDailyJobs = maxActiveJobs;
    const hotJobLimit = await this.usersService.getUserHotJobLimit(userInDb);
    const candidateSearchLimit =
      await this.usersService.getUserCandidateSearchLimit(userInDb);
    const userPackage = await this.usersService.getUserPackage(userInDb);

    return {
      hasCompany: true,
      isProfileComplete,
      isPremium,
      premiumPlan: userInDb.premiumPlan || 'FREE',
      premiumExpiresAt: userInDb.premiumExpiresAt || null,
      company: {
        _id: company._id,
        name: company.name,
        description: company.description,
        address: company.address,
        logo: company.logo,
        taxCode: company.taxCode,
        scale: company.scale,
        isActive: company.isActive,
        usersFollow: company.usersFollow || [],
        createdAt: company.createdAt,
      },
      stats: {
        totalJobs,
        activeJobs,
        maxActiveJobs,
        todayJobsPostedCount,
        maxDailyJobs,
        hotJobLimit,
        candidateSearchLimit,
        packageName: userPackage
          ? userPackage.name
          : isPremium
          ? 'HR Premium'
          : 'HR Standard',
        totalApplications,
        pendingApplications,
        reviewingApplications,
        consideringApplications,
        approvedApplications,
        rejectedApplications,
        followersCount: company.usersFollow?.length || 0,
        dailyApplicationStats,
        topJobs,
        recentApplications,
      },
    };
  }

  async getTopHiringCompanies(limit = 10) {
    const now = new Date();

    const rawResults = await this.companyRepo
      .createQueryBuilder('c')
      .leftJoin(
        Job,
        'j',
        `j.company->>'_id' = c._id::text AND j.isDeleted = false AND j.isActive = true AND (j.startDate IS NULL OR j.startDate <= :now) AND (j.endDate IS NULL OR j.endDate >= :now)`,
        { now },
      )
      .where('c.isActive = :isActive AND c.isDeleted = :isDeleted', {
        isActive: true,
        isDeleted: false,
      })
      .select([
        'c._id as "_id"',
        'c.name as "name"',
        'c.logo as "logo"',
        'c.address as "address"',
        'c.scale as "scale"',
        'c.taxCode as "taxCode"',
        'c.isPremium as "isPremium"',
        'COUNT(j._id) as "openJobs"',
      ])
      .groupBy('c._id')
      .addGroupBy('c.name')
      .addGroupBy('c.logo')
      .addGroupBy('c.address')
      .addGroupBy('c.scale')
      .addGroupBy('c.taxCode')
      .addGroupBy('c.isPremium')
      .orderBy('"openJobs"', 'DESC')
      .addOrderBy('c.isPremium', 'DESC')
      .addOrderBy('c.name', 'ASC')
      .limit(limit)
      .getRawMany();

    return rawResults.map((r) => ({
      _id: r._id,
      name: r.name,
      logo: r.logo || null,
      address: r.address || null,
      scale: r.scale || null,
      taxCode: r.taxCode || null,
      isPremium: Boolean(r.isPremium),
      openJobs: parseInt(r.openJobs, 10) || 0,
    }));
  }
}
