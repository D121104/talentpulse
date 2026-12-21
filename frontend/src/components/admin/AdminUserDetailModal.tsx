import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  Building2,
  Hash,
  Users2,
  Mail,
  Calendar,
  Clock,
  Crown,
  Lock,
  Unlock,
  CheckCircle2,
  XCircle,
  FileText,
  Briefcase,
  MapPin,
  UserRound,
  AlertTriangle,
  Loader2,
  Activity,
} from 'lucide-react';
import {
  adminApi,
  type AdminUserDetailResponse,
  type AdminUserItem,
} from '../../lib/adminApi';

interface AdminUserDetailModalProps {
  user: AdminUserItem | null;
  accessToken: string | null;
  onClose: () => void;
  onApproveHr?: (userId: string) => Promise<void>;
  onRejectHr?: (user: AdminUserItem) => void;
  onLockUser?: (user: AdminUserItem) => void;
  onUnlockUser?: (userId: string) => Promise<void>;
}

export const AdminUserDetailModal: React.FC<AdminUserDetailModalProps> = ({
  user,
  accessToken,
  onClose,
  onApproveHr,
  onRejectHr,
  onLockUser,
  onUnlockUser,
}) => {
  const [detail, setDetail] = useState<AdminUserDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isApproving, setIsApproving] = useState(false);

  useEffect(() => {
    if (!user) {
      setDetail(null);
      return;
    }

    let cancelled = false;
    setDetail(null);

    if (!accessToken) return;

    setIsLoading(true);
    adminApi
      .getUserDetail(accessToken, user._id)
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
        }
      })
      .catch(() => {
        // Keep base user card visible when detail endpoint is unavailable in controlled tests
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, accessToken]);

  if (!user) return null;

  const current: AdminUserItem & Partial<AdminUserDetailResponse> = detail || user;
  const isHR = current.role === 'HR';
  const isAdmin = current.role === 'ADMIN';
  const isCandidate = !isHR && !isAdmin;
  const displayName = current.name || current.email || 'Người dùng';
  const regCompany = current.registrationCompany;
  const linkedCompany = current.company;

  const formatDateTime = (value?: string | null) => {
    if (!value) return 'Chưa có dữ liệu';
    return new Date(value).toLocaleString('vi-VN');
  };

  const handleApproveClick = async () => {
    if (!onApproveHr || isApproving) return;
    try {
      setIsApproving(true);
      await onApproveHr(current._id);
      onClose();
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết tài khoản người dùng"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white/95 px-6 py-5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-3.5 min-w-0">
            {current.avatar ? (
              <img
                src={current.avatar}
                alt={displayName}
                className="h-12 w-12 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-base font-extrabold text-primary dark:bg-primary/20">
                {displayName.charAt(0).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {displayName}
                </h3>
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    isAdmin
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : isHR
                      ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/50 dark:text-purple-300'
                      : 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                  }`}
                >
                  {isAdmin
                    ? 'Quản trị viên'
                    : isHR
                    ? 'Nhà tuyển dụng (HR)'
                    : 'Ứng viên'}
                </span>
                {current.isPremium && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    <Crown className="h-3 w-3" />
                    {current.premiumPlan || 'Premium'}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5 text-slate-400" />
                  {current.email}
                </span>
                {current.isVerified ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Đã xác thực email
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Chưa xác thực email
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5">
          {isLoading && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
              <span>Đang tải thông tin xác minh chi tiết...</span>
            </div>
          )}

          {/* Account Integrity & Anti-Clone Signals */}
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40">
            <h4 className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <UserRound className="h-3.5 w-3.5 text-primary" />
              Thông tin tài khoản cơ bản & độ tin cậy
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white p-3 border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <p className="text-[11px] text-slate-400">Ngày đăng ký</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {formatDateTime(current.createdAt)}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3 border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <p className="text-[11px] text-slate-400">Xác thực & phiên đăng nhập</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <Activity className="h-3.5 w-3.5 text-slate-400" />
                  {detail
                    ? detail.hasRefreshSession
                      ? 'Đã từng đăng nhập hệ thống'
                      : 'Chưa ghi nhận phiên đăng nhập'
                    : current.isVerified
                    ? 'Email đã xác thực'
                    : 'Chưa xác thực email'}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3 border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <p className="text-[11px] text-slate-400">Cập nhật gần nhất</p>
                <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {formatDateTime(current.updatedAt || current.createdAt)}
                </p>
              </div>

              <div className="rounded-xl bg-white p-3 border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                <p className="text-[11px] text-slate-400">Thông tin cá nhân cơ bản</p>
                <p className="mt-0.5 font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {[
                    current.gender || null,
                    current.age ? `${current.age} tuổi` : null,
                    current.address || null,
                  ]
                    .filter(Boolean)
                    .join(' • ') || 'Chưa cập nhật thêm'}
                </p>
              </div>
            </div>

            {current.isLocked && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-300">
                <Lock className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">Tài khoản đang bị khóa:</span>{' '}
                  {current.lockedReason || 'Không có lý do cụ thể'}
                </div>
              </div>
            )}
          </div>

          {/* HR Registration Company & Verification Section */}
          {isHR && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-purple-200/80 bg-purple-50/40 p-4 dark:border-purple-900/40 dark:bg-purple-950/15">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h4 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-300">
                    <Building2 className="h-4 w-4" />
                    Thông tin doanh nghiệp khai báo khi đăng ký
                  </h4>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      current.isApproved
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {current.isApproved ? 'Đã duyệt tài khoản HR' : 'Đang chờ Admin duyệt'}
                  </span>
                </div>

                {regCompany && (regCompany.name || regCompany.taxCode || regCompany.scale) ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="sm:col-span-3 rounded-xl bg-white p-3 border border-purple-100 dark:bg-slate-900 dark:border-slate-800">
                      <p className="text-[11px] text-slate-400">Tên công ty đã nhập</p>
                      <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                        {regCompany.name || 'Không nhập'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-white p-3 border border-purple-100 dark:bg-slate-900 dark:border-slate-800">
                      <p className="text-[11px] text-slate-400">Mã số thuế</p>
                      <p className="mt-0.5 flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                        <Hash className="h-3.5 w-3.5 text-slate-400" />
                        {regCompany.taxCode || 'Không nhập'}
                      </p>
                    </div>
                    <div className="sm:col-span-2 rounded-xl bg-white p-3 border border-purple-100 dark:bg-slate-900 dark:border-slate-800">
                      <p className="text-[11px] text-slate-400">Quy mô nhân sự</p>
                      <p className="mt-0.5 flex items-center gap-1 font-bold text-slate-900 dark:text-white">
                        <Users2 className="h-3.5 w-3.5 text-slate-400" />
                        {regCompany.scale || 'Không nhập'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="rounded-xl bg-white px-3.5 py-2.5 text-xs text-slate-500 border border-slate-100 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-400">
                    HR không nhập thông tin công ty lúc đăng ký (sẽ tự chọn gia nhập hoặc tạo công ty sau khi được duyệt).
                  </p>
                )}

                {/* Linked company & posted jobs */}
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-white p-3 border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                    <p className="text-[11px] text-slate-400">Công ty đang liên kết hiện tại</p>
                    <p className="mt-0.5 font-bold text-slate-900 dark:text-white">
                      {linkedCompany?.name || 'Chưa tham gia công ty nào'}
                    </p>
                  </div>
                  <div className="rounded-xl bg-white p-3 border border-slate-100 dark:bg-slate-900 dark:border-slate-800">
                    <p className="text-[11px] text-slate-400">Số tin tuyển dụng đã đăng</p>
                    <p className="mt-0.5 flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                      {detail?.hrStats ? `${detail.hrStats.jobsPostedCount} tin` : '0 tin'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Matching Companies Comparison */}
              {detail?.matchingCompanies && detail.matchingCompanies.length > 0 && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
                  <h5 className="mb-2 flex items-center gap-2 text-xs font-extrabold text-amber-900 dark:text-amber-300">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Đối chiếu doanh nghiệp trùng tên hoặc mã số thuế trên hệ thống ({detail.matchingCompanies.length})
                  </h5>
                  <div className="space-y-2">
                    {detail.matchingCompanies.map((mc) => (
                      <div
                        key={mc._id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs border border-amber-200/70 dark:bg-slate-900 dark:border-slate-800"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 dark:text-white truncate">
                            {mc.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                            {mc.taxCode && <span>MST: {mc.taxCode}</span>}
                            {mc.scale && <span>• {mc.scale}</span>}
                            {mc.address && (
                              <span className="inline-flex items-center gap-0.5 truncate max-w-[260px]">
                                <MapPin className="h-3 w-3 shrink-0" />
                                {mc.address}
                              </span>
                            )}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            mc.isActive
                              ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          }`}
                        >
                          {mc.isActive ? 'Đang hoạt động' : 'Đang khóa'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Candidate Summary Section (Strict Privacy: Counts Only) */}
          {isCandidate && (
            <div className="rounded-2xl border border-blue-200/80 bg-blue-50/40 p-4 dark:border-blue-900/40 dark:bg-blue-950/15">
              <h4 className="mb-3 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-blue-800 dark:text-blue-300">
                <FileText className="h-4 w-4" />
                Chỉ số hồ sơ & hoạt động (ẩn nội dung CV riêng tư)
              </h4>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl bg-white p-3 border border-blue-100 dark:bg-slate-900 dark:border-slate-800">
                  <p className="text-[11px] text-slate-400">Tổng số CV</p>
                  <p className="mt-1 text-lg font-black text-slate-900 dark:text-white">
                    {detail?.candidateStats ? detail.candidateStats.totalCvCount : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white p-3 border border-blue-100 dark:bg-slate-900 dark:border-slate-800">
                  <p className="text-[11px] text-slate-400">CV tải lên</p>
                  <p className="mt-1 text-lg font-black text-slate-900 dark:text-white">
                    {detail?.candidateStats ? detail.candidateStats.uploadedCvCount : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white p-3 border border-blue-100 dark:bg-slate-900 dark:border-slate-800">
                  <p className="text-[11px] text-slate-400">CV tạo online</p>
                  <p className="mt-1 text-lg font-black text-slate-900 dark:text-white">
                    {detail?.candidateStats ? detail.candidateStats.onlineCvCount : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-white p-3 border border-blue-100 dark:bg-slate-900 dark:border-slate-800">
                  <p className="text-[11px] text-slate-400">Lượt ứng tuyển</p>
                  <p className="mt-1 text-lg font-black text-slate-900 dark:text-white">
                    {detail?.candidateStats ? detail.candidateStats.applicationsCount : '—'}
                  </p>
                </div>
              </div>

              {detail?.candidateStats && (
                <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      detail.candidateStats.isJobSeeking
                        ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {detail.candidateStats.isJobSeeking ? 'Đang bật tìm việc' : 'Chưa bật tìm việc'}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      detail.candidateStats.allowRecruiterSearch
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {detail.candidateStats.allowRecruiterSearch
                      ? 'Cho phép NTD tìm kiếm'
                      : 'Tắt NTD tìm kiếm'}
                  </span>
                </div>
              )}

              <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                Chỉ hiển thị số lượng thống kê để xác minh tài khoản thật; nội dung và tệp CV của ứng viên được ẩn theo chính sách bảo mật.
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
          {isHR && !current.isApproved && onApproveHr && (
            <button
              type="button"
              disabled={isApproving}
              onClick={() => void handleApproveClick()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>{isApproving ? 'Đang duyệt...' : 'Duyệt tài khoản HR'}</span>
            </button>
          )}

          {isHR && !current.isApproved && onRejectHr && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRejectHr(current);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400 transition cursor-pointer"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>Từ chối</span>
            </button>
          )}

          {!isAdmin && current.isLocked && onUnlockUser && (
            <button
              type="button"
              onClick={async () => {
                await onUnlockUser(current._id);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 transition cursor-pointer"
            >
              <Unlock className="h-3.5 w-3.5" />
              <span>Mở khóa</span>
            </button>
          )}

          {!isAdmin && !current.isLocked && onLockUser && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onLockUser(current);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-400 transition cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Khóa tài khoản</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
