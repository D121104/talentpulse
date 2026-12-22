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
import { Cron, CronExpression } from '@nestjs/schedule';
import { Queue } from 'bull';
import {
  Repository,
  MoreThan,
  LessThanOrEqual,
  MoreThanOrEqual,
  Between,
  In,
  Not,
} from 'typeorm';
import { CreateJobDto } from './dto/create-job.dto';
import { UpdateJobDto } from './dto/update-job.dto';
import { Job } from './entities/job.entity';
import { JobApplicantView } from './entities/job-applicant-view.entity';
import aqp from 'api-query-params';
import { IUser } from 'src/users/users.interface';
import { Role } from 'src/decorator/customize';
import { UsersService } from 'src/users/users.service';
import { RedisService } from 'src/redis/redis.service';
import { Company } from 'src/companies/entities/company.entity';
import { User } from 'src/users/entities/user.entity';
import {
  Application,
  ApplicationStatus,
} from 'src/applications/entities/application.entity';
import { UserCV } from 'src/usercvs/entities/usercv.entity';
import { OnlineCV } from 'src/online-cvs/entities/online-cv.entity';
import { CandidateCareerProfile } from 'src/candidate-career-profile/entities/candidate-career-profile.entity';
import { Subscriber } from 'src/subscribers/entities/subscriber.entity';
import { CVParseStatus } from 'src/usercvs/cv-parse-status';
import {
  CandidateRecommendationSignals,
  extractSignalsFromOnlineCv,
  foldVietnameseText,
  normalizeSkillKey,
  scoreJobForCandidate,
} from './job-recommendation.utils';
import {
  calculateHaversineKm,
  MapDistanceMatrixMeta,
  MapRouteResult,
  MapRoutingService,
  MapTravelMode,
  normalizeTravelMode,
} from './map-routing.service';
import { NotificationsService } from 'src/notifications/notifications.service';
import {
  NotificationTargetType,
  NotificationType,
} from 'src/notifications/entities/notification.entity';
import { CVProcessingService } from 'src/ai-matching/cv-processing.service';
import { ActiveJobQueryService } from 'src/active-jobs/active-job-query.service';
import { JobIndexingService } from 'src/job-indexing/job-indexing.service';
import { ElasticsearchService } from 'src/elasticsearch/elasticsearch.service';
import { JobSyncPayload } from 'src/elasticsearch/job-sync.processor';
import { areQueueWorkersEnabled } from 'src/config/runtime-flags';

const VIETNAMESE_UPPER_CHARS =
  'ÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ';
const VIETNAMESE_LOWER_CHARS =
  'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ';
const VIETNAMESE_FOLDED_CHARS =
  'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd';

