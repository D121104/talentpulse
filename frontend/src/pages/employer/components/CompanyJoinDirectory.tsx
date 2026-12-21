import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Building2,
  Search,
  MapPin,
  Users2,
  Briefcase,
  Crown,
  Clock,
  CheckCircle2,
  X,
  UserPlus,
  Loader2,
  ExternalLink,
  RefreshCw,
  Hash,
  Send,
  PlusCircle,
  Filter,
  ChevronRight,
  Undo2,
} from 'lucide-react';
import {
  employerApi,
  type CompanyJoinDirectoryItem,
  type MyJoinRequestItem,
} from '../../../lib/employerApi';
import { formatSalary } from '../../../lib/jobApi';
import { formatDate } from '../../../lib/dateUtils';
import { useToast } from '../../../context/ToastContext';

interface CompanyJoinDirectoryProps {
  accessToken: string | null;
  defaultKeyword?: string;
  onRefreshData: () => Promise<void>;
  onSwitchToCreate: () => void;
}

const COVER_GRADIENTS = [
  'from-blue-600 via-indigo-600 to-primary-dark',
  'from-sky-600 via-blue-700 to-indigo-800',
  'from-slate-800 via-blue-900 to-primary-900',
  'from-indigo-600 via-primary to-blue-700',
  'from-primary-600 via-sky-700 to-blue-900',
  'from-blue-700 via-indigo-800 to-slate-900',
];

const LOCATION_OPTIONS = [
  { value: '', label: 'Tất cả khu vực' },
  { value: 'Hà Nội', label: 'Hà Nội' },
  { value: 'TP.HCM', label: 'TP. Hồ Chí Minh' },
  { value: 'Đà Nẵng', label: 'Đà Nẵng' },
  { value: 'Hải Phòng', label: 'Hải Phòng' },
  { value: 'Bình Dương', label: 'Bình Dương' },
  { value: 'Bắc Ninh', label: 'Bắc Ninh' },
  { value: 'Cần Thơ', label: 'Cần Thơ' },
];

const SCALE_OPTIONS = [
  { value: '', label: 'Tất cả quy mô' },
  { value: '1-50', label: '1 - 50 nhân sự' },
  { value: '50-200', label: '50 - 200 nhân sự' },
  { value: '200-500', label: '200 - 500 nhân sự' },
  { value: '500+', label: 'Trên 500 nhân sự' },
];

const PAGE_SIZE = 9;

