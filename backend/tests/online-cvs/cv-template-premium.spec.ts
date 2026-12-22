import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateOnlineCVDto } from '../../src/online-cvs/dto/update-online-cv.dto';
import {
  ACTIVE_CV_TEMPLATE_IDS,
  getActiveCvTemplates,
  getDefaultFreeCvTemplate,
  isPremiumCvTemplate,
  isValidActiveCvTemplate,
  resolveAiTemplateType,
} from '../../src/online-cvs/cv-template.registry';
import { OnlineCVsController } from '../../src/online-cvs/online-cvs.controller';
import { OnlineCVsService } from '../../src/online-cvs/online-cvs.service';
import { OnlineCvGenerationMode } from '../../src/online-cvs/entities/online-cv.entity';
import { generateCvHtml } from '../../src/online-cvs/online-cv-template.utils';
import { Role } from '../../src/decorator/customize';

describe('CV template registry', () => {
  it('returns active templates with a valid default free template', () => {
    const active = getActiveCvTemplates();
    const defaultTpl = getDefaultFreeCvTemplate();

    expect(active.length).toBeGreaterThanOrEqual(3);
    expect(ACTIVE_CV_TEMPLATE_IDS).toContain('template1');
    expect(ACTIVE_CV_TEMPLATE_IDS).toContain('template2');
    expect(ACTIVE_CV_TEMPLATE_IDS).toContain('template3');
    expect(defaultTpl.accessTier).toBe('FREE');
    expect(defaultTpl.isDefault).toBe(true);
    expect(defaultTpl.id).toBe('template1');
  });

  it('classifies template access tiers and validates unknown IDs', () => {
    expect(isValidActiveCvTemplate('template1')).toBe(true);
    expect(isValidActiveCvTemplate('template2')).toBe(true);
    expect(isValidActiveCvTemplate('template3')).toBe(true);
    expect(isValidActiveCvTemplate('unknown-template')).toBe(false);

    expect(isPremiumCvTemplate('template1')).toBe(false);
    expect(isPremiumCvTemplate('template2')).toBe(true);
    expect(isPremiumCvTemplate('template3')).toBe(false);
    expect(isPremiumCvTemplate('unknown-template')).toBe(false);
  });

  it('maps template IDs to AI service template types with safe fallback', () => {
    expect(resolveAiTemplateType('template1')).toBe('template1');
    expect(resolveAiTemplateType('template2')).toBe('template2');
    expect(resolveAiTemplateType('template3')).toBe('template1');
    expect(resolveAiTemplateType('unknown-template')).toBe('template1');
  });

  it('renders template3 Handlebars fallback HTML with structured executive rows', () => {
    const html = generateCvHtml({
      templateType: 'template3',
      fullName: 'Lê Quang Dũng',
      position: 'Business Development Executive',
      phone: '0123456789',
      email: 'dung@example.com',
      link: 'linkedin.com/in/dung',
      address: 'Hoàng Mai, Hà Nội',
      careerObjective: 'Phát triển thị trường B2B.',
      education: [
        {
          schoolName: 'Đại học Ngoại Thương',
          major: 'Quản trị Kinh doanh',
          startDate: '2016',
          endDate: '2020',
          description: 'GPA 3.7/4.0',
        },
      ],
      workExperience: [
        {
          companyName: 'Công ty TNHH ABC',
          position: 'Business Development Executive',
          startDate: '03/2022',
          endDate: '02/2025',
          description: 'Tăng 15% doanh thu.',
        },
      ],
      skills: [{ name: 'Kỹ năng cứng', description: 'Nghiên cứu thị trường' }],
      activities: [],
      projects: [],
      certificates: [{ name: 'Sales Enablement', date: '2024', issuer: 'HubSpot' }],
      awards: [{ name: 'Top 3 Nhân viên xuất sắc', date: '2024' }],
    } as any);

    expect(html).toContain('Lê Quang Dũng');
    expect(html).toContain('Business Development Executive');
    expect(html).toContain('Công ty TNHH ABC');
    expect(html).toContain('Sales Enablement');
    expect(html).toContain('Top 3 Nhân viên xuất sắc');
  });

  it('exposes active templates via controller getTemplates()', () => {
    const service = {
      getAvailableTemplates: jest.fn().mockReturnValue(getActiveCvTemplates()),
    } as unknown as OnlineCVsService;
    const controller = new OnlineCVsController(service);

    const templates = controller.getTemplates();
    expect(service.getAvailableTemplates).toHaveBeenCalledTimes(1);
    expect(templates.map((t) => t.id)).toEqual(ACTIVE_CV_TEMPLATE_IDS);
  });
});

