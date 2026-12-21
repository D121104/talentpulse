import { apiRequest } from './api';

export interface AdminPackageItem {
  _id: string;
  code: string;
  planType: 'FREE' | 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
  billingCycle: 'monthly' | 'semi_annual' | 'annual';
  name: string;
  description: string | null;
  price: number;
  originalPrice: number | null;
  durationDays: number;
  chatbotDailyLimit: number | null;
  badge: string | null;
  features: string[];
  hotJobLimit: number;
  candidateSearchLimit: number;
  isActive: boolean;
  displayOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type CreatePackageInput = Partial<AdminPackageItem> & {
  code: string;
  planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
  billingCycle: 'monthly' | 'semi_annual' | 'annual';
  name: string;
  price: number;
  durationDays: number;
  chatbotDailyLimit: number | null;
};

export type UpdatePackageInput = Omit<
  Partial<AdminPackageItem>,
  'description' | 'originalPrice' | 'badge'
> & {
  description?: string | null;
  originalPrice?: number | null;
  badge?: string | null;
};

export interface AdminPaginationMeta {
  current: number;
  pageSize: number;
  pages: number;
  total: number;
}

export interface AdminPaginatedResponse<T> {
  meta: AdminPaginationMeta;
  result: T[];
}

/** Normalize either paginated `{ meta, result }` or legacy array API responses. */
function normalizePaginated<T>(
  res: any,
  fallbackCurrent = 1,
  fallbackPageSize = 15,
): AdminPaginatedResponse<T> {
  if (Array.isArray(res)) {
    return {
      meta: {
        current: fallbackCurrent,
        pageSize: res.length || fallbackPageSize,
        pages: 1,
        total: res.length,
      },
      result: res,
    };
  }
  const result: T[] = Array.isArray(res?.result) ? res.result : [];
  const rawMeta = res?.meta || {};
  const total = Number(rawMeta.total ?? result.length) || 0;
  const pageSize = Number(rawMeta.pageSize ?? fallbackPageSize) || fallbackPageSize;
  const current = Number(rawMeta.current ?? fallbackCurrent) || 1;
  const pages = Number(rawMeta.pages ?? Math.max(1, Math.ceil(total / pageSize))) || 1;
  return {
    meta: { current, pageSize, pages, total },
    result,
  };
}

export interface AdminTransactionItem {
  _id: string;
  orderCode: number;
  planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
  billingCycle: 'monthly' | 'semi_annual' | 'annual';
  durationDays: number;
  amount: number;
  status: 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | 'FAILED';
  checkoutUrl: string | null;
  paidAt: string | null;
  expiresAt: string;
  vatInvoiceRequested: boolean;
  vatCompanyName: string | null;
  vatTaxCode: string | null;
  createdAt: string;
  user: {
    _id: string;
    name: string;
    email: string;
    avatar: string | null;
    role: string;
  } | null;
}

export interface AdminSubscriptionItem {
  _id: string;
  name: string;
  email: string;
  avatar: string | null;
  role: string;
  companyName: string | null;
  premiumPlan: string;
  premiumPackageId: string | null;
  isPremium: boolean;
  premiumExpiresAt: string | null;
  daysRemaining: number;
  isExpired: boolean;
}

export interface AdminUserItem {
  _id: string;
  name: string;
  email: string;
  avatar?: string | null;
  role: 'USER' | 'HR' | 'ADMIN' | string;
  age?: number | null;
  gender?: string | null;
  address?: string | null;
  companyName?: string | null;
  company?: {
    _id: string;
    name: string;
    isActive?: boolean;
  } | null;
  registrationCompany?: {
    name?: string;
    taxCode?: string;
    scale?: string;
  } | null;
  isVerified?: boolean;
  verifiedAt?: string | null;
  isApproved?: boolean;
  isLocked?: boolean;
  lockedAt?: string | null;
  lockedReason?: string | null;
  createdAt: string;
  updatedAt?: string;
  isPremium?: boolean;
  premiumPlan?: string | null;
  premiumExpiresAt?: string | null;
}

export interface AdminUserDetailResponse extends AdminUserItem {
  hasRefreshSession: boolean;
  hrStats?: {
    jobsPostedCount: number;
  };
  matchingCompanies?: {
    _id: string;
    name: string;
    taxCode: string | null;
    scale: string | null;
    address: string | null;
    isActive: boolean;
  }[];
  candidateStats?: {
    uploadedCvCount: number;
    onlineCvCount: number;
    totalCvCount: number;
    applicationsCount: number;
    isJobSeeking: boolean;
    isJobRecommendation: boolean;
    allowRecruiterSearch: boolean;
  };
}

export interface AdminCompanyItem {
  _id: string;
  name: string;
  logo?: string | null;
  taxCode?: string | null;
  industry?: string | null;
  address?: string | null;
  location?: {
    type?: string;
    coordinates?: [number, number];
  } | string | null;
  website?: string | null;
  isActive: boolean;
  jobCount?: number;
  avgRating?: number;
  totalVotes?: number;
  lowRatingCount?: number;
  createdAt?: string;
}

export interface AdminJobItem {
  _id: string;
  title?: string;
  name?: string;
  company?: {
    _id: string;
    name: string;
    logo?: string | null;
  } | null;
  location?: string | { type?: string; coordinates?: [number, number] } | any;
  salary?: string | number;
  level?: string;
  experience?: string;
  isHot?: boolean;
  isActive: boolean;
  scamRiskScore?: number;
  reportCount?: number;
  createdAt: string;
}

export type ModerationAlertKind =
  | 'JOB_SCAM_REPORT'
  | 'LOW_COMPANY_RATING';

export type ModerationSeverity = 'MEDIUM' | 'HIGH' | 'CRITICAL';
export type ModerationResolutionStatus = 'PENDING' | 'ACTION_TAKEN' | 'DISMISSED';
export type ModerationResolveAction =
  | 'LOCK_COMPANY'
  | 'UNLOCK_COMPANY'
  | 'HIDE_JOB'
  | 'SHOW_JOB'
  | 'LOCK_USER'
  | 'WARN_USER'
  | 'DISMISS';

export interface AdminModerationAlert {
  _id: string;
  targetType: string;
  targetId: string;
  alertKind: ModerationAlertKind;
  severity: ModerationSeverity;
  riskScore: number;
  targetName: string;
  secondaryLabel?: string;
  ownerUserId?: string;
  ownerEmail?: string;
  companyId?: string;
  companyName?: string;
  reasons: string[];
  evidenceSnippets: string[];
  resolutionStatus: ModerationResolutionStatus;
  resolvedBy?: { _id: string; email: string; name?: string };
  resolvedAt?: string;
  actionTaken?: ModerationResolveAction;
  actionNote?: string;
  triggerCount: number;
  lastTriggeredAt: string;
  createdAt: string;
}

export interface AdminModerationSummary {
  pendingTotal: number;
  criticalPendingCount: number;
  resolvedTotal: number;
  pendingByKind: Record<ModerationAlertKind, number>;
}

export interface AdminCompanyFeedbackDetail {
  company: {
    _id: string;
    name: string;
    isActive: boolean;
    logo?: string | null;
  };
  summary: {
    avgRating: number;
    totalVotes: number;
    lowRatingCount: number;
    breakdown: Record<'1' | '2' | '3' | '4' | '5', number>;
  };
  feedbacks: Array<{
    userId: string;
    userName: string;
    userEmail?: string;
    rating: number;
    comment?: string;
    hidden: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
}

export interface AdminAuditLogItem {
  _id: string;
  actorId: string;
  actorEmail: string;
  actorName?: string;
  action: string;
  targetType: string;
  targetId: string;
  targetName: string;
  reason: string;
  alertId?: string;
  createdAt: string;
}

export interface AdminSkillItem {
  _id: string;
  name: string;
  createdAt: string;
}

export interface AdminDashboardOverviewStats {
  users: {
    total: number;
    candidates: number;
    hrs: number;
    pendingApprovalHrs: number;
    lockedUsers: number;
  };
  companies: {
    total: number;
    verified: number;
  };
  jobs: {
    total: number;
    active: number;
    hot: number;
  };
  revenue: {
    totalRevenue: number;
    todayRevenue: number;
    paidOrdersCount: number;
    totalOrdersCount?: number;
    pendingOrdersCount?: number;
    failedOrExpiredCount?: number;
    activeSubscriptions: number;
  };
  pendingHrApprovals: Array<{
    _id: string;
    name: string;
    email: string;
    createdAt: string;
    companyName?: string | null;
  }>;
}

export type AdminDashboardStats = AdminDashboardOverviewStats;

export const adminApi = {
  // 1. Dashboard Overview Stats
  getDashboardStats: (accessToken: string) => {
    return apiRequest<AdminDashboardOverviewStats>('/admin/dashboard/stats', {
      accessToken,
    });
  },

  // 2. Premium Packages Management
  getAllPackages: (accessToken: string) => {
    return apiRequest<AdminPackageItem[]>('/payments/admin/packages', {
      accessToken,
    });
  },

  createPackage: (accessToken: string, data: CreatePackageInput) => {
    return apiRequest<AdminPackageItem>('/payments/admin/packages', {
      method: 'POST',
      body: data,
      accessToken,
    });
  },

  updatePackage: (accessToken: string, id: string, data: UpdatePackageInput) => {
    return apiRequest<AdminPackageItem>(`/payments/admin/packages/${id}`, {
      method: 'PATCH',
      body: data,
      accessToken,
    });
  },

  togglePackageActive: (accessToken: string, id: string) => {
    return apiRequest<AdminPackageItem>(`/payments/admin/packages/${id}/toggle`, {
      method: 'PATCH',
      accessToken,
    });
  },

  deletePackage: (accessToken: string, id: string) => {
    return apiRequest<{ message: string }>(`/payments/admin/packages/${id}`, {
      method: 'DELETE',
      accessToken,
    });
  },

  // 3. Transactions & Subscriptions
  getTransactions: async (
    accessToken: string,
    params: { current?: number; pageSize?: number; status?: string; planType?: string; search?: string } = {},
  ): Promise<AdminPaginatedResponse<AdminTransactionItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.status) qs.append('status', params.status);
    if (params.planType) qs.append('planType', params.planType);
    if (params.search) qs.append('search', params.search);

