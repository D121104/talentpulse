import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  CandidateAccessService,
  structuredExperienceYears,
} from '../src/candidate-access/candidate-access.service';
import { SearchCandidatesDto } from '../src/candidate-access/dto/search-candidate.dto';
import { CreateOnlineCVDto } from '../src/online-cvs/dto/create-online-cv.dto';
import { Role } from '../src/decorator/customize';
import { Application } from 'src/applications/entities/application.entity';
import { Job } from 'src/jobs/entities/job.entity';
import { Company } from 'src/companies/entities/company.entity';
import { getJobSourceVersion } from 'src/job-indexing/job-indexing.normalization';
import { onlineCvContentHash } from 'src/online-cvs/online-cv-snapshot.utils';

describe('advanced candidate search', () => {
  describe('canonical company eligibility', () => {
    function companyHarness(account: object | null, company: object | null) {
      const createQueryBuilder = jest.fn(() => {
        throw new Error('candidate query reached');
      });
      const userRepo = { findOne: jest.fn().mockResolvedValue(account) };
      const companyRepo = { findOne: jest.fn().mockResolvedValue(company) };
      const service = Object.assign(
        Object.create(CandidateAccessService.prototype),
        {
          userRepo,
          companyRepo,
          jobRepo: { find: jest.fn().mockResolvedValue([]) },
          usersService: {
            getUserEntitlements: jest.fn().mockResolvedValue({
              limits: { canUseAdvancedCandidateSearch: true },
            }),
          },
          onlineCVRepo: { createQueryBuilder },
        },
      ) as CandidateAccessService;
      return { service, createQueryBuilder, userRepo, companyRepo };
    }

    it.each([
      [null, null],
      [{ role: Role.HR }, null],
      [{ role: Role.HR, company: { _id: 'stale' } }, null],
      [
        { role: Role.HR, company: { _id: 'company' } },
        { _id: 'company', isDeleted: true },
      ],
      [
        { role: Role.HR, company: { _id: 'company' } },
        { _id: 'company', deletedAt: new Date() },
      ],
      [
        { role: Role.HR, isDeleted: true, company: { _id: 'company' } },
        { _id: 'company' },
      ],
    ])(
      'rejects missing/stale/deleted canonical association %s',
      async (account, company) => {
        for (const dto of [
          { keyword: 'Engineer' },
          { minExpectedSalary: 0 },
          { minExperienceYears: 0 },
        ]) {
          const { service, createQueryBuilder } = companyHarness(
            account,
            company,
          );
          await expect(
            service.searchCandidates(dto, {
              _id: 'hr',
              role: Role.ADMIN,
              company: { _id: 'token-company' },
            } as never),
          ).rejects.toThrow('công ty');
          expect(createQueryBuilder).not.toHaveBeenCalled();
        }
      },
    );

    it.each([
      [
        { role: Role.HR, company: { _id: 'company' } },
        { _id: 'company', name: 'Company' },
      ],
      [{ role: Role.ADMIN }, null],
      [{ role: Role.ADMIN, company: { _id: 'stale' } }, null],
    ])(
      'accepts valid company or canonical Admin exemption %s',
      async (account, company) => {
        const { service, createQueryBuilder, userRepo } = companyHarness(
          account,
          company,
        );
        await expect(
          service.searchCandidates(
            { minExpectedSalary: 0, minExperienceYears: 0 },
            { _id: 'hr', role: Role.HR } as never,
          ),
        ).rejects.toThrow('candidate query reached');
        expect(createQueryBuilder).toHaveBeenCalledTimes(1);
        expect(userRepo.findOne).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({ _id: 'hr', isDeleted: false }),
          }),
        );
      },
    );
  });
  it('merges overlapping dated intervals and leaves unknown experience unknown', () => {
    expect(
      structuredExperienceYears([
        { startDate: '2020-01', endDate: '2022-01' },
        { startDate: '2021-01', endDate: '2023-01' },
      ]),
    ).toBe(3);
    expect(structuredExperienceYears(['5 years experience'])).toBeNull();
    expect(structuredExperienceYears([])).toBeNull();
    expect(
      structuredExperienceYears([
        { startDate: '2022-02-30', endDate: '2023-01' },
      ]),
    ).toBeNull();
    expect(
      structuredExperienceYears([{ startDate: '2020-01', endDate: '2020-01' }]),
    ).toBe(0);
  });

  it.each([
    'minExperienceYears',
    'maxExperienceYears',
    'minExpectedSalary',
    'maxExpectedSalary',
    'education',
  ])('gates %s before repositories, including zero', async (field) => {
    const service = Object.assign(
      Object.create(CandidateAccessService.prototype),
      {
        usersService: {
          getUserEntitlements: jest.fn().mockResolvedValue({
            limits: { canUseAdvancedCandidateSearch: false },
          }),
        },
      },
    );
    await expect(
      service.searchCandidates(
        { [field]: field === 'education' ? 'Bachelor' : 0 },
        { _id: 'hr' },
      ),
    ).rejects.toThrow('HR Premium');
  });

  it.each([
    { minExperienceYears: -1 },
    { minExperienceYears: '' },
    { maxExpectedSalary: 'abc' },
    { minExpectedSalary: 0.5 },
  ])('validates numeric inputs %s', async (input) => {
    expect(
      (await validate(plainToInstance(SearchCandidatesDto, input))).length,
    ).toBeGreaterThan(0);
  });

  function harness(online: object[] = [], uploaded: object[] = []) {
    const builder = (rows: object[]) => ({
      innerJoinAndSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(rows),
    });
    const onlineQuery = builder(online);
    const uploadedQuery = builder(uploaded);
    const service: CandidateAccessService = Object.assign(
      Object.create(CandidateAccessService.prototype),
      {
        usersService: {
          getUserEntitlements: jest.fn().mockResolvedValue({
            limits: { canUseAdvancedCandidateSearch: true },
          }),
        },
        getCompanyRecruitmentProfile: jest.fn().mockResolvedValue(null),
        calculateCompanyMatch: jest.fn().mockReturnValue({ score: 0 }),
        onlineCVRepo: { createQueryBuilder: () => onlineQuery },
        userCVRepo: { createQueryBuilder: () => uploadedQuery },
        candidateAccessRepo: { find: jest.fn().mockResolvedValue([]) },
      },
    );
    return { service, onlineQuery, uploadedQuery };
  }

  function jobHarness() {
    const candidate = { _id: 'candidate', name: 'Candidate' };
    const { service } = harness(
      [],
      [
        { _id: 'cv', user: candidate, skills: [], createdAt: new Date(0) },
        {
          _id: 'other-cv',
          user: candidate,
          skills: [],
          createdAt: new Date(0),
        },
      ],
    );
    const company = { _id: 'company' } as Company;
    const job = Object.assign(new Job(), { _id: 'job', company });
    const app = Object.assign(new Application(), {
      _id: 'app',
      cvId: 'cv',
      userId: 'candidate',
      jobId: 'job',
      companyId: 'company',
      company,
      job,
      user: candidate,
      cv: { _id: 'cv', userId: 'candidate', contentHash: 'hash' },
      status: 'PENDING',
      aiRankingConsentGranted: true,
      aiRankingConsentVersion: 'v1',
      aiRankingConsentPolicyHash: 'policy',
      aiRankingConsentAt: new Date(0),
    });
    const result = {
      applicationId: 'app',
      cvId: 'cv',
      userId: 'candidate',
      jobId: 'job',
      status: 'COMPLETED',
      matchScore: 0,
      contentHash: 'hash',
      jobSourceVersion: getJobSourceVersion(job, company),
      scoringVersion: 'cv-job-match-v3',
      normalizationVersion: 'skill-normalization-v2',
    };
    const applications = { find: jest.fn().mockResolvedValue([app]) };
    const results = { find: jest.fn().mockResolvedValue([result]) };
    const entitlements = jest
      .fn()
      .mockResolvedValue({ limits: { canUseAdvancedCandidateSearch: false } });
    Object.assign(service, {
      getCompanyRecruitmentProfile: jest
        .fn()
        .mockResolvedValue({ companyId: 'company' }),
      jobRepo: { findOne: jest.fn().mockResolvedValue(job) },
      dataSource: {
        getRepository: (entity: unknown) =>
          entity === Application ? applications : results,
      },
      usersService: { getUserEntitlements: entitlements },
    });
    return { service, app, result, job, applications, results, entitlements };
  }

  it('returns stored zero for exact CV only on Free, with no heuristic percentage or detail leakage', async () => {
    const h = jobHarness();
    const response = await h.service.searchCandidates({ jobId: 'job' }, {
      _id: 'hr',
    } as never);
    expect(response.result.find((r) => r.cvId === 'cv').aiScore).toEqual({
      status: 'COMPLETED',
      overallScore: 0,
      scoreKind: 'legacy',
    });
    expect(response.result.find((r) => r.cvId === 'other-cv').aiScore).toEqual({
      status: 'UNAVAILABLE',
      overallScore: null,
    });
    expect(response.result.every((r) => r.companyMatchScore === null)).toBe(
      true,
    );
    expect(response.result[0]).not.toHaveProperty('components');
    expect(h.entitlements).not.toHaveBeenCalled();
  });

  it.each([
    'old-version',
    'old-normalization',
    'no-consent',
    'wrong-company',
    'wrong-owner',
    'wrong-result-cv',
    'no-application',
    'pending',
    'failed',
  ])('does not disclose score for %s', async (state) => {
    const h = jobHarness();
    let status = 'UNAVAILABLE';
    if (state === 'old-version') {
      h.result.scoringVersion = 'cv-job-match-v2';
      status = 'STALE';
    }
    if (state === 'old-normalization') {
      h.result.normalizationVersion = 'cv-job-normalization-v1';
      status = 'STALE';
    }
    if (state === 'no-consent') h.app.aiRankingConsentGranted = false;
    if (state === 'wrong-company') h.app.companyId = 'other';
    if (state === 'wrong-owner') h.app.cv.userId = 'other';
    if (state === 'wrong-result-cv') {
      h.result.cvId = 'other-cv';
      status = 'MISSING';
    }
    if (state === 'no-application') h.applications.find.mockResolvedValue([]);
    if (state === 'pending') {
      h.result.status = 'PENDING';
      status = 'PENDING';
    }
    if (state === 'failed') {
      h.result.status = 'FAILED';
      status = 'FAILED';
    }
    const response = await h.service.searchCandidates({ jobId: 'job' }, {
      _id: 'hr',
    } as never);
    expect(response.result.find((r) => r.cvId === 'cv').aiScore).toEqual({
      status,
      overallScore: null,
      ...(state === 'failed' ? { scoreKind: 'legacy' } : {}),
    });
  });

  it('rejects cross-company job context before candidate queries', async () => {
    const h = jobHarness();
    h.job.company = { _id: 'other' } as Company;
    await expect(
      h.service.searchCandidates({ jobId: 'job' }, { _id: 'hr' } as never),
    ).rejects.toThrow('quyền');
    expect(h.applications.find).not.toHaveBeenCalled();
  });

  it('validates optional job context UUID', async () => {
    expect(
      (
        await validate(
          plainToInstance(SearchCandidatesDto, { jobId: 'not-a-uuid' }),
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it.each(['exact', 'other-online-cv', 'other-owner', 'ambiguous'])(
    'uses only explicit exact online CV application linkage: %s',
    async (state) => {
      const h = jobHarness();
      const onlineCv = {
        _id: state === 'other-online-cv' ? 'other' : 'online',
        userId: state === 'other-owner' ? 'other' : 'candidate',
        skills: [],
        fullName: 'Candidate',
        updatedAt: new Date(0),
      } as any;
      h.app.cvId = null;
      h.app.cv = null;
      h.app.onlineCvId = onlineCv._id;
      h.app.onlineCv = onlineCv;
      h.result.cvId = null;
      (h.result as any).onlineCvId = 'online';
      h.result.contentHash = onlineCvContentHash({
        _id: 'online',
        userId: 'candidate',
        skills: [],
        fullName: 'Candidate',
        updatedAt: new Date(0),
      });
      if (state === 'ambiguous')
        h.applications.find.mockResolvedValue([
          h.app,
          { ...h.app, _id: 'second' },
        ]);
      const onlineQuery = {
        innerJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            _id: 'online',
            user: { _id: 'candidate' },
            skills: [],
            createdAt: new Date(0),
          },
        ]),
      };
      Object.assign(h.service, {
        onlineCVRepo: { createQueryBuilder: () => onlineQuery },
      });
      const response = await h.service.searchCandidates({ jobId: 'job' }, {
        _id: 'hr',
      } as never);
      const row = response.result.find((r) => r.cvId === 'online');
      expect(row.aiScore).toEqual(
        state === 'exact'
          ? { status: 'COMPLETED', overallScore: 0, scoreKind: 'legacy' }
          : { status: 'UNAVAILABLE', overallScore: null },
      );
      expect(h.applications.find.mock.calls[0][0].where).toContainEqual(
        expect.objectContaining({
          onlineCvId: 'online',
          jobId: 'job',
          companyId: 'company',
          userId: 'candidate',
        }),
      );
    },
  );

  it('filters experience before counting and paginating; never returns private salary or raw text', async () => {
    const rows = [
      [],
      [{ startDate: '2020-01', endDate: '2021-01' }],
      [{ startDate: '2020-01', endDate: '2022-01' }],
      [{ startDate: '2020-01', endDate: '2023-01' }],
    ].map((workExperience, i) => ({
      _id: String(i),
      user: { _id: String(i), name: 'Candidate' },
      workExperience,
      expectedSalaryVndMonthly: 123,
      parsedText: 'private',
      createdAt: new Date(2020, 0, i + 1),
    }));
    const { service } = harness(rows);
    const result = await service.searchCandidates(
      { minExperienceYears: 2, maxExperienceYears: 3, current: 2, pageSize: 1 },
      { _id: 'hr' } as never,
    );
    expect(result.meta.total).toBe(2);
    expect(result.result).toHaveLength(1);
    expect(result.result[0].experienceYears).toBe(2);
    expect(result.result[0]).not.toHaveProperty('expectedSalaryVndMonthly');
    expect(result.result[0]).not.toHaveProperty('parsedText');
  });

  it('parameterizes combined education, salary, skills and location; fences both sources', async () => {
    const { service, onlineQuery, uploadedQuery } = harness();
    const education = "Bachelor' OR 1=1 --";
    await service.searchCandidates(
      {
        education,
        minExpectedSalary: 0,
        maxExpectedSalary: 20000000,
        skills: 'SQL,Java',
        location: 'Hanoi',
      },
      { _id: 'hr' } as never,
    );
    expect(onlineQuery.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('>= :minSalary'),
      { minSalary: 0 },
    );
    expect(onlineQuery.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('shareExpectedSalary = true'),
    );
    expect(onlineQuery.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('e->>'),
      { edu: `%${education}%` },
    );
    expect(uploadedQuery.andWhere).toHaveBeenCalledWith('1 = 0');
    for (const query of [onlineQuery, uploadedQuery]) {
      expect(query.andWhere).toHaveBeenCalledWith(
        'cv.deletedAt IS NULL AND user.deletedAt IS NULL',
      );
      expect(query.andWhere).toHaveBeenCalledWith(
        'user.allowRecruiterSearch = :allowRecruiterSearch',
        { allowRecruiterSearch: true },
      );
      expect(query.andWhere).toHaveBeenCalledWith(
        'cv.isSearchable = :isSearchable',
        { isSearchable: true },
      );
    }
  });

  it.each([
    { minExperienceYears: 3, maxExperienceYears: 2 },
    { minExpectedSalary: 2, maxExpectedSalary: 0 },
  ])('rejects reversed bounds %s before queries', async (dto) => {
    const { service, onlineQuery } = harness();
    await expect(
      service.searchCandidates(dto, { _id: 'hr' } as never),
    ).rejects.toThrow('tối thiểu');
    expect(onlineQuery.getMany).not.toHaveBeenCalled();
  });

  it.each([0, null, 20000000])(
    'accepts optional salary %s on candidate CV input',
    async (salary) => {
      const dto = plainToInstance(CreateOnlineCVDto, {
        templateType: 'template1',
        fullName: 'Candidate',
        expectedSalaryVndMonthly: salary,
        shareExpectedSalary: true,
      });
      expect(await validate(dto)).toHaveLength(0);
    },
  );

  it.each([-1, 1.5, '20000', 2147483648])(
    'rejects invalid candidate salary %s',
    async (salary) => {
      const dto = plainToInstance(CreateOnlineCVDto, {
        templateType: 'template1',
        fullName: 'Candidate',
        expectedSalaryVndMonthly: salary,
      });
      expect((await validate(dto)).length).toBeGreaterThan(0);
    },
  );

  it('filters out unrelated profiles and prioritizes JD skill/role match over unrelated boost when jobId has criteria', async () => {
    const devopsStrong = {
      _id: 'cv-devops',
      user: { _id: 'u1', name: 'Pham Quang Duc', isPremium: false },
      position: 'Senior DevOps & Cloud Architect',
      title: 'CV - DevOps',
      skills: [{ name: 'Docker' }, { name: 'Kubernetes' }, { name: 'AWS' }, { name: 'Linux' }, { name: 'CI/CD' }],
      careerObjective: 'Building monitoring pipelines with Grafana & Prometheus',
      workExperience: [],
      createdAt: new Date(2025, 0, 1),
    };
    const backendDockerBoosted = {
      _id: 'cv-backend-boosted',
      user: {
        _id: 'u2',
        name: 'Nguyen Van Backend',
        isPremium: true,
        boostExpiresAt: new Date(Date.now() + 86400000),
      },
      position: 'Backend Engineer (JavaScript / NodeJS)',
      title: 'CV - Backend',
      skills: [{ name: 'NodeJS' }, { name: 'Docker' }, { name: 'JavaScript' }],
      careerObjective: 'RESTful API development',
      workExperience: [],
      createdAt: new Date(2025, 0, 2),
    };
    const realEstateBoosted = {
      _id: 'cv-bds-boosted',
      user: {
        _id: 'u3',
        name: 'Nguyen Hoang Nam',
        isPremium: true,
        boostExpiresAt: new Date(Date.now() + 86400000),
      },
      position: 'Chuyên viên Tư vấn Bất động sản Cao cấp',
      title: 'CV - BĐS',
      skills: [{ name: 'Bất động sản' }, { name: 'Telesale' }, { name: 'Bán hàng' }],
      careerObjective: 'Tư vấn dự án căn hộ cao cấp',
      workExperience: [],
      createdAt: new Date(2025, 0, 3),
    };

    const { service } = harness([realEstateBoosted, backendDockerBoosted, devopsStrong]);
    const job = Object.assign(new Job(), {
      _id: 'job-devops',
      name: 'DevOps & Monitoring Engineer (Docker / Grafana)',
      skills: ['Linux', 'Docker', 'Kubernetes', 'CI/CD', 'Prometheus', 'AWS'],
      company: { _id: 'company' } as Company,
    });
    const applications = { find: jest.fn().mockResolvedValue([]) };
    Object.assign(service, {
      getCompanyRecruitmentProfile: jest.fn().mockResolvedValue({ companyId: 'company', jobCount: 1 }),
      jobRepo: { findOne: jest.fn().mockResolvedValue(job) },
      dataSource: { getRepository: () => applications },
    });

    const res = await service.searchCandidates({ jobId: 'job-devops' }, { _id: 'hr' } as never);
    expect(res.result.map((r) => r.cvId)).toEqual(['cv-devops', 'cv-backend-boosted']);
    expect(res.result[0].matchedKeywords).toEqual(
      expect.arrayContaining(['Linux', 'Docker', 'Kubernetes', 'CI/CD', 'AWS', 'DevOps', 'Monitoring', 'Grafana']),
    );
    expect(res.result[1].matchedKeywords).toEqual(['Docker']);
  });

  it('does not falsely match JavaScript when job requires Java', async () => {
    const jsCandidate = {
      _id: 'cv-js',
      user: { _id: 'u-js', name: 'JS Dev' },
      position: 'Frontend React JavaScript Developer',
      skills: [{ name: 'JavaScript' }, { name: 'React' }],
      careerObjective: 'Frontend web apps',
      workExperience: [],
      createdAt: new Date(2025, 0, 1),
    };
    const javaCandidate = {
      _id: 'cv-java',
      user: { _id: 'u-java', name: 'Java Dev' },
      position: 'Backend Java Developer',
      skills: [{ name: 'Java' }, { name: 'Spring Boot' }, { name: 'PostgreSQL' }],
      careerObjective: 'Backend microservices',
      workExperience: [],
      createdAt: new Date(2025, 0, 1),
    };

    const { service } = harness([jsCandidate, javaCandidate]);
    const job = Object.assign(new Job(), {
      _id: 'job-java',
      name: 'Backend Developer (Java / PostgreSQL)',
      skills: ['Java', 'Spring Boot', 'PostgreSQL'],
      company: { _id: 'company' } as Company,
    });
    Object.assign(service, {
      getCompanyRecruitmentProfile: jest.fn().mockResolvedValue({ companyId: 'company', jobCount: 1 }),
      jobRepo: { findOne: jest.fn().mockResolvedValue(job) },
      dataSource: { getRepository: () => ({ find: jest.fn().mockResolvedValue([]) }) },
    });

    const res = await service.searchCandidates({ jobId: 'job-java' }, { _id: 'hr' } as never);
    expect(res.result.map((r) => r.cvId)).toEqual(['cv-java']);
  });

  it('keeps Vietnamese multi-word phrases intact without splitting into stray syllables', async () => {
    const bdsCandidate = {
      _id: 'cv-bds',
      user: { _id: 'u-bds', name: 'Nguyen Hoang Nam' },
      position: 'Trưởng nhóm Kinh doanh Bất động sản',
      skills: [{ name: 'Bất động sản' }, { name: 'Kinh doanh' }],
      careerObjective: 'Tư vấn bán hàng dự án cao cấp',
      workExperience: [],
      createdAt: new Date(2025, 0, 1),
    };
    const hrCandidate = {
      _id: 'cv-hr',
      user: { _id: 'u-hr', name: 'Le Van Thinh' },
      position: 'Chuyên viên C&B & Pháp chế Lao động',
      skills: [{ name: 'Nhân sự' }, { name: 'Luật lao động' }],
      careerObjective: 'Quản trị lao động tiền lương',
      workExperience: [],
      createdAt: new Date(2025, 0, 1),
    };
    const fullstackUploaded = {
      _id: 'ucv-fs',
      user: { _id: 'u-fs', name: 'Fullstack Dev' },
      title: 'CV - Fullstack',
      skills: ['React', 'NodeJS'],
      parsedText: 'HOẠT ĐỘNG & DỰ ÁN\nSản phẩm web React',
      createdAt: new Date(2025, 0, 1),
    };

    const { service } = harness([bdsCandidate, hrCandidate], [fullstackUploaded]);
    const job = Object.assign(new Job(), {
      _id: 'job-bds',
      name: 'Chuyên viên Tư vấn Bất động sản Cao cấp',
      skills: ['Bất động sản', 'Tư vấn', 'Bán hàng', 'Giao tiếp', 'Kinh doanh'],
      company: { _id: 'company' } as Company,
    });
    Object.assign(service, {
      getCompanyRecruitmentProfile: jest.fn().mockResolvedValue({ companyId: 'company', jobCount: 1 }),
      jobRepo: { findOne: jest.fn().mockResolvedValue(job) },
      dataSource: { getRepository: () => ({ find: jest.fn().mockResolvedValue([]) }) },
    });

    const res = await service.searchCandidates({ jobId: 'job-bds' }, { _id: 'hr' } as never);
    expect(res.result.map((r) => r.cvId)).toEqual(['cv-bds']);
    expect(res.result[0].matchedKeywords).toEqual(
      expect.arrayContaining(['Bất động sản', 'Kinh doanh', 'Tư vấn', 'Bán hàng']),
    );
    expect(res.result[0].matchedKeywords).not.toEqual(
      expect.arrayContaining(['Bất', 'động', 'sản']),
    );
  });

  it('never leaks candidate.gender as phone when unlocking ONLINE_CV or UPLOADED_CV', async () => {
    const candidate = {
      _id: 'cand-1',
      name: 'Trần Thị Minh Anh',
      email: 'minhanh.tran.backend@talentpulse.com',
      gender: 'female',
      address: 'Quận 1, TP.HCM',
      allowRecruiterSearch: true,
      isDeleted: false,
    };
    const uploadedCv = {
      _id: 'ucv-1',
      userId: 'cand-1',
      title: 'CV_Trần_Thị_Minh_Anh_2026.pdf',
      fileType: 'PDF',
      url: 'https://example.com/cv.pdf',
      skills: ['NestJS'],
      isDeleted: false,
      isSearchable: true,
    };
    const onlineCvNoPhone = {
      _id: 'ocv-1',
      userId: 'cand-1',
      fullName: 'Trần Thị Minh Anh',
      email: 'minhanh.tran.backend@talentpulse.com',
      phone: null,
      address: 'Quận 1, TP.HCM',
      isDeleted: false,
      isSearchable: true,
    };

    const makeManager = (onlineCvResult: any) => ({
      query: jest.fn().mockResolvedValue([]),
      findOne: jest.fn((entity: any) => {
        if (entity?.name === 'User') return Promise.resolve(candidate);
        if (entity?.name === 'UserCV') return Promise.resolve(uploadedCv);
        if (entity?.name === 'OnlineCV') return Promise.resolve(onlineCvResult);
        if (entity?.name === 'CandidateAccess') return Promise.resolve({ _id: 'existing' });
        return Promise.resolve(null);
      }),
    });

    const serviceUploaded = Object.assign(Object.create(CandidateAccessService.prototype), {
      dataSource: { transaction: (cb: any) => cb(makeManager(onlineCvNoPhone)) },
    });
    const resUploaded = await serviceUploaded.unlockCandidate(
      'cand-1',
      { cvType: 'UPLOADED_CV' as any, cvId: 'ucv-1' },
      { _id: 'hr-1' } as never,
    );
    expect(resUploaded.candidate.phone).toBe('Chưa cập nhật');

    const resOnline = await serviceUploaded.unlockCandidate(
      'cand-1',
      { cvType: 'ONLINE_CV' as any, cvId: 'ocv-1' },
      { _id: 'hr-1' } as never,
    );
    expect(resOnline.candidate.phone).toBe('Chưa cập nhật');
  });

  it('normalizes NaN pagination inputs in getMyUnlocks and getCandidateEmployerViews', async () => {
    const findAndCount = jest.fn().mockResolvedValue([[], 0]);
    const service = Object.assign(
      Object.create(CandidateAccessService.prototype),
      {
        candidateAccessRepo: {
          findAndCount,
          count: jest.fn().mockResolvedValue(0),
        },
        onlineCVRepo: { count: jest.fn().mockResolvedValue(0) },
        userCVRepo: { count: jest.fn().mockResolvedValue(0) },
      },
    );

    const unlocks = await service.getMyUnlocks(
      { _id: 'hr-1' } as never,
      Number.NaN,
      Number.NaN,
    );
    expect(findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
    expect(unlocks.meta).toEqual({
      current: 1,
      pageSize: 20,
      pages: 0,
      total: 0,
    });

    const views = await service.getCandidateEmployerViews(
      { _id: 'cand-1' } as never,
      Number.NaN,
      Number.NaN,
    );
    expect(findAndCount).toHaveBeenLastCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
    expect(views.meta).toEqual({
      current: 1,
      pageSize: 20,
      pages: 0,
      total: 0,
    });
  });
});
