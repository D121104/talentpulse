import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import JobApplyModal from '../../src/components/jobs/JobApplyModal';
import AppliedJobsPage from '../../src/pages/candidate/AppliedJobsPage';
import { CandidateManagementTab } from '../../src/pages/employer/tabs/CandidateManagementTab';
import { applicationCsv } from '../../src/lib/applicationCsv';
import { resolveApplicationAiScoreStatus } from '../../src/lib/hrMatchingAnalysis';
import { vi as viDict } from '../../src/i18n/vi';
import { applicationsApi } from '../../src/lib/applicationsApi';
import { userCvApi, onlineCvApi } from '../../src/lib/cvApi';
import { employerApi } from '../../src/lib/employerApi';
import { userApi } from '../../src/lib/userApi';

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

const mockSocket = {
  on: vi.fn(),
  off: vi.fn(),
  emit: vi.fn(),
  connected: true,
};

function lookupKey(obj: Record<string, any>, path: string): string | undefined {
  const parts = path.split('.');
  let cur: any = obj;
  for (const part of parts) {
    if (!cur || typeof cur !== 'object') return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => lookupKey(viDict as any, key) ?? key,
    i18n: { resolvedLanguage: 'vi' },
  }),
}));

vi.mock('../../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'cand-1', name: 'Nguyen Van A', email: 'a@test.vn', role: 'USER' },
    accessToken: 'token-123',
    status: 'authenticated',
  }),
}));

vi.mock('../../src/context/ToastContext', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));

vi.mock('../../src/lib/socket', () => ({
  getNotificationSocket: () => mockSocket,
}));

vi.mock('../../src/components/layout/Header', () => ({
  default: () => <div data-testid="mock-header" />,
}));

vi.mock('../../src/components/layout/Footer', () => ({
  default: () => <div data-testid="mock-footer" />,
}));

vi.mock('../../src/lib/applicationsApi', () => ({
  applicationsApi: {
    create: vi.fn(),
    mine: vi.fn(),
    withdraw: vi.fn(),
    remind: vi.fn(),
  },
}));

vi.mock('../../src/lib/cvApi', () => ({
  userCvApi: { findAll: vi.fn(), create: vi.fn() },
  onlineCvApi: { findAll: vi.fn() },
  fileUploadApi: { uploadCvFile: vi.fn() },
}));

vi.mock('../../src/lib/userApi', () => ({
  userApi: {
    getMyEntitlements: vi.fn(),
  },
}));

vi.mock('../../src/lib/employerApi', async () => {
  const actual = await vi.importActual<typeof import('../../src/lib/employerApi')>(
    '../../src/lib/employerApi',
  );
  return {
    ...actual,
    employerApi: {
      ...actual.employerApi,
      getHrJobs: vi.fn(),
      getApplications: vi.fn(),
      getApplicationsByJob: vi.fn(),
      getAIRankedCandidates: vi.fn(),
      getApplicationDetail: vi.fn(),
      markApplicationAsViewed: vi.fn(),
      getInterviews: vi.fn(),
    },
  };
});

