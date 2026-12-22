import { ApplicationStatus } from 'src/applications/entities/application.entity';
import { CVParseStatus } from 'src/usercvs/cv-parse-status';
import {
  CVProcessingProcessor,
  CVProcessingJobData,
  consentIdempotencyKey,
} from 'src/ai-matching/cv-processing.processor';
import {
  onlineCvContentHash,
  onlineCvContentVersion,
} from 'src/online-cvs/online-cv-snapshot.utils';
import { getJobSourceVersion } from 'src/job-indexing/job-indexing.normalization';
import { CVProcessingStatus } from 'src/ai-matching/entities/cv-match-result.entity';
import { Role } from 'src/decorator/customize';
import { PremiumPlan } from 'src/users/entities/user.entity';

function assessment(requiredScore: number | null = 1) {
  return {
    version: 'requirement-evidence-v1',
    criteria:
      requiredScore === null
        ? []
        : [
            {
              id: 'r1',
              label: 'Canonical job description',
              priority: 'required',
              status: 'met',
              jd_excerpt: 'Canonical job description',
              cv_excerpt: 'canonical CV text must never be in the queue',
            },
          ],
    required: {
      total: requiredScore === null ? 0 : 1,
      met: requiredScore === null ? 0 : 1,
      not_met: 0,
      unknown: 0,
    },
    preferred: { total: 0, met: 0, not_met: 0, unknown: 0 },
    required_score: requiredScore,
    extraction_degraded: requiredScore === null,
  };
}