function normalizeVietnameseKeyword(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function sqlFoldVietnamese(expr: string): string {
  return `translate(lower(${expr}), '${VIETNAMESE_LOWER_CHARS}${VIETNAMESE_UPPER_CHARS}', '${VIETNAMESE_FOLDED_CHARS}${VIETNAMESE_FOLDED_CHARS}')`;
}

export function getIsoWeekString(d: Date = new Date()): string {
  const target = new Date(d.valueOf());
  const dayNr = (d.getDay() + 6) % 7;
  target.setDate(target.getDate() - dayNr + 3);
  const firstThursday = target.valueOf();
  target.setMonth(0, 1);
  if (target.getDay() !== 4) {
    target.setMonth(0, 1 + ((4 - target.getDay() + 7) % 7));
  }
  const weekNumber =
    1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
  return `${d.getFullYear()}-W${String(weekNumber).padStart(2, '0')}`;
}

export function getCurrentWeekRange(now: Date = new Date()) {
  const current = new Date(now);
  const day = current.getDay(); // 0 is Sunday, 1 is Monday, ...
  const diffToMonday = (day === 0 ? -6 : 1) - day;
  const startOfWeek = new Date(current);
  startOfWeek.setDate(current.getDate() + diffToMonday);
  startOfWeek.setHours(0, 0, 0, 0);

  const nextWeekReset = new Date(startOfWeek);
  nextWeekReset.setDate(startOfWeek.getDate() + 7);

  return { startOfWeek, nextWeekReset };
}

export function applyCompanyDiversity(
  jobs: any[],
  maxPerCompanyInFirstSlide = 2,
  maxTotalPerCompany = 3,
): any[] {
  const result: any[] = [];
  const companyCounts = new Map<string, number>();
  const deferredJobs: any[] = [];

  for (const job of jobs) {
    const companyId = job.company?._id || 'unknown';
    const currentCount = companyCounts.get(companyId) || 0;

    if (result.length < 9) {
      if (currentCount < maxPerCompanyInFirstSlide) {
        result.push(job);
        companyCounts.set(companyId, currentCount + 1);
      } else {
        deferredJobs.push(job);
      }
    } else {
      if (currentCount < maxTotalPerCompany) {
        result.push(job);
        companyCounts.set(companyId, currentCount + 1);
      } else {
        deferredJobs.push(job);
      }
    }
  }

  for (const job of deferredJobs) {
    const companyId = job.company?._id || 'unknown';
    const currentCount = companyCounts.get(companyId) || 0;
    if (currentCount < maxTotalPerCompany) {
      result.push(job);
      companyCounts.set(companyId, currentCount + 1);
    }
  }

  return result;
}

export interface MapSearchCluster {
  clusterKey: string;
  lat: number;
  lon: number;
  jobCount: number;
  distanceKm: number | null;
  roadDistanceKm: number | null;
  durationMinutes: number | null;
  travelMode: MapTravelMode;
  routingProvider: MapDistanceMatrixMeta['provider'];
  companyName: string | null;
  companyLogo: string | null;
  sampleJobId: string | null;
  sampleJobName: string | null;
  sampleSalary: number | null;
  sampleWorkingModel: string | null;
}

@Injectable()
export class JobsService {
  constructor(
    @InjectRepository(Job)
    private readonly jobRepo: Repository<Job>,

    private readonly redisService: RedisService,

    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,

    @InjectRepository(Application)
    private readonly applicationRepo: Repository<Application>,

    @InjectRepository(UserCV)
    private readonly userCvRepo: Repository<UserCV>,

    @InjectRepository(OnlineCV)
    private readonly onlineCvRepo: Repository<OnlineCV>,

    @InjectRepository(JobApplicantView)
    private readonly jobApplicantViewRepo: Repository<JobApplicantView>,

    @Inject(forwardRef(() => UsersService))
    private readonly usersService: UsersService,

    private readonly notificationsService: NotificationsService,

    private readonly cvProcessingService: CVProcessingService,

    private readonly activeJobQueryService: ActiveJobQueryService,

    private readonly jobIndexingService: JobIndexingService,

    private readonly elasticsearchService: ElasticsearchService,

    @Optional()
    @InjectQueue('job-sync-es')
    private readonly jobSyncQueue?: Queue<JobSyncPayload>,

    @Optional()
    @InjectRepository(CandidateCareerProfile)
    private readonly careerProfileRepo?: Repository<CandidateCareerProfile>,

    @Optional()
    @InjectRepository(Subscriber)
    private readonly subscriberRepo?: Repository<Subscriber>,

    @Optional()
    @InjectRepository(User)
    private readonly userRepo?: Repository<User>,

    @Optional()
    private readonly mapRoutingService?: MapRoutingService,
  ) {}

  private async enqueueJobSync(
    jobId: string,
    action: 'sync-job' | 'delete-job' = 'sync-job',
  ): Promise<void> {
    try {
      if (action === 'sync-job') {
        const job = await this.jobRepo.findOne({ where: { _id: jobId } });
        if (job && !job.isDeleted && !job.deletedAt) {
          if (job.company?._id) {
            const canonicalCompany = await this.companyRepo.findOne({
              where: { _id: job.company._id },
            });
            if (canonicalCompany) {
              job.company = {
                ...job.company,
                _id: canonicalCompany._id,
                name: canonicalCompany.name,
                logo: canonicalCompany.logo,
                scale: canonicalCompany.scale,
                address: canonicalCompany.address,
                isActive: Boolean(
                  canonicalCompany.isActive &&
                    !canonicalCompany.isDeleted &&
                    !canonicalCompany.deletedAt,
                ),
              };
            }
          }
          await this.elasticsearchService.indexJob(job);
          return;
        }
      }

      await this.elasticsearchService.deleteJob(jobId);
      return;
    } catch {
      // Fall back to Bull queue retry if Elasticsearch is temporarily unreachable
      try {
        if (this.jobSyncQueue) {
          await this.jobSyncQueue.add(
            action,
            { jobId },
            {
              attempts: 3,
              backoff: { type: 'exponential', delay: 2000 },
              removeOnComplete: true,
            },
          );
        }
      } catch {
        // Ignore queue dispatch error to keep HTTP request robust
      }
    }
  }

  private async attachApplicationsCountAndExpireHot(jobs: Job[]) {
    if (jobs.length === 0) {
      return [];
    }

    const now = new Date();
    const expiredHotIds: string[] = [];
    for (const job of jobs) {
      const isHotExpired = Boolean(
        job.isHot && job.boostExpiresAt && new Date(job.boostExpiresAt) <= now,
      );
      if (isHotExpired) {
        job.isHot = false;
        expiredHotIds.push(job._id);
      }
    }

    if (expiredHotIds.length > 0) {
      await this.jobRepo.update({ _id: In(expiredHotIds) }, { isHot: false });
      for (const expiredId of expiredHotIds) {
        void this.enqueueJobSync(expiredId);
      }
      void this.redisService.invalidateJobsCache();
    }

    const jobIds = jobs.map((job) => job._id);
    const rawCounts = await this.applicationRepo
      .createQueryBuilder('app')
      .select('app.jobId', 'jobId')
      .addSelect('COUNT(app._id)', 'count')
      .where('app.jobId IN (:...jobIds)', { jobIds })
      .andWhere('app.isDeleted = false')
      .groupBy('app.jobId')
      .getRawMany<{ jobId: string; count: string }>();

    const countMap = new Map<string, number>(
      rawCounts.map((row) => [row.jobId, Number(row.count) || 0]),
    );

    return jobs.map((job) => ({
      ...job,
      applicationsCount: countMap.get(job._id) ?? 0,
    }));
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async expireOverdueHotJobs(): Promise<void> {
    if (!areQueueWorkersEnabled()) return;

    const now = new Date();
    const expiredJobs = await this.jobRepo.find({
      where: {
        isHot: true,
        boostExpiresAt: LessThanOrEqual(now),
        isDeleted: false,
      },
      select: ['_id'],
    });

    if (expiredJobs.length === 0) return;

    const expiredIds = expiredJobs.map((j) => j._id);
    await this.jobRepo.update({ _id: In(expiredIds) }, { isHot: false });

    for (const jobId of expiredIds) {
      await this.enqueueJobSync(jobId);
    }

    await this.redisService.invalidateJobsCache();
  }

  async getAll() {
    return await this.activeJobQueryService.createActiveQuery().getMany();
  }

  async getJobsByHr(user: IUser, qs: any) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    if (!userInDb.company) {
      throw new BadRequestException('Tài khoản HR chưa thuộc công ty nào');
    }

    const companyInDb = await this.companyRepo.findOne({
      where: { _id: userInDb.company._id },
    });

    if (!companyInDb) {
      throw new BadRequestException('Không tìm thấy công ty');
    }

    if (!companyInDb.isActive) {
      throw new BadRequestException(
        'Công ty hiện chưa được kích hoạt hoặc đang bị khóa',
      );
    }

    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.activeJobQueryService
      .createNonDeletedQuery()
      .andWhere("job.company->>'_id' = :companyId", {
        companyId: companyInDb._id,
      });

    if (sort) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `job.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
    } else {
      queryBuilder
        .orderBy('job.isHot', 'DESC')
        .addOrderBy('job.boostedAt', 'DESC', 'NULLS LAST')
        .addOrderBy('job.createdAt', 'DESC');
    }

    const [jobs, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);
    const jobsWithApplicationsCount =
      await this.attachApplicationsCountAndExpireHot(jobs);

    return {
      meta: {
        current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: jobsWithApplicationsCount,
    };
  }

  async searchJobsByHr(user: IUser, name: string, qs: any) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    if (!userInDb.company) {
      throw new BadRequestException('Tài khoản HR chưa thuộc công ty nào');
    }

    const companyInDb = await this.companyRepo.findOne({
      where: { _id: userInDb.company._id },
    });

    if (!companyInDb) {
      throw new BadRequestException('Không tìm thấy công ty');
    }

    if (!companyInDb.isActive) {
      throw new BadRequestException(
        'Công ty hiện chưa được kích hoạt hoặc đang bị khóa',
      );
    }

    const { filter, sort } = aqp(qs);
    delete filter.current;
    delete filter.pageSize;

    const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
    const current = qs.current ? parseInt(qs.current) : 1;
    const skip = (current - 1) * limit;

    const queryBuilder = this.activeJobQueryService
      .createNonDeletedQuery()
      .andWhere("job.company->>'_id' = :companyId", {
        companyId: companyInDb._id,
      });

    if (name && name.trim()) {
      queryBuilder.andWhere('job.name ILIKE :name', {
        name: `%${name.trim()}%`,
      });
    }

    if (sort) {
      for (const [key, value] of Object.entries(sort)) {
        queryBuilder.addOrderBy(
          `job.${key}`,
          (value as number) === 1 ? 'ASC' : 'DESC',
        );
      }
    } else {
      queryBuilder
        .orderBy('job.isHot', 'DESC')
        .addOrderBy('job.boostedAt', 'DESC', 'NULLS LAST')
        .addOrderBy('job.createdAt', 'DESC');
    }

    const [jobs, totalRecord] = await queryBuilder
      .skip(skip)
      .take(limit)
      .getManyAndCount();

    const totalPage = Math.ceil(totalRecord / limit);
    const jobsWithApplicationsCount =
      await this.attachApplicationsCountAndExpireHot(jobs);

    return {
      meta: {
        current,
        pageSize: limit,
        pages: totalPage,
        total: totalRecord,
      },
      result: jobsWithApplicationsCount,
    };
  }

  // Create a new job posting. Validates HR's company, then notifies all followers.
  async create(createJobDto: CreateJobDto, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    if (
      userInDb.role !== Role.ADMIN &&
      (!userInDb.company?._id ||
        createJobDto.company._id.toString() !== userInDb.company._id.toString())
    ) {
      throw new ForbiddenException(
        userInDb.company
          ? `Please create job of company ${userInDb.company.name}`
          : 'Bạn chưa thuộc công ty nào nên không thể tạo tin tuyển dụng.',
      );
    }

    const company = await this.companyRepo.findOne({
      where: { _id: createJobDto.company._id },
    });

    if (!company) {
      throw new BadRequestException('Không tìm thấy công ty');
    }

    if (!company.isActive) {
      throw new BadRequestException(
        'Công ty hiện chưa được kích hoạt hoặc đang bị khóa',
      );
    }

    if (
      createJobDto.startDate &&
      createJobDto.endDate &&
      new Date(createJobDto.endDate) <= new Date(createJobDto.startDate)
    ) {
      throw new BadRequestException(
        'Ngày kết thúc phải lớn hơn ngày bắt đầu',
      );
    }

    const effectiveHr =
      typeof this.usersService.resolveEffectiveHrUser === 'function'
        ? await this.usersService.resolveEffectiveHrUser(userInDb, company)
        : userInDb;

    // Enforce active jobs limit (6 concurrent active jobs for Standard Free HR, unlimited for HR Premium & Admin)
    const isHrPrem = this.usersService.isHrPremium(effectiveHr);
    const maxActiveJobs = this.usersService.getUserMaxActiveJobs(effectiveHr);

    if (!isHrPrem && user.role !== Role.ADMIN) {
      const now = new Date();
      const activeJobsCount = await this.activeJobQueryService
        .createActiveQuery(now)
        .andWhere("job.company->>'_id' = :companyId", {
          companyId: company._id,
        })
        .getCount();

      if (activeJobsCount >= maxActiveJobs) {
        throw new BadRequestException(
          `Tài khoản HR miễn phí chỉ được có tối đa ${maxActiveJobs} tin tuyển dụng đang hoạt động cùng lúc (còn hạn tuyển dụng và chưa bị xóa). Vui lòng đóng/xóa bớt tin cũ hoặc nâng cấp gói HR Premium để đăng tin không giới hạn!`,
        );
      }
    }

    createJobDto.company = {
      _id: company._id,
      name: company.name,
      logo: company.logo,
      isActive: company.isActive,
      scale: company.scale,
      address: company.address,
    };

    const newJob = this.jobRepo.create({
      ...createJobDto,
      lat:
        createJobDto.lat != null
          ? Number(createJobDto.lat)
          : company.lat != null
          ? Number(company.lat)
          : undefined,
      lon:
        createJobDto.lon != null
          ? Number(createJobDto.lon)
          : company.lon != null
          ? Number(company.lon)
          : undefined,
      createdBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const savedJob = await this.jobRepo.save(newJob);
    await this.jobIndexingService.enqueue(savedJob._id);

    // Sync to Elasticsearch immediately so newly created jobs appear in search
    await this.enqueueJobSync(savedJob._id);

    // Send notification to all users following this company about the new job
    if (company.usersFollow && company.usersFollow.length > 0) {
      await this.notificationsService.createBulk(
        company.usersFollow,
        'Công ty ' + company.name + ' vừa đăng tuyển công việc mới',
        `Công việc ${savedJob.name} với mức lương ${savedJob.salary} VND đã được đăng tuyển. Hãy nhanh tay ứng tuyển ngay!`,
        NotificationType.JOB,
        NotificationTargetType.JOB,
        savedJob._id.toString(),
        { jobId: savedJob._id.toString(), companyId: company._id.toString() },
      );
    }

    await this.redisService.invalidateJobsCache();

    return savedJob;
  }

  async findAll(qs: any) {
    try {
      const salaryFilter: any = {};
      if (qs.salary && typeof qs.salary === 'object') {
        if (qs.salary.lt) salaryFilter.lt = Number(qs.salary.lt);
        if (qs.salary.lte) salaryFilter.lte = Number(qs.salary.lte);
        if (qs.salary.gt) salaryFilter.gt = Number(qs.salary.gt);
        if (qs.salary.gte) salaryFilter.gte = Number(qs.salary.gte);
        delete qs.salary;
      }

      const { filter, sort } = aqp(qs);
      delete filter.current;
      delete filter.pageSize;
      delete filter.companyName;

      let currentUser = null;
      if (filter.email) {
        currentUser = await this.usersService.findOneByEmail(filter.email);
      }

      const limit = qs.pageSize ? parseInt(qs.pageSize) : 10;
      const current = qs.current ? parseInt(qs.current) : 1;
      const skip = (current - 1) * limit;

      const queryBuilder = this.activeJobQueryService.createActiveQuery();

      if (currentUser && currentUser.company) {
        queryBuilder.andWhere("job.company->>'_id' = :companyId", {
          companyId: currentUser.company._id,
        });
      } else if (filter.companyId) {
        queryBuilder.andWhere("job.company->>'_id' = :companyId", {
          companyId: filter.companyId,
        });
      }

      if (filter.name) {
        queryBuilder.andWhere('job.name ILIKE :name', {
          name: `%${filter.name}%`,
        });
      }

      if (filter.location) {
        queryBuilder.andWhere('job.location ILIKE :location', {
          location: `%${filter.location}%`,
        });
      }

      if (filter.level && filter.level !== 'Tất cả cấp bậc') {
        const levelParts = filter.level
          .split(',')
          .map((l) => l.trim().toLowerCase())
          .filter(Boolean);

        const conditions: string[] = [];
        const params: Record<string, string> = {};

        levelParts.forEach((part, idx) => {
          conditions.push(`LOWER(job.level) LIKE :levelPattern${idx}`);
          params[`levelPattern${idx}`] = `%${part}%`;
        });

        if (conditions.length > 0) {
          queryBuilder.andWhere(`(${conditions.join(' OR ')})`, params);
        }
      }

      // Handle salary conditions
      if (salaryFilter.gte !== undefined && salaryFilter.lte !== undefined) {
        queryBuilder.andWhere('job.salary BETWEEN :minSalary AND :maxSalary', {
          minSalary: salaryFilter.gte,
          maxSalary: salaryFilter.lte,
        });
      } else if (salaryFilter.gte !== undefined) {
        queryBuilder.andWhere('job.salary >= :minSalary', {
          minSalary: salaryFilter.gte,
        });
      } else if (salaryFilter.gt !== undefined) {
        queryBuilder.andWhere('job.salary > :minSalary', {
          minSalary: salaryFilter.gt,
        });
      } else if (salaryFilter.lte !== undefined) {
        queryBuilder.andWhere('job.salary <= :maxSalary', {
          maxSalary: salaryFilter.lte,
        });
      } else if (salaryFilter.lt !== undefined) {
        queryBuilder.andWhere('job.salary < :maxSalary', {
          maxSalary: salaryFilter.lt,
        });
      }

      if (sort) {
        for (const [key, value] of Object.entries(sort)) {
          queryBuilder.addOrderBy(
            `job.${key}`,
            (value as number) === 1 ? 'ASC' : 'DESC',
          );
        }
      } else {
        queryBuilder
          .orderBy('job.isHot', 'DESC')
          .addOrderBy('job.boostedAt', 'DESC', 'NULLS LAST')
          .addOrderBy('job.createdAt', 'DESC');
      }

      const [jobs, totalRecord] = await queryBuilder
        .skip(skip)
        .take(limit)
        .getManyAndCount();

      const totalPage = Math.ceil(totalRecord / limit);

      return {
        meta: {
          current,
          pageSize: limit,
          pages: totalPage,
          total: totalRecord,
        },
        result: jobs,
      };
    } catch (err) {
      throw new BadRequestException(err.message);
    }
  }

  async findJobsBySkillName(names: string[]) {
    if (!names || names.length === 0) return [];

    // Check if any job skill array contains any of names (case-insensitive)
    const queryBuilder = this.activeJobQueryService.createActiveQuery();

    const conditions = names.map(
      (name, idx) =>
        `EXISTS (SELECT 1 FROM unnest(job.skills) s WHERE s ILIKE :skill${idx})`,
    );
    const params: Record<string, string> = {};
    names.forEach((name, idx) => {
      params[`skill${idx}`] = `%${name}%`;
    });

    queryBuilder.andWhere(`(${conditions.join(' OR ')})`, params);

    return await queryBuilder.getMany();
  }

  async findOne(id: string) {
    const job = await this.activeJobQueryService.findActiveById(id);

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    if (job.company?._id && (!job.company.scale || !job.company.address)) {
      const comp = await this.companyRepo.findOne({
        where: { _id: job.company._id },
        select: ['_id', 'scale', 'address'],
      });
      if (comp) {
        job.company.scale = job.company.scale || comp.scale;
        job.company.address = job.company.address || comp.address;
      }
    }

    return job;
  }

  /**
   * Internal lookup for authenticated HR/admin workflows. This must not be
   * used by public candidate reads because it intentionally includes jobs
   * outside their active date window.
   */
  async findOneForInternal(id: string) {
    const job = await this.activeJobQueryService.findNonDeletedById(id);

    if (!job) {
      throw new NotFoundException('Job not found');
    }

    if (job.company?._id && (!job.company.scale || !job.company.address)) {
      const comp = await this.companyRepo.findOne({
        where: { _id: job.company._id },
        select: ['_id', 'scale', 'address'],
      });
      if (comp) {
        job.company.scale = job.company.scale || comp.scale;
        job.company.address = job.company.address || comp.address;
      }
    }

    return job;
  }

  async update(id: string, updateJobDto: UpdateJobDto, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    const currentJob = await this.activeJobQueryService.findNonDeletedById(id);
    if (!currentJob) {
      throw new NotFoundException('Job not found');
    }

    if (userInDb.role !== Role.ADMIN) {
      if (
        !userInDb.company?._id ||
        currentJob.company?._id?.toString() !== userInDb.company._id.toString()
      ) {
        throw new ForbiddenException(
          'Bạn chỉ có thể cập nhật tin tuyển dụng thuộc công ty của mình.',
        );
      }
      if (
        updateJobDto.company?._id &&
        updateJobDto.company._id.toString() !== userInDb.company._id.toString()
      ) {
        throw new ForbiddenException(
          `Please update job of company ${userInDb.company.name}`,
        );
      }
    }

    let resolvedCompany: Company | null = null;
    if (updateJobDto.company?._id) {
      const company = await this.companyRepo.findOne({
        where: { _id: updateJobDto.company._id },
      });

      if (!company) {
        throw new BadRequestException('Không tìm thấy công ty');
      }

      if (!company.isActive) {
        throw new BadRequestException(
          'Công ty hiện chưa được kích hoạt hoặc đang bị khóa',
        );
      }

      resolvedCompany = company;
      updateJobDto.company = {
        _id: company._id,
        name: company.name,
        logo: company.logo,
        isActive: company.isActive,
        scale: company.scale,
        address: company.address,
      };
    }

    const effectiveStartDate = updateJobDto.startDate ?? currentJob.startDate;
    const effectiveEndDate = updateJobDto.endDate ?? currentJob.endDate;
    if (
      (updateJobDto.startDate !== undefined ||
        updateJobDto.endDate !== undefined) &&
      effectiveStartDate &&
      effectiveEndDate &&
      new Date(effectiveEndDate) <= new Date(effectiveStartDate)
    ) {
      throw new BadRequestException(
        'Ngày kết thúc phải lớn hơn ngày bắt đầu',
      );
    }

    const updatePayload: any = {
      ...updateJobDto,
      updatedBy: {
        _id: user._id,
        email: user.email,
      },
    };

    if (
      updateJobDto.lat != null &&
      updateJobDto.lon != null &&
      Number.isFinite(Number(updateJobDto.lat)) &&
      Number.isFinite(Number(updateJobDto.lon))
    ) {
      const nextLat = Number(updateJobDto.lat);
      const nextLon = Number(updateJobDto.lon);
      updatePayload.lat = nextLat;
      updatePayload.lon = nextLon;
      updatePayload.locationPoint = {
        type: 'Point',
        coordinates: [nextLon, nextLat],
      };
    } else if (
      resolvedCompany &&
      updateJobDto.lat === undefined &&
      updateJobDto.lon === undefined &&
      currentJob.lat == null &&
      currentJob.lon == null &&
      resolvedCompany.lat != null &&
      resolvedCompany.lon != null
    ) {
      const nextLat = Number(resolvedCompany.lat);
      const nextLon = Number(resolvedCompany.lon);
      updatePayload.lat = nextLat;
      updatePayload.lon = nextLon;
      updatePayload.locationPoint = {
        type: 'Point',
        coordinates: [nextLon, nextLat],
      };
    }

    await this.redisService.invalidateJobsCache();

    const result = await this.jobRepo.update(id, updatePayload);

    await this.jobIndexingService.enqueue(id);
    // Sync to Elasticsearch immediately so updated fields/location reflect on /jobs
    await this.enqueueJobSync(id);

    // Any job update changes job.updatedAt -> jobSourceVersion, so re-process existing CV match results
    try {
      await this.cvProcessingService.reprocessAllCVsForJob(id);
    } catch {
      // Keep job update resilient when queue is unavailable
    }

    return result;
  }

  async remove(id: string, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);

    const job = await this.activeJobQueryService.findNonDeletedById(id);
    if (!job) {
      throw new NotFoundException('Job not found');
    }

    if (
      userInDb.role !== Role.ADMIN &&
      (!userInDb.company?._id ||
        job.company._id.toString() !== userInDb.company._id.toString())
    ) {
      throw new ForbiddenException(
        'Bạn chỉ có thể xóa tin tuyển dụng thuộc công ty của mình.',
      );
    }

    await this.jobRepo.update(id, {
      isDeleted: true,
      deletedAt: new Date(),
      deletedBy: {
        _id: user._id,
        email: user.email,
      },
    });

    const result = await this.jobRepo.softDelete(id);
    await this.redisService.invalidateJobsCache();
    await this.jobIndexingService.enqueue(id);
    // Remove from Elasticsearch
    await this.enqueueJobSync(id, 'delete-job');

    return result;
  }

  async boostJob(id: string, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);
    if (!userInDb) {
      throw new NotFoundException('User not found');
    }

    const job = await this.activeJobQueryService.findNonDeletedById(id);
    if (!job) {
      throw new NotFoundException('Job not found');
    }

    if (
      user.role !== Role.ADMIN &&
      (!userInDb.company?._id ||
        job.company?._id?.toString() !== userInDb.company._id.toString())
    ) {
      throw new ForbiddenException(
        'Bạn chỉ có thể đẩy TOP tin tuyển dụng thuộc công ty của mình.',
      );
    }

    const effectiveHr =
      typeof this.usersService.resolveEffectiveHrUser === 'function'
        ? await this.usersService.resolveEffectiveHrUser(userInDb)
        : userInDb;
    const isHrPrem = this.usersService.isHrPremium(effectiveHr);
    const now = new Date();

    // Check & Enforce Boost Quota:
    // HR Premium / Admin: Hot limit fetched dynamically from database (e.g. 3, 5, 10...)
    // HR Standard: 1 boost per calendar month (HOT lasts 24h)
    if (isHrPrem || user.role === Role.ADMIN) {
      if (userInDb.company?._id && user.role !== Role.ADMIN) {
        const hotJobLimit = await this.usersService.getUserHotJobLimit(
          effectiveHr,
        );
        const activeHotCount = await this.activeJobQueryService
          .createNonDeletedQuery()
          .andWhere("job.company->>'_id' = :companyId", {
            companyId: userInDb.company._id,
          })
          .andWhere('job.isHot = true')
          .andWhere('job.boostExpiresAt > :now', { now })
          .andWhere('job._id != :currentJobId', { currentJobId: id })
          .getCount();

        if (activeHotCount >= hotJobLimit) {
          throw new BadRequestException(
            `Gói dịch vụ HR của bạn cho phép đẩy HOT tối đa ${hotJobLimit} tin tuyển dụng cùng lúc (hiện bạn đã có ${activeHotCount} tin đang HOT). Vui lòng gỡ HOT một tin hoặc chờ tin hết hạn 24h để đẩy tin khác!`,
          );
        }
      }
    } else {
      // HR Standard: 1 boost per calendar month
      const monthKey = `hr_boost:${
        userInDb._id
      }:month:${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0',
      )}`;
      const usedThisMonth =
        Number(await this.redisService.getValue<number>(monthKey)) || 0;
      if (usedThisMonth >= 1) {
        throw new BadRequestException(
          'Tài khoản HR Standard chỉ được đẩy HOT tối đa 1 tin tuyển dụng trong 1 tháng (bạn đã sử dụng trong tháng này). Vui lòng nâng cấp HR Premium để đẩy HOT nhiều tin cùng lúc!',
        );
      }
      await this.redisService.setValue(
        monthKey,
        usedThisMonth + 1,
        32 * 24 * 3600,
      );
    }

    // HOT duration = 1 day (24 hours)
    job.isHot = true;
    job.boostedAt = now;
    job.boostExpiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    job.updatedAt = now;

    const savedJob = await this.jobRepo.save(job);
    await this.jobIndexingService.enqueue(savedJob._id);
    await this.redisService.invalidateJobsCache();

    // Sync to Elasticsearch
    await this.enqueueJobSync(job._id);

    try {
      await this.cvProcessingService.reprocessAllCVsForJob(job._id);
    } catch {
      // Keep boost resilient when queue is unavailable
    }

    return {
      message:
        'Đã đẩy TOP tin tuyển dụng thành công (hiệu lực 24 giờ)! Tin của bạn sẽ được ưu tiên xuất hiện tại các vị trí nổi bật.',
      job: savedJob,
    };
  }

  async unboostJob(id: string, user: IUser) {
    const userInDb = await this.usersService.findOneByEmail(user.email);
    if (!userInDb) {
      throw new NotFoundException('User not found');
    }

    const job = await this.activeJobQueryService.findNonDeletedById(id);
    if (!job) {
      throw new NotFoundException('Job not found');
    }

    if (
      user.role !== Role.ADMIN &&
      (!userInDb.company?._id ||
        job.company?._id?.toString() !== userInDb.company._id.toString())
    ) {
      throw new ForbiddenException(
        'Bạn chỉ có thể gỡ HOT tin tuyển dụng thuộc công ty của mình.',
      );
    }

    const effectiveHr =
      typeof this.usersService.resolveEffectiveHrUser === 'function'
        ? await this.usersService.resolveEffectiveHrUser(userInDb)
        : userInDb;
    const isHrPrem = this.usersService.isHrPremium(effectiveHr);
    if (!isHrPrem && user.role !== Role.ADMIN) {
      throw new BadRequestException(
        'Chỉ tài khoản HR Premium mới có quyền gỡ HOT để đổi slot sang tin tuyển dụng khác. Tài khoản HR Thường khi đẩy TOP 1 tin thì không được quyền thu hồi và mất luôn lượt đẩy của tháng đó.',
      );
    }

    job.isHot = false;
    job.boostExpiresAt = null;
    job.updatedAt = new Date();

    const savedJob = await this.jobRepo.save(job);
    await this.redisService.invalidateJobsCache();

    // Sync to Elasticsearch
    await this.enqueueJobSync(job._id);

    try {
      await this.cvProcessingService.reprocessAllCVsForJob(job._id);
    } catch {
      // Keep unboost resilient when queue is unavailable
    }

    return {
      message:
        'Đã gỡ HOT tin tuyển dụng thành công! Đã giải phóng slot đẩy HOT cho tin khác.',
      job: savedJob,
    };
  }

  async getLandingPopularJobs(options: {
    user?: IUser | null;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(options.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(options.limit) || 9));

    let candidateSkills: string[] = [];
    const userId = options.user?._id;

    if (userId && options.user?.role === 'USER') {
      const cacheKey = `user:${userId}:primary-cv-skills`;
      const cachedSkills = await this.redisService.getValue<string[]>(cacheKey);

      if (Array.isArray(cachedSkills) && cachedSkills.length > 0) {
        candidateSkills = cachedSkills;
      } else {
        // 1. Check uploaded CVs (user_cvs)
        const primaryCv = await this.userCvRepo.findOne({
          where: { userId, isDeleted: false },
          order: { isPrimary: 'DESC', createdAt: 'DESC' },
        });

        if (
          primaryCv &&
          Array.isArray(primaryCv.skills) &&
          primaryCv.skills.length > 0
        ) {
          candidateSkills = primaryCv.skills;
        } else {
          // 2. Check Online CVs (online_cvs)
          const onlineCv = await this.onlineCvRepo.findOne({
            where: { userId, isDeleted: false },
            order: { isPrimary: 'DESC', createdAt: 'DESC' },
          });

          if (onlineCv) {
            const extractedSkills: string[] = [];
            if (Array.isArray(onlineCv.skills)) {
              for (const s of onlineCv.skills) {
                if (typeof s === 'string' && (s as string).trim()) {
                  extractedSkills.push((s as string).trim());
                } else if (s && typeof s === 'object' && s.name) {
                  extractedSkills.push(s.name.trim());
                }
              }
            }
            if (onlineCv.position && onlineCv.position.trim()) {
              extractedSkills.push(onlineCv.position.trim());
            }
            if (onlineCv.title && onlineCv.title.trim()) {
              extractedSkills.push(onlineCv.title.trim());
            }

            if (extractedSkills.length > 0) {
              candidateSkills = Array.from(new Set(extractedSkills));
            }
          }
        }

        if (candidateSkills.length > 0) {
          await this.redisService.setValue(cacheKey, candidateSkills, 900); // 15 min TTL
        }
      }
    }

    // Query top ranked candidates from Elasticsearch
    const {
      jobs: rawJobs,
      isPersonalized: esPersonalized,
    } = await this.elasticsearchService.searchLandingPopularJobs({
      candidateSkills,
      size: 45,
    });

    let effectiveJobs = rawJobs;
    let isPersonalized = esPersonalized;

    // Fallback to canonical PostgreSQL active jobs if Elasticsearch is empty or unreachable
    if (effectiveJobs.length === 0) {
      isPersonalized = false;
      const nowMs = Date.now();
      const dbJobs = await this.activeJobQueryService
        .createActiveQuery()
        .orderBy('job.isHot', 'DESC')
        .addOrderBy('job.isFeatured', 'DESC')
        .addOrderBy('job.createdAt', 'DESC')
        .take(45)
        .getMany();
      effectiveJobs = dbJobs.map((job) => ({
        ...job,
        isHot: Boolean(
          job.isHot &&
            (!job.boostExpiresAt ||
              new Date(job.boostExpiresAt).getTime() > nowMs),
        ),
      }));
    }

    // Apply Backend Company Diversity Algorithm
    const diverseJobs = applyCompanyDiversity(effectiveJobs, 2, 3);
    const totalDiverse = diverseJobs.length;
    const totalPages = Math.ceil(totalDiverse / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedJobs = diverseJobs.slice(startIndex, startIndex + limit);

    return {
      meta: {
        current: page,
        pageSize: limit,
        pages: totalPages,
        total: totalDiverse,
        isPersonalized,
      },
      result: paginatedJobs,
    };
  }

  async getLandingStats() {
    const cacheKey = 'jobs:landing-stats';
    try {
      const cached = await this.redisService.getValue<any>(cacheKey);
      if (cached && typeof cached.activeJobs === 'number') {
        return cached;
      }
    } catch {
      // Fall through to live DB query if cache is unavailable
    }

    const now = new Date();
    const categoryMatchers: Record<
      | 'it'
      | 'marketing'
      | 'finance'
      | 'design'
      | 'sales'
      | 'hr'
      | 'healthcare'
      | 'engineering',
      string[]
    > = {
      it: [
        'cong nghe thong tin',
        'it - phan mem',
        'phan mem',
        'backend',
        'frontend',
        'fullstack',
        'devops',
        'ai / ml',
        'data',
        'qa / tester',
        'mobile',
        'cloud',
        'an ninh mang',
        'software',
        'developer',
        'engineer',
      ],
      marketing: [
        'marketing',
        'truyen thong',
        'seo',
        'content',
        'digital marketing',
        'brand',
        'pr ',
      ],
      finance: [
        'tai chinh',
        'ke toan',
        'ngan hang',
        'bao hiem',
        'chung khoan',
        'kiem toan',
        'fintech',
        'financial',
        'accountant',
      ],
      design: [
        'thiet ke',
        'sang tao',
        'ui/ux',
        'ux/ui',
        'graphic',
        'design',
        'figma',
        'multimedia',
      ],
      sales: [
        'kinh doanh',
        'ban hang',
        'sales',
        'bat dong san',
        'tu van',
        'thuong mai',
        'cham soc khach hang',
        'account executive',
      ],
      hr: [
        'nhan su',
        'hanh chinh',
        'tuyen dung',
        'c&b',
        'hrbp',
        'dao tao',
        'human resources',
      ],
      healthcare: [
        'y te',
        'suc khoe',
        'healthtech',
        'duoc',
        'benh vien',
        'y khoa',
        'healthcare',
        'dieu duong',
        'bac si',
      ],
      engineering: [
        'ky thuat',
        'xay dung',
        'san xuat',
        'cong nghiep',
        'an toan',
        'co khi',
        'hse',
        'logistics',
        'chuoi cung ung',
        'kien truc',
      ],
    };

    const [activeJobs, activeCompanies, candidates, activeJobRows, rawPartners] =
      await Promise.all([
        this.activeJobQueryService.createActiveQuery(now).getCount(),
        this.companyRepo.count({
          where: { isActive: true, isDeleted: false },
        }),
        this.userRepo
          ? this.userRepo.count({
              where: { role: Role.USER, isDeleted: false },
            })
          : Promise.resolve(0),
        this.activeJobQueryService
          .createActiveQuery(now)
          .select(['job._id', 'job.name', 'job.categories'])
          .getMany(),
        this.companyRepo
          .createQueryBuilder('c')
          .leftJoin(
            Job,
            'j',
            `j.company->>'_id' = c._id::text AND j."isDeleted" = false AND j."isActive" = true AND j."startDate" IS NOT NULL AND j."endDate" IS NOT NULL AND j."startDate" <= :now AND j."endDate" > :now`,
            { now },
          )
          .where('c.isActive = true AND c.isDeleted = false')
          .select([
            'c._id AS "_id"',
            'c.name AS "name"',
            'c.logo AS "logo"',
            'c.isPremium AS "isPremium"',
            'COUNT(j._id)::int AS "openJobs"',
          ])
          .groupBy('c._id')
          .addGroupBy('c.name')
          .addGroupBy('c.logo')
          .addGroupBy('c.isPremium')
          .orderBy('c.isPremium', 'DESC')
          .addOrderBy('"openJobs"', 'DESC')
          .addOrderBy('c.name', 'ASC')
          .limit(12)
          .getRawMany(),
      ]);

    const categoryCounts = {
      it: 0,
      marketing: 0,
      finance: 0,
      design: 0,
      sales: 0,
      hr: 0,
      healthcare: 0,
      engineering: 0,
    };

    for (const job of activeJobRows) {
      const catText = foldVietnameseText(
        `${(job.categories || []).join(' ')} ${job.name || ''}`,
      );
      for (const [key, keywords] of Object.entries(categoryMatchers)) {
        if (keywords.some((kw) => catText.includes(kw))) {
          categoryCounts[key as keyof typeof categoryCounts] += 1;
        }
      }
    }

    const result = {
      activeJobs,
      activeCompanies,
      candidates,
      categoryCounts,
      partners: (rawPartners || []).map((row) => ({
        _id: String(row._id),
        name: String(row.name || ''),
        logo: row.logo || null,
        isPremium: Boolean(row.isPremium),
        openJobs: Number(row.openJobs) || 0,
      })),
    };

    try {
      await this.redisService.setValue(cacheKey, result, 60);
    } catch {
      // Ignore cache write errors
    }

    return result;
  }

  private async loadApplicantCountsByJobId(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    try {
      const qb = this.applicationRepo.createQueryBuilder?.('app');
      if (!qb) return counts;
      const rows = await qb
        .select('app."jobId"', 'jobId')
        .addSelect('COUNT(*)::int', 'cnt')
        .where('app."isDeleted" = false')
        .groupBy('app."jobId"')
        .getRawMany();
      for (const row of rows || []) {
        if (row?.jobId) {
          counts.set(String(row.jobId), Number(row.cnt) || 0);
        }
      }
    } catch {
      // Safe fallback when repository mocks omit query builder
    }
    return counts;
  }

  private mergeSkillArrays(sources: Array<string[] | undefined>): string[] {
    const merged: string[] = [];
    const seen = new Set<string>();
    for (const list of sources) {
      if (!Array.isArray(list)) continue;
      for (const raw of list) {
        const trimmed = typeof raw === 'string' ? raw.trim() : '';
        if (!trimmed) continue;
        const key = normalizeSkillKey(trimmed);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        merged.push(trimmed);
      }
    }
    return merged;
  }

  async getRecommendedJobs(
    user: IUser,
    options: {
      page?: number;
      limit?: number;
      cvSource?: string;
      minScore?: number;
      location?: string;
      workingModel?: string;
      level?: string;
      excludeApplied?: boolean;
    } = {},
  ) {
    if (!user?._id) {
      throw new ForbiddenException('Vui lòng đăng nhập để xem việc làm phù hợp.');
    }

    const page = Math.max(1, Number(options.page) || 1);
    const limit = Math.max(1, Math.min(50, Number(options.limit) || 12));
    const excludeApplied = options.excludeApplied !== false;

    const dbUser = await this.usersService
      .findOne(user._id)
      .catch(() => null);
    const isRecommendationEnabled = dbUser?.isJobRecommendation ?? true;

    const [onlineCvs, uploadedCvs, careerProfile, subscriber, userApplications] =
      await Promise.all([
        this.onlineCvRepo.find({
          where: { userId: user._id, isDeleted: false },
          order: { isPrimary: 'DESC', updatedAt: 'DESC' },
        }),
        this.userCvRepo.find({
          where: { userId: user._id, isDeleted: false },
          order: { isPrimary: 'DESC', createdAt: 'DESC' },
        }),
        this.careerProfileRepo
          ? this.careerProfileRepo.findOne({ where: { userId: user._id } })
          : Promise.resolve(null),
        this.subscriberRepo
          ? this.subscriberRepo.findOne({
              where: { userId: user._id, isDeleted: false, isActive: true },
              relations: ['skills'],
            })
          : Promise.resolve(null),
        this.applicationRepo.find({
          where: {
            userId: user._id,
            isDeleted: false,
            status: Not(
              In([ApplicationStatus.WITHDRAWN, ApplicationStatus.REJECTED]),
            ),
          },
          select: ['jobId', 'status'],
        }),
      ]);

    const readyUploadedCvs = (uploadedCvs || []).filter(
      (cv) => cv.parseStatus === CVParseStatus.READY || (cv.skills?.length ?? 0) > 0,
    );

    const profileSkills = this.mergeSkillArrays([
      (careerProfile?.skills || []).map((s) => s?.name || ''),
      (careerProfile?.projects || []).flatMap((p) => p?.technologies || []),
    ]);
    const subscriberSkills = (subscriber?.skills || [])
      .map((s) => s?.name?.trim() || '')
      .filter(Boolean);

    const cvSources: Array<{
      key: string;
      label: string;
      type: 'auto' | 'online' | 'upload' | 'profile';
      isPrimary?: boolean;
      skillsCount: number;
    }> = [
      {
        key: 'auto',
        label: 'Tổng hợp CV chính & hồ sơ',
        type: 'auto',
        skillsCount: 0,
      },
    ];

    for (const cv of onlineCvs || []) {
      const extracted = extractSignalsFromOnlineCv(cv);
      cvSources.push({
        key: `online:${cv._id}`,
        label: `${cv.title || cv.position || 'CV Online'}${cv.isPrimary ? ' (CV chính)' : ''}`,
        type: 'online',
        isPrimary: Boolean(cv.isPrimary),
        skillsCount: extracted.skills.length,
      });
    }

    for (const ucv of readyUploadedCvs) {
      cvSources.push({
        key: `upload:${ucv._id}`,
        label: `${ucv.title || 'CV tải lên'}${ucv.isPrimary ? ' (CV chính)' : ''}`,
        type: 'upload',
        isPrimary: Boolean(ucv.isPrimary),
        skillsCount: Array.isArray(ucv.skills) ? ucv.skills.length : 0,
      });
    }

    if (careerProfile && (profileSkills.length > 0 || careerProfile.headline)) {
      cvSources.push({
        key: 'profile',
        label: 'Hồ sơ nghề nghiệp TalentPulse',
        type: 'profile',
        skillsCount: profileSkills.length,
      });
    }

    const requestedSource = options.cvSource || 'auto';
    let activeSource = 'auto';
    let activeSourceLabel = 'Tổng hợp CV chính & hồ sơ';
    let signals: CandidateRecommendationSignals = {
      skills: [],
      titles: [],
      preferredLocation: dbUser?.address || null,
      expectedSalaryVndMonthly: null,
    };

    const primaryOnline = onlineCvs?.[0] || null;
    const primaryUpload = readyUploadedCvs?.[0] || null;

    if (requestedSource.startsWith('online:')) {
      const targetId = requestedSource.slice('online:'.length);
      const found = onlineCvs.find((c) => c._id === targetId);
      if (found) {
        const ext = extractSignalsFromOnlineCv(found);
        activeSource = requestedSource;
        activeSourceLabel = `CV Online: ${found.title || found.position || 'Không tên'}`;
        signals = {
          skills: ext.skills,
          titles: ext.titles,
          preferredLocation: found.address || dbUser?.address || null,
          expectedSalaryVndMonthly: found.expectedSalaryVndMonthly ?? null,
        };
      }
    } else if (requestedSource.startsWith('upload:')) {
      const targetId = requestedSource.slice('upload:'.length);
      const found = readyUploadedCvs.find((c) => c._id === targetId);
      if (found) {
        activeSource = requestedSource;
        activeSourceLabel = `CV tải lên: ${found.title || 'File CV'}`;
        signals = {
          skills: this.mergeSkillArrays([found.skills]),
          titles: found.title ? [found.title] : [],
          preferredLocation: dbUser?.address || null,
          expectedSalaryVndMonthly: null,
        };
      }
    } else if (requestedSource === 'profile' && careerProfile) {
      activeSource = 'profile';
      activeSourceLabel = 'Hồ sơ nghề nghiệp TalentPulse';
      signals = {
        skills: profileSkills,
        titles: careerProfile.headline ? [careerProfile.headline] : [],
        preferredLocation: careerProfile.contact?.address || dbUser?.address || null,
        expectedSalaryVndMonthly: null,
      };
    }

    if (activeSource === 'auto') {
      const primaryOnlineExt = primaryOnline
        ? extractSignalsFromOnlineCv(primaryOnline)
        : { skills: [], titles: [] };
      const mergedSkills = this.mergeSkillArrays([
        primaryOnlineExt.skills,
        primaryUpload?.skills,
        profileSkills,
        subscriberSkills,
      ]);
      const mergedTitles = Array.from(
        new Set([
          ...primaryOnlineExt.titles,
          ...(primaryUpload?.title ? [primaryUpload.title] : []),
          ...(careerProfile?.headline ? [careerProfile.headline] : []),
        ]),
      );

      signals = {
        skills: mergedSkills,
        titles: mergedTitles,
        preferredLocation:
          primaryOnline?.address ||
          careerProfile?.contact?.address ||
          dbUser?.address ||
          null,
        expectedSalaryVndMonthly: primaryOnline?.expectedSalaryVndMonthly ?? null,
      };
      cvSources[0].skillsCount = mergedSkills.length;
    }

    const hasCv = onlineCvs.length > 0 || readyUploadedCvs.length > 0;
    const hasSubscriber = subscriberSkills.length > 0;
    const hasProfileData =
      signals.skills.length > 0 || signals.titles.length > 0;
    const usePopularFallback = !isRecommendationEnabled || !hasProfileData;

    const appliedJobIds = new Set(
      (userApplications || [])
        .filter(
          (a) =>
            a.status !== ApplicationStatus.WITHDRAWN &&
            a.status !== ApplicationStatus.REJECTED,
        )
        .map((a) => a.jobId)
        .filter(Boolean),
    );

    const [activeJobs, applicantCounts] = await Promise.all([
      this.activeJobQueryService
        .createActiveQuery()
        .orderBy('job.isHot', 'DESC')
        .addOrderBy('job.createdAt', 'DESC')
        .take(250)
        .getMany(),
      this.loadApplicantCountsByJobId(),
    ]);

    const filteredJobs = activeJobs.filter((job) => {
      if (excludeApplied && appliedJobIds.has(job._id)) {
        return false;
      }
      if (
        options.location &&
        options.location !== 'Tất cả địa điểm' &&
        !foldVietnameseText(job.location || '').includes(
          foldVietnameseText(options.location),
        )
      ) {
        return false;
      }
      if (
        options.workingModel &&
        options.workingModel !== 'Tất cả hình thức' &&
        !foldVietnameseText(job.workingModel || '').includes(
          foldVietnameseText(options.workingModel),
        )
      ) {
        return false;
      }
      if (
        options.level &&
        options.level !== 'Tất cả cấp bậc' &&
        !foldVietnameseText(job.level || '').includes(
          foldVietnameseText(options.level),
        )
      ) {
        return false;
      }
      return true;
    });

    let scored = filteredJobs.map((job) =>
      scoreJobForCandidate({
        job,
        signals,
        applicantCount: applicantCounts.get(job._id) || 0,
        isApplied: appliedJobIds.has(job._id),
        usePopularFallback,
      }),
    );

    if (!usePopularFallback) {
      if (options.minScore && Number.isFinite(options.minScore) && options.minScore > 0) {
        scored = scored.filter((item) => item.matchScore >= options.minScore!);
      }
      scored.sort((a, b) => {
        if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
        if (b.applicantCount !== a.applicantCount) {
          return b.applicantCount - a.applicantCount;
        }
        return (
          new Date(b.job.createdAt || 0).getTime() -
          new Date(a.job.createdAt || 0).getTime()
        );
      });
    } else {
      scored.sort((a, b) => {
        if (b.applicantCount !== a.applicantCount) {
          return b.applicantCount - a.applicantCount;
        }
        if (Boolean(b.job.isHot) !== Boolean(a.job.isHot)) {
          return b.job.isHot ? 1 : -1;
        }
        return (
          new Date(b.job.createdAt || 0).getTime() -
          new Date(a.job.createdAt || 0).getTime()
        );
      });
    }

    const total = scored.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginated = scored.slice(startIndex, startIndex + limit).map((item) => ({
      ...item.job,
      matchScore: item.matchScore,
      matchedSkills: item.matchedSkills,
      missingSkills: item.missingSkills,
      matchReasons: item.matchReasons,
      applicantCount: item.applicantCount,
      isApplied: item.isApplied,
      recommendationMode: item.recommendationMode,
    }));

    return {
      meta: {
        current: page,
        pageSize: limit,
        pages: totalPages,
        total,
        recommendationMode: usePopularFallback ? 'POPULAR_FALLBACK' : 'PERSONALIZED',
        isRecommendationEnabled,
        hasProfileData,
        hasCv,
        hasSubscriber,
        activeSource,
        activeSourceLabel,
        extractedSkills: signals.skills.slice(0, 12),
        preferredLocation: signals.preferredLocation || null,
        expectedSalaryVndMonthly: signals.expectedSalaryVndMonthly ?? null,
        cvSources,
      },
      result: paginated,
    };
  }

  async searchJobsFromElasticsearch(params: {
    query?: string;
    location?: string;
    skills?: string[];
    level?: string;
    minSalary?: number;
    maxSalary?: number;
    negotiable?: boolean;
    isHot?: boolean;
    isFeatured?: boolean;
    isUrgent?: boolean;
    companyId?: string;
    sort?: 'relevance' | 'newest' | 'salary_desc' | 'salary_asc';
    page?: number;
    limit?: number;
  }) {
    const { jobs, total, page, limit, totalPages } =
      await this.elasticsearchService.searchJobs(params);

    return {
      meta: {
        current: page,
        pageSize: limit,
        pages: totalPages,
        total,
      },
      result: jobs,
    };
  }

  async getRelatedJobs(id: string, limit = 6) {
    let list = await this.elasticsearchService.getRelatedJobs(id, limit);
    if (!list || list.length === 0) {
      const currentJob = await this.jobRepo.findOne({
        where: { _id: id, isDeleted: false },
      });
      if (currentJob) {
        if (currentJob.skills && currentJob.skills.length > 0) {
          const esRes = await this.elasticsearchService.searchJobs({
            skills: currentJob.skills,
            limit: limit + 1,
          });
          list = (esRes?.jobs || []).filter((j: any) => j._id !== id);
        }
        if (!list || list.length === 0) {
          const qb = this.activeJobQueryService
            .createActiveQuery()
            .leftJoinAndSelect('job.company', 'company')
            .where('job._id != :id', { id })
            .orderBy('job.createdAt', 'DESC')
            .take(limit);
          list = await qb.getMany();
        }
      }
    }
    return (list || []).slice(0, limit);
  }

  async getSearchSuggestions(query: string, limit = 8) {
    return await this.elasticsearchService.getSearchSuggestions(query, limit);
  }

  async countJobs() {
    return await this.activeJobQueryService.createActiveQuery().getCount();
  }

  async getApplicantCountStatus(jobId: string, user?: IUser) {
    const job = await this.jobRepo.findOne({
      where: { _id: jobId, isDeleted: false },
    });
    if (!job) {
      throw new NotFoundException('Không tìm thấy công việc');
    }

    const { startOfWeek, nextWeekReset } = getCurrentWeekRange();

    // Guest or no user
    if (!user || !user._id) {
      return {
        isUnlocked: false,
        applicantCount: null,
        weeklyQuotaUsed: 0,
        weeklyQuotaRemaining: 0,
        weeklyQuotaMax: 5,
        nextResetDate: nextWeekReset.toISOString(),
        isPremium: false,
        isAdminOrHr: false,
      };
    }

    // Admin has full access
    if (user.role === Role.ADMIN) {
      const applicantCount = await this.applicationRepo.count({
        where: { jobId, isDeleted: false },
      });
      return {
        isUnlocked: true,
        applicantCount,
        weeklyQuotaUsed: 0,
        weeklyQuotaRemaining: 999,
        weeklyQuotaMax: 999,
        nextResetDate: nextWeekReset.toISOString(),
        isPremium: true,
        isAdminOrHr: true,
      };
    }

    // HR of the company has full access to their own job
    if (
      user.role === Role.HR &&
      user.company?._id &&
      job.company?._id === user.company._id
    ) {
      const applicantCount = await this.applicationRepo.count({
        where: { jobId, isDeleted: false },
      });
      return {
        isUnlocked: true,
        applicantCount,
        weeklyQuotaUsed: 0,
        weeklyQuotaRemaining: 999,
        weeklyQuotaMax: 999,
        nextResetDate: nextWeekReset.toISOString(),
        isPremium: true,
        isAdminOrHr: true,
      };
    }

    // Fetch fresh user to ensure premium status is accurate
    let userInDb: any = null;
    const anyUser = user as any;
    const targetUserId =
      user._id ||
      anyUser?.id ||
      (anyUser?.sub && anyUser.sub !== 'token login' ? anyUser.sub : undefined);
    if (targetUserId) {
      try {
        userInDb = await this.usersService.findOne(targetUserId);
      } catch {
        userInDb = null;
      }
    }
    if (!userInDb && user.email) {
      try {
        userInDb = await this.usersService.findUserByUsername(user.email);
      } catch {
        userInDb = null;
      }
    }

    const effectiveUser = userInDb || user;
    const effectiveUserId = effectiveUser._id || targetUserId;
    const isPremium = this.usersService.isCandidatePremium(effectiveUser);

    // Calculate weekly usage
    let weeklyViews: JobApplicantView[] = [];
    if (effectiveUserId) {
      weeklyViews = await this.jobApplicantViewRepo.find({
        where: {
          userId: effectiveUserId,
          unlockedAt: MoreThanOrEqual(startOfWeek),
        },
      });
    }

    const distinctJobIds = new Set(weeklyViews.map((v) => v.jobId));
    const isUnlocked = distinctJobIds.has(jobId);
    const weeklyQuotaUsed = distinctJobIds.size;
    const weeklyQuotaMax =
      await this.usersService.getUserCandidateWeeklyApplicantLimit(
        effectiveUser,
      );
    const weeklyQuotaRemaining =
      weeklyQuotaMax >= 999999
        ? 999999
        : Math.max(0, weeklyQuotaMax - weeklyQuotaUsed);

    let applicantCount: number | null = null;
    if (isUnlocked) {
      applicantCount = await this.applicationRepo.count({
        where: { jobId, isDeleted: false },
      });
    }

    return {
      isUnlocked,
      applicantCount,
      weeklyQuotaUsed,
      weeklyQuotaRemaining,
      weeklyQuotaMax,
      nextResetDate: nextWeekReset.toISOString(),
      isPremium,
      isAdminOrHr: false,
    };
  }

  async unlockApplicantCount(jobId: string, user: IUser) {
    if (!user || (!user._id && !user.email)) {
      throw new ForbiddenException(
        'Vui lòng đăng nhập để sử dụng tính năng này.',
      );
    }

    const job = await this.jobRepo.findOne({
      where: { _id: jobId, isDeleted: false },
    });
    if (!job) {
      throw new NotFoundException('Không tìm thấy công việc');
    }

    const { startOfWeek, nextWeekReset } = getCurrentWeekRange();

    // Admin & HR of own company get it directly
    if (
      user.role === Role.ADMIN ||
      (user.role === Role.HR &&
        user.company?._id &&
        job.company?._id === user.company._id)
    ) {
      const applicantCount = await this.applicationRepo.count({
        where: { jobId, isDeleted: false },
      });
      return {
        isUnlocked: true,
        applicantCount,
        weeklyQuotaUsed: 0,
        weeklyQuotaRemaining: 999,
        weeklyQuotaMax: 999,
        nextResetDate: nextWeekReset.toISOString(),
        isPremium: true,
        isAdminOrHr: true,
      };
    }

    // Check candidate premium with fresh DB lookup
    let userInDb: any = null;
    const anyUser = user as any;
    const targetUserId =
      user._id ||
      anyUser?.id ||
      (anyUser?.sub && anyUser.sub !== 'token login' ? anyUser.sub : undefined);
    if (targetUserId) {
      try {
        userInDb = await this.usersService.findOne(targetUserId);
      } catch {
        userInDb = null;
      }
    }
    if (!userInDb && user.email) {
      try {
        userInDb = await this.usersService.findUserByUsername(user.email);
      } catch {
        userInDb = null;
      }
    }

    const effectiveUser = userInDb || user;
    const effectiveUserId = effectiveUser._id || targetUserId;
    const isPremium = this.usersService.isCandidatePremium(effectiveUser);
    if (!isPremium) {
      throw new ForbiddenException(
        'Tính năng xem số người ứng tuyển chỉ dành riêng cho tài khoản Candidate Premium.',
      );
    }

    // Check current week views
    const weeklyViews = await this.jobApplicantViewRepo.find({
      where: {
        userId: effectiveUserId,
        unlockedAt: MoreThanOrEqual(startOfWeek),
      },
    });

    const distinctJobIds = new Set(weeklyViews.map((v) => v.jobId));

    const weeklyQuotaMax =
      await this.usersService.getUserCandidateWeeklyApplicantLimit(
        effectiveUser,
      );
    const getRemainingQuota = (usedCount: number) =>
      weeklyQuotaMax >= 999999 ? 999999 : Math.max(0, weeklyQuotaMax - usedCount);

    // If already unlocked for this job in the current week
    if (distinctJobIds.has(jobId)) {
      const applicantCount = await this.applicationRepo.count({
        where: { jobId, isDeleted: false },
      });
      return {
        isUnlocked: true,
        applicantCount,
        weeklyQuotaUsed: distinctJobIds.size,
        weeklyQuotaRemaining: getRemainingQuota(distinctJobIds.size),
        weeklyQuotaMax,
        nextResetDate: nextWeekReset.toISOString(),
        isPremium: true,
        isAdminOrHr: false,
      };
    }

    // Check if quota exceeded
    if (
      distinctJobIds.size >= weeklyQuotaMax &&
      effectiveUser.role !== Role.ADMIN
    ) {
      throw new BadRequestException(
        `Bạn đã sử dụng hết ${weeklyQuotaMax} lượt xem số lượng người ứng tuyển trong tuần này theo gói dịch vụ của bạn. Hạn mức sẽ được làm mới vào tuần tới hoặc nâng cấp gói cao hơn!`,
      );
    }

    // Record the unlock
    const newView = this.jobApplicantViewRepo.create({
      userId: effectiveUserId,
      jobId,
      unlockedAt: new Date(),
    });
    await this.jobApplicantViewRepo.save(newView);

    distinctJobIds.add(jobId);
    const applicantCount = await this.applicationRepo.count({
      where: { jobId, isDeleted: false },
    });

    return {
      isUnlocked: true,
      applicantCount,
      weeklyQuotaUsed: distinctJobIds.size,
      weeklyQuotaRemaining: getRemainingQuota(distinctJobIds.size),
      weeklyQuotaMax,
      nextResetDate: nextWeekReset.toISOString(),
      isPremium: true,
      isAdminOrHr: false,
    };
  }

  /**
   * Tìm kiếm việc làm theo bán kính vị trí địa lý bằng PostGIS dành cho Candidate Premium
   */
  async searchJobsByLocation(
    params: {
      lat: number;
      lon: number;
      radiusKm: number;
      query?: string;
      level?: string;
      workingModel?: string;
      minSalary?: number;
      maxSalary?: number;
      negotiable?: boolean;
      mode?: MapTravelMode;
      clusterLat?: number;
      clusterLon?: number;
      includeClusters?: boolean;
      page?: number;
      limit?: number;
    },
    user?: IUser,
  ) {
    if (user && !this.usersService.isCandidatePremium(user)) {
      throw new ForbiddenException(
        'Chức năng tìm việc làm theo bản đồ chỉ dành riêng cho tài khoản Ứng viên Premium.',
      );
    }

    if (
      !Number.isFinite(params.lat) ||
      !Number.isFinite(params.lon) ||
      params.lat < -90 ||
      params.lat > 90 ||
      params.lon < -180 ||
      params.lon > 180
    ) {
      throw new BadRequestException('Tọa độ lat và lon không hợp lệ');
    }

    const radiusKm = Math.min(200, Math.max(1, Number(params.radiusKm) || 10));
    const radiusMeters = radiusKm * 1000;
    const normalizedMode = normalizeTravelMode(params.mode);
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 30));
    const skip = (page - 1) * limit;

    const qb = this.activeJobQueryService
      .createActiveQuery()
      .andWhere(
        `(
          (job."locationPoint" IS NOT NULL AND ST_DWithin(
            job."locationPoint"::geography,
            ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
            :radiusMeters
          ))
          OR
          (job."locationPoint" IS NULL AND "canonicalCompany"."location" IS NOT NULL AND ST_DWithin(
            "canonicalCompany"."location"::geography,
            ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography,
            :radiusMeters
          ))
        )`,
        { lon: params.lon, lat: params.lat, radiusMeters },
      );

    if (params.query && params.query.trim()) {
      const normalizedQ = `%${normalizeVietnameseKeyword(params.query.trim())}%`;
      qb.andWhere(
        `(${sqlFoldVietnamese('job.name')} LIKE :qNorm OR ${sqlFoldVietnamese('job.description')} LIKE :qNorm OR ${sqlFoldVietnamese("job.company->>'name'")} LIKE :qNorm OR ${sqlFoldVietnamese('job.location')} LIKE :qNorm)`,
        { qNorm: normalizedQ },
      );
    }

    if (params.level && params.level.trim() && params.level.trim() !== 'Tất cả cấp bậc') {
      qb.andWhere('LOWER(job.level) LIKE :levelFilter', {
        levelFilter: `%${params.level.trim().toLowerCase()}%`,
      });
    }

    if (
      params.workingModel &&
      params.workingModel.trim() &&
      params.workingModel.trim() !== 'Tất cả hình thức'
    ) {
      qb.andWhere('LOWER(job."workingModel") LIKE :workingModelFilter', {
        workingModelFilter: `%${params.workingModel.trim().toLowerCase()}%`,
      });
    }

    if (params.negotiable === true) {
      qb.andWhere('(job.salary IS NULL OR job.salary <= 0)');
    } else {
      if (params.minSalary != null && Number.isFinite(params.minSalary)) {
        qb.andWhere('job.salary >= :minSalary', {
          minSalary: Number(params.minSalary),
        });
      }
      if (params.maxSalary != null && Number.isFinite(params.maxSalary)) {
        qb.andWhere('job.salary <= :maxSalary', {
          maxSalary: Number(params.maxSalary),
        });
      }
    }

    const hasClusterFilter =
      params.clusterLat != null &&
      params.clusterLon != null &&
      Number.isFinite(params.clusterLat) &&
      Number.isFinite(params.clusterLon);

    if (hasClusterFilter) {
      qb.andWhere(
        `(
          ABS(COALESCE(job.lat, "canonicalCompany".lat, ST_Y(COALESCE(job."locationPoint", "canonicalCompany"."location")::geometry)) - :clusterLat) <= 0.0002
          AND ABS(COALESCE(job.lon, "canonicalCompany".lon, ST_X(COALESCE(job."locationPoint", "canonicalCompany"."location")::geometry)) - :clusterLon) <= 0.0002
        )`,
        {
          clusterLat: Number(params.clusterLat),
          clusterLon: Number(params.clusterLon),
        },
      );
    }

    const total = await qb.getCount();
    const shouldIncludeClusters =
      params.includeClusters !== false && page === 1 && !hasClusterFilter;

    if (total === 0) {
      const routing: MapDistanceMatrixMeta = {
        mode: normalizedMode,
        provider:
          this.mapRoutingService?.getDefaultProvider() ?? 'straight_line',
        isFallback: !this.mapRoutingService,
      };
      return {
        meta: {
          current: page,
          pageSize: limit,
          pages: 1,
          total: 0,
          routing,
          ...(shouldIncludeClusters ? { mapClusters: [] } : {}),
        },
        result: [],
      };
    }

    type RawClusterSeed = {
      clusterKey: string;
      lat: number;
      lon: number;
      jobCount: number;
      distanceKm: number | null;
      companyName: string | null;
      companyLogo: string | null;
      sampleJobId: string | null;
      sampleJobName: string | null;
      sampleSalary: number | null;
      sampleWorkingModel: string | null;
    };

    let clusterSeeds: RawClusterSeed[] = [];
    if (shouldIncludeClusters && typeof qb.clone === 'function') {
      const coordLatExpr = `COALESCE(job.lat, "canonicalCompany".lat, ST_Y(COALESCE(job."locationPoint", "canonicalCompany"."location")::geometry))`;
      const coordLonExpr = `COALESCE(job.lon, "canonicalCompany".lon, ST_X(COALESCE(job."locationPoint", "canonicalCompany"."location")::geometry))`;
      const rawClusterRows = await qb
        .clone()
        .select(`ROUND((${coordLatExpr})::numeric, 4)`, 'cluster_lat')
        .addSelect(`ROUND((${coordLonExpr})::numeric, 4)`, 'cluster_lon')
        .addSelect('COUNT(job."_id")::int', 'job_count')
        .addSelect(
          `MIN(ST_Distance(COALESCE(job."locationPoint", "canonicalCompany"."location")::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000.0)`,
          'distance_km',
        )
        .addSelect(
          `(ARRAY_AGG(job."_id"::text ORDER BY job."createdAt" DESC))[1]`,
          'sample_job_id',
        )
        .addSelect(
          `(ARRAY_AGG(job.name ORDER BY job."createdAt" DESC))[1]`,
          'sample_job_name',
        )
        .addSelect(
          `(ARRAY_AGG(job.salary ORDER BY job."createdAt" DESC))[1]`,
          'sample_salary',
        )
        .addSelect(
          `(ARRAY_AGG(job."workingModel" ORDER BY job."createdAt" DESC))[1]`,
          'sample_working_model',
        )
        .addSelect(
          `(ARRAY_AGG(COALESCE("canonicalCompany".name, job.company->>'name') ORDER BY job."createdAt" DESC))[1]`,
          'company_name',
        )
        .addSelect(
          `(ARRAY_AGG(COALESCE("canonicalCompany".logo, job.company->>'logo') ORDER BY job."createdAt" DESC))[1]`,
          'company_logo',
        )
        .groupBy(`ROUND((${coordLatExpr})::numeric, 4)`)
        .addGroupBy(`ROUND((${coordLonExpr})::numeric, 4)`)
        .orderBy('distance_km', 'ASC')
        .limit(200)
        .getRawMany();

      clusterSeeds = rawClusterRows
        .map((row: any) => {
          const cLat = parseFloat(row.cluster_lat);
          const cLon = parseFloat(row.cluster_lon);
          if (!Number.isFinite(cLat) || !Number.isFinite(cLon)) return null;
          const dist =
            row.distance_km != null ? parseFloat(row.distance_km) : null;
          const parsedSalary =
            row.sample_salary != null ? Number(row.sample_salary) : null;
          return {
            clusterKey: `${cLat.toFixed(4)},${cLon.toFixed(4)}`,
            lat: cLat,
            lon: cLon,
            jobCount: Number(row.job_count) || 1,
            distanceKm:
              dist != null && Number.isFinite(dist)
                ? Math.round(dist * 10) / 10
                : null,
            companyName: row.company_name || null,
            companyLogo: row.company_logo || null,
            sampleJobId: row.sample_job_id || null,
            sampleJobName: row.sample_job_name || null,
            sampleSalary:
              parsedSalary != null && Number.isFinite(parsedSalary)
                ? parsedSalary
                : null,
            sampleWorkingModel: row.sample_working_model || null,
          };
        })
        .filter((item): item is RawClusterSeed => item !== null);
    }

    // Two-stage coarse-to-fine: fetch a bounded nearest PostGIS pool so road sorting
    // remains stable across infinite-scroll pages within the radius.
    const canReorderByRoad = Boolean(
      this.mapRoutingService && !hasClusterFilter && skip + limit <= 500,
    );
    const fetchOffset = canReorderByRoad ? 0 : skip;
    const fetchLimit = canReorderByRoad
      ? Math.min(500, Math.max(skip + limit, Math.min(total, 500)))
      : limit;

    qb.addSelect(
      `ST_Distance(
        COALESCE(job."locationPoint", "canonicalCompany"."location")::geography,
        ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography
      ) / 1000.0`,
      'distance_km',
    )
      .addSelect('COALESCE(job.lat, "canonicalCompany".lat)', 'effective_lat')
      .addSelect('COALESCE(job.lon, "canonicalCompany".lon)', 'effective_lon')
      .orderBy('distance_km', 'ASC')
      .offset(fetchOffset)
      .limit(fetchLimit);

    const rawAndEntities = await qb.getRawAndEntities();

    const poolItems = rawAndEntities.entities.map((job, index) => {
      const raw = rawAndEntities.raw[index];
      const dist =
        raw?.distance_km != null ? parseFloat(raw.distance_km) : null;
      const effectiveLat =
        raw?.effective_lat != null ? parseFloat(raw.effective_lat) : job.lat;
      const effectiveLon =
        raw?.effective_lon != null ? parseFloat(raw.effective_lon) : job.lon;

      return {
        ...job,
        lat: effectiveLat,
        lon: effectiveLon,
        distanceKm: dist != null ? Math.round(dist * 10) / 10 : null,
      };
    });

    let routingMeta: MapDistanceMatrixMeta = {
      mode: normalizedMode,
      provider: 'straight_line',
      isFallback: true,
    };

    let enrichedItems = poolItems.map((item) => ({
      ...item,
      roadDistanceKm: null as number | null,
      durationMinutes: null as number | null,
      travelMode: normalizedMode,
      routingProvider: 'straight_line' as MapDistanceMatrixMeta['provider'],
    }));

    let mapClusters: MapSearchCluster[] | undefined;

    if (this.mapRoutingService && (poolItems.length > 0 || clusterSeeds.length > 0)) {
      const destByCoord = new Map<
        string,
        { key: string; lat: number; lon: number }
      >();

      for (const seed of clusterSeeds) {
        destByCoord.set(seed.clusterKey, {
          key: `cluster:${seed.clusterKey}`,
          lat: seed.lat,
          lon: seed.lon,
        });
      }

      for (const item of poolItems) {
        if (
          item.lat == null ||
          item.lon == null ||
          !Number.isFinite(Number(item.lat)) ||
          !Number.isFinite(Number(item.lon))
        ) {
          continue;
        }
        const latNum = Number(item.lat);
        const lonNum = Number(item.lon);
        const coordKey = `${latNum.toFixed(4)},${lonNum.toFixed(4)}`;
        if (!destByCoord.has(coordKey)) {
          destByCoord.set(coordKey, {
            key: `cluster:${coordKey}`,
            lat: latNum,
            lon: lonNum,
          });
        }
      }

      const matrixResult = await this.mapRoutingService.getDistanceMatrix(
        { lat: params.lat, lon: params.lon },
        Array.from(destByCoord.values()),
        normalizedMode,
      );
      routingMeta = matrixResult.meta;

      const matrixByCoordKey = new Map<
        string,
        { roadDistanceKm: number | null; durationMinutes: number | null; provider: MapDistanceMatrixMeta['provider'] }
      >();
      destByCoord.forEach((dest, coordKey) => {
        const match = matrixResult.items.get(dest.key);
        if (match) {
          matrixByCoordKey.set(coordKey, {
            roadDistanceKm: match.roadDistanceKm,
            durationMinutes: match.durationMinutes,
            provider: match.provider,
          });
        }
      });

      enrichedItems = poolItems.map((item) => {
        const coordKey =
          item.lat != null && item.lon != null
            ? `${Number(item.lat).toFixed(4)},${Number(item.lon).toFixed(4)}`
            : '';
        const match =
          matrixResult.items.get(String(item._id)) ??
          (coordKey ? matrixByCoordKey.get(coordKey) : undefined);
        return {
          ...item,
          roadDistanceKm: match?.roadDistanceKm ?? null,
          durationMinutes: match?.durationMinutes ?? null,
          travelMode: normalizedMode,
          routingProvider: match?.provider ?? matrixResult.meta.provider,
        };
      });

      if (canReorderByRoad) {
        enrichedItems.sort((a, b) => {
          const aPrimary =
            a.roadDistanceKm ?? a.distanceKm ?? Number.POSITIVE_INFINITY;
          const bPrimary =
            b.roadDistanceKm ?? b.distanceKm ?? Number.POSITIVE_INFINITY;
          if (aPrimary !== bPrimary) {
            return aPrimary - bPrimary;
          }
          const aStraight = a.distanceKm ?? Number.POSITIVE_INFINITY;
          const bStraight = b.distanceKm ?? Number.POSITIVE_INFINITY;
          if (aStraight !== bStraight) {
            return aStraight - bStraight;
          }
          return String(a._id).localeCompare(String(b._id));
        });
      }

      if (shouldIncludeClusters && clusterSeeds.length > 0) {
        mapClusters = clusterSeeds.map((seed) => {
          const match = matrixByCoordKey.get(seed.clusterKey);
          return {
            ...seed,
            roadDistanceKm: match?.roadDistanceKm ?? null,
            durationMinutes: match?.durationMinutes ?? null,
            travelMode: normalizedMode,
            routingProvider: match?.provider ?? matrixResult.meta.provider,
          };
        });
      }
    } else if (shouldIncludeClusters && clusterSeeds.length > 0) {
      mapClusters = clusterSeeds.map((seed) => ({
        ...seed,
        roadDistanceKm: null,
        durationMinutes: null,
        travelMode: normalizedMode,
        routingProvider: 'straight_line',
      }));
    }

    const result = canReorderByRoad
      ? enrichedItems.slice(skip, skip + limit)
      : enrichedItems;

    if (shouldIncludeClusters && !mapClusters) {
      const grouped = new Map<string, MapSearchCluster>();
      for (const item of enrichedItems) {
        if (item.lat == null || item.lon == null) continue;
        const latNum = Number(item.lat);
        const lonNum = Number(item.lon);
        const clusterKey = `${latNum.toFixed(4)},${lonNum.toFixed(4)}`;
        const existing = grouped.get(clusterKey);
        if (existing) {
          existing.jobCount += 1;
        } else {
          const parsedSalary =
            item.salary != null ? Number(item.salary) : null;
          grouped.set(clusterKey, {
            clusterKey,
            lat: latNum,
            lon: lonNum,
            jobCount: 1,
            distanceKm: item.distanceKm ?? null,
            roadDistanceKm: item.roadDistanceKm ?? null,
            durationMinutes: item.durationMinutes ?? null,
            travelMode: normalizedMode,
            routingProvider: item.routingProvider ?? 'straight_line',
            companyName: item.company?.name ?? null,
            companyLogo: item.company?.logo ?? null,
            sampleJobId: String(item._id),
            sampleJobName: item.name ?? null,
            sampleSalary:
              parsedSalary != null && Number.isFinite(parsedSalary)
                ? parsedSalary
                : null,
            sampleWorkingModel: item.workingModel ?? null,
          });
        }
      }
      mapClusters = Array.from(grouped.values());
    }

    return {
      meta: {
        current: page,
        pageSize: limit,
        pages: Math.ceil(total / limit) || 1,
        total,
        routing: routingMeta,
        ...(shouldIncludeClusters ? { mapClusters: mapClusters ?? [] } : {}),
      },
      result,
    };
  }

  async getMapRoute(
    params: {
      originLat: number;
      originLon: number;
      destLat: number;
      destLon: number;
      mode?: MapTravelMode;
    },
    user?: IUser,
  ): Promise<MapRouteResult> {
    if (user && !this.usersService.isCandidatePremium(user)) {
      throw new ForbiddenException(
        'Chức năng tìm việc làm theo bản đồ chỉ dành riêng cho tài khoản Ứng viên Premium.',
      );
    }

    const coords = [
      params.originLat,
      params.originLon,
      params.destLat,
      params.destLon,
    ];
    if (
      coords.some((val) => !Number.isFinite(val)) ||
      params.originLat < -90 ||
      params.originLat > 90 ||
      params.destLat < -90 ||
      params.destLat > 90 ||
      params.originLon < -180 ||
      params.originLon > 180 ||
      params.destLon < -180 ||
      params.destLon > 180
    ) {
      throw new BadRequestException(
        'Tọa độ điểm đi hoặc điểm đến không hợp lệ',
      );
    }

    const normalizedMode = normalizeTravelMode(params.mode);
    const origin = { lat: params.originLat, lon: params.originLon };
    const destination = { lat: params.destLat, lon: params.destLon };

    if (this.mapRoutingService) {
      return this.mapRoutingService.getRoute(
        origin,
        destination,
        normalizedMode,
      );
    }

    const straightKm = calculateHaversineKm(origin, destination);
    return {
      origin,
      destination,
      mode: normalizedMode,
      provider: 'straight_line',
      distanceKm: straightKm,
      roadDistanceKm: null,
      durationMinutes: null,
      coordinates: [
        [origin.lat, origin.lon],
        [destination.lat, destination.lon],
      ],
      isFallback: true,
      fallbackReason:
        'Dịch vụ tính lộ trình hiện chưa sẵn sàng, đang hiển thị đường nối trực tiếp.',
    };
  }
}
