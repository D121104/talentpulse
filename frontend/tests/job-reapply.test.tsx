import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import JobDetailPage from '../src/pages/jobs/JobDetailPage';
import SavedJobsPage from '../src/pages/jobs/SavedJobsPage';
import * as jobApi from '../src/lib/jobApi';
import * as apiModule from '../src/lib/api';
import { applicationsApi } from '../src/lib/applicationsApi';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom',
  );
  return {
    ...actual,
    useNavigate: () => vi.fn(),
  };
});

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: { _id: 'cand-1', role: 'USER', name: 'Candidate Test', isPremium: false },
    accessToken: 'token-cand',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    showToast: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

vi.mock('../src/components/layout/Header', () => ({
  default: () => <div data-testid="mock-header" />,
}));

vi.mock('../src/components/layout/Footer', () => ({
  default: () => <div data-testid="mock-footer" />,
}));

vi.mock('../src/components/jobs/JobApplyModal', () => ({
  default: ({ isOpen, job }: any) =>
    isOpen ? <div data-testid="mock-apply-modal">{job?.name}</div> : null,
}));

const sampleJob = {
  _id: 'job-1',
  name: 'Senior Backend Engineer',
  salary: 30000000,
  quantity: 2,
  level: 'Senior',
  location: 'Hà Nội',
  description: '<p>Test description</p>',
  skills: ['Node.js', 'PostgreSQL'],
  endDate: '2027-01-10T00:00:00.000Z',
  isActive: true,
  company: {
    _id: 'comp-1',
    name: 'Viettel Solutions',
    address: 'Hà Nội',
  },
};

describe('Job re-apply policy across JobDetailPage & SavedJobsPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.scrollTo = vi.fn() as any;
    vi.spyOn(jobApi, 'getJobDetailApi').mockResolvedValue(sampleJob as any);
    vi.spyOn(jobApi, 'getRelatedJobsApi').mockResolvedValue([]);
    vi.spyOn(jobApi, 'getMySavedJobIdsApi').mockResolvedValue(['job-1']);
    vi.spyOn(jobApi, 'getJobApplicantCountStatusApi').mockResolvedValue(null as any);
  });

  it('enables "Ứng tuyển lại" on JobDetailPage when latest application is WITHDRAWN', async () => {
    vi.spyOn(applicationsApi, 'mine').mockResolvedValue([
      {
        _id: 'app-1',
        status: 'WITHDRAWN',
        createdAt: '2026-12-19T10:00:00.000Z',
        job: { _id: 'job-1' },
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/jobs/job-1']}>
        <Routes>
          <Route path="/jobs/:id" element={<JobDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const buttons = await screen.findAllByRole('button', { name: 'Ứng tuyển lại' });
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      expect((btn as HTMLButtonElement).disabled).toBe(false);
    }
  });

  it('locks re-apply on JobDetailPage when candidate already passed (SUITABLE)', async () => {
    vi.spyOn(applicationsApi, 'mine').mockResolvedValue([
      {
        _id: 'app-2',
        status: 'SUITABLE',
        createdAt: '2026-12-19T10:00:00.000Z',
        job: { _id: 'job-1' },
      },
    ]);

    render(
      <MemoryRouter initialEntries={['/jobs/job-1']}>
        <Routes>
          <Route path="/jobs/:id" element={<JobDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const buttons = await screen.findAllByRole('button', { name: 'Đã ứng tuyển' });
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      expect((btn as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it('does not block withdrawn/rejected jobs on SavedJobsPage', async () => {
    vi.spyOn(apiModule, 'apiRequest').mockResolvedValue([
      {
        _id: 'app-withdrawn',
        status: 'WITHDRAWN',
        job: { _id: 'job-1' },
      },
      {
        _id: 'app-suitable',
        status: 'SUITABLE',
        job: { _id: 'job-passed' },
      },
    ]);
    vi.spyOn(jobApi, 'getMySavedJobsApi').mockResolvedValue({
      result: [
        sampleJob as any,
        {
          ...sampleJob,
          _id: 'job-passed',
          name: 'Passed Job',
        } as any,
      ],
      meta: { total: 2, current: 1, pageSize: 50, pages: 1 },
    });

    render(
      <MemoryRouter>
        <SavedJobsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Senior Backend Engineer')).toBeTruthy();
      expect(screen.getByText('Passed Job')).toBeTruthy();
    });

    expect(screen.getByRole('button', { name: 'Ứng tuyển ngay' })).toBeTruthy();
    expect(
      (screen.getByRole('button', { name: 'Đã ứng tuyển' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
