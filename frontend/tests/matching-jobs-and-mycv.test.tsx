import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MyCVPage from '../src/pages/cv/MyCVPage';
import MatchingJobsPage from '../src/pages/jobs/MatchingJobsPage';
import FeaturedJobs from '../src/components/landing/FeaturedJobs';
import * as jobApi from '../src/lib/jobApi';
import * as apiModule from '../src/lib/api';
import { onlineCvApi, userCvApi } from '../src/lib/cvApi';
import { candidateApi, userApi } from '../src/lib/userApi';

const mockNavigate = vi.fn();
const mockToastShow = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

let currentUser: any = {
  _id: 'cand-1',
  role: 'USER',
  name: 'Nguyễn Văn Talent',
  email: 'talent@tp.vn',
  isPremium: true,
  isVerified: true,
};

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>(
    'react-router-dom',
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: currentUser,
    accessToken: 'token-cand',
    status: 'authenticated',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    showToast: mockToastShow,
    success: mockToastSuccess,
    error: mockToastError,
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
    isOpen ? <div data-testid="mock-apply-modal">Ứng tuyển: {job?.name}</div> : null,
}));

vi.mock('../src/components/consent/AiCvConsentCard', () => ({
  default: () => <div data-testid="mock-consent-card" />,
}));
vi.mock('../src/components/consent/AiCvGenerationConsentCard', () => ({
  default: () => <div data-testid="mock-gen-consent" />,
}));
vi.mock('../src/components/consent/AiCvMatchingConsentCard', () => ({
  default: () => <div data-testid="mock-match-consent" />,
}));

