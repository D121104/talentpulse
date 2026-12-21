import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation, useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Search,
  Building2,
  Bell,
  LogOut,
  Moon,
  Sun,
  Menu,
  X,
  Sparkles,
  ChevronRight,
  Loader2,
  Receipt,
  MessageSquare,
  Calendar,
  Crown,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { LanguageSwitcher } from '../../components/common/LanguageSwitcher';
import { useToast } from '../../context/ToastContext';
import { useNotification } from '../../context/NotificationContext';
import { useChat } from '../../context/ChatContext';
import { getNotificationSocket } from '../../lib/socket';
import {
  employerApi,
  type HrDashboardStats,
  type HrJobItem,
} from '../../lib/employerApi';

import { DashboardOverviewTab } from './tabs/DashboardOverviewTab';
import { CompanyProfileTab } from './tabs/CompanyProfileTab';
import { JobManagementTab } from './tabs/JobManagementTab';
import { CandidateManagementTab } from './tabs/CandidateManagementTab';
import { InterviewCalendarTab } from './tabs/InterviewCalendarTab';
import { CVSearchTab } from './tabs/CVSearchTab';
import { HrAccountTab } from './tabs/HrAccountTab';
import { NotificationsTab } from './tabs/NotificationsTab';
import { HrPremiumTab } from './tabs/HrPremiumTab';
import { HrPaymentHistoryTab } from './tabs/HrPaymentHistoryTab';
import { JobEditorView, type JobFormData } from './components/JobEditorView';

export type EmployerTabType =
  | 'dashboard'
  | 'jobs'
  | 'candidates'
  | 'calendar'
  | 'search-cv'
  | 'company'
  | 'account'
  | 'notifications'
  | 'premium'
  | 'payments';

