import { EntityManager } from 'typeorm';
import {
  SEED_CAREER_PROFILES,
  SEED_COMPANIES,
  SEED_JOBS,
  SEED_ONLINE_CVS,
  SEED_PACKAGES,
  SEED_SKILLS,
  SEED_USERS,
  formatSeedJobDescription,
} from '../../src/scripts/seed-production.data';
import { seedProductionDatabase } from '../../src/scripts/seed-production';
import {
  PremiumPackage,
} from '../../src/payments/entities/premium-package.entity';
import { PaymentBillingCycle } from '../../src/payments/entities/payment-order.entity';
import { Company } from '../../src/companies/entities/company.entity';
import { User, PremiumPlan } from '../../src/users/entities/user.entity';
import { Skill } from '../../src/skills/entities/skill.entity';
import { Job } from '../../src/jobs/entities/job.entity';
import { OnlineCV } from '../../src/online-cvs/entities/online-cv.entity';
import { CandidateCareerProfile } from '../../src/candidate-career-profile/entities/candidate-career-profile.entity';
import { JobIndexOutbox } from '../../src/job-indexing/entities/job-index-outbox.entity';
import { Role } from '../../src/decorator/customize';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateCandidateCareerProfileDto } from '../../src/candidate-career-profile/dto/update-candidate-career-profile.dto';

