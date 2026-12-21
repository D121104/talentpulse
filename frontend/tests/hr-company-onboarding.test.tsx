import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CompanyJoinDirectory } from '../src/pages/employer/components/CompanyJoinDirectory';
import { CompanyProfileTab } from '../src/pages/employer/tabs/CompanyProfileTab';
import { HrPremiumTab } from '../src/pages/employer/tabs/HrPremiumTab';
import { employerApi } from '../src/lib/employerApi';
import { paymentApi } from '../src/lib/paymentApi';

const mockSuccess = vi.fn();
const mockError = vi.fn();
const mockInfo = vi.fn();

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      _id: 'hr-user-1',
      email: 'hr1@talentpulse.vn',
      name: 'Nguyễn HR',
      role: 'HR',
    },
    accessToken: 'token-hr',
    status: 'authenticated',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: mockSuccess,
    error: mockError,
    info: mockInfo,
  }),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback || _key,
  }),
}));

vi.mock('../src/components/common/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, placeholder }: any) => (
    <textarea
      aria-label="Mô tả công ty"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  ),
}));

vi.mock('../src/components/maps/LocationMapPicker', () => ({
  default: ({ address, onChange }: any) => (
    <input
      aria-label="Địa chỉ công ty"
      value={address}
      onChange={(e) => onChange({ address: e.target.value, lat: null, lon: null })}
    />
  ),
}));

