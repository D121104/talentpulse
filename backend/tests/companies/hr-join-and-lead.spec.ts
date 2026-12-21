import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CompaniesService } from 'src/companies/companies.service';
import { UsersService } from 'src/users/users.service';
import { PaymentsService } from 'src/payments/payments.service';
import {
  PaymentBillingCycle,
  PaymentOrder,
  PaymentStatus,
} from 'src/payments/entities/payment-order.entity';
import { PremiumPackage } from 'src/payments/entities/premium-package.entity';
import { Company } from 'src/companies/entities/company.entity';
import { PremiumPlan, User } from 'src/users/entities/user.entity';
import { Role } from 'src/decorator/customize';
import { IUser } from 'src/users/users.interface';

function makeHr(id: string, company?: { _id: string; name: string }): IUser {
  return {
    _id: id,
    email: `${id}@company.vn`,
    name: `HR ${id}`,
    role: Role.HR,
    age: 28,
    company,
  };
}

describe('CompaniesService HR join directory, requests & Lead HR transfer', () => {
  it('getJoinDirectory filters by company name/taxCode, location, and scale without exposing internal HR data', async () => {
    const qbState: Record<string, any> = {
      clauses: [],
    };
    const companyQb: any = {
      where: jest.fn((c, p) => {
        qbState.clauses.push({ c, p });
        return companyQb;
      }),
      andWhere: jest.fn((c, p) => {
        qbState.clauses.push({ c, p });
        return companyQb;
      }),
      addOrderBy: jest.fn(() => companyQb),
      skip: jest.fn(() => companyQb),
      take: jest.fn(() => companyQb),
      getManyAndCount: jest.fn(async () => [
        [
          {
            _id: 'comp-1',
            name: 'Viettel Solutions',
            taxCode: '0109876543',
            address: 'Hà Nội',
            scale: '1000+ nhân sự',
            description: 'Chuyển đổi số',
            logo: 'https://cdn.example/logo.png',
            website: 'https://solutions.viettel.vn',
            isActive: true,
            isPremium: true,
            premiumExpiresAt: null,
            usersFollow: ['u-1', 'u-2'],
            createdBy: { _id: 'lead-1', email: 'secret-lead@viettel.vn' },
            pendingHrs: [
              {
                userId: 'hr-new',
                name: 'New HR',
                email: 'new@hr.vn',
                note: 'Phòng IT',
              },
              {
                userId: 'hr-other',
                name: 'Secret Other',
                email: 'secret@other.vn',
                note: 'Secret note',
              },
            ],
          },
        ],
        1,
      ]),
    };

    const jobQb: any = {
      select: jest.fn(() => jobQb),
      where: jest.fn(() => jobQb),
      andWhere: jest.fn(() => jobQb),
      orderBy: jest.fn(() => jobQb),
      take: jest.fn(() => jobQb),
      getMany: jest.fn(async () => [{ _id: 'job-1', name: 'Backend Java' }]),
      getCount: jest.fn(async () => 4),
    };

    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo: { createQueryBuilder: jest.fn(() => companyQb) },
      jobRepo: { createQueryBuilder: jest.fn(() => jobQb) },
    }) as CompaniesService;

    const res = await svc.getJoinDirectory(
      {
        keyword: '010987',
        location: 'Hà Nội',
        scale: '500+',
        current: '1',
        pageSize: '9',
      },
      makeHr('hr-new'),
    );

    expect(qbState.clauses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          c: '(company.name ILIKE :kw OR company.taxCode ILIKE :kw)',
          p: { kw: '%010987%' },
        }),
        expect.objectContaining({
          c: 'company.address ILIKE :loc',
          p: { loc: '%Hà Nội%' },
        }),
      ]),
    );
    expect(res.meta).toEqual({ current: 1, pageSize: 9, pages: 1, total: 1 });
    expect(res.result).toHaveLength(1);

    const card = res.result[0] as any;
    expect(card.name).toBe('Viettel Solutions');
    expect(card.taxCode).toBe('0109876543');
    expect(card.jobCount).toBe(4);
    expect(card.hasPendingRequest).toBe(true);
    expect(card.myPendingNote).toBe('Phòng IT');
    expect(card.pendingHrs).toBeUndefined();
    expect(card.createdBy).toBeUndefined();
    expect(card.hrs).toBeUndefined();
    expect(card.hrCount).toBeUndefined();
    expect(card.usersFollow).toBeUndefined();
  });

  it('requestJoinCompany prevents HRs belonging to another company and stores note cleanly', async () => {
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-target',
        name: 'FPT Software',
        isActive: true,
        createdBy: { _id: 'lead-fpt', email: 'lead@fpt.vn' },
        pendingHrs: [],
      })),
      update: jest.fn(async () => undefined),
    };
    const notificationService = { create: jest.fn(async () => undefined) };
    const usersService = {
      findOneByEmail: jest
        .fn()
        .mockResolvedValueOnce({
          ...makeHr('hr-busy'),
          company: { _id: 'comp-old', name: 'Old Co' },
        })
        .mockResolvedValueOnce({ ...makeHr('hr-free'), company: null }),
      findAllByCompanyId: jest.fn(async () => []),
    };

    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      usersService,
      notificationService,
    }) as CompaniesService;

    await expect(
      svc.requestJoinCompany('comp-target', makeHr('hr-busy')),
    ).rejects.toThrow(BadRequestException);

    const ok = await svc.requestJoinCompany('comp-target', makeHr('hr-free'), {
      note: 'Tôi là HR mảng Tech của công ty',
    });
    expect(ok.message).toContain('Đã gửi yêu cầu');
    expect(companyRepo.update).toHaveBeenCalledWith(
      'comp-target',
      expect.objectContaining({
        pendingHrs: [
          expect.objectContaining({
            userId: 'hr-free',
            note: 'Tôi là HR mảng Tech của công ty',
          }),
        ],
      }),
    );
    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'lead-fpt' }),
    );
  });

  it('cancelJoinRequest withdraws caller pending request without disturbing others', async () => {
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-1',
        pendingHrs: [
          { userId: 'hr-1', name: 'HR 1' },
          { userId: 'hr-2', name: 'HR 2' },
        ],
      })),
      update: jest.fn(async () => undefined),
    };
    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
    }) as CompaniesService;

    const res = await svc.cancelJoinRequest('comp-1', makeHr('hr-1'));
    expect(res.message).toContain('Đã hủy yêu cầu');
    expect(companyRepo.update).toHaveBeenCalledWith('comp-1', {
      pendingHrs: [{ userId: 'hr-2', name: 'HR 2' }],
    });
  });

  it('approveHrRequest assigns company and cleans pending requests from other companies', async () => {
    const otherCompany = {
      _id: 'comp-other',
      pendingHrs: [
        { userId: 'hr-free', name: 'HR Free' },
        { userId: 'hr-stay', name: 'HR Stay' },
      ],
    };
    const otherQb: any = {
      where: jest.fn(() => otherQb),
      andWhere: jest.fn(() => otherQb),
      getMany: jest.fn(async () => [otherCompany]),
    };

    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-1',
        name: 'Viettel Solutions',
        isActive: true,
        createdBy: { _id: 'lead-1', email: 'lead-1@company.vn' },
        pendingHrs: [
          { userId: 'hr-free', name: 'HR Free', email: 'hr-free@company.vn' },
        ],
      })),
      update: jest.fn(async () => undefined),
      createQueryBuilder: jest.fn(() => otherQb),
    };
    const userRepo = {
      findOne: jest.fn(async () => ({
        _id: 'hr-free',
        role: Role.HR,
        isDeleted: false,
        company: null,
      })),
    };
    const usersService = {
      updateUserCompany: jest.fn(async () => undefined),
    };
    const notificationService = { create: jest.fn(async () => undefined) };

    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      userRepo,
      usersService,
      notificationService,
    }) as CompaniesService;

    await svc.approveHrRequest('comp-1', 'hr-free', makeHr('lead-1'));

    expect(usersService.updateUserCompany).toHaveBeenCalledWith('hr-free', {
      _id: 'comp-1',
      name: 'Viettel Solutions',
      isActive: true,
    });
    expect(companyRepo.update).toHaveBeenCalledWith('comp-1', {
      pendingHrs: [],
    });
    expect(companyRepo.update).toHaveBeenCalledWith('comp-other', {
      pendingHrs: [{ userId: 'hr-stay', name: 'HR Stay' }],
    });
  });

  it('transferLead validates Lead HR authority and target membership, updating company.createdBy', async () => {
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-1',
        name: 'Viettel Solutions',
        createdBy: { _id: 'lead-1', email: 'lead-1@company.vn' },
      })),
      update: jest.fn(async () => undefined),
    };
    const userRepo = {
      findOne: jest.fn(async ({ where }: any) => {
        if (where._id === 'member-1') {
          return {
            _id: 'member-1',
            name: 'Member One',
            email: 'member-1@company.vn',
            role: Role.HR,
            company: { _id: 'comp-1', name: 'Viettel Solutions' },
          };
        }
        return {
          _id: 'outsider',
          name: 'Outsider',
          email: 'outsider@other.vn',
          role: Role.HR,
          company: { _id: 'comp-2', name: 'Other' },
        };
      }),
    };
    const notificationService = { create: jest.fn(async () => undefined) };

    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      userRepo,
      notificationService,
    }) as CompaniesService;

    await expect(
      svc.transferLead('comp-1', 'member-1', makeHr('member-1')),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      svc.transferLead('comp-1', 'outsider', makeHr('lead-1')),
    ).rejects.toThrow(BadRequestException);

    const res = await svc.transferLead('comp-1', 'member-1', makeHr('lead-1'));
    expect(res.message).toContain('Member One');
    expect(companyRepo.update).toHaveBeenCalledWith(
      'comp-1',
      expect.objectContaining({
        createdBy: { _id: 'member-1', email: 'member-1@company.vn' },
      }),
    );
    expect(notificationService.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'member-1' }),
    );
  });

  it('findOne omits pendingHrs/createdBy/hrs and getCompanyHrs strips auth secrets & blocks outsiders', async () => {
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-1',
        name: 'Viettel Solutions',
        pendingHrs: [{ userId: 'u1', email: 'leak@hr.vn' }],
        createdBy: { _id: 'lead-1', email: 'lead@hr.vn' },
      })),
    };
    const jobQb: any = {
      where: jest.fn(() => jobQb),
      andWhere: jest.fn(() => jobQb),
      getCount: jest.fn(async () => 2),
    };
    const usersService = {
      findOneByEmail: jest
        .fn()
        .mockResolvedValueOnce({ _id: 'other', company: { _id: 'comp-2' } })
        .mockResolvedValueOnce({ _id: 'lead-1', company: { _id: 'comp-1' } }),
      findAllByCompanyId: jest.fn(async () => [
        {
          _id: 'lead-1',
          name: 'Lead',
          email: 'lead@hr.vn',
          password: 'hashed-password',
          refreshToken: 'rt',
          verificationToken: 'vt',
        },
      ]),
    };

    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      jobRepo: { createQueryBuilder: jest.fn(() => jobQb) },
      usersService,
    }) as CompaniesService;

    const detail = (await svc.findOne('comp-1')) as any;
    expect(detail.pendingHrs).toBeUndefined();
    expect(detail.createdBy).toBeUndefined();
    expect(detail.hrs).toBeUndefined();
    expect(detail.hr).toBeUndefined();
    expect(detail.jobCount).toBe(2);

    await expect(svc.getCompanyHrs('comp-1', makeHr('other'))).rejects.toThrow(
      ForbiddenException,
    );

    const hrs = await svc.getCompanyHrs('comp-1', makeHr('lead-1'));
    expect(hrs[0].isLead).toBe(true);
    expect(hrs[0].password).toBeUndefined();
    expect(hrs[0].refreshToken).toBeUndefined();
    expect(hrs[0].verificationToken).toBeUndefined();
  });

  it('throws NotFoundException when cancelling join request for unknown company', async () => {
    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo: { findOne: jest.fn(async () => null) },
    }) as CompaniesService;

    await expect(
      svc.cancelJoinRequest('missing-id', makeHr('hr-1')),
    ).rejects.toThrow(NotFoundException);
  });

  it('approveHrRequest grants active company HR Premium to newly joined HR member', async () => {
    const companyExpiry = new Date(Date.now() + 90 * 86400_000);
    const otherQb: any = {
      where: jest.fn(() => otherQb),
      andWhere: jest.fn(() => otherQb),
      getMany: jest.fn(async () => []),
    };
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-prem',
        name: 'Viettel Solutions',
        isActive: true,
        isPremium: true,
        premiumExpiresAt: companyExpiry,
        createdBy: { _id: 'lead-1', email: 'lead-1@company.vn' },
        pendingHrs: [
          { userId: 'hr-free', name: 'HR Free', email: 'hr@free.vn' },
        ],
      })),
      update: jest.fn(async () => undefined),
      createQueryBuilder: jest.fn(() => otherQb),
    };
    const userRepo = {
      findOne: jest.fn(async () => ({
        _id: 'hr-free',
        role: Role.HR,
        isDeleted: false,
        company: null,
      })),
      update: jest.fn(async () => undefined),
    };
    const usersService = {
      updateUserCompany: jest.fn(async () => undefined),
      isCompanyPremiumActive: jest.fn(() => true),
      resolveCompanyHrPackageId: jest.fn(async () => 'pkg-hr-annual'),
    };
    const notificationService = { create: jest.fn(async () => undefined) };

    const svc = Object.assign(Object.create(CompaniesService.prototype), {
      companyRepo,
      userRepo,
      usersService,
      notificationService,
    }) as CompaniesService;

    await svc.approveHrRequest('comp-prem', 'hr-free', makeHr('lead-1'));

    expect(userRepo.update).toHaveBeenCalledWith('hr-free', {
      isPremium: true,
      premiumPlan: PremiumPlan.HR_PREMIUM,
      premiumExpiresAt: companyExpiry,
      premiumPackageId: 'pkg-hr-annual',
    });
  });

  it('UsersService.leaveCompany & resolveEffectiveHrUser handle inheriting and revoking company HR Premium', async () => {
    const companyExpiry = new Date(Date.now() + 60 * 86400_000);
    const userUpdate = jest.fn(async () => undefined);
    const userQb: any = {
      select: jest.fn(() => userQb),
      where: jest.fn(() => userQb),
      andWhere: jest.fn(() => userQb),
      orderBy: jest.fn(() => userQb),
      getOne: jest.fn(async () => ({
        _id: 'lead-1',
        premiumPackageId: 'pkg-hr-1',
      })),
    };
    const userRepo = {
      findOne: jest.fn(async () => ({
        _id: 'hr-member',
        role: Role.HR,
        isDeleted: false,
        company: { _id: 'comp-prem', name: 'Viettel Solutions' },
      })),
      update: userUpdate,
      createQueryBuilder: jest.fn(() => userQb),
    };
    const companyRepo = {
      findOne: jest.fn(async () => ({
        _id: 'comp-prem',
        isPremium: true,
        premiumExpiresAt: companyExpiry,
        createdBy: { _id: 'lead-1', email: 'lead@viettel.vn' },
      })),
    };
    const usersService = new UsersService(
      userRepo as any,
      companyRepo as any,
      null as any,
      null as any,
      null as any,
    );

    const resolved = await usersService.resolveEffectiveHrUser({
      _id: 'hr-member',
      role: Role.HR,
      isPremium: false,
      premiumPlan: PremiumPlan.FREE,
      premiumExpiresAt: null,
      company: { _id: 'comp-prem', name: 'Viettel Solutions' },
    } as any);

    expect(resolved.isPremium).toBe(true);
    expect(resolved.premiumPlan).toBe(PremiumPlan.HR_PREMIUM);
    expect(resolved.premiumExpiresAt).toEqual(companyExpiry);
    expect(resolved.premiumPackageId).toBe('pkg-hr-1');

    await usersService.leaveCompany(makeHr('hr-member'));
    expect(userUpdate).toHaveBeenCalledWith(
      'hr-member',
      expect.objectContaining({
        company: null,
        isPremium: false,
        premiumPlan: PremiumPlan.FREE,
        premiumExpiresAt: null,
        premiumPackageId: null,
      }),
    );
  });

  it('PaymentsService requires company before HR purchase and extends whole company + all HR members cumulatively', async () => {
    const existingCompanyExpiry = new Date(Date.now() + 100 * 86400_000);
    const hrNoCo = {
      _id: 'hr-no-co',
      email: 'noco@hr.vn',
      role: Role.HR,
      company: null,
    };
    const hrBuyer = {
      _id: 'hr-buyer',
      email: 'buyer@hr.vn',
      role: Role.HR,
      isPremium: false,
      premiumPlan: PremiumPlan.FREE,
      premiumExpiresAt: null,
      company: { _id: 'comp-prem', name: 'Acme Tech' },
    };
    const companyRecord = {
      _id: 'comp-prem',
      name: 'Acme Tech',
      isPremium: true,
      premiumExpiresAt: existingCompanyExpiry,
    };
    const pendingOrder = {
      _id: 'ord-1',
      orderCode: 900123,
      userId: 'hr-buyer',
      amount: 500000,
      status: PaymentStatus.PENDING,
      durationDays: 30,
      planType: PremiumPlan.HR_PREMIUM,
      billingCycle: PaymentBillingCycle.MONTHLY,
      packageId: 'pkg-hr-m',
    };

    const userBulkSet = jest.fn().mockReturnThis();
    const userBulkQb: any = {
      update: jest.fn().mockReturnThis(),
      set: userBulkSet,
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn(async () => ({ affected: 2 })),
    };
    const orderTxQb: any = {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      execute: jest.fn(async () => ({ affected: 1 })),
    };

    const userRepo = {
      findOne: jest.fn(async ({ where }: any) =>
        where?._id === 'hr-no-co' ? hrNoCo : hrBuyer,
      ),
      update: jest.fn(async () => undefined),
      createQueryBuilder: jest.fn(() => userBulkQb),
    };
    const companyRepo = {
      findOne: jest.fn(async () => companyRecord),
      update: jest.fn(async () => undefined),
    };
    const pkgRepo = {
      find: jest.fn(async () => [
        {
          _id: 'pkg-hr-m',
          planType: PremiumPlan.HR_PREMIUM,
          durationDays: 30,
          price: 500000,
        },
      ]),
    };

    const txManager = {
      getRepository: jest.fn((entity: any) => {
        if (entity === PaymentOrder)
          return { createQueryBuilder: () => orderTxQb };
        if (entity === User) return userRepo;
        if (entity === Company) return companyRepo;
        if (entity === PremiumPackage) return pkgRepo;
        return {};
      }),
    };

    const paymentsService = new PaymentsService(
      { findOne: jest.fn(async () => pendingOrder) } as any,
      userRepo as any,
      pkgRepo as any,
      companyRepo as any,
      {} as any,
      { deleteValue: jest.fn(async () => undefined) } as any,
      { emitPaymentStatusChanged: jest.fn() } as any,
      { get: jest.fn((_k: string, f?: any) => f ?? '') } as any,
      { transaction: jest.fn(async (cb) => cb(txManager)) } as any,
      { add: jest.fn(async () => undefined) } as any,
    );

    // 1. Block HR without company from creating HR_PREMIUM payment order
    await expect(
      paymentsService.createPaymentOrder('hr-no-co', {
        packageId: '11111111-1111-4111-8111-111111111111',
        planType: PremiumPlan.HR_PREMIUM,
        billingCycle: PaymentBillingCycle.MONTHLY,
      }),
    ).rejects.toThrow(BadRequestException);

    // 2. Settling an HR_PREMIUM payment extends company existing expiry (100d + 30d = 130d) and syncs all HRs in company
    await paymentsService.handleWebhook({
      code: '00',
      data: { orderCode: 900123, amount: 500000 },
    });

    const expectedExpiry = new Date(
      existingCompanyExpiry.getTime() + 30 * 86400_000,
    );
    expect(companyRepo.update).toHaveBeenCalledWith(
      'comp-prem',
      expect.objectContaining({
        isPremium: true,
        premiumExpiresAt: expectedExpiry,
      }),
    );
    expect(userBulkSet).toHaveBeenCalledWith(
      expect.objectContaining({
        isPremium: true,
        premiumPlan: PremiumPlan.HR_PREMIUM,
        premiumExpiresAt: expectedExpiry,
        premiumPackageId: 'pkg-hr-m',
      }),
    );
  });
});
