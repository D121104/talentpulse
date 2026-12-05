import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Banknote,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  FileText,
  Flame,
  Heart,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Users,
} from 'lucide-react';
import Header from '../../components/layout/Header';
import Footer from '../../components/layout/Footer';
import JobQuickPreview from '../../components/jobs/JobQuickPreview';
import JobApplyModal from '../../components/jobs/JobApplyModal';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../context/ToastContext';
import { candidateApi } from '../../lib/userApi';
import {
  formatDaysRemaining,
  formatLocation,
  formatSalary,
  getCompanyInitial,
  getMySavedJobIdsApi,
  getRecommendedJobsApi,
  JobItem,
  RecommendedJobItem,
  RecommendedJobsResponse,
  toggleSaveJobApi,
} from '../../lib/jobApi';
import { getVisiblePageNumbers } from '../../lib/pagination';

const SCORE_FILTERS = [
  { label: 'Tất cả mức độ', value: 0 },
  { label: 'Từ 40% trở lên', value: 40 },
  { label: 'Từ 70% trở lên', value: 70 },
];

const LOCATION_OPTIONS = ['Tất cả địa điểm', 'Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng'];
const WORKING_MODEL_OPTIONS = ['Tất cả hình thức', 'Onsite', 'Hybrid', 'Remote'];
const LEVEL_OPTIONS = ['Tất cả cấp bậc', 'Intern', 'Fresher', 'Junior', 'Middle', 'Senior', 'Lead'];

