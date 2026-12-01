import { apiRequest } from './api';

export type PaymentStatus =
  | 'PENDING'
  | 'PAID'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'FAILED';

export type PaymentBillingCycle = 'monthly' | 'semi_annual' | 'annual';

export interface PaymentOrder {
  _id: string;
  userId: string;
  orderCode: number;
  planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
  billingCycle: PaymentBillingCycle;
  durationDays: number;
  amount: number;
  status: PaymentStatus;
  checkoutUrl: string | null;
  paymentLinkId: string | null;
  description: string | null;
  transactionReference: string | null;
  counterAccountBankName: string | null;
  counterAccountName: string | null;
  counterAccountNumber: string | null;
  paidAt: string | null;
  expiresAt: string;
  vatInvoiceRequested: boolean;
  vatCompanyName: string | null;
  vatTaxCode: string | null;
  vatAddress: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentOrderInput {
  packageId: string;
  planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
  billingCycle: PaymentBillingCycle;
  vatInvoiceRequested?: boolean;
  vatCompanyName?: string;
  vatTaxCode?: string;
  vatAddress?: string;
}

export interface CreatePaymentOrderResult {
  checkoutUrl: string;
  orderCode: number;
  amount: number;
  planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
  billingCycle: PaymentBillingCycle;
  expiresAt: string;
}

export interface VatDefaults {
  companyName: string;
  taxCode: string;
  address: string;
}

export interface OrderStatusResult {
  order: PaymentOrder;
  redirectPath: string;
}

export interface ConfirmMockPaymentResult {
  order: PaymentOrder;
  status: PaymentStatus;
  redirectPath: string;
}

export const paymentApi = {
  createPaymentOrder: async (
    accessToken: string,
    input: CreatePaymentOrderInput,
  ): Promise<CreatePaymentOrderResult> => {
    return apiRequest<CreatePaymentOrderResult>('/payments/create-order', {
      method: 'POST',
      accessToken,
      body: input,
    });
  },

  getVatDefaults: async (accessToken: string): Promise<VatDefaults> => {
    return apiRequest<VatDefaults>('/payments/vat-defaults', {
      method: 'GET',
      accessToken,
    });
  },

  getOrderStatus: async (
    accessToken: string,
    orderCode: number,
  ): Promise<OrderStatusResult> => {
    return apiRequest<OrderStatusResult>(`/payments/orders/${orderCode}/status`, {
      method: 'GET',
      accessToken,
    });
  },

  confirmMockPayment: async (
    accessToken: string,
    orderCode: number,
    outcome: 'success' | 'cancelled' = 'success',
  ): Promise<ConfirmMockPaymentResult> => {
    return apiRequest<ConfirmMockPaymentResult>(
      `/payments/${orderCode}/confirm-mock`,
      {
        method: 'POST',
        accessToken,
        body: { outcome },
      },
    );
  },

  getPaymentHistory: async (
    accessToken: string,
  ): Promise<PaymentOrder[]> => {
    return apiRequest<PaymentOrder[]>('/payments/history', {
      method: 'GET',
      accessToken,
    });
  },

  cancelPaymentOrder: async (
    accessToken: string,
    orderCode: number,
  ): Promise<{ message: string }> => {
    return apiRequest<{ message: string }>(`/payments/${orderCode}`, {
      method: 'DELETE',
      accessToken,
    });
  },

  expirePaymentOrder: async (
    accessToken: string,
    orderCode: number,
  ): Promise<{ message: string; status?: PaymentStatus }> => {
    return apiRequest<{ message: string; status?: PaymentStatus }>(
      `/payments/${orderCode}/expire`,
      {
        method: 'POST',
        accessToken,
      },
    );
  },

  getPublicPackages: async (): Promise<import('./adminApi').AdminPackageItem[]> => {
    return apiRequest<import('./adminApi').AdminPackageItem[]>('/payments/packages', {
      method: 'GET',
    });
  },
};

export function getCycleLabel(cycle: string): string {
  switch (cycle) {
    case 'monthly':
      return '1 Tháng';
    case 'semi_annual':
      return '6 Tháng';
    case 'annual':
      return '1 Năm';
    default:
      return cycle;
  }
}

export function matchesPaymentSearch(
  order: PaymentOrder,
  statusFilter: string,
  searchQuery: string,
): boolean {
  const matchesStatus = statusFilter === 'ALL' || order.status === statusFilter;
  const q = searchQuery.trim().toLowerCase();
  if (!q) return matchesStatus;

  const haystack = [
    String(order.orderCode),
    order.description || '',
    order.transactionReference || '',
    order.vatCompanyName || '',
    order.vatTaxCode || '',
  ]
    .join(' ')
    .toLowerCase();

  return matchesStatus && haystack.includes(q);
}
