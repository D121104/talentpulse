import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Building2,
  Users,
  Upload,
  Search,
  UserCheck,
  UserX,
  LogOut,
  Save,
  ShieldCheck,
  Clock,
  Loader2,
  Trash2,
  Crown,
  UserRound,
  PlusCircle,
  MapPin,
  Globe,
  ArrowRightLeft,
  MessageSquareText,
} from 'lucide-react';

import {
  employerApi,
  type CompanyInfo,
  type HrDashboardStats,
  type HrMember,
  type PendingHrRequest,
} from '../../../lib/employerApi';
import { useToast } from '../../../context/ToastContext';
import { formatDate } from '../../../lib/dateUtils';
import { useAuth } from '../../../auth/AuthContext';
import { RichTextEditor } from '../../../components/common/RichTextEditor';
import LocationMapPicker from '../../../components/maps/LocationMapPicker';
import { CompanyJoinDirectory } from '../components/CompanyJoinDirectory';

const SCALE_FORM_OPTIONS = [
  '1-50 nhân sự',
  '50-200 nhân sự',
  '200-500 nhân sự',
  '500-1000 nhân sự',
  '1000+ nhân sự',
] as const;

function resolveScaleFormValue(rawScale?: string): string {
  if (!rawScale) return '50-200 nhân sự';
  const s = rawScale.toLowerCase();
  if (s.includes('1000')) return '1000+ nhân sự';
  if (s.includes('500')) return '500-1000 nhân sự';
  if (s.includes('200') || s.includes('100')) return '200-500 nhân sự';
  if (s.includes('1-50') || s.includes('10-50') || s.includes('dưới 50')) {
    return '1-50 nhân sự';
  }
  return SCALE_FORM_OPTIONS.includes(rawScale as any)
    ? rawScale
    : '50-200 nhân sự';
}

interface CompanyProfileTabProps {
  company: CompanyInfo | null;
  hasCompany: boolean;
  isLead?: boolean;
  registrationCompany?: HrDashboardStats['registrationCompany'];
  initialSubTab?: 'profile' | 'team' | 'join' | 'create';
  accessToken: string | null;
  onRefreshData: () => Promise<void>;
}

