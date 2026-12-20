import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  AlertTriangle,
  Building2,
  Briefcase,
  History,
  CheckCircle2,
  XCircle,
  Lock,
  Unlock,
  EyeOff,
  Search,
  RefreshCw,
  ExternalLink,
  X,
} from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AdminPagination } from '../../../components/admin/AdminPagination';
import {
  adminApi,
  type AdminAuditLogItem,
  type AdminModerationAlert,
  type AdminModerationSummary,
  type AdminPaginationMeta,
  type ModerationResolveAction,
} from '../../../lib/adminApi';

type SubTabKey = 'ALL' | 'JOB_FRAUD' | 'COMPANY_TRUST' | 'AUDIT_LOGS';

const DEFAULT_META: AdminPaginationMeta = {
  current: 1,
  pageSize: 15,
  pages: 1,
  total: 0,
};

const KIND_LABELS: Record<string, string> = {
  JOB_SCAM_REPORT: 'Tin bị báo cáo vi phạm',
  LOW_COMPANY_RATING: 'Công ty đánh giá tin cậy thấp',
};

const SEVERITY_BADGES: Record<string, string> = {
  CRITICAL: 'bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  HIGH: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  MEDIUM: 'bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
};

const ACTION_LABELS: Record<ModerationResolveAction, string> = {
  LOCK_COMPANY: 'Khóa doanh nghiệp',
  UNLOCK_COMPANY: 'Mở khóa doanh nghiệp',
  HIDE_JOB: 'Ẩn tin tuyển dụng',
  SHOW_JOB: 'Hiện lại tin tuyển dụng',
  LOCK_USER: 'Khóa tài khoản người dùng',
  WARN_USER: 'Gửi cảnh báo nhắc nhở',
  DISMISS: 'Bỏ qua (không vi phạm)',
};

