import React, { Component, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Crown,
  CreditCard,
  Clock,
  Users,
  Building2,
  Briefcase,
  Tag,
  ShieldAlert,
  Bell,
  CheckCheck,
  LogOut,
  Moon,
  Sun,
  Menu,
  X,
  ArrowLeft,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useNotification } from '../../context/NotificationContext';
import { adminApi } from '../../lib/adminApi';

export interface AdminNavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  desc: string;
  badge?: string;
  badgeColor?: string;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    to: '/admin/dashboard',
    label: 'Tổng quan hệ thống',
    icon: LayoutDashboard,
    desc: 'Số liệu thống kê, doanh thu, việc làm và tài khoản mới',
  },
  {
    to: '/admin/packages',
    label: 'Gói Premium & AI Quota',
    icon: Crown,
    desc: 'Quản lý giá bán, thời hạn sử dụng và hạn mức quyền lợi các gói',
    badge: 'PREMIUM',
    badgeColor: 'bg-amber-400 text-slate-950 font-black',
  },
  {
    to: '/admin/subscriptions',
    label: 'Quản lý thuê bao',
    icon: Clock,
    desc: 'Gia hạn thủ công và kiểm soát trạng thái gói người dùng',
  },
  {
    to: '/admin/payments',
    label: 'Giao dịch PayOS',
    icon: CreditCard,
    desc: 'Danh sách đơn hàng, đối soát thanh toán và hóa đơn',
  },
  {
    to: '/admin/users',
    label: 'Người dùng & Duyệt HR',
    icon: Users,
    desc: 'Kiểm duyệt nhà tuyển dụng và xử lý tài khoản',
  },
  {
    to: '/admin/companies',
    label: 'Doanh nghiệp',
    icon: Building2,
    desc: 'Kiểm duyệt hoạt động doanh nghiệp và danh sách tin tuyển dụng',
  },
  {
    to: '/admin/jobs',
    label: 'Tin tuyển dụng',
    icon: Briefcase,
    desc: 'Kiểm duyệt nội dung và quản lý trạng thái tin đăng',
  },
  {
    to: '/admin/skills',
    label: 'Từ điển kỹ năng',
    icon: Tag,
    desc: 'Chuẩn hóa danh mục kỹ năng hệ thống',
  },
  {
    to: '/admin/moderation',
    label: 'Kiểm duyệt & Cảnh báo',
    icon: ShieldAlert,
    desc: 'Quản lý báo cáo tin tuyển dụng và đánh giá độ tin cậy doanh nghiệp',
  },
];

