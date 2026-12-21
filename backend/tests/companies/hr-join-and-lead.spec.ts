import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { CompaniesService } from 'src/companies/companies.service';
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
});