    const res = await apiRequest<any>(`/payments/admin/transactions?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminTransactionItem>(res, params.current, params.pageSize);
  },

  getSubscriptions: async (
    accessToken: string,
    params: { current?: number; pageSize?: number; role?: string; status?: string; search?: string } = {},
  ): Promise<AdminPaginatedResponse<AdminSubscriptionItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.role) qs.append('role', params.role);
    if (params.status) qs.append('status', params.status);
    if (params.search) qs.append('search', params.search);

    const res = await apiRequest<any>(`/payments/admin/subscriptions?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminSubscriptionItem>(res, params.current, params.pageSize);
  },

  extendSubscription: (accessToken: string, userId: string, days: number, packageId?: string) => {
    const body: { days: number; packageId?: string } = { days };
    if (packageId) body.packageId = packageId;
    return apiRequest<{ message: string }>(`/payments/admin/subscriptions/${userId}/extend`, {
      method: 'POST',
      body,
      accessToken,
    });
  },

  cancelSubscription: (accessToken: string, userId: string) => {
    return apiRequest<{ message: string }>(`/payments/admin/subscriptions/${userId}/cancel`, {
      method: 'POST',
      accessToken,
    });
  },

  // 4. Users Moderation
  getUsers: async (
    accessToken: string,
    params: {
      current?: number;
      pageSize?: number;
      role?: string;
      pendingHr?: boolean;
      search?: string;
    } = {},
  ): Promise<AdminPaginatedResponse<AdminUserItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.role) qs.append('role', params.role);
    if (params.pendingHr) qs.append('pendingHr', 'true');
    if (params.search) qs.append('search', params.search);

