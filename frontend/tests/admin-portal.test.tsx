import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PremiumPackagesTab } from '../src/pages/admin/tabs/PremiumPackagesTab';
import { SubscriptionsTab } from '../src/pages/admin/tabs/SubscriptionsTab';
import { SkillsTab } from '../src/pages/admin/tabs/SkillsTab';
import { UsersTab } from '../src/pages/admin/tabs/UsersTab';
import { CompaniesTab } from '../src/pages/admin/tabs/CompaniesTab';
import { ApplicantCountModal } from '../src/components/jobs/ApplicantCountModal';
import { adminApi, type AdminPackageItem } from '../src/lib/adminApi';

let mockAuthUser: any = {
  _id: 'admin-1',
  role: 'ADMIN',
  email: 'admin@talentpulse.vn',
  name: 'Admin',
  isPremium: false,
};

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    accessToken: 'admin-token',
    status: 'authenticated',
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  }),
}));

const samplePackages: AdminPackageItem[] = [
  {
    _id: 'free-1',
    code: 'FREE_DEFAULT',
    planType: 'FREE',
    billingCycle: 'monthly',
    name: 'Free',
    description: null,
    price: 0,
    originalPrice: null,
    durationDays: 30,
    chatbotDailyLimit: 10,
    badge: null,
    features: [],
    hotJobLimit: 0,
    candidateSearchLimit: 0,
    isActive: true,
    displayOrder: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    _id: 'cand-1',
    code: 'CANDIDATE_MONTHLY',
    planType: 'CANDIDATE_PREMIUM',
    billingCycle: 'monthly',
    name: 'Candidate Premium (1 Tháng)',
    description: 'Gói cơ bản',
    price: 49000,
    originalPrice: 79000,
    durationDays: 30,
    chatbotDailyLimit: null,
    badge: 'Phổ biến',
    features: ['Không giới hạn CV'],
    hotJobLimit: 0,
    candidateSearchLimit: 0,
    isActive: true,
    displayOrder: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

describe('Admin Portal & Unlimited Applicant View', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthUser = {
      _id: 'admin-1',
      role: 'ADMIN',
      email: 'admin@talentpulse.vn',
      name: 'Admin',
      isPremium: false,
    };
  });

  it('excludes FREE_DEFAULT from All tab count, submits null when Free Unlimited checked, resets HR chatbotDailyLimit to 0, and sends null on cleared optional fields', async () => {
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const onCreate = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <PremiumPackagesTab
          packages={samplePackages}
          isLoading={false}
          onUpdatePackage={onUpdate}
          onCreatePackage={onCreate}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Tất cả (1)' })).toBeTruthy();

    // Free policy: check Unlimited and submit -> chatbotDailyLimit: null
    const unlimitedCheckbox = screen.getByRole('checkbox', { name: /Không giới hạn/i });
    fireEvent.click(unlimitedCheckbox);
    fireEvent.click(screen.getByRole('button', { name: 'Lưu chính sách Free' }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith('free-1', { chatbotDailyLimit: null });
    });

    // Edit Candidate package and clear badge -> sends null instead of undefined
    fireEvent.click(screen.getByTitle('Chỉnh sửa gói'));
    const badgeInput = screen.getByPlaceholderText('VD: Phổ Biến Nhất, Tiết Kiệm 33%');
    fireEvent.change(badgeInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu Thay Đổi' }));

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(
        'cand-1',
        expect.objectContaining({ badge: null }),
      );
    });

    // Create package and switch target to HR -> chatbotDailyLimit resets to 0
    fireEvent.click(screen.getByRole('button', { name: /Thêm Gói Mới/i }));
    fireEvent.click(screen.getByRole('button', { name: /Doanh Nghiệp \(HR\)/i }));
    fireEvent.change(screen.getByPlaceholderText('VD: HR Premium Enterprise'), {
      target: { value: 'HR Custom' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo Gói Ngay' }));

    await waitFor(() => {
      expect(onCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          planType: 'HR_PREMIUM',
          chatbotDailyLimit: 0,
        }),
      );
    });
  });

  it('submits extend and cancel subscription without note/reason fields', async () => {
    vi.spyOn(adminApi, 'getAllPackages').mockResolvedValue(samplePackages);
    const onExtend = vi.fn().mockResolvedValue(undefined);
    const onCancel = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <SubscriptionsTab
          subscriptions={[
            {
              _id: 'user-1',
              name: 'Nguyen Van A',
              email: 'a@test.vn',
              avatar: null,
              role: 'USER',
              companyName: null,
              premiumPlan: 'CANDIDATE_PREMIUM',
              premiumPackageId: 'cand-1',
              isPremium: true,
              premiumExpiresAt: '2026-12-31T00:00:00Z',
              daysRemaining: 26,
              isExpired: false,
            },
          ]}
          isLoading={false}
          onExtend={onExtend}
          onCancel={onCancel}
        />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Nguyen Van A')).toBeTruthy();
    });

    expect(screen.queryByPlaceholderText(/lý do/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Gia Hạn/i }));
    fireEvent.click(screen.getByRole('button', { name: /Xác Nhận \(\+30 Ngày\)/i }));

    await waitFor(() => {
      expect(onExtend).toHaveBeenCalledWith('user-1', 30, 'cand-1');
    });

    fireEvent.click(screen.getByRole('button', { name: /Hủy VIP/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác Nhận Hủy Premium' }));

    await waitFor(() => {
      expect(onCancel).toHaveBeenCalledWith('user-1');
    });
  });

  it('submits only skill name on SkillsTab without nonexistent category/description', async () => {
    const onCreateSkill = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <SkillsTab skills={[]} isLoading={false} onCreateSkill={onCreateSkill} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Thêm Kỹ Năng/i }));
    fireEvent.change(screen.getByPlaceholderText('VD: REACTJS, NESTJS, DOCKER...'), {
      target: { value: '  TypeScript  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Tạo Kỹ Năng' }));

    await waitFor(() => {
      expect(onCreateSkill).toHaveBeenCalledWith({ name: 'TypeScript' });
    });
  });

  it('hides /999999 counter and shows unlock action in ApplicantCountModal for unlimited Candidate Premium', () => {
    const onConfirmUnlock = vi.fn().mockResolvedValue(undefined);

    const { container } = render(
      <MemoryRouter>
        <ApplicantCountModal
          isOpen
          onClose={vi.fn()}
          jobName="Senior Backend Engineer"
          isPremium
          quotaRemaining={999999}
          quotaMax={999999}
          quotaUsed={0}
          onConfirmUnlock={onConfirmUnlock}
        />
      </MemoryRouter>,
    );

    expect(container.textContent).not.toContain('999999');
    expect(screen.getByText('Không giới hạn lượt xem')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Mở khóa xem ngay/i })).toBeTruthy();
  });

  it('renders UsersTab safely even when adminApi.getUsers returns an unpaginated array or paginated payload', async () => {
    vi.spyOn(adminApi, 'getUsers').mockResolvedValue([
      {
        _id: 'u-legacy',
        name: null as any,
        email: 'legacy-hr@test.vn',
        role: 'HR',
        isApproved: false,
        isLocked: false,
        createdAt: '2026-01-01T00:00:00Z',
        company: { name: 'Công ty Legacy' },
      } as any,
    ] as any);

    render(
      <MemoryRouter>
        <UsersTab />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('legacy-hr@test.vn').length).toBeGreaterThan(0);
    });
    expect(screen.getByText('Công ty Legacy')).toBeTruthy();
  });

  it('requires confirmation modal before locking an active company in CompaniesTab', async () => {
    const onToggleActive = vi.fn().mockResolvedValue(undefined);

    render(
      <MemoryRouter>
        <CompaniesTab
          companies={[
            {
              _id: 'comp-1',
              name: 'Cong ty ABC',
              taxCode: '0109998888',
              isActive: true,
              jobCount: 6,
            },
          ]}
          isLoading={false}
          onToggleActive={onToggleActive}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Khóa DN/i }));
    expect(onToggleActive).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Xác Nhận Khóa Doanh Nghiệp' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Xác Nhận Khóa Doanh Nghiệp' }));
    await waitFor(() => {
      expect(onToggleActive).toHaveBeenCalledWith('comp-1');
    });
  });

  it('opens AdminUserDetailModal on UsersTab to verify HR registration company & taxCode before approving and shows privacy-safe candidate CV counts', async () => {
    const onApproveHr = vi.fn().mockResolvedValue(undefined);
    const mockGetUserDetail = vi
      .spyOn(adminApi, 'getUserDetail')
      .mockImplementation(async (_token, userId) => {
        if (userId === 'hr-pending-1') {
          return {
            _id: 'hr-pending-1',
            name: 'Trần HR Chờ Duyệt',
            email: 'hr-pending@acme.vn',
            role: 'HR',
            isVerified: true,
            isApproved: false,
            isLocked: false,
            hasRefreshSession: true,
            createdAt: '2026-12-20T00:00:00Z',
            updatedAt: '2026-12-20T00:00:00Z',
            registrationCompany: {
              name: 'Acme Tech Vietnam',
              taxCode: '0109997777',
              scale: '200-500 nhân sự',
            },
            company: null,
            hrStats: { jobsPostedCount: 0 },
            matchingCompanies: [
              {
                _id: 'comp-match-1',
                name: 'Acme Tech Vietnam',
                taxCode: '0109997777',
                scale: '200-500 nhân sự',
                address: 'Hà Nội',
                isActive: true,
              },
            ],
          };
        }
        return {
          _id: 'cand-1',
          name: 'Nguyễn Ứng Viên',
          email: 'cand1@mail.vn',
          role: 'USER',
          isVerified: false,
          isApproved: true,
          isLocked: false,
          hasRefreshSession: false,
          createdAt: '2026-12-20T00:00:00Z',
          updatedAt: '2026-12-20T00:00:00Z',
          candidateStats: {
            uploadedCvCount: 2,
            onlineCvCount: 1,
            totalCvCount: 3,
            applicationsCount: 5,
            isJobSeeking: true,
            isJobRecommendation: true,
            allowRecruiterSearch: false,
          },
        };
      });

    render(
      <MemoryRouter>
        <UsersTab
          users={[
            {
              _id: 'hr-pending-1',
              name: 'Trần HR Chờ Duyệt',
              email: 'hr-pending@acme.vn',
              role: 'HR',
              isVerified: true,
              isApproved: false,
              isLocked: false,
              createdAt: '2026-12-20T00:00:00Z',
              companyName: 'Acme Tech Vietnam',
            },
            {
              _id: 'cand-1',
              name: 'Nguyễn Ứng Viên',
              email: 'cand1@mail.vn',
              role: 'USER',
              isVerified: false,
              isApproved: true,
              isLocked: false,
              createdAt: '2026-12-20T00:00:00Z',
            },
          ]}
          isLoading={false}
          onApproveHr={onApproveHr}
        />
      </MemoryRouter>,
    );

    // Inspect pending HR details
    const detailButtons = screen.getAllByRole('button', { name: /Chi tiết/i });
    fireEvent.click(detailButtons[0]);

    await waitFor(() => {
      expect(mockGetUserDetail).toHaveBeenCalledWith('admin-token', 'hr-pending-1');
    });
    expect(screen.getByText('0109997777')).toBeTruthy();
    expect(screen.getByText('200-500 nhân sự')).toBeTruthy();
    expect(
      screen.getByText(/Đối chiếu doanh nghiệp trùng tên hoặc mã số thuế/i),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Duyệt tài khoản HR/i }));
    await waitFor(() => {
      expect(onApproveHr).toHaveBeenCalledWith('hr-pending-1');
    });

    // Inspect candidate counts without private CV details
    fireEvent.click(detailButtons[1]);
    await waitFor(() => {
      expect(mockGetUserDetail).toHaveBeenCalledWith('admin-token', 'cand-1');
    });
    expect(screen.getByText('Tổng số CV')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('Chưa ghi nhận phiên đăng nhập')).toBeTruthy();
    expect(
      screen.getByText(/nội dung và tệp CV của ứng viên được ẩn/i),
    ).toBeTruthy();
  });
});