export default function MatchingJobsPage() {
  const { accessToken } = useAuth();
  const { success, error } = useToast();

  const [jobs, setJobs] = useState<RecommendedJobItem[]>([]);
  const [meta, setMeta] = useState<RecommendedJobsResponse['meta'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [enablingRec, setEnablingRec] = useState(false);

  // Filters
  const [cvSource, setCvSource] = useState('auto');
  const [minScore, setMinScore] = useState(0);
  const [locationFilter, setLocationFilter] = useState('Tất cả địa điểm');
  const [workingModelFilter, setWorkingModelFilter] = useState('Tất cả hình thức');
  const [levelFilter, setLevelFilter] = useState('Tất cả cấp bậc');
  const [excludeApplied, setExcludeApplied] = useState(true);
  const [page, setPage] = useState(1);

  // Interactive modals & preview
  const [savedJobIds, setSavedJobIds] = useState<string[]>([]);
  const [selectedJob, setSelectedJob] = useState<RecommendedJobItem | null>(null);
  const [applyingJob, setApplyingJob] = useState<JobItem | null>(null);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  const fetchSavedIds = useCallback(async () => {
    if (!accessToken) return;
    try {
      const ids = await getMySavedJobIdsApi(accessToken);
      if (Array.isArray(ids)) setSavedJobIds(ids);
    } catch {
      // Ignore saved fetch errors
    }
  }, [accessToken]);

  const fetchRecommended = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await getRecommendedJobsApi(
        {
          page,
          limit: 10,
          cvSource,
          minScore: minScore > 0 ? minScore : undefined,
          location: locationFilter !== 'Tất cả địa điểm' ? locationFilter : undefined,
          workingModel:
            workingModelFilter !== 'Tất cả hình thức' ? workingModelFilter : undefined,
          level: levelFilter !== 'Tất cả cấp bậc' ? levelFilter : undefined,
          excludeApplied,
        },
        accessToken,
      );
      setJobs(res.result || []);
      setMeta(res.meta || null);
      setSelectedJob((prev) => {
        if (!prev) return null;
        return (res.result || []).find((item) => item._id === prev._id) || null;
      });
    } catch (err: any) {
      error(err?.message || 'Không thể tải danh sách việc làm phù hợp.');
      setJobs([]);
    } finally {
      setLoading(false);
    }
  }, [
    accessToken,
    cvSource,
    error,
    excludeApplied,
    levelFilter,
    locationFilter,
    minScore,
    page,
    workingModelFilter,
  ]);

  useEffect(() => {
    void fetchSavedIds();
  }, [fetchSavedIds]);

  useEffect(() => {
    void fetchRecommended();
  }, [fetchRecommended]);

  const handleToggleSave = async (jobId: string) => {
    if (!accessToken) return;
    const isSaved = savedJobIds.includes(jobId);
    setSavedJobIds((prev) =>
      isSaved ? prev.filter((id) => id !== jobId) : [...prev, jobId],
    );
    try {
      const res = await toggleSaveJobApi(jobId, accessToken);
      success(res.isSaved ? 'Đã lưu việc làm' : 'Đã bỏ lưu việc làm');
    } catch (err: any) {
      setSavedJobIds((prev) =>
        isSaved ? [...prev, jobId] : prev.filter((id) => id !== jobId),
      );
      error(err?.message || 'Không thể cập nhật trạng thái lưu việc.');
    }
  };

  const handleEnableRecommendation = async () => {
    if (!accessToken) return;
    setEnablingRec(true);
    try {
      await candidateApi.updateSettings({ isJobRecommendation: true }, accessToken);
      success('Đã bật gợi ý việc làm phù hợp');
      await fetchRecommended();
    } catch (err: any) {
      error(err?.message || 'Không thể cập nhật cài đặt gợi ý.');
    } finally {
      setEnablingRec(false);
    }
  };

  const handleResetFilters = () => {
    setMinScore(0);
    setLocationFilter('Tất cả địa điểm');
    setWorkingModelFilter('Tất cả hình thức');
    setLevelFilter('Tất cả cấp bậc');
    setExcludeApplied(true);
    setPage(1);
  };

  const hasActiveFilter =
    minScore > 0 ||
    locationFilter !== 'Tất cả địa điểm' ||
    workingModelFilter !== 'Tất cả hình thức' ||
    levelFilter !== 'Tất cả cấp bậc' ||
    !excludeApplied;

  const isPopularFallback = meta?.recommendationMode === 'POPULAR_FALLBACK';
  const totalPages = meta?.pages || 1;
  const pageNumbers = getVisiblePageNumbers(page, totalPages);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 font-sans dark:bg-slate-950">
      <Header />

      <main className="flex-1 px-4 pt-20 pb-14 sm:px-6 sm:pt-24 lg:px-8 lg:pt-28">
        <div className="mx-auto max-w-7xl space-y-6">
          {/* Top Context & CV Switcher Header */}
          <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-7">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-bold text-primary dark:bg-primary/20 dark:text-blue-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {isPopularFallback
                      ? 'Gợi ý việc làm phổ biến'
                      : 'Đối chiếu theo hồ sơ & CV của bạn'}
                  </span>
                </div>
                <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                  Việc làm phù hợp với bạn
                </h1>
                <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-400 sm:text-sm">
                  {meta?.activeSourceLabel
                    ? `Nguồn đối chiếu hiện tại: ${meta.activeSourceLabel}.`
                    : 'Hệ thống tự động phân tích kỹ năng, chức danh, khu vực và mức lương kỳ vọng để gợi ý vị trí phù hợp.'}
                </p>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                {meta?.cvSources && meta.cvSources.length > 0 && (
                  <div className="min-w-[230px]">
                    <label
                      htmlFor="matching-cv-source"
                      className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400"
                    >
                      Đối chiếu theo CV / Hồ sơ
                    </label>
                    <select
                      id="matching-cv-source"
                      value={cvSource}
                      onChange={(e) => {
                        setCvSource(e.target.value);
                        setPage(1);
                      }}
                      className="w-full cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-800 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    >
                      {meta.cvSources.map((src) => (
                        <option key={src.key} value={src.key}>
                          {src.label}
                          {src.skillsCount > 0 ? ` (${src.skillsCount} kỹ năng)` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <Link
                    to="/my-cv"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 transition hover:border-primary/40 hover:text-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Quản lý CV</span>
                  </Link>
                  <Link
                    to="/job-alerts"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-primary-dark"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Cài đặt gợi ý</span>
                  </Link>
                </div>
              </div>
            </div>

            {/* Active extracted skills pills */}
            {meta?.extractedSkills && meta.extractedSkills.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  Kỹ năng đang dùng để lọc:
                </span>
                {meta.extractedSkills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1 text-[11px] font-semibold text-primary dark:bg-primary/15 dark:text-blue-300"
                  >
                    {skill}
                  </span>
                ))}
                {meta.preferredLocation && (
                  <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    <MapPin className="h-3 w-3" />
                    {formatLocation(meta.preferredLocation)}
                  </span>
                )}
              </div>
            )}
          </section>

          {/* Fallback / Incomplete Profile Note */}
          {!loading && isPopularFallback && (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:px-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
                <div className="space-y-1 text-xs leading-relaxed text-amber-900 dark:text-amber-200 sm:text-sm">
                  {meta?.isRecommendationEnabled === false ? (
                    <p>
                      Bạn đang tắt tính năng <strong>Gợi ý việc làm cá nhân hóa</strong>. Hệ thống đang hiển thị các vị trí phổ biến nhiều người ứng tuyển nhất.
                    </p>
                  ) : (
                    <p>
                      Hồ sơ hoặc CV hiện chưa có danh sách kỹ năng rõ ràng. Hãy{' '}
                      <strong>cập nhật CV Online</strong>, tải lên CV hoặc{' '}
                      <strong>đăng ký kỹ năng gợi ý việc làm (Subscriber)</strong> để nhận kết quả phù hợp chuẩn xác hơn. Dưới đây là các công việc đang có nhiều lượt ứng tuyển:
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {meta?.isRecommendationEnabled === false && (
                  <button
                    type="button"
                    disabled={enablingRec}
                    onClick={() => void handleEnableRecommendation()}
                    className="cursor-pointer rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-amber-700 disabled:opacity-50"
                  >
                    {enablingRec ? 'Đang bật...' : 'Bật gợi ý cá nhân'}
                  </button>
                )}
                <Link
                  to="/my-cv"
                  className="rounded-xl border border-amber-600/30 bg-white px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-50 dark:bg-slate-900 dark:text-amber-300"
                >
                  Cập nhật CV
                </Link>
                <Link
                  to="/job-alerts"
                  className="rounded-xl border border-amber-600/30 bg-white px-3.5 py-2 text-xs font-bold text-amber-800 transition hover:bg-amber-50 dark:bg-slate-900 dark:text-amber-300"
                >
                  Đăng ký kỹ năng
                </Link>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-3">
              {!isPopularFallback && (
                <select
                  aria-label="Lọc theo mức độ phù hợp"
                  value={minScore}
                  onChange={(e) => {
                    setMinScore(Number(e.target.value));
                    setPage(1);
                  }}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  {SCORE_FILTERS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}

              <select
                aria-label="Lọc theo địa điểm"
                value={locationFilter}
                onChange={(e) => {
                  setLocationFilter(e.target.value);
                  setPage(1);
                }}
                className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {LOCATION_OPTIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo hình thức làm việc"
                value={workingModelFilter}
                onChange={(e) => {
                  setWorkingModelFilter(e.target.value);
                  setPage(1);
                }}
                className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {WORKING_MODEL_OPTIONS.map((wm) => (
                  <option key={wm} value={wm}>
                    {wm}
                  </option>
                ))}
              </select>

              <select
                aria-label="Lọc theo cấp bậc"
                value={levelFilter}
                onChange={(e) => {
                  setLevelFilter(e.target.value);
                  setPage(1);
                }}
                className="cursor-pointer rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 focus:border-primary focus:outline-hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setExcludeApplied((prev) => !prev);
                  setPage(1);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  excludeApplied
                    ? 'border-primary/30 bg-primary/10 text-primary dark:bg-primary/20 dark:text-blue-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
                <span>Ẩn việc đã ứng tuyển</span>
              </button>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="ml-auto inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Đặt lại bộ lọc</span>
                </button>
              )}
            </div>
          </section>

          {/* Main Results + Quick Preview */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className={selectedJob ? 'space-y-4 lg:col-span-6' : 'space-y-4 lg:col-span-12'}>
              {loading ? (
                <div className="space-y-4">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-36 animate-pulse rounded-2xl border border-slate-200/80 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                    />
                  ))}
                </div>
              ) : jobs.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Briefcase className="mx-auto mb-3 h-10 w-10 text-slate-400" />
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Không tìm thấy vị trí phù hợp với bộ lọc hiện tại
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Hãy nới rộng bộ lọc hoặc khám phá toàn bộ danh sách việc làm đang tuyển.
                  </p>
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    {hasActiveFilter && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="cursor-pointer rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Đặt lại bộ lọc
                      </button>
                    )}
                    <Link
                      to="/jobs"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-dark"
                    >
                      <span>Xem tất cả việc làm</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ) : (
                jobs.map((job) => {
                  const companyName = job.company?.name || 'Doanh nghiệp tuyển dụng';
                  const hasLogo = Boolean(job.company?.logo && !imageErrors[job._id]);
                  const isSaved = savedJobIds.includes(job._id);
                  const isSelected = selectedJob?._id === job._id;
                  const scoreTone =
                    job.matchScore >= 75
                      ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                      : job.matchScore >= 45
                      ? 'border-primary/25 bg-primary/10 text-primary dark:text-blue-300'
                      : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

                  return (
                    <article
                      key={job._id}
                      onClick={() => setSelectedJob(job)}
                      className={`group cursor-pointer rounded-2xl border p-4 transition-all sm:p-5 ${
                        isSelected
                          ? 'border-primary bg-blue-50/50 ring-2 ring-primary/20 dark:bg-blue-950/20'
                          : 'border-slate-200/80 bg-white hover:border-primary/50 hover:shadow-md dark:border-slate-800 dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                        <div className="flex min-w-0 flex-1 items-start gap-3.5">
                          <Link
                            to={`/jobs/${job._id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-800"
                          >
                            {hasLogo ? (
                              <img
                                src={job.company?.logo}
                                alt={companyName}
                                onError={() =>
                                  setImageErrors((prev) => ({ ...prev, [job._id]: true }))
                                }
                                className="h-full w-full object-contain"
                              />
                            ) : (
                              <span className="text-sm font-extrabold text-primary">
                                {getCompanyInitial(companyName)}
                              </span>
                            )}
                          </Link>

                          <div className="min-w-0 flex-1">
                            <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                              {job.recommendationMode === 'PERSONALIZED' ? (
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold tabular-nums ${scoreTone}`}
                                >
                                  <Sparkles className="h-3 w-3" />
                                  {job.matchScore}% phù hợp
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-md border border-blue-500/25 bg-blue-500/10 px-2 py-0.5 text-[11px] font-bold text-blue-700 dark:text-blue-300">
                                  <Users className="h-3 w-3" />
                                  {job.applicantCount > 0
                                    ? `${job.applicantCount} ứng viên đã ứng tuyển`
                                    : 'Tin đang thu hút ứng viên'}
                                </span>
                              )}

                              {job.isHot && (
                                <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400">
                                  <Flame className="h-3 w-3" />
                                  Nổi bật
                                </span>
                              )}
                            </div>

                            <Link
                              to={`/jobs/${job._id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="block text-sm font-extrabold leading-snug text-slate-900 transition-colors hover:text-primary dark:text-white sm:text-base"
                            >
                              {job.name}
                            </Link>

                            <p className="mt-0.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                              <Building2 className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{companyName}</span>
                            </p>

                            {job.matchReasons && job.matchReasons.length > 0 && (
                              <p className="mt-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                {job.matchReasons.join(' • ')}
                              </p>
                            )}

                            {/* Matched & Missing Skills */}
                            {(job.matchedSkills?.length > 0 || job.missingSkills?.length > 0) && (
                              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                {job.matchedSkills?.map((sk) => (
                                  <span
                                    key={`match-${sk}`}
                                    className="rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300"
                                  >
                                    {sk}
                                  </span>
                                ))}
                                {job.missingSkills?.slice(0, 3).map((sk) => (
                                  <span
                                    key={`miss-${sk}`}
                                    className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                                  >
                                    Cần: {sk}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5" />
                                {formatLocation(job.location)}
                              </span>
                              <span className="inline-flex items-center gap-1 text-primary font-semibold">
                                <Clock className="h-3.5 w-3.5" />
                                {formatDaysRemaining(job.endDate)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex w-full shrink-0 items-center justify-between gap-3 sm:w-auto sm:flex-col sm:items-end">
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-primary tabular-nums sm:text-sm">
                            <Banknote className="h-4 w-4" />
                            {formatSalary(job.salary)}
                          </span>

                          <div
                            className="flex items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {job.isApplied ? (
                              <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Đã ứng tuyển
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setApplyingJob(job)}
                                className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-extrabold text-white shadow-xs transition hover:bg-primary-dark active:scale-95"
                              >
                                Ứng tuyển
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleToggleSave(job._id)}
                              aria-label={isSaved ? 'Bỏ lưu việc làm' : 'Lưu việc làm'}
                              className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition ${
                                isSaved
                                  ? 'border-rose-300 bg-rose-50 text-rose-500 dark:border-rose-800 dark:bg-rose-950/40'
                                  : 'border-slate-200 text-slate-400 hover:text-rose-500 dark:border-slate-700'
                              }`}
                            >
                              <Heart className={`h-4 w-4 ${isSaved ? 'fill-rose-500' : ''}`} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })
              )}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-1.5 pt-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Trang trước"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {pageNumbers.map((num, idx) =>
                    num === 'ellipsis' ? (
                      <span key={`ellipsis-${idx}`} className="px-2 text-xs text-slate-400">
                        ...
                      </span>
                    ) : (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setPage(num)}
                        className={`h-9 min-w-[36px] cursor-pointer rounded-xl px-2.5 text-xs font-bold transition ${
                          page === num
                            ? 'bg-primary text-white shadow-xs'
                            : 'border border-slate-200 bg-white text-slate-600 hover:border-primary hover:text-primary dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                        }`}
                      >
                        {num}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Trang tiếp"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {selectedJob && (
              <div className="lg:col-span-6 lg:sticky lg:top-20 lg:self-start">
                <JobQuickPreview
                  job={selectedJob}
                  onClose={() => setSelectedJob(null)}
                  onApply={(job) => setApplyingJob(job)}
                  isSaved={savedJobIds.includes(selectedJob._id)}
                  onToggleSave={(job) => void handleToggleSave(job._id)}
                />
              </div>
            )}
          </div>
        </div>
      </main>

      <Footer />

      {applyingJob && (
        <JobApplyModal
          job={applyingJob}
          isOpen={true}
          onClose={() => setApplyingJob(null)}
          onSuccess={() => {
            setApplyingJob(null);
            void fetchRecommended();
          }}
        />
      )}
    </div>
  );
}