export default function EmployerDashboardPage() {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const { user, accessToken, logout, updateUser } = useAuth();
  const { info, success, error } = useToast();
  const { unreadCount: unreadNotificationsCount, fetchUnreadCount: fetchUnreadNotifications } = useNotification();
  const { unreadCount: chatUnreadCount } = useChat();
  const navigate = useNavigate();
  const location = useLocation();
  const { id: routeJobId } = useParams<{ id?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  // Detect if current URL is a dedicated Job Editor route (/hr/jobs/create or /hr/jobs/edit/:id)
  const isCreateJobRoute =
    location.pathname.startsWith('/hr/jobs/create') ||
    location.pathname.startsWith('/employer/jobs/create');

  const isEditJobRoute =
    Boolean(routeJobId) ||
    location.pathname.includes('/jobs/edit/') ||
    location.pathname.includes('/hr/jobs/edit/');

  const isJobEditorRoute = isCreateJobRoute || isEditJobRoute;

  const isHrPremiumRoute =
    location.pathname.startsWith('/hr/premium') ||
    location.pathname.startsWith('/employer/premium');

  const [activeTab, setActiveTab] = useState<EmployerTabType>(
    isJobEditorRoute
      ? 'jobs'
      : isHrPremiumRoute
      ? 'premium'
      : (searchParams.get('tab') as EmployerTabType) || 'dashboard',
  );

  const [statsData, setStatsData] = useState<HrDashboardStats | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState(true);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Editing Job state for dedicated route
  const [editingJob, setEditingJob] = useState<HrJobItem | null>(null);
  const [isLoadingJobDetail, setIsLoadingJobDetail] = useState(false);
  const [isSubmittingJob, setIsSubmittingJob] = useState(false);

  // Extra sub-routing state for candidate filters & interview scheduling intent
  const [tabExtraData, setTabExtraData] = useState<{
    filterJobId?: string | null;
    openAiRank?: boolean;
    selectedApplicationId?: string | null;
    scheduleApplicationId?: string | null;
    openScheduleModal?: boolean;
    companySubTab?: 'join' | 'create' | 'profile' | 'team';
  }>({});
  const hasAutoDirectedOnboardingRef = useRef(false);
  const prevHasCompanyRef = useRef<boolean | null>(null);

  // Sync active tab when URL changes
  useEffect(() => {
    if (isJobEditorRoute) {
      setActiveTab('jobs');
    } else if (isHrPremiumRoute) {
      setActiveTab('premium');
    } else {
      const tabFromQuery = (searchParams.get('tab') as EmployerTabType) || 'dashboard';
      setActiveTab(tabFromQuery);
    }
  }, [location.pathname, searchParams, isJobEditorRoute, isHrPremiumRoute]);

  // Fetch job detail if on edit route
  useEffect(() => {
    if (isEditJobRoute && routeJobId && accessToken) {
      setIsLoadingJobDetail(true);
      employerApi
        .getJobById(routeJobId, accessToken)
        .then((job) => {
          setEditingJob(job);
        })
        .catch((err) => {
          console.error('Failed to load job detail for editing', err);
          error('Không tìm thấy tin tuyển dụng hoặc không thể tải dữ liệu');
          navigate('/dashboard?tab=jobs');
        })
        .finally(() => {
          setIsLoadingJobDetail(false);
        });
    } else if (isCreateJobRoute) {
      setEditingJob(null);
    }
  }, [isEditJobRoute, isCreateJobRoute, routeJobId, accessToken, navigate, error]);

  const fetchDashboardData = useCallback(async () => {
    if (!accessToken) return;
    try {
      const data = await employerApi.getDashboardStats(accessToken);
      setStatsData(data);
    } catch (err) {
      console.error('Failed to load HR dashboard stats', err);
    } finally {
      setIsLoadingStats(false);
    }
  }, [accessToken]);

  const refreshAll = useCallback(async () => {
    await Promise.allSettled([fetchDashboardData(), fetchUnreadNotifications()]);
  }, [fetchDashboardData, fetchUnreadNotifications]);

  useEffect(() => {
    void refreshAll();
    const interval = setInterval(() => {
      void fetchUnreadNotifications();
    }, 25000);
    return () => clearInterval(interval);
  }, [refreshAll, fetchUnreadNotifications]);

  // Sync AuthContext user.company and company-shared Premium status whenever stats refresh
  useEffect(() => {
    if (!statsData || !user) return;
    const nextCompany =
      statsData.hasCompany && statsData.company
        ? {
            _id: statsData.company._id,
            name: statsData.company.name,
            isActive: statsData.company.isActive,
          }
        : undefined;
    const nextIsPremium = Boolean(statsData.isPremium);
    const nextPlan = statsData.premiumPlan || 'FREE';
    const nextExpiry = statsData.premiumExpiresAt || undefined;

    const companyChanged =
      (user.company?._id ?? null) !== (nextCompany?._id ?? null);
    const premiumChanged =
      Boolean(user.isPremium) !== nextIsPremium ||
      (user.premiumPlan || 'FREE') !== nextPlan ||
      (user.premiumExpiresAt || null) !== (nextExpiry || null);

    if (companyChanged || premiumChanged) {
      updateUser({
        company: nextCompany,
        isPremium: nextIsPremium,
        premiumPlan: nextPlan,
        premiumExpiresAt: nextExpiry,
      });
    }
  }, [statsData, user, updateUser]);

  // Automatically direct newly approved HR (without company) to Onboarding hub
  useEffect(() => {
    if (isLoadingStats || !statsData || isJobEditorRoute || isHrPremiumRoute) return;

    const currentHasCompany = Boolean(statsData.hasCompany);
    const justLostCompany =
      prevHasCompanyRef.current === true && !currentHasCompany;
    prevHasCompanyRef.current = currentHasCompany;

    if (!currentHasCompany) {
      const requestedTab = searchParams.get('tab');
      const allowWithoutRedirect = [
        'company',
        'account',
        'notifications',
        'premium',
        'payments',
      ].includes(requestedTab || '');

      if (
        justLostCompany ||
        (!hasAutoDirectedOnboardingRef.current && !allowWithoutRedirect)
      ) {
        hasAutoDirectedOnboardingRef.current = true;
        setActiveTab('company');
        setSearchParams({ tab: 'company' }, { replace: true });
      }
    } else {
      hasAutoDirectedOnboardingRef.current = false;
    }
  }, [
    isLoadingStats,
    statsData,
    isJobEditorRoute,
    isHrPremiumRoute,
    searchParams,
    setSearchParams,
  ]);

  // Refresh stats automatically when Lead HR approves or transfers lead via WebSocket notification
  useEffect(() => {
    if (!user?._id) return;
    const socket = getNotificationSocket(user._id);
    const handleCompanyNotif = (notif: any) => {
      if (notif?.type === 'COMPANY' || notif?.targetType === 'COMPANY') {
        void fetchDashboardData();
      }
    };
    socket.on('notification', handleCompanyNotif);
    return () => {
      socket.off('notification', handleCompanyNotif);
    };
  }, [user?._id, fetchDashboardData]);

  const handleNavigateTab = (tab: string, extraData?: any) => {
    if (tab === 'messages') {
      navigate('/messages');
      setIsMobileSidebarOpen(false);
      return;
    }
    if (isJobEditorRoute) {
      navigate(`/dashboard?tab=${tab}`);
    } else {
      setActiveTab(tab as EmployerTabType);
      setSearchParams({ tab });
    }
    if (extraData) {
      setTabExtraData(extraData);
    } else {
      setTabExtraData({});
    }
    setIsMobileSidebarOpen(false);
    if (tab === 'notifications') {
      void fetchUnreadNotifications();
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  const handleOpenCreateJob = () => {
    if (!statsData?.hasCompany || !statsData?.isProfileComplete) {
      info('Vui lòng hoàn tất hồ sơ doanh nghiệp trước khi đăng tin.');
      handleNavigateTab('company');
      return;
    }
    if (
      statsData?.stats &&
      statsData.stats.maxDailyJobs < 999 &&
      statsData.stats.activeJobs >= (statsData.stats.maxActiveJobs || 6)
    ) {
      info(
        `Tài khoản HR miễn phí chỉ được tối đa ${statsData.stats.maxActiveJobs || 6} tin tuyển dụng đang hoạt động cùng lúc (${statsData.stats.activeJobs}/${statsData.stats.maxActiveJobs || 6}). Hãy nâng cấp HR Premium để đăng tin không giới hạn!`,
      );
      handleNavigateTab('premium');
      return;
    }
    navigate('/hr/jobs/create');
  };

  const handleSaveJobFromRoute = async (formData: JobFormData) => {
    if (!accessToken || !statsData?.company) return;

    if (!formData.name.trim()) {
      info('Vui lòng nhập tiêu đề việc làm.');
      return;
    }

    if (!formData.skills.length) {
      info('Vui lòng thêm ít nhất 1 kỹ năng yêu cầu.');
      return;
    }

    if (!formData.location.trim()) {
      info('Vui lòng chọn địa điểm làm việc.');
      return;
    }

    if (!formData.description.trim() || formData.description === '<p></p>') {
      info('Vui lòng nhập mô tả công việc và yêu cầu.');
      return;
    }

    setIsSubmittingJob(true);
    try {
      if (isEditJobRoute && routeJobId) {
        await employerApi.updateJob(
          routeJobId,
          {
            name: formData.name,
            skills: formData.skills,
            salary: Number(formData.salary),
            quantity: Number(formData.quantity),
            level: formData.level,
            workingModel: formData.workingModel,
            education: formData.education,
            benefits: formData.benefits,
            categories: formData.categories,
            description: formData.description,
            location: formData.location,
            ...(formData.lat != null && formData.lon != null
              ? { lat: Number(formData.lat), lon: Number(formData.lon) }
              : {}),
            startDate: new Date(formData.startDate).toISOString(),
            endDate: new Date(formData.endDate).toISOString(),
            isActive: formData.isActive,
          },
          accessToken,
        );
        success('Cập nhật tin tuyển dụng thành công!');
      } else {
        await employerApi.createJob(
          {
            name: formData.name,
            skills: formData.skills,
            company: {
              _id: statsData.company._id,
              name: statsData.company.name,
              logo: statsData.company.logo,
              scale: statsData.company.scale,
              address: statsData.company.address,
            },
            salary: Number(formData.salary),
            quantity: Number(formData.quantity),
            level: formData.level,
            workingModel: formData.workingModel,
            education: formData.education,
            benefits: formData.benefits,
            categories: formData.categories,
            description: formData.description,
            location: formData.location,
            ...(formData.lat != null && formData.lon != null
              ? { lat: Number(formData.lat), lon: Number(formData.lon) }
              : {}),
            startDate: new Date(formData.startDate).toISOString(),
            endDate: new Date(formData.endDate).toISOString(),
            isActive: formData.isActive,
          },
          accessToken,
        );
        success('Đăng tin tuyển dụng thành công!');
      }

      await refreshAll();
      navigate('/dashboard?tab=jobs');
    } catch (err: any) {
      console.error('Failed to save job', err);
      error(err?.message || 'Không thể lưu tin tuyển dụng');
    } finally {
      setIsSubmittingJob(false);
    }
  };

  const hasCompany = Boolean(statsData?.hasCompany);

  const companyNavItem = {
    id: 'company',
    label: !hasCompany && statsData
      ? 'Gia nhập / Tạo công ty'
      : t('employer.sidebar.menuCompany', 'Thông tin công ty'),
    icon: Building2,
    badge: !hasCompany && statsData
      ? 'Bắt đầu'
      : !statsData?.isProfileComplete
        ? t('employer.sidebar.needUpdate', 'Cần cập nhật')
        : null,
    badgeColor: !hasCompany && statsData
      ? 'bg-emerald-600 text-white'
      : !statsData?.isProfileComplete
        ? 'bg-amber-500 text-white'
        : undefined,
  };

  const operationalNavItems = [
    {
      id: 'dashboard',
      label: t('employer.sidebar.menuDashboard', 'Dashboard Thống kê'),
      icon: LayoutDashboard,
      badge: null,
    },
    {
      id: 'jobs',
      label: t('employer.sidebar.menuJobs', 'Chiến dịch tuyển dụng'),
      icon: Briefcase,
      badge: statsData?.stats?.activeJobs ? `${statsData.stats.activeJobs}` : null,
    },
    {
      id: 'candidates',
      label: t('employer.sidebar.menuCandidates', 'Quản lý CV & Ứng viên'),
      icon: Users,
      badge: statsData?.stats?.pendingApplications ? `${statsData.stats.pendingApplications}` : null,
    },
    {
      id: 'calendar',
      label: 'Lịch phỏng vấn',
      icon: Calendar,
      badge: null,
    },
    {
      id: 'messages',
      label: 'Tin nhắn trực tiếp',
      icon: MessageSquare,
      badge: chatUnreadCount > 0 ? (chatUnreadCount > 99 ? '99+' : `${chatUnreadCount}`) : null,
      badgeColor: 'bg-blue-600 text-white font-black',
    },
    {
      id: 'search-cv',
      label: t('employer.sidebar.menuSearchCv', 'Tìm kiếm CV'),
      icon: Search,
      badge: null,
    },
  ];

  const billingNavItems = [
    {
      id: 'premium',
      label: 'Gói HR Premium',
      icon: Crown,
      badge: statsData?.isPremium ? 'PREMIUM' : 'Nâng cấp',
      badgeColor: statsData?.isPremium
        ? 'bg-amber-400 text-slate-950 font-black'
        : 'bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light',
    },
    {
      id: 'payments',
      label: 'Lịch sử thanh toán',
      icon: Receipt,
      badge: null,
    },
  ];

  const navItems = !hasCompany && statsData
    ? [companyNavItem, ...operationalNavItems, ...billingNavItems]
    : [...operationalNavItems, companyNavItem, ...billingNavItems];

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
      <div className="flex min-h-screen">
        {/* ========================================================================= */}
        {/* 1. DESKTOP SIDEBAR                                                        */}
        {/* ========================================================================= */}
        <aside className="hidden lg:flex w-72 flex-col border-r border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 z-20 shrink-0 select-none shadow-xs">
          {/* Logo Branding */}
          <div className="flex h-20 items-center justify-between gap-2 px-5 border-b border-slate-100 dark:border-slate-800">
            <Link to="/dashboard?tab=dashboard" className="flex items-center min-w-0">
              <img src="/logo-lightmode.svg" alt="TalentPulse" className="h-7 w-auto block dark:hidden" />
              <img src="/logo-darkmode.svg" alt="TalentPulse" className="h-7 w-auto hidden dark:block" />
            </Link>
            <span className="shrink-0 whitespace-nowrap rounded-lg border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-bold tracking-wide text-primary dark:border-primary/30 dark:bg-primary/20 dark:text-primary-light">
              Cổng HR
            </span>
          </div>

          {/* User Profile Overview */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800">
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-50 to-slate-100 p-4 border border-slate-200/80 dark:from-slate-800/80 dark:to-slate-800/40 dark:border-slate-700/60 shadow-2xs">
              <div className="flex items-center gap-3">
                <div className="relative h-12 w-12 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-base shrink-0 border border-primary/20 overflow-hidden">
                  {user?.avatar ? (
                    <img src={user.avatar} alt={user.name} className="h-full w-full object-cover" />
                  ) : (
                    (user?.name?.[0] || 'H').toUpperCase()
                  )}
                  <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h4 className="truncate text-sm font-extrabold text-slate-900 dark:text-white">
                      {user?.name || 'HR Manager'}
                    </h4>
                  </div>
                  <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {user?.email}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                    {hasCompany ? (
                      <span
                        className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                          statsData?.isLead
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-primary/15 text-primary dark:text-primary-light'
                        }`}
                      >
                        {statsData?.isLead ? 'HR Trưởng' : 'HR Thành viên'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                        {statsData ? 'Chưa có công ty' : 'Tài khoản HR'}
                      </span>
                    )}
                    {statsData?.isPremium && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-black text-amber-700 dark:text-amber-300">
                        <Crown className="h-3 w-3 text-amber-500" />
                        <span>HR Premium</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Links */}
          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            <div className="px-3 pb-2 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t('employer.sidebar.mainMenu', 'Quản lý tuyển dụng')}
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavigateTab(item.id)}
                  className={`group relative flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold transition-all duration-200 cursor-pointer ${
                    isActive
                      ? 'bg-primary text-white shadow-md shadow-primary/25'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`h-4.5 w-4.5 transition-transform duration-200 group-hover:scale-110 ${
                        isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200'
                      }`}
                    />
                    <span>{item.label}</span>
                  </div>

                  {item.badge && (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        item.badgeColor
                          ? item.badgeColor
                          : isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Logout & Footer */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-800">
            <button
              onClick={() => void handleLogout()}
              className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 cursor-pointer"
            >
              <LogOut className="h-4.5 w-4.5" />
              <span>{t('employer.sidebar.logout', 'Đăng xuất')}</span>
            </button>
          </div>
        </aside>

        {/* ========================================================================= */}
        {/* 2. MOBILE SIDEBAR DRAWER                                                  */}
        {/* ========================================================================= */}
        <AnimatePresence>
          {isMobileSidebarOpen && (
            <>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsMobileSidebarOpen(false)}
                className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-xs lg:hidden"
              />
              <motion.aside
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', damping: 25, stiffness: 200 }}
                className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-white dark:bg-slate-900 shadow-2xl lg:hidden"
              >
                <div className="flex h-20 items-center justify-between gap-2 px-5 border-b border-slate-100 dark:border-slate-800">
                  <Link to="/dashboard?tab=dashboard" className="flex items-center gap-2 min-w-0">
                    <img src="/logo-lightmode.svg" alt="TalentPulse" className="h-7 w-auto block dark:hidden" />
                    <img src="/logo-darkmode.svg" alt="TalentPulse" className="h-7 w-auto hidden dark:block" />
                    <span className="shrink-0 whitespace-nowrap rounded-lg border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10px] font-bold tracking-wide text-primary dark:border-primary/30 dark:bg-primary/20 dark:text-primary-light">
                      Cổng HR
                    </span>
                  </Link>
                  <button
                    onClick={() => setIsMobileSidebarOpen(false)}
                    className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        onClick={() => handleNavigateTab(item.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-bold transition cursor-pointer ${
                          isActive
                            ? 'bg-primary text-white'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Icon className="h-4.5 w-4.5" />
                          <span>{item.label}</span>
                        </div>
                        {item.badge && (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                              item.badgeColor || (isActive ? 'bg-white/20 text-white' : 'bg-primary/10 text-primary')
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="p-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    onClick={() => void handleLogout()}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <LogOut className="h-4.5 w-4.5" />
                    <span>{t('employer.sidebar.logout', 'Đăng xuất')}</span>
                  </button>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        {/* ========================================================================= */}
        {/* 3. MAIN CONTENT CONTAINER WITH TOPBAR                                     */}
        {/* ========================================================================= */}
        <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
          {/* Top Bar Header */}
          <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200/90 bg-white/80 px-4 sm:px-8 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/80">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setIsMobileSidebarOpen(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 lg:hidden cursor-pointer shadow-xs"
              >
                <Menu className="h-5 w-5" />
              </button>

              <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <span className="hidden sm:inline">Cổng Nhà tuyển dụng</span>
                <ChevronRight className="h-3.5 w-3.5 hidden sm:inline" />
                <span className="font-bold text-slate-900 dark:text-white">
                  {isJobEditorRoute
                    ? (isEditJobRoute ? 'Chỉnh sửa tin tuyển dụng' : 'Đăng tin tuyển dụng mới')
                    : navItems.find((n) => n.id === activeTab)?.label || 'Dashboard'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              {/* Post Job Quick CTA */}
              {!isJobEditorRoute && (
                <button
                  type="button"
                  onClick={handleOpenCreateJob}
                  className="hidden md:inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-md shadow-primary/20 hover:bg-primary-dark transition active:scale-95 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{t('employer.jobsTab.postJobBtn', 'Đăng tin mới')}</span>
                </button>
              )}

              {/* Direct Messages Quick Action Button */}
              <Link
                to="/messages"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700/60 dark:hover:text-white backdrop-blur-md transition-colors duration-200 cursor-pointer shadow-xs"
                title="Tin nhắn trực tiếp"
                aria-label="Tin nhắn trực tiếp"
              >
                <MessageSquare className="h-4 w-4" />
                {chatUnreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-blue-600 text-[9px] font-black text-white ring-2 ring-white dark:ring-slate-900 shadow-sm animate-in fade-in zoom-in-75">
                    {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                  </span>
                )}
              </Link>

              {/* Notifications Icon Button */}
              <button
                type="button"
                onClick={() => handleNavigateTab('notifications')}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-700/60 dark:hover:text-white backdrop-blur-md transition-colors duration-200 cursor-pointer shadow-xs"
                title={t('employer.sidebar.menuNotifications', 'Thông báo')}
              >
                <Bell className="h-4 w-4" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 px-1 items-center justify-center rounded-full bg-rose-500 text-[9px] font-black text-white ring-2 ring-white dark:ring-slate-900 shadow-sm animate-in fade-in zoom-in-75">
                    {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                  </span>
                )}
              </button>

              {/* Language Switcher */}
              <LanguageSwitcher variant="dropdown" />

              {/* Dark / Light Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700/60 dark:hover:text-white backdrop-blur-md transition-colors duration-200 cursor-pointer shadow-xs"
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </header>

          {/* Body Content */}
          <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
            {/* --------------------------------------------------------------- */}
            {/* A. DEDICATED JOB EDITOR VIEW (/hr/jobs/create & /hr/jobs/edit/:id) */}
            {/* --------------------------------------------------------------- */}
            {isJobEditorRoute ? (
              isLoadingJobDetail ? (
                <div className="py-24 text-center">
                  <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary" />
                  <p className="mt-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Đang tải chi tiết tin tuyển dụng...
                  </p>
                </div>
              ) : (
                <JobEditorView
                  key={isEditJobRoute ? `edit-${routeJobId || 'job'}` : 'create-job'}
                  company={statsData?.company ?? null}
                  editingJob={editingJob}
                  isSubmitting={isSubmittingJob}
                  onSave={handleSaveJobFromRoute}
                  onCancel={() => navigate('/dashboard?tab=jobs')}
                />
              )
            ) : (
              /* --------------------------------------------------------------- */
              /* B. REGULAR EMPLOYER DASHBOARD TABS                              */
              /* --------------------------------------------------------------- */
              <>
                {activeTab === 'dashboard' && (
                  <DashboardOverviewTab
                    data={statsData}
                    isLoading={isLoadingStats}
                    onNavigateTab={handleNavigateTab}
                    onOpenCreateJob={handleOpenCreateJob}
                  />
                )}

                {activeTab === 'company' && (
                  <CompanyProfileTab
                    company={statsData?.company ?? null}
                    hasCompany={statsData?.hasCompany ?? false}
                    isLead={statsData?.isLead}
                    registrationCompany={statsData?.registrationCompany}
                    initialSubTab={tabExtraData.companySubTab}
                    accessToken={accessToken}
                    onRefreshData={refreshAll}
                  />
                )}

                {activeTab === 'jobs' && (
                  <JobManagementTab
                    company={statsData?.company ?? null}
                    hasCompany={statsData?.hasCompany ?? false}
                    isProfileComplete={statsData?.isProfileComplete ?? false}
                    accessToken={accessToken}
                    todayPostedCount={statsData?.stats?.todayJobsPostedCount ?? 0}
                    maxDailyJobs={statsData?.stats?.maxDailyJobs ?? 6}
                    maxActiveJobsProp={statsData?.stats?.maxActiveJobs}
                    hotJobLimit={statsData?.stats?.hotJobLimit}
                    packageName={statsData?.stats?.packageName}
                    isPremium={Boolean(statsData?.isPremium || (statsData?.stats?.maxDailyJobs ?? 0) >= 999)}
                    onNavigateTab={handleNavigateTab}
                    onRefreshStats={refreshAll}
                  />
                )}

                {activeTab === 'candidates' && (
                  <CandidateManagementTab
                    company={statsData?.company ?? null}
                    hasCompany={statsData?.hasCompany ?? false}
                    accessToken={accessToken}
                    filterJobId={tabExtraData.filterJobId}
                    openAiRank={tabExtraData.openAiRank}
                    selectedApplicationId={tabExtraData.selectedApplicationId}
                    onNavigateTab={handleNavigateTab}
                    onRefreshStats={refreshAll}
                  />
                )}

                {activeTab === 'calendar' && (
                  <InterviewCalendarTab
                    company={statsData?.company ?? null}
                    hasCompany={statsData?.hasCompany ?? false}
                    accessToken={accessToken || ''}
                    scheduleApplicationId={tabExtraData.scheduleApplicationId}
                    openScheduleModal={tabExtraData.openScheduleModal}
                    onScheduleIntentConsumed={() =>
                      setTabExtraData((prev) => ({
                        ...prev,
                        openScheduleModal: false,
                      }))
                    }
                    onNavigateTab={handleNavigateTab}
                  />
                )}

                {activeTab === 'search-cv' && (
                  <CVSearchTab
                    accessToken={accessToken}
                    hasCompany={statsData?.hasCompany ?? false}
                    onNavigateTab={handleNavigateTab}
                  />
                )}

                {activeTab === 'account' && (
                  <HrAccountTab
                    accessToken={accessToken}
                    onRefreshUser={refreshAll}
                  />
                )}

                {activeTab === 'notifications' && (
                  <NotificationsTab
                    accessToken={accessToken}
                    onRefreshStats={refreshAll}
                  />
                )}

                {activeTab === 'premium' && (
                  <HrPremiumTab
                    statsData={statsData}
                    hasCompany={statsData?.hasCompany ?? false}
                    isLoading={isLoadingStats}
                    accessToken={accessToken}
                    onRefreshStats={refreshAll}
                    onNavigateTab={handleNavigateTab}
                  />
                )}

                {activeTab === 'payments' && (
                  <HrPaymentHistoryTab onRefreshStats={refreshAll} />
                )}
              </>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
