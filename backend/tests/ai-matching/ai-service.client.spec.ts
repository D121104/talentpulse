import axios from 'axios';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { generateKeyPairSync } from 'crypto';
import {
  AiServiceClient,
  JobIndexDeleteRequest,
  JobIndexUpsertRequest,
} from 'src/ai-matching/ai-service.client';

jest.mock('axios');
const request = axios.request as jest.Mock;
const config = (values: Record<string, string>) => new ConfigService(values);
const parseRequest = {
  cv_id: '00000000-0000-4000-8000-000000000001',
  filename: 'cv.pdf',
  media_type: 'application/pdf' as const,
  content_base64: 'JVBERi0=',
  content_version: 1,
};
const matchRequest = {
  identity: {
    request_id: '00000000-0000-4000-8000-000000000011',
    trace_id: '00000000-0000-4000-8000-000000000012',
    operation_attempt_id: '00000000-0000-4000-8000-000000000013',
  },
  cv_id: '00000000-0000-4000-8000-000000000001',
  job_id: '00000000-0000-4000-8000-000000000002',
  content_hash: 'a'.repeat(64),
  content_version: 'cv-content-v1',
  job_source_version: 'job-source-v1',
  idempotency_key: 'cv-match:00000000-0000-4000-8000-000000000001:fixture-v1',
  locale: 'en',
  job: {
    required_skills: ['TypeScript'],
  },
  evidence_input: { cv_text: 'TypeScript', jd_text: 'Required TypeScript' },
};
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const auth = {
  AI_SERVICE_URL: 'https://ai.internal',
  AI_SERVICE_ISSUER: 'backend',
  AI_SERVICE_AUDIENCE: 'ai',
  AI_SERVICE_JWT_ALGORITHM: 'RS256',
  AI_SERVICE_JWT_PRIVATE_KEY: privateKey
    .export({ type: 'pkcs8', format: 'pem' })
    .toString(),
};