function norm(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function createInMemoryManager() {
  const stores = new Map<any, any[]>([
    [PremiumPackage, []],
    [Company, []],
    [User, []],
    [Skill, []],
    [Job, []],
    [OnlineCV, []],
    [CandidateCareerProfile, []],
    [JobIndexOutbox, []],
  ]);

  const evalClause = (
    row: Record<string, any>,
    clause: string,
    params: Record<string, any>,
  ): boolean => {
    if (clause === 'LOWER(TRIM(c.name)) = :name') {
      return norm(row.name) === norm(params.name);
    }
    if (clause === 'LOWER(TRIM(c.taxCode)) = :taxCode') {
      return norm(row.taxCode) === norm(params.taxCode);
    }
    if (clause === 'LOWER(TRIM(u.email)) = :email') {
      return norm(row.email) === norm(params.email);
    }
    if (clause === 'LOWER(TRIM(s.name)) = :name') {
      return norm(row.name) === norm(params.name);
    }
    if (clause === "j.company->>'_id' = :companyId") {
      return row.company?._id === params.companyId;
    }
    if (clause === 'LOWER(TRIM(j.name)) = :name') {
      return norm(row.name) === norm(params.name);
    }
    if (clause === 'j.isDeleted = :isDeleted') {
      return Boolean(row.isDeleted) === Boolean(params.isDeleted);
    }
    if (clause === 'cv.userId = :userId') {
      return row.userId === params.userId;
    }
    if (clause === 'LOWER(TRIM(cv.title)) = :title') {
      return norm(row.title) === norm(params.title);
    }
    if (clause === 'cv.isDeleted = :isDeleted') {
      return Boolean(row.isDeleted) === Boolean(params.isDeleted);
    }
    throw new Error(`Unsupported query builder clause in test mock: ${clause}`);
  };

  const repoFor = (EntityClass: any) => {
    const rows = stores.get(EntityClass)!;
    return {
      findOne: jest.fn(async ({ where }: { where: Record<string, any> }) => {
        return (
          rows.find((row) =>
            Object.entries(where).every(([k, v]) => row[k] === v),
          ) ?? null
        );
      }),
      createQueryBuilder: jest.fn(() => {
        const clauses: { clause: string; params: Record<string, any> }[] = [];
        let includeDeleted = false;
        const qb = {
          withDeleted() {
            includeDeleted = true;
            return qb;
          },
          where(clause: string, params: Record<string, any>) {
            clauses.push({ clause, params });
            return qb;
          },
          andWhere(clause: string, params: Record<string, any>) {
            clauses.push({ clause, params });
            return qb;
          },
          async getOne() {
            return (
              rows.find((row) => {
                if (!includeDeleted && row.deletedAt) return false;
                return clauses.every(({ clause, params }) =>
                  evalClause(row, clause, params),
                );
              }) ?? null
            );
          },
        };
        return qb;
      }),
      create: jest.fn((data: any) => {
        const instance = new EntityClass();
        Object.assign(instance, data);
        return instance;
      }),
      save: jest.fn(async (entityOrList: any) => {
        const list = Array.isArray(entityOrList) ? entityOrList : [entityOrList];
        for (const entity of list) {
          const existingIndex = rows.findIndex(
            (row) => row._id && entity._id && row._id === entity._id,
          );
          if (existingIndex >= 0) {
            rows[existingIndex] = entity;
          } else {
            if (!entity._id) {
              entity._id = `gen-${rows.length + 1}`;
            }
            rows.push(entity);
          }
        }
        return entityOrList;
      }),
    };
  };

  const repos = new Map<any, ReturnType<typeof repoFor>>();
  for (const EntityClass of stores.keys()) {
    repos.set(EntityClass, repoFor(EntityClass));
  }

  const manager = {
    getRepository: jest.fn((EntityClass: any) => repos.get(EntityClass)),
  } as unknown as EntityManager;

  return { manager, stores };
}

describe('seed-production dataset & idempotency', () => {
  it('defines 52 unique companies, 1040 unique jobs (~20 per company), and 20+ candidates across all industries', () => {
    expect(SEED_COMPANIES).toHaveLength(52);
    expect(new Set(SEED_COMPANIES.map((c) => c._id)).size).toBe(52);
    expect(new Set(SEED_COMPANIES.map((c) => c.name)).size).toBe(52);
    expect(new Set(SEED_COMPANIES.map((c) => c.taxCode)).size).toBe(52);

    for (const company of SEED_COMPANIES) {
      expect(company.description.split('\n\n').length).toBeGreaterThanOrEqual(2);
      expect(typeof company.lat).toBe('number');
      expect(typeof company.lon).toBe('number');
    }

    expect(SEED_JOBS).toHaveLength(1040);
    expect(new Set(SEED_JOBS.map((j) => j._id)).size).toBe(1040);

    for (const company of SEED_COMPANIES) {
      const count = SEED_JOBS.filter((j) => j.companyId === company._id).length;
      expect(count).toBe(20);
    }

    // Master Skills dictionary consistency: unique uppercase names covering every job skill & valid job levels
    expect(SEED_SKILLS.length).toBeGreaterThanOrEqual(250);
    expect(new Set(SEED_SKILLS.map((s) => s.trim().toUpperCase())).size).toBe(
      SEED_SKILLS.length,
    );
    const skillSet = new Set(SEED_SKILLS);
    for (const job of SEED_JOBS) {
      expect(job.level).not.toBe('MID');
      for (const s of job.skills) {
        expect(skillSet.has(s.trim().toUpperCase())).toBe(true);
      }
    }

    const allCategories = new Set(SEED_JOBS.flatMap((j) => j.categories));
    for (const expectedCategory of [
      'Bảo hiểm',
      'Tài chính & Kế toán',
      'Ngân hàng',
      'An toàn & Bảo hộ lao động',
      'Sản xuất & Công nghiệp',
      'Nhân sự & Hành chính',
      'Kỹ thuật & Xây dựng',
      'Kinh doanh & Bán hàng',
      'Marketing & Truyền thông',
      'Y tế & Sức khỏe',
      'Thiết kế & Sáng tạo',
    ]) {
      expect(allCategories.has(expectedCategory)).toBe(true);
    }

    expect(SEED_PACKAGES).toHaveLength(7);
    expect(SEED_USERS.filter((u) => u.role === Role.ADMIN)).toHaveLength(1);
    expect(
      SEED_USERS.filter((u) => u.role === Role.HR && u.isPremium).length,
    ).toBeGreaterThanOrEqual(15);
    expect(
      SEED_USERS.filter((u) => u.role === Role.HR && !u.isPremium).length,
    ).toBeGreaterThanOrEqual(15);
    expect(SEED_USERS.filter((u) => u.role === Role.HR)).toHaveLength(52);
    expect(SEED_USERS.filter((u) => u.role === Role.USER)).toHaveLength(26);
    expect(
      SEED_USERS.some((u) => u.role === Role.USER && !u.isVerified),
    ).toBe(true);

    expect(SEED_ONLINE_CVS).toHaveLength(24);
    expect(SEED_ONLINE_CVS.some((cv) => cv.templateType === 'template1')).toBe(
      true,
    );
    expect(SEED_ONLINE_CVS.some((cv) => cv.templateType === 'template2')).toBe(
      true,
    );

    expect(SEED_CAREER_PROFILES).toHaveLength(1);
    const pro1Profile = SEED_CAREER_PROFILES[0];
    expect(pro1Profile.userId).toBe('10000000-0000-4000-8000-000000000031');
    expect(pro1Profile.contact.link).toMatch(/^https:\/\//);
    for (const exp of pro1Profile.experience) {
      expect(exp.startDate).toMatch(/^\d{4}-\d{2}$/);
      if (exp.endDate !== null) expect(exp.endDate).toMatch(/^\d{4}-\d{2}$/);
    }
    for (const edu of pro1Profile.education) {
      expect(edu.startDate).toMatch(/^\d{4}-\d{2}$/);
      if (edu.endDate !== null) expect(edu.endDate).toMatch(/^\d{4}-\d{2}$/);
    }
    for (const proj of pro1Profile.projects) {
      expect(proj.startDate).toMatch(/^\d{4}-\d{2}$/);
      if (proj.endDate !== null) expect(proj.endDate).toMatch(/^\d{4}-\d{2}$/);
      expect(proj.technologies.length).toBeGreaterThan(0);
    }
    for (const cert of pro1Profile.certificates) {
      if (cert.date !== null) expect(cert.date).toMatch(/^\d{4}-\d{2}$/);
    }
    for (const act of pro1Profile.activities) {
      expect(act.startDate).toMatch(/^\d{4}-\d{2}$/);
      if (act.endDate !== null) expect(act.endDate).toMatch(/^\d{4}-\d{2}$/);
    }
    for (const award of pro1Profile.awards) {
      if (award.date !== null) expect(award.date).toMatch(/^\d{4}-\d{2}$/);
    }
  });

  it('produces valid career profile DTO payloads compatible with UI inputs', async () => {
    const profileSpec = SEED_CAREER_PROFILES[0];
    const dto = plainToInstance(UpdateCandidateCareerProfileDto, {
      contentVersion: 0,
      fullName: profileSpec.contact.fullName,
      email: 'candidate.pro1@talentpulse.vn',
      phone: profileSpec.contact.phone ?? undefined,
      link: profileSpec.contact.link ?? undefined,
      address: profileSpec.contact.address ?? undefined,
      headline: profileSpec.headline,
      careerObjective: profileSpec.objective,
      experience: profileSpec.experience.map((e) => ({
        companyName: e.companyName ?? undefined,
        position: e.position ?? undefined,
        startDate: e.startDate ?? undefined,
        endDate: e.endDate ?? undefined,
        description: e.description ?? undefined,
      })),
      education: profileSpec.education.map((e) => ({
        schoolName: e.schoolName ?? undefined,
        degree: e.degree ?? undefined,
        major: e.major ?? undefined,
        startDate: e.startDate ?? undefined,
        endDate: e.endDate ?? undefined,
        description: e.description ?? undefined,
      })),
      projects: profileSpec.projects.map((p) => ({
        projectName: p.projectName ?? undefined,
        role: p.role ?? undefined,
        startDate: p.startDate ?? undefined,
        endDate: p.endDate ?? undefined,
        description: p.description ?? undefined,
        technologies: p.technologies.join(', '),
      })),
      certificates: profileSpec.certificates.map((c) => ({
        name: c.name ?? undefined,
        issuer: c.issuer ?? undefined,
        date: c.date ?? undefined,
        credentialUrl: c.credentialUrl ?? undefined,
      })),
      skills: profileSpec.skills.map((s) => ({
        name: s.name ?? undefined,
        level: s.level ?? undefined,
        description: s.description ?? undefined,
      })),
      activities: profileSpec.activities.map((a) => ({
        organizationName: a.organizationName ?? undefined,
        position: a.position ?? undefined,
        startDate: a.startDate ?? undefined,
        endDate: a.endDate ?? undefined,
        description: a.description ?? undefined,
      })),
      awards: profileSpec.awards.map((a) => ({
        name: a.name ?? undefined,
        issuer: a.issuer ?? undefined,
        date: a.date ?? undefined,
        description: a.description ?? undefined,
      })),
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('formats job descriptions using all required Vietnamese sections', () => {
    const sample = SEED_JOBS[0];
    const company = SEED_COMPANIES.find((c) => c._id === sample.companyId)!;
    const text = formatSeedJobDescription(sample, company, '20/06/2027');

    for (const section of [
      'Mô tả công việc',
      'Yêu cầu ứng viên',
      'Kiến thức ngành',
      'Kỹ năng cần có',
      'Quyền lợi ứng viên',
      'Quyền lợi bổ sung',
      'Địa điểm và thời gian',
      'Cách thức ứng tuyển',
      '20/06/2027',
    ]) {
      expect(text).toContain(section);
    }

    const nonItJob = SEED_JOBS.find(
      (j) => j._id === '30000000-0000-4000-8000-210000000001',
    )!;
    const nonItCompany = SEED_COMPANIES.find(
      (c) => c._id === nonItJob.companyId,
    )!;
    const nonItText = formatSeedJobDescription(
      nonItJob,
      nonItCompany,
      '20/06/2027',
    );
    expect(nonItText).toContain(nonItJob.summaryPoints[0]);
    expect(nonItText).toContain('Bảo hiểm phi nhân thọ');
    expect(nonItText).not.toContain('Java/Spring Boot');

    const safetyJob = SEED_JOBS.find((j) =>
      j.categories.includes('An toàn & Bảo hộ lao động'),
    )!;
    const safetyCompany = SEED_COMPANIES.find(
      (c) => c._id === safetyJob.companyId,
    )!;
    const safetyText = formatSeedJobDescription(
      safetyJob,
      safetyCompany,
      '20/06/2027',
    );
    expect(safetyText).toContain(safetyJob.summaryPoints[0]);
    expect(safetyText).not.toContain('Java/Spring Boot');
  });

  it('seeds all tables once and is strictly idempotent on repeat runs without overwriting edits', async () => {
    const { manager, stores } = createInMemoryManager();
    const fixedNow = new Date('2026-12-20T00:00:00.000Z');

    const first = await seedProductionDatabase(manager, {
      adminPassword: 'AdminStrongPassword!1',
      demoPassword: 'DemoStrongPassword!1',
      now: fixedNow,
      representationVersion: 'demo-v1',
    });

    expect(first.packagesCreated).toBe(7);
    expect(first.companiesCreated).toBe(52);
    expect(first.usersCreated).toBe(79);
    expect(first.skillsCreated).toBe(SEED_SKILLS.length);
    expect(first.jobsCreated).toBe(1040);
    expect(first.onlineCvsCreated).toBe(24);
    expect(first.careerProfilesCreated).toBe(1);
    expect(first.outboxQueued).toBe(1040);

    const admin = stores.get(User)![0];
    admin.password = 'custom-existing-hash';
    const company0 = stores.get(Company)![0];
    company0.description = 'Edited by operator';
    const profile0 = stores.get(CandidateCareerProfile)![0];
    profile0.headline = 'Edited by candidate';

    const second = await seedProductionDatabase(manager, {
      adminPassword: 'NewAdminPassword!2',
      demoPassword: 'NewDemoPassword!2',
      now: fixedNow,
      representationVersion: 'demo-v1',
    });

    expect(second.packagesCreated).toBe(0);
    expect(second.packagesReused).toBe(7);
    expect(second.companiesCreated).toBe(0);
    expect(second.companiesReused).toBe(52);
    expect(second.usersCreated).toBe(0);
    expect(second.usersReused).toBe(79);
    expect(second.skillsCreated).toBe(0);
    expect(second.skillsReused).toBe(SEED_SKILLS.length);
    expect(second.jobsCreated).toBe(0);
    expect(second.jobsReused).toBe(1040);
    expect(second.onlineCvsCreated).toBe(0);
    expect(second.onlineCvsReused).toBe(24);
    expect(second.careerProfilesCreated).toBe(0);
    expect(second.careerProfilesReused).toBe(1);
    expect(second.outboxQueued).toBe(0);

    expect(stores.get(User)![0].password).toBe('custom-existing-hash');
    expect(stores.get(Company)![0].description).toBe('Edited by operator');
    expect(stores.get(CandidateCareerProfile)![0].headline).toBe(
      'Edited by candidate',
    );
    expect(profile0.userId).toBe('10000000-0000-4000-8000-000000000031');
    expect(profile0.contact.email).toBe('candidate.pro1@talentpulse.vn');
  });

  it('reuses existing prod records matched by natural keys with different UUIDs/codes', async () => {
    const { manager, stores } = createInMemoryManager();
    const fixedNow = new Date('2026-12-20T00:00:00.000Z');

    // Existing prod package in HR_ANNUAL slot with a custom code
    stores.get(PremiumPackage)!.push({
      _id: 'prod-pkg-hr-year',
      code: 'HR_YEAR_2026',
      planType: PremiumPlan.HR_PREMIUM,
      billingCycle: PaymentBillingCycle.ANNUAL,
      name: 'Gói HR Năm Production',
      price: 2999000,
      isActive: true,
      isDeleted: false,
    });

    // Existing company matched by normalized name (different UUID)
    stores.get(Company)!.push({
      _id: 'prod-comp-viettel',
      name: '  viettel solutions  ',
      taxCode: 'DIFFERENT-TAX',
      description: 'Prod Viettel description',
      address: 'Hà Nội',
      lat: 21.03,
      lon: 105.77,
      isActive: true,
      isDeleted: false,
    });

    // Existing company matched by taxCode (different UUID & name)
    stores.get(Company)!.push({
      _id: 'prod-comp-fpt',
      name: 'FPT Software Custom Name',
      taxCode: '0101248141',
      description: 'Prod FPT description',
      address: 'Hà Nội',
      lat: 21.02,
      lon: 105.78,
      isActive: true,
      isDeleted: false,
    });

    // Existing admin matched by normalized email (different UUID)
    stores.get(User)!.push({
      _id: 'prod-admin-id',
      email: '  ADMIN@TALENTPULSE.VN ',
      password: 'prod-admin-secret-hash',
      role: Role.ADMIN,
      isDeleted: false,
    });

    // Existing candidate matched by normalized email with an existing primary CV
    stores.get(User)!.push({
      _id: 'prod-cand-pro1',
      email: 'candidate.pro1@talentpulse.vn',
      password: 'prod-cand-password',
      role: Role.USER,
      isDeleted: false,
    });
    stores.get(OnlineCV)!.push({
      _id: 'prod-cv-primary',
      userId: 'prod-cand-pro1',
      title: 'CV Chính Của Người Dùng',
      isPrimary: true,
      isDeleted: false,
    });
    stores.get(CandidateCareerProfile)!.push({
      _id: 'prod-profile-pro1',
      userId: 'prod-cand-pro1',
      headline: 'Hồ sơ hiện có trên prod',
      contentVersion: 2,
    });

    // Existing job under reused prod Viettel company with matching normalized title
    stores.get(Job)!.push({
      _id: 'prod-job-viettel-java',
      name: '  senior backend developer (java / spring boot)  ',
      company: { _id: 'prod-comp-viettel', name: 'viettel solutions' },
      isActive: true,
      isDeleted: false,
    });

    // Existing skills in prod (e.g. JAVA, PYTHON) must be reused case-insensitively
    stores.get(Skill)!.push(
      { _id: 'prod-skill-java', name: 'java', isDeleted: false },
      { _id: 'prod-skill-python', name: 'PYTHON', isDeleted: false },
    );

    const summary = await seedProductionDatabase(manager, {
      adminPassword: 'AdminStrongPassword!1',
      demoPassword: 'DemoStrongPassword!1',
      now: fixedNow,
      representationVersion: 'demo-v1',
    });

    expect(summary.packagesReused).toBe(1);
    expect(summary.packagesCreated).toBe(6);
    expect(summary.companiesReused).toBe(2);
    expect(summary.companiesCreated).toBe(50);
    expect(summary.usersReused).toBe(2);
    expect(summary.usersCreated).toBe(77);
    expect(summary.skillsReused).toBe(2);
    expect(summary.skillsCreated).toBe(SEED_SKILLS.length - 2);
    expect(summary.jobsReused).toBe(1);
    expect(summary.jobsCreated).toBe(1039);
    expect(summary.careerProfilesReused).toBe(1);
    expect(summary.careerProfilesCreated).toBe(0);

    // HR Viettel account should link to the reused prod package and reused prod company
    const hrViettel = stores
      .get(User)!
      .find((u) => u.email === 'hr.viettel@talentpulse.vn');
    expect(hrViettel.premiumPackageId).toBe('prod-pkg-hr-year');
    expect(hrViettel.company._id).toBe('prod-comp-viettel');

    // Admin password must stay intact
    const admin = stores.get(User)!.find((u) => u._id === 'prod-admin-id');
    expect(admin.password).toBe('prod-admin-secret-hash');

    // New seeded CV for prod-cand-pro1 must NOT hijack isPrimary
    const seededCvForPro1 = stores
      .get(OnlineCV)!
      .find((cv) => cv._id === '40000000-0000-4000-8000-000000000001');
    expect(seededCvForPro1.userId).toBe('prod-cand-pro1');
    expect(seededCvForPro1.isPrimary).toBe(false);

    // Existing prod career profile for prod-cand-pro1 must stay intact
    const existingProfile = stores
      .get(CandidateCareerProfile)!
      .find((p) => p._id === 'prod-profile-pro1');
    expect(existingProfile.headline).toBe('Hồ sơ hiện có trên prod');
  });
});