describe('OnlineCVsService premium enforcement', () => {
  const freeUser = {
    _id: '11111111-1111-4111-8111-111111111111',
    email: 'free@example.com',
    name: 'Free Candidate',
    role: Role.USER,
    isPremium: false,
  } as any;

  const adminUser = {
    _id: '22222222-2222-4222-8222-222222222222',
    email: 'admin@example.com',
    name: 'Admin',
    role: Role.ADMIN,
    isPremium: false,
  } as any;

  function buildService(isPremium: boolean, cvOverride: Record<string, any> = {}) {
    const cv = {
      _id: '33333333-3333-4333-8333-333333333333',
      userId: freeUser._id,
      templateType: 'template1',
      contentVersion: 1,
      generationMode: OnlineCvGenerationMode.MANUAL,
      isDeleted: false,
      ...cvOverride,
    };
    const userRepo = {
      findOne: jest.fn().mockResolvedValue({ ...freeUser, isPremium }),
    };
    const onlineCVRepo = {
      findOne: jest.fn().mockResolvedValue(cv),
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
      create: jest.fn((data) => ({ _id: cv._id, ...data })),
      save: jest.fn(async (data) => data),
    };
    const service = Object.assign(Object.create(OnlineCVsService.prototype), {
      userRepo,
      onlineCVRepo,
      usersService: {
        isCandidatePremium: jest.fn().mockReturnValue(isPremium),
        getUserMaxCvLimit: jest.fn().mockReturnValue(isPremium ? 9999 : 3),
      },
      aiCvConsentsService: {
        hasValidConsent: jest.fn().mockResolvedValue(true),
        lockScope: jest.fn().mockResolvedValue(undefined),
      },
      configService: { get: jest.fn() },
      careerProfileService: {
        requireMine: jest.fn().mockResolvedValue({ _id: 'profile-1', userId: freeUser._id }),
      },
      findOne: jest.fn().mockResolvedValue(cv),
      pdfService: {
        isAvailable: jest.fn().mockReturnValue(true),
        export: jest.fn().mockResolvedValue({ pdfUrl: 'https://example.com/cv.pdf' }),
      },
      redisService: { deleteValue: jest.fn().mockResolvedValue(undefined) },
    }) as OnlineCVsService;

    return { service, onlineCVRepo, userRepo };
  }

  it('rejects non-premium AI generation on template1 (sync & career profile)', async () => {
    const { service } = buildService(false, { templateType: 'template1' });

    await expect(
      service.generate('33333333-3333-4333-8333-333333333333', {}, freeUser),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.generateFromCareerProfile(
        { templateType: 'template1' },
        freeUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects non-premium async generation prerequisites on template1', async () => {
    const { service } = buildService(false, { templateType: 'template1' });

    await expect(
      (service as any).assertGenerationPrerequisites(freeUser, 'template1'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows ADMIN through generation prerequisites check', async () => {
    const { service, userRepo } = buildService(true, { templateType: 'template2' });
    userRepo.findOne.mockResolvedValueOnce(adminUser);

    await expect(
      (service as any).assertGenerationPrerequisites(adminUser, 'template2'),
    ).resolves.toBeDefined();
  });

  it('rejects create/update with premium or invalid template for non-premium user', async () => {
    const { service } = buildService(false);

    await expect(
      service.create({ templateType: 'template2' } as any, freeUser),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.create({ templateType: 'non-existent' } as any, freeUser),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.update(
        '33333333-3333-4333-8333-333333333333',
        { templateType: 'template2', expectedContentVersion: 1 } as any,
        freeUser,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.update(
        '33333333-3333-4333-8333-333333333333',
        { templateType: 'non-existent', expectedContentVersion: 1 } as any,
        freeUser,
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('allows non-premium candidate to create and export template3 without Premium', async () => {
    const { service, onlineCVRepo } = buildService(false, {
      templateType: 'template3',
    });

    const created = await service.create(
      { templateType: 'template3', fullName: 'Free Candidate' } as any,
      freeUser,
    );
    expect(created.templateType).toBe('template3');
    expect(onlineCVRepo.save).toHaveBeenCalled();

    const exported = await service.exportToPdf(
      '33333333-3333-4333-8333-333333333333',
      freeUser,
    );
    expect(exported).toEqual({ pdfUrl: 'https://example.com/cv.pdf' });
  });

  it('rejects PDF export of a saved premium template when user is no longer premium', async () => {
    const { service } = buildService(false, { templateType: 'template2' });

    await expect(
      service.exportToPdf(
        '33333333-3333-4333-8333-333333333333',
        freeUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('accepts certificate issuer/credentialUrl and award issuer/description in UpdateOnlineCVDto', async () => {
    const dto = plainToInstance(UpdateOnlineCVDto, {
      expectedContentVersion: 1,
      certificates: [
        {
          name: 'AWS Certified Solutions Architect',
          issuer: 'Amazon Web Services',
          date: '2024',
          credentialUrl: 'https://aws.amazon.com/verify/123',
        },
      ],
      awards: [
        {
          name: 'Top Performer',
          issuer: 'Company',
          date: '2024',
          description: 'Annual excellence award',
        },
      ],
    });

    const errors = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    expect(errors).toEqual([]);
  });
});