export function CompanyProfileTab({
  company,
  hasCompany,
  isLead: isLeadProp,
  registrationCompany,
  initialSubTab,
  accessToken,
  onRefreshData,
}: CompanyProfileTabProps) {
  const { t } = useTranslation();
  const { success, error, info } = useToast();
  const { user } = useAuth();

  // Navigation Sub-tab
  const [subTab, setSubTab] = useState<'profile' | 'team' | 'join' | 'create'>(
    hasCompany ? 'profile' : initialSubTab === 'create' ? 'create' : 'join',
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevHasCompanyRef = useRef<boolean>(hasCompany);

  // Form State
  const [formData, setFormData] = useState({
    name: company?.name || registrationCompany?.name || '',
    taxCode: company?.taxCode || registrationCompany?.taxCode || '',
    scale: resolveScaleFormValue(company?.scale || registrationCompany?.scale),
    address: company?.address || '',
    lat: company?.lat ?? null,
    lon: company?.lon ?? null,
    website: company?.website || '',
    description: company?.description || '',
    logo: company?.logo || '',
  });

  // HR Team State
  const [teamMembers, setTeamMembers] = useState<HrMember[]>([]);
  const [pendingRequests, setPendingRequests] = useState<PendingHrRequest[]>([]);
  const [isCreator, setIsCreator] = useState(Boolean(isLeadProp));
  const [isLoadingTeam, setIsLoadingTeam] = useState(false);
  const [transferTarget, setTransferTarget] = useState<HrMember | null>(null);
  const [isTransferringLead, setIsTransferringLead] = useState(false);

  useEffect(() => {
    if (hasCompany && company) {
      setSubTab((prev) => (prev === 'team' ? 'team' : 'profile'));
      setFormData({
        name: company.name || '',
        taxCode: company.taxCode || '',
        scale: resolveScaleFormValue(company.scale),
        address: company.address || '',
        lat: company.lat ?? null,
        lon: company.lon ?? null,
        website: company.website || '',
        description: company.description || '',
        logo: company.logo || '',
      });
      if (isLeadProp !== undefined) {
        setIsCreator(Boolean(isLeadProp));
      }
      if (accessToken && company._id) {
        void fetchTeamData(company._id);
      }
    } else {
      const leftCompany = prevHasCompanyRef.current && !hasCompany;
      setSubTab(initialSubTab === 'create' ? 'create' : 'join');
      setFormData((prev) => ({
        name: leftCompany
          ? registrationCompany?.name || ''
          : prev.name || registrationCompany?.name || '',
        taxCode: leftCompany
          ? registrationCompany?.taxCode || ''
          : prev.taxCode || registrationCompany?.taxCode || '',
        scale: leftCompany
          ? resolveScaleFormValue(registrationCompany?.scale)
          : prev.name
            ? prev.scale
            : resolveScaleFormValue(registrationCompany?.scale),
        address: leftCompany ? '' : prev.address,
        lat: leftCompany ? null : prev.lat,
        lon: leftCompany ? null : prev.lon,
        website: leftCompany ? '' : prev.website,
        description: leftCompany ? '' : prev.description,
        logo: leftCompany ? '' : prev.logo,
      }));
    }
    prevHasCompanyRef.current = hasCompany;
  }, [hasCompany, company, isLeadProp, registrationCompany, initialSubTab, accessToken]);

  const fetchTeamData = async (companyId: string) => {
    if (!accessToken) return;
    setIsLoadingTeam(true);
    try {
      const [members, creatorStatus, pending] = await Promise.all([
        employerApi.getCompanyHrs(companyId, accessToken).catch(() => []),
        employerApi.isCompanyCreator(companyId, accessToken).catch(() => false),
        employerApi.getPendingHrs(companyId, accessToken).catch(() => []),
      ]);
      setTeamMembers(members);
      setIsCreator(creatorStatus);
      setPendingRequests(pending);
    } catch (err) {
      console.error('Failed to load HR team data', err);
    } finally {
      setIsLoadingTeam(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !accessToken) return;

    if (file.size > 5 * 1024 * 1024) {
      error('Kích thước ảnh vượt quá 5MB');
      return;
    }

    setIsUploadingLogo(true);
    try {
      const res = await employerApi.uploadImage(file, accessToken);
      const logoUrl = res.url || res.fileName;
      setFormData((prev) => ({ ...prev, logo: logoUrl }));
      success('Tải logo lên thành công!');
    } catch (err: any) {
      console.error('Failed to upload logo', err);
      error(err?.message || 'Tải logo thất bại');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    if (!formData.name.trim()) {
      info('Vui lòng nhập tên công ty.');
      return;
    }

    if (!formData.description.trim() || formData.description === '<p></p>') {
      info('Vui lòng nhập mô tả và giới thiệu doanh nghiệp.');
      return;
    }

    setIsSaving(true);
    try {
      if (hasCompany && company?._id) {
        await employerApi.updateCompany(
          company._id,
          {
            name: formData.name,
            taxCode: formData.taxCode,
            scale: formData.scale,
            address: formData.address,
            lat: formData.lat,
            lon: formData.lon,
            website: formData.website,
            description: formData.description,
            logo: formData.logo,
          },
          accessToken,
        );
        success('Cập nhật thông tin công ty thành công!');
      } else {
        await employerApi.createCompanyByHr(
          {
            name: formData.name,
            taxCode: formData.taxCode,
            scale: formData.scale,
            address: formData.address,
            lat: formData.lat,
            lon: formData.lon,
            website: formData.website,
            description: formData.description,
            logo: formData.logo,
          },
          accessToken,
        );
        success('Khởi tạo công ty thành công! Bạn hiện là HR Trưởng của công ty.');
      }
      await onRefreshData();
    } catch (err: any) {
      console.error('Failed to save company', err);
      error(err?.message || 'Không thể lưu thông tin công ty');
    } finally {
      setIsSaving(false);
    }
  };

  const handleApproveHr = async (userId: string) => {
    if (!accessToken || !company?._id) return;
    try {
      const res = await employerApi.approveHr(company._id, userId, accessToken);
      success(res.message || 'Đã duyệt nhân sự vào công ty!');
      void fetchTeamData(company._id);
      await onRefreshData();
    } catch (err: any) {
      error(err.message || 'Duyệt nhân sự thất bại');
    }
  };

  const handleRejectHr = async (userId: string) => {
    if (!accessToken || !company?._id) return;
    try {
      const res = await employerApi.rejectHr(company._id, userId, accessToken);
      info(res.message || 'Đã từ chối yêu cầu tham gia');
      void fetchTeamData(company._id);
    } catch (err: any) {
      error(err.message || 'Từ chối thất bại');
    }
  };

  const handleRemoveHr = async (hrId: string, hrName: string) => {
    if (!accessToken || !company?._id) return;
    if (!window.confirm(`Bạn có chắc chắn muốn xóa HR "${hrName}" khỏi công ty?`)) return;

    try {
      const res = await employerApi.removeHrFromCompany(company._id, hrId, accessToken);
      success(res.message || 'Đã xóa HR khỏi công ty');
      void fetchTeamData(company._id);
    } catch (err: any) {
      error(err.message || 'Xóa HR thất bại');
    }
  };

  const handleConfirmTransferLead = async () => {
    if (!accessToken || !company?._id || !transferTarget || isTransferringLead) return;
    setIsTransferringLead(true);
    try {
      const res = await employerApi.transferCompanyLead(
        company._id,
        transferTarget._id,
        accessToken,
      );
      success(res.message || 'Đã chuyển quyền HR Trưởng');
      setTransferTarget(null);
      await Promise.all([fetchTeamData(company._id), onRefreshData()]);
    } catch (err: any) {
      error(err.message || 'Chuyển quyền HR Trưởng thất bại');
    } finally {
      setIsTransferringLead(false);
    }
  };

  const handleLeaveCompany = async () => {
    if (!accessToken) return;
    if (!window.confirm('Bạn có chắc chắn muốn rời khỏi công ty hiện tại? Bạn sẽ mất quyền quản lý tin tuyển dụng của công ty này.')) return;

    try {
      const res = await employerApi.leaveCompany(accessToken);
      info(res.message || 'Đã rời khỏi công ty thành công');
      await onRefreshData();
    } catch (err: any) {
      error(err.message || 'Rời công ty thất bại');
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Header & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight">
              {hasCompany
                ? t('employer.companyTab.title', 'Quản lý Doanh nghiệp & Đội ngũ HR')
                : 'Gia nhập hoặc Thiết lập Doanh nghiệp'}
            </h2>
            {hasCompany && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-black ${
                  isCreator
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/80 dark:text-amber-300 border border-amber-300/60'
                    : 'bg-blue-100 text-blue-800 dark:bg-blue-950/80 dark:text-blue-300 border border-blue-300/60'
                }`}
              >
                {isCreator ? <Crown className="h-3 w-3" /> : <UserRound className="h-3 w-3" />}
                <span>{isCreator ? 'HR Trưởng' : 'HR Thành viên'}</span>
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            {hasCompany
              ? t('employer.companyTab.subtitle', 'Quản lý thông tin công ty, phân quyền HR và duyệt đơn xin gia nhập')
              : 'Chọn tham gia công ty hiện có để làm HR Thành viên hoặc cập nhật tạo công ty mới với vai trò HR Trưởng.'}
          </p>
        </div>

        {/* Sub-tabs pills */}
        <div className="flex items-center gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800/80">
          {hasCompany ? (
            <>
              <button
                type="button"
                onClick={() => setSubTab('profile')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                  subTab === 'profile'
                    ? 'bg-white text-primary shadow-sm dark:bg-slate-900 dark:text-primary-light'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Building2 className="h-4 w-4" />
                <span>{t('employer.companyTab.tabProfile', 'Hồ sơ công ty')}</span>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('team')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                  subTab === 'team'
                    ? 'bg-white text-primary shadow-sm dark:bg-slate-900 dark:text-primary-light'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Users className="h-4 w-4" />
                <span>
                  {t('employer.companyTab.tabTeam', 'Đội ngũ HR')} ({teamMembers.length})
                </span>
                {pendingRequests.length > 0 && isCreator && (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-rose-500 text-[10px] font-black text-white animate-pulse">
                    {pendingRequests.length}
                  </span>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setSubTab('join')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                  subTab === 'join'
                    ? 'bg-white text-primary shadow-sm dark:bg-slate-900 dark:text-primary-light'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <Search className="h-4 w-4" />
                <span>{t('employer.companyTab.tabJoin', 'Gia nhập công ty')}</span>
              </button>

              <button
                type="button"
                onClick={() => setSubTab('create')}
                className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
                  subTab === 'create'
                    ? 'bg-white text-primary shadow-sm dark:bg-slate-900 dark:text-primary-light'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                <PlusCircle className="h-4 w-4" />
                <span>Tạo công ty mới</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2. TÌM KIẾM & XIN GIA NHẬP CÔNG TY (KHI CHƯA CÓ CÔNG TY)                  */}
      {/* ========================================================================= */}

      {!hasCompany && subTab === 'join' && (
        <CompanyJoinDirectory
          accessToken={accessToken}
          defaultKeyword=""
          onRefreshData={onRefreshData}
          onSwitchToCreate={() => setSubTab('create')}
        />
      )}

      {/* ========================================================================= */}
      {/* 3. TẠO CÔNG TY MỚI HOẶC CHỈNH SỬA HỒ SƠ                                  */}
      {/* ========================================================================= */}

      {(subTab === 'profile' || subTab === 'create') && (
        <form onSubmit={handleSaveCompany} className="space-y-6">
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            {/* Form Header */}
            <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
                  <Building2 className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                    {hasCompany ? 'Hồ sơ Doanh nghiệp' : 'Khởi tạo Công ty mới (Vai trò HR Trưởng)'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {hasCompany
                      ? 'Thông tin công ty đang hoạt động trên TalentPulse'
                      : 'Thiết lập thông tin doanh nghiệp. Công ty sẽ được kích hoạt hoạt động ngay lập tức.'}
                  </p>
                </div>
              </div>

              {hasCompany && (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Hoạt động</span>
                  </span>
                </div>
              )}
            </div>

            {/* Notice about HR Trưởng Role */}
            {!hasCompany && (
              <div className="mb-6 rounded-2xl bg-amber-50/90 border border-amber-200/80 p-4 text-xs text-amber-900 dark:bg-amber-950/40 dark:border-amber-900/60 dark:text-amber-300 flex items-start gap-3">
                <Crown className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <strong>Quyền HR Trưởng:</strong> Khi bạn tạo công ty mới, hệ thống sẽ chỉ định bạn là <strong>HR Trưởng (Lead HR)</strong>. Bạn sẽ có quyền duyệt các HR khác xin vào công ty và xóa HR thành viên. HR Trưởng <strong>không được quyền rời công ty</strong> để đảm bảo tính sở hữu doanh nghiệp.
                </div>
              </div>
            )}

            {/* Logo Upload & Brand Identity */}
            <div className="mb-8 flex flex-col sm:flex-row items-start sm:items-center gap-6 rounded-2xl bg-slate-50/80 p-5 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 shrink-0 items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-white shadow-xs dark:border-slate-700 dark:bg-slate-900 overflow-hidden">
                {formData.logo ? (
                  <img src={formData.logo} alt="Company Logo" className="h-full w-full object-contain p-2" />
                ) : (
                  <Building2 className="h-10 w-10 text-slate-400" />
                )}
                {isUploadingLogo && (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs">
                    <Loader2 className="h-6 w-6 animate-spin text-white" />
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  {t('employer.companyTab.logoLabel', 'Logo Doanh nghiệp')} <span className="text-rose-500">*</span>
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
                  Định dạng PNG, JPG hoặc WEBP. Tối đa 5MB. Logo rõ nét giúp tăng độ tin cậy và thu hút ứng viên chất lượng cao.
                </p>
                <div className="flex items-center gap-3 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingLogo}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-primary-dark transition cursor-pointer"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>{isUploadingLogo ? 'Đang tải lên...' : 'Chọn ảnh Logo'}</span>
                  </button>
                  {formData.logo && (
                    <button
                      type="button"
                      onClick={() => setFormData((prev) => ({ ...prev, logo: '' }))}
                      className="text-xs font-semibold text-rose-500 hover:underline cursor-pointer"
                    >
                      Xóa ảnh
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Form Fields Grid */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {/* Company Name */}
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t('employer.companyTab.nameLabel', 'Tên Doanh nghiệp / Công ty')} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  placeholder="Ví dụ: TalentPulse Technology Group"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Tax Code */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t('employer.companyTab.taxCodeLabel', 'Mã số thuế')} <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.taxCode}
                  onChange={(e) => setFormData({ ...formData, taxCode: e.target.value })}
                  placeholder="Ví dụ: 0108923456"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Scale / Size */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t('employer.companyTab.scaleLabel', 'Quy mô nhân sự')} <span className="text-rose-500">*</span>
                </label>
                <select
                  value={formData.scale}
                  onChange={(e) => setFormData({ ...formData, scale: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="1-50 nhân sự">1 - 50 nhân sự</option>
                  <option value="50-200 nhân sự">50 - 200 nhân sự</option>
                  <option value="200-500 nhân sự">200 - 500 nhân sự</option>
                  <option value="500-1000 nhân sự">500 - 1000 nhân sự</option>
                  <option value="1000+ nhân sự">1000+ nhân sự</option>
                </select>
              </div>

              {/* Website URL */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-primary" />
                  <span>Trang web chính thức (Website)</span>
                </label>
                <input
                  type="url"
                  value={formData.website}
                  onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                  placeholder="Ví dụ: https://talentpulse.vn"
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 focus:border-primary focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Address with Interactive Map Picker */}
              <div className="sm:col-span-2 space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span>{t('employer.companyTab.addressLabel', 'Địa chỉ trụ sở')}</span>
                  <span className="text-rose-500">*</span>
                </label>

                <LocationMapPicker
                  address={formData.address}
                  lat={formData.lat}
                  lon={formData.lon}
                  required
                  markerTitle={formData.name || 'Trụ sở công ty'}
                  placeholder="Nhập địa chỉ trụ sở (VD: Keangnam Landmark 72, Cầu Giấy, Hà Nội)"
                  modalTitle="Chọn vị trí trụ sở công ty"
                  modalSubtitle="Tìm địa chỉ, nhấp bản đồ hoặc kéo thả ghim xanh"
                  mapHeightClass="h-60 sm:h-64"
                  onChange={({ address, lat, lon }) => {
                    setFormData((prev) => ({
                      ...prev,
                      address,
                      lat,
                      lon,
                    }));
                  }}
                />
              </div>

              {/* Description */}
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  {t('employer.companyTab.descLabel', 'Mô tả & Giới thiệu Doanh nghiệp')} <span className="text-rose-500">*</span>
                </label>
                <RichTextEditor
                  value={formData.description}
                  onChange={(html) => setFormData({ ...formData, description: html })}
                  placeholder="Mô tả chi tiết về sản phẩm, lĩnh vực hoạt động, văn hóa công ty và chế độ đãi ngộ..."
                  minHeight="220px"
                />
              </div>
            </div>

            {/* Save CTA */}
            <div className="mt-8 flex items-center justify-end gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white shadow-lg shadow-primary/20 hover:bg-primary-dark transition active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Đang lưu thông tin...</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>{hasCompany ? 'Lưu thay đổi hồ sơ' : 'Khởi tạo Doanh nghiệp & Kích hoạt'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* ========================================================================= */}
      {/* 4. QUẢN LÝ ĐỘI NGŨ HR (KHI ĐÃ CÓ CÔNG TY)                                 */}
      {/* ========================================================================= */}

      {hasCompany && subTab === 'team' && (
        <div className="space-y-6">
          {/* A. Pending Requests Section for Lead HR */}
          {isCreator && pendingRequests.length > 0 && (
            <div className="rounded-3xl border border-amber-200 bg-amber-50/60 p-6 shadow-sm dark:border-amber-900/40 dark:bg-amber-950/20">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-300 font-black text-base">
                  <Clock className="h-5 w-5 text-amber-600" />
                  <span>Đơn xin gia nhập công ty chờ bạn duyệt ({pendingRequests.length})</span>
                </div>
                <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-900 dark:text-amber-200">
                  Cần xử lý
                </span>
              </div>

              <div className="space-y-3">
                {pendingRequests.map((req) => (
                  <div
                    key={req.userId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white p-4 shadow-xs dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                  >
                    <div className="flex items-center gap-3">
                      <div className="h-11 w-11 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-sm shrink-0 overflow-hidden border border-primary/20">
                        {req.avatar ? (
                          <img src={req.avatar} alt={req.name} className="h-full w-full object-cover" />
                        ) : (
                          (req.name?.[0] || 'U').toUpperCase()
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                          {req.name}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {req.email} &bull; Ngày gửi: {formatDate(req.requestedAt)}
                        </p>
                        {req.note && (
                          <p className="mt-1.5 inline-flex items-start gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-primary mt-0.5" />
                            <span>{req.note}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveHr(req.userId)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition cursor-pointer"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Duyệt vào công ty</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectHr(req.userId)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-600 transition dark:border-slate-700 dark:text-slate-300 cursor-pointer"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        <span>Từ chối</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* B. Active HR Members List */}
          <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-100 pb-4 mb-6 gap-3 dark:border-slate-800">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                  Danh sách thành viên tuyển dụng ({teamMembers.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tất cả HR trong công ty có thể cùng đăng tin tuyển dụng và quản lý ứng viên
                </p>
              </div>

              {/* Leave Company button: ENABLED ONLY FOR HR MEMBERS (DISABLED/HIDDEN FOR LEAD HR) */}
              {!isCreator ? (
                <button
                  type="button"
                  onClick={handleLeaveCompany}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/50 px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100 transition dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-400 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Rời công ty</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 text-xs text-slate-400 italic">
                  <Crown className="h-3.5 w-3.5 text-amber-500" />
                  <span>HR Trưởng (Không thể rời công ty)</span>
                </div>
              )}
            </div>

            {isLoadingTeam ? (
              <div className="py-12 text-center">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
                <p className="mt-2 text-xs text-slate-400">Đang tải danh sách thành viên...</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {teamMembers.map((member) => {
                  const isCurrentUser = member._id === user?._id;
                  const memberIsLead = member.isLead || member.hrRole === 'LEAD';

                  return (
                    <div
                      key={member._id}
                      className="flex items-center justify-between py-4 gap-4"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="relative h-11 w-11 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-sm shrink-0 overflow-hidden border border-primary/20">
                          {member.avatar ? (
                            <img src={member.avatar} alt={member.name} className="h-full w-full object-cover" />
                          ) : (
                            (member.name?.[0] || 'U').toUpperCase()
                          )}
                          {memberIsLead && (
                            <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-amber-500 ring-2 ring-white flex items-center justify-center text-[8px] text-white">
                              ★
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                              {member.name}
                            </h4>
                            {isCurrentUser && (
                              <span className="rounded-full bg-blue-100 px-2 py-0.2 text-[10px] font-extrabold text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                                Bạn
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                memberIsLead
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300/40'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {memberIsLead ? (
                                <Crown className="h-3 w-3" />
                              ) : (
                                <UserRound className="h-3 w-3" />
                              )}
                              <span>{memberIsLead ? 'HR Trưởng' : 'HR Thành viên'}</span>
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {member.email} &bull; Gia nhập: {formatDate(member.createdAt)}
                          </p>
                        </div>
                      </div>

                      {/* Lead HR actions on OTHER members */}
                      {isCreator && !isCurrentUser && !memberIsLead && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setTransferTarget(member)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100 transition dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-300 cursor-pointer"
                            title="Chuyển quyền HR Trưởng cho thành viên này"
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Chuyển quyền Trưởng</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveHr(member._id, member.name)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 transition dark:border-rose-900/40 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="Xóa HR này khỏi công ty"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Xóa khỏi công ty</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Transfer Lead Confirmation Modal */}
      {transferTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => !isTransferringLead && setTransferTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-3 mb-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <Crown className="h-5 w-5" />
              </span>
              <div>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Chuyển quyền HR Trưởng
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Nhường quyền quản trị đội ngũ HR cho thành viên khác
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Bạn chắc chắn muốn chuyển quyền <strong>HR Trưởng</strong> cho{' '}
              <strong>{transferTarget.name}</strong> ({transferTarget.email})? Sau khi xác nhận, bạn sẽ chuyển thành <strong>HR Thành viên</strong> và có thể rời công ty nếu cần.
            </p>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={isTransferringLead}
                onClick={() => setTransferTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isTransferringLead}
                onClick={() => void handleConfirmTransferLead()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-amber-700 transition cursor-pointer disabled:opacity-60"
              >
                {isTransferringLead ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Đang chuyển quyền...</span>
                  </>
                ) : (
                  <>
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>Xác nhận chuyển quyền</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
