import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PremiumPage from '../src/pages/premium/PremiumPage';
import { PremiumPricingTable } from '../src/components/premium/PremiumPricingTable';
import { paymentApi } from '../src/lib/paymentApi';

const mockNavigate = vi.fn();
const mockToastInfo = vi.fn();

let mockAuthState: any = {
  user: {
    _id: 'cand-1',
    role: 'USER',
    email: 'cand@talentpulse.vn',
    name: 'Nguyen Van Talent',
    isPremium: false,
    premiumPlan: 'FREE',
  },
  accessToken: 'token-123',
  status: 'authenticated',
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

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, any>) => {
      if (key === 'pricingChatbot.name') return 'AI Career Assistant';
      if (key === 'pricingChatbot.unlimited') return 'Không giới hạn tin nhắn';
      if (key === 'pricingChatbot.unavailable')
        return 'Chưa tải được chính sách chatbot';
      if (key === 'pricingChatbot.disabled')
        return 'Chatbot đã tắt (0 tin nhắn/ngày)';
      if (key === 'pricingChatbot.daily')
        return `${opts?.count ?? 0} tin nhắn/ngày`;
      return key;
    },
  }),
}));

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: mockToastInfo,
  }),
}));

vi.mock('../src/components/layout/Header', () => ({
  default: () => <div data-testid="mock-header" />,
}));

vi.mock('../src/components/layout/Footer', () => ({
  default: () => <div data-testid="mock-footer" />,
}));

describe('Premium Page & Verified System Benefits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      user: {
        _id: 'cand-1',
        role: 'USER',
        email: 'cand@talentpulse.vn',
        name: 'Nguyen Van Talent',
        isPremium: false,
        premiumPlan: 'FREE',
      },
      accessToken: 'token-123',
      status: 'authenticated',
    };
  });

  it('displays only real backend-enforced Candidate benefits and concrete AI daily quotas across billing cycles', async () => {
    vi.spyOn(paymentApi, 'getPublicPackages').mockResolvedValue([
      {
        _id: 'free-id',
        code: 'FREE_DEFAULT',
        planType: 'FREE',
        billingCycle: 'monthly',
        name: 'Free',
        price: 0,
        durationDays: 30,
        chatbotDailyLimit: 10,
        features: [],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 0,
      },
      {
        _id: 'cand-1m',
        code: 'CANDIDATE_MONTHLY',
        planType: 'CANDIDATE_PREMIUM',
        billingCycle: 'monthly',
        name: 'Candidate Premium (1 Tháng)',
        price: 49000,
        originalPrice: 49000,
        durationDays: 30,
        chatbotDailyLimit: null,
        features: [],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 1,
      },
      {
        _id: 'cand-6m',
        code: 'CANDIDATE_SEMI_ANNUAL',
        planType: 'CANDIDATE_PREMIUM',
        billingCycle: 'semi_annual',
        name: 'Candidate Premium (6 Tháng)',
        price: 249000,
        originalPrice: 294000,
        durationDays: 180,
        chatbotDailyLimit: null,
        features: [],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 2,
      },
      {
        _id: 'cand-1y',
        code: 'CANDIDATE_ANNUAL',
        planType: 'CANDIDATE_PREMIUM',
        billingCycle: 'annual',
        name: 'Candidate Premium (1 Năm)',
        price: 399000,
        originalPrice: 588000,
        durationDays: 365,
        chatbotDailyLimit: null,
        features: [],
        hotJobLimit: 0,
        candidateSearchLimit: 0,
        isActive: true,
        displayOrder: 3,
      },
    ]);

    const { container } = render(
      <MemoryRouter>
        <PremiumPage />
      </MemoryRouter>,
    );

    // Annual default -> unlimited chatbot (without misleading daily reset note) & Không giới hạn for applicant count
    await waitFor(() => {
      expect(screen.getAllByText(/Không giới hạn tin nhắn/).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/10 tin nhắn\/ngày/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Không giới hạn').length).toBeGreaterThanOrEqual(2);

    // Ensure non-existent / overblown claims are completely removed
    const pageText = container.textContent || '';
    expect(pageText).not.toContain('ATS Score');
    expect(pageText).not.toContain('Cover Letter');
    expect(pageText).not.toContain('Tin học VP');
    expect(pageText).not.toContain('Cẩm nang phỏng vấn');
    expect(pageText).not.toContain('5.2 lần');
    expect(pageText).not.toContain('500%');
    expect(pageText).not.toContain('50+ mẫu');
    expect(pageText).not.toContain('VNPAY');
    expect(pageText).not.toContain('MoMo');

    // Switch to 6 Tháng -> Không giới hạn for applicant count
    fireEvent.click(screen.getByRole('tab', { name: /6 Tháng/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Không giới hạn tin nhắn/).length).toBeGreaterThan(0);
      expect(screen.getAllByText('Không giới hạn').length).toBeGreaterThanOrEqual(2);
    });

    // Switch to 1 Tháng -> Không giới hạn for applicant count
    fireEvent.click(screen.getByRole('tab', { name: /1 Tháng/i }));
    await waitFor(() => {
      expect(screen.getAllByText(/Không giới hạn tin nhắn/).length).toBeGreaterThan(0);
      expect(screen.getAllByText('Không giới hạn').length).toBeGreaterThanOrEqual(2);
    });
  });

  it('displays real HR quotas and entitlements in HR audience mode', async () => {
    vi.spyOn(paymentApi, 'getPublicPackages').mockResolvedValue([
      {
        _id: 'hr-1y',
        code: 'HR_ANNUAL',
        planType: 'HR_PREMIUM',
        billingCycle: 'annual',
        name: 'HR Premium (1 Năm)',
        price: 2390000,
        originalPrice: 3588000,
        durationDays: 365,
        chatbotDailyLimit: 0,
        features: [],
        hotJobLimit: 10,
        candidateSearchLimit: 999999,
        isActive: true,
        displayOrder: 6,
      },
    ]);

    const onSelect = vi.fn();
    const { container } = render(
      <PremiumPricingTable audience="hr" onSelectPlan={onSelect} />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/10 tin HOT cùng lúc/i).length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText(/Tối đa 6 tin/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/5 lượt\/ngày/i).length).toBeGreaterThan(0);
    expect(container.textContent || '').not.toContain('Account Manager 1-1');
  });
});