const parseResponse = {
  cv_id: parseRequest.cv_id,
  content_version: parseRequest.content_version,
  media_type: parseRequest.media_type,
  content_sha256: 'a'.repeat(64),
  extracted_text: 'text',
  text_char_count: 4,
  parser_version: 'v1',
};
const matchResponse = {
  request_id: matchRequest.identity.request_id,
  trace_id: matchRequest.identity.trace_id,
  operation_attempt_id: matchRequest.identity.operation_attempt_id,
  cv_id: matchRequest.cv_id,
  job_id: matchRequest.job_id,
  content_hash: matchRequest.content_hash,
  content_version: matchRequest.content_version,
  job_source_version: matchRequest.job_source_version,
  idempotency_key: matchRequest.idempotency_key,
  locale: matchRequest.locale,
  overall_score: 1,
  degraded: false,
  scoring_version: 'requirement-evidence-v1',
  assessment: {
    criteria: [
      {
        id: 'r1',
        label: 'TypeScript',
        priority: 'required',
        status: 'met',
        jd_excerpt: 'Required TypeScript',
        cv_excerpt: 'TypeScript',
      },
    ],
    required: { met: 1, not_met: 0, unknown: 0, total: 1 },
    preferred: { met: 0, not_met: 0, unknown: 0, total: 0 },
    required_score: 1,
    extraction_degraded: false,
    version: 'requirement-evidence-v1',
  },
};
const cvDraftRequest = {
  identity: {
    request_id: '00000000-0000-4000-8000-000000000011',
    trace_id: '00000000-0000-4000-8000-000000000012',
    operation_attempt_id: '00000000-0000-4000-8000-000000000013',
  },
  candidate: {
    candidate_id: '00000000-0000-4000-8000-000000000001',
    full_name: 'Jane Doe',
    email: 'jane@example.com',
    phone: '+84123456789',
    link: null,
    address: 'Hanoi',
    headline: 'Backend Engineer',
    career_objective: 'Build reliable services',
    skills: ['TypeScript'],
    experience: [
      {
        company_name: 'Acme',
        position: 'Backend Engineer',
        start_date: '2020-01',
        end_date: null,
        description: 'Built APIs',
      },
    ],
    education: [
      {
        school_name: 'University',
        degree: 'BSc',
        major: 'Computer Science',
        start_date: '2016-01',
        end_date: '2020-01',
        description: null,
      },
    ],
    projects: [
      {
        project_name: 'TalentPulse',
        role: 'Developer',
        start_date: '2021-01',
        end_date: null,
        description: 'Recruitment platform',
        technologies: ['TypeScript'],
      },
    ],
    certificates: ['AWS Certified Developer'],
    activities: ['Mentored interns'],
    awards: ['Engineering award'],
  },
  job: {
    job_id: '00000000-0000-4000-8000-000000000002',
    title: 'Senior Backend Engineer',
    company_name: 'Acme',
    description: 'Build reliable APIs',
    location: 'Hanoi',
    work_mode: 'hybrid',
    level: 'senior',
    required_skills: ['TypeScript'],
    preferred_skills: ['PostgreSQL'],
  },
  template_type: 'template1' as const,
  locale: 'en',
  source_version: 'profile-v1',
  content_version: 1,
  consent_version: 'consent-v1',
};
const cvDraftResponse = {
  request_id: cvDraftRequest.identity.request_id,
  trace_id: cvDraftRequest.identity.trace_id,
  operation_attempt_id: cvDraftRequest.identity.operation_attempt_id,
  candidate_id: cvDraftRequest.candidate.candidate_id,
  target_job_id: cvDraftRequest.job.job_id,
  template_type: cvDraftRequest.template_type,
  generation_mode: 'EDITOR_ONLY' as const,
  full_name: 'Jane Doe',
  title: 'Senior Backend Engineer',
  position: 'Backend Engineer',
  email: 'jane@example.com',
  phone: '+84123456789',
  link: null,
  address: 'Hanoi',
  career_objective: 'Build reliable services',
  education: [
    {
      school_name: 'University',
      degree: 'BSc',
      major: 'Computer Science',
      start_date: '2016-01',
      end_date: '2020-01',
      description: null,
    },
  ],
  projects: [
    {
      project_name: 'TalentPulse',
      role: 'Developer',
      start_date: '2021-01',
      end_date: null,
      description: 'Recruitment platform',
      technologies: ['TypeScript'],
      bullets: ['Delivered the recruitment platform'],
      source_index: 0,
    },
  ],
  work_experience: [
    {
      company_name: 'Acme',
      position: 'Backend Engineer',
      start_date: '2020-01',
      end_date: null,
      description: 'Built APIs',
      bullets: ['Delivered reliable APIs'],
      source_index: 0,
    },
  ],
  skills: [{ name: 'Programming', description: 'TypeScript' }],
  activities: ['Mentored interns'],
  certificates: ['AWS Certified Developer'],
  awards: ['Engineering award'],
  section_order: [
    'objective',
    'education',
    'experience',
    'projects',
    'skills',
    'activities',
    'certificates',
    'awards',
  ],
  warnings: [],
  generated_by: 'fastapi',
  source_version: cvDraftRequest.source_version,
  content_version: cvDraftRequest.content_version,
};

const claimsFromRequest = (requestConfig: {
  headers?: Record<string, string>;
}) => {
  const token = requestConfig.headers?.Authorization?.replace('Bearer ', '');
  if (!token) throw new Error('Missing service token');
  const payload = token.split('.')[1];
  return JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
    scope: string;
    sub: string;
  };
};
const scopeFromRequest = (requestConfig: {
  headers?: Record<string, string>;
}) => claimsFromRequest(requestConfig).scope;

