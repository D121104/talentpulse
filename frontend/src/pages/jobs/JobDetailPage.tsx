import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  MapPin,
  Briefcase,
  Clock,
  Users,
  Sparkles,
  Flame,
  Zap,
  Share2,
  Copy,
  ArrowLeft,
  CheckCircle2,
  Send,
  Loader2,
  ExternalLink,
  ChevronRight,
  GraduationCap,
  BellRing,
  Heart,
  Eye,
  Crown,
  FileText,
  Calculator,
  Flag,
  X,
} from 'lucide-react';
import Header from '../../components/layout/Header';
import Footer from '../../components/layout/Footer';
import JobApplyModal from '../../components/jobs/JobApplyModal';
import ApplicantCountModal from '../../components/jobs/ApplicantCountModal';
import JobHtmlDescription from '../../components/jobs/JobHtmlDescription';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  JobItem,
  JobApplicantCountStatus,
  getJobDetailApi,
  getRelatedJobsApi,
  toggleSaveJobApi,
  getMySavedJobIdsApi,
  getJobApplicantCountStatusApi,
  unlockJobApplicantCountApi,
  formatSalary,
  formatLocation,
  formatDaysRemaining,
  getCompanyInitial,
  reportJobApi,
  type JobReportReasonType,
} from '../../lib/jobApi';
import { applicationsApi } from '../../lib/applicationsApi';

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { accessToken, user } = useAuth();
  const { success, error, info } = useToast();

  const [job, setJob] = useState<JobItem | null>(null);
  const [relatedJobs, setRelatedJobs] = useState<JobItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [imageError, setImageError] = useState(false);
  const [appliedInfo, setAppliedInfo] = useState<{
    applied: boolean;
    status?: string;
    date?: string;
  } | null>(null);

  // Apply Modal
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [applyingRelatedJob, setApplyingRelatedJob] = useState<JobItem | null>(null);

  // Saved state
  const [isSaved, setIsSaved] = useState(false);
  const [savedJobIds, setSavedJobIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('talentpulse_saved_jobs');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Applicant Count Status & Modal
  const [applicantStatus, setApplicantStatus] = useState<JobApplicantCountStatus | null>(null);
  const [isApplicantModalOpen, setIsApplicantModalOpen] = useState(false);
  const [unlockingApplicantCount, setUnlockingApplicantCount] = useState(false);

  // Report Job Modal
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [reportReason, setReportReason] = useState<JobReportReasonType>('SCAM_FEE');
  const [reportNote, setReportNote] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);

  useEffect(() => {
    if (id) {
      loadJobData(id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [id, accessToken]);

  const loadApplicantStatus = async (jobId: string) => {
    try {
      const res = await getJobApplicantCountStatusApi(jobId, accessToken);
      setApplicantStatus(res);
    } catch {
      setApplicantStatus(null);
    }
  };

  const loadJobData = async (jobId: string) => {
    try {
      setLoading(true);
      const [jobData, relatedList] = await Promise.all([
        getJobDetailApi(jobId, accessToken),
        getRelatedJobsApi(jobId, 6, accessToken).catch(() => []),
      ]);

      setJob(jobData);
      setRelatedJobs(relatedList || []);

      // Load applicant count status for this job
      loadApplicantStatus(jobId);

      // Check saved status from backend DB if authenticated
      if (accessToken) {
        try {
          const ids = await getMySavedJobIdsApi(accessToken);
          if (Array.isArray(ids)) {
            setIsSaved(ids.includes(jobId));
            setSavedJobIds(ids);
          }
        } catch {
          // Ignore
        }
      } else {
        setIsSaved(false);
        setSavedJobIds([]);
      }

      // Check if user applied to this job
      if (accessToken) {
        try {
          const apps = await applicationsApi.mine<any>(accessToken);
          if (Array.isArray(apps)) {
            const matchingApps = apps.filter(
              (a) => (a.job?._id || a.jobId?._id || a.jobId) === jobId,
            );
            const currentApp =
              matchingApps.find(
                (a) => a.status === 'SUITABLE' || a.status === 'APPROVED',
              ) || matchingApps[0];
            if (currentApp) {
              setAppliedInfo({
                applied: true,
                status: currentApp.status,
                date: new Date(currentApp.createdAt).toLocaleDateString('vi-VN'),
              });
            } else {
              setAppliedInfo(null);
            }
          }
        } catch {
          // Ignore
        }
      }
    } catch {
      setJob(null);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmUnlockApplicantCount = async () => {
    if (!id) return;
    if (!accessToken) {
      setIsApplicantModalOpen(false);
      navigate('/login');
      return;
    }
    try {
      setUnlockingApplicantCount(true);
      const updated = await unlockJobApplicantCountApi(id, accessToken);
      setApplicantStatus(updated);
      setIsApplicantModalOpen(false);
      success(
        `Đã mở khóa thành công! Hiện có ${updated.applicantCount ?? 0} người đang ứng tuyển cho vị trí này.`,
      );
    } catch (err: any) {
      error(err?.message || 'Không thể mở khóa số lượng ứng viên.');
    } finally {
      setUnlockingApplicantCount(false);
    }
  };

  const handleToggleSave = async () => {
    if (!id || !job) return;

    if (!accessToken) {
      info('Vui lòng đăng nhập để lưu việc làm');
      navigate('/login');
      return;
    }

    try {
      const res = await toggleSaveJobApi(id, accessToken);
      setIsSaved(res.isSaved);
      setSavedJobIds((prev) =>
        res.isSaved ? [...prev, id] : prev.filter((item) => item !== id),
      );
      if (res.isSaved) {
        success('Đã lưu việc làm vào danh sách yêu thích');
      } else {
        info('Đã bỏ lưu việc làm');
      }
    } catch (err: any) {
      error(err?.message || 'Không thể lưu việc làm');
    }
  };

  const handleToggleSaveRelated = async (rJob: JobItem) => {
    if (!accessToken) {
      info('Vui lòng đăng nhập để lưu việc làm');
      navigate('/login');
      return;
    }

    try {
      const res = await toggleSaveJobApi(rJob._id, accessToken);
      setSavedJobIds((prev) =>
        res.isSaved ? [...prev, rJob._id] : prev.filter((item) => item !== rJob._id),
      );
      if (res.isSaved) {
        success(`Đã lưu "${rJob.name}" vào danh sách yêu thích`);
      } else {
        info(`Đã bỏ lưu "${rJob.name}"`);
      }
    } catch (err: any) {
      error(err?.message || 'Không thể lưu việc làm');
    }
  };

  const handleCopyJobId = async () => {
    if (!job) return;

    try {
      await navigator.clipboard.writeText(job._id);
      success('Đã sao chép mã công việc.');
    } catch {
      error('Không thể sao chép mã công việc. Vui lòng thử lại.');
    }
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: job?.name,
        text: `Tuyển dụng ${job?.name} tại ${job?.company?.name}`,
        url: window.location.href,
      });
    } else {
      navigator.clipboard.writeText(window.location.href);
      success('Đã sao chép liên kết tuyển dụng vào bộ nhớ tạm!');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 font-sans">
        <Header />
        <main className="flex-1 flex items-center justify-center pt-24 pb-16">
          <div className="flex flex-col items-center gap-3 text-slate-500">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
            <span className="text-sm font-medium">Đang tải thông tin chi tiết việc làm...</span>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!job) {
    return (
      <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 font-sans">
        <Header />
        <main className="flex-1 flex items-center justify-center pt-24 pb-16 px-4">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-3xl p-8 text-center border border-slate-200 dark:border-slate-800 shadow-xl">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Không tìm thấy việc làm
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Công việc này có thể đã hết hạn tuyển dụng hoặc đã bị gỡ bỏ bởi nhà tuyển dụng.
            </p>
            <Link
              to="/jobs"
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-primary/25"
            >
              <ArrowLeft className="w-4 h-4" />
              Khám phá việc làm khác
            </Link>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const deadlineFormatted = job.endDate
    ? new Date(job.endDate).toLocaleDateString('vi-VN')
    : 'Tuyển liên tục';

  const canReapply =
    appliedInfo?.status === 'REJECTED' || appliedInfo?.status === 'WITHDRAWN';
  const isPassedApplication =
    appliedInfo?.status === 'SUITABLE' || appliedInfo?.status === 'APPROVED';
  const isAppliedLocked = Boolean(appliedInfo?.applied && !canReapply);
  const applyButtonLabel = appliedInfo?.applied
    ? canReapply
      ? 'Ứng tuyển lại'
      : 'Đã ứng tuyển'
    : 'Ứng tuyển ngay';
  const applyLockedTooltip = isPassedApplication
    ? 'Hồ sơ của bạn đã được đánh giá Phù hợp cho vị trí này, không thể ứng tuyển lại.'
    : 'Bạn đã ứng tuyển công việc này rồi. Chỉ có thể ứng tuyển lại khi đơn trước đó đã rút hoặc bị từ chối.';

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f7fa] dark:bg-slate-950 font-sans">
      <Header />

      <main className="flex-1 pt-22 pb-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          {/* BREADCRUMB */}
          <nav className="flex items-center flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400 mb-5 select-none">
            <Link to="/" className="hover:text-primary transition-colors">
              Trang chủ
            </Link>
            <ChevronRight className="w-3 h-3 text-slate-400" />
            <Link to="/jobs" className="hover:text-primary transition-colors">
              Việc làm
            </Link>
            <ChevronRight className="w-3 h-3 text-slate-400" />
            <Link
              to={`/jobs?query=${encodeURIComponent(job.name)}`}
              className="hover:text-primary transition-colors truncate max-w-[200px]"
            >
              Việc làm {job.name}
            </Link>
            <ChevronRight className="w-3 h-3 text-slate-400" />
            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[240px]">
              Tuyển {job.name}
            </span>
          </nav>

          {/* 2-COLUMN MAIN LAYOUT */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: HERO HEADER & JOB DETAILS & RELATED JOBS (~68%) */}
            <div className="lg:col-span-8 space-y-6">
              {/* 1. HERO JOB HEADER CARD */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                {/* Title */}
                <div className="flex items-start justify-between gap-3">
                  <h1 className="min-w-0 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white leading-snug tracking-tight">
                    {job.name}
                  </h1>
                  <button
                    type="button"
                    onClick={handleCopyJobId}
                    title="Sao chép mã công việc"
                    aria-label="Sao chép mã công việc"
                    className="shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900 transition-colors cursor-pointer"
                  >
                    <Copy className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>

                {/* Salary Row */}
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <span className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400">
                    {formatSalary(job.salary)}
                  </span>
                  <span className="text-slate-300 dark:text-slate-700">|</span>
                  <Link
                    to={`/jobs?level=${encodeURIComponent(job.level || '')}`}
                    className="text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 hover:text-primary transition-colors"
                  >
                    Xem mức lương thị trường cho vị trí này &gt;
                  </Link>
                </div>

                {/* 3 Key Metric Badges */}
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  {/* Location */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/40 text-primary dark:text-primary-light flex items-center justify-center shrink-0">
                      <MapPin className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 block font-medium">Địa điểm</span>
                      <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 truncate block">
                        {formatLocation(job.location)}
                      </span>
                    </div>
                  </div>

                  {/* Experience */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/40 text-primary dark:text-primary-light flex items-center justify-center shrink-0">
                      <Briefcase className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 block font-medium">Kinh nghiệm</span>
                      <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 truncate block">
                        {job.level || 'Không yêu cầu'}
                      </span>
                    </div>
                  </div>

                  {/* Deadline */}
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/40 text-primary dark:text-primary-light flex items-center justify-center shrink-0">
                      <Clock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-slate-400 block font-medium">Hạn ứng tuyển</span>
                      <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-200 truncate block">
                        {deadlineFormatted}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Application Stats Button */}
                <div className="mt-4 flex items-center gap-2">
                  {applicantStatus?.isUnlocked ? (
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-300/80 dark:border-emerald-800/80 shadow-xs animate-fade-in">
                      <Users className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        Số người đang ứng tuyển :{' '}
                        <strong className="text-emerald-800 dark:text-emerald-200 text-sm font-bold">
                          {applicantStatus.applicantCount ?? 0}
                        </strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white tracking-wide">
                        Đã mở khóa
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsApplicantModalOpen(true)}
                      className="group relative inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-semibold bg-gradient-to-r from-amber-500/10 via-primary/10 to-amber-500/10 hover:from-amber-500/20 hover:via-primary/20 hover:to-amber-500/20 text-slate-800 dark:text-slate-100 border border-amber-300/60 dark:border-amber-700/60 shadow-xs hover:shadow-md transition-all cursor-pointer active:scale-95"
                    >
                      <Eye className="w-4 h-4 text-amber-500 group-hover:scale-110 transition-transform" />
                      <span>Xem số người đã ứng tuyển</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-gradient-to-r from-amber-500 to-amber-600 text-white shadow-xs">
                        <Crown className="w-3 h-3" />
                        Premium
                      </span>
                    </button>
                  )}
                </div>

                {/* Big Action Buttons Row */}
                <div className="mt-5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={isAppliedLocked}
                    onClick={() => setIsApplyModalOpen(true)}
                    title={
                      isAppliedLocked ? applyLockedTooltip : undefined
                    }
                    className={`flex-1 min-w-[200px] py-3 px-8 text-sm sm:text-base font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${
                      isAppliedLocked
                        ? 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400 cursor-not-allowed'
                        : 'bg-primary hover:bg-primary-dark active:scale-[0.98] text-white shadow-md shadow-primary/25 hover:shadow-primary/35 cursor-pointer'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                    <span>{applyButtonLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleSave}
                    className={`px-4 py-3 rounded-xl border font-semibold text-xs sm:text-sm flex items-center gap-2 transition-all cursor-pointer ${
                      isSaved
                        ? 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/40 dark:border-rose-900/60'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-500 bg-white dark:bg-slate-800'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
                    <span>{isSaved ? 'Đã lưu tin' : 'Lưu tin'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleShare}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-primary hover:border-primary bg-white dark:bg-slate-800 transition-all cursor-pointer"
                    title="Chia sẻ tin tuyển dụng"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Already applied note */}
                {appliedInfo?.applied && (
                  <div className="mt-3.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                    <span>
                      {appliedInfo.status === 'WITHDRAWN' ? (
                        <>
                          Bạn đã rút hồ sơ trước đó (nộp ngày <strong>{appliedInfo.date}</strong>). Bạn có thể chọn CV và ứng tuyển lại.
                        </>
                      ) : appliedInfo.status === 'REJECTED' ? (
                        <>
                          Hồ sơ nộp ngày <strong>{appliedInfo.date}</strong> trước đó chưa phù hợp. Bạn có thể cập nhật CV và ứng tuyển lại.
                        </>
                      ) : (
                        <>
                          Bạn đã gửi CV cho vị trí này ngày: <strong>{appliedInfo.date}</strong>.{' '}
                          <Link to="/my-cv" className="text-primary font-bold hover:underline">
                            Xem CV đã nộp
                          </Link>
                        </>
                      )}
                    </span>
                  </div>
                )}
              </div>

              {/* 2. CHI TIẾT TIN TUYỂN DỤNG CARD */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 sm:p-7 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-7">
                {/* SECTION: TỔNG QUAN */}
                <div>
                  <div className="flex items-center justify-between border-l-4 border-primary pl-3 mb-4">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      Tổng quan
                    </h2>
                    <Link
                      to="/saved-jobs"
                      className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      Gửi tôi việc làm tương tự
                    </Link>
                  </div>

                  <div className="space-y-3 text-xs sm:text-sm">
                    {/* Yêu cầu */}
                    <div className="flex items-start gap-3">
                      <span className="font-semibold text-slate-500 dark:text-slate-400 w-24 shrink-0">
                        Yêu cầu:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                          {job.level || '2 năm kinh nghiệm chuyên môn'}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                          {job.education || 'Đại Học trở lên'}
                        </span>
                        {job.workingModel && (
                          <span className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-primary dark:text-primary-light font-medium border border-blue-200/50">
                            {job.workingModel}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Quyền lợi */}
                    <div className="flex items-start gap-3">
                      <span className="font-semibold text-slate-500 dark:text-slate-400 w-24 shrink-0">
                        Quyền lợi:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {(Array.isArray(job.benefits) && job.benefits.length > 0
                          ? job.benefits
                          : ['Bảo hiểm xã hội', 'Du lịch hàng năm', 'Thưởng tháng 13']
                        ).map((benefit, bIdx) => (
                          <span
                            key={bIdx}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
                          >
                            {benefit}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Chuyên môn / Skills */}
                    {Array.isArray(job.skills) && job.skills.length > 0 && (
                      <div className="flex items-start gap-3">
                        <span className="font-semibold text-slate-500 dark:text-slate-400 w-24 shrink-0">
                          Chuyên môn:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {job.skills.map((skill, idx) => (
                            <span
                              key={idx}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 text-primary dark:text-primary-light font-semibold border border-blue-200/50"
                            >
                              {skill}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* SECTION: MÔ TẢ CÔNG VIỆC */}
                <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
                  <div className="border-l-4 border-primary pl-3 mb-3">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      Mô tả công việc
                    </h2>
                  </div>
                  <JobHtmlDescription content={job.description} />
                </div>

                {/* SECTION: ĐỊA ĐIỂM LÀM VIỆC */}
                <div className="pt-5 border-t border-slate-100 dark:border-slate-800">
                  <div className="border-l-4 border-primary pl-3 mb-2.5">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      Địa điểm làm việc
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-primary shrink-0" />
                    <span>{job.location || 'Hà Nội / TP. Hồ Chí Minh / Toàn quốc'}</span>
                  </p>
                </div>

                {/* SECTION: CÁCH THỨC ỨNG TUYỂN & HẠN NỘP */}
                <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
                  <div className="border-l-4 border-primary pl-3">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                      Cách thức ứng tuyển
                    </h2>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 space-y-2 text-xs sm:text-sm">
                    <p className="text-slate-600 dark:text-slate-300">
                      Ứng viên nộp hồ sơ trực tuyến bằng cách bấm <strong>Ứng tuyển ngay</strong> dưới đây.
                    </p>
                    <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                      <span>
                        Hạn nộp hồ sơ: <strong>{deadlineFormatted}</strong>
                      </span>
                      <span>
                        Số lượng tuyển: <strong>{job.quantity || 1} người</strong>
                      </span>
                    </div>
                  </div>

                  {/* Apply CTA bottom */}
                  <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={isAppliedLocked}
                      onClick={() => setIsApplyModalOpen(true)}
                      title={
                        isAppliedLocked ? applyLockedTooltip : undefined
                      }
                      className={`px-8 py-3 text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-2 ${
                        isAppliedLocked
                          ? 'bg-slate-200 text-slate-500 dark:bg-slate-800 dark:text-slate-400 cursor-not-allowed'
                          : 'bg-primary hover:bg-primary-dark active:scale-[0.98] text-white shadow-md shadow-primary/25 cursor-pointer'
                      }`}
                    >
                      <Send className="w-4 h-4" />
                      <span>{applyButtonLabel}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleSave}
                      className="px-5 py-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-rose-500 hover:border-rose-300 transition-colors text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Heart className={`w-4 h-4 ${isSaved ? 'fill-rose-500 text-rose-500' : ''}`} />
                      <span>{isSaved ? 'Đã lưu việc làm' : 'Lưu việc làm'}</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* 3. SECTION: VIỆC LÀM LIÊN QUAN (Related Jobs based on skills) */}
              <div className="space-y-4 pt-2">
                <div className="border-l-4 border-primary pl-3">
                  <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                    Việc làm liên quan
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Các vị trí tuyển dụng tương tự dựa trên kỹ năng của công việc này
                  </p>
                </div>

                {relatedJobs.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-center text-xs text-slate-400">
                    Chưa có việc làm liên quan nào khác vào thời điểm hiện tại.
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {relatedJobs.map((rJob) => (
                      <div
                        key={rJob._id}
                        className="group bg-white dark:bg-slate-900 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-800 hover:border-primary/50 hover:shadow-lg transition-all duration-200"
                      >
                        <div className="flex items-start gap-3.5">
                          {/* Logo */}
                          <Link
                            to={`/jobs/${rJob._id}`}
                            className="shrink-0 w-12 h-12 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 flex items-center justify-center group-hover:scale-105 transition-transform shadow-xs"
                          >
                            {rJob.company?.logo ? (
                              <img
                                src={rJob.company.logo}
                                alt={rJob.company.name || 'Company'}
                                className="w-full h-full object-contain rounded-lg"
                                loading="lazy"
                              />
                            ) : (
                              <div className="w-full h-full rounded-lg bg-gradient-to-br from-primary/10 to-blue-600/20 flex items-center justify-center text-primary font-bold text-xs">
                                {getCompanyInitial(rJob.company?.name)}
                              </div>
                            )}
                          </Link>

                          {/* Info */}
                          <div className="flex-1 min-w-0">
                            {/* Badges & Title */}
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-1 mb-1">
                                  {rJob.isFeatured && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[10px] font-bold bg-amber-500 text-white">
                                      <Sparkles className="w-2.5 h-2.5" />
                                      Nổi bật
                                    </span>
                                  )}
                                  {rJob.isHot && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md text-[10px] font-bold bg-gradient-to-r from-red-500 to-amber-500 text-white">
                                      <Flame className="w-2.5 h-2.5" />
                                      HOT
                                    </span>
                                  )}
                                </div>

                                <Link
                                  to={`/jobs/${rJob._id}`}
                                  className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 group-hover:text-primary transition-colors line-clamp-1"
                                >
                                  {rJob.name}
                                </Link>
                              </div>

                              {/* Salary */}
                              <div className="shrink-0 text-xs sm:text-sm font-bold text-rose-600 dark:text-rose-400">
                                {formatSalary(rJob.salary)}
                              </div>
                            </div>

                            {/* Company Name */}
                            <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span className="truncate max-w-[260px]">
                                {rJob.company?.name || 'TalentPulse Employer'}
                              </span>
                              {rJob.company?.isActive && (
                                <CheckCircle2 className="w-3 h-3 text-blue-500 shrink-0" />
                              )}
                            </div>

                            {/* Location & Exp + Actions */}
                            <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                                  {formatLocation(rJob.location)}
                                </span>
                                {rJob.level && (
                                  <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800">
                                    {rJob.level}
                                  </span>
                                )}
                                <span>&bull; {formatDaysRemaining(rJob.endDate)}</span>
                              </div>

                              <div className="flex items-center gap-2">
                                {/* Hover Apply Button */}
                                <button
                                  type="button"
                                  onClick={() => setApplyingRelatedJob(rJob)}
                                  className="opacity-0 translate-x-1 pointer-events-none group-hover:opacity-100 group-hover:translate-x-0 group-hover:pointer-events-auto px-3 py-1 bg-primary hover:bg-primary-dark text-white text-xs font-semibold rounded-lg shadow-xs transition-all duration-200 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <Zap className="w-3 h-3 fill-white" />
                                  Ứng tuyển
                                </button>

                                {/* Save Button */}
                                <button
                                  type="button"
                                  onClick={() => handleToggleSaveRelated(rJob)}
                                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                    savedJobIds.includes(rJob._id)
                                      ? 'bg-rose-50 border-rose-200 text-rose-600 dark:bg-rose-950/40 dark:border-rose-900/60'
                                      : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-500'
                                  }`}
                                  title="Lưu việc làm này"
                                >
                                  <Heart
                                    className={`w-4 h-4 ${
                                      savedJobIds.includes(rJob._id) ? 'fill-rose-500' : ''
                                    }`}
                                  />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: SIDEBAR WIDGETS (~32%) */}
            <div className="lg:col-span-4 space-y-6 sticky top-24">
              {/* 1. COMPANY PROFILE CARD */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <div className="flex items-start gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="w-16 h-16 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 shrink-0 flex items-center justify-center shadow-xs">
                    {job.company?.logo && !imageError ? (
                      <img
                        src={job.company.logo}
                        alt={job.company.name || 'Company'}
                        onError={() => setImageError(true)}
                        className="w-full h-full object-contain rounded-xl"
                      />
                    ) : (
                      <div className="w-full h-full rounded-xl bg-gradient-to-br from-primary/15 to-blue-600/30 flex items-center justify-center text-primary font-bold text-xl">
                        {getCompanyInitial(job.company?.name)}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white leading-snug">
                      {job.company?.name || 'TalentPulse Employer'}
                    </h3>
                  </div>
                </div>

                {/* Company Metadata List */}
                <div className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-slate-400 shrink-0" />
                    <span><strong>Quy mô:</strong> {job.company?.scale || '25-99 nhân viên'}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                    <span><strong>Lĩnh vực:</strong> {job.company?.industry || 'Đa ngành'}</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <span className="line-clamp-2">
                      <strong>Địa điểm:</strong> {job.location || 'Hà Nội'}
                    </span>
                  </div>
                </div>

                {/* Link to company page */}
                <Link
                  to={job.company?._id ? `/companies/${job.company._id}` : `/jobs?query=${encodeURIComponent(job.company?.name || '')}`}
                  className="w-full py-2.5 px-4 bg-blue-50 hover:bg-blue-100 text-primary dark:bg-blue-950/40 dark:text-primary-light dark:hover:bg-blue-900/50 border border-blue-200/60 dark:border-blue-800/60 text-xs font-bold rounded-xl transition-all text-center flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Xem trang công ty</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>

              {/* 2. THÔNG TIN CHUNG CARD (Detailed general info) */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-3">
                  Thông tin chung
                </h3>

                <div className="space-y-3 text-xs">
                  {/* Cấp bậc */}
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Cấp bậc</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {job.level || 'Nhân viên'}
                      </span>
                    </div>
                  </div>

                  {/* Học vấn */}
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Học vấn</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {job.education || 'Đại Học trở lên'}
                      </span>
                    </div>
                  </div>

                  {/* Số lượng tuyển */}
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Số lượng tuyển</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {job.quantity || 1} người
                      </span>
                    </div>
                  </div>

                  {/* Hình thức làm việc */}
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Hình thức làm việc</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {job.workingModel || 'Làm việc tại văn phòng / Onsite'}
                      </span>
                    </div>
                  </div>

                  {/* Hạn nộp */}
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 shrink-0">
                      <Clock className="w-4 h-4" />
                    </div>
                    <div>
                      <span className="text-slate-400 block text-[11px]">Hạn nộp hồ sơ</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {deadlineFormatted}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. DANH MỤC NGHỀ LIÊN QUAN CARD */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Danh mục nghề liên quan
                </h3>
                <div className="flex flex-wrap gap-2">
                  {(Array.isArray(job.categories) && job.categories.length > 0
                    ? job.categories
                    : [
                        'Công nghệ Thông tin',
                        'Software Engineering',
                        'Fullstack Developer',
                        'Backend Developer',
                        'Frontend Developer',
                      ]
                  ).map((tag, idx) => (
                    <Link
                      key={idx}
                      to={`/jobs?query=${encodeURIComponent(tag)}`}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-blue-50 hover:text-primary dark:hover:bg-blue-950/40 dark:hover:text-primary-light transition-colors"
                    >
                      {tag}
                    </Link>
                  ))}
                </div>
              </div>

              {/* 4. BÁO CÁO TIN TUYỂN DỤNG & HỖ TRỢ */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3 text-xs">
                <div className="space-y-1 text-slate-600 dark:text-slate-400">
                  <p>Email: <strong>hotro@talentpulse.vn</strong></p>
                  <p>Hotline: <strong>1900 0688 | Nhánh 2</strong></p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!accessToken) {
                      info('Vui lòng đăng nhập', 'Bạn cần đăng nhập để gửi báo cáo tin tuyển dụng.');
                      return;
                    }
                    setIsReportModalOpen(true);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center gap-2 active:scale-95"
                >
                  <Flag className="w-3.5 h-3.5 text-rose-500" />
                  <span>Báo cáo tin tuyển dụng</span>
                </button>

                <p className="text-[11px] text-slate-400 italic">
                  Tìm hiểu thêm kinh nghiệm phòng tránh lừa đảo tuyển dụng tại TalentPulse.
                </p>
              </div>

              {/* 5. TALENTPULSE TIỆN ÍCH CAREER BANNERS */}
              <div className="space-y-3">
                <Link
                  to="/cv-templates"
                  className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 border border-blue-200/70 dark:border-blue-800/50 flex items-center justify-between gap-3 group hover:shadow-md transition-all"
                >
                  <div className="space-y-0.5 min-w-0">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white group-hover:text-primary transition-colors">
                      Kho Mẫu CV Xin Việc Chuẩn ATS
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Chuyên nghiệp, phù hợp với đa dạng ngành nghề
                    </p>
                  </div>
                  <FileText className="w-7 h-7 text-primary shrink-0 group-hover:scale-110 transition-transform" />
                </Link>

                <div className="p-4 rounded-2xl bg-gradient-to-r from-blue-50 to-sky-50 dark:from-blue-950/40 dark:to-sky-950/40 border border-blue-200/70 dark:border-blue-800/50 flex items-center justify-between gap-3 group hover:shadow-md transition-all cursor-pointer">
                  <div className="space-y-0.5 min-w-0">
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white group-hover:text-primary transition-colors">
                      Công cụ tính lương GROSS - NET
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      Chuyển đổi lương nhanh chóng và chính xác
                    </p>
                  </div>
                  <Calculator className="w-7 h-7 text-primary shrink-0 group-hover:scale-110 transition-transform" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* MAIN APPLY MODAL */}
      <JobApplyModal
        job={job}
        isOpen={isApplyModalOpen}
        onClose={() => setIsApplyModalOpen(false)}
        onSuccess={() => {
          setAppliedInfo({
            applied: true,
            status: 'PENDING',
            date: new Date().toLocaleDateString('vi-VN'),
          });
        }}
      />

      {/* RELATED JOB APPLY MODAL */}
      <JobApplyModal
        job={applyingRelatedJob}
        isOpen={Boolean(applyingRelatedJob)}
        onClose={() => setApplyingRelatedJob(null)}
        onSuccess={() => {
          // Success
        }}
      />

      {/* APPLICANT COUNT PREMIUM MODAL */}
      <ApplicantCountModal
        isOpen={isApplicantModalOpen}
        onClose={() => setIsApplicantModalOpen(false)}
        jobName={job?.name || ''}
        isPremium={
          applicantStatus?.isPremium !== undefined
            ? applicantStatus.isPremium
            : Boolean(
                user?.isPremium ||
                  user?.role === 'ADMIN' ||
                  user?.premiumPlan === 'CANDIDATE_PREMIUM',
              )
        }
        quotaRemaining={
          applicantStatus?.weeklyQuotaRemaining !== undefined
            ? applicantStatus.weeklyQuotaRemaining
            : user?.isPremium || user?.role === 'ADMIN'
            ? 999999
            : 0
        }
        quotaMax={
          applicantStatus?.weeklyQuotaMax ??
          (user?.isPremium || user?.role === 'ADMIN' ? 999999 : 0)
        }
        quotaUsed={applicantStatus?.weeklyQuotaUsed ?? 0}
        nextResetDate={applicantStatus?.nextResetDate}
        onConfirmUnlock={handleConfirmUnlockApplicantCount}
        loading={unlockingApplicantCount}
      />

      {/* REPORT JOB MODAL */}
      {isReportModalOpen && job && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-500" />
                <span>Báo cáo tin tuyển dụng</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsReportModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Tin đang báo cáo: <strong className="text-slate-900 dark:text-white">{job.name}</strong>
              </p>

              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-200 block">
                  Lý do báo cáo
                </label>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value as JobReportReasonType)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-primary"
                >
                  <option value="SCAM_FEE">Yêu cầu đóng phí, đặt cọc hoặc chuyển khoản</option>
                  <option value="FAKE_COMPANY">Mạo danh doanh nghiệp hoặc sai thông tin</option>
                  <option value="WRONG_SALARY_OR_DESC">Lương hoặc mô tả không đúng thực tế</option>
                  <option value="OFF_PLATFORM_SOLICITATION">Dẫn dụ giao dịch Telegram/Zalo ngoài hệ thống</option>
                  <option value="INAPPROPRIATE_CONTENT">Nội dung phản cảm hoặc vi phạm pháp luật</option>
                  <option value="OTHER">Lý do khác</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold text-slate-700 dark:text-slate-200 block">
                  Mô tả chi tiết (tùy chọn)
                </label>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={reportNote}
                  onChange={(e) => setReportNote(e.target.value)}
                  placeholder="Cung cấp thêm thông tin để Ban Quản trị kiểm tra..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 text-xs">
              <button
                type="button"
                disabled={submittingReport}
                onClick={() => setIsReportModalOpen(false)}
                className="rounded-xl px-4 py-2 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={submittingReport}
                onClick={async () => {
                  if (!id || !accessToken) return;
                  try {
                    setSubmittingReport(true);
                    const res = await reportJobApi(
                      id,
                      { reason: reportReason, note: reportNote.trim() || undefined },
                      accessToken,
                    );
                    setIsReportModalOpen(false);
                    setReportNote('');
                    success('Đã gửi báo cáo', res.message || 'Ban Quản trị đã tiếp nhận báo cáo.');
                  } catch (err: any) {
                    error('Không thể gửi báo cáo', err?.message || 'Vui lòng thử lại sau.');
                  } finally {
                    setSubmittingReport(false);
                  }
                }}
                className="rounded-xl bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {submittingReport && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Gửi báo cáo</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
