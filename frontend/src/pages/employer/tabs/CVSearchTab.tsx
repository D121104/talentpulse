import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { userApi, type UserEntitlementsResult } from '../../../lib/userApi';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  MapPin,
  Loader2,
  Unlock,
  Eye,
  Download,
  Crown,
  Sparkles,
  Phone,
  Mail,
  CheckCircle2,
  FileText,
  Briefcase,
  GraduationCap,
  X,
  PlusCircle,
} from 'lucide-react';
import {
  employerApi,
  type CandidatePublicItem,
  type UnlockedCandidateInfo,
  type CandidateQuotaInfo,
} from '../../../lib/employerApi';
import { useToast } from '../../../context/ToastContext';
import { CompanyRequiredGate } from '../components/CompanyRequiredGate';
import { formatDate } from '../../../lib/dateUtils';
import { UserAvatar } from '../../../components/common/UserAvatar';
import { candidateSearchQuery, emptyCandidateSearch } from '../../../lib/candidateSearch';
import { analysisTexts, storedCandidateScore } from '../../../lib/hrMatchingAnalysis';
import {
  SearchSuggestionInput,
  type SearchSuggestionOption,
} from '../components/SearchSuggestionInput';
import {
  CvDocumentPreviewPane,
  isPreviewableCvUrl,
} from '../components/CvDocumentPreviewPane';

const KEYWORD_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: 'Backend Developer', hint: 'IT / Phần mềm' },
  { value: 'Frontend Developer', hint: 'React / TypeScript' },
  { value: 'Fullstack Engineer', hint: 'NestJS / React' },
  { value: 'DevOps Engineer', hint: 'Docker / K8s' },
  { value: 'AI Engineer', hint: 'Python / LLM' },
  { value: 'UI/UX Designer', hint: 'Figma / Design' },
  { value: 'Digital Marketing', hint: 'Ads / SEO' },
  { value: 'Chuyên viên Tư vấn Bất động sản', hint: 'Sales / BĐS' },
  { value: 'Kế toán tổng hợp', hint: 'Tài chính' },
  { value: 'Nhân sự', hint: 'HR / C&B' },
];

const SKILL_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: 'React', hint: 'Frontend' },
  { value: 'TypeScript', hint: 'Frontend / Backend' },
  { value: 'NodeJS', hint: 'Backend' },
  { value: 'NestJS', hint: 'Backend' },
  { value: 'Java', hint: 'Backend' },
  { value: 'Spring Boot', hint: 'Backend' },
  { value: 'PostgreSQL', hint: 'Database' },
  { value: 'Docker', hint: 'DevOps' },
  { value: 'Kubernetes', hint: 'DevOps' },
  { value: 'AWS', hint: 'Cloud' },
  { value: 'Python', hint: 'AI / Backend' },
  { value: 'Figma', hint: 'UI/UX' },
  { value: 'SEO', hint: 'Marketing' },
  { value: 'Bất động sản', hint: 'Sales' },
];

const LOCATION_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: 'Hà Nội' },
  { value: 'TP. Hồ Chí Minh' },
  { value: 'Đà Nẵng' },
  { value: 'Cầu Giấy, Hà Nội' },
  { value: 'Quận 1, TP. Hồ Chí Minh' },
  { value: 'Bình Dương' },
  { value: 'Hải Phòng' },
];

const EDUCATION_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: 'Đại học Bách Khoa' },
  { value: 'Đại học Quốc gia' },
  { value: 'Đại học Khoa học Tự nhiên' },
  { value: 'Đại học FPT' },
  { value: 'Công nghệ Thông tin', hint: 'Chuyên ngành' },
  { value: 'Khoa học Máy tính', hint: 'Chuyên ngành' },
  { value: 'Kỹ thuật Phần mềm', hint: 'Chuyên ngành' },
  { value: 'Quản trị Kinh doanh', hint: 'Chuyên ngành' },
];

const MIN_EXPERIENCE_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: '0', label: '0 năm', hint: 'Mới tốt nghiệp / Fresher' },
  { value: '1', label: '1 năm', hint: 'Junior' },
  { value: '2', label: '2 năm', hint: 'Junior – Middle' },
  { value: '3', label: '3 năm', hint: 'Middle' },
  { value: '5', label: '5 năm', hint: 'Senior' },
];

const MAX_EXPERIENCE_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: '1', label: '1 năm', hint: 'Tối đa 1 năm' },
  { value: '2', label: '2 năm', hint: 'Tối đa 2 năm' },
  { value: '3', label: '3 năm', hint: 'Tối đa 3 năm' },
  { value: '5', label: '5 năm', hint: 'Tối đa 5 năm' },
  { value: '10', label: '10 năm', hint: 'Tối đa 10 năm' },
];

const MIN_SALARY_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: '8000000', label: '8.000.000 đ/tháng' },
  { value: '10000000', label: '10.000.000 đ/tháng' },
  { value: '15000000', label: '15.000.000 đ/tháng' },
  { value: '20000000', label: '20.000.000 đ/tháng' },
  { value: '30000000', label: '30.000.000 đ/tháng' },
  { value: '40000000', label: '40.000.000 đ/tháng' },
];

const MAX_SALARY_SUGGESTIONS: SearchSuggestionOption[] = [
  { value: '15000000', label: '15.000.000 đ/tháng' },
  { value: '20000000', label: '20.000.000 đ/tháng' },
  { value: '30000000', label: '30.000.000 đ/tháng' },
  { value: '40000000', label: '40.000.000 đ/tháng' },
  { value: '50000000', label: '50.000.000 đ/tháng' },
  { value: '80000000', label: '80.000.000 đ/tháng' },
];