describe('AiServiceClient', () => {
  beforeEach(() => request.mockReset());
  it('checks FastAPI health without signing a provider request', async () => {
    const client = new AiServiceClient(
      config({ AI_SERVICE_URL: 'https://ai.internal' }),
    );
    request.mockResolvedValue({ status: 200, data: { status: 'ok' } });

    await expect(client.checkReadiness()).resolves.toBe(true);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
        url: 'https://ai.internal/health',
        timeout: 1000,
      }),
    );
    expect(request.mock.calls[0][0].headers).toBeUndefined();
  });

  it('uses the bounded extended timeout for local Ollama calls', async () => {
    const client = new AiServiceClient(
      config({
        ...auth,
        NODE_ENV: 'development',
        AI_SERVICE_TIMEOUT_MS: '180000',
      }),
    );
    request.mockResolvedValue({ status: 200, data: parseResponse });

    await client.parseCv(parseRequest);

    expect(request.mock.calls[0][0].timeout).toBe(180000);
  });

  it('gives CV matching enough time for bounded evidence extraction', async () => {
    const client = new AiServiceClient(
      config({ ...auth, AI_SERVICE_TIMEOUT_MS: '10000' }),
    );
    request.mockResolvedValue({ status: 200, data: matchResponse });

    await client.matchCv(matchRequest);

    expect(request.mock.calls[0][0].timeout).toBe(65000);
  });

  it('uses the bounded parser timeout outside local runtimes', async () => {
    const previousNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'demo';
    try {
      const client = new AiServiceClient(
        config({
          ...auth,
          AI_SERVICE_TIMEOUT_MS: '180000',
        }),
      );
      request.mockResolvedValue({ status: 200, data: parseResponse });

      await client.parseCv(parseRequest);

      expect(request.mock.calls[0][0].timeout).toBe(90000);
    } finally {
      if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = previousNodeEnv;
    }
  });

  it('sanitizes FastAPI health failures and keeps the timeout bounded', async () => {
    const client = new AiServiceClient(
      config({ AI_SERVICE_URL: 'https://ai.internal' }),
    );
    request.mockRejectedValue(
      Object.assign(new Error('provider secret'), { code: 'ETIMEDOUT' }),
    );

    await expect(client.checkReadiness(60000)).resolves.toBe(false);
    expect(request.mock.calls[0][0].timeout).toBe(1000);
  });

  it('emits the exact default service subject', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({ status: 200, data: parseResponse });

    await client.parseCv(parseRequest);

    expect(claimsFromRequest(request.mock.calls[0][0])).toMatchObject({
      sub: 'talentpulse-backend',
      scope: 'cv:parse',
    });
  });

  it('emits a configured service subject unchanged with the endpoint scope', async () => {
    const client = new AiServiceClient(
      config({ ...auth, AI_SERVICE_JWT_SUBJECT: 'configured-ai-client' }),
    );
    request.mockResolvedValue({ status: 200, data: parseResponse });

    await client.parseCv(parseRequest);

    expect(claimsFromRequest(request.mock.calls[0][0])).toMatchObject({
      sub: 'configured-ai-client',
      scope: 'cv:parse',
    });
  });

  it('uses endpoint-specific default scopes and does not reuse tokens across scopes', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({ status: 200, data: parseResponse });

    await client.parseCv(parseRequest);
    const parseToken = request.mock.calls[0][0].headers.Authorization;
    await client.parseCv(parseRequest);
    const parseTokenAgain = request.mock.calls[1][0].headers.Authorization;

    request.mockResolvedValue({ status: 200, data: matchResponse });
    await client.matchCv(matchRequest);
    const matchToken = request.mock.calls[2][0].headers.Authorization;

    request.mockResolvedValue({ status: 200, data: { results: [] } });
    await client.retrieveRag({ query: 'jobs' });
    const retrieveToken = request.mock.calls[3][0].headers.Authorization;

    request.mockResolvedValue({ status: 200, data: { answer: 'result' } });
    await client.generateRag({ query: 'jobs' });
    const generateToken = request.mock.calls[4][0].headers.Authorization;

    expect(scopeFromRequest(request.mock.calls[0][0])).toBe('cv:parse');
    expect(scopeFromRequest(request.mock.calls[2][0])).toBe('cv:match');
    expect(scopeFromRequest(request.mock.calls[3][0])).toBe('rag:retrieve');
    expect(scopeFromRequest(request.mock.calls[4][0])).toBe('rag:generate');
    expect(parseTokenAgain).toBe(parseToken);
    expect(
      new Set([parseToken, matchToken, retrieveToken, generateToken]).size,
    ).toBe(4);
  });
  it('uses configured operation scopes exactly', async () => {
    const client = new AiServiceClient(
      config({
        ...auth,
        AI_CV_PARSE_SCOPE: 'internal:parse',
        AI_CV_MATCH_SCOPE: 'internal:match',
        AI_RAG_RETRIEVE_SCOPE: 'internal:retrieve',
        AI_RAG_GENERATE_SCOPE: 'internal:generate',
      }),
    );
    request.mockResolvedValue({ status: 200, data: parseResponse });
    await client.parseCv(parseRequest);
    expect(scopeFromRequest(request.mock.calls[0][0])).toBe('internal:parse');

    request.mockResolvedValue({ status: 200, data: matchResponse });
    await client.matchCv(matchRequest);
    expect(scopeFromRequest(request.mock.calls[1][0])).toBe('internal:match');

    request.mockResolvedValue({ status: 200, data: { results: [] } });
    await client.retrieveRag({ query: 'jobs' });
    expect(scopeFromRequest(request.mock.calls[2][0])).toBe(
      'internal:retrieve',
    );

    request.mockResolvedValue({ status: 200, data: { answer: 'result' } });
    await client.generateRag({ query: 'jobs' });
    expect(scopeFromRequest(request.mock.calls[3][0])).toBe(
      'internal:generate',
    );
  });
  it('rejects missing authentication configuration without making a request', async () => {
    await expect(
      new AiServiceClient(
        new ConfigService({ AI_SERVICE_URL: 'https://ai.internal' }),
      ).parseCv(parseRequest),
    ).rejects.toMatchObject({ code: 'AI_SERVICE_NOT_CONFIGURED' });
    expect(request).not.toHaveBeenCalled();
  });
  it('maps timeout and provider errors to sanitized codes', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockRejectedValueOnce(
      Object.assign(new Error('secret'), {
        code: 'ETIMEDOUT',
        isAxiosError: true,
        toJSON: () => ({}),
      }),
    );
    await expect(client.matchCv(matchRequest)).rejects.toMatchObject({
      code: 'AI_SERVICE_TIMEOUT',
      message: 'AI service request timed out',
    });
    request.mockResolvedValueOnce({
      status: 422,
      data: { detail: { code: 'parse_failed', message: 'private details' } },
    });
    await expect(client.matchCv(matchRequest)).rejects.toMatchObject({
      code: 'AI_SERVICE_REJECTED',
      message: 'AI service rejected the request',
    });
  });

  it.each([
    [502, 'generation_invalid_output', 'AI_INVALID_RESPONSE'],
    [504, 'generation_timeout', 'AI_SERVICE_TIMEOUT'],
    [422, 'invalid_request', 'AI_SERVICE_REJECTED'],
  ])('classifies RAG HTTP %s (%s)', async (status, code, expected) => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValueOnce({ status, data: { code } });

    await expect(
      client.generateRag({ intent: 'JOB_SEARCH' }),
    ).rejects.toMatchObject({ code: expected });
  });

  it('gives RAG generation a longer deadline without extending retrieval', async () => {
    const client = new AiServiceClient(config(auth));
    const signal = new AbortController().signal;
    request.mockResolvedValue({ status: 200, data: {} });

    await client.retrieveRag({ query: 'tìm việc làm backend ở Hà Nội' });
    await client.generateRag({ intent: 'JOB_SEARCH' }, { signal });

    expect(request.mock.calls[0][0].timeout).toBe(10_000);
    expect(request.mock.calls[1][0].timeout).toBe(30_000);
    expect(request.mock.calls[1][0].signal).toBe(signal);
  });
  it('accepts the complete eight-section FastAPI CV draft response', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({ status: 200, data: cvDraftResponse });

    await expect(client.generateCvDraft(cvDraftRequest)).resolves.toEqual(
      cvDraftResponse,
    );
    expect(request.mock.calls[0][0].data).toEqual(cvDraftRequest);
  });

  it('forwards the remaining CV deadline to the trusted review endpoint', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({
      status: 200,
      data: {
        implementation: 'agent',
        draft: cvDraftResponse,
        review_metadata: {
          source_refs_by_path: {},
          field_origins_by_path: {},
          omissions_by_path: [],
        },
      },
    });

    await expect(
      client.generateCvDraftReview(cvDraftRequest, { timeoutMs: 45_000 }),
    ).resolves.toMatchObject({ implementation: 'agent' });

    expect(request.mock.calls[0][0]).toMatchObject({
      timeout: 45_000,
      headers: {
        'X-Cv-Review-Metadata': 'true',
        'X-Cv-Generation-Timeout-Ms': '45000',
      },
    });
  });

  it('logs CV rejection codes with correlation IDs but no provider message', async () => {
    const client = new AiServiceClient(config(auth));
    const privateMessage = 'private CV text from provider response';
    const warning = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    request.mockResolvedValue({
      status: 502,
      data: { code: 'cv_generation_provider_failed', message: privateMessage },
    });

    await expect(client.generateCvDraft(cvDraftRequest)).rejects.toMatchObject({
      code: 'AI_SERVICE_REJECTED',
    });

    const diagnostic = warning.mock.calls
      .map(([message]) => String(message))
      .find((message) => message.includes('cv_ai_service_rejected'));
    expect(diagnostic).toContain(cvDraftRequest.identity.request_id);
    expect(diagnostic).toContain(cvDraftRequest.identity.trace_id);
    expect(diagnostic).toContain(cvDraftRequest.identity.operation_attempt_id);
    expect(diagnostic).toContain('cv_generation_provider_failed');
    expect(diagnostic).not.toContain(privateMessage);
    warning.mockRestore();
  });

  it('preserves commas and semicolons inside whole owned skill members', async () => {
    const client = new AiServiceClient(config(auth));
    const members = [
      'C, C++',
      'Cloud; data',
      'English (TOEIC 590; speaking, reading)',
    ];
    const input = {
      ...cvDraftRequest,
      candidate: { ...cvDraftRequest.candidate, skills: members },
    };
    const data = {
      ...cvDraftResponse,
      skills: [{ name: 'Owned skills', description: members.join('; ') }],
    };
    request.mockResolvedValue({ status: 200, data });
    await expect(client.generateCvDraft(input)).resolves.toEqual(data);
  });

  it('accepts the comma-separated skill groups returned by the FastAPI agent', async () => {
    const client = new AiServiceClient(config(auth));
    const input = {
      ...cvDraftRequest,
      candidate: { ...cvDraftRequest.candidate, skills: ['C, C++', 'Python'] },
    };
    const data = {
      ...cvDraftResponse,
      skills: [{ name: 'Programming', description: 'C, C++, Python' }],
    };
    request.mockResolvedValue({ status: 200, data });

    await expect(client.generateCvDraft(input)).resolves.toEqual(data);
  });

  it.each([
    ['Giao tiếp tốt', 'Good communication'],
    ['Problem Solving', 'Giải quyết vấn đề'],
    ['Team collaboration', 'Hợp tác nhóm'],
    [' English  (TOEIC  590) ', ' Tiếng Anh  (TOEIC  590) '],
    ['C,  C++', 'C,  C++'],
  ])('accepts only owned approved display %s', async (source, display) => {
    const client = new AiServiceClient(config(auth));
    const input = {
      ...cvDraftRequest,
      candidate: { ...cvDraftRequest.candidate, skills: [source] },
    };
    const data = {
      ...cvDraftResponse,
      skills: [{ name: 'Skills', description: display }],
    };
    request.mockResolvedValue({ status: 200, data });
    await expect(client.generateCvDraft(input)).resolves.toEqual(data);
  });

  it.each([
    ['Giao tiếp tốt', 'Excellent leadership'],
    ['Giao tiếp tốt', 'Good communication (advanced)'],
    ['English (TOEIC  590)', 'Tiếng Anh (TOEIC  650)'],
    ['English (basic)', 'Tiếng Anh (cơ bản)'],
    ['Python', 'Rust'],
    ['Python', 'Tiếng Anh'],
    ['Giao tiếp tốt', 'Giải quyết vấn đề'],
    ['English (TOEIC  590)', 'Tiếng Anh'],
  ])('rejects unowned mapped detail %s', async (source, display) => {
    const client = new AiServiceClient(config(auth));
    const input = {
      ...cvDraftRequest,
      candidate: { ...cvDraftRequest.candidate, skills: [source] },
    };
    request.mockResolvedValue({
      status: 200,
      data: {
        ...cvDraftResponse,
        skills: [{ name: 'Skills', description: display }],
      },
    });
    await expect(client.generateCvDraft(input)).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
  });

  it('does not translate an owned certificate title as an ordinary skill label', async () => {
    const client = new AiServiceClient(config(auth));
    const input = {
      ...cvDraftRequest,
      candidate: {
        ...cvDraftRequest.candidate,
        skills: [],
        certificates: ['English (TOEIC 590)'],
      },
    };
    request.mockResolvedValue({
      status: 200,
      data: {
        ...cvDraftResponse,
        skills: [{ name: 'Languages', description: 'Tiếng Anh (TOEIC 590)' }],
      },
    });
    await expect(client.generateCvDraft(input)).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
  });

  it.each([
    'Rust',
    'TypeScript; React',
    'TypeScript, React',
    'TypeScript, ',
    'English (TOEIC 590)',
  ])('rejects unowned grouped value %s', async (description) => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({
      status: 200,
      data: { ...cvDraftResponse, skills: [{ name: 'Skills', description }] },
    });
    await expect(client.generateCvDraft(cvDraftRequest)).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
  });

  it('rejects a review draft when the claimed skill is only in the job requirements', async () => {
    const client = new AiServiceClient(config(auth));
    const input = {
      ...cvDraftRequest,
      job: { ...cvDraftRequest.job, required_skills: ['React'] },
    };
    request.mockResolvedValue({
      status: 200,
      data: {
        implementation: 'agent',
        draft: {
          ...cvDraftResponse,
          skills: [{ name: 'Frontend', description: 'React' }],
        },
        review_metadata: {
          source_refs_by_path: {
            '/skills/0/description': ['/job/required_skills/0'],
          },
          field_origins_by_path: { '/skills/0/description': 'SOURCE' },
          omissions_by_path: [],
        },
      },
    });

    await expect(client.generateCvDraftReview(input)).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
  });

  it('allows a language exam qualification only when the source certificate owns it', async () => {
    const client = new AiServiceClient(config(auth));
    const input = {
      ...cvDraftRequest,
      candidate: {
        ...cvDraftRequest.candidate,
        skills: [],
        certificates: ['TOEIC 590'],
      },
    };
    const data = {
      ...cvDraftResponse,
      skills: [{ name: 'Languages', description: 'TOEIC 590' }],
    };
    request.mockResolvedValue({ status: 200, data });
    await expect(client.generateCvDraft(input)).resolves.toEqual(data);
  });

  it.each([[undefined], [-1], [1], [0.5], [0, 0], [0, 0, 0, 0]])(
    'indices %j',
    async (...indices) => {
      const client = new AiServiceClient(config(auth));
      request.mockResolvedValue({
        status: 200,
        data: {
          ...cvDraftResponse,
          work_experience: indices.map((source_index) => ({
            ...cvDraftResponse.work_experience[0],
            source_index,
          })),
        },
      });
      await expect(
        client.generateCvDraft(cvDraftRequest),
      ).rejects.toMatchObject({ code: 'AI_INVALID_RESPONSE' });
    },
  );

  it('validates the shared CV match golden fixture and preserves its metadata', async () => {
    const fixture = JSON.parse(
      readFileSync(
        resolve(__dirname, '../../../contracts/cv-match-v1.json'),
        'utf8',
      ),
    ) as { request: typeof matchRequest; response: typeof matchResponse };
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({ status: 200, data: fixture.response });

    await expect(client.matchCv(fixture.request)).resolves.toEqual(
      fixture.response,
    );
    expect(request.mock.calls[0][0].data).toEqual(fixture.request);
  });

  it('rejects response identity/version mismatches and unsupported fields', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({
      status: 200,
      data: {
        cv_id: '00000000-0000-4000-8000-000000000003',
        content_version: 1,
        media_type: 'application/pdf',
        content_sha256: 'a'.repeat(64),
        extracted_text: 'text',
        text_char_count: 4,
        parser_version: 'v1',
      },
    });
    await expect(client.parseCv(parseRequest)).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
    });
  });
});

