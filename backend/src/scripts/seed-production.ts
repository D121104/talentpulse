import 'reflect-metadata';
import 'dotenv/config';
import { resolve } from 'path';
import * as bcrypt from 'bcryptjs';
import { register } from 'tsconfig-paths';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { createDataSourceOptions } from '../database/data-source-options';
import { configurePostgresUtcParsers } from '../database/pg-type-parsers';
import { Company } from '../companies/entities/company.entity';
import { Job } from '../jobs/entities/job.entity';
import { Skill } from '../skills/entities/skill.entity';
import { User } from '../users/entities/user.entity';
import { PremiumPackage } from '../payments/entities/premium-package.entity';
import {
  OnlineCV,
  OnlineCvGenerationMode,
} from '../online-cvs/entities/online-cv.entity';
import { CandidateCareerProfile } from '../candidate-career-profile/entities/candidate-career-profile.entity';
import { JobIndexOutbox } from '../job-indexing/entities/job-index-outbox.entity';
import { resolveJobIndexRepresentationVersion } from '../job-indexing/job-indexing.constants';
import { getJobIndexSourceVersion } from '../job-indexing/job-indexing.normalization';
import {
  ElasticsearchService,
  TALENTPULSE_JOBS_INDEX,
} from '../elasticsearch/elasticsearch.service';
import {
  SEED_CAREER_PROFILES,
  SEED_COMPANIES,
  SEED_JOBS,
  SEED_ONLINE_CVS,
  SEED_PACKAGES,
  SEED_SKILLS,
  SEED_USERS,
  formatSeedJobDescription,
} from './seed-production.data';

export interface SeedExecutionOptions {
  adminPassword: string;
  demoPassword: string;
  now?: Date;
  representationVersion?: string;
}

export interface SeedExecutionSummary {
  packagesCreated: number;
  packagesReused: number;
  companiesCreated: number;
  companiesReused: number;
  usersCreated: number;
  usersReused: number;
  skillsCreated: number;
  skillsReused: number;
  jobsCreated: number;
  jobsReused: number;
  onlineCvsCreated: number;
  onlineCvsReused: number;
  careerProfilesCreated: number;
  careerProfilesReused: number;
  outboxQueued: number;
  seededJobIds: string[];
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase();
}

const DEFAULT_SEED_PASSWORD = 'test123456';

function resolveSeedPassword(name: string): string {
  const value = process.env[name]?.trim();
  if (value) return value;
  process.stderr.write(
    `Warning: ${name} is not set; using default demo password for newly created seed accounts only.\n`,
  );
  return DEFAULT_SEED_PASSWORD;
}