    const res = await apiRequest<any>(`/users?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminUserItem>(res, params.current, params.pageSize);
  },

  getUserDetail: (accessToken: string, userId: string) => {
    return apiRequest<AdminUserDetailResponse>(`/admin/users/${userId}/detail`, {
      accessToken,
    });
  },

  getPendingHrs: (accessToken: string) => {
    return apiRequest<any[]>('/users/admin/pending-hrs', {
      accessToken,
    });
  },

  approveHr: (accessToken: string, userId: string) => {
    return apiRequest<any>(`/users/${userId}/approve-hr`, {
      method: 'POST',
      accessToken,
    });
  },

  rejectHr: (accessToken: string, userId: string) => {
    return apiRequest<any>(`/users/${userId}`, {
      method: 'DELETE',
      accessToken,
    });
  },

  lockUser: (accessToken: string, userId: string, reason?: string) => {
    return apiRequest<any>(`/users/${userId}/lock`, {
      method: 'POST',
      body: { reason: reason || 'Vi phạm điều khoản dịch vụ' },
      accessToken,
    });
  },

  unlockUser: (accessToken: string, userId: string) => {
    return apiRequest<any>(`/users/${userId}/unlock`, {
      method: 'POST',
      accessToken,
    });
  },

  // 5. Companies Moderation
  getCompanies: async (
    accessToken: string,
    params: { current?: number; pageSize?: number; search?: string; status?: string } = {},
  ): Promise<AdminPaginatedResponse<AdminCompanyItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.search) qs.append('search', params.search);
    if (params.status) qs.append('status', params.status);

    const res = await apiRequest<any>(`/companies/by-admin/all?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminCompanyItem>(res, params.current, params.pageSize);
  },

