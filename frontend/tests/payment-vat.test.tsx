import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useSearchParams } from 'react-router-dom';
import {
  getCycleLabel,
  matchesPaymentSearch,
  paymentApi,
  PaymentOrder,
} from '../src/lib/paymentApi';
import { PremiumCheckoutModal } from '../src/components/premium/PremiumCheckoutModal';
import { InvoiceDetailModal } from '../src/components/premium/InvoiceDetailModal';
import PaymentVerifyPage from '../src/pages/payment/PaymentVerifyPage';
import PaymentHistoryPage from '../src/pages/payment/PaymentHistoryPage';

const mockNavigate = vi.fn();
const mockRefreshSession = vi.fn(async () => 'fresh-token');
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
const mockToastInfo = vi.fn();

let mockAuthState: {
  user: any;
  accessToken: string | null;
  status: 'loading' | 'authenticated' | 'guest';
} = {
  user: { _id: 'user-1', role: 'HR', email: 'hr@talentpulse.vn', name: 'Minh HR' },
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

vi.mock('../src/auth/AuthContext', () => ({
  useAuth: () => ({
    ...mockAuthState,
    refreshSession: mockRefreshSession,
  }),
}));

vi.mock('../src/context/ToastContext', () => ({
  useToast: () => ({
    success: mockToastSuccess,
    error: mockToastError,
    info: mockToastInfo,
  }),
}));

vi.mock('../src/lib/socket', () => ({
  getPaymentSocket: () => ({
    connected: true,
    emit: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
  }),
}));

vi.mock('../src/components/layout/Header', () => ({
  default: () => <div data-testid="mock-header" />,
}));

vi.mock('../src/components/layout/Footer', () => ({
  default: () => <div data-testid="mock-footer" />,
}));

describe('Payment & VAT Frontend Flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      user: { _id: 'user-1', role: 'HR', email: 'hr@talentpulse.vn', name: 'Minh HR' },
      accessToken: 'token-123',
      status: 'authenticated',
    };
  });

  it('filters payment orders by VAT company name, tax code, and status', () => {
    const sampleOrder: PaymentOrder = {
      _id: 'ord-1',
      userId: 'user-1',
      orderCode: 901234567,
      planType: 'HR_PREMIUM',
      billingCycle: 'annual',
      durationDays: 365,
      amount: 2390000,
      status: 'PAID',
      checkoutUrl: null,
      paymentLinkId: null,
      description: 'TP 901234567',
      transactionReference: 'FT-100',
      counterAccountBankName: null,
      counterAccountName: null,
      counterAccountNumber: null,
      paidAt: '2026-12-02T00:00:00.000Z',
      expiresAt: '2026-12-02T00:15:00.000Z',
      vatInvoiceRequested: true,
      vatCompanyName: 'Cong Ty TNHH TalentPulse',
      vatTaxCode: '0109876543',
      vatAddress: 'Ha Noi',
      createdAt: '2026-12-02T00:00:00.000Z',
      updatedAt: '2026-12-02T00:00:00.000Z',
    };

    expect(getCycleLabel('annual')).toBe('1 Năm');
    expect(matchesPaymentSearch(sampleOrder, 'PAID', '0109876543')).toBe(true);
    expect(matchesPaymentSearch(sampleOrder, 'ALL', 'talentpulse')).toBe(true);
    expect(matchesPaymentSearch(sampleOrder, 'PENDING', '901234567')).toBe(false);
  });

  it('validates VAT inputs, pre-fills HR defaults, and submits VAT payload on checkout', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const createOrderSpy = vi
      .spyOn(paymentApi, 'createPaymentOrder')
      .mockResolvedValue({
        checkoutUrl: 'http://localhost:5173/payment/verify/888777666?mock=true',
        orderCode: 888777666,
        amount: 2390000,
        planType: 'HR_PREMIUM',
        billingCycle: 'annual',
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
      });
    const onPaymentCreated = vi.fn();
    const onClose = vi.fn();

    render(
      <PremiumCheckoutModal
        isOpen={true}
        onClose={onClose}
        defaultVatInfo={{
          companyName: 'TalentPulse JSC',
          taxCode: '0101234567',
          address: '72 Le Thanh Ton',
        }}
        planInfo={{
          packageId: '11111111-1111-4111-8111-111111111111',
          planType: 'HR_PREMIUM',
          billingCycle: 'annual',
          price: 2390000,
          originalPrice: 3588000,
          title: 'HR Premium Enterprise',
        }}
        onPaymentCreated={onPaymentCreated}
      />,
    );

    expect(screen.getByText('1 Năm')).toBeTruthy();
    expect(screen.getByText('Tiết kiệm 33%')).toBeTruthy();
    expect(screen.getByText('HR Enterprise')).toBeTruthy();

    const vatCheckbox = screen.getByRole('checkbox');
    fireEvent.click(vatCheckbox);

    const taxInput = screen.getByPlaceholderText(/0101234567/) as HTMLInputElement;
    const companyInput = screen.getByPlaceholderText(/CÔNG TY CỔ PHẦN/) as HTMLInputElement;
    expect(taxInput.value).toBe('0101234567');
    expect(companyInput.value).toBe('TalentPulse JSC');

    // Invalid tax code stops API request and shows inline error
    fireEvent.change(taxInput, { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /Thanh Toán Ngay/ }));
    expect(createOrderSpy).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Mã số thuế phải gồm 10 chữ số/),
    ).toBeTruthy();

    // Valid branch tax code passes and sends trimmed VAT payload
    fireEvent.change(taxInput, { target: { value: '0101234567-001' } });
    fireEvent.click(screen.getByRole('button', { name: /Thanh Toán Ngay/ }));

    await waitFor(() => {
      expect(createOrderSpy).toHaveBeenCalledWith('token-123', {
        packageId: '11111111-1111-4111-8111-111111111111',
        planType: 'HR_PREMIUM',
        billingCycle: 'annual',
        vatInvoiceRequested: true,
        vatCompanyName: 'TalentPulse JSC',
        vatTaxCode: '0101234567-001',
        vatAddress: '72 Le Thanh Ton',
      });
    });

    expect(openSpy).toHaveBeenCalledWith(
      'http://localhost:5173/payment/verify/888777666?mock=true',
      '_blank',
      'noopener,noreferrer',
    );
    expect(onPaymentCreated).toHaveBeenCalledWith(
      expect.objectContaining({ orderCode: 888777666 }),
    );
  });

  it('renders printable VAT invoice modal and triggers window.print()', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const order: PaymentOrder = {
      _id: 'ord-print',
      userId: 'user-1',
      orderCode: 123456789,
      planType: 'HR_PREMIUM',
      billingCycle: 'annual',
      durationDays: 365,
      amount: 2390000,
      status: 'PAID',
      checkoutUrl: null,
      paymentLinkId: null,
      description: 'TP 123456789',
      transactionReference: 'MOCK-123456789',
      counterAccountBankName: 'VietQR Demo',
      counterAccountName: 'TalentPulse JSC',
      counterAccountNumber: null,
      paidAt: '2026-12-02T01:00:00.000Z',
      expiresAt: '2026-12-02T01:15:00.000Z',
      vatInvoiceRequested: true,
      vatCompanyName: 'TalentPulse JSC',
      vatTaxCode: '0101234567',
      vatAddress: 'Ha Noi',
      createdAt: '2026-12-02T00:55:00.000Z',
      updatedAt: '2026-12-02T01:00:00.000Z',
    };

    render(<InvoiceDetailModal order={order} onClose={vi.fn()} />);
    expect(document.getElementById('vat-invoice-print-sheet')).toBeTruthy();
    expect(screen.getByText('Thông Tin Xuất Hóa Đơn VAT')).toBeTruthy();
    expect(screen.getByText('0101234567')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'In hóa đơn' }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('confirms mock checkout on PaymentVerifyPage and navigates to HR payments with openInvoice', async () => {
    const mockOrder: PaymentOrder = {
      _id: 'ord-verify',
      userId: 'user-1',
      orderCode: 555666777,
      planType: 'HR_PREMIUM',
      billingCycle: 'annual',
      durationDays: 365,
      amount: 2390000,
      status: 'PENDING',
      checkoutUrl: 'http://localhost:5173/payment/verify/555666777?mock=true',
      paymentLinkId: null,
      description: 'TP 555666777',
      transactionReference: null,
      counterAccountBankName: null,
      counterAccountName: null,
      counterAccountNumber: null,
      paidAt: null,
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      vatInvoiceRequested: true,
      vatCompanyName: 'TalentPulse JSC',
      vatTaxCode: '0101234567',
      vatAddress: 'Ha Noi',
      createdAt: '2026-12-02T01:00:00.000Z',
      updatedAt: '2026-12-02T01:00:00.000Z',
    };

    vi.spyOn(paymentApi, 'getOrderStatus').mockResolvedValue({
      order: mockOrder,
      redirectPath: '/dashboard?tab=payments',
    });
    const confirmSpy = vi
      .spyOn(paymentApi, 'confirmMockPayment')
      .mockResolvedValue({
        order: { ...mockOrder, status: 'PAID' },
        status: 'PAID',
        redirectPath: '/dashboard?tab=payments',
      });

    render(
      <MemoryRouter initialEntries={['/payment/verify/555666777?mock=true']}>
        <Routes>
          <Route path="/payment/verify/:orderCode" element={<PaymentVerifyPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const confirmBtn = await screen.findByRole('button', {
      name: /Xác nhận thanh toán thành công/,
    });
    expect(screen.getByText(/TalentPulse JSC/)).toBeTruthy();

    fireEvent.click(confirmBtn);
    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledWith('token-123', 555666777, 'success');
    });
    expect(mockRefreshSession).toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith(
      '/dashboard?tab=payments&orderCode=555666777&status=paid&openInvoice=true',
      { replace: true },
    );
  });

  it('consumes a payment redirect status so session refresh cannot repeat its toast', async () => {
    vi.spyOn(paymentApi, 'getPaymentHistory').mockResolvedValue([]);

    function RedirectStatusProbe() {
      const [params] = useSearchParams();
      return <span data-testid="redirect-status">{params.get('status') ?? 'consumed'}</span>;
    }

    render(
      <MemoryRouter
        initialEntries={[
          '/payment-history?orderCode=472377125&status=paid&openInvoice=true',
        ]}
      >
        <Routes>
          <Route
            path="/payment-history"
            element={
              <>
                <PaymentHistoryPage />
                <RedirectStatusProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('redirect-status').textContent).toBe('consumed');
      expect(mockToastSuccess).toHaveBeenCalledTimes(1);
    });
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
  });
});