describe('CVProcessingProcessor', () => {
  const ids = {
    result: '00000000-0000-4000-8000-000000000001',
    cv: '00000000-0000-4000-8000-000000000002',
    application: '00000000-0000-4000-8000-000000000003',
    user: '00000000-0000-4000-8000-000000000004',
    job: '00000000-0000-4000-8000-000000000005',
  };
  const company = {
    _id: '00000000-0000-4000-8000-000000000006',
    name: 'Acme',
    isActive: true,
    isDeleted: false,
    deletedAt: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  } as any;
  const job = {
    _id: ids.job,
    name: 'Backend Engineer',
    description: 'Canonical job description',
    skills: ['TypeScript', 'NestJS'],
    level: 'senior',
    company: { _id: company._id, name: company.name },
    createdBy: { _id: 'creator' },
    isDeleted: false,
    deletedAt: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  } as any;
  const jobSourceVersion = getJobSourceVersion(job, company);
  const data: CVProcessingJobData = {
    cvMatchResultId: ids.result,
    cvId: ids.cv,
    applicationId: ids.application,
    userId: ids.user,
    jobId: ids.job,
    cvContentVersion: 'cv-v1',
    contentHash: 'a'.repeat(64),
    jobSourceVersion,
    aiRankingConsentGranted: true,
    aiRankingConsentVersion: 'application-ai-ranking-v1',
    aiRankingConsentPolicyHash: 'b'.repeat(64),
    consentIdempotencyKey: consentIdempotencyKey(
      ids.application,
      'cv-v1',
      jobSourceVersion,
    ),
  };

  function setup() {
    const creator = {
      role: Role.HR,
      company: { _id: company._id },
      isPremium: true,
      premiumPlan: PremiumPlan.HR_PREMIUM,
      premiumExpiresAt: new Date(Date.now() + 86400000),
    };
    const resultRepo = {
      manager: {
        getRepository: () => ({
          findOne: jest
            .fn()
            .mockImplementation(({ where }) =>
              Promise.resolve(
                where._id === 'creator' ? creator : { _id: ids.user },
              ),
            ),
        }),
      },
      findOne: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const cvRepo = { findOne: jest.fn() };
    const jobRepo = { findOne: jest.fn() };
    const companyRepo = { findOne: jest.fn() };
    const applicationRepo = { findOne: jest.fn() };
    const aiServiceClient = { matchCv: jest.fn() };
    const processor = new CVProcessingProcessor(
      aiServiceClient as any,
      resultRepo as any,
      cvRepo as any,
      jobRepo as any,
      companyRepo as any,
      applicationRepo as any,
    );
    return {
      creator,
      processor,
      resultRepo,
      cvRepo,
      jobRepo,
      companyRepo,
      applicationRepo,
      aiServiceClient,
    };
  }

  function canonicalRecords() {
    return {
      result: {
        _id: ids.result,
        cvId: ids.cv,
        userId: ids.user,
        applicationId: ids.application,
        jobId: ids.job,
        contentHash: data.contentHash,
        jobSourceVersion: data.jobSourceVersion,
        isDeleted: false,
        deletedAt: null,
        status: CVProcessingStatus.PENDING,
      },
      cv: {
        _id: ids.cv,
        userId: ids.user,
        contentVersion: data.cvContentVersion,
        contentHash: data.contentHash,
        parseStatus: CVParseStatus.READY,
        parserVersion: 'llm-facts-v2',
        parsedText: 'canonical CV text must never be in the queue',
        skills: ['TypeScript'],
        isDeleted: false,
        deletedAt: null,
      },
      application: {
        companyId: company._id,
        _id: ids.application,
        cvId: ids.cv,
        userId: ids.user,
        jobId: ids.job,
        isDeleted: false,
        deletedAt: null,
        status: ApplicationStatus.PENDING,
        aiRankingConsentGranted: true,
        aiRankingConsentVersion: data.aiRankingConsentVersion,
        aiRankingConsentPolicyHash: data.aiRankingConsentPolicyHash,
        aiRankingConsentAt: new Date(),
      },
      job: { ...job },
      company: { ...company },
    };
  }

  it.each(['cv-job-match-v2', 'cv-job-match-v3', 'requirement-evidence-v1'])(
    'reprocesses unchanged completed hashes only when scoring pipeline is old: %s',
    async (scoringVersion) => {
      const h = setup();
      const r = canonicalRecords();
      h.resultRepo.findOne.mockResolvedValue({
        ...r.result,
        status: CVProcessingStatus.COMPLETED,
        scoringVersion,
        normalizationVersion: 'skill-normalization-v2',
        compatibility: { assessment: assessment() },
        cv: r.cv,
        job: r.job,
        application: r.application,
      });
      h.companyRepo.findOne.mockResolvedValue(r.company);
      const process = jest
        .spyOn(h.processor, 'handleProcessCV')
        .mockResolvedValue({ success: false, stale: true });
      await h.processor.handleReprocessCV({
        data: { cvMatchResultId: ids.result },
      } as never);
      expect(process).toHaveBeenCalledTimes(
        scoringVersion === 'requirement-evidence-v1' ? 0 : 1,
      );
      expect(h.resultRepo.update).toHaveBeenCalledTimes(
        scoringVersion === 'requirement-evidence-v1' ? 0 : 1,
      );
    },
  );

  it.each([CVProcessingStatus.COMPLETED, CVProcessingStatus.PROCESSING])(
    'never relabels a delayed legacy %s result as fresh without invalidation',
    async (status) => {
      const h = setup();
      const r = canonicalRecords();
      r.result.status = status;
      const legacy = {
        ...r.result,
        cv: { ...r.cv, contentHash: 'c'.repeat(64) },
        job: r.job,
        application: r.application,
      };
      h.companyRepo.findOne.mockResolvedValue(r.company);
      h.resultRepo.findOne.mockResolvedValue(legacy);
      // Stop after the transition: the normal handler must perform inference.
      const process = jest
        .spyOn(h.processor, 'handleProcessCV')
        .mockResolvedValue({ success: false, stale: true });
      await h.processor.handleReprocessCV({
        data: { cvMatchResultId: ids.result },
      } as any);
      if (status === CVProcessingStatus.PROCESSING) {
        expect(h.resultRepo.update).not.toHaveBeenCalled();
        expect(process).not.toHaveBeenCalled();
      } else {
        expect(h.resultRepo.update).toHaveBeenCalledWith(
          expect.objectContaining({
            _id: ids.result,
            status: CVProcessingStatus.COMPLETED,
            contentHash: data.contentHash,
            jobSourceVersion: data.jobSourceVersion,
          }),
          expect.objectContaining({
            status: CVProcessingStatus.PENDING,
            contentHash: 'c'.repeat(64),
            matchScore: 0,
          }),
        );
        expect(process).toHaveBeenCalledTimes(1);
      }
    },
  );

  it('does not disturb an active generation that wins the legacy invalidation race', async () => {
    const h = setup();
    const r = canonicalRecords();
    h.resultRepo.findOne.mockResolvedValue({
      ...r.result,
      cv: r.cv,
      job: r.job,
      application: r.application,
    });
    h.companyRepo.findOne.mockResolvedValue(r.company);
    h.resultRepo.update.mockResolvedValue({ affected: 0 });
    const process = jest.spyOn(h.processor, 'handleProcessCV');
    await h.processor.handleReprocessCV({
      data: { cvMatchResultId: ids.result },
    } as any);
    expect(process).not.toHaveBeenCalled();
    expect(h.resultRepo.update.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        status: CVProcessingStatus.PENDING,
        contentHash: data.contentHash,
        jobSourceVersion: data.jobSourceVersion,
      }),
    );
  });

  it.each(['free', 'expired', 'company mismatch'])(
    'blocks inference for %s creator',
    async (reason) => {
      const h = setup();
      const r = canonicalRecords();
      h.resultRepo.findOne.mockResolvedValue(r.result);
      h.cvRepo.findOne.mockResolvedValue(r.cv);
      h.jobRepo.findOne.mockResolvedValue(r.job);
      h.companyRepo.findOne.mockResolvedValue(r.company);
      h.applicationRepo.findOne.mockResolvedValue(r.application);
      if (reason === 'free') h.creator.premiumPlan = PremiumPlan.FREE;
      if (reason === 'expired') h.creator.premiumExpiresAt = new Date(0);
      if (reason === 'company mismatch') h.creator.company._id = 'unrelated';
      await expect(
        h.processor.handleProcessCV({ data } as any),
      ).resolves.toEqual({ success: false, stale: true });
      expect(h.aiServiceClient.matchCv).not.toHaveBeenCalled();
    },
  );

  it.each(['expired', 'revoked'])(
    'discards inference if %s before persistence',
    async (reason) => {
      const h = setup();
      const r = canonicalRecords();
      h.resultRepo.findOne.mockResolvedValue(r.result);
      h.cvRepo.findOne.mockResolvedValue(r.cv);
      h.jobRepo.findOne.mockResolvedValue(r.job);
      h.companyRepo.findOne.mockResolvedValue(r.company);
      h.applicationRepo.findOne.mockResolvedValue(r.application);
      h.aiServiceClient.matchCv.mockImplementation(async () => {
        if (reason === 'expired') h.creator.premiumExpiresAt = new Date(0);
        else r.application.aiRankingConsentGranted = false;
        return { overall_score: 0.9 };
      });
      await expect(
        h.processor.handleProcessCV({ data } as any),
      ).resolves.toEqual({ success: false, stale: true });
      expect(
        h.resultRepo.update.mock.calls.some(
          ([, update]) => update.status === CVProcessingStatus.COMPLETED,
        ),
      ).toBe(false);
    },
  );

  it.each(['v1', 'cv-job-match-v3'])(
    'rejects a legacy %s response without an assessment rather than silently using its score',
    async (scoringVersion) => {
      const h = setup();
      const r = canonicalRecords();
      h.resultRepo.findOne.mockResolvedValue(r.result);
      h.cvRepo.findOne.mockResolvedValue(r.cv);
      h.jobRepo.findOne.mockResolvedValue(r.job);
      h.companyRepo.findOne.mockResolvedValue(r.company);
      h.applicationRepo.findOne.mockResolvedValue(r.application);
      h.aiServiceClient.matchCv.mockResolvedValue({
        overall_score: 0.99,
        scoring_version: scoringVersion,
        components: {},
      });
      await expect(
        h.processor.handleProcessCV({ data } as never),
      ).rejects.toMatchObject({
        code: 'AI_INVALID_RESPONSE',
      });
      expect(
        h.resultRepo.update.mock.calls.some(
          ([, update]) => update.status === CVProcessingStatus.COMPLETED,
        ),
      ).toBe(false);
      expect(h.resultRepo.update).toHaveBeenCalledWith(
        expect.objectContaining({ status: CVProcessingStatus.PROCESSING }),
        {
          status: CVProcessingStatus.FAILED,
          errorMessage: 'AI_INVALID_RESPONSE',
        },
      );
    },
  );

  it.each(['requirement-evidence-v1'])(
    'reloads canonical records and persists validated %s assessment',
    async (scoringVersion) => {
      const setupResult = setup();
      const records = canonicalRecords();
      setupResult.resultRepo.findOne.mockResolvedValue(records.result);
      setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
      setupResult.jobRepo.findOne.mockResolvedValue(records.job);
      setupResult.companyRepo.findOne.mockResolvedValue(records.company);
      setupResult.applicationRepo.findOne.mockResolvedValue(
        records.application,
      );
      setupResult.aiServiceClient.matchCv.mockResolvedValue({
        assessment: assessment(),
        overall_score: 0.8,
        matched_skills: ['TypeScript'],
        missing_required_skills: ['NestJS'],
        strengths: [],
        gaps: [],
        explanation: 'matched',
        components: {},
        scoring_version: scoringVersion,
        semantic_component_version: 'v1',
        degraded: false,
      });

      const response = await setupResult.processor.handleProcessCV({
        data,
      } as any);

      expect(response).toEqual({ success: true, matchScore: 1 });
      expect(setupResult.resultRepo.update).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          scoringVersion,
          normalizationVersion: 'skill-normalization-v2',
          matchScore: 1,
          compatibility: expect.objectContaining({ assessment: assessment() }),
          status: CVProcessingStatus.COMPLETED,
        }),
      );
      expect(setupResult.applicationRepo.findOne).toHaveBeenCalledWith({
        where: { _id: ids.application },
      });
      expect(setupResult.aiServiceClient.matchCv).toHaveBeenCalledWith({
        identity: expect.objectContaining({
          request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          trace_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
          operation_attempt_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        }),
        cv_id: ids.cv,
        job_id: ids.job,
        content_hash: data.contentHash,
        content_version: data.cvContentVersion,
        job_source_version: data.jobSourceVersion,
        idempotency_key: data.consentIdempotencyKey,
        locale: 'en',
        evidence_input: {
          cv_text: records.cv.parsedText,
          jd_text: records.job.description,
        },
        candidate: expect.objectContaining({ skills: ['TypeScript'] }),
        job: expect.objectContaining({
          required_skills: [],
        }),
      });
      const aiRequest = setupResult.aiServiceClient.matchCv.mock.calls[0][0];
      expect(aiRequest.candidate).not.toHaveProperty('parsedText');
      expect(aiRequest.job).not.toHaveProperty('description');
      expect(aiRequest).not.toHaveProperty('applicationId');
      expect(aiRequest).not.toHaveProperty('userId');
    },
  );

  it('passes explicit structured CV and job fields without deriving protected traits', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    Object.assign(records.cv, {
      yearsExperience: 6,
      parsedText: 'Explicit TypeScript experience',
      groundedFacts: [
        {
          kind: 'skill',
          value: 'TypeScript',
          excerpt: 'Explicit TypeScript experience',
        },
      ],
      level: 'senior',
      location: 'Hanoi',
      workModes: ['hybrid'],
    });
    Object.assign(records.job, {
      preferredSkills: ['Docker'],
      minYearsExperience: 3,
      maxYearsExperience: 8,
      workMode: 'hybrid',
    });
    const structuredJobSourceVersion = getJobSourceVersion(
      records.job,
      records.company,
    );
    records.result.jobSourceVersion = structuredJobSourceVersion;
    const structuredData = {
      ...data,
      jobSourceVersion: structuredJobSourceVersion,
      consentIdempotencyKey: consentIdempotencyKey(
        ids.application,
        data.cvContentVersion,
        structuredJobSourceVersion,
      ),
    };
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne.mockResolvedValue(records.company);
    setupResult.applicationRepo.findOne.mockResolvedValue(records.application);
    setupResult.aiServiceClient.matchCv.mockResolvedValue({
      assessment: assessment(),
      overall_score: 0.8,
      matched_skills: ['TypeScript'],
      missing_required_skills: ['NestJS'],
      strengths: [],
      gaps: [],
      explanation: 'matched',
      components: {
        location: { score: 1, weight: 0, available: true, evidence: [] },
        work_mode: { score: 1, weight: 0, available: true, evidence: [] },
      },
      scoring_version: 'v1',
      semantic_component_version: 'v1',
      degraded: false,
    });

    await setupResult.processor.handleProcessCV({
      data: structuredData,
    } as any);

    expect(setupResult.aiServiceClient.matchCv).toHaveBeenCalledWith(
      expect.objectContaining({
        candidate: {
          skills: ['TypeScript'],
          years_experience: 6,
          level: 'senior',
          location: 'Hanoi',
          work_modes: ['hybrid'],
        },
        evidence_input: expect.objectContaining({
          cv_facts: [
            {
              kind: 'skill',
              value: 'TypeScript',
              excerpt: 'Explicit TypeScript experience',
            },
          ],
        }),
        job: {
          required_skills: [],
          preferred_skills: ['Docker'],
          min_years_experience: 3,
          max_years_experience: 8,
          level: 'senior',
          location: null,
          work_modes: ['hybrid'],
        },
      }),
    );
  });

  it('ignores stored facts from the previous parser version', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    Object.assign(records.cv, {
      parserVersion: 'llm-facts-v1',
      parsedText: 'Legacy CV uses TypeScript',
      groundedFacts: [
        {
          kind: 'skill',
          value: 'TypeScript',
          excerpt: 'Legacy CV uses TypeScript',
        },
      ],
    });
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne.mockResolvedValue(records.company);
    setupResult.applicationRepo.findOne.mockResolvedValue(records.application);
    setupResult.aiServiceClient.matchCv.mockResolvedValue({
      assessment: assessment(),
      overall_score: 0,
      matched_skills: [],
      missing_required_skills: [],
      strengths: [],
      gaps: [],
      explanation: '',
      components: {},
      scoring_version: 'v1',
      semantic_component_version: 'v1',
      degraded: true,
    });

    await setupResult.processor.handleProcessCV({ data } as any);

    expect(setupResult.aiServiceClient.matchCv).toHaveBeenCalledWith(
      expect.objectContaining({
        evidence_input: expect.objectContaining({
          cv_text: 'Legacy CV uses TypeScript',
        }),
      }),
    );
    expect(
      setupResult.aiServiceClient.matchCv.mock.calls[0][0].evidence_input,
    ).not.toHaveProperty('cv_facts');
  });

  it('persists location and work-mode compatibility components', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne.mockResolvedValue(records.company);
    setupResult.applicationRepo.findOne.mockResolvedValue(records.application);
    setupResult.aiServiceClient.matchCv.mockResolvedValue({
      assessment: assessment(),
      overall_score: 0.8,
      matched_skills: ['TypeScript'],
      missing_required_skills: [],
      strengths: [],
      gaps: [],
      explanation: 'matched',
      components: {
        location: {
          score: 1,
          weight: 0,
          available: true,
          evidence: ['location match=true'],
        },
        work_mode: {
          score: 0,
          weight: 0,
          available: true,
          evidence: ['work mode overlap=false'],
        },
      },
      scoring_version: 'v1',
      semantic_component_version: 'v1',
      degraded: false,
    });

    await setupResult.processor.handleProcessCV({ data } as any);

    const persisted = setupResult.resultRepo.update.mock.calls.at(-1)[1];
    expect(persisted.compatibility).toEqual(
      expect.objectContaining({
        location: expect.objectContaining({ available: true, score: 1 }),
        workMode: expect.objectContaining({ available: true, score: 0 }),
      }),
    );
  });

  it.each([
    ['missing application', 'applicationRepo', null],
    ['deleted CV', 'cvRepo', { ...canonicalRecords().cv, isDeleted: true }],
    [
      'deleted application',
      'applicationRepo',
      { ...canonicalRecords().application, isDeleted: true },
    ],
    [
      'unauthorized application owner',
      'applicationRepo',
      {
        ...canonicalRecords().application,
        userId: '00000000-0000-4000-8000-000000000006',
      },
    ],
    [
      'stale CV content',
      'cvRepo',
      { ...canonicalRecords().cv, contentVersion: 'cv-v2' },
    ],
    [
      'stale job version',
      'jobRepo',
      {
        ...canonicalRecords().job,
        updatedAt: new Date('2026-01-02T00:00:00Z'),
      },
    ],
  ])('skips %s before calling AI', async (_name, record, value) => {
    const setupResult = setup();
    const records = canonicalRecords();
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne.mockResolvedValue(records.company);
    setupResult.applicationRepo.findOne.mockResolvedValue(records.application);
    if (record === 'applicationRepo')
      setupResult.applicationRepo.findOne.mockResolvedValue(value);
    if (record === 'cvRepo')
      setupResult.cvRepo.findOne.mockResolvedValue(value);
    if (record === 'jobRepo')
      setupResult.jobRepo.findOne.mockResolvedValue(value);

    await expect(
      setupResult.processor.handleProcessCV({ data } as any),
    ).resolves.toEqual({
      success: false,
      stale: true,
    });
    expect(setupResult.aiServiceClient.matchCv).not.toHaveBeenCalled();
  });

  it('fences a company change discovered after the AI call', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    const changedCompany = {
      ...records.company,
      updatedAt: new Date('2026-01-02T00:00:00Z'),
    };
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne
      .mockResolvedValueOnce(records.company)
      .mockResolvedValueOnce(changedCompany);
    setupResult.applicationRepo.findOne.mockResolvedValue(records.application);
    setupResult.aiServiceClient.matchCv.mockResolvedValue({
      assessment: assessment(null),
      overall_score: 0.8,
      matched_skills: [],
      missing_required_skills: [],
      strengths: [],
      gaps: [],
      explanation: 'matched',
      components: {},
      scoring_version: 'v1',
      semantic_component_version: 'v1',
      degraded: false,
    });

    await expect(
      setupResult.processor.handleProcessCV({ data } as any),
    ).resolves.toEqual({ success: false, stale: true });
    expect(setupResult.resultRepo.update).toHaveBeenCalledTimes(2);
    expect(setupResult.aiServiceClient.matchCv).toHaveBeenCalledTimes(1);
  });

  it('skips before AI when the canonical company is missing', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne.mockResolvedValue(null);
    setupResult.applicationRepo.findOne.mockResolvedValue(records.application);

    await expect(
      setupResult.processor.handleProcessCV({ data } as any),
    ).resolves.toEqual({ success: false, stale: true });
    expect(setupResult.aiServiceClient.matchCv).not.toHaveBeenCalled();
  });

  it('skips reprocessing when the canonical company is missing', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    setupResult.resultRepo.findOne.mockResolvedValue({
      _id: ids.result,
      job: records.job,
      cv: records.cv,
      application: records.application,
    });
    setupResult.companyRepo.findOne.mockResolvedValue(null);

    await expect(
      setupResult.processor.handleReprocessCV({
        data: { cvMatchResultId: ids.result },
      } as any),
    ).resolves.toEqual({ success: false, stale: true });
    expect(setupResult.aiServiceClient.matchCv).not.toHaveBeenCalled();
  });

  it('skips a revoked or policy-mismatched application consent', async () => {
    const setupResult = setup();
    const records = canonicalRecords();
    setupResult.resultRepo.findOne.mockResolvedValue(records.result);
    setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
    setupResult.jobRepo.findOne.mockResolvedValue(records.job);
    setupResult.companyRepo.findOne.mockResolvedValue(records.company);
    setupResult.applicationRepo.findOne.mockResolvedValue({
      ...records.application,
      aiRankingConsentGranted: false,
    });

    await expect(
      setupResult.processor.handleProcessCV({ data } as any),
    ).resolves.toEqual({
      success: false,
      stale: true,
    });
    expect(setupResult.aiServiceClient.matchCv).not.toHaveBeenCalled();
  });

  it('processes and reprocesses an OnlineCV application directly via onlineCvRepo', async () => {
    const setupResult = setup();
    const onlineCvRepo = { findOne: jest.fn() };
    Object.assign(setupResult.processor, { onlineCvRepo });
    const onlineCvId = '00000000-0000-4000-8000-000000000088';
    const onlineCv = {
      _id: onlineCvId,
      userId: ids.user,
      title: 'Backend Online CV',
      position: 'Backend Engineer',
      skills: [
        { name: 'TypeScript', description: '' },
        { name: 'PostgreSQL', description: '' },
      ],
      contentVersion: 2,
      isDeleted: false,
      deletedAt: null,
    };
    const hash = onlineCvContentHash(onlineCv);
    const version = onlineCvContentVersion(onlineCv);
    const jobSourceVersion = getJobSourceVersion(job, company);
    const onlineData = {
      ...data,
      cvId: null,
      onlineCvId,
      cvContentVersion: version,
      contentHash: hash,
      jobSourceVersion,
      consentIdempotencyKey: consentIdempotencyKey(
        ids.application,
        version,
        jobSourceVersion,
      ),
    };
    setupResult.resultRepo.findOne.mockResolvedValue({
      _id: ids.result,
      cvId: null,
      onlineCvId,
      userId: ids.user,
      applicationId: ids.application,
      jobId: ids.job,
      contentHash: hash,
      jobSourceVersion,
      isDeleted: false,
      deletedAt: null,
      status: CVProcessingStatus.PENDING,
    });
    onlineCvRepo.findOne.mockResolvedValue(onlineCv);
    setupResult.jobRepo.findOne.mockResolvedValue({ ...job });
    setupResult.companyRepo.findOne.mockResolvedValue({ ...company });
    setupResult.applicationRepo.findOne.mockResolvedValue({
      ...canonicalRecords().application,
      cvId: null,
      onlineCvId,
      companyId: company._id,
    });
    setupResult.aiServiceClient.matchCv.mockResolvedValue({
      overall_score: 0.91,
      assessment: assessment(null),
      matched_skills: ['TypeScript'],
      missing_required_skills: [],
      strengths: ['Strong TypeScript'],
      gaps: [],
      explanation: 'Strong fit',
      scoring_version: 'cv-job-match-v3',
      semantic_component_version: 'semantic-v1',
      degraded: false,
      components: {},
    });

    const outcome = await setupResult.processor.handleProcessCV({
      data: onlineData,
      attemptsMade: 0,
    } as any);
    expect(outcome).toEqual({ success: false, matchScore: null });
    expect(setupResult.resultRepo.update.mock.calls.at(-1)[1]).toEqual(
      expect.objectContaining({
        matchScore: 0,
        errorMessage: 'EVIDENCE_EXTRACTION_DEGRADED_V2',
        status: CVProcessingStatus.FAILED,
        compatibility: expect.objectContaining({
          assessment: assessment(null),
        }),
      }),
    );
    expect(setupResult.cvRepo.findOne).not.toHaveBeenCalled();
    expect(setupResult.aiServiceClient.matchCv).toHaveBeenCalledWith(
      expect.objectContaining({
        cv_id: onlineCvId,
        content_hash: hash,
        content_version: version,
      }),
    );
  });

  it.each([
    [ApplicationStatus.INTERVIEWING, true],
    [ApplicationStatus.SUITABLE, true],
    [ApplicationStatus.REJECTED, false],
    [ApplicationStatus.WITHDRAWN, false],
  ])(
    'evaluates eligibility for application status %s -> eligible=%s',
    async (status, shouldProcess) => {
      const setupResult = setup();
      const records = canonicalRecords();
      records.application.status = status;
      setupResult.resultRepo.findOne.mockResolvedValue(records.result);
      setupResult.cvRepo.findOne.mockResolvedValue(records.cv);
      setupResult.jobRepo.findOne.mockResolvedValue(records.job);
      setupResult.companyRepo.findOne.mockResolvedValue(records.company);
      setupResult.applicationRepo.findOne.mockResolvedValue(
        records.application,
      );
      setupResult.aiServiceClient.matchCv.mockResolvedValue({
        assessment: assessment(),
        overall_score: 0.77,
        matched_skills: ['TypeScript'],
        missing_required_skills: [],
        strengths: [],
        gaps: [],
        explanation: 'matched',
        scoring_version: 'cv-job-match-v3',
        semantic_component_version: 'v1',
        degraded: false,
        components: {},
      });

      const outcome = await setupResult.processor.handleProcessCV({
        data,
        attemptsMade: 0,
      } as any);
      if (shouldProcess) {
        expect(outcome).toEqual({ success: true, matchScore: 1 });
        expect(setupResult.aiServiceClient.matchCv).toHaveBeenCalledTimes(1);
      } else {
        expect(outcome).toEqual({ success: false, stale: true });
        expect(setupResult.aiServiceClient.matchCv).not.toHaveBeenCalled();
      }
    },
  );
});
