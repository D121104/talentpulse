import { BadRequestException } from '@nestjs/common';
import { PaymentsService } from 'src/payments/payments.service';
import { AdminService } from 'src/admin/admin.service';
import { UsersService } from 'src/users/users.service';
import { SkillsService } from 'src/skills/skills.service';
import { PaymentBillingCycle } from 'src/payments/entities/payment-order.entity';
import { PremiumPlan } from 'src/users/entities/user.entity';
import { Role } from 'src/decorator/customize';

describe('Admin Portal & Unlimited Applicant View Backend Logic', () => {
  const admin = { _id: 'admin-1', email: 'admin@talentpulse.vn' } as any;

  it('blocks duplicate active package for the same (planType, billingCycle) slot', async () => {
    const repo = {
      findOne: jest.fn(async ({ where }: any) => {
        if (where?.code) return null;
        if (where?.planType && where?.billingCycle && where?.isActive) {
          return { _id: 'existing-active', name: 'Gói hiện tại' };
        }
        return null;
      }),
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => v),
    };
    const service = new PaymentsService(
      null as any,
      null as any,
      repo as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
    );

    await expect(
      service.createPackage(
        {
          code: 'CAND_NEW',
          planType: PremiumPlan.CANDIDATE_PREMIUM,
          billingCycle: PaymentBillingCycle.MONTHLY,
          name: 'Candidate Extra',
          price: 59000,
          durationDays: 30,
          isActive: true,
        },
        admin,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rejects reusing a soft-deleted package code instead of hitting DB unique constraint', async () => {
    const repo = {
      findOne: jest.fn(async () => ({
        _id: 'deleted-pkg',
        code: 'OLD_CODE',
        isDeleted: true,
      })),
      save: jest.fn(),
    };
    const service = new PaymentsService(
      null as any,
      null as any,
      repo as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
    );

    await expect(
      service.createPackage(
        {
          code: 'OLD_CODE',
          planType: PremiumPlan.CANDIDATE_PREMIUM,
          billingCycle: PaymentBillingCycle.MONTHLY,
          name: 'Reuse',
          price: 49000,
          durationDays: 30,
        },
        admin,
      ),
    ).rejects.toThrow(BadRequestException);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('only disables company.isPremium on manualCancelSubscription when no other active HR Premium remains', async () => {
    let otherActiveHrCount = 1;
    const companyUpdate = jest.fn(async () => undefined);
    const qb: any = {
      where: jest.fn(() => qb),
      andWhere: jest.fn(() => qb),
      getCount: jest.fn(async () => otherActiveHrCount),
    };
    const userRepo = {
      findOne: jest.fn(async () => ({
        _id: 'hr-1',
        name: 'HR One',
        email: 'hr1@company.vn',
        company: { _id: 'comp-1', name: 'Acme' },
        isPremium: true,
      })),
      save: jest.fn(async (u) => u),
      createQueryBuilder: jest.fn(() => qb),
    };
    const service = new PaymentsService(
      null as any,
      userRepo as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
      { getRepository: () => ({ update: companyUpdate }) } as any,
      null as any,
    );

    await service.manualCancelSubscription('hr-1', admin);
    expect(companyUpdate).not.toHaveBeenCalled();

    otherActiveHrCount = 0;
    await service.manualCancelSubscription('hr-1', admin);
    expect(companyUpdate).toHaveBeenCalledWith(
      'comp-1',
      expect.objectContaining({ isPremium: false }),
    );
  });

  it('grants unlimited weekly applicant count (999999) for all Candidate Premium tiers', async () => {
    const usersService = new UsersService(
      null as any,
      null as any,
      null as any,
      null as any,
      null as any,
    );

    const future = new Date(Date.now() + 86400000);
    await expect(
      usersService.getUserCandidateWeeklyApplicantLimit({
        role: Role.USER,
        isPremium: true,
        premiumPlan: PremiumPlan.CANDIDATE_PREMIUM,
        premiumPackageId: 'cand-1m',
        premiumExpiresAt: future,
      }),
    ).resolves.toBe(999999);

    await expect(
      usersService.getUserCandidateWeeklyApplicantLimit({
        role: Role.USER,
        isPremium: false,
        premiumPlan: PremiumPlan.FREE,
      }),
    ).resolves.toBe(0);
  });

  it('approves HR account without auto-creating or auto-assigning a company so HR can choose onboarding', async () => {
    const userUpdate = jest.fn(async () => undefined);
    const companyCreate = jest.fn();
    const companySave = jest.fn();
    const companyUpdate = jest.fn(async () => undefined);
    const userRepo = {
      findOne: jest.fn(async () => ({
        _id: 'hr-2',
        email: 'hr2@acme.vn',
        name: 'HR Two',
        role: Role.HR,
        isApproved: false,
        company: null,
        registrationCompany: { name: 'Acme Corp', taxCode: '0123456789' },
      })),
      update: userUpdate,
    };
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-1',
        name: 'Acme Corp',
        pendingHrs: [],
      })),
      create: companyCreate,
      save: companySave,
      update: companyUpdate,
    };
    const usersService = new UsersService(
      userRepo as any,
      companyRepo as any,
      null as any,
      null as any,
      null as any,
    );

    const result = await usersService.approveHr('hr-2', admin);
    expect(result).toEqual({ message: 'Duyệt tài khoản HR thành công' });
    expect(userUpdate).toHaveBeenCalledTimes(1);
    expect(userUpdate).toHaveBeenCalledWith(
      'hr-2',
      expect.objectContaining({
        isApproved: true,
      }),
    );
    expect(companyCreate).not.toHaveBeenCalled();
    expect(companySave).not.toHaveBeenCalled();
    expect(companyUpdate).not.toHaveBeenCalled();
  });

  it('returns both active and inactive non-deleted jobs in AdminService.getJobs', async () => {
    const mockJobs = [
      { _id: 'j1', isActive: true },
      { _id: 'j2', isActive: false },
    ];
    const qb: any = {
      where: jest.fn(() => qb),
      andWhere: jest.fn(() => qb),
      orderBy: jest.fn(() => qb),
      skip: jest.fn(() => qb),
      take: jest.fn(() => qb),
      getManyAndCount: jest.fn(async () => [mockJobs, 2]),
    };
    const adminService = new AdminService(
      null as any,
      null as any,
      { createQueryBuilder: jest.fn(() => qb) } as any,
      null as any,
      null as any,
    );

    const res = await adminService.getJobs({ current: '1', pageSize: '15' });
    expect(res.meta).toEqual({ current: 1, pageSize: 15, pages: 1, total: 2 });
    expect(res.result).toHaveLength(2);
  });

  it('restores a soft-deleted skill when recreated in SkillsService.create', async () => {
    const restored = { _id: 'sk-1', name: 'NESTJS', isDeleted: false };
    const repo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce({
          _id: 'sk-1',
          name: 'NESTJS',
          isDeleted: true,
          deletedAt: new Date(),
        })
        .mockResolvedValueOnce(restored),
      restore: jest.fn(async () => undefined),
      update: jest.fn(async () => undefined),
    };
    const skillsService = new SkillsService(repo as any);

    const res = await skillsService.create({ name: 'nestjs' }, admin);
    expect(repo.restore).toHaveBeenCalledWith('sk-1');
    expect(repo.update).toHaveBeenCalledWith(
      'sk-1',
      expect.objectContaining({ isDeleted: false, deletedAt: null }),
    );
    expect(res).toEqual(restored);
  });

  it('toggles company isActive, updates job snapshots in parallel, bulk-dispatches ES sync, and invalidates caches', async () => {
    const company = {
      _id: 'comp-1',
      name: 'Acme Corp',
      logo: 'https://cdn/logo.png',
      isActive: true,
    };
    const companyRepo: any = {
      findOne: jest.fn(async () => ({ ...company })),
      save: jest.fn(async (c) => ({ ...c })),
    };
    const jobUpdate = jest.fn(async () => ({ affected: 1 }));
    const jobQb: any = {
      select: jest.fn(() => jobQb),
      where: jest.fn(() => jobQb),
      andWhere: jest.fn(() => jobQb),
      getMany: jest.fn(async () => [
        {
          _id: 'job-1',
          company: { _id: 'comp-1', name: 'Acme Corp', isActive: true },
        },
        {
          _id: 'job-2',
          company: { _id: 'comp-1', name: 'Acme Corp', isActive: true },
        },
      ]),
    };
    const jobRepo: any = {
      createQueryBuilder: jest.fn(() => jobQb),
      update: jobUpdate,
    };
    const redisService: any = {
      invalidateCompaniesCache: jest.fn(async () => undefined),
      invalidateJobsCache: jest.fn(async () => undefined),
    };
    const jobSyncQueue: any = {
      addBulk: jest.fn(async () => []),
      add: jest.fn(async () => undefined),
    };

    const adminService = new AdminService(
      null as any,
      companyRepo,
      jobRepo,
      null as any,
      null as any,
      redisService,
      null as any,
      null as any,
      jobSyncQueue,
    );

    const saved = await adminService.toggleCompanyActive('comp-1');
    expect(saved.isActive).toBe(false);
    expect(jobUpdate).toHaveBeenCalledTimes(2);
    expect(jobUpdate).toHaveBeenCalledWith(
      'job-1',
      expect.objectContaining({
        company: expect.objectContaining({ _id: 'comp-1', isActive: false }),
      }),
    );
    expect(jobSyncQueue.addBulk).toHaveBeenCalledWith([
      expect.objectContaining({ name: 'sync-job', data: { jobId: 'job-1' } }),
      expect.objectContaining({ name: 'sync-job', data: { jobId: 'job-2' } }),
    ]);
    expect(redisService.invalidateCompaniesCache).toHaveBeenCalledTimes(1);
    expect(redisService.invalidateJobsCache).toHaveBeenCalledTimes(1);
  });

  it('quotes reserved user alias and camelCase registrationCompany in UsersService.findAll search query', async () => {
    const qb: any = {
      where: jest.fn(() => qb),
      andWhere: jest.fn(() => qb),
      orderBy: jest.fn(() => qb),
      addOrderBy: jest.fn(() => qb),
      skip: jest.fn(() => qb),
      take: jest.fn(() => qb),
      getManyAndCount: jest.fn(async () => [[], 0]),
    };
    const usersService = new UsersService(
      { createQueryBuilder: jest.fn(() => qb) } as any,
      null as any,
      null as any,
      null as any,
      null as any,
    );

    const res = await usersService.findAll({
      current: '1',
      pageSize: '15',
      search: 'CreativePulse',
    });

    expect(res.meta.total).toBe(0);
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining(`"user"."company"->>'name'`),
      { search: '%CreativePulse%' },
    );
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining(`"user"."registrationCompany"->>'name'`),
      { search: '%CreativePulse%' },
    );
  });

  it('AdminService.getUserDetail exposes HR registrationCompany + matchingCompanies and strips secrets/CV contents', async () => {
    const hrId = '11111111-1111-4111-8111-111111111111';
    const candId = '22222222-2222-4222-8222-222222222222';

    const companyQb: any = {
      select: jest.fn(() => companyQb),
      where: jest.fn(() => companyQb),
      andWhere: jest.fn(() => companyQb),
      take: jest.fn(() => companyQb),
      getMany: jest.fn(async () => [
        {
          _id: 'comp-match-1',
          name: 'Viettel Solutions',
          taxCode: '0109876543',
          scale: '1000+ nhân sự',
          address: 'Hà Nội',
          isActive: true,
        },
      ]),
    };
    const jobQb: any = {
      where: jest.fn(() => jobQb),
      andWhere: jest.fn(() => jobQb),
      getCount: jest.fn(async () => 3),
    };

    const userRepo = {
      findOne: jest.fn(async ({ where }: any) => {
        if (where._id === hrId) {
          return {
            _id: hrId,
            name: 'HR Đăng Ký',
            email: 'hr-new@viettel.vn',
            role: Role.HR,
            password: 'secret-password-hash',
            refreshToken: 'secret-refresh-token',
            verificationToken: 'secret-verify-token',
            isVerified: true,
            isApproved: false,
            isLocked: false,
            isPremium: false,
            registrationCompany: {
              name: 'Viettel Solutions',
              taxCode: '0109876543',
              scale: '1000+ nhân sự',
            },
            company: null,
            createdAt: new Date('2026-12-20T00:00:00Z'),
            updatedAt: new Date('2026-12-20T00:00:00Z'),
          };
        }
        if (where._id === candId) {
          return {
            _id: candId,
            name: 'Ứng Viên A',
            email: 'cand@test.vn',
            role: Role.USER,
            password: 'secret-password-hash',
            refreshToken: null,
            verificationToken: 'secret-verify-token',
            isVerified: false,
            isApproved: true,
            isLocked: false,
            isPremium: false,
            isJobSeeking: true,
            isJobRecommendation: true,
            allowRecruiterSearch: false,
            createdAt: new Date('2026-12-20T00:00:00Z'),
            updatedAt: new Date('2026-12-20T00:00:00Z'),
          };
        }
        return null;
      }),
    };

    const adminService = new AdminService(
      userRepo as any,
      { createQueryBuilder: jest.fn(() => companyQb) } as any,
      { createQueryBuilder: jest.fn(() => jobQb) } as any,
      { count: jest.fn(async () => 4) } as any,
      null as any,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { count: jest.fn(async () => 2) } as any,
      { count: jest.fn(async () => 1) } as any,
    );

    const hrDetail: any = await adminService.getUserDetail(hrId);
    expect(hrDetail.password).toBeUndefined();
    expect(hrDetail.refreshToken).toBeUndefined();
    expect(hrDetail.verificationToken).toBeUndefined();
    expect(hrDetail.hasRefreshSession).toBe(true);
    expect(hrDetail.registrationCompany).toEqual({
      name: 'Viettel Solutions',
      taxCode: '0109876543',
      scale: '1000+ nhân sự',
    });
    expect(hrDetail.matchingCompanies).toHaveLength(1);
    expect(hrDetail.hrStats).toEqual({ jobsPostedCount: 3 });

    const candDetail: any = await adminService.getUserDetail(candId);
    expect(candDetail.password).toBeUndefined();
    expect(candDetail.refreshToken).toBeUndefined();
    expect(candDetail.hasRefreshSession).toBe(false);
    expect(candDetail.candidateStats).toEqual({
      uploadedCvCount: 2,
      onlineCvCount: 1,
      totalCvCount: 3,
      applicationsCount: 4,
      isJobSeeking: true,
      isJobRecommendation: true,
      allowRecruiterSearch: false,
    });
  });
});
