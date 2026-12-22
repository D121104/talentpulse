import { ConfigService } from '@nestjs/config';
import { ElasticsearchService } from 'src/elasticsearch/elasticsearch.service';
import { JobsService } from 'src/jobs/jobs.service';
import { Role } from 'src/decorator/customize';
import { CVParseStatus } from 'src/usercvs/cv-parse-status';

describe('Landing Popular Jobs Fix & Recommended Jobs Engine', () => {
  describe('ElasticsearchService.searchLandingPopularJobs query validity & fallback', () => {
    it('places boost strictly inside bool object (never as sibling of bool) and retries guest query on empty personalized hits', async () => {
      const esService = new ElasticsearchService(
        new ConfigService({ ELASTICSEARCH_NODE: 'http://localhost:9200' }),
      );
      const searchMock = jest
        .fn()
        .mockResolvedValueOnce({ hits: { hits: [], total: { value: 0 } } })
        .mockResolvedValueOnce({
          hits: {
            hits: [
              {
                _id: 'job-pop-1',
                _score: 5.5,
                _source: {
                  name: 'Senior Backend Engineer',
                  isHot: true,
                  company: { _id: 'comp-1', name: 'TalentPulse' },
                },
              },
            ],
            total: { value: 1 },
          },
        });
      (esService as any).client = { search: searchMock };

      const res = await esService.searchLandingPopularJobs({
        candidateSkills: ['RustNicheSkill'],
        size: 9,
      });

      expect(searchMock).toHaveBeenCalledTimes(2);
      const firstBody = searchMock.mock.calls[0][0].body.query;
      const firstShould = firstBody.function_score.query.bool.should;
      const hotClausePersonalized = firstShould.find((c: any) => c.bool);
      expect(hotClausePersonalized.boost).toBeUndefined();
      expect(hotClausePersonalized.bool.boost).toBe(2.5);

      const secondBody = searchMock.mock.calls[1][0].body.query;
      const secondShould = secondBody.function_score.query.bool.should;
      const hotClauseGuest = secondShould.find((c: any) => c.bool);
      expect(hotClauseGuest.boost).toBeUndefined();
      expect(hotClauseGuest.bool.boost).toBe(4.0);

      expect(res.jobs).toHaveLength(1);
      expect(res.jobs[0]._id).toBe('job-pop-1');
      expect(res.isPersonalized).toBe(false);
    });
  });

  describe('JobsService.getLandingPopularJobs DB fallback & JobsService.getRecommendedJobs', () => {
    function createHarness(options?: {
      jobs?: any[];
      onlineCvs?: any[];
      uploadedCvs?: any[];
      careerProfile?: any;
      subscriber?: any;
      userApps?: any[];
      appCounts?: Array<{ jobId: string; cnt: number }>;
      isJobRecommendation?: boolean;
    }) {
      const jobs = options?.jobs || [];
      const qbJobs: any = {
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getMany: jest.fn(async () => jobs),
      };
      const qbAppCounts: any = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        getRawMany: jest.fn(async () => options?.appCounts || []),
      };

      const applicationRepo: any = {
        find: jest.fn(async () => options?.userApps || []),
        createQueryBuilder: jest.fn(() => qbAppCounts),
      };
      const userCvRepo: any = {
        findOne: jest.fn(async () => (options?.uploadedCvs || [])[0] || null),
        find: jest.fn(async () => options?.uploadedCvs || []),
      };
      const onlineCvRepo: any = {
        findOne: jest.fn(async () => (options?.onlineCvs || [])[0] || null),
        find: jest.fn(async () => options?.onlineCvs || []),
      };
      const careerProfileRepo: any = {
        findOne: jest.fn(async () => options?.careerProfile || null),
      };
      const subscriberRepo: any = {
        findOne: jest.fn(async () => options?.subscriber || null),
      };
      const usersService: any = {
        findOne: jest.fn(async () => ({
          _id: 'cand-1',
          isJobRecommendation: options?.isJobRecommendation ?? true,
          address: 'Quận Cầu Giấy, Hà Nội',
        })),
      };
      const elasticsearchService: any = {
        searchLandingPopularJobs: jest.fn(async () => ({
          jobs: [],
          total: 0,
          isPersonalized: false,
        })),
      };
      const redisService: any = {
        getValue: jest.fn(async () => null),
        setValue: jest.fn(async () => undefined),
      };
      const activeJobQueryService: any = {
        createActiveQuery: jest.fn(() => qbJobs),
      };

      const service = new JobsService(
        {} as any,
        redisService,
        {} as any,
        applicationRepo,
        userCvRepo,
        onlineCvRepo,
        {} as any,
        usersService,
        {} as any,
        {} as any,
        activeJobQueryService,
        {} as any,
        elasticsearchService,
        undefined,
        careerProfileRepo,
        subscriberRepo,
      );

      return { service };
    }

    it('falls back to PostgreSQL active jobs in getLandingPopularJobs when Elasticsearch returns empty', async () => {
      const { service } = createHarness({
        jobs: [
          {
            _id: 'j-db-1',
            name: 'React Frontend Developer',
            company: { _id: 'c1', name: 'Alpha Tech' },
            isHot: true,
            isFeatured: true,
            createdAt: new Date(),
          },
        ],
      });

      const res = await service.getLandingPopularJobs({ page: 1, limit: 9 });
      expect(res.meta.total).toBe(1);
      expect(res.result[0]._id).toBe('j-db-1');
    });

    it('ranks jobs by skills/title/location across CV + CareerProfile + Subscriber, respects cvSource, and excludes applied jobs', async () => {
      const { service } = createHarness({
        onlineCvs: [
          {
            _id: 'cv-fe',
            isPrimary: true,
            title: 'Frontend Developer',
            position: 'ReactJS Developer',
            address: 'Hà Nội',
            expectedSalaryVndMonthly: 20000000,
            skills: [{ name: 'ReactJS', description: '' }, { name: 'TypeScript', description: '' }],
            projects: [],
          },
          {
            _id: 'cv-be',
            isPrimary: false,
            title: 'Backend Java Engineer',
            position: 'Java Spring Developer',
            address: 'Đà Nẵng',
            skills: [{ name: 'Java', description: '' }, { name: 'Spring Boot', description: '' }],
            projects: [],
          },
        ],
        uploadedCvs: [
          {
            _id: 'ucv-1',
            parseStatus: CVParseStatus.READY,
            skills: ['Next.js'],
          },
        ],
        subscriber: {
          skills: [{ name: 'TailwindCSS' }],
        },
        userApps: [{ jobId: 'job-applied' }],
        jobs: [
          {
            _id: 'job-applied',
            name: 'Frontend Engineer (React / TS)',
            skills: ['React', 'TypeScript'],
            location: 'Hà Nội',
            salary: 25000000,
            workingModel: 'Onsite',
            company: { _id: 'c1', name: 'Comp 1' },
            createdAt: new Date(),
          },
          {
            _id: 'job-fe',
            name: 'Senior Frontend Developer (ReactJS / TypeScript)',
            skills: ['React', 'TypeScript', 'TailwindCSS'],
            location: 'Hà Nội',
            salary: 25000000,
            workingModel: 'Hybrid',
            company: { _id: 'c2', name: 'Comp 2' },
            createdAt: new Date(),
          },
          {
            _id: 'job-java',
            name: 'Java Backend Developer',
            skills: ['Java', 'Spring Boot'],
            location: 'Đà Nẵng',
            salary: 22000000,
            workingModel: 'Onsite',
            company: { _id: 'c3', name: 'Comp 3' },
            createdAt: new Date(),
          },
        ],
      });

      const autoRes = await service.getRecommendedJobs(
        { _id: 'cand-1', role: Role.USER } as any,
        { cvSource: 'auto', excludeApplied: true },
      );

      expect(autoRes.meta.recommendationMode).toBe('PERSONALIZED');
      expect(autoRes.result.map((j) => j._id)).toEqual(['job-fe', 'job-java']);
      expect(autoRes.result[0]._id).toBe('job-fe');
      expect(autoRes.result[0].matchScore).toBeGreaterThan(autoRes.result[1].matchScore);
      expect(autoRes.result[0].matchedSkills).toEqual(
        expect.arrayContaining(['React', 'TypeScript', 'TailwindCSS']),
      );

      // Switching specifically to Java Backend CV re-ranks Java job first and includes applied when toggled
      const beRes = await service.getRecommendedJobs(
        { _id: 'cand-1', role: Role.USER } as any,
        { cvSource: 'online:cv-be', excludeApplied: false },
      );
      expect(beRes.result[0]._id).toBe('job-java');
      expect(beRes.result.some((j) => j._id === 'job-applied' && j.isApplied)).toBe(true);
    });

    it('falls back to popular jobs sorted by applicantCount DESC when candidate has no CV or skills', async () => {
      const { service } = createHarness({
        jobs: [
          {
            _id: 'job-new-low',
            name: 'Kế toán nội bộ',
            skills: ['Excel'],
            isHot: false,
            company: { _id: 'c1', name: 'Comp A' },
            createdAt: new Date(),
          },
          {
            _id: 'job-very-popular',
            name: 'Fullstack Engineer',
            skills: ['React', 'Node.js'],
            isHot: true,
            company: { _id: 'c2', name: 'Comp B' },
            createdAt: new Date(Date.now() - 86400000),
          },
        ],
        appCounts: [
          { jobId: 'job-new-low', cnt: 1 },
          { jobId: 'job-very-popular', cnt: 14 },
        ],
      });

      const res = await service.getRecommendedJobs(
        { _id: 'cand-1', role: Role.USER } as any,
      );

      expect(res.meta.recommendationMode).toBe('POPULAR_FALLBACK');
      expect(res.meta.hasProfileData).toBe(false);
      expect(res.result[0]._id).toBe('job-very-popular');
      expect(res.result[0].applicantCount).toBe(14);
    });

    it('does not treat WITHDRAWN or REJECTED applications as currently applied in recommendations', async () => {
      const { service } = createHarness({
        onlineCvs: [
          {
            _id: 'cv-fe',
            isPrimary: true,
            title: 'Frontend Developer',
            position: 'React Developer',
            skills: [{ name: 'React', description: '' }],
          },
        ],
        userApps: [
          { jobId: 'job-withdrawn', status: 'WITHDRAWN' },
          { jobId: 'job-rejected', status: 'REJECTED' },
          { jobId: 'job-passed', status: 'SUITABLE' },
        ],
        jobs: [
          {
            _id: 'job-withdrawn',
            name: 'React Developer (Withdrawn)',
            skills: ['React'],
            company: { _id: 'c1', name: 'Comp 1' },
            createdAt: new Date(),
          },
          {
            _id: 'job-rejected',
            name: 'React Developer (Rejected)',
            skills: ['React'],
            company: { _id: 'c2', name: 'Comp 2' },
            createdAt: new Date(),
          },
          {
            _id: 'job-passed',
            name: 'React Developer (Passed)',
            skills: ['React'],
            company: { _id: 'c3', name: 'Comp 3' },
            createdAt: new Date(),
          },
        ],
      });

      const res = await service.getRecommendedJobs(
        { _id: 'cand-1', role: Role.USER } as any,
        { excludeApplied: true },
      );

      expect(res.result.map((j) => j._id)).toEqual([
        'job-withdrawn',
        'job-rejected',
      ]);
      expect(res.result.every((j) => j.isApplied === false)).toBe(true);
    });

    it('computes real landing stats (activeJobs, activeCompanies, candidates, categoryCounts, partners) and caches them', async () => {
      const qbCount: any = {
        getCount: jest.fn(async () => 1040),
      };
      const qbRows: any = {
        select: jest.fn().mockReturnThis(),
        getMany: jest.fn(async () => [
          { _id: 'j1', name: 'Backend Engineer', categories: ['Công nghệ Thông tin'] },
          { _id: 'j2', name: 'SEO Specialist', categories: ['Marketing & Truyền thông'] },
          { _id: 'j3', name: 'Nurse Specialist', categories: ['Y tế & Sức khỏe'] },
        ]),
      };
      const qbPartners: any = {
        leftJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        groupBy: jest.fn().mockReturnThis(),
        addGroupBy: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        limit: jest.fn().mockReturnThis(),
        getRawMany: jest.fn(async () => [
          { _id: 'c1', name: 'Viettel Solutions', logo: 'logo.png', isPremium: true, openJobs: 20 },
        ]),
      };
      const activeJobQueryService: any = {
        createActiveQuery: jest
          .fn()
          .mockReturnValueOnce(qbCount)
          .mockReturnValueOnce(qbRows),
      };
      const companyRepo: any = {
        count: jest.fn(async () => 52),
        createQueryBuilder: jest.fn(() => qbPartners),
      };
      const userRepo: any = {
        count: jest.fn(async () => 26),
      };
      const redisService: any = {
        getValue: jest.fn(async () => null),
        setValue: jest.fn(async () => undefined),
      };

      const service = new JobsService(
        {} as any,
        redisService,
        companyRepo,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        {} as any,
        activeJobQueryService,
        {} as any,
        {} as any,
        undefined,
        undefined,
        undefined,
        userRepo,
      );

      const stats = await service.getLandingStats();
      expect(stats.activeJobs).toBe(1040);
      expect(stats.activeCompanies).toBe(52);
      expect(stats.candidates).toBe(26);
      expect(stats.categoryCounts.it).toBe(1);
      expect(stats.categoryCounts.marketing).toBe(1);
      expect(stats.categoryCounts.healthcare).toBe(1);
      expect(stats.partners).toEqual([
        { _id: 'c1', name: 'Viettel Solutions', logo: 'logo.png', isPremium: true, openJobs: 20 },
      ]);
      expect(redisService.setValue).toHaveBeenCalledWith(
        'jobs:landing-stats',
        stats,
        60,
      );
    });
  });
});