  toggleCompanyActive: (accessToken: string, companyId: string, reason?: string) => {
    return apiRequest<any>(`/admin/companies/${companyId}/toggle-active`, {
      method: 'PATCH',
      ...(reason?.trim() ? { body: { reason: reason.trim() } } : {}),
      accessToken,
    });
  },

  // 6. Jobs Moderation
  getJobs: async (
    accessToken: string,
    params: {
      current?: number;
      pageSize?: number;
      search?: string;
      status?: string;
      companyId?: string;
    } = {},
  ): Promise<AdminPaginatedResponse<AdminJobItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.search) qs.append('search', params.search);
    if (params.status) qs.append('status', params.status);
    if (params.companyId) qs.append('companyId', params.companyId);

    const res = await apiRequest<any>(`/admin/jobs?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminJobItem>(res, params.current, params.pageSize);
  },

  toggleJobActive: (accessToken: string, jobId: string, reason?: string) => {
    return apiRequest<any>(`/admin/jobs/${jobId}/toggle-active`, {
      method: 'PATCH',
      ...(reason?.trim() ? { body: { reason: reason.trim() } } : {}),
      accessToken,
    });
  },

  // 6b. Moderation Alerts, Company Trust Feedbacks & Audit Logs
  getModerationSummary: (accessToken: string) => {
    return apiRequest<AdminModerationSummary>('/admin/moderation/summary', {
      accessToken,
    });
  },

  getModerationAlerts: async (
    accessToken: string,
    params: {
      current?: number;
      pageSize?: number;
      alertKind?: string;
      severity?: string;
      resolutionStatus?: string;
      search?: string;
    } = {},
  ): Promise<AdminPaginatedResponse<AdminModerationAlert>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.alertKind) qs.append('alertKind', params.alertKind);
    if (params.severity) qs.append('severity', params.severity);
    if (params.resolutionStatus) qs.append('resolutionStatus', params.resolutionStatus);
    if (params.search) qs.append('search', params.search);

    const res = await apiRequest<any>(`/admin/moderation/alerts?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminModerationAlert>(res, params.current, params.pageSize);
  },

  resolveModerationAlert: (
    accessToken: string,
    alertId: string,
    payload: { action: ModerationResolveAction; note: string },
  ) => {
    return apiRequest<AdminModerationAlert>(`/admin/moderation/alerts/${alertId}/resolve`, {
      method: 'POST',
      body: payload,
      accessToken,
    });
  },

  getCompanyFeedbacks: (accessToken: string, companyId: string) => {
    return apiRequest<AdminCompanyFeedbackDetail>(`/admin/companies/${companyId}/feedbacks`, {
      accessToken,
    });
  },

  toggleHideCompanyFeedback: (
    accessToken: string,
    companyId: string,
    userId: string,
  ) => {
    return apiRequest<any>(`/admin/companies/${companyId}/feedbacks/${userId}/toggle-hide`, {
      method: 'PATCH',
      accessToken,
    });
  },

  getAuditLogs: async (
    accessToken: string,
    params: { current?: number; pageSize?: number; action?: string; targetType?: string } = {},
  ): Promise<AdminPaginatedResponse<AdminAuditLogItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.action) qs.append('action', params.action);
    if (params.targetType) qs.append('targetType', params.targetType);

    const res = await apiRequest<any>(`/admin/audit-logs?${qs.toString()}`, {
      accessToken,
    });
    return normalizePaginated<AdminAuditLogItem>(res, params.current, params.pageSize);
  },

  // 7. Skills Management
  getSkills: async (
    params: { current?: number; pageSize?: number; name?: string } = {},
  ): Promise<AdminPaginatedResponse<AdminSkillItem>> => {
    const qs = new URLSearchParams();
    if (params.current) qs.append('current', String(params.current));
    if (params.pageSize) qs.append('pageSize', String(params.pageSize));
    if (params.name) qs.append('name', params.name);

    const res = await apiRequest<any>(`/skills?${qs.toString()}`);
    return normalizePaginated<AdminSkillItem>(res, params.current, params.pageSize);
  },

  createSkill: (
    accessToken: string,
    data: { name: string },
  ) => {
    return apiRequest<any>('/skills', {
      method: 'POST',
      body: { name: data.name },
      accessToken,
    });
  },

  updateSkill: (
    accessToken: string,
    id: string,
    data: { name?: string },
  ) => {
    return apiRequest<any>(`/skills/${id}`, {
      method: 'PATCH',
      body: { name: data.name },
      accessToken,
    });
  },

  deleteSkill: (accessToken: string, id: string) => {
    return apiRequest<any>(`/skills/${id}`, {
      method: 'DELETE',
      accessToken,
    });
  },
};
