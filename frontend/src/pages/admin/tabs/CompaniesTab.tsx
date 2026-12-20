import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  CheckCircle2,
  XCircle,
  Globe,
  MapPin,
  Briefcase,
  Power,
  RefreshCw,
  ExternalLink,
  X,
  Flame,
  DollarSign,
  Eye,
  EyeOff,
  AlertTriangle,
  Star,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext';
import { useToast } from '../../../context/ToastContext';
import { AdminPagination } from '../../../components/admin/AdminPagination';
import { extractPaginatedList } from '../../../lib/adminPagination';
import {
  adminApi,
  type AdminCompanyFeedbackDetail,
  type AdminCompanyItem,
  type AdminJobItem,
  type AdminPaginationMeta,
} from '../../../lib/adminApi';

interface CompaniesTabProps {
  companies?: AdminCompanyItem[];
  isLoading?: boolean;
  onToggleActive?: (id: string) => Promise<void>;
}

const DEFAULT_META: AdminPaginationMeta = {
  current: 1,
  pageSize: 15,
  pages: 1,
  total: 0,
};

export const CompaniesTab: React.FC<CompaniesTabProps> = ({
  companies: initialCompanies,
  isLoading: initialLoading,
  onToggleActive: externalToggle,
}) => {
  const navigate = useNavigate();
  const { accessToken } = useAuth();
  const { success, error } = useToast();

  const isControlled = initialCompanies !== undefined;
  const [companies, setCompanies] = useState<AdminCompanyItem[]>(initialCompanies || []);
  const [meta, setMeta] = useState<AdminPaginationMeta>(DEFAULT_META);
  const [page, setPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(
    initialLoading !== undefined ? initialLoading : !initialCompanies,
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [confirmLockCompany, setConfirmLockCompany] = useState<AdminCompanyItem | null>(null);
  const [lockReason, setLockReason] = useState('');
  const [togglingCompanyId, setTogglingCompanyId] = useState<string | null>(null);

  // Company Trust Feedback Modal
  const [feedbackModal, setFeedbackModal] = useState<AdminCompanyFeedbackDetail | null>(null);
  const [isLoadingFeedbacks, setIsLoadingFeedbacks] = useState(false);

  // Selected company modal for viewing jobs
  const [selectedCompany, setSelectedCompany] = useState<AdminCompanyItem | null>(null);
  const [companyJobs, setCompanyJobs] = useState<AdminJobItem[]>([]);
  const [isLoadingCompanyJobs, setIsLoadingCompanyJobs] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const fetchCompanies = useCallback(async () => {
    if (!accessToken || isControlled) return;
    try {
      setIsLoading(true);
      const res = await adminApi.getCompanies(accessToken, {
        current: page,
        pageSize: 15,
        search: debouncedSearch || undefined,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
      });
      const normalized = extractPaginatedList(res, page, 15);
      setCompanies(normalized.result);
      setMeta(normalized.meta);
    } catch (err: any) {
      console.error('Failed to load companies', err);
      error(err.message || 'Không thể tải danh sách doanh nghiệp');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [accessToken, isControlled, page, debouncedSearch, statusFilter, error]);

  useEffect(() => {
    if (initialCompanies !== undefined) {
      setCompanies(initialCompanies);
      return;
    }
    fetchCompanies();
  }, [initialCompanies, fetchCompanies]);

  const handleToggleActive = async (id: string, reason?: string) => {
    setTogglingCompanyId(id);
    try {
      if (externalToggle) {
        await externalToggle(id);
        return;
      }
      if (!accessToken) return;
      await adminApi.toggleCompanyActive(accessToken, id, reason);
      success('Đã cập nhật trạng thái hoạt động của doanh nghiệp');
      await fetchCompanies();
    } catch (err: any) {
      error(err.message || 'Thao tác thất bại');
    } finally {
      setTogglingCompanyId(null);
    }
  };

  const handleOpenFeedbacks = async (company: AdminCompanyItem) => {
    if (!accessToken) return;
    setIsLoadingFeedbacks(true);
    try {
      const data = await adminApi.getCompanyFeedbacks(accessToken, company._id);
      setFeedbackModal(data);
    } catch (err: any) {
      error('Không thể tải đánh giá', err?.message || 'Vui lòng thử lại sau.');
    } finally {
      setIsLoadingFeedbacks(false);
    }
  };

  const handleToggleHideFeedback = async (companyId: string, userId: string) => {
    if (!accessToken) return;
    try {
      await adminApi.toggleHideCompanyFeedback(accessToken, companyId, userId);
      const updated = await adminApi.getCompanyFeedbacks(accessToken, companyId);
      setFeedbackModal(updated);
      success('Đã cập nhật trạng thái hiển thị nhận xét');
    } catch (err: any) {
      error(err?.message || 'Thao tác thất bại');
    }
  };

  const handleManualRefresh = () => {
    setIsRefreshing(true);
    fetchCompanies();
  };

  // Open modal and fetch jobs for the company
  const handleOpenCompanyJobs = async (company: AdminCompanyItem) => {
    setSelectedCompany(company);
    setIsLoadingCompanyJobs(true);
    try {
      if (!accessToken) return;
      const res = await adminApi.getJobs(accessToken, {
        companyId: company._id,
        pageSize: 50,
      });
      setCompanyJobs(extractPaginatedList(res, 1, 50).result);
    } catch (err: any) {
      error(err.message || 'Không thể tải danh sách việc làm');
    } finally {
      setIsLoadingCompanyJobs(false);
    }
  };

  const handleCloseJobsModal = () => {
    setSelectedCompany(null);
    setCompanyJobs([]);
  };

  // Toggle active state of a job from inside the modal
  const handleToggleJobActiveInModal = async (jobId: string) => {
    if (!accessToken) return;
    try {
      await adminApi.toggleJobActive(accessToken, jobId);
      success('Đã cập nhật trạng thái việc làm');
      if (selectedCompany) {
        const updated = await adminApi.getJobs(accessToken, {
          companyId: selectedCompany._id,
          pageSize: 50,
        });
        setCompanyJobs(extractPaginatedList(updated, 1, 50).result);
      }
      fetchCompanies();
    } catch (err: any) {
      error(err.message || 'Thao tác thất bại');
    }
  };

  const formatJobLocation = (loc: any): string => {
    if (!loc) return 'Toàn quốc';
    if (typeof loc === 'string') return loc.trim() || 'Toàn quốc';
    if (typeof loc === 'object') {
      if (typeof loc.name === 'string' && loc.name.trim()) return loc.name;
      if (typeof loc.address === 'string' && loc.address.trim()) return loc.address;
      if (Array.isArray(loc.coordinates) && loc.coordinates.length >= 2) {
        const [lng, lat] = loc.coordinates;
        if (typeof lat === 'number' && typeof lng === 'number') {
          return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        }
      }
    }
    return 'Toàn quốc';
  };

  const getCompanyLocation = (c: AdminCompanyItem): string => {
    if (c.address && typeof c.address === 'string' && c.address.trim()) {
      return c.address;
    }
    if (c.location) {
      if (typeof c.location === 'string' && c.location.trim()) {
        return c.location;
      }
      if (typeof c.location === 'object' && Array.isArray((c.location as any).coordinates)) {
        const [lng, lat] = (c.location as any).coordinates;
        if (typeof lat === 'number' && typeof lng === 'number') {
          return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
        }
      }
    }
    return '';
  };

  const formatSalary = (salary?: string | number): string => {
    if (!salary) return 'Thỏa thuận';
    const num = Number(salary);
    if (!isNaN(num) && num > 0) {
      return `${num.toLocaleString('vi-VN')} đ`;
    }
    return String(salary);
  };

  const filteredCompanies = isControlled
    ? companies.filter((c) => {
        const locStr = getCompanyLocation(c).toLowerCase();
        const query = searchTerm.toLowerCase();
        const matchSearch =
          (c.name || '').toLowerCase().includes(query) ||
          (c.taxCode && c.taxCode.toLowerCase().includes(query)) ||
          locStr.includes(query);

        const matchStatus =
          statusFilter === 'ALL' ? true : statusFilter === 'ACTIVE' ? c.isActive : !c.isActive;

        return matchSearch && matchStatus;
      })
    : companies;

  if (isLoading && companies.length === 0) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-14 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
        <div className="h-96 rounded-2xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên doanh nghiệp, mã số thuế, địa điểm..."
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
              {isControlled ? `Tất cả (${companies.length})` : 'Tất cả'}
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
                ? `Đang hoạt động (${companies.filter((c) => c.isActive).length})`
                : 'Đang hoạt động'}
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
                ? `Tạm khóa (${companies.filter((c) => !c.isActive).length})`
                : 'Tạm khóa'}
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

      {/* Companies Table */}
      <div className="rounded-2xl border border-slate-200/80 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-800/50">
                <th className="py-3.5 px-4 font-bold">Doanh nghiệp</th>
                <th className="py-3.5 px-4 font-bold">Mã số thuế</th>
                <th className="py-3.5 px-4 font-bold">Địa điểm / Website</th>
                <th className="py-3.5 px-4 font-bold">Số tin đang tuyển</th>
                <th className="py-3.5 px-4 font-bold">Độ tin cậy</th>
                <th className="py-3.5 px-4 font-bold">Trạng thái</th>
                <th className="py-3.5 px-4 text-right font-bold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCompanies.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Không tìm thấy doanh nghiệp nào phù hợp
                  </td>
                </tr>
              ) : (
                filteredCompanies.map((c) => (
                  <tr
                    key={c._id}
                    className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        {c.logo ? (
                          <img
                            src={c.logo}
                            alt={c.name}
                            className="h-9 w-9 rounded-xl object-contain border border-slate-200 bg-white p-0.5 dark:border-slate-700"
                          />
                        ) : (
                          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600 font-bold dark:bg-purple-950/50 dark:text-purple-300">
                            {(c.name || '?').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">{c.name}</p>
                          {c.industry && (
                            <p className="text-[11px] text-slate-400">{c.industry}</p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-mono font-medium text-slate-700 dark:text-slate-300">
                      {c.taxCode || '—'}
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="space-y-0.5">
                        {getCompanyLocation(c) ? (
                          <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[160px]" title={getCompanyLocation(c)}>
                              {getCompanyLocation(c)}
                            </span>
                          </div>
                        ) : null}
                        {c.website && (
                          <a
                            href={c.website.startsWith('http') ? c.website : `https://${c.website}`}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-1 text-primary dark:text-primary-light hover:underline"
                          >
                            <Globe className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[160px]">{c.website}</span>
                          </a>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4 font-bold text-slate-800 dark:text-slate-200">
                      <button
                        type="button"
                        onClick={() => handleOpenCompanyJobs(c)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary dark:bg-primary/20 dark:hover:bg-primary/30 dark:text-primary-light px-2.5 py-1 text-xs font-bold transition cursor-pointer"
                        title="Xem danh sách việc làm của doanh nghiệp"
                      >
                        <Briefcase className="h-3.5 w-3.5" />
                        <span>{c.jobCount ?? 0} tin</span>
                        <ExternalLink className="h-3 w-3 opacity-70" />
                      </button>
                    </td>

                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        disabled={isLoadingFeedbacks}
                        onClick={() => void handleOpenFeedbacks(c)}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                          (c.lowRatingCount ?? 0) >= 2 || ((c.totalVotes ?? 0) > 0 && (c.avgRating ?? 0) <= 2.5)
                            ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300'
                            : 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                        title="Xem chi tiết đánh giá của ứng viên"
                      >
                        <Star className="h-3.5 w-3.5 fill-current" />
                        <span>
                          {(c.totalVotes ?? 0) > 0 ? `${(c.avgRating ?? 0).toFixed(1)}/5 (${c.totalVotes})` : 'Chưa có'}
                        </span>
                        {(c.lowRatingCount ?? 0) > 0 && (
                          <span className="text-[10px] font-black text-rose-600 dark:text-rose-400">
                            • {c.lowRatingCount} xấu
                          </span>
                        )}
                      </button>
                    </td>

                    <td className="py-3.5 px-4">
                      {c.isActive ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          Hoạt động
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-500 font-bold">
                          <XCircle className="h-3 w-3" />
                          Tạm khóa
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={togglingCompanyId === c._id}
                        onClick={() => {
                          if (c.isActive) {
                            setConfirmLockCompany(c);
                          } else {
                            void handleToggleActive(c._id);
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50 cursor-pointer ${
                          c.isActive
                            ? 'bg-rose-50 text-rose-600 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-400'
                            : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {togglingCompanyId === c._id
                          ? 'Đang xử lý...'
                          : c.isActive
                            ? 'Khóa DN'
                            : 'Mở khóa DN'}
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
            itemLabel="doanh nghiệp"
            disabled={isLoading}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        )}
      </div>

      {/* Modal: Company Jobs List */}
      {selectedCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-3xl bg-white p-6 sm:p-8 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {selectedCompany.logo ? (
                  <img
                    src={selectedCompany.logo}
                    alt={selectedCompany.name}
                    className="h-10 w-10 rounded-xl object-contain border border-slate-200 bg-white p-0.5 dark:border-slate-700"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-100 text-purple-700 font-bold dark:bg-purple-950/50 dark:text-purple-300">
                    {selectedCompany.name.charAt(0).toUpperCase()}
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {selectedCompany.name}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Danh sách việc làm ({companyJobs.length} tin)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigate(
                      `/admin/jobs?companyId=${selectedCompany._id}&companyName=${encodeURIComponent(
                        selectedCompany.name,
                      )}`,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 dark:text-primary-light transition cursor-pointer"
                >
                  <span>Mở trong Quản lý việc làm</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCloseJobsModal}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto py-4">
              {isLoadingCompanyJobs ? (
                <div className="space-y-3 py-6 animate-pulse">
                  <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800" />
                  <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800" />
                  <div className="h-14 rounded-xl bg-slate-100 dark:bg-slate-800" />
                </div>
              ) : companyJobs.length === 0 ? (
                <div className="py-12 text-center text-slate-400">
                  <Briefcase className="mx-auto h-10 w-10 mb-2 opacity-40" />
                  <p className="text-sm font-semibold">Công ty chưa đăng tin tuyển dụng nào</p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
                  {companyJobs.map((job) => {
                    const jobTitle = job.name || job.title || 'Tin tuyển dụng';
                    return (
                      <div
                        key={job._id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/50 dark:hover:bg-slate-800/40 transition"
                      >
                        <div className="space-y-1 max-w-md">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-slate-900 dark:text-white text-xs sm:text-sm">
                              {jobTitle}
                            </p>
                            {job.isHot && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-black text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                                <Flame className="h-3 w-3 text-amber-500" />
                                HOT VIP
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                            <span className="flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                              <DollarSign className="h-3 w-3" />
                              {formatSalary(job.salary)}
                            </span>
                            {job.location && (
                              <span className="flex items-center gap-1">
                                <MapPin className="h-3 w-3" />
                                {formatJobLocation(job.location)}
                              </span>
                            )}
                            <span>&bull; {job.level || 'Chuyên viên'}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              job.isActive
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {job.isActive ? 'Hiển thị' : 'Đang ẩn'}
                          </span>

                          <button
                            type="button"
                            onClick={() => handleToggleJobActiveInModal(job._id)}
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

                          <a
                            href={`/jobs/${job._id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 transition"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Xem
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <button
                type="button"
                onClick={handleCloseJobsModal}
                className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Lock Company Modal */}
      {confirmLockCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <h3 className="text-base font-black text-rose-600 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5" />
              Xác Nhận Khóa Doanh Nghiệp
            </h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Bạn có chắc chắn muốn khóa doanh nghiệp{' '}
              <strong>{confirmLockCompany.name}</strong>? Tất cả{' '}
              <strong>{confirmLockCompany.jobCount ?? 0}</strong> tin tuyển dụng thuộc doanh nghiệp
              này sẽ tạm ngừng hiển thị với ứng viên và trên kết quả tìm kiếm cho đến khi được mở
              khóa lại.
            </p>
            <div className="mt-3 space-y-1.5 text-xs">
              <label className="font-bold text-slate-700 dark:text-slate-200 block">
                Lý do khóa doanh nghiệp (tùy chọn)
              </label>
              <textarea
                rows={2}
                maxLength={500}
                value={lockReason}
                onChange={(e) => setLockReason(e.target.value)}
                placeholder="Ví dụ: Nhận nhiều phản ánh tiêu cực về độ minh bạch thông tin..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
              />
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={togglingCompanyId === confirmLockCompany._id}
                onClick={() => {
                  setConfirmLockCompany(null);
                  setLockReason('');
                }}
                className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={togglingCompanyId === confirmLockCompany._id}
                onClick={async () => {
                  const targetId = confirmLockCompany._id;
                  await handleToggleActive(targetId, lockReason);
                  setConfirmLockCompany(null);
                  setLockReason('');
                }}
                className="rounded-xl bg-rose-600 px-5 py-2 font-bold text-white shadow-md shadow-rose-600/25 hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {togglingCompanyId === confirmLockCompany._id
                  ? 'Đang khóa...'
                  : 'Xác Nhận Khóa Doanh Nghiệp'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Company Trust Feedbacks Details */}
      {feedbackModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-slate-200 dark:border-slate-800 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-primary" />
                  <span>Đánh giá độ tin cậy: {feedbackModal.company.name}</span>
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Điểm trung bình: <strong>{feedbackModal.summary.avgRating.toFixed(2)}/5</strong> &bull; Tổng:{' '}
                  <strong>{feedbackModal.summary.totalVotes}</strong> lượt &bull; Đánh giá xấu (1-2★):{' '}
                  <strong className="text-rose-600">{feedbackModal.summary.lowRatingCount}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-2.5">
              {feedbackModal.feedbacks.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">
                  Chưa có đánh giá nào từ người dùng.
                </p>
              ) : (
                feedbackModal.feedbacks.map((fb) => (
                  <div
                    key={fb.userId}
                    className={`rounded-2xl border p-3.5 text-xs flex items-start justify-between gap-3 ${
                      fb.hidden
                        ? 'bg-slate-100/70 dark:bg-slate-800/30 border-slate-200 dark:border-slate-800 opacity-60'
                        : 'bg-slate-50/70 dark:bg-slate-800/50 border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-white">{fb.userName}</span>
                        {fb.userEmail && <span className="text-[11px] text-slate-400">({fb.userEmail})</span>}
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black ${
                            fb.rating <= 2
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          <Star className="h-3 w-3 fill-current" />
                          {fb.rating}/5
                        </span>
                        {fb.hidden && (
                          <span className="text-[10px] font-bold text-slate-500">[Đã ẩn công khai]</span>
                        )}
                      </div>
                      {fb.comment && <p className="text-slate-700 dark:text-slate-300">{fb.comment}</p>}
                      <p className="text-[10px] text-slate-400">
                        {new Date(fb.updatedAt).toLocaleString('vi-VN')}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleToggleHideFeedback(feedbackModal.company._id, fb.userId)}
                      className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {fb.hidden ? 'Hiện lại' : 'Ẩn bình luận'}
                    </button>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center text-xs">
              {feedbackModal.company.isActive ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = companies.find((x) => x._id === feedbackModal.company._id);
                    setFeedbackModal(null);
                    if (target) setConfirmLockCompany(target);
                  }}
                  className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 cursor-pointer"
                >
                  Khóa doanh nghiệp này
                </button>
              ) : (
                <span className="text-rose-600 font-bold">Doanh nghiệp đang bị tạm khóa</span>
              )}
              <button
                type="button"
                onClick={() => setFeedbackModal(null)}
                className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
