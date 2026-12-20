export type ModerationAlertKind =
  | 'JOB_SCAM_REPORT'
  | 'LOW_COMPANY_RATING';

export type ModerationSeverity = 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type ModerationResolutionStatus =
  | 'PENDING'
  | 'ACTION_TAKEN'
  | 'DISMISSED';

export type ModerationAction =
  | 'LOCK_COMPANY'
  | 'UNLOCK_COMPANY'
  | 'HIDE_JOB'
  | 'SHOW_JOB'
  | 'LOCK_USER'
  | 'WARN_USER'
  | 'DISMISS';

export type ModerationRecordKind =
  | 'COMPANY_TRUST_STATE'
  | 'JOB_REPORT_STATE'
  | 'MODERATION_ALERT'
  | 'ADMIN_AUDIT_LOG';

export interface CompanyTrustRatingEntry {
  userId: string;
  userName: string;
  userEmail?: string;
  rating: number;
  comment?: string;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CompanyTrustState {
  isInternalRecord: true;
  recordKind: 'COMPANY_TRUST_STATE';
  companyId: string;
  companyName: string;
  ratings: CompanyTrustRatingEntry[];
  avgRating: number;
  totalVotes: number;
  lowRatingCount: number;
  breakdown: Record<'1' | '2' | '3' | '4' | '5', number>;
  updatedAt: string;
}

export interface JobReportEntry {
  userId: string;
  userName: string;
  userEmail?: string;
  reason: string;
  note?: string;
  reportedAt: string;
}

export interface JobReportState {
  isInternalRecord: true;
  recordKind: 'JOB_REPORT_STATE';
  jobId: string;
  jobName: string;
  companyId?: string;
  companyName?: string;
  reports: JobReportEntry[];
  reportCount: number;
  scamRiskScore: number;
  updatedAt: string;
}

export interface ModerationAlertData {
  isInternalRecord: true;
  recordKind: 'MODERATION_ALERT';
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
  resolvedBy?: {
    _id: string;
    email: string;
    name?: string;
  };
  resolvedAt?: string;
  actionTaken?: ModerationAction;
  actionNote?: string;
  triggerCount: number;
  lastTriggeredAt: string;
}

export interface AdminAuditLogData {
  isInternalRecord: true;
  recordKind: 'ADMIN_AUDIT_LOG';
  actorId: string;
  actorEmail: string;
  actorName?: string;
  action: string;
  targetType: string;
  targetId: string;
  targetName: string;
  reason: string;
  previousState?: Record<string, unknown>;
  newState?: Record<string, unknown>;
  alertId?: string;
  createdAt: string;
}