describe('MyCVPage Quota & Recommended Jobs + MatchingJobsPage + FeaturedJobs', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    currentUser = {
      _id: 'cand-1',
      role: 'USER',
      name: 'Nguyễn Văn Talent',
      email: 'talent@tp.vn',
      isPremium: true,
      isVerified: true,
    };

    vi.spyOn(candidateApi, 'getSettings').mockResolvedValue({
      isJobSeeking: true,
      isJobRecommendation: true,
      allowRecruiterSearch: true,
    } as any);
    vi.spyOn(candidateApi, 'getBoostStatus').mockResolvedValue({
      isBoosted: false,
      boostLimitText: '1 lần / tuần',
    } as any);
    vi.spyOn(userApi, 'getMyEntitlements').mockResolvedValue({
      limits: { maxCvLimit: 9999 },
      package: { name: 'Candidate Premium' },
    } as any);
    vi.spyOn(onlineCvApi, 'findAll').mockResolvedValue([
      {
        _id: 'ocv-1',
        title: 'CV Frontend React',
        position: 'Frontend Developer',
        templateType: 'template1',
        isPrimary: true,
        isSearchable: true,
        updatedAt: new Date().toISOString(),
      } as any,
      {
        _id: 'ocv-2',
        title: 'CV Backend NodeJS',
        position: 'Backend Developer',
        templateType: 'template1',
        isPrimary: false,
        isSearchable: true,
        updatedAt: new Date().toISOString(),
      } as any,
    ]);
    vi.spyOn(userCvApi, 'findAll').mockResolvedValue([]);
    vi.spyOn(jobApi, 'getMySavedJobIdsApi').mockResolvedValue([]);
  });

  it('shows unlimited badge + created count without infinity symbol and loads real recommended jobs on /my-cv', async () => {
    const recSpy = vi.spyOn(jobApi, 'getRecommendedJobsApi').mockResolvedValue({
      meta: {
        current: 1,
        pageSize: 4,
        pages: 1,
        total: 1,
        recommendationMode: 'PERSONALIZED',
        isRecommendationEnabled: true,
        hasProfileData: true,
        hasCv: true,
        hasSubscriber: true,
        activeSource: 'auto',
        activeSourceLabel: 'Tổng hợp CV chính & hồ sơ',
        extractedSkills: ['React', 'TypeScript'],
        preferredLocation: 'Hà Nội',
        expectedSalaryVndMonthly: 20000000,
        cvSources: [],
      },
      result: [
        {
          _id: 'real-job-1',
          name: 'Senior React Engineer',
          company: { _id: 'c1', name: 'FPT Software Real' },
          location: 'Hà Nội',
          salary: 35000000,
          endDate: new Date(Date.now() + 7 * 86400000).toISOString(),
          isHot: true,
          matchScore: 92,
          matchedSkills: ['React', 'TypeScript'],
          missingSkills: [],
          matchReasons: ['Khớp 2/2 kỹ năng yêu cầu'],
          applicantCount: 5,
          isApplied: false,
          recommendationMode: 'PERSONALIZED',
        },
      ],
    });
    const saveSpy = vi
      .spyOn(jobApi, 'toggleSaveJobApi')
      .mockResolvedValue({ isSaved: true, message: 'ok', jobId: 'real-job-1' });

    render(
      <MemoryRouter initialEntries={['/my-cv']}>
        <Routes>
          <Route path="/my-cv" element={<MyCVPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Không giới hạn lượt tạo')).toBeTruthy();
    expect(screen.getByText('CV đã tạo').closest('h3')?.textContent?.trim()).toBe('2 CV đã tạo');
    expect(screen.queryByText(/∞/)).toBeNull();
    // Legacy hardcoded mock company must never appear
    expect(screen.queryByText(/TOPCV Việt Nam/i)).toBeNull();
    expect(screen.queryByText(/Công ty TNHH Công Nghệ Dicom/i)).toBeNull();

    expect(await screen.findByText('Senior React Engineer')).toBeTruthy();
    expect(screen.getByText('92% phù hợp')).toBeTruthy();
    expect(recSpy).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 4, excludeApplied: true }),
      'token-cand',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Lưu việc làm' }));
    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledWith('real-job-1', 'token-cand');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ứng tuyển' }));
    expect(await screen.findByTestId('mock-apply-modal')).toBeTruthy();
  });

  it('displays popular fallback note when candidate has no CV skills and handles CV source switching on /matching-jobs', async () => {
    const recSpy = vi
      .spyOn(jobApi, 'getRecommendedJobsApi')
      .mockResolvedValueOnce({
        meta: {
          current: 1,
          pageSize: 10,
          pages: 1,
          total: 1,
          recommendationMode: 'POPULAR_FALLBACK',
          isRecommendationEnabled: true,
          hasProfileData: false,
          hasCv: false,
          hasSubscriber: false,
          activeSource: 'auto',
          activeSourceLabel: 'Tổng hợp CV chính & hồ sơ',
          extractedSkills: [],
          preferredLocation: null,
          expectedSalaryVndMonthly: null,
          cvSources: [
            {
              key: 'auto',
              label: 'Tổng hợp CV chính & hồ sơ',
              type: 'auto',
              skillsCount: 0,
            },
            {
              key: 'online:ocv-1',
              label: 'CV Frontend React',
              type: 'online',
              skillsCount: 3,
            },
          ],
        },
        result: [
          {
            _id: 'pop-1',
            name: 'Fullstack NodeJS Hot Job',
            company: { _id: 'c2', name: 'VNG Corp' },
            location: 'Hồ Chí Minh',
            salary: 30000000,
            matchScore: 68,
            matchedSkills: [],
            missingSkills: ['Node.js'],
            matchReasons: ['Phổ biến với 18 lượt ứng tuyển'],
            applicantCount: 18,
            isApplied: false,
            recommendationMode: 'POPULAR_FALLBACK',
          },
        ],
      })
      .mockResolvedValueOnce({
        meta: {
          current: 1,
          pageSize: 10,
          pages: 1,
          total: 1,
          recommendationMode: 'PERSONALIZED',
          isRecommendationEnabled: true,
          hasProfileData: true,
          hasCv: true,
          hasSubscriber: false,
          activeSource: 'online:ocv-1',
          activeSourceLabel: 'CV Online: CV Frontend React',
          extractedSkills: ['React'],
          preferredLocation: 'Hà Nội',
          expectedSalaryVndMonthly: null,
          cvSources: [
            {
              key: 'auto',
              label: 'Tổng hợp CV chính & hồ sơ',
              type: 'auto',
              skillsCount: 0,
            },
            {
              key: 'online:ocv-1',
              label: 'CV Frontend React',
              type: 'online',
              skillsCount: 3,
            },
          ],
        },
        result: [
          {
            _id: 'match-fe-1',
            name: 'Frontend React Specialist',
            company: { _id: 'c3', name: 'Tiki Tech' },
            location: 'Hà Nội',
            salary: 28000000,
            matchScore: 88,
            matchedSkills: ['React'],
            missingSkills: [],
            matchReasons: ['Khớp 1/1 kỹ năng yêu cầu'],
            applicantCount: 4,
            isApplied: false,
            recommendationMode: 'PERSONALIZED',
          },
        ],
      });

    render(
      <MemoryRouter initialEntries={['/matching-jobs']}>
        <Routes>
          <Route path="/matching-jobs" element={<MatchingJobsPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Fullstack NodeJS Hot Job')).toBeTruthy();
    expect(screen.getByText(/cập nhật CV Online/i)).toBeTruthy();
    expect(screen.getByText(/18 ứng viên đã ứng tuyển/)).toBeTruthy();

    const cvSelect = screen.getByLabelText('Đối chiếu theo CV / Hồ sơ');
    fireEvent.change(cvSelect, { target: { value: 'online:ocv-1' } });

    expect(await screen.findByText('Frontend React Specialist')).toBeTruthy();
    expect(screen.getByText('88% phù hợp')).toBeTruthy();
    expect(recSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ cvSource: 'online:ocv-1' }),
      'token-cand',
    );
  });

  it('renders best jobs cleanly on landing FeaturedJobs section when API returns jobs', async () => {
    vi.spyOn(apiModule, 'apiRequest').mockResolvedValue({
      meta: { current: 1, pageSize: 9, pages: 1, total: 1, isPersonalized: false },
      result: [
        {
          _id: 'best-1',
          name: 'Backend NestJS Engineer',
          company: { _id: 'c1', name: 'TalentPulse Corp' },
          salary: 40000000,
          location: 'Hà Nội',
          isHot: true,
        },
      ],
    });

    render(
      <MemoryRouter>
        <FeaturedJobs />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Backend NestJS Engineer')).toBeTruthy();
  });

  it('hides job-seeking promo banner when already enabled and enables setting when clicked while disabled with CVs', async () => {
    vi.spyOn(jobApi, 'getRecommendedJobsApi').mockResolvedValue({
      meta: {
        current: 1,
        pageSize: 4,
        pages: 1,
        total: 0,
        recommendationMode: 'POPULAR_FALLBACK',
        isRecommendationEnabled: true,
        hasProfileData: false,
        hasCv: true,
        hasSubscriber: false,
        activeSource: 'auto',
        activeSourceLabel: '',
        extractedSkills: [],
        preferredLocation: null,
        expectedSalaryVndMonthly: null,
        cvSources: [],
      },
      result: [],
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/my-cv']}>
        <Routes>
          <Route path="/my-cv" element={<MyCVPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText('Không giới hạn lượt tạo');
    expect(screen.queryByText('Bật tìm việc cho CV')).toBeNull();
    expect(screen.queryByText(/CV của bạn vừa mới được cập nhật/i)).toBeNull();
    unmount();

    vi.spyOn(candidateApi, 'getSettings').mockResolvedValue({
      isJobSeeking: false,
      isJobRecommendation: true,
      allowRecruiterSearch: true,
    } as any);
    const updateSpy = vi
      .spyOn(candidateApi, 'updateSettings')
      .mockResolvedValue({} as any);

    render(
      <MemoryRouter initialEntries={['/my-cv']}>
        <Routes>
          <Route path="/my-cv" element={<MyCVPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('Bật tìm việc cho CV')).toBeTruthy();
    expect(screen.queryByText(/CV của bạn vừa mới được cập nhật/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Bật tìm việc ngay' }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ isJobSeeking: true }, 'token-cand');
    });
    expect(screen.queryByText('Bật tìm việc cho CV')).toBeNull();
  });
});
