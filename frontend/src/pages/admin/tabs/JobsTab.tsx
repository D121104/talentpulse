import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  Flame,
  MapPin,
  DollarSign,
  ExternalLink,
  Eye,
  EyeOff,
  Building2,
  RefreshCw,
  X,
  ShieldAlert,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AdminPagination } from '../../../components/admin/AdminPagination';
import { extractPaginatedList } from '../../../lib/adminPagination';
import {
  adminApi,
  type AdminJobItem,
  type AdminPaginationMeta,
} from '../../../lib/adminApi';

interface JobsTabProps {
  jobs?: AdminJobItem[];
  isLoading?: boolean;
  onToggleActive?: (id: string) => Promise<void>;
}

const DEFAULT_META: AdminPaginationMeta = {
  current: 1,
  pageSize: 15,
  pages: 1,
  total: 0,
};

export const JobsTab: React.FC<JobsTabProps> = ({
  jobs: initialJobs,
  isLoading: initialLoading,
  onToggleActive: externalToggle,
}) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const companyFilterId = searchParams.get('companyId');
  const companyFilterName = searchParams.get('companyName');

  const { accessToken } = useAuth();
  const { success, error } = useToast();

  const isControlled = initialJobs !== undefined;
  const [jobs, setJobs] = useState<AdminJobItem[]>(initialJobs || []);
  const [meta, setMeta] = useState<AdminPaginationMeta>(DEFAULT_META);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(
    initialLoading !== undefined ? initialLoading : !initialJobs,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [confirmToggleJob, setConfirmToggleJob] = useState<AdminJobItem | null>(null);
  const [toggleReason, setToggleReason] = useState('');

  useEffect(() => {
    setPage(1);
  }, [companyFilterId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchJobs = useCallback(async () => {
    if (!accessToken || isControlled) return;
    try {
      setIsLoading(true);
      const res = await adminApi.getJobs(accessToken, {
        current: page,
        pageSize: 15,
        search: debouncedSearch || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        companyId: companyFilterId || undefined,
      });
      const normalized = extractPaginatedList(res, page, 15);
      setJobs(normalized.result);
      setMeta(normalized.meta);
    } catch (err: any) {
      console.error('Failed to load jobs', err);
      error(err.message || 'Không thể tải danh sách tin tuyển dụng');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [accessToken, isControlled, page, debouncedSearch, statusFilter, companyFilterId, error]);

  useEffect(() => {
    if (initialJobs !== undefined) {
      setJobs(initialJobs);
      return;
    }
    fetchJobs();
  }, [initialJobs, fetchJobs]);

  const handleToggleActive = async (id: string, reason?: string) => {
    if (externalToggle) {
      await externalToggle(id);
      return;
    }
    if (!accessToken) return;
    try {
      await adminApi.toggleJobActive(accessToken, id, reason);
      success('Đã thay đổi trạng thái hiển thị của việc làm');
      fetchJobs();
    } catch (err: any) {
      error(err.message || 'Thao tác thất bại');
    }
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    fetchJobs();
  };

  const getJobTitle = (job: AdminJobItem): string => {
    return job.title || job.name || 'Tin tuyển dụng';
  };

  const getJobLocation = (loc: any): string => {
    if (!loc) return 'Toàn quốc';
    if (typeof loc === 'string') return loc;
    if (typeof loc === 'object') {
      if (typeof loc.name === 'string') return loc.name;
      if (typeof loc.address === 'string') return loc.address;
      if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
        const [lng, lat] = loc.coordinates;
        if (typeof lat === 'number' && typeof lng === 'number') {
          return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        }
      }
    }
    return 'Toàn quốc';
  };

  const formatSalary = (salary?: string | number): string => {
    if (!salary) return 'Thỏa thuận';
    const num = Number(salary);
    if (!isNaN(num) && num > 0) {
      return `${num.toLocaleString('vi-VN')} đ`;
    }
    return String(salary);
  };

  const filteredJobs = isControlled
    ? jobs.filter((job) => {
        const title = getJobTitle(job).toLowerCase();
        const companyName = (job.company?.name || '').toLowerCase();
        const locationText = getJobLocation(job.location).toLowerCase();
        const query = searchTerm.toLowerCase();

        const matchSearch =
          title.includes(query) ||
          companyName.includes(query) ||
          locationText.includes(query);

        const matchStatus =
          statusFilter === 'ALL' ? true : statusFilter === 'ACTIVE' ? job.isActive : !job.isActive;

        const matchCompany = companyFilterId
          ? job.company?._id === companyFilterId ||
            Boolean(companyFilterName && job.company?.name?.toLowerCase() === companyFilterName.toLowerCase())
          : true;

        return matchSearch && matchStatus && matchCompany;
      })
    : jobs;

  if (isLoading && jobs.length === 0) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="h-96 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Active Company Filter Notice */}
      {(companyFilterName || companyFilterId) && (
        <div className="flex items-center justify-between p-3.5 rounded-2xl bg-primary/10 border border-primary/20 text-xs text-primary dark:text-primary-light">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 shrink-0 text-primary" />
            <span>
              Đang lọc tin tuyển dụng theo doanh nghiệp:{' '}
              <strong className="underline underline-offset-2">
                {companyFilterName || companyFilterId}
              </strong>{' '}
              ({isControlled ? filteredJobs.length : meta.total} việc làm)
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const newParams = new URLSearchParams(searchParams);
              newParams.delete('companyId');
              newParams.delete('companyName');
              setSearchParams(newParams);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-white/80 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 shadow-xs transition cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Bỏ lọc doanh nghiệp</span>
          </button>
        </div>
      )}

      {/* Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo chức danh việc làm, công ty, địa điểm..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-xs text-slate-800 placeholder-slate-400 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
          />
        </div>

        {/* Status Filter & Refresh */}
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ALL');
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'ALL'
                  ? 'bg-white text-primary shadow-xs dark:bg-slate-900 dark:text-primary-light'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isControlled ? `Tất cả (${jobs.length})` : 'Tất cả'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('ACTIVE');
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'ACTIVE'
                  ? 'bg-white text-primary shadow-xs dark:bg-slate-900 dark:text-primary-light'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isControlled
                ? `Đang hiển thị (${jobs.filter((j) => j.isActive).length})`
                : 'Đang hiển thị'}
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilter('INACTIVE');
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                statusFilter === 'INACTIVE'
                  ? 'bg-white text-primary shadow-xs dark:bg-slate-900 dark:text-primary-light'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {isControlled
                ? `Đã ẩn / Tạm dừng (${jobs.filter((j) => !j.isActive).length})`
                : 'Đã ẩn / Tạm dừng'}
            </button>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-primary' : ''}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>
        </div>
      </div>

      {/* Jobs Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <th className="py-3.5 px-4 font-bold">Vị trí tuyển dụng</th>
                <th className="py-3.5 px-4 font-bold">Doanh nghiệp</th>
                <th className="py-3.5 px-4 font-bold">Địa điểm & Mức lương</th>
                <th className="py-3.5 px-4 font-bold">Nhãn HOT</th>
                <th className="py-3.5 px-4 font-bold">Trạng thái duyệt</th>
                <th className="py-3.5 px-4 font-bold">Ngày đăng</th>
                <th className="py-3.5 px-4 text-right font-bold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredJobs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Không tìm thấy việc làm nào phù hợp
                  </td>
                </tr>
              ) : (
                filteredJobs.map((job) => (
                  <tr
                    key={job._id}
                    className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="py-3.5 px-4">
                      <div className="max-w-[240px]">
                        <p className="font-bold text-slate-900 dark:text-white truncate">
                          {getJobTitle(job)}
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                          <p className="text-[11px] text-slate-400 capitalize">
                            {job.level || 'Chuyên viên'} &bull; {job.experience || '1-3 năm'}
                          </p>
                          {(job.reportCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 dark:bg-rose-950/60 px-2 py-0.5 text-[10px] font-black text-rose-700 dark:text-rose-300">
                              <ShieldAlert className="h-3 w-3" />
                              {job.reportCount} báo cáo
                            </span>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        {job.company?.logo ? (
                          <img
                            src={job.company.logo}
                            alt={job.company?.name || 'Company Logo'}
                            className="h-6 w-6 rounded-md object-contain border border-slate-200"
                          />
                        ) : (
                          <Building2 className="h-4 w-4 text-slate-400" />
                        )}
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[160px]">
                          {job.company?.name || 'Chưa liên kết'}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                          <MapPin className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[140px]" title={getJobLocation(job.location)}>
                            {getJobLocation(job.location)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                          <DollarSign className="h-3 w-3 shrink-0" />
                          <span>{formatSalary(job.salary)}</span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      {job.isHot ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10px] font-black text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                          <Flame className="h-3 w-3 text-amber-500" />
                          HOT VIP
                        </span>
                      ) : (
                        <span className="text-slate-400 text-[11px]">Thường</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      {job.isActive ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          Hiển thị
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-500 font-bold">
                          <XCircle className="h-3 w-3" />
                          Đang ẩn
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap">
                      {new Date(job.createdAt).toLocaleDateString('vi-VN')}
                    </td>

                    <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <Link
                        to={`/jobs/${job._id}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 transition"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Xem tin
                      </Link>

                      <button
                        type="button"
                        onClick={() => {
                          if (job.isActive) {
                            setConfirmToggleJob(job);
                          } else {
                            void handleToggleActive(job._id);
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                          job.isActive
                            ? 'bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400'
                            : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400'
                        }`}
                      >
                        {job.isActive ? (
                          <>
                            <EyeOff className="h-3 w-3" />
                            Ẩn tin
                          </>
                        ) : (
                          <>
                            <Eye className="h-3 w-3" />
                            Hiện tin
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {!isControlled && (
          <AdminPagination
            meta={meta}
            itemLabel="tin tuyển dụng"
            disabled={isLoading}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        )}
      </div>

      {/* Confirm Hide Job Modal with Reason */}
      {confirmToggleJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-black text-rose-600 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4" />
                <span>Ẩn tin tuyển dụng</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setConfirmToggleJob(null);
                  setToggleReason('');
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Tin: <strong className="text-slate-900 dark:text-white">{getJobTitle(confirmToggleJob)}</strong>
              </p>
              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-200 block">
                  Lý do ẩn tin (gửi thông báo cho HR, tùy chọn)
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={toggleReason}
                  onChange={(e) => setToggleReason(e.target.value)}
                  placeholder="Ví dụ: Phát hiện yêu cầu đóng phí trước khi nhận việc..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setConfirmToggleJob(null);
                  setToggleReason('');
                }}
                className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetId = confirmToggleJob._id;
                  await handleToggleActive(targetId, toggleReason);
                  setConfirmToggleJob(null);
                  setToggleReason('');
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 cursor-pointer"
              >
                Xác nhận ẩn tin
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