const jobIndexUpsertRequest: JobIndexUpsertRequest = {
  identity: {
    request_id: '00000000-0000-4000-8000-000000000011',
    trace_id: '00000000-0000-4000-8000-000000000012',
    operation_attempt_id: '00000000-0000-4000-8000-000000000013',
  },
  job: {
    job_id: '00000000-0000-4000-8000-000000000002',
    title: 'Backend Engineer',
    description: 'Build APIs',
    skills: ['PostgreSQL', 'TypeScript'],
    company_id: '00000000-0000-4000-8000-000000000001',
    company_name: 'Acme',
    location: 'Hanoi',
    level: 'senior',
    work_mode: null,
    employment_type: null,
    salary: 100,
    salary_currency: null,
    start_date: '2025-01-01T00:00:00.000Z',
    end_date: '2027-01-01T00:00:00.000Z',
    start_date_epoch_ms: 1735689600000,
    end_date_epoch_ms: 1798761600000,
    is_active: true,
    is_deleted: false,
    company_is_active: true,
    company_is_deleted: false,
  },
  idempotency_key: 'job-index:JOB_CHANGED:job-1:source:demo-v1',
  source_version: 'source-version',
  representation_version: 'demo-v1',
  content_hash: 'b'.repeat(64),
};

const jobIndexDeleteRequest: JobIndexDeleteRequest = {
  identity: jobIndexUpsertRequest.identity,
  job_id: jobIndexUpsertRequest.job.job_id,
  idempotency_key: jobIndexUpsertRequest.idempotency_key,
  source_version: jobIndexUpsertRequest.source_version,
  representation_version: jobIndexUpsertRequest.representation_version,
};