export function CompanyJoinDirectory({
  accessToken,
  defaultKeyword = '',
  onRefreshData,
  onSwitchToCreate,
}: CompanyJoinDirectoryProps) {
  const { success, error, info } = useToast();

  // Strictly 3 filter criteria: Keyword (company name or taxCode), Location, Scale
  const [keywordInput, setKeywordInput] = useState(defaultKeyword);
  const [debouncedKeyword, setDebouncedKeyword] = useState(defaultKeyword);
  const [locationFilter, setLocationFilter] = useState('');
  const [scaleFilter, setScaleFilter] = useState('');

  const [companies, setCompanies] = useState<CompanyJoinDirectoryItem[]>([]);
  const [myRequests, setMyRequests] = useState<MyJoinRequestItem[]>([]);
  const [total, setTotal] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  const [isLoadingInitial, setIsLoadingInitial] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // Join confirmation modal state
  const [joinTarget, setJoinTarget] = useState<CompanyJoinDirectoryItem | null>(
    null,
  );
  const [joinNote, setJoinNote] = useState('');
  const [isSubmittingJoin, setIsSubmittingJoin] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keywordInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [keywordInput]);

  const fetchMyRequests = useCallback(async () => {
    if (!accessToken) return;
    try {
      const data = await employerApi.getMyJoinRequests(accessToken);
      setMyRequests(Array.isArray(data) ? data : []);
    } catch {
      // Keep directory usable if pending list temporarily fails
    }
  }, [accessToken]);

  const fetchDirectory = useCallback(
    async (page: number, isLoadMore = false) => {
      if (!accessToken) return;
      try {
        if (isLoadMore) {
          setIsLoadingMore(true);
        } else {
          setIsLoadingInitial(true);
        }

        const res = await employerApi.getJoinCompanyDirectory(
          {
            keyword: debouncedKeyword,
            location: locationFilter,
            scale: scaleFilter,
            current: page,
            pageSize: PAGE_SIZE,
          },
          accessToken,
        );

        const list = Array.isArray(res.result) ? res.result : [];
        const totalRecords = res.meta?.total ?? list.length;

        setTotal(totalRecords);
        setCurrentPage(page);
        if (isLoadMore) {
          setCompanies((prev) => [...prev, ...list]);
        } else {
          setCompanies(list);
        }
      } catch (err: any) {
        error(err?.message || 'Không thể tải danh sách công ty');
      } finally {
        setIsLoadingInitial(false);
        setIsLoadingMore(false);
      }
    },
    [accessToken, debouncedKeyword, locationFilter, scaleFilter, error],
  );

  useEffect(() => {
    void fetchDirectory(1, false);
  }, [fetchDirectory]);

  useEffect(() => {
    void fetchMyRequests();
  }, [fetchMyRequests]);

  const handleOpenJoinModal = (company: CompanyJoinDirectoryItem) => {
    setJoinTarget(company);
    setJoinNote('');
  };

  const handleSubmitJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !joinTarget || isSubmittingJoin) return;

    setIsSubmittingJoin(true);
    try {
      const res = await employerApi.requestJoinCompany(
        joinTarget._id,
        accessToken,
        joinNote,
      );
      success(res.message || 'Đã gửi yêu cầu tham gia công ty');
      const targetId = joinTarget._id;
      const cleanNote = joinNote.trim() || null;
      setJoinTarget(null);
      setJoinNote('');

      setCompanies((prev) =>
        prev.map((c) =>
          c._id === targetId
            ? { ...c, hasPendingRequest: true, myPendingNote: cleanNote }
            : c,
        ),
      );
      await Promise.all([fetchMyRequests(), onRefreshData()]);
    } catch (err: any) {
      error(err?.message || 'Không thể gửi yêu cầu gia nhập');
    } finally {
      setIsSubmittingJoin(false);
    }
  };

  const handleCancelRequest = async (companyId: string, companyName: string) => {
    if (!accessToken || cancellingId) return;
    setCancellingId(companyId);
    try {
      const res = await employerApi.cancelJoinRequest(companyId, accessToken);
      info(res.message || `Đã hủy yêu cầu gia nhập ${companyName}`);
      setMyRequests((prev) => prev.filter((item) => item.companyId !== companyId));
      setCompanies((prev) =>
        prev.map((c) =>
          c._id === companyId
            ? { ...c, hasPendingRequest: false, myPendingNote: null }
            : c,
        ),
      );
    } catch (err: any) {
      error(err?.message || 'Không thể hủy yêu cầu');
    } finally {
      setCancellingId(null);
    }
  };

  const handleRefreshApprovalState = async () => {
    if (isCheckingStatus) return;
    setIsCheckingStatus(true);
    try {
      await Promise.all([onRefreshData(), fetchMyRequests(), fetchDirectory(1, false)]);
      info('Đã cập nhật trạng thái xét duyệt mới nhất');
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleResetFilters = () => {
    setKeywordInput('');
    setDebouncedKeyword('');
    setLocationFilter('');
    setScaleFilter('');
    searchInputRef.current?.focus();
  };

  const hasActiveFilters = Boolean(
    keywordInput.trim() || locationFilter || scaleFilter,
  );
  const hasMore = companies.length < total;

  return (
    <div className="space-y-6">
      {/* 1. My Pending Join Requests Strip */}
      {myRequests.length > 0 && (
        <div className="rounded-3xl border border-amber-200/90 bg-amber-50/70 p-5 sm:p-6 shadow-xs dark:border-amber-900/50 dark:bg-amber-950/25">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                <Clock className="h-4.5 w-4.5" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Yêu cầu gia nhập đang chờ duyệt ({myRequests.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Khi được một công ty chấp thuận, các yêu cầu chờ ở công ty khác sẽ tự động được hủy.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshApprovalState()}
              disabled={isCheckingStatus}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-800 shadow-2xs hover:bg-amber-100/60 transition dark:border-amber-800 dark:bg-slate-900 dark:text-amber-300 dark:hover:bg-slate-800 cursor-pointer shrink-0 disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`}
              />
              <span>Kiểm tra trạng thái duyệt</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {myRequests.map((req) => (
              <div
                key={req.companyId}
                className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-800 overflow-hidden">
                    {req.logo ? (
                      <img
                        src={req.logo}
                        alt={req.companyName}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Building2 className="h-5 w-5 text-primary" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/companies/${req.companyId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-sm font-bold text-slate-900 hover:text-primary dark:text-white transition-colors"
                      >
                        {req.companyName}
                      </Link>
                    </div>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {req.taxCode ? `MST: ${req.taxCode} • ` : ''}
                      Gửi ngày {formatDate(req.requestedAt)}
                    </p>
                    {req.note && (
                      <p className="mt-0.5 truncate text-[11px] italic text-slate-600 dark:text-slate-300">
                        "{req.note}"
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    void handleCancelRequest(req.companyId, req.companyName)
                  }
                  disabled={cancellingId === req.companyId}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition dark:border-slate-700 dark:text-slate-300 dark:hover:bg-rose-950/40 cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {cancellingId === req.companyId ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Undo2 className="h-3.5 w-3.5" />
                  )}
                  <span>Hủy</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Search & 3-Criteria Filter Header Card */}
      <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-gradient-to-br from-blue-50/70 via-white to-slate-50 p-6 sm:p-8 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-6">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-bold text-primary dark:bg-primary/20 dark:text-primary-light mb-2.5">
              <Building2 className="h-3.5 w-3.5" />
              <span>Tìm kiếm & Xin gia nhập doanh nghiệp</span>
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              Chọn doanh nghiệp để gia nhập đội ngũ HR
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Tìm theo tên công ty hoặc mã số thuế, đối chiếu thông tin doanh nghiệp và gửi yêu cầu tới HR Trưởng để trở thành HR Thành viên.
            </p>
          </div>

          <button
            type="button"
            onClick={onSwitchToCreate}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-primary/30 bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-primary shadow-xs hover:bg-primary hover:text-white transition dark:bg-slate-900 dark:text-primary-light dark:hover:bg-primary dark:hover:text-white cursor-pointer shrink-0 active:scale-95"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Tạo công ty mới</span>
          </button>
        </div>

        {/* 3 Filter Criteria Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Criterion 1: Company Name or Tax Code */}
          <div className="md:col-span-6 relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4.5 w-4.5 text-primary" />
            <input
              ref={searchInputRef}
              type="text"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              placeholder="Nhập tên công ty hoặc mã số thuế..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-9 py-2.5 text-xs sm:text-sm font-medium text-slate-900 shadow-2xs focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {keywordInput && (
              <button
                type="button"
                onClick={() => {
                  setKeywordInput('');
                  setDebouncedKeyword('');
                  searchInputRef.current?.focus();
                }}
                aria-label="Xóa từ khóa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Criterion 2: Location */}
          <div className="md:col-span-3 relative">
            <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              aria-label="Lọc theo khu vực"
              className="w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-8 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {LOCATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <Filter className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          </div>

          {/* Criterion 3: Scale */}
          <div className="md:col-span-3 relative">
            <Users2 className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <select
              value={scaleFilter}
              onChange={(e) => setScaleFilter(e.target.value)}
              aria-label="Lọc theo quy mô nhân sự"
              className="w-full appearance-none rounded-xl border border-slate-200 bg-white pl-9 pr-8 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 shadow-2xs focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {SCALE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <Filter className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          </div>
        </div>

        {/* Summary count & clear filters */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            Tìm thấy <strong className="text-slate-900 dark:text-white">{total.toLocaleString('vi-VN')}</strong> doanh nghiệp đang hoạt động
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="font-bold text-primary hover:underline cursor-pointer"
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* 3. Company Cards 3-Column Grid (Public Card Style, Zero Internal HR Data) */}
      {isLoadingInitial ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {Array.from({ length: PAGE_SIZE }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 animate-pulse flex flex-col justify-between h-[360px]"
            >
              <div>
                <div className="h-20 bg-slate-200 dark:bg-slate-800 rounded-xl mb-4 -mx-2 -mt-2" />
                <div className="h-14 w-14 rounded-2xl bg-slate-200 dark:bg-slate-800 -mt-10 mb-3" />
                <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded mb-2" />
                <div className="h-3 w-1/2 bg-slate-100 dark:bg-slate-800/60 rounded mb-4" />
                <div className="space-y-2 mt-4">
                  <div className="h-10 bg-slate-100 dark:bg-slate-800/40 rounded-lg" />
                  <div className="h-10 bg-slate-100 dark:bg-slate-800/40 rounded-lg" />
                </div>
              </div>
              <div className="h-9 bg-slate-200 dark:bg-slate-800 rounded-xl mt-4" />
            </div>
          ))}
        </div>
      ) : companies.length === 0 ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 sm:p-12 text-center max-w-xl mx-auto shadow-xs">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
            <Building2 className="h-8 w-8" />
          </div>
          <h4 className="text-lg font-bold text-slate-900 dark:text-white">
            Không tìm thấy doanh nghiệp phù hợp
          </h4>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Không có công ty nào khớp với điều kiện tìm kiếm hiện tại. Bạn có thể thử từ khóa khác hoặc tạo hồ sơ công ty mới với vai trò HR Trưởng.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>Xem tất cả công ty</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSwitchToCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95 cursor-pointer"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Tạo công ty mới</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
            {companies.map((company, index) => {
              const coverGradient =
                COVER_GRADIENTS[index % COVER_GRADIENTS.length];
              const topJobs = company.topJobs || [];
              const isPending = company.hasPendingRequest;

              return (
                <motion.div
                  key={company._id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.2,
                    delay: Math.min(index * 0.03, 0.25),
                  }}
                  className={`group relative flex flex-col justify-between rounded-2xl border bg-white dark:bg-slate-900 transition-all duration-300 hover:shadow-xl hover:shadow-primary/10 hover:-translate-y-1 overflow-hidden ${
                    company.isPremium
                      ? 'border-amber-400/60 dark:border-amber-500/50 ring-1 ring-amber-400/20 shadow-md shadow-amber-500/5 hover:border-amber-400'
                      : 'border-slate-200/90 dark:border-slate-800/90 shadow-xs hover:border-primary/40 dark:hover:border-primary/40'
                  }`}
                >
                  {/* Top Cover Banner */}
                  <div
                    className={`relative h-24 w-full bg-gradient-to-r ${coverGradient} overflow-hidden`}
                  >
                    <div className="absolute inset-0 opacity-15 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:12px_12px]" />
                    <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-white/10 blur-xl pointer-events-none" />

                    {company.jobCount !== undefined && company.jobCount > 0 && (
                      <div className="absolute top-2.5 left-2.5 z-10">
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/60 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-bold text-white">
                          <Briefcase className="h-3 w-3 text-sky-400" />
                          <span>{company.jobCount} việc làm đang mở</span>
                        </span>
                      </div>
                    )}

                    {company.isPremium && (
                      <div className="absolute top-2.5 right-2.5 z-10">
                        <span className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 px-2.5 py-0.5 text-[10px] font-black text-white shadow-md ring-2 ring-white/70 dark:ring-slate-900/70">
                          <Crown className="h-3 w-3 text-amber-100 fill-amber-200" />
                          <span>PREMIUM</span>
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Logo + Status Pill + Company Info */}
                  <div className="px-5 pt-0 pb-3 flex-1 flex flex-col">
                    <div className="flex items-end justify-between -mt-8 mb-3 gap-2">
                      <Link
                        to={`/companies/${company._id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-white dark:border-slate-800 bg-white dark:bg-slate-800 p-2 shadow-lg shadow-slate-950/10 hover:scale-105 transition-transform"
                        title={`Xem chi tiết ${company.name}`}
                      >
                        {company.logo ? (
                          <img
                            src={company.logo}
                            alt={company.name}
                            className="h-full w-full rounded-xl object-contain"
                          />
                        ) : (
                          <Building2 className="h-8 w-8 text-primary" />
                        )}
                      </Link>

                      <Link
                        to={`/companies/${company._id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:border-primary/40 hover:text-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 transition"
                        title="Xem hồ sơ công ty"
                      >
                        <span>Chi tiết</span>
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </div>

                    <h4 className="text-[15px] sm:text-base font-extrabold text-slate-900 dark:text-white group-hover:text-primary transition-colors line-clamp-1">
                      {company.name}
                    </h4>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                      {company.taxCode && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 font-semibold text-slate-700 dark:text-slate-300">
                          <Hash className="h-3 w-3 text-slate-400" />
                          <span>MST: {company.taxCode}</span>
                        </span>
                      )}
                      {company.scale && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/60 px-2 py-0.5 font-semibold text-blue-700 dark:text-blue-300">
                          <Users2 className="h-3 w-3" />
                          <span>{company.scale}</span>
                        </span>
                      )}
                    </div>

                    {company.address && (
                      <p className="mt-2 flex items-start gap-1 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        <MapPin className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                        <span className="truncate">{company.address}</span>
                      </p>
                    )}

                    {/* Recent Public Jobs Preview */}
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex-1 flex flex-col justify-center">
                      {topJobs.length > 0 ? (
                        <div className="space-y-2">
                          {topJobs.map((job) => (
                            <div
                              key={job._id}
                              className="rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100/90 dark:border-slate-800/80 p-2.5"
                            >
                              <p className="text-xs font-bold text-slate-800 dark:text-slate-200 line-clamp-1">
                                {job.name}
                              </p>
                              <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-extrabold text-primary dark:text-primary-light">
                                  {job.salary ? formatSalary(job.salary) : 'Thỏa thuận'}
                                </span>
                                {job.location && (
                                  <span className="text-slate-400 dark:text-slate-500 truncate max-w-[120px]">
                                    {job.location.split(',')[0]}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800/80 p-4 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-1 min-h-[84px]">
                          <Briefcase className="h-5 w-5 text-slate-300 dark:text-slate-600" />
                          <span>Hiện chưa có việc làm mới</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Action Footer */}
                  <div className="px-5 pb-4 pt-1">
                    {isPending ? (
                      <div className="flex items-center gap-2">
                        <div className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-100 py-2.5 px-3 text-xs font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60">
                          <Clock className="h-3.5 w-3.5" />
                          <span>Đang chờ duyệt</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCancelRequest(company._id, company.name)
                          }
                          disabled={cancellingId === company._id}
                          className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 cursor-pointer disabled:opacity-50"
                        >
                          {cancellingId === company._id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Undo2 className="h-3.5 w-3.5" />
                          )}
                          <span>Hủy</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenJoinModal(company)}
                        className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-dark py-2.5 px-4 text-xs sm:text-sm font-bold text-white shadow-md shadow-primary/20 transition-all duration-200 active:scale-98 cursor-pointer"
                      >
                        <UserPlus className="h-4 w-4" />
                        <span>Xin gia nhập công ty</span>
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>

          {hasMore && (
            <div className="pt-4 text-center">
              <button
                type="button"
                onClick={() => void fetchDirectory(currentPage + 1, true)}
                disabled={isLoadingMore}
                className="inline-flex items-center gap-2 rounded-2xl border border-primary/40 bg-white dark:bg-slate-900 px-8 py-3 text-xs sm:text-sm font-extrabold text-primary shadow-xs hover:bg-primary/5 hover:border-primary transition cursor-pointer active:scale-95 disabled:opacity-60"
              >
                {isLoadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang tải thêm...</span>
                  </>
                ) : (
                  <>
                    <span>
                      Xem thêm công ty ({companies.length}/{total})
                    </span>
                    <ChevronRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}

      {/* 4. Join Confirmation Modal with Optional Introduction Note */}
      <AnimatePresence>
        {joinTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
            onClick={() => !isSubmittingJoin && setJoinTarget(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 p-1.5 dark:border-slate-700 dark:bg-slate-800 overflow-hidden">
                    {joinTarget.logo ? (
                      <img
                        src={joinTarget.logo}
                        alt={joinTarget.name}
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Building2 className="h-6 w-6 text-primary" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Xin gia nhập {joinTarget.name}
                    </h4>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {joinTarget.taxCode ? `MST: ${joinTarget.taxCode}` : 'Doanh nghiệp trên TalentPulse'}
                      {joinTarget.address ? ` • ${joinTarget.address}` : ''}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => !isSubmittingJoin && setJoinTarget(null)}
                  className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              <form onSubmit={handleSubmitJoin} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Lời nhắn giới thiệu gửi HR Trưởng (không bắt buộc)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={joinNote}
                    onChange={(e) => setJoinNote(e.target.value)}
                    placeholder="Ví dụ: Mình phụ trách tuyển dụng khối kỹ thuật tại công ty, nhờ bạn duyệt giúp tài khoản HR của mình."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm text-slate-900 focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/10 dark:border-slate-700 dark:bg-slate-800 dark:text-white resize-none"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-slate-400">
                    <span>Giúp HR Trưởng nhận diện đúng đồng nghiệp trong công ty</span>
                    <span>{joinNote.length}/500</span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-2xl bg-blue-50/80 p-3.5 text-xs text-blue-800 dark:bg-blue-950/30 dark:text-blue-300 border border-blue-100 dark:border-blue-900/40">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
                  <span>
                    Khi được HR Trưởng duyệt, bạn sẽ trở thành HR Thành viên của{' '}
                    <strong>{joinTarget.name}</strong> và mở khóa toàn bộ chức năng tuyển dụng.
                  </span>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={isSubmittingJoin}
                    onClick={() => setJoinTarget(null)}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingJoin}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95 disabled:opacity-60 cursor-pointer"
                  >
                    {isSubmittingJoin ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>Đang gửi yêu cầu...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4" />
                        <span>Gửi yêu cầu gia nhập</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
