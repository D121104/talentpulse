import { ForbiddenException } from '@nestjs/common';
import { ModerationService } from 'src/moderation/moderation.service';
import { JobReportReason, ResolveActionEnum } from 'src/moderation/dto/moderation.dto';
import { Role } from 'src/decorator/customize';

describe('ModerationService', () => {
  function createHarness() {
    const notificationsStore: any[] = [];
    let seq = 0;

    const makeQb = () => {
      const state: any = {
        whereCalls: [],
      };
      const qb: any = {
        where: jest.fn((sql: string, params?: any) => {
          state.whereCalls.push({ sql, params });
          return qb;
        }),
        andWhere: jest.fn((sql: string, params?: any) => {
          state.whereCalls.push({ sql, params });
          return qb;
        }),
        orderBy: jest.fn(() => qb),
        addGroupBy: jest.fn(() => qb),
        groupBy: jest.fn(() => qb),
        select: jest.fn(() => qb),
        skip: jest.fn(() => qb),
        take: jest.fn(() => qb),
        update: jest.fn(() => qb),
        set: jest.fn(() => qb),
        execute: jest.fn(async () => ({ affected: 1 })),
        getOne: jest.fn(async () => {
          return notificationsStore.find((n) => matchesWhere(n, state.whereCalls)) || null;
        }),
        getMany: jest.fn(async () => {
          return notificationsStore.filter((n) => matchesWhere(n, state.whereCalls));
        }),
        getManyAndCount: jest.fn(async () => {
          const list = notificationsStore.filter((n) => matchesWhere(n, state.whereCalls));
          return [list, list.length];
        }),
      };
      return qb;
    };

    function matchesWhere(n: any, clauses: Array<{ sql: string; params?: any }>) {
      for (const { sql, params } of clauses) {
        if (sql.includes('n._id =') && n._id !== params?.alertId) return false;
        if (sql.includes('n.targetId =') && n.targetId !== params?.targetId) return false;
        if (sql.includes(':recordKind') && n.data?.recordKind !== params?.recordKind) return false;
        if (sql.includes("recordKind' = 'MODERATION_ALERT'") && n.data?.recordKind !== 'MODERATION_ALERT') return false;
        if (sql.includes("recordKind' = 'COMPANY_TRUST_STATE'") && n.data?.recordKind !== 'COMPANY_TRUST_STATE') return false;
        if (sql.includes("recordKind' = 'JOB_REPORT_STATE'") && n.data?.recordKind !== 'JOB_REPORT_STATE') return false;
        if (sql.includes("recordKind' = 'ADMIN_AUDIT_LOG'") && n.data?.recordKind !== 'ADMIN_AUDIT_LOG') return false;
        if (sql.includes("n.data->>'alertKind' =") && n.data?.alertKind !== params.alertKind) return false;
        if (sql.includes("resolutionStatus' = 'PENDING'") && n.data?.resolutionStatus !== 'PENDING') return false;
      }
      return true;
    }

    const notificationRepo: any = {
      manager: null,
      create: jest.fn((v: any) => v),
      save: jest.fn(async (entity: any) => {
        if (!entity._id) {
          entity._id = `notif-${++seq}`;
          entity.createdAt = new Date();
        }
        entity.updatedAt = new Date();
        const idx = notificationsStore.findIndex((x) => x._id === entity._id);
        if (idx >= 0) notificationsStore[idx] = entity;
        else notificationsStore.push(entity);
        return entity;
      }),
      createQueryBuilder: jest.fn(() => makeQb()),
    };

    const companyObj = {
      _id: 'comp-1',
      name: 'Công ty Test',
      logo: null,
      isActive: true,
      isDeleted: false,
    };

    const jobObj = {
      _id: 'job-1',
      name: 'Java Developer',
      description: 'Mô tả việc làm bình thường',
      salary: 25000000,
      level: 'MIDDLE',
      location: 'Hà Nội',
      skills: ['Java'],
      company: { _id: 'comp-1', name: 'Công ty Test' },
      createdBy: { _id: 'hr-1', email: 'hr1@test.vn' },
      isActive: true,
      isDeleted: false,
    };

    const adminUser = { _id: 'admin-1', email: 'admin@talentpulse.vn', name: 'Admin', role: Role.ADMIN };

    const userRepo: any = {
      findOne: jest.fn(async () => adminUser),
      find: jest.fn(async () => [adminUser]),
    };

    const companyRepo: any = {
      findOne: jest.fn(async () => companyObj),
      save: jest.fn(async (c: any) => Object.assign(companyObj, c)),
    };

    const jobRepo: any = {
      findOne: jest.fn(async () => jobObj),
      save: jest.fn(async (j: any) => Object.assign(jobObj, j)),
      update: jest.fn(async () => undefined),
      createQueryBuilder: jest.fn(() => ({
        select: () => ({
          where: () => ({
            andWhere: () => ({
              getMany: async () => [],
            }),
          }),
        }),
      })),
    };

    notificationRepo.manager = {
      getRepository: (entity: any) => {
        if (entity?.name === 'User') return userRepo;
        return notificationRepo;
      },
    };

    const notificationsService: any = {
      create: jest.fn(async (dto: any) => ({ _id: `bell-${++seq}`, ...dto })),
      getUnreadCount: jest.fn(async () => 1),
    };

    const notificationsGateway: any = {
      sendToUser: jest.fn(),
    };

    const usersService: any = {
      findAllByCompanyId: jest.fn(async () => [{ _id: 'hr-1', email: 'hr1@test.vn' }]),
      lockUser: jest.fn(async () => ({ message: 'Locked' })),
    };

    const slackAlertService: any = {
      sendModerationAlert: jest.fn(async () => false),
    };

    const service = new ModerationService(
      notificationRepo,
      userRepo,
      companyRepo,
      jobRepo,
      slackAlertService,
      usersService,
      notificationsService,
      notificationsGateway,
      { invalidateCompaniesCache: jest.fn(), invalidateJobsCache: jest.fn() } as any,
      undefined,
      { enqueue: jest.fn().mockResolvedValue(undefined) } as any,
      undefined,
      undefined,
    );

    return {
      service,
      notificationsStore,
      companyObj,
      jobObj,
      adminUser,
      notificationsService,
      usersService,
    };
  }

  it('blocks HR from rating their own company', async () => {
    const { service } = createHarness();
    await expect(
      service.submitCompanyTrustRating(
        'comp-1',
        { rating: 5 },
        { _id: 'hr-1', email: 'hr1@test.vn', role: Role.HR, company: { _id: 'comp-1' } } as any,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('dispatches CRITICAL alert without auto-locking company when >=5 users submit low trust ratings (>=70% bad), leaving lock control to Admin', async () => {
    const { service, companyObj, notificationsStore, notificationsService, adminUser } = createHarness();

    for (let i = 1; i <= 5; i++) {
      await service.submitCompanyTrustRating(
        'comp-1',
        { rating: 1, comment: `Thiếu minh bạch lần ${i}` },
        { _id: `u-${i}`, email: `u${i}@test.vn`, name: `User ${i}`, role: Role.USER } as any,
      );
    }

    expect(companyObj.isActive).toBe(true);
    const alert = notificationsStore.find(
      (n) => n.data?.recordKind === 'MODERATION_ALERT' && n.data?.alertKind === 'LOW_COMPANY_RATING',
    );
    expect(alert?.data?.severity).toBe('CRITICAL');
    expect(alert?.data?.resolutionStatus).toBe('PENDING');
    expect(alert?.data?.actionTaken).toBeUndefined();
    expect(
      notificationsStore.find((n) => n.data?.action === 'AUTO_LOCK_COMPANY'),
    ).toBeUndefined();
    expect(notificationsService.create).toHaveBeenCalled();

    const resolved = await service.resolveAlert(
      alert._id,
      { action: ResolveActionEnum.LOCK_COMPANY, note: 'Admin xác minh và tạm khóa doanh nghiệp' },
      adminUser as any,
    );
    expect(resolved.resolutionStatus).toBe('ACTION_TAKEN');
    expect(companyObj.isActive).toBe(false);
    expect(
      notificationsStore.find(
        (n) => n.data?.recordKind === 'ADMIN_AUDIT_LOG' && n.data?.action === 'LOCK_COMPANY',
      ),
    ).toBeDefined();
  });

  it('blocks HR from reporting own company job, escalates to CRITICAL alert after 3 reports without auto-hiding, and lets Admin hide manually', async () => {
    const { service, jobObj, notificationsStore, notificationsService, adminUser } = createHarness();

    await expect(
      service.reportJob(
        'job-1',
        { reason: JobReportReason.SCAM_FEE },
        { _id: 'hr-1', email: 'hr1@test.vn', role: Role.HR, company: { _id: 'comp-1' } } as any,
      ),
    ).rejects.toThrow(ForbiddenException);

    for (let i = 1; i <= 3; i++) {
      await service.reportJob(
        'job-1',
        { reason: JobReportReason.SCAM_FEE, note: 'Đòi đóng tiền cọc' },
        { _id: `cand-${i}`, email: `cand${i}@test.vn`, name: `Cand ${i}`, role: Role.USER } as any,
      );
    }

    expect(jobObj.isActive).toBe(true);
    const alert = notificationsStore.find(
      (n) => n.data?.recordKind === 'MODERATION_ALERT' && n.data?.alertKind === 'JOB_SCAM_REPORT',
    );
    expect(alert?.data?.severity).toBe('CRITICAL');
    expect(alert?.data?.resolutionStatus).toBe('PENDING');
    expect(alert?.data?.actionTaken).toBeUndefined();
    expect(
      notificationsStore.find((n) => n.data?.action === 'AUTO_HIDE_JOB'),
    ).toBeUndefined();
    expect(notificationsService.create).toHaveBeenCalled();

    const riskMap = await service.getJobRiskMap(['job-1']);
    expect(riskMap['job-1']).toEqual({ scamRiskScore: 100, reportCount: 3 });

    const resolved = await service.resolveAlert(
      alert._id,
      { action: ResolveActionEnum.HIDE_JOB, note: 'Admin ẩn tin vi phạm' },
      adminUser as any,
    );
    expect(resolved.resolutionStatus).toBe('ACTION_TAKEN');
    expect(jobObj.isActive).toBe(false);
    expect(
      notificationsStore.find(
        (n) => n.data?.recordKind === 'ADMIN_AUDIT_LOG' && n.data?.action === 'HIDE_JOB',
      ),
    ).toBeDefined();
  });

  it('ignores legacy zero-report risk entries in getJobRiskMap', async () => {
    const { service, notificationsStore } = createHarness();
    notificationsStore.push({
      _id: 'legacy-risk-1',
      targetId: 'job-legacy',
      data: {
        isInternalRecord: true,
        recordKind: 'JOB_REPORT_STATE',
        reportCount: 0,
        scamRiskScore: 80,
      },
    });

    const riskMap = await service.getJobRiskMap(['job-legacy']);
    expect(riskMap['job-legacy']).toEqual({ scamRiskScore: 0, reportCount: 0 });
  });
});