export const ModerationTab: React.FC = () => {
  const { accessToken } = useAuth();
  const { success, error } = useToast();

  const [subTab, setSubTab] = useState<SubTabKey>('ALL');
  const [summary, setSummary] = useState<AdminModerationSummary | null>(null);
  const [alerts, setAlerts] = useState<AdminModerationAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogItem[]>([]);
  const [meta, setMeta] = useState<AdminPaginationMeta>(DEFAULT_META);
  const [page, setPage] = useState(1);

  const [statusFilter, setStatusFilter] = useState<string>('PENDING');
  const [severityFilter, setSeverityFilter] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  const [actionDialog, setActionDialog] = useState<{
    alert: AdminModerationAlert;
    action: ModerationResolveAction;
  } | null>(null);
  const [actionNote, setActionNote] = useState('');
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    try {
      const sumRes = await adminApi.getModerationSummary(accessToken);
      setSummary(sumRes);

      if (subTab === 'AUDIT_LOGS') {
        const logsRes = await adminApi.getAuditLogs(accessToken, {
          current: page,
          pageSize: 20,
        });
        setAuditLogs(logsRes.result);
        setMeta(logsRes.meta);
      } else {
        const alertKindParam =
          subTab === 'COMPANY_TRUST'
            ? 'LOW_COMPANY_RATING'
            : subTab === 'JOB_FRAUD'
              ? 'JOB_SCAM_REPORT'
              : undefined;

        const alertsRes = await adminApi.getModerationAlerts(accessToken, {
          current: page,
          pageSize: 15,
          alertKind: alertKindParam,
          severity: severityFilter === 'ALL' ? undefined : severityFilter,
          resolutionStatus: statusFilter === 'ALL' ? undefined : statusFilter,
          search: debouncedSearch || undefined,
        });

        setAlerts(alertsRes.result);
        setMeta(alertsRes.meta);
      }
    } catch (err: any) {
      error('Không thể tải dữ liệu kiểm duyệt', err?.message || 'Vui lòng thử lại sau.');
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, subTab, page, statusFilter, severityFilter, debouncedSearch, error]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openActionModal = (alert: AdminModerationAlert, action: ModerationResolveAction) => {
    const defaultNotes: Record<ModerationResolveAction, string> = {
      LOCK_COMPANY: 'Tạm khóa doanh nghiệp để xác minh độ tin cậy thông tin.',
      UNLOCK_COMPANY: 'Doanh nghiệp đã bổ sung xác minh và được mở khóa.',
      HIDE_JOB: 'Tạm ẩn tin tuyển dụng có dấu hiệu lừa đảo / sai quy định.',
      SHOW_JOB: 'Tin tuyển dụng hợp lệ và được hiển thị lại.',
      LOCK_USER: 'Khóa tài khoản do vi phạm nghiêm trọng chính sách nội dung.',
      WARN_USER: 'Vui lòng rà soát lại nội dung tuyển dụng theo quy định hệ thống.',
      DISMISS: 'Đã kiểm tra và xác nhận không có vi phạm.',
    };
    setActionNote(defaultNotes[action]);
    setActionDialog({ alert, action });
  };

  const handleConfirmAction = async () => {
    if (!accessToken || !actionDialog) return;
    const trimmed = actionNote.trim();
    if (!trimmed) {
      error('Thiếu ghi chú xử lý', 'Vui lòng nhập lý do trước khi xác nhận.');
      return;
    }
    try {
      setIsSubmittingAction(true);
      await adminApi.resolveModerationAlert(accessToken, actionDialog.alert._id, {
        action: actionDialog.action,
        note: trimmed,
      });
      success('Đã xử lý cảnh báo', ACTION_LABELS[actionDialog.action]);
      setActionDialog(null);
      await loadData();
    } catch (err: any) {
      error('Xử lý thất bại', err?.message || 'Không thể thực hiện hành động.');
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const renderAlertActions = (alert: AdminModerationAlert) => {
    if (alert.resolutionStatus !== 'PENDING') {
      return (
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Đã xử lý:{' '}
          <span className="font-bold text-slate-700 dark:text-slate-200">
            {alert.actionTaken ? ACTION_LABELS[alert.actionTaken] : alert.resolutionStatus}
          </span>
          {alert.actionNote ? ` (${alert.actionNote})` : ''}
        </div>
      );
    }

    const buttons: Array<{
      action: ModerationResolveAction;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      tone: string;
    }> = [];

    if (alert.alertKind === 'JOB_SCAM_REPORT') {
      buttons.push({
        action: 'HIDE_JOB',
        label: 'Ẩn tin',
        icon: EyeOff,
        tone: 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300',
      });
      if (alert.companyId) {
        buttons.push({
          action: 'LOCK_COMPANY',
          label: 'Khóa công ty',
          icon: Lock,
          tone: 'bg-rose-600 text-white hover:bg-rose-700',
        });
      }
    } else if (alert.alertKind === 'LOW_COMPANY_RATING') {
      buttons.push({
        action: 'LOCK_COMPANY',
        label: 'Khóa công ty',
        icon: Lock,
        tone: 'bg-rose-600 text-white hover:bg-rose-700',
      });
      buttons.push({
        action: 'UNLOCK_COMPANY',
        label: 'Mở khóa',
        icon: Unlock,
        tone: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300',
      });
    }

    buttons.push({
      action: 'DISMISS',
      label: 'Bỏ qua',
      icon: XCircle,
      tone: 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300',
    });

    return (
      <div className="flex flex-wrap items-center gap-2">
        {buttons.map((b) => {
          const Icon = b.icon;
          return (
            <button
              key={b.action}
              type="button"
              onClick={() => openActionModal(alert, b.action)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer active:scale-95 ${b.tone}`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{b.label}</span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold text-slate-500">Cảnh báo chờ xử lý</p>
          <p className="mt-1 text-2xl font-black text-slate-900 dark:text-white">
            {summary?.pendingTotal ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 p-4">
          <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">Mức độ CRITICAL</p>
          <p className="mt-1 text-2xl font-black text-rose-600 dark:text-rose-400">
            {summary?.criticalPendingCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold text-slate-500">Tin & Công ty bị phản ánh</p>
          <p className="mt-1 text-2xl font-black text-amber-600 dark:text-amber-400">
            {(summary?.pendingByKind.JOB_SCAM_REPORT ?? 0) +
              (summary?.pendingByKind.LOW_COMPANY_RATING ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-semibold text-slate-500">Đã kiểm duyệt xong</p>
          <p className="mt-1 text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {summary?.resolvedTotal ?? 0}
          </p>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-2xl bg-slate-100 dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700 gap-1">
          {[
            { key: 'ALL' as const, label: 'Tất cả cảnh báo', icon: ShieldAlert },
            { key: 'JOB_FRAUD' as const, label: 'Tin bị báo cáo', icon: Briefcase },
            { key: 'COMPANY_TRUST' as const, label: 'Công ty điểm thấp', icon: Building2 },
            { key: 'AUDIT_LOGS' as const, label: 'Nhật ký xử lý Admin', icon: History },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSubTab(tab.key);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-white text-primary shadow-xs dark:bg-slate-900 dark:text-primary-light'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin text-primary' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Filters for Alerts */}
      {subTab !== 'AUDIT_LOGS' && (
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Tìm theo tên công ty, tin tuyển dụng, email..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2 text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
          >
            <option value="PENDING">Đang chờ xử lý</option>
            <option value="ACTION_TAKEN">Đã xử lý vi phạm</option>
            <option value="DISMISSED">Đã bỏ qua</option>
            <option value="ALL">Tất cả trạng thái</option>
          </select>

          <select
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
          >
            <option value="ALL">Tất cả mức độ</option>
            <option value="CRITICAL">CRITICAL</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
          </select>
        </div>
      )}

      {/* Main Content */}
      {subTab === 'AUDIT_LOGS' ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                  <th className="py-3.5 px-4 font-bold">Thời gian</th>
                  <th className="py-3.5 px-4 font-bold">Người thực hiện</th>
                  <th className="py-3.5 px-4 font-bold">Hành động</th>
                  <th className="py-3.5 px-4 font-bold">Đối tượng</th>
                  <th className="py-3.5 px-4 font-bold">Lý do / Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {auditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      Chưa có nhật ký xử lý nào
                    </td>
                  </tr>
                ) : (
                  auditLogs.map((log) => (
                    <tr key={log._id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300">
                        {log.actorEmail}
                      </td>
                      <td className="py-3 px-4">
                        <span className="rounded-lg bg-indigo-50 dark:bg-indigo-950/50 px-2 py-0.5 font-bold text-indigo-700 dark:text-indigo-300">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                        {log.targetName}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {log.reason}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <AdminPagination
            meta={meta}
            itemLabel="nhật ký"
            disabled={isLoading}
            onPageChange={(p) => setPage(p)}
          />
        </div>
      ) : (
        <div className="space-y-3">
          {alerts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 text-center text-slate-400">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500/70 mb-2" />
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                Không có cảnh báo phù hợp bộ lọc
              </p>
            </div>
          ) : (
            alerts.map((alert) => (
              <div
                key={alert._id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${
                          SEVERITY_BADGES[alert.severity] || SEVERITY_BADGES.MEDIUM
                        }`}
                      >
                        {alert.severity} &bull; Risk {alert.riskScore}/100
                      </span>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2.5 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        {KIND_LABELS[alert.alertKind] || alert.alertKind}
                      </span>
                      {alert.triggerCount > 1 && (
                        <span className="text-[11px] font-semibold text-amber-600">
                          ({alert.triggerCount} lần kích hoạt)
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                      <span>{alert.targetName}</span>
                    </h3>

                    {(alert.companyName || alert.ownerEmail) && (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {alert.companyName ? `Công ty: ${alert.companyName}` : ''}
                        {alert.companyName && alert.ownerEmail ? ' • ' : ''}
                        {alert.ownerEmail ? `Tài khoản: ${alert.ownerEmail}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    {(alert.targetType === 'job' || alert.targetType === 'company') && (
                      <a
                        href={
                          alert.targetType === 'job'
                            ? `/jobs/${alert.targetId}`
                            : `/companies/${alert.targetId}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-200"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>Xem đối tượng</span>
                      </a>
                    )}
                    <span>{new Date(alert.lastTriggeredAt || alert.createdAt).toLocaleString('vi-VN')}</span>
                  </div>
                </div>

                {alert.reasons.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-xl p-3">
                    {alert.reasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                )}

                {alert.evidenceSnippets.length > 0 && (
                  <div className="space-y-1 text-[11px] font-mono text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 rounded-xl p-3 border border-rose-200/60 dark:border-rose-900/50">
                    {alert.evidenceSnippets.map((snip, i) => (
                      <p key={i} className="break-all">
                        {snip}
                      </p>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  {renderAlertActions(alert)}
                </div>
              </div>
            ))
          )}

          <AdminPagination
            meta={meta}
            itemLabel="cảnh báo"
            disabled={isLoading}
            onPageChange={(p) => setPage(p)}
          />
        </div>
      )}

      {/* Action Confirmation Modal */}
      {actionDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                {ACTION_LABELS[actionDialog.action]}
              </h3>
              <button
                type="button"
                onClick={() => setActionDialog(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Đối tượng: <strong className="text-slate-900 dark:text-white">{actionDialog.alert.targetName}</strong>
              </p>
              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-200 block">
                  Lý do / ghi chú kiểm duyệt (bắt buộc)
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={actionNote}
                  onChange={(e) => setActionNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={() => setActionDialog(null)}
                className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isSubmittingAction}
                onClick={handleConfirmAction}
                className="rounded-xl bg-primary px-4 py-2 font-bold text-white hover:bg-primary-dark disabled:opacity-50 cursor-pointer"
              >
                {isSubmittingAction ? 'Đang xử lý...' : 'Xác nhận'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