describe('Application AI consent checkbox & HR displays', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(userCvApi.findAll).mockResolvedValue([
      {
        _id: 'cv-1',
        title: 'Backend CV',
        url: 'https://cdn.test/cv.pdf',
        fileType: 'pdf',
        isPrimary: true,
        updatedAt: '2026-10-01T00:00:00Z',
        createdAt: '2026-10-01T00:00:00Z',
      } as any,
    ]);
    vi.mocked(onlineCvApi.findAll).mockResolvedValue([]);
    vi.mocked(applicationsApi.create).mockResolvedValue({
      _id: 'app-1',
      createdAt: '2026-10-01T00:00:00Z',
    });
    vi.mocked(employerApi.getInterviews).mockResolvedValue([]);
    vi.mocked(userApi.getMyEntitlements).mockResolvedValue({
      limits: { canExportAiScores: true },
    } as any);
  });

  it('pre-checks the AI consent checkbox in JobApplyModal and sends explicit true or false', async () => {
    const job = {
      _id: 'job-1',
      name: 'Senior NestJS Engineer',
      salary: 30000000,
      company: { _id: 'comp-1', name: 'TalentPulse Co.' },
    } as any;

    const { rerender } = render(
      <MemoryRouter>
        <JobApplyModal job={job} isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>,
    );

    const checkbox = (await screen.findByRole('checkbox', {
      name: /Cho phép AI phân tích và chấm điểm CV cho công việc này/i,
    })) as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    const submitBtn = screen.getByRole('button', { name: /Nộp hồ sơ ngay/i });
    await waitFor(() => expect(submitBtn.hasAttribute('disabled')).toBe(false));
    fireEvent.click(submitBtn);

    await waitFor(() =>
      expect(applicationsApi.create).toHaveBeenCalledWith(
        expect.objectContaining({
          cvId: 'cv-1',
          jobId: 'job-1',
          companyId: 'comp-1',
          aiRankingConsent: true,
        }),
        'token-123',
      ),
    );

    rerender(
      <MemoryRouter>
        <JobApplyModal job={job} isOpen={false} onClose={vi.fn()} />
      </MemoryRouter>,
    );
    rerender(
      <MemoryRouter>
        <JobApplyModal job={{ ...job, _id: 'job-2' }} isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>,
    );

    const resetCheckbox = (await screen.findByRole('checkbox', {
      name: /Cho phép AI phân tích và chấm điểm CV cho công việc này/i,
    })) as HTMLInputElement;
    expect(resetCheckbox.checked).toBe(true);

    fireEvent.click(resetCheckbox);
    expect(resetCheckbox.checked).toBe(false);
    expect(screen.getByText(/Bạn đang tắt chấm điểm AI/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Nộp hồ sơ ngay/i }));
    await waitFor(() =>
      expect(applicationsApi.create).toHaveBeenLastCalledWith(
        expect.objectContaining({
          jobId: 'job-2',
          aiRankingConsent: false,
        }),
        'token-123',
      ),
    );
  });

  it('renders read-only AI consent checkboxes on AppliedJobsPage', async () => {
    vi.mocked(applicationsApi.mine).mockResolvedValue([
      {
        _id: 'app-yes',
        status: 'PENDING',
        aiRankingConsentGranted: true,
        createdAt: '2026-10-01T00:00:00Z',
        job: { _id: 'j1', name: 'Job Yes AI' },
        company: { _id: 'c1', name: 'Comp A' },
      },
      {
        _id: 'app-no',
        status: 'PENDING',
        aiRankingConsentGranted: false,
        createdAt: '2026-10-02T00:00:00Z',
        job: { _id: 'j2', name: 'Job No AI' },
        company: { _id: 'c2', name: 'Comp B' },
      },
    ]);

    render(
      <MemoryRouter>
        <AppliedJobsPage />
      </MemoryRouter>,
    );

    const yesCheckbox = (await screen.findByLabelText(
      'Cho phép AI chấm điểm cho đơn ứng tuyển Job Yes AI',
    )) as HTMLInputElement;
    const noCheckbox = screen.getByLabelText(
      'Cho phép AI chấm điểm cho đơn ứng tuyển Job No AI',
    ) as HTMLInputElement;

    expect(yesCheckbox.disabled).toBe(true);
    expect(yesCheckbox.checked).toBe(true);
    expect(noCheckbox.disabled).toBe(true);
    expect(noCheckbox.checked).toBe(false);
    expect(screen.getByText('(Đã bật)')).toBeTruthy();
    expect(screen.getByText('(Không bật)')).toBeTruthy();
  });

  it('distinguishes NO_CONSENT from UNAVAILABLE in helper and CSV export', () => {
    expect(
      resolveApplicationAiScoreStatus({
        aiRankingConsentGranted: false,
        aiScore: { status: 'UNAVAILABLE', overallScore: null },
      }),
    ).toBe('NO_CONSENT');
    expect(
      resolveApplicationAiScoreStatus({
        aiRankingConsentGranted: true,
        aiScore: { status: 'UNAVAILABLE', overallScore: null },
      }),
    ).toBe('UNAVAILABLE');

    const csv = applicationCsv(
      [
        {
          _id: 'app-1',
          status: 'PENDING',
          aiRankingConsentGranted: false,
          aiScore: { status: 'UNAVAILABLE', overallScore: null },
          createdAt: '2026-10-01T00:00:00Z',
          userId: { _id: 'u1', name: 'Ung vien A', email: 'a@test.vn' },
          jobId: { _id: 'j1', name: 'Backend Dev' },
          cvId: { _id: 'cv1', title: 'CV', url: 'https://cdn.test/1.pdf' },
        },
        {
          _id: 'app-2',
          status: 'INTERVIEWING',
          aiRankingConsentGranted: true,
          aiScore: { status: 'UNAVAILABLE', overallScore: null },
          createdAt: '2026-10-01T00:00:00Z',
          userId: { _id: 'u2', name: 'Ung vien B', email: 'b@test.vn' },
          jobId: { _id: 'j1', name: 'Backend Dev' },
          cvId: { _id: 'cv2', title: 'CV', url: 'https://cdn.test/2.pdf' },
        },
      ],
      (k) => lookupKey(viDict as any, k) ?? k,
      (d) => d.slice(0, 10),
    );

    expect(csv).toContain('"Không bật AI"');
    expect(csv).toContain('"Không khả dụng"');
  });

  it('hides AI column in HR table, preserves badges in detail modal and unconsented list in AI Rank Modal', async () => {
    vi.mocked(employerApi.getHrJobs).mockResolvedValue({
      meta: {},
      result: [{ _id: 'job-1', name: 'Backend Dev' } as any],
    });
    vi.mocked(employerApi.getApplications).mockResolvedValue({
      meta: {},
      result: [
        {
          _id: 'app-no-consent',
          status: 'PENDING',
          aiRankingConsentGranted: false,
          aiScore: { status: 'UNAVAILABLE', overallScore: null },
          createdAt: '2026-10-01T00:00:00Z',
          userId: { _id: 'u1', name: 'Nguyen Khong AI', email: 'noai@test.vn' },
          jobId: { _id: 'job-1', name: 'Backend Dev' },
          cvId: { _id: 'cv1', title: 'CV1', url: 'https://cdn.test/1.pdf' },
        },
        {
          _id: 'app-interview',
          status: 'INTERVIEWING',
          aiRankingConsentGranted: true,
          aiScore: { status: 'UNAVAILABLE', overallScore: null },
          createdAt: '2026-10-01T00:00:00Z',
          userId: { _id: 'u2', name: 'Tran Phong Van', email: 'iv@test.vn' },
          jobId: { _id: 'job-1', name: 'Backend Dev' },
          cvId: { _id: 'cv2', title: 'CV2', url: 'https://cdn.test/2.pdf' },
        },
      ],
    });
    vi.mocked(employerApi.getAIRankedCandidates).mockResolvedValue({
      jobId: 'job-1',
      jobName: 'Backend Dev',
      totalApplications: 1,
      rankedCandidates: [],
      noConsentCount: 1,
      noConsentCandidates: [
        {
          applicationId: 'app-no-consent',
          candidateId: 'u1',
          candidateName: 'Nguyen Khong AI',
          candidateEmail: 'noai@test.vn',
          cvId: 'cv1',
          cvTitle: 'CV1',
          cvUrl: 'https://cdn.test/1.pdf',
          applicationStatus: 'PENDING',
          appliedAt: '2026-10-01T00:00:00Z',
        },
      ],
      processingStatus: {
        total: 0,
        completed: 0,
        processing: 0,
        pending: 0,
        failed: 0,
        stale: 0,
      },
      processedAt: '2026-10-01T00:00:00Z',
    });

    render(
      <MemoryRouter>
        <CandidateManagementTab
          company={{ _id: 'comp-1', name: 'TalentPulse' }}
          hasCompany={true}
          accessToken="token-123"
          onRefreshStats={vi.fn(async () => undefined)}
        />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Nguyen Khong AI')).toBeTruthy();
    expect(screen.queryByText('AI Matching')).toBeNull();

    fireEvent.click(screen.getByText('Nguyen Khong AI'));
    expect((await screen.findAllByText('Không bật AI')).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Đóng' })[0]);
    await waitFor(() => expect(screen.queryByText('Đánh giá AI Matching')).toBeNull());

    fireEvent.click(screen.getByText('Tran Phong Van'));
    expect((await screen.findAllByText('Chưa khả dụng')).length).toBeGreaterThanOrEqual(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Đóng' })[0]);
    await waitFor(() => expect(screen.queryByText('Đánh giá AI Matching')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: /AI Xếp hạng ứng viên/i }));

    expect(await screen.findByText(/Không bật AI: 1/)).toBeTruthy();
    expect(
      screen.getByText('Tất cả ứng viên chưa bật quyền chấm điểm AI'),
    ).toBeTruthy();

    const toggleBtn = screen.getByRole('button', {
      name: /Ứng viên không bật AI chấm điểm \(1\)/i,
    });
    fireEvent.click(toggleBtn);
    expect(screen.getAllByText('Nguyen Khong AI').length).toBeGreaterThanOrEqual(2);
  });

  it('uses the completed ranking result instead of a stale application-list score in candidate details', async () => {
    const application = {
      _id: 'app-scored',
      status: 'REVIEWING',
      aiRankingConsentGranted: true,
      aiScore: { status: 'PROCESSING', overallScore: null },
      createdAt: '2026-10-01T00:00:00Z',
      userId: { _id: 'candidate-1', name: 'Scored Candidate', email: 'scored@test.vn' },
      jobId: { _id: 'job-1', name: 'Backend Dev' },
      cvId: { _id: 'cv-1', title: 'Backend CV', url: 'https://cdn.test/cv.pdf' },
    };
    vi.mocked(employerApi.getHrJobs).mockResolvedValue({
      meta: {},
      result: [{ _id: 'job-1', name: 'Backend Dev' } as any],
    });
    vi.mocked(employerApi.getApplications).mockResolvedValue({
      meta: {},
      result: [application as any],
    });
    vi.mocked(employerApi.getApplicationDetail).mockResolvedValue({
      ...application,
      aiScore: { status: 'PROCESSING', overallScore: null },
    } as any);
    vi.mocked(employerApi.getAIRankedCandidates).mockResolvedValue({
      jobId: 'job-1',
      jobName: 'Backend Dev',
      totalApplications: 1,
      rankedCandidates: [{
        applicationId: 'app-scored',
        candidateId: 'candidate-1',
        candidateName: 'Scored Candidate',
        candidateEmail: 'scored@test.vn',
        cvId: 'cv-1',
        cvTitle: 'Backend CV',
        cvUrl: 'https://cdn.test/cv.pdf',
        matchScore: 0.75,
        scoreKind: 'requirement-evidence-v1',
        analysisAvailable: true,
        matchedSkills: [],
        missingSkills: [],
        shortExplanation: '',
        applicationStatus: 'REVIEWING',
        appliedAt: '2026-10-01T00:00:00Z',
      }],
      processingStatus: {
        total: 1,
        completed: 1,
        processing: 0,
        pending: 0,
        failed: 0,
        stale: 0,
      },
      processedAt: '2026-10-01T00:00:00Z',
    } as any);

    render(
      <MemoryRouter>
        <CandidateManagementTab
          company={{ _id: 'comp-1', name: 'TalentPulse' }}
          hasCompany={true}
          accessToken="token-123"
          onRefreshStats={vi.fn(async () => undefined)}
        />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByText('Scored Candidate'));
    expect((await screen.findAllByText('Đang chấm AI')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Đóng' })[0]);
    await waitFor(() => expect(screen.queryByText('Đánh giá AI Matching')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: /AI Xếp hạng ứng viên/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Xem hồ sơ' }));

    await waitFor(() => {
      expect(screen.queryByText('Đang chấm AI')).toBeNull();
      expect(screen.getAllByText(/AI 75%/i).length).toBeGreaterThan(0);
    });
  });
});