function jobIndexResponse(
  request: JobIndexUpsertRequest | JobIndexDeleteRequest,
  operation: 'UPSERT' | 'DELETE',
  status:
    | 'INDEXED'
    | 'DELETED'
    | 'ALREADY_DELETED'
    | 'SKIPPED_INACTIVE' = operation === 'UPSERT' ? 'INDEXED' : 'DELETED',
) {
  const jobId = 'job_id' in request ? request.job_id : request.job.job_id;
  return {
    request_id: request.identity.request_id,
    trace_id: request.identity.trace_id,
    operation_attempt_id: request.identity.operation_attempt_id,
    job_id: jobId,
    operation,
    status,
    source_version: request.source_version,
    representation_version: request.representation_version,
    point_id: '00000000-0000-4000-8000-000000000022',
    content_hash:
      operation === 'UPSERT'
        ? status === 'SKIPPED_INACTIVE'
          ? null
          : (request as JobIndexUpsertRequest).content_hash
        : null,
    embedding_provider: 'cohere',
    embedding_model: 'cohere.embed-multilingual-v3',
    embedding_dimensions: 1024,
    embedded: operation === 'UPSERT' && status !== 'SKIPPED_INACTIVE',
  };
}

describe('AiServiceClient job indexing boundary', () => {
  beforeEach(() => request.mockReset());

  it('sends exact upsert JSON and the jobs:index scope', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({
      status: 200,
      data: jobIndexResponse(jobIndexUpsertRequest, 'UPSERT'),
    });

    await client.upsertJob(jobIndexUpsertRequest);

    const requestConfig = request.mock.calls[0][0];
    expect(requestConfig.url).toBe(
      'https://ai.internal/internal/v1/index/jobs/upsert',
    );
    expect(requestConfig.method).toBe('POST');
    expect(requestConfig.data).toEqual(jobIndexUpsertRequest);
    expect(scopeFromRequest(requestConfig)).toBe('jobs:index');
    expect(requestConfig.timeout).toBe(10000);
  });

  it('sends exact delete JSON and reuses the jobs:index token', async () => {
    const client = new AiServiceClient(config(auth));
    request
      .mockResolvedValueOnce({
        status: 200,
        data: jobIndexResponse(jobIndexDeleteRequest, 'DELETE'),
      })
      .mockResolvedValueOnce({
        status: 200,
        data: jobIndexResponse(
          jobIndexDeleteRequest,
          'DELETE',
          'ALREADY_DELETED',
        ),
      });

    await client.deleteJob(jobIndexDeleteRequest);
    await client.deleteJob(jobIndexDeleteRequest);

    expect(request.mock.calls[0][0].url).toBe(
      'https://ai.internal/internal/v1/index/jobs/delete',
    );
    expect(request.mock.calls[0][0].data).toEqual(jobIndexDeleteRequest);
    expect(scopeFromRequest(request.mock.calls[0][0])).toBe('jobs:index');
    expect(request.mock.calls[1][0].headers.Authorization).toBe(
      request.mock.calls[0][0].headers.Authorization,
    );
  });

  it('uses a configured jobs:index scope', async () => {
    const client = new AiServiceClient(
      config({ ...auth, AI_JOB_INDEX_SCOPE: 'internal:jobs-index' }),
    );
    request.mockResolvedValue({
      status: 200,
      data: jobIndexResponse(jobIndexUpsertRequest, 'UPSERT'),
    });

    await client.upsertJob(jobIndexUpsertRequest);

    expect(scopeFromRequest(request.mock.calls[0][0])).toBe(
      'internal:jobs-index',
    );
  });

  it('sanitizes timeout, 4xx, 5xx and auth errors', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockRejectedValueOnce(
      Object.assign(new Error('private timeout details'), {
        code: 'ETIMEDOUT',
      }),
    );
    await expect(client.upsertJob(jobIndexUpsertRequest)).rejects.toMatchObject(
      {
        code: 'AI_SERVICE_TIMEOUT',
        message: 'AI service request timed out',
        retryable: true,
      },
    );

    request.mockResolvedValueOnce({ status: 422, data: { detail: 'secret' } });
    await expect(client.upsertJob(jobIndexUpsertRequest)).rejects.toMatchObject(
      {
        code: 'AI_SERVICE_REJECTED',
        message: 'AI service rejected the request',
        retryable: false,
      },
    );

    request.mockResolvedValueOnce({ status: 503, data: { detail: 'secret' } });
    await expect(client.deleteJob(jobIndexDeleteRequest)).rejects.toMatchObject(
      {
        code: 'AI_SERVICE_REJECTED',
        message: 'AI service rejected the request',
        retryable: true,
      },
    );

    request.mockResolvedValueOnce({ status: 401, data: { detail: 'secret' } });
    await expect(client.deleteJob(jobIndexDeleteRequest)).rejects.toMatchObject(
      {
        code: 'AI_SERVICE_AUTH_FAILED',
        message: 'AI service authentication failed',
      },
    );
  });

  it('accepts SKIPPED_INACTIVE as a terminal successful upsert', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValue({
      status: 200,
      data: jobIndexResponse(
        jobIndexUpsertRequest,
        'UPSERT',
        'SKIPPED_INACTIVE',
      ),
    });

    await expect(
      client.upsertJob(jobIndexUpsertRequest),
    ).resolves.toMatchObject({
      status: 'SKIPPED_INACTIVE',
      operation: 'UPSERT',
      embedded: false,
      content_hash: null,
    });
  });

  it('rejects malformed job index responses', async () => {
    const client = new AiServiceClient(config(auth));
    request.mockResolvedValueOnce({
      status: 200,
      data: {
        ...jobIndexResponse(jobIndexUpsertRequest, 'UPSERT'),
        job_id: '00000000-0000-4000-8000-000000000099',
      },
    });
    await expect(client.upsertJob(jobIndexUpsertRequest)).rejects.toMatchObject(
      {
        code: 'AI_INVALID_RESPONSE',
      },
    );

    request.mockResolvedValueOnce({
      status: 200,
      data: {
        ...jobIndexResponse(jobIndexDeleteRequest, 'DELETE'),
        unsupported: true,
      },
    });
    await expect(client.deleteJob(jobIndexDeleteRequest)).rejects.toMatchObject(
      {
        code: 'AI_INVALID_RESPONSE',
      },
    );

    request.mockResolvedValueOnce({
      status: 200,
      data: {
        ...jobIndexResponse(jobIndexUpsertRequest, 'UPSERT'),
        content_hash: 'a'.repeat(64),
      },
    });
    await expect(client.upsertJob(jobIndexUpsertRequest)).rejects.toMatchObject(
      {
        code: 'AI_INVALID_RESPONSE',
      },
    );

    request.mockResolvedValueOnce({
      status: 200,
      data: {
        ...jobIndexResponse(jobIndexUpsertRequest, 'UPSERT'),
        representation_version: 'local-ollama-qwen3-embedding-4b-2560-v2',
      },
    });
    await expect(client.upsertJob(jobIndexUpsertRequest)).rejects.toMatchObject(
      {
        code: 'AI_INVALID_RESPONSE',
      },
    );
  });
});