const ADVANCED_FIELD_CONFIG = {
  education: {
    placeholder: 'Ví dụ: Bách Khoa, Công nghệ Thông tin...',
    suggestions: EDUCATION_SUGGESTIONS,
  },
  minExperienceYears: {
    placeholder: 'Ví dụ: 1',
    suggestions: MIN_EXPERIENCE_SUGGESTIONS,
  },
  maxExperienceYears: {
    placeholder: 'Ví dụ: 5',
    suggestions: MAX_EXPERIENCE_SUGGESTIONS,
  },
  minExpectedSalary: {
    placeholder: 'Ví dụ: 10000000',
    suggestions: MIN_SALARY_SUGGESTIONS,
  },
  maxExpectedSalary: {
    placeholder: 'Ví dụ: 30000000',
    suggestions: MAX_SALARY_SUGGESTIONS,
  },
} as const;

interface CVSearchTabProps {
  accessToken: string | null;
  hasCompany?: boolean;
  onNavigateTab: (tab: string, extraData?: any) => void;
}

export function CVSearchTab({
  accessToken,
  hasCompany = false,
  onNavigateTab,
}: CVSearchTabProps) {
  const { success, error } = useToast();
  const { t } = useTranslation();
  const [entitlementState, setEntitlementState] = useState<{
    token: string;
    limits: UserEntitlementsResult['limits'];
  } | null>(null);
  const [entitlementsFailed, setEntitlementsFailed] = useState(false);
  const canUseAdvancedSearch = entitlementState?.token === accessToken &&
    entitlementState?.limits.canUseAdvancedCandidateSearch === true;

  useEffect(() => {
    let cancelled = false;
    setEntitlementState(null);
    setEntitlementsFailed(false);
    if (accessToken && hasCompany) {
      void userApi.getMyEntitlements(accessToken).then((result) => {
        if (!cancelled) setEntitlementState({ token: accessToken, limits: result.limits });
      }).catch(() => {
        if (!cancelled) setEntitlementsFailed(true);
      });
    }
    return () => { cancelled = true; };
  }, [accessToken, hasCompany]);

  // Search filter criteria
  const [searchCriteria, setSearchCriteria] = useState(emptyCandidateSearch);
  const [appliedCriteria, setAppliedCriteria] = useState(emptyCandidateSearch);
  const [filterError, setFilterError] = useState('');
  const [jobs, setJobs] = useState<{ _id: string; name: string }[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsFailed, setJobsFailed] = useState(false);
  const [resultJob, setResultJob] = useState<{ jobId: string | null; jobName: string | null }>({ jobId: null, jobName: null });

  useEffect(() => {
    let cancelled = false;
    setJobs([]);
    setJobsFailed(false);
    if (!accessToken || !hasCompany) return;
    setJobsLoading(true);
    void employerApi.getHrJobs({ current: 1, pageSize: 100 }, accessToken).then(res => {
      if (!cancelled) setJobs(res.result);
    }).catch(() => {
      if (!cancelled) setJobsFailed(true);
    }).finally(() => {
      if (!cancelled) setJobsLoading(false);
    });
    return () => { cancelled = true; };
  }, [accessToken, hasCompany]);

  // State
  const [results, setResults] = useState<CandidatePublicItem[]>([]);
  const [quota, setQuota] = useState<CandidateQuotaInfo | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [hasCompanyJobs, setHasCompanyJobs] = useState<boolean | null>(null);

  // Unlocking states
  const [unlockingCvId, setUnlockingCvId] = useState<string | null>(null);
  const [unlockedModalData, setUnlockedModalData] = useState<UnlockedCandidateInfo | null>(null);
  const [showPremiumPromptModal, setShowPremiumPromptModal] = useState(false);
  const [showConfirmUnlockModal, setShowConfirmUnlockModal] = useState<{
    candidate: CandidatePublicItem;
  } | null>(null);

  // Load quota
  const loadQuota = async () => {
    if (!accessToken || !hasCompany) return;
    try {
      const res = await employerApi.getCandidateQuota(accessToken);
      setQuota(res);
    } catch (err) {
      console.error('Failed to load quota', err);
    }
  };

  // Perform search
  const performSearch = async (pageNum = 1, criteria = appliedCriteria) => {
    if (!accessToken || !hasCompany) return;
    let query;
    try {
      query = candidateSearchQuery(criteria, canUseAdvancedSearch);
      setFilterError('');
    } catch {
      setFilterError(t('employer.searchCvTab.invalidFilters', { defaultValue: 'Số năm kinh nghiệm phải từ 0–100 và mức lương từ 0–2.147.483.647 VND/tháng. Giá trị tối thiểu không được lớn hơn tối đa.' }));
      return;
    }

    setIsSearching(true);
    setPage(pageNum);

    try {
      const res = await employerApi.searchCandidatesGlobal(
        {
          ...query,
          current: pageNum,
          pageSize: 12,
        },
        accessToken,
      );

      setResults(res.result || []);
      setResultJob({ jobId: res.meta?.jobId ?? null, jobName: res.meta?.jobName ?? null });
      setAppliedCriteria(criteria);
      setTotalPages(res.meta?.pages || 1);
      setTotalCount(res.meta?.total || 0);
      setHasCompanyJobs(res.meta?.hasCompanyJobs !== undefined ? res.meta.hasCompanyJobs : true);
    } catch (err: any) {
      console.error('Candidate search failed', err);
      error(err?.message || 'Không thể tìm kiếm ứng viên');
    } finally {
      setIsSearching(false);
    }
  };

  useEffect(() => {
    void loadQuota();
    setSearchCriteria(emptyCandidateSearch);
    void performSearch(1, emptyCandidateSearch);
  }, [accessToken, hasCompany]);

  if (!hasCompany) {
    return (
      <CompanyRequiredGate
        title="Tìm kiếm Hồ sơ & CV Ứng viên"
        description="Tính năng tìm kiếm và mở khóa hồ sơ ứng viên theo bộ kỹ năng chỉ dành cho HR đã liên kết với doanh nghiệp tuyển dụng."
        onNavigateTab={onNavigateTab}
      />
    );
  }

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performSearch(1, searchCriteria);
  };

  const handleResetSearch = () => {
    const resetCriteria = { ...emptyCandidateSearch, jobId: searchCriteria.jobId };
    setSearchCriteria(resetCriteria);
    setFilterError('');
    void performSearch(1, resetCriteria);
  };

  // Handler when HR clicks to unlock / view
  const handleInitiateUnlock = (candidate: CandidatePublicItem) => {
    // If already unlocked -> directly unlock/fetch full info without confirm
    if (candidate.isUnlocked) {
      void executeUnlock(candidate);
      return;
    }

    // Check quota if free HR
    if (quota && !quota.isUnlimited && quota.remaining <= 0) {
      setShowPremiumPromptModal(true);
      return;
    }

    // Show confirmation dialog before consuming 1 credit
    setShowConfirmUnlockModal({ candidate });
  };

  // Execute unlock API
  const executeUnlock = async (candidate: CandidatePublicItem) => {
    if (!accessToken) return;
    setUnlockingCvId(candidate.cvId);
    setShowConfirmUnlockModal(null);

    try {
      const res = await employerApi.unlockCandidate(
        candidate.candidateUserId,
        {
          cvType: candidate.cvType,
          cvId: candidate.cvId,
        },
        accessToken,
      );

      // Update in results list
      setResults((prev) =>
        prev.map((c) =>
          c.cvId === candidate.cvId ? { ...c, isUnlocked: true } : c,
        ),
      );

      // Refresh quota
      await loadQuota();

      // Show unlocked full info modal
      setUnlockedModalData(res);

      if (res.isNewUnlock) {
        success(res.message || 'Mở khóa thông tin ứng viên thành công!');
      }
    } catch (err: any) {
      console.error('Failed to unlock candidate', err);
      const msg = err?.message || 'Không thể mở khóa hồ sơ';
      if (msg.includes('hết hạn mức') || msg.includes('HR Premium')) {
        setShowPremiumPromptModal(true);
      } else {
        error(msg);
      }
    } finally {
      setUnlockingCvId(null);
    }
  };

  return (
    <div className="space-y-6 pb-16">
      {/* 1. Header & Quota Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/90 dark:border-slate-800 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Search className="h-5 w-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
              Tìm kiếm Ứng viên &amp; Mở khóa CV
            </h1>
          </div>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Tìm kiếm hàng ngàn ứng viên tài năng theo kỹ năng, vị trí và mở khóa thông tin liên lạc trực tiếp.
          </p>
        </div>

        {/* Quota Widget */}
        <div className="shrink-0">
          {quota?.isUnlimited ? (
            <div className="flex items-center gap-2.5 rounded-2xl border border-amber-500/30 bg-gradient-to-r from-amber-500/10 to-amber-500/5 px-4 py-2.5 shadow-xs">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                <Crown className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-black text-amber-700 dark:text-amber-300">
                  Gói HR Premium VIP
                </div>
                <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  Mở khóa &amp; Tải CV không giới hạn
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    Lượt mở khóa hôm nay:
                  </span>
                  <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-black text-primary">
                    {quota?.usedToday ?? 0}/{quota?.limit ?? 5} CV
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Còn lại <strong className="text-emerald-600 dark:text-emerald-400">{quota?.remaining ?? (quota?.limit ?? 5)} lượt</strong> (Reset 00:00 UTC+7)
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('premium')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 px-3 py-1.5 text-xs font-black text-white shadow-xs transition active:scale-95 cursor-pointer shrink-0"
              >
                <Crown className="h-3.5 w-3.5" />
                <span>Nâng cấp Premium</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 2. Search Criteria Card */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <form onSubmit={handleSearchSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="candidate-job-context" className="text-xs font-bold text-slate-700 dark:text-slate-300">{t('employer.searchCvTab.jobContext')}</label>
            <select id="candidate-job-context" value={searchCriteria.jobId} disabled={jobsLoading || isSearching}
              onChange={e => {
                const nextCriteria = { ...searchCriteria, jobId: e.target.value };
                setSearchCriteria(nextCriteria);
                void performSearch(1, nextCriteria);
              }}
              aria-describedby="candidate-score-scope"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-800">
              <option value="">{t('employer.searchCvTab.noJobContext')}</option>
              {jobs.map(job => <option key={job._id} value={job._id}>{job.name}</option>)}
            </select>
            <p id="candidate-score-scope" className="text-xs text-slate-500">{t('employer.searchCvTab.scoreScope')}</p>
            {jobsLoading && <p role="status" className="text-xs text-slate-500">{t('employer.searchCvTab.jobsLoading')}</p>}
            {jobsFailed && <p role="alert" className="text-xs text-red-600">{t('employer.searchCvTab.jobsFailed')}</p>}
          </div>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            {/* Keyword */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Từ khóa / Vị trí / Mục tiêu
              </label>
              <SearchSuggestionInput
                value={searchCriteria.keyword}
                onChangeValue={(val) =>
                  setSearchCriteria({ ...searchCriteria, keyword: val })
                }
                suggestions={KEYWORD_SUGGESTIONS}
                placeholder="Ví dụ: Backend Developer, Trưởng phòng..."
                leftIcon={<Search className="h-4 w-4" />}
              />
            </div>

            {/* Skills */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Kỹ năng chuyên môn
              </label>
              <SearchSuggestionInput
                value={searchCriteria.skills}
                disabled={!canUseAdvancedSearch}
                ariaDescribedBy="advanced-search-status"
                multiComma
                onChangeValue={(val) =>
                  setSearchCriteria({ ...searchCriteria, skills: val })
                }
                suggestions={SKILL_SUGGESTIONS}
                placeholder="Ví dụ: React, Java, NodeJS, UI/UX..."
              />
            </div>

            {/* Location */}
            <div className="space-y-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Khu vực / Tỉnh thành
              </label>
              <SearchSuggestionInput
                value={searchCriteria.location}
                disabled={!canUseAdvancedSearch}
                ariaDescribedBy="advanced-search-status"
                onChangeValue={(val) =>
                  setSearchCriteria({ ...searchCriteria, location: val })
                }
                suggestions={LOCATION_SUGGESTIONS}
                placeholder="Ví dụ: Hà Nội, TP.HCM, Đà Nẵng..."
                leftIcon={<MapPin className="h-4 w-4" />}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(['education', 'minExperienceYears', 'maxExperienceYears', 'minExpectedSalary', 'maxExpectedSalary'] as const).map((field) => {
              const cfg = ADVANCED_FIELD_CONFIG[field];
              return (
                <div key={field} className="space-y-1 text-xs font-bold text-slate-700 dark:text-slate-300">
                  <span>{t(`employer.searchCvTab.${field}`)}</span>
                  <div className="mt-1">
                    <SearchSuggestionInput
                      type={field === 'education' ? 'text' : 'number'}
                      min={field === 'education' ? undefined : 0}
                      max={field === 'education' ? undefined : field.includes('Experience') ? 100 : 2147483647}
                      step={field.includes('Experience') ? 'any' : 1}
                      maxLength={field === 'education' ? 200 : undefined}
                      disabled={!canUseAdvancedSearch}
                      value={searchCriteria[field]}
                      placeholder={cfg.placeholder}
                      suggestions={cfg.suggestions}
                      onChangeValue={(val) =>
                        setSearchCriteria({ ...searchCriteria, [field]: val })
                      }
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">{t('employer.searchCvTab.filterSemantics')}</p>
          {(appliedCriteria.minExpectedSalary !== '' || appliedCriteria.maxExpectedSalary !== '') && canUseAdvancedSearch &&
            <p role="status" className="text-xs text-primary">{t('employer.searchCvTab.salaryActive')}</p>}
          {filterError && <p role="alert" className="text-sm text-red-600">{filterError}</p>}
          {!canUseAdvancedSearch && (
            <div id="advanced-search-status" role="status" className="text-xs text-slate-600 dark:text-slate-300">
              <p>{t(entitlementsFailed ? 'employer.searchCvTab.entitlementsFailed' : entitlementState?.token === accessToken ? 'employer.searchCvTab.advancedLocked' : 'employer.searchCvTab.entitlementsLoading')}</p>
              {entitlementState?.token === accessToken && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('premium')}
                  className="mt-2 font-bold text-primary underline hover:text-primary-dark cursor-pointer"
                >
                  {t('employer.searchCvTab.upgradeAdvanced')}
                </button>
              )}
            </div>
          )}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleResetSearch}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 cursor-pointer"
            >
              Xóa bộ lọc
            </button>
            <button
              type="submit"
              disabled={isSearching}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs sm:text-sm font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {isSearching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>Tìm kiếm ứng viên</span>
            </button>
          </div>
        </form>
      </div>

      {/* 2.5 Banner: Prompt to post first job if company has no jobs */}
      {hasCompanyJobs === false && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl border border-blue-200/90 bg-gradient-to-br from-blue-50/80 via-indigo-50/50 to-purple-50/80 p-5 sm:p-6 shadow-xs dark:border-blue-500/30 dark:bg-gradient-to-br dark:from-blue-950/40 dark:via-slate-900 dark:to-indigo-950/30"
        >
          {/* Decorative ambient lights */}
          <div className="pointer-events-none absolute -right-6 -top-6 h-32 w-32 rounded-full bg-blue-500/15 blur-2xl dark:bg-blue-500/20" />
          <div className="pointer-events-none absolute -left-6 -bottom-6 h-32 w-32 rounded-full bg-indigo-500/15 blur-2xl dark:bg-indigo-500/20" />

          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25">
                <Sparkles className="h-6 w-6 animate-pulse" />
              </span>
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-600/10 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                  <Briefcase className="h-3 w-3" /> Tối ưu trải nghiệm tuyển dụng
                </div>
                <h3 className="mt-1 text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Đăng tin tuyển dụng để được hệ thống tự động gợi ý CV tiềm năng
                </h3>
                <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                  Công ty của bạn chưa tạo tin tuyển dụng nào. Hãy đăng tin tuyển dụng đầu tiên để hệ thống phân tích kỹ năng và tự động gợi ý các hồ sơ ứng viên tài năng, chuẩn xác nhất cho bạn!
                </p>
              </div>
            </div>

            <div className="shrink-0 flex items-center justify-end">
              <button
                type="button"
                onClick={() => onNavigateTab('jobs')}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 px-5 py-3 text-xs sm:text-sm font-extrabold text-white shadow-md shadow-blue-500/25 transition active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <PlusCircle className="h-4 w-4" />
                <span>Đăng tin tuyển dụng ngay</span>
              </button>
            </div>
          </div>
        </motion.div>
      )}

      {/* 3. Search Results Grid */}
      {isSearching ? (
        <div className="py-24 text-center rounded-3xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900">
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Đang tìm kiếm hồ sơ ứng viên phù hợp...</p>
        </div>
      ) : results.length > 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>
              Tìm thấy <strong className="text-slate-900 dark:text-white font-bold">{totalCount}</strong> ứng viên phù hợp
            </span>
            <span>Trang {page} / {totalPages}</span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {results.map((candidate) => {
              const isUnlockingThis = unlockingCvId === candidate.cvId;

              return (
                <motion.div
                  key={`${candidate.candidateUserId}_${candidate.cvId}`}
                  whileHover={{ y: -3 }}
                  className={`flex flex-col justify-between rounded-3xl border p-5 shadow-xs transition duration-200 ${
                    candidate.isBoosted
                      ? 'border-indigo-300/80 bg-gradient-to-br from-indigo-50/70 via-white to-indigo-50/30 dark:border-indigo-500/40 dark:bg-gradient-to-br dark:from-indigo-950/40 dark:via-slate-900 dark:to-slate-900 dark:shadow-indigo-950/40 shadow-sm'
                      : candidate.isUnlocked
                      ? 'border-emerald-300/80 bg-gradient-to-br from-emerald-50/60 via-white to-emerald-50/20 dark:border-emerald-500/40 dark:bg-gradient-to-br dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900 shadow-sm'
                      : 'border-slate-200/90 bg-white hover:border-primary/40 dark:border-slate-800/90 dark:bg-slate-900/90 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3.5">
                    {/* Top: Avatar & Candidate Badges */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <UserAvatar
                            src={candidate.avatar}
                            alt={candidate.name}
                            shape="rounded"
                            size="custom"
                            className="h-12 w-12 rounded-2xl border border-primary/20 dark:border-primary/30"
                          />
                          {candidate.isBoosted && (
                            <span className="absolute -top-1 -right-1 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-indigo-600 text-[10px] text-white shadow-xs z-10">
                              🚀
                            </span>
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h3 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                              {candidate.name}
                            </h3>
                            {candidate.isPremium && (
                              <span title="Candidate Premium" className="text-xs">
                                👑
                              </span>
                            )}
                            {candidate.isVerified && (
                              <span title="Ứng viên đã xác thực" className="text-xs text-sky-500">
                                🛡️
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-primary dark:text-blue-400 truncate">
                            {candidate.title}
                          </p>
                        </div>
                      </div>

                      {/* Boost badge */}
                      {candidate.isBoosted && (
                        <span className="shrink-0 rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-black text-indigo-700 dark:text-indigo-300 animate-pulse">
                          🚀 TOP
                        </span>
                      )}
                    </div>

                    {/* Location & Experience Meta */}
                    <div className="flex flex-wrap items-center gap-y-1.5 gap-x-3 text-xs text-slate-500 dark:text-slate-400">
                      <div className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                        <span className="truncate max-w-[140px]">{candidate.location}</span>
                      </div>
                      <div className="flex items-center gap-1">
                        <Briefcase className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {candidate.experienceYears == null
                            ? t('employer.searchCvTab.experienceUnknown')
                            : t('employer.searchCvTab.experienceValue', { count: Math.round(candidate.experienceYears * 10) / 10 })}
                        </span>
                      </div>
                    </div>

                    {resultJob.jobId && <div className="rounded-xl bg-blue-500/10 px-3 py-2 text-xs text-blue-700 dark:text-blue-300">
                      <p>{t('employer.searchCvTab.storedScore', { job: resultJob.jobName ?? '' })}</p>
                      <p className="font-bold">{candidate.aiScore?.status === 'COMPLETED' && candidate.aiScore.scoreKind !== 'requirement-evidence-v1' ? 'Kết quả cũ (legacy)' : storedCandidateScore(resultJob.jobId, candidate.aiScore) ?? t(`employer.searchCvTab.scoreStates.${candidate.aiScore?.status === 'COMPLETED' ? 'MISSING' : candidate.aiScore?.status ?? 'UNAVAILABLE'}`)}</p>
                    </div>}
                    {analysisTexts(candidate.matchedKeywords).length > 0 && (
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold">{t('employer.searchCvTab.matchedKeywords')}:</span>{' '}
                        {analysisTexts(candidate.matchedKeywords).join(', ')}
                      </p>
                    )}

                    {/* Skills Badges */}
                    {candidate.skills && candidate.skills.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {candidate.skills.slice(0, 5).map((sk) => (
                          <span
                            key={sk}
                            className="rounded-lg bg-slate-100/90 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:border dark:border-slate-700/60 dark:text-slate-300"
                          >
                            {sk}
                          </span>
                        ))}
                        {candidate.skills.length > 5 && (
                          <span className="rounded-lg bg-slate-100/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:border dark:border-slate-700/60 dark:text-slate-400">
                            +{candidate.skills.length - 5}
                          </span>
                        )}
                      </div>
                    )}

                    {/* CV Type Pill */}
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100/90 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:border dark:border-slate-700/60 dark:text-slate-300">
                        <FileText className="h-3 w-3 text-primary dark:text-blue-400" />
                        {candidate.cvType === 'ONLINE_CV' ? 'CV Online trực tuyến' : 'File CV đính kèm (PDF)'}
                      </span>
                    </div>
                  </div>

                  {/* Bottom Action Button */}
                  <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400 dark:text-slate-500">
                      {formatDate(candidate.createdAt)}
                    </span>

                    {candidate.isUnlocked ? (
                      <button
                        type="button"
                        onClick={() => handleInitiateUnlock(candidate)}
                        disabled={isUnlockingThis}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition active:scale-95 cursor-pointer"
                      >
                        {isUnlockingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        <span>Xem thông tin đã mở</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleInitiateUnlock(candidate)}
                        disabled={isUnlockingThis}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-dark px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition active:scale-95 cursor-pointer"
                      >
                        {isUnlockingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Unlock className="h-3.5 w-3.5" />
                        )}
                        <span>Mở khóa liên hệ &amp; CV</span>
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-6">
              <button
                type="button"
                onClick={() => performSearch(Math.max(1, page - 1))}
                disabled={page <= 1 || isSearching}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                &larr; Trang trước
              </button>
              <span className="text-xs font-bold text-slate-500 px-2">
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                onClick={() => performSearch(Math.min(totalPages, page + 1))}
                disabled={page >= totalPages || isSearching}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
              >
                Trang sau &rarr;
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-3xl border border-slate-200 bg-white p-16 text-center dark:border-slate-800 dark:bg-slate-900">
          <Search className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600 mb-3" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Không tìm thấy ứng viên nào phù hợp
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            Hãy thử thay đổi từ khóa, kỹ năng hoặc mở rộng khu vực địa lý để tiếp cận nhiều ứng viên tiềm năng hơn.
          </p>
        </div>
      )}

      {/* 4. Confirmation Modal Before Unlocking */}
      {createPortal(
        <AnimatePresence>
          {showConfirmUnlockModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="relative w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-blue-400">
                    <Unlock className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Xác nhận mở khóa thông tin ứng viên
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Ứng viên: <strong className="text-slate-900 dark:text-slate-200">{showConfirmUnlockModal.candidate.name}</strong>
                    </p>
                  </div>
                </div>

                <div className="mt-4 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60 text-xs space-y-2 text-slate-600 dark:text-slate-300">
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Vị trí / CV:</span>
                    <strong className="text-slate-900 dark:text-white">{showConfirmUnlockModal.candidate.title}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Hạn mức hôm nay:</span>
                    <span>
                      {quota?.isUnlimited ? (
                        <strong className="text-amber-600 dark:text-amber-400">Không giới hạn (HR Premium)</strong>
                      ) : (
                        <>
                          Đã dùng <strong className="text-slate-900 dark:text-white">{quota?.usedToday ?? 0}/{quota?.limit ?? 5}</strong> (Còn lại <strong className="text-emerald-600 dark:text-emerald-400">{quota?.remaining ?? (quota?.limit ?? 5)} lượt</strong>)
                        </>
                      )}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700 text-slate-500 dark:text-slate-400">
                    {quota?.isUnlimited
                      ? 'Bạn sở hữu gói HR Premium nên có thể mở khóa thông tin không giới hạn.'
                      : `Thao tác này sẽ trừ 1 lượt mở khóa trong hạn mức ${quota?.limit ?? 5} CV/ngày của tài khoản.`}
                  </div>
                </div>

                <div className="mt-6 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setShowConfirmUnlockModal(null)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer"
                  >
                    Hủy bỏ
                  </button>
                  <button
                    type="button"
                    onClick={() => executeUnlock(showConfirmUnlockModal.candidate)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-5 py-2 text-xs font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95 cursor-pointer"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>Xác nhận mở khóa</span>
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* 5. Full Unlocked Candidate Details Modal */}
      {createPortal(
        <AnimatePresence>
          {unlockedModalData && (() => {
            const unlockedPreviewUrl =
              unlockedModalData.cv.pdfUrl ||
              (isPreviewableCvUrl(unlockedModalData.cv.downloadUrl)
                ? unlockedModalData.cv.downloadUrl
                : null);
            const hasPreviewPane = Boolean(unlockedPreviewUrl);

            return (
              <div
                onClick={() => setUnlockedModalData(null)}
                className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-xs"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  onClick={(e) => e.stopPropagation()}
                  className={`relative flex w-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 ${
                    hasPreviewPane
                      ? 'max-w-[96vw] xl:max-w-[1440px] max-h-[94vh] lg:h-[92vh]'
                      : 'max-w-3xl max-h-[90vh]'
                  }`}
                >
                  {/* Header Profile */}
                  <div className="shrink-0 flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-7 dark:border-slate-800">
                    <div className="flex items-start gap-4 min-w-0">
                      <UserAvatar
                        src={unlockedModalData.candidate.avatar}
                        alt={unlockedModalData.candidate.name}
                        shape="rounded"
                        size="custom"
                        className="h-14 w-14 shrink-0 rounded-2xl border border-primary/20 dark:border-primary/30 text-lg"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white break-words">
                            {unlockedModalData.candidate.name}
                          </h2>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" /> Đã Mở Khóa
                          </span>
                        </div>
                        <p className="text-xs font-bold text-primary dark:text-blue-400 mt-0.5 break-words">
                          {unlockedModalData.cv.title}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-label="Đóng"
                      onClick={() => setUnlockedModalData(null)}
                      className="rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition cursor-pointer shrink-0"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Body */}
                  <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden px-5 py-5 sm:px-7">
                    <div
                      className={
                        hasPreviewPane
                          ? 'grid grid-cols-1 gap-6 lg:grid-cols-12 lg:h-full'
                          : 'space-y-5 overflow-y-auto max-h-full'
                      }
                    >
                      <div
                        className={
                          hasPreviewPane
                            ? 'space-y-4 lg:col-span-5 lg:h-full lg:overflow-y-auto lg:pr-2'
                            : 'space-y-4'
                        }
                      >
                        {/* Contact Information Box */}
                        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 sm:p-5 dark:border-primary/30 dark:bg-primary/10">
                <h4 className="text-xs font-black uppercase tracking-wider text-primary">
                  Thông Tin Liên Lạc Trực Tiếp
                </h4>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5 text-slate-700 dark:text-slate-200">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-xs dark:bg-slate-800">
                      <Phone className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] text-slate-400 font-medium">Số điện thoại</div>
                      <strong className="block text-sm font-black break-words">{unlockedModalData.candidate.phone || 'Chưa cập nhật'}</strong>
                    </div>
                  </div>

                  <div className="flex min-w-0 items-center gap-2.5 text-slate-700 dark:text-slate-200">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-xs dark:bg-slate-800">
                      <Mail className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] text-slate-400 font-medium">Email liên hệ</div>
                      <strong className="block text-xs sm:text-sm font-black break-all">{unlockedModalData.candidate.email}</strong>
                    </div>
                  </div>

                  <div className="sm:col-span-2 flex min-w-0 items-center gap-2.5 text-slate-700 dark:text-slate-200">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-primary shadow-xs dark:bg-slate-800">
                      <MapPin className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[10px] text-slate-400 font-medium">Địa chỉ</div>
                      <span className="block font-semibold break-words">{unlockedModalData.candidate.address || 'Chưa cập nhật'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* CV Content Section */}
              <div className="space-y-4">
                {/* Online CV Details */}
                {unlockedModalData.cv.type === 'ONLINE_CV' ? (
                  <div className="space-y-4">
                    {/* Career Objective */}
                    {unlockedModalData.cv.careerObjective && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 mb-1.5">
                          Mục Tiêu Nghề Nghiệp
                        </h4>
                        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                          {unlockedModalData.cv.careerObjective}
                        </p>
                      </div>
                    )}

                    {/* Work Experience */}
                    {unlockedModalData.cv.workExperience && unlockedModalData.cv.workExperience.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60 space-y-3">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-primary dark:text-blue-400" /> Kinh Nghiệm Làm Việc
                        </h4>
                        <div className="space-y-3 divide-y divide-slate-200/60 dark:divide-slate-700/70">
                          {unlockedModalData.cv.workExperience.map((exp: any, idx: number) => (
                            <div key={idx} className={idx > 0 ? 'pt-3' : ''}>
                              <div className="flex justify-between items-start text-xs">
                                <div>
                                  <strong className="text-slate-900 dark:text-white font-bold">{exp.position}</strong>
                                  <div className="text-primary dark:text-blue-400 font-semibold">{exp.companyName}</div>
                                </div>
                                <span className="text-[10px] text-slate-500 dark:text-slate-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-slate-700">
                                  {exp.startDate} - {exp.endDate}
                                </span>
                              </div>
                              {exp.description && (
                                <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                                  {exp.description}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Education */}
                    {unlockedModalData.cv.education && unlockedModalData.cv.education.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60 space-y-3">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                          <GraduationCap className="h-3.5 w-3.5 text-primary dark:text-blue-400" /> Học Vấn &amp; Bằng Cấp
                        </h4>
                        <div className="space-y-2.5">
                          {unlockedModalData.cv.education.map((edu: any, idx: number) => (
                            <div key={idx} className="flex justify-between items-start text-xs">
                              <div>
                                <strong className="text-slate-900 dark:text-white font-bold">{edu.major}</strong>
                                <div className="text-slate-500 dark:text-slate-400">{edu.schoolName}</div>
                              </div>
                              <span className="text-[10px] text-slate-500 dark:text-slate-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-md border border-slate-200/60 dark:border-slate-700">
                                {edu.startDate} - {edu.endDate}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Skills */}
                    {unlockedModalData.cv.skills && unlockedModalData.cv.skills.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 mb-2">
                          Kỹ Năng
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {unlockedModalData.cv.skills.map((sk: any, idx: number) => {
                            if (typeof sk === 'string') {
                              return (
                                <span
                                  key={idx}
                                  className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-700 shadow-xs border border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"
                                >
                                  {sk}
                                </span>
                              );
                            }
                            const rawName = (sk?.name || '').trim();
                            const rawDesc = (sk?.description || '').trim();
                            const isGenericName = [
                              'tên kỹ năng',
                              'kỹ năng chuyên môn',
                              'kỹ năng',
                              'mô tả kỹ năng',
                              'mức độ thành thạo',
                              'skills',
                              'skill',
                            ].includes(rawName.toLowerCase());

                            const displayName = isGenericName
                              ? rawDesc || rawName
                              : rawName && rawDesc && !['thành thạo', 'cơ bản', 'mức độ thành thạo', 'nâng cao', 'chuyên sâu'].includes(rawDesc.toLowerCase())
                              ? `${rawName}: ${rawDesc}`
                              : rawName || rawDesc;

                            if (!displayName) return null;

                            return (
                              <span
                                key={idx}
                                className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-700 shadow-xs border border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"
                              >
                                {displayName}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Action PDF Download */}
                    {unlockedModalData.cv.pdfUrl && !hasPreviewPane && (
                      <div className="pt-2 flex justify-end">
                        <a
                          href={unlockedModalData.cv.pdfUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition cursor-pointer"
                        >
                          <Download className="h-4 w-4" />
                          <span>Tải bản PDF CV chính thức</span>
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Uploaded File CV Details */
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-700/80 dark:bg-slate-800/70 flex flex-col sm:flex-row items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-blue-400">
                          <FileText className="h-5 w-5" />
                        </span>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                            {unlockedModalData.cv.title || 'File CV Ứng Viên'}
                          </h4>
                          <span className="text-[11px] text-slate-400 dark:text-slate-400 uppercase font-semibold">
                            Định dạng: {unlockedModalData.cv.fileType || 'PDF'}
                          </span>
                        </div>
                      </div>

                      {unlockedModalData.cv.downloadUrl && (
                        <a
                          href={unlockedModalData.cv.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          download
                          className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95 cursor-pointer"
                        >
                          <Download className="h-4 w-4" />
                          <span>Tải File CV Đính Kèm</span>
                        </a>
                      )}
                    </div>

                    {unlockedModalData.cv.skills && unlockedModalData.cv.skills.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 mb-2">
                          Kỹ Năng Trích Xuất Từ CV
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {unlockedModalData.cv.skills.map((sk: string, idx: number) => (
                            <span
                              key={idx}
                              className="rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-slate-700 shadow-xs border border-slate-200/80 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700"
                            >
                              {sk}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {unlockedModalData.cv.experience && unlockedModalData.cv.experience.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 mb-2">
                          Kinh Nghiệm Trích Xuất
                        </h4>
                        <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200 list-disc pl-4">
                          {unlockedModalData.cv.experience.map((exp: string, idx: number) => (
                            <li key={idx}>{exp}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {unlockedModalData.cv.education && unlockedModalData.cv.education.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 p-4 dark:bg-slate-800/70 dark:border dark:border-slate-700/60">
                        <h4 className="text-xs font-black uppercase text-slate-500 dark:text-slate-400 mb-2">
                          Học Vấn
                        </h4>
                        <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200 list-disc pl-4">
                          {unlockedModalData.cv.education.map((edu: string, idx: number) => (
                            <li key={idx}>{edu}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
                      </div>
                    </div>

                    {hasPreviewPane && (
                      <div className="lg:col-span-7 flex flex-col min-h-[600px] lg:min-h-0 lg:h-full">
                        <CvDocumentPreviewPane
                          title={unlockedModalData.cv.title || 'CV ứng viên'}
                          subtitle={
                            unlockedModalData.cv.type === 'ONLINE_CV'
                              ? 'CV tạo trên TalentPulse'
                              : `Tài liệu ${(unlockedModalData.cv.fileType || 'PDF').toUpperCase()}`
                          }
                          url={unlockedPreviewUrl}
                          fileType={
                            unlockedModalData.cv.type === 'ONLINE_CV'
                              ? 'online'
                              : unlockedModalData.cv.fileType
                          }
                          openLabel="Mở tệp CV"
                        />
                      </div>
                    )}
                  </div>
                  </div>
                </motion.div>
              </div>
            );
          })()}
        </AnimatePresence>,
        document.body
      )}

      {/* 6. Premium Upgrade Prompt Modal */}
      {createPortal(
        <AnimatePresence>
          {showPremiumPromptModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
              <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-lg rounded-3xl border border-amber-500/30 bg-white p-6 sm:p-8 shadow-2xl dark:border-amber-500/40 dark:bg-slate-900 text-center"
            >
              <button
                type="button"
                onClick={() => setShowPremiumPromptModal(false)}
                className="absolute top-5 right-5 rounded-full p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition"
              >
                <X className="h-5 w-5" />
              </button>

              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-gradient-to-br from-amber-400 to-amber-600 text-white shadow-lg shadow-amber-500/30">
                <Crown className="h-7 w-7" />
              </span>

              <h3 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
                Hết Lượt Mở Khóa CV Miễn Phí Hôm Nay
              </h3>

              <p className="mt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                Tài khoản HR Standard đã sử dụng hết <strong>5 lượt mở khóa CV miễn phí trong ngày</strong> (reset lúc 00:00 theo giờ Việt Nam UTC+7).
              </p>

              <div className="mt-5 rounded-2xl bg-amber-500/10 border border-amber-500/20 p-4 text-left text-xs space-y-2 text-amber-900 dark:text-amber-200 dark:bg-amber-500/15">
                <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                  <Sparkles className="h-4 w-4" /> Đặc Quyền Khi Nâng Cấp HR Premium:
                </div>
                <ul className="space-y-1.5 pl-4 list-disc text-slate-700 dark:text-slate-300">
                  <li><strong>Mở khóa không giới hạn:</strong> Xem full SĐT, Email và tải CV không giới hạn.</li>
                  <li><strong>Đẩy TOP tin tuyển dụng:</strong> Đưa tin lên vị trí #1 với nhãn HOT ngọn lửa nổi bật.</li>
                  <li><strong>Đăng tin không giới hạn:</strong> Mở rộng không giới hạn các chiến dịch tuyển dụng.</li>
                </ul>
              </div>

              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowPremiumPromptModal(false)}
                  className="w-full sm:w-auto rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 transition cursor-pointer"
                >
                  Để sau
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPremiumPromptModal(false);
                    onNavigateTab('premium');
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 px-6 py-2.5 text-xs font-extrabold text-white shadow-lg shadow-amber-500/25 transition active:scale-95 cursor-pointer"
                >
                  <Crown className="h-4 w-4" />
                  <span>Nâng cấp HR Premium Ngay</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>,
      document.body
    )}
    </div>
  );
}