function formatDateVi(date: Date): string {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export async function seedProductionDatabase(
  manager: EntityManager,
  options: SeedExecutionOptions,
): Promise<SeedExecutionSummary> {
  const now = options.now ?? new Date();
  const oneYearLater = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  const jobStartDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const jobEndDate = new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000);
  const deadlineText = formatDateVi(jobEndDate);
  const representationVersion = resolveJobIndexRepresentationVersion(
    options.representationVersion ?? process.env.JOB_INDEX_REPRESENTATION_VERSION,
  );

  const packageRepo = manager.getRepository(PremiumPackage);
  const companyRepo = manager.getRepository(Company);
  const userRepo = manager.getRepository(User);
  const skillRepo = manager.getRepository(Skill);
  const jobRepo = manager.getRepository(Job);
  const onlineCvRepo = manager.getRepository(OnlineCV);
  const careerProfileRepo = manager.getRepository(CandidateCareerProfile);
  const outboxRepo = manager.getRepository(JobIndexOutbox);

  const summary: SeedExecutionSummary = {
    packagesCreated: 0,
    packagesReused: 0,
    companiesCreated: 0,
    companiesReused: 0,
    usersCreated: 0,
    usersReused: 0,
    skillsCreated: 0,
    skillsReused: 0,
    jobsCreated: 0,
    jobsReused: 0,
    onlineCvsCreated: 0,
    onlineCvsReused: 0,
    careerProfilesCreated: 0,
    careerProfilesReused: 0,
    outboxQueued: 0,
    seededJobIds: [],
  };

  // 1. Premium packages: match by code (incl. soft-deleted) OR active (planType, billingCycle) slot.
  const packagesByCode = new Map<string, PremiumPackage>();
  for (const pkgSpec of SEED_PACKAGES) {
    let pkg =
      (await packageRepo.findOne({
        where: { code: pkgSpec.code },
        withDeleted: true,
      })) ??
      (await packageRepo.findOne({
        where: {
          planType: pkgSpec.planType,
          billingCycle: pkgSpec.billingCycle,
          isActive: true,
          isDeleted: false,
        },
      }));
    if (!pkg) {
      pkg = await packageRepo.save(packageRepo.create({ ...pkgSpec }));
      summary.packagesCreated += 1;
    } else {
      summary.packagesReused += 1;
    }
    packagesByCode.set(pkgSpec.code, pkg);
  }

  // 2. Companies: match by _id, normalized name, or taxCode (incl. soft-deleted).
  const companiesById = new Map<string, Company>();
  for (const compSpec of SEED_COMPANIES) {
    let company = await companyRepo.findOne({
      where: { _id: compSpec._id },
      withDeleted: true,
    });
    if (!company) {
      company = await companyRepo
        .createQueryBuilder('c')
        .withDeleted()
        .where('LOWER(TRIM(c.name)) = :name', {
          name: normalizeText(compSpec.name),
        })
        .getOne();
    }
    if (!company && compSpec.taxCode.trim()) {
      company = await companyRepo
        .createQueryBuilder('c')
        .withDeleted()
        .where('LOWER(TRIM(c.taxCode)) = :taxCode', {
          taxCode: normalizeText(compSpec.taxCode),
        })
        .getOne();
    }
    if (!company) {
      company = companyRepo.create({
        _id: compSpec._id,
        name: compSpec.name,
        description: compSpec.description,
        address: compSpec.address,
        lat: compSpec.lat,
        lon: compSpec.lon,
        website: compSpec.website,
        logo: compSpec.logo,
        taxCode: compSpec.taxCode,
        scale: compSpec.scale,
        isActive: true,
        isPremium: compSpec.isPremium,
        premiumExpiresAt: compSpec.isPremium ? oneYearLater : null,
        isDeleted: false,
        createdBy: { _id: 'system', email: 'system@talentpulse.vn' },
      });
      company.syncLocation();
      company = await companyRepo.save(company);
      summary.companiesCreated += 1;
    } else {
      summary.companiesReused += 1;
    }
    companiesById.set(compSpec._id, company);
  }

  // 3. Users: match by _id OR normalized email (incl. soft-deleted).
  // Never overwrite password, role, or edited fields of existing accounts.
  const adminPasswordHash = bcrypt.hashSync(
    options.adminPassword,
    bcrypt.genSaltSync(10),
  );
  const demoPasswordHash = bcrypt.hashSync(
    options.demoPassword,
    bcrypt.genSaltSync(10),
  );

  const hrByCompanySeedId = new Map<string, User>();
  const usersById = new Map<string, User>();

  for (const userSpec of SEED_USERS) {
    let user = await userRepo.findOne({
      where: { _id: userSpec._id },
      withDeleted: true,
    });
    if (!user) {
      user = await userRepo
        .createQueryBuilder('u')
        .withDeleted()
        .where('LOWER(TRIM(u.email)) = :email', {
          email: normalizeText(userSpec.email),
        })
        .getOne();
    }

    if (!user) {
      const company = userSpec.companyId
        ? companiesById.get(userSpec.companyId)
        : undefined;
      const pkg = userSpec.packageCode
        ? packagesByCode.get(userSpec.packageCode)
        : undefined;
      user = await userRepo.save(
        userRepo.create({
          _id: userSpec._id,
          email: userSpec.email,
          password:
            userSpec.passwordKind === 'admin'
              ? adminPasswordHash
              : demoPasswordHash,
          name: userSpec.name,
          role: userSpec.role,
          gender: userSpec.gender,
          age: userSpec.age,
          address: userSpec.address,
          avatar: `https://ui-avatars.com/api/?name=${encodeURIComponent(userSpec.name)}&background=2563EB&color=fff&size=200`,
          isApproved: true,
          isVerified: userSpec.isVerified,
          verifiedAt: userSpec.isVerified ? now : null,
          isLocked: false,
          isDeleted: false,
          isPremium: userSpec.isPremium,
          premiumPlan: userSpec.premiumPlan,
          premiumPackageId: pkg ? pkg._id : null,
          premiumExpiresAt: userSpec.isPremium ? oneYearLater : null,
          company: company
            ? {
                _id: company._id,
                name: company.name,
                isActive: company.isActive,
              }
            : null,
          createdBy: { _id: 'system', email: 'system@talentpulse.vn' },
        }),
      );
      summary.usersCreated += 1;
    } else {
      summary.usersReused += 1;
    }

    usersById.set(userSpec._id, user);
    if (userSpec.companyId && !hrByCompanySeedId.has(userSpec.companyId)) {
      hrByCompanySeedId.set(userSpec.companyId, user);
    }
  }

  // Assign primary seeded HR as HR Truong (createdBy) on freshly seeded system-owned companies
  for (const [companySeedId, hrOwner] of hrByCompanySeedId.entries()) {
    const company = companiesById.get(companySeedId);
    if (company && company.createdBy?._id === 'system') {
      company.createdBy = { _id: hrOwner._id, email: hrOwner.email };
      await companyRepo.save(company);
    }
  }

  // 3b. Master Skills dictionary: match case-insensitively (incl. soft-deleted) to stay consistent with all job skills.
  const canPreloadSkills = typeof skillRepo.find === 'function';
  const existingSkillNames = canPreloadSkills
    ? new Set(
        (await skillRepo.find({ withDeleted: true })).map((s) =>
          normalizeText(s.name),
        ),
      )
    : null;
  const skillsToInsert: Skill[] = [];

  for (const rawSkill of SEED_SKILLS) {
    const normalizedName = rawSkill.trim().toUpperCase();
    if (!normalizedName) continue;

    if (existingSkillNames) {
      if (!existingSkillNames.has(normalizeText(normalizedName))) {
        existingSkillNames.add(normalizeText(normalizedName));
        skillsToInsert.push(
          skillRepo.create({
            name: normalizedName,
            isDeleted: false,
            createdBy: { _id: 'system', email: 'system@talentpulse.vn' },
          }),
        );
        summary.skillsCreated += 1;
      } else {
        summary.skillsReused += 1;
      }
      continue;
    }

    let skill = await skillRepo
      .createQueryBuilder('s')
      .withDeleted()
      .where('LOWER(TRIM(s.name)) = :name', {
        name: normalizeText(normalizedName),
      })
      .getOne();

    if (!skill) {
      skill = await skillRepo.save(
        skillRepo.create({
          name: normalizedName,
          isDeleted: false,
          createdBy: { _id: 'system', email: 'system@talentpulse.vn' },
        }),
      );
      summary.skillsCreated += 1;
    } else {
      summary.skillsReused += 1;
    }
  }
  if (skillsToInsert.length > 0) {
    await skillRepo.save(skillsToInsert, { chunk: 100 });
  }

  // 4. Jobs: match by _id (incl. soft-deleted) OR active job with same company._id + normalized name.
  const companySpecById = new Map(SEED_COMPANIES.map((c) => [c._id, c]));
  const canPreloadJobs = typeof jobRepo.find === 'function';
  const preloadedJobs = canPreloadJobs
    ? await jobRepo.find({ withDeleted: true })
    : [];
  const existingJobById = new Map(preloadedJobs.map((j) => [j._id, j]));
  const existingActiveJobByNaturalKey = new Map<string, Job>();
  for (const existing of preloadedJobs) {
    if (!existing.isDeleted && existing.company?._id && existing.name) {
      existingActiveJobByNaturalKey.set(
        `${existing.company._id}::${normalizeText(existing.name)}`,
        existing,
      );
    }
  }

  const boostExpiresAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const jobsToInsert: Job[] = [];
  const activeJobsForOutbox: Array<{ job: Job; company: Company }> = [];

  for (const jobSpec of SEED_JOBS) {
    const companySpec = companySpecById.get(jobSpec.companyId);
    const company = companiesById.get(jobSpec.companyId);
    if (!companySpec || !company) continue;

    let job: Job | null = null;
    if (canPreloadJobs) {
      job =
        existingJobById.get(jobSpec._id) ??
        existingActiveJobByNaturalKey.get(
          `${company._id}::${normalizeText(jobSpec.name)}`,
        ) ??
        null;
    } else {
      job = await jobRepo.findOne({
        where: { _id: jobSpec._id },
        withDeleted: true,
      });
      if (!job) {
        job = await jobRepo
          .createQueryBuilder('j')
          .where("j.company->>'_id' = :companyId", { companyId: company._id })
          .andWhere('LOWER(TRIM(j.name)) = :name', {
            name: normalizeText(jobSpec.name),
          })
          .andWhere('j.isDeleted = :isDeleted', { isDeleted: false })
          .getOne();
      }
    }

    const hrOwner = hrByCompanySeedId.get(jobSpec.companyId);
    if (!job) {
      job = jobRepo.create({
        _id: jobSpec._id,
        name: jobSpec.name,
        description: formatSeedJobDescription(
          jobSpec,
          companySpec,
          deadlineText,
        ),
        skills: [...jobSpec.skills],
        company: {
          _id: company._id,
          name: company.name,
          logo: company.logo,
          isActive: company.isActive,
          scale: company.scale,
          address: company.address,
          industry: companySpec.industry,
        },
        salary: jobSpec.salary,
        level: jobSpec.level,
        workingModel: jobSpec.workingModel,
        education: jobSpec.education,
        benefits: [...jobSpec.benefits],
        categories: [...jobSpec.categories],
        startDate: jobStartDate,
        endDate: jobEndDate,
        quantity: jobSpec.quantity,
        location: jobSpec.locationOverride ?? company.address,
        lat: jobSpec.latOverride ?? company.lat,
        lon: jobSpec.lonOverride ?? company.lon,
        isActive: true,
        isHot: Boolean(jobSpec.isHot),
        boostedAt: jobSpec.isHot ? now : null,
        boostExpiresAt: jobSpec.isHot ? boostExpiresAt : null,
        isFeatured: Boolean(jobSpec.isFeatured),
        isUrgent: Boolean(jobSpec.isUrgent),
        isDeleted: false,
        createdBy: hrOwner
          ? { _id: hrOwner._id, email: hrOwner.email }
          : { _id: 'system', email: 'system@talentpulse.vn' },
      });
      job.syncLocation();
      if (canPreloadJobs) {
        existingJobById.set(job._id, job);
        existingActiveJobByNaturalKey.set(
          `${company._id}::${normalizeText(job.name)}`,
          job,
        );
        jobsToInsert.push(job);
      } else {
        job = await jobRepo.save(job);
      }
      summary.jobsCreated += 1;
    } else {
      summary.jobsReused += 1;
    }

    summary.seededJobIds.push(job._id);

    if (!job.isDeleted && job.isActive) {
      activeJobsForOutbox.push({ job, company });
    }
  }

  if (jobsToInsert.length > 0) {
    await jobRepo.save(jobsToInsert, { chunk: 100 });
  }

  const canPreloadOutbox = typeof outboxRepo.find === 'function';
  const existingOutboxKeys = canPreloadOutbox
    ? new Set(
        (
          await outboxRepo.find({
            where: { eventType: 'JOB_CHANGED', representationVersion },
            select: ['aggregateId', 'sourceVersion'],
          })
        ).map((row) => `${row.aggregateId}::${row.sourceVersion}`),
      )
    : null;
  const outboxToInsert: JobIndexOutbox[] = [];

  for (const { job, company } of activeJobsForOutbox) {
    const sourceVersion = getJobIndexSourceVersion(job, company, now);
    if (existingOutboxKeys) {
      const key = `${job._id}::${sourceVersion}`;
      if (!existingOutboxKeys.has(key)) {
        existingOutboxKeys.add(key);
        outboxToInsert.push(
          outboxRepo.create({
            aggregateId: job._id,
            aggregateType: 'JOB',
            eventType: 'JOB_CHANGED',
            sourceVersion,
            representationVersion,
            status: 'PENDING',
            attemptCount: 0,
            availableAt: now,
          }),
        );
        summary.outboxQueued += 1;
      }
      continue;
    }

    const existingOutbox = await outboxRepo.findOne({
      where: {
        aggregateId: job._id,
        sourceVersion,
        eventType: 'JOB_CHANGED',
        representationVersion,
      },
    });
    if (!existingOutbox) {
      await outboxRepo.save(
        outboxRepo.create({
          aggregateId: job._id,
          aggregateType: 'JOB',
          eventType: 'JOB_CHANGED',
          sourceVersion,
          representationVersion,
          status: 'PENDING',
          attemptCount: 0,
          availableAt: now,
        }),
      );
      summary.outboxQueued += 1;
    }
  }

  if (outboxToInsert.length > 0) {
    await outboxRepo.save(outboxToInsert, { chunk: 100 });
  }

  // 5. Online CVs: match by _id (incl. soft-deleted) OR same userId + normalized title.
  // Never steal isPrimary if the user already has a primary CV.
  for (const cvSpec of SEED_ONLINE_CVS) {
    const owner = usersById.get(cvSpec.userId);
    if (!owner) continue;
    let existingCv = await onlineCvRepo.findOne({
      where: { _id: cvSpec._id },
      withDeleted: true,
    });
    if (!existingCv) {
      existingCv = await onlineCvRepo
        .createQueryBuilder('cv')
        .where('cv.userId = :userId', { userId: owner._id })
        .andWhere('LOWER(TRIM(cv.title)) = :title', {
          title: normalizeText(cvSpec.title),
        })
        .andWhere('cv.isDeleted = :isDeleted', { isDeleted: false })
        .getOne();
    }
    if (!existingCv) {
      const existingPrimary = await onlineCvRepo.findOne({
        where: { userId: owner._id, isPrimary: true, isDeleted: false },
      });
      await onlineCvRepo.save(
        onlineCvRepo.create({
          _id: cvSpec._id,
          userId: owner._id,
          templateType: cvSpec.templateType,
          generationMode: OnlineCvGenerationMode.MANUAL,
          contentVersion: 1,
          title: cvSpec.title,
          fullName: cvSpec.fullName,
          position: cvSpec.position,
          phone: cvSpec.phone,
          email: cvSpec.email,
          link: cvSpec.link,
          address: cvSpec.address,
          careerObjective: cvSpec.careerObjective,
          expectedSalaryVndMonthly: cvSpec.expectedSalaryVndMonthly,
          shareExpectedSalary: true,
          skills: cvSpec.skills.map((item) => ({ ...item })),
          education: cvSpec.education.map((item) => ({ ...item })),
          workExperience: cvSpec.workExperience.map((item) => ({ ...item })),
          certificates: cvSpec.certificates.map((item) => ({ ...item })),
          activities: [],
          awards: [],
          projects: [],
          isPrimary: existingPrimary ? false : cvSpec.isPrimary,
          isSearchable: cvSpec.isSearchable,
          isDeleted: false,
          revision: {
            contentVersion: 1,
            locale: 'vi-VN',
          },
          createdBy: { _id: owner._id, email: owner.email },
        }),
      );
      summary.onlineCvsCreated += 1;
    } else {
      summary.onlineCvsReused += 1;
    }
  }

  // 6. Candidate Career Profiles: match by _id OR existing userId.
  // Never overwrite career profile fields already edited by the candidate.
  for (const profileSpec of SEED_CAREER_PROFILES) {
    const owner = usersById.get(profileSpec.userId);
    if (!owner) continue;
    let existingProfile = await careerProfileRepo.findOne({
      where: { _id: profileSpec._id },
    });
    if (!existingProfile) {
      existingProfile = await careerProfileRepo.findOne({
        where: { userId: owner._id },
      });
    }
    if (!existingProfile) {
      await careerProfileRepo.save(
        careerProfileRepo.create({
          _id: profileSpec._id,
          userId: owner._id,
          contact: {
            fullName: profileSpec.contact.fullName || owner.name || null,
            email: owner.email,
            phone: profileSpec.contact.phone,
            link: profileSpec.contact.link,
            address: profileSpec.contact.address || owner.address || null,
            avatar: owner.avatar || null,
          },
          headline: profileSpec.headline,
          objective: profileSpec.objective,
          experience: profileSpec.experience.map((item) => ({ ...item })),
          education: profileSpec.education.map((item) => ({ ...item })),
          projects: profileSpec.projects.map((item) => ({
            ...item,
            technologies: [...item.technologies],
          })),
          certificates: profileSpec.certificates.map((item) => ({ ...item })),
          skills: profileSpec.skills.map((item) => ({ ...item })),
          activities: profileSpec.activities.map((item) => ({ ...item })),
          awards: profileSpec.awards.map((item) => ({ ...item })),
          contentVersion: 1,
        }),
      );
      summary.careerProfilesCreated += 1;
    } else {
      summary.careerProfilesReused += 1;
    }
  }

  return summary;
}

