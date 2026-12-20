import { ForbiddenException } from '@nestjs/common';
import { ApplicationsService } from '../../src/applications/applications.service';
import { SubscribersService } from '../../src/subscribers/subscribers.service';
import { NotificationsService } from '../../src/notifications/notifications.service';
import { CompaniesService } from '../../src/companies/companies.service';
import { JobsService } from '../../src/jobs/jobs.service';
import { PaymentsService } from '../../src/payments/payments.service';
import { OtpsService } from '../../src/otps/otps.service';
import { UsersController } from '../../src/users/users.controller';
import { UsersService } from '../../src/users/users.service';
import { Role } from '../../src/decorator/customize';

const candidateFreeA = {
  _id: 'aaaa0000-0000-4000-8000-000000000001',
  email: 'free-a@example.com',
  role: Role.USER,
  isPremium: false,
} as any;

const candidateFreeB = {
  _id: 'bbbb0000-0000-4000-8000-000000000002',
  email: 'free-b@example.com',
  role: Role.USER,
  isPremium: false,
} as any;

const hrNoCompany = {
  _id: 'cccc0000-0000-4000-8000-000000000003',
  email: 'hr-orphan@example.com',
  role: Role.HR,
  company: null,
} as any;

const hrOtherCompany = {
  _id: 'dddd0000-0000-4000-8000-000000000004',
  email: 'hr-other@example.com',
  role: Role.HR,
  company: { _id: 'company-2', name: 'Other Corp' },
} as any;

const adminUser = {
  _id: 'eeee0000-0000-4000-8000-000000000005',
  email: 'admin@example.com',
  role: Role.ADMIN,
} as any;