class AdminTabErrorBoundary extends Component<
  { routeKey: string; children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { routeKey: string }) {
    if (prevProps.routeKey !== this.props.routeKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-xs dark:border-rose-900/50 dark:bg-slate-900">
          <h2 className="text-base font-black text-rose-600 dark:text-rose-400">
            Không thể hiển thị mục quản trị này
          </h2>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            {this.state.error.message || 'Đã xảy ra lỗi hiển thị dữ liệu.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:bg-primary-dark cursor-pointer"
          >
            Tải lại trang
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const AdminLayout: React.FC = () => {
  const { user, accessToken, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotification();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [pendingModerationCount, setPendingModerationCount] = useState(0);

  useEffect(() => {
    if (!accessToken) return;
    adminApi
      .getModerationSummary(accessToken)
      .then((res) => setPendingModerationCount(res?.pendingTotal || 0))
      .catch(() => {});
  }, [accessToken, location.pathname, unreadCount]);

  // Determine current active navigation metadata based on path
  const currentNav =
    ADMIN_NAV_ITEMS.find((item) => location.pathname.startsWith(item.to)) || ADMIN_NAV_ITEMS[0];

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 1. Desktop & Mobile Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col justify-between border-r border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 transition-transform duration-300 lg:static lg:translate-x-0 ${
          isMobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Logo & Portal Branding */}
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5 dark:border-slate-800">
            <Link to="/" className="flex items-center gap-3 group">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-violet-600 via-indigo-600 to-purple-600 text-white shadow-md shadow-indigo-500/25 group-hover:scale-105 transition-transform">
                <Crown className="h-5 w-5 text-amber-300" />
              </div>
              <div>
                <span className="text-base font-black tracking-tight text-slate-900 dark:text-white">
                  TalentPulse
                </span>
                <span className="ml-1.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
                  ADMIN
                </span>
                <p className="text-[10px] text-slate-400 font-medium">Bảng điều khiển hệ thống</p>
              </div>
            </Link>

            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setIsMobileSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-xs font-bold transition-all duration-200 cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-500/20'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <div className="flex items-center gap-3">
                        <Icon className={`h-4.5 w-4.5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                        <span>{item.label}</span>
                      </div>
                      {item.to === '/admin/moderation' && pendingModerationCount > 0 ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            isActive ? 'bg-white text-rose-600' : 'bg-rose-500 text-white'
                          }`}
                        >
                          {pendingModerationCount}
                        </span>
                      ) : item.badge ? (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] ${
                            isActive ? 'bg-white text-indigo-700 font-bold' : item.badgeColor || 'bg-slate-200'
                          }`}
                        >
                          {item.badge}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          {/* Sidebar Footer */}
          <div className="border-t border-slate-100 p-4 dark:border-slate-800 space-y-2">
            <Link
              to="/"
              className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Về trang chủ TalentPulse</span>
            </Link>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-500" />
                )}
                <span>{theme === 'dark' ? 'Sáng' : 'Tối'}</span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Backdrop for mobile */}
      {isMobileSidebarOpen && (
        <div
          onClick={() => setIsMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* 2. Main Content Area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Topbar */}
        <header className="flex h-16 items-center justify-between border-b border-slate-200/90 bg-white px-4 sm:px-8 dark:border-slate-800 dark:bg-slate-900 shadow-2xs">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div>
              <h1 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>{currentNav.label}</span>
                {currentNav.badge && (
                  <span className="hidden sm:inline-flex rounded-full bg-amber-400 text-slate-950 px-2 py-0.5 text-[10px] font-black">
                    {currentNav.badge}
                  </span>
                )}
              </h1>
              <p className="hidden sm:block text-xs text-slate-400">{currentNav.desc}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Admin Alert Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsNotifOpen((prev) => !prev)}
                aria-label="Cảnh báo kiểm duyệt"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-800 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                <Bell className="h-4.5 w-4.5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-black text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl z-50 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800">
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      Cảnh báo hệ thống ({unreadCount} chưa đọc)
                    </span>
                    <button
                      type="button"
                      onClick={() => void markAllAsRead()}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Đọc tất cả</span>
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="py-8 text-center text-xs text-slate-400">
                        Chưa có cảnh báo mới
                      </p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <button
                          key={n._id}
                          type="button"
                          onClick={async () => {
                            if (!n.isRead) await markAsRead(n._id);
                            setIsNotifOpen(false);
                            navigate(n.data?.route || '/admin/moderation');
                          }}
                          className={`w-full text-left px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer ${
                            n.isRead ? 'opacity-70' : 'bg-indigo-50/40 dark:bg-indigo-950/20'
                          }`}
                        >
                          <p className="font-bold text-slate-900 dark:text-white line-clamp-1">
                            {n.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                            {n.content}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="border-t border-slate-100 dark:border-slate-800 px-4 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setIsNotifOpen(false);
                        navigate('/admin/moderation');
                      }}
                      className="text-xs font-bold text-primary hover:underline cursor-pointer"
                    >
                      Mở Trung tâm Kiểm duyệt
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Admin Avatar Indicator */}
            <div className="flex items-center gap-2.5 pl-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-violet-600 to-indigo-600 text-white font-black text-xs shadow-xs">
                {user?.name?.charAt(0).toUpperCase() || 'A'}
              </div>
              <div className="hidden md:block text-left leading-tight">
                <p className="text-xs font-bold text-slate-900 dark:text-white">{user?.name}</p>
                <p className="text-[10px] text-slate-400">{user?.email || 'admin@talentpulse.com'}</p>
              </div>
            </div>
          </div>
        </header>

        {/* Dynamic Nested Route Content */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-8">
          <AdminTabErrorBoundary routeKey={location.pathname}>
            <Outlet />
          </AdminTabErrorBoundary>
        </main>
      </div>
    </div>
  );
};

export default AdminLayout;