async function syncElasticsearch(dataSource: DataSource): Promise<number> {
  const esNode = process.env.ELASTICSEARCH_NODE || 'http://localhost:9200';
  const configService = new ConfigService({
    ELASTICSEARCH_NODE: esNode,
  });
  const esService = new ElasticsearchService(configService);
  await esService.ensureIndexExists();

  const jobs = await dataSource.getRepository(Job).find({
    where: { isDeleted: false },
    order: { createdAt: 'DESC' },
  });
  if (jobs.length === 0) return 0;

  let indexedTotal = 0;
  const batchSize = 250;
  for (let i = 0; i < jobs.length; i += batchSize) {
    const batch = jobs.slice(i, i + batchSize);
    const { count, errors } = await esService.bulkIndexJobs(batch);
    if (errors.length > 0) {
      throw new Error(
        `Elasticsearch bulk index had ${errors.length} error(s) for index ${TALENTPULSE_JOBS_INDEX}`,
      );
    }
    indexedTotal += count;
  }
  return indexedTotal;
}

async function main(): Promise<void> {
  // TypeScript preserves src/* imports; the pruned Docker image has only dist/.
  const unregister = register({
    baseUrl: resolve(__dirname, '..'),
    paths: { 'src/*': ['*'] },
  });
  configurePostgresUtcParsers();

  const adminPassword = resolveSeedPassword('SEED_ADMIN_PASSWORD');
  const demoPassword = resolveSeedPassword('SEED_DEMO_PASSWORD');

  const options = createDataSourceOptions();
  if (options.type !== 'postgres') throw new Error('PostgreSQL is required');
  const source = new DataSource({
    ...options,
    installExtensions: false,
    migrationsRun: false,
    synchronize: false,
  });

  try {
    await source.initialize();
    const summary = await source.transaction((manager) =>
      seedProductionDatabase(manager, { adminPassword, demoPassword }),
    );
    process.stdout.write(
      `Seed complete: packages+${summary.packagesCreated}(reused ${summary.packagesReused}), companies+${summary.companiesCreated}(reused ${summary.companiesReused}), users+${summary.usersCreated}(reused ${summary.usersReused}), skills+${summary.skillsCreated}(reused ${summary.skillsReused}), jobs+${summary.jobsCreated}(reused ${summary.jobsReused}), onlineCvs+${summary.onlineCvsCreated}(reused ${summary.onlineCvsReused}), outbox+${summary.outboxQueued}.\n`,
      `Seed complete: packages+${summary.packagesCreated}(reused ${summary.packagesReused}), companies+${summary.companiesCreated}(reused ${summary.companiesReused}), users+${summary.usersCreated}(reused ${summary.usersReused}), skills+${summary.skillsCreated}(reused ${summary.skillsReused}), jobs+${summary.jobsCreated}(reused ${summary.jobsReused}), onlineCvs+${summary.onlineCvsCreated}(reused ${summary.onlineCvsReused}), careerProfiles+${summary.careerProfilesCreated}(reused ${summary.careerProfilesReused}), outbox+${summary.outboxQueued}.\n`,
    );

    try {
      const indexed = await syncElasticsearch(source);
      process.stdout.write(
        `Elasticsearch sync complete: ${indexed} job(s) indexed into ${TALENTPULSE_JOBS_INDEX}.\n`,
      );
    } catch (esError) {
      const message = esError instanceof Error ? esError.message : 'unknown';
      process.stderr.write(
        `Warning: Elasticsearch sync failed (${message}). PostgreSQL seed succeeded.\n`,
      );
    }
  } finally {
    if (source.isInitialized) await source.destroy();
    unregister();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Seed failed';
    process.stderr.write(`Production seed failed: ${message}\n`);
    process.exitCode = 1;
  });
}