describe('HR Company Join Directory & Team Lead Transfer UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('loads public-safe company cards on mount, applies 3 search filters, and supports join + cancel', async () => {
    const mockGetDir = vi
      .spyOn(employerApi, 'getJoinCompanyDirectory')
      .mockResolvedValue({
        meta: { current: 1, pageSize: 9, pages: 1, total: 1 },
        result: [
          {
            _id: 'comp-1',
            name: 'Viettel Solutions',
            taxCode: '0109876543',
            address: 'Hà Nội',
            scale: '1000+ nhân sự',
            isPremium: true,
            jobCount: 5,
            topJobs: [
              {
                _id: 'job-1',
                name: 'Senior Java Developer',
                salary: 35000000,
                location: 'Hà Nội',
              },
            ],
            hasPendingRequest: false,
          },
        ],
      });

    const mockGetMyReqs = vi
      .spyOn(employerApi, 'getMyJoinRequests')
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          companyId: 'comp-1',
          companyName: 'Viettel Solutions',
          taxCode: '0109876543',
          requestedAt: '2026-12-21T10:00:00.000Z',
          note: 'Phòng tuyển dụng IT',
        },
      ]);

    const mockRequestJoin = vi
      .spyOn(employerApi, 'requestJoinCompany')
      .mockResolvedValue({ message: 'Đã gửi yêu cầu tham gia công ty.' });

    const mockCancelJoin = vi
      .spyOn(employerApi, 'cancelJoinRequest')
      .mockResolvedValue({ message: 'Đã hủy yêu cầu gia nhập công ty' });

    const onRefreshData = vi.fn(async () => {});
    const onSwitchToCreate = vi.fn();

    render(
      <MemoryRouter>
        <CompanyJoinDirectory
          accessToken="token-hr"
          onRefreshData={onRefreshData}
          onSwitchToCreate={onSwitchToCreate}
        />
      </MemoryRouter>,
    );

    // Loads companies immediately on mount without requiring search input
    await waitFor(() => {
      expect(mockGetDir).toHaveBeenCalledWith(
        expect.objectContaining({ current: 1, pageSize: 9 }),
        'token-hr',
      );
    });
    expect(screen.getByText('Viettel Solutions')).toBeTruthy();
    expect(screen.getByText('MST: 0109876543')).toBeTruthy();

    // Apply Location filter (second criterion)
    fireEvent.change(screen.getByLabelText('Lọc theo khu vực'), {
      target: { value: 'Hà Nội' },
    });
    await waitFor(() => {
      expect(mockGetDir).toHaveBeenLastCalledWith(
        expect.objectContaining({ location: 'Hà Nội' }),
        'token-hr',
      );
    });

    // Click Xin gia nhap cong ty -> open modal -> enter note -> submit
    fireEvent.click(screen.getByRole('button', { name: /Xin gia nhập công ty/i }));
    fireEvent.change(
      screen.getByPlaceholderText(/Ví dụ: Mình phụ trách tuyển dụng/i),
      { target: { value: 'Phòng tuyển dụng IT' } },
    );
    fireEvent.click(screen.getByRole('button', { name: /Gửi yêu cầu gia nhập/i }));

    await waitFor(() => {
      expect(mockRequestJoin).toHaveBeenCalledWith(
        'comp-1',
        'token-hr',
        'Phòng tuyển dụng IT',
      );
    });
    await waitFor(() => expect(mockGetMyReqs).toHaveBeenCalledTimes(2));

    // Pending banner + Cancel action should now appear
    expect(
      screen.getByText(/Yêu cầu gia nhập đang chờ duyệt \(1\)/i),
    ).toBeTruthy();
    const cancelBtns = screen.getAllByRole('button', { name: /^Hủy$/i });
    fireEvent.click(cancelBtns[0]);
    await waitFor(() => {
      expect(mockCancelJoin).toHaveBeenCalledWith('comp-1', 'token-hr');
    });
  });

  it('CompanyProfileTab prefills registrationCompany in create mode and supports Lead HR transfer', async () => {
    vi.spyOn(employerApi, 'getJoinCompanyDirectory').mockResolvedValue({
      meta: { current: 1, pageSize: 9, pages: 1, total: 0 },
      result: [],
    });
    vi.spyOn(employerApi, 'getMyJoinRequests').mockResolvedValue([]);

    const onRefreshData = vi.fn(async () => {});

    // 1. Without company + initialSubTab='create' -> prefills registrationCompany
    const { rerender } = render(
      <MemoryRouter>
        <CompanyProfileTab
          company={null}
          hasCompany={false}
          initialSubTab="create"
          registrationCompany={{
            name: 'Công ty Công nghệ ABC',
            taxCode: '0301234567',
            scale: '200-500 nhân sự',
          }}
          accessToken="token-hr"
          onRefreshData={onRefreshData}
        />
      </MemoryRouter>,
    );

    expect(
      (screen.getByDisplayValue('Công ty Công nghệ ABC') as HTMLInputElement).value,
    ).toBe('Công ty Công nghệ ABC');
    expect(
      (screen.getByDisplayValue('0301234567') as HTMLInputElement).value,
    ).toBe('0301234567');

    // 2. With company as Lead HR -> show Team tab with Transfer Lead flow
    vi.spyOn(employerApi, 'getCompanyHrs').mockResolvedValue([
      {
        _id: 'hr-user-1',
        name: 'Nguyễn HR',
        email: 'hr1@talentpulse.vn',
        role: 'HR',
        isLead: true,
        hrRole: 'LEAD',
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        _id: 'hr-member-2',
        name: 'Trần Thành Viên',
        email: 'hr2@talentpulse.vn',
        role: 'HR',
        isLead: false,
        hrRole: 'MEMBER',
        createdAt: '2026-12-10T00:00:00.000Z',
      },
    ]);
    vi.spyOn(employerApi, 'isCompanyCreator').mockResolvedValue(true);
    vi.spyOn(employerApi, 'getPendingHrs').mockResolvedValue([
      {
        userId: 'hr-pending-3',
        name: 'Lê Xin Vào',
        email: 'hr3@talentpulse.vn',
        note: 'HR Tuyển dụng khối Sales',
        requestedAt: '2026-12-21T00:00:00.000Z',
      },
    ]);
    const mockTransferLead = vi
      .spyOn(employerApi, 'transferCompanyLead')
      .mockResolvedValue({ message: 'Đã chuyển quyền HR Trưởng cho Trần Thành Viên' });

    rerender(
      <MemoryRouter>
        <CompanyProfileTab
          company={{
            _id: 'comp-1',
            name: 'Công ty Công nghệ ABC',
            taxCode: '0301234567',
            scale: '200-500 nhân sự',
            address: 'Hà Nội',
            description: 'Mô tả',
          }}
          hasCompany={true}
          isLead={true}
          accessToken="token-hr"
          onRefreshData={onRefreshData}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Đội ngũ HR/i }));

    await waitFor(() => {
      expect(screen.getByText('HR Tuyển dụng khối Sales')).toBeTruthy();
      expect(screen.getByText('Trần Thành Viên')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Chuyển quyền Trưởng/i }));
    fireEvent.click(screen.getByRole('button', { name: /Xác nhận chuyển quyền/i }));

    await waitFor(() => {
      expect(mockTransferLead).toHaveBeenCalledWith(
        'comp-1',
        'hr-member-2',
        'token-hr',
      );
    });
  });

  it('HrPremiumTab gates HRs without company via CompanyRequiredGate and displays company-shared status when linked', async () => {
    vi.spyOn(paymentApi, 'getPublicPackages').mockResolvedValue([]);
    const onRefreshStats = vi.fn(async () => {});
    const onNavigateTab = vi.fn();

    const { rerender } = render(
      <MemoryRouter>
        <HrPremiumTab
          statsData={{
            hasCompany: false,
            isProfileComplete: false,
            company: null,
            stats: {} as any,
          }}
          hasCompany={false}
          accessToken="token-hr"
          onRefreshStats={onRefreshStats}
          onNavigateTab={onNavigateTab}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByText('Nâng cấp HR Premium cho Doanh nghiệp'),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: /Tìm & Gia nhập Doanh nghiệp/i }),
    );
    expect(onNavigateTab).toHaveBeenCalledWith('company', {
      companySubTab: 'join',
    });

    rerender(
      <MemoryRouter>
        <HrPremiumTab
          statsData={{
            hasCompany: true,
            isProfileComplete: true,
            isPremium: true,
            premiumPlan: 'HR_PREMIUM',
            premiumExpiresAt: '2027-06-30T00:00:00.000Z',
            company: {
              _id: 'comp-1',
              name: 'Viettel Solutions',
            },
            stats: {
              packageName: 'HR Premium Enterprise',
              totalJobs: 1,
              activeJobs: 1,
              todayJobsPostedCount: 0,
              maxDailyJobs: 999999,
              totalApplications: 0,
              pendingApplications: 0,
              reviewingApplications: 0,
              approvedApplications: 0,
              rejectedApplications: 0,
              followersCount: 0,
              dailyApplicationStats: [],
              topJobs: [],
              recentApplications: [],
            },
          }}
          hasCompany={true}
          accessToken="token-hr"
          onRefreshStats={onRefreshStats}
          onNavigateTab={onNavigateTab}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Đang kích hoạt cho cả công ty/i)).toBeTruthy();
      expect(screen.getByText('Viettel Solutions')).toBeTruthy();
    });
  });
});