describe('Security & Authorization Regression Matrix', () => {
  it('POST /payments/webhook rejects payloads missing signature without upgrading order', async () => {
    const paymentOrderRepo = { findOne: jest.fn() };
    const configService = {
      get: jest.fn((key: string, fallback?: string) => {
        if (key === 'PAYOS_CHECKSUM_KEY') return 'real-payos-checksum-key';
        if (key === 'NODE_ENV') return 'production';
        return fallback;
      }),
    };
    const svc = Object.assign(Object.create(PaymentsService.prototype), {
      paymentOrderRepo,
      configService,
      logger: { warn: jest.fn(), log: jest.fn(), error: jest.fn() },
    }) as PaymentsService;

    await svc.handleWebhook({
      code: '00',
      data: { orderCode: 123456, amount: 49000, status: 'PAID' },
    });

    expect(paymentOrderRepo.findOne).not.toHaveBeenCalled();
  });

  it('GET /applications/:id blocks unrelated candidates and cross-company HRs, allows owner/admin', async () => {
    const applicationRepo = {
      findOne: jest.fn().mockResolvedValue({
        _id: 'app-victim-1',
        userId: candidateFreeA._id,
        companyId: 'company-1',
        cv: null,
        onlineCv: null,
        user: { _id: candidateFreeA._id, email: candidateFreeA.email, name: 'Victim' },
        company: { _id: 'company-1', name: 'Corp' },
        job: { _id: 'job-1', name: 'Backend' },
      }),
    };
    const svc = Object.assign(Object.create(ApplicationsService.prototype), {
      applicationRepo,
    }) as ApplicationsService;

    await expect(svc.findOne('app-victim-1', candidateFreeB)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.findOne('app-victim-1', hrOtherCompany)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.findOne('app-victim-1', candidateFreeA)).resolves.toMatchObject({
      _id: 'app-victim-1',
    });
    await expect(svc.findOne('app-victim-1', adminUser)).resolves.toMatchObject({
      _id: 'app-victim-1',
    });
  });

  it('POST /subscribers blocks hijacking another user subscription by email', async () => {
    const victimSub = {
      _id: 'sub-victim',
      userId: candidateFreeA._id,
      email: candidateFreeA.email,
      skills: [],
      isActive: true,
    };
    const subscriberRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(victimSub),
      save: jest.fn(async (s) => s),
      create: jest.fn((s) => s),
    };
    const svc = Object.assign(Object.create(SubscribersService.prototype), {
      subscriberRepo,
      skillRepo: { find: jest.fn().mockResolvedValue([]) },
    }) as SubscribersService;

    await expect(
      svc.createOrUpdate(
        { email: candidateFreeA.email, skills: [] } as any,
        candidateFreeB,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(victimSub.userId).toBe(candidateFreeA._id);
  });

  it('PATCH and DELETE /subscribers/:id block non-owners', async () => {
    const victimSub = {
      _id: 'sub-victim',
      userId: candidateFreeA._id,
      email: candidateFreeA.email,
      skills: [],
      isActive: true,
    };
    const subscriberRepo = {
      findOne: jest.fn().mockResolvedValue(victimSub),
      save: jest.fn(async (s) => s),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const svc = Object.assign(Object.create(SubscribersService.prototype), {
      subscriberRepo,
      skillRepo: { find: jest.fn().mockResolvedValue([]) },
    }) as SubscribersService;

    await expect(
      svc.update('sub-victim', { isActive: false } as any, candidateFreeB),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      svc.remove('sub-victim', candidateFreeB),
    ).rejects.toThrow(ForbiddenException);
    expect(subscriberRepo.softDelete).not.toHaveBeenCalled();
  });

  it('PATCH /notifications/:id/read scopes returned notification by userId', async () => {
    const notificationRepo = {
      update: jest.fn().mockResolvedValue({ affected: 0 }),
      findOne: jest.fn().mockResolvedValue(null),
    };
    const svc = Object.assign(Object.create(NotificationsService.prototype), {
      notificationRepo,
    }) as NotificationsService;

    const result = await svc.markAsRead('notif-victim', candidateFreeB);
    expect(notificationRepo.findOne).toHaveBeenCalledWith({
      where: { _id: 'notif-victim', userId: candidateFreeB._id },
    });
    expect(result).toBeNull();
  });

  it('PATCH and DELETE /companies/:id block HR without a company', async () => {
    const companyRepo = {
      findOne: jest.fn().mockResolvedValue({ _id: 'comp-other', name: 'Other Corp' }),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      softDelete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      usersService: {
        findOneByEmail: jest.fn().mockResolvedValue(hrNoCompany),
      },
      redisService: { invalidateCompaniesCache: jest.fn(), invalidateJobsCache: jest.fn() },
    }) as CompaniesService;

    await expect(
      svc.update('comp-other', { name: 'Hacked' } as any, hrNoCompany),
    ).rejects.toThrow(ForbiddenException);
    await expect(svc.remove('comp-other', hrNoCompany)).rejects.toThrow(
      ForbiddenException,
    );
    expect(companyRepo.update).not.toHaveBeenCalled();
  });

  it('JobsService create/update/remove/boost/unboost block HR without matching company', async () => {
    const svc = Object.assign(Object.create(JobsService.prototype), {
      usersService: {
        findOneByEmail: jest.fn().mockResolvedValue(hrNoCompany),
        isHrPremium: jest.fn().mockReturnValue(true),
      },
      activeJobQueryService: {
        findNonDeletedById: jest.fn().mockResolvedValue({
          _id: 'job-other',
          company: { _id: 'comp-other', name: 'Other Corp' },
          isActive: true,
        }),
      },
      companyRepo: { findOne: jest.fn() },
      jobRepo: { update: jest.fn(), count: jest.fn() },
    }) as JobsService;

    await expect(
      svc.create({ company: { _id: 'comp-other' } } as any, hrNoCompany),
    ).rejects.toThrow(ForbiddenException);
    await expect(svc.update('job-other', {} as any, hrNoCompany)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.remove('job-other', hrNoCompany)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.boostJob('job-other', hrNoCompany)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(svc.unboostJob('job-other', hrNoCompany)).rejects.toThrow(
      ForbiddenException,
    );

    // Even an HR WITH a company cannot update another company's job by omitting dto.company
    (svc as any).usersService.findOneByEmail.mockResolvedValue(hrOtherCompany);
    await expect(
      svc.update('job-other', { name: 'Hijacked' } as any, hrOtherCompany),
    ).rejects.toThrow(ForbiddenException);
  });

  it('GET /users/:id blocks other non-admin users', async () => {
    const usersService = Object.assign(Object.create(UsersService.prototype), {
      userRepo: {
        findOne: jest.fn().mockResolvedValue({
          _id: candidateFreeA._id,
          email: candidateFreeA.email,
          name: 'Victim',
          password: 'hash',
          refreshToken: 'tok',
        }),
      },
    }) as UsersService;
    const ctrl = new UsersController(usersService);

    expect(() => ctrl.findOne(candidateFreeA._id, candidateFreeB)).toThrow(
      ForbiddenException,
    );
    await expect(
      ctrl.findOne(candidateFreeA._id, candidateFreeA),
    ).resolves.toMatchObject({ _id: candidateFreeA._id });
    await expect(
      ctrl.findOne(candidateFreeA._id, adminUser),
    ).resolves.toMatchObject({ _id: candidateFreeA._id });
  });

  it('PATCH /users/:id blocks non-admin users updating another user ID', async () => {
    const usersService = {
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    } as any;
    const ctrl = new UsersController(usersService);

    expect(() =>
      ctrl.update(candidateFreeA._id, { name: 'Hacked' } as any, candidateFreeB),
    ).toThrow(ForbiddenException);
    expect(usersService.update).not.toHaveBeenCalled();

    await ctrl.update(
      candidateFreeA._id,
      { name: 'Self' } as any,
      candidateFreeA,
    );
    expect(usersService.update).toHaveBeenCalledWith(
      candidateFreeA._id,
      { name: 'Self' },
      candidateFreeA,
    );
  });

  it('CompaniesService pending-hrs, approveHrRequest, and rejectHrRequest block cross-company HRs', async () => {
    const companyRepo = {
      findOne: jest.fn().mockResolvedValue({
        _id: 'company-1',
        createdBy: { _id: 'lead-1' },
        pendingHrs: [{ userId: 'pending-1', name: 'Pending HR' }],
      }),
      update: jest.fn(),
    };
    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      usersService: {
        findOneByEmail: jest.fn().mockResolvedValue(hrOtherCompany),
      },
    }) as CompaniesService;

    await expect(
      svc.getPendingHrs('company-1', hrOtherCompany),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      svc.approveHrRequest('company-1', 'pending-1', hrOtherCompany),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      svc.rejectHrRequest('company-1', 'pending-1', hrOtherCompany),
    ).rejects.toThrow(ForbiddenException);
    expect(companyRepo.update).not.toHaveBeenCalled();
  });

  it('POST /otps returns generic message for unknown emails to prevent enumeration', async () => {
    const svc = Object.assign(Object.create(OtpsService.prototype), {
      userService: { findUserByUsername: jest.fn().mockResolvedValue(null) },
      otpRepo: { delete: jest.fn() },
    }) as OtpsService;

    const res = await svc.create({ email: 'missing@example.com' } as any);
    expect(res.message).toContain('Nếu email tồn tại');
    expect((svc as any).otpRepo.delete).not.toHaveBeenCalled();
  });
});
