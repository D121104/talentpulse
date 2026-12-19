import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
  X as CloseIcon,
  Crown,
  Sparkles,
  ShieldCheck,
  ArrowRight,
  Bot,
  FileCheck2,
  MapPin,
  TrendingUp,
} from 'lucide-react';
import { paymentApi } from '../../lib/paymentApi';
import type { AdminPackageItem } from '../../lib/adminApi';

export type BillingCycle = 'monthly' | 'semi_annual' | 'annual';
export type PlanAudience = 'candidate' | 'hr';

interface PremiumPricingTableProps {
  audience: PlanAudience;
  currentPlan?: string;
  isUserPremium?: boolean;
  onSelectPlan: (planInfo: {
    packageId?: string;
    planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
    billingCycle: BillingCycle;
    price: number;
    originalPrice: number;
    title: string;
  }) => void;
}

const DEFAULT_PRICING_DATA = {
  candidate: {
    monthly: {
      price: 49000,
      original: 49000,
      chatbotDailyLimit: null as number | null,
      weeklyApplicantLimit: 'Không giới hạn',
    },
    semi_annual: {
      price: 249000,
      original: 294000,
      chatbotDailyLimit: null as number | null,
      weeklyApplicantLimit: 'Không giới hạn',
    },
    annual: {
      price: 399000,
      original: 588000,
      chatbotDailyLimit: null as number | null,
      weeklyApplicantLimit: 'Không giới hạn',
    },
  },
  hr: {
    monthly: {
      price: 299000,
      original: 299000,
      hotJobLimit: 3,
      candidateSearchLimit: 50,
    },
    semi_annual: {
      price: 1490000,
      original: 1794000,
      hotJobLimit: 5,
      candidateSearchLimit: 100,
    },
    annual: {
      price: 2390000,
      original: 3588000,
      hotJobLimit: 10,
      candidateSearchLimit: 999999,
    },
  },
};

function getPeriodText(cycle: BillingCycle, totalPrice: number): string {
  if (cycle === 'monthly') return '/ tháng';
  if (cycle === 'semi_annual') {
    return `/ 6 tháng (${Math.round(totalPrice / 6).toLocaleString('vi-VN')}đ/tháng)`;
  }
  return `/ 1 năm (${Math.round(totalPrice / 12).toLocaleString('vi-VN')}đ/tháng)`;
}

function getCycleLabel(cycle: BillingCycle): string {
  if (cycle === 'monthly') return '1 Tháng';
  if (cycle === 'semi_annual') return '6 Tháng';
  return '1 Năm';
}

export const PremiumPricingTable: React.FC<PremiumPricingTableProps> = ({
  audience,
  isUserPremium = false,
  onSelectPlan,
}) => {
  const { t } = useTranslation();
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [packages, setPackages] = useState<AdminPackageItem[]>([]);

  useEffect(() => {
    let mounted = true;
    paymentApi
      .getPublicPackages()
      .then((data) => {
        if (mounted && Array.isArray(data) && data.length > 0) {
          setPackages(data);
        }
      })
      .catch((err) => {
        console.warn(
          'Could not fetch dynamic packages, using fallback defaults',
          err,
        );
      });
    return () => {
      mounted = false;
    };
  }, []);

  const isCandidate = audience === 'candidate';
  const freePackage = packages.find(
    (pkg) => pkg.code === 'FREE_DEFAULT' && pkg.planType === 'FREE',
  );

  const formatChatbotLimit = (limit: number | null | undefined) => {
    if (limit === null) return t('pricingChatbot.unlimited');
    if (limit === undefined) return t('pricingChatbot.unavailable');
    if (limit === 0) return t('pricingChatbot.disabled');
    return t('pricingChatbot.daily', { count: limit });
  };

  const freeChatbotDailyLimit =
    freePackage?.chatbotDailyLimit !== undefined
      ? freePackage.chatbotDailyLimit
      : 10;
  const freeChatbotLimitText = formatChatbotLimit(freeChatbotDailyLimit);

  const dynamicCandPkg = packages.find(
    (p) => p.planType === 'CANDIDATE_PREMIUM' && p.billingCycle === billingCycle,
  );
  const dynamicHrPkg = packages.find(
    (p) => p.planType === 'HR_PREMIUM' && p.billingCycle === billingCycle,
  );

  // Candidate resolved metrics (DB values with grounded defaults matching migrations)
  const candFallback = DEFAULT_PRICING_DATA.candidate[billingCycle];
  const candPrice = dynamicCandPkg ? dynamicCandPkg.price : candFallback.price;
  const candOriginal = dynamicCandPkg
    ? (dynamicCandPkg.originalPrice ?? candPrice)
    : candFallback.original;
  const candDiscount =
    candOriginal > candPrice
      ? `Tiết kiệm ${Math.round((1 - candPrice / candOriginal) * 100)}%`
      : '';
  const candChatbotDailyLimit =
    dynamicCandPkg !== undefined
      ? dynamicCandPkg.chatbotDailyLimit
      : candFallback.chatbotDailyLimit;
  const candChatbotLimitText = formatChatbotLimit(candChatbotDailyLimit);
  const candWeeklyApplicantText = candFallback.weeklyApplicantLimit;

  // HR resolved metrics
  const hrFallback = DEFAULT_PRICING_DATA.hr[billingCycle];
  const hrPrice = dynamicHrPkg ? dynamicHrPkg.price : hrFallback.price;
  const hrOriginal = dynamicHrPkg
    ? (dynamicHrPkg.originalPrice ?? hrPrice)
    : hrFallback.original;
  const hrDiscount =
    hrOriginal > hrPrice
      ? `Tiết kiệm ${Math.round((1 - hrPrice / hrOriginal) * 100)}%`
      : '';
  const hrHotJobLimit =
    typeof dynamicHrPkg?.hotJobLimit === 'number'
      ? dynamicHrPkg.hotJobLimit
      : hrFallback.hotJobLimit;
  const hrSearchLimit =
    typeof dynamicHrPkg?.candidateSearchLimit === 'number'
      ? dynamicHrPkg.candidateSearchLimit
      : hrFallback.candidateSearchLimit;
  const hrSearchLimitText =
    hrSearchLimit >= 999999
      ? 'Không giới hạn/ngày'
      : `${hrSearchLimit} lượt/ngày`;

  const getCycleDiscount = (cycle: BillingCycle): number => {
    const targetPlan = isCandidate ? 'CANDIDATE_PREMIUM' : 'HR_PREMIUM';
    const pkg = packages.find(
      (p) => p.planType === targetPlan && p.billingCycle === cycle,
    );
    if (pkg && pkg.originalPrice && pkg.originalPrice > pkg.price) {
      return Math.round((1 - pkg.price / pkg.originalPrice) * 100);
    }
    const fallback = isCandidate
      ? DEFAULT_PRICING_DATA.candidate[cycle]
      : DEFAULT_PRICING_DATA.hr[cycle];
    if (fallback.original > fallback.price) {
      return Math.round((1 - fallback.price / fallback.original) * 100);
    }
    return 0;
  };

  const semiAnnualDiscount = getCycleDiscount('semi_annual');
  const annualDiscount = getCycleDiscount('annual');

  // Strictly real, backend-enforced feature matrix
  const candidateMatrix = [
    {
      category: '1. Hồ sơ & CV trực tuyến',
      features: [
        {
          name: 'Thời hạn hiệu lực',
          free: 'Vĩnh viễn',
          verified: 'Vĩnh viễn',
          premium: getCycleLabel(billingCycle),
        },
        {
          name: 'Số lượng CV trực tuyến tối đa',
          free: '3 CV',
          verified: '6 CV',
          premium: 'Không giới hạn',
        },
        {
          name: 'Mẫu CV Cao Cấp (Executive 2 cột)',
          free: false,
          verified: false,
          premium: true,
        },
        {
          name: 'Xuất file CV PDF không gắn watermark',
          free: false,
          verified: false,
          premium: true,
        },
      ],
    },
    {
      category: '2. Hiển thị hồ sơ & Tìm việc',
      features: [
        {
          name: 'Huy hiệu nhận diện tài khoản',
          free: false,
          verified: 'Đã xác thực',
          premium: 'Candidate Premium',
        },
        {
          name: 'Đẩy Top hồ sơ lên danh sách tìm kiếm NTD',
          free: false,
          verified: '1 lần/tháng (24h)',
          premium: '1 lần/ngày (24h)',
        },
        {
          name: 'Tìm việc quanh đây theo bản đồ GPS (1–200 km)',
          free: false,
          verified: false,
          premium: true,
        },
      ],
    },
    {
      category: '3. AI Career Assistant & Dữ liệu ứng tuyển',
      features: [
        {
          name: `${t('pricingChatbot.name')} (Chatbot hỏi đáp)`,
          free: `${freeChatbotLimitText} (reset 00:00 UTC+7)`,
          verified: `${freeChatbotLimitText} (reset 00:00 UTC+7)`,
          premium: candChatbotLimitText,
        },
        {
          name: 'Xem số lượng người đã ứng tuyển vào việc làm',
          free: false,
          verified: false,
          premium: candWeeklyApplicantText,
        },
      ],
    },
  ];

  const hrMatrix = [
    {
      category: '1. Đăng tin tuyển dụng & Độ nổi bật',
      features: [
        {
          name: 'Số tin tuyển dụng đang hoạt động cùng lúc',
          free: 'Tối đa 6 tin',
          verified: 'Tối đa 6 tin',
          premium: 'Không giới hạn',
        },
        {
          name: 'Đẩy HOT tin tuyển dụng (hiệu lực 24 giờ)',
          free: '1 lượt/tháng',
          verified: '1 lượt/tháng',
          premium: `${hrHotJobLimit} tin HOT cùng lúc`,
        },
        {
          name: 'Xác minh doanh nghiệp (GPKD / MST)',
          free: false,
          verified: true,
          premium: true,
        },
      ],
    },
    {
      category: '2. Tìm kiếm & Mở khóa hồ sơ ứng viên',
      features: [
        {
          name: 'Tìm kiếm kho CV ứng viên',
          free: 'Từ khóa cơ bản',
          verified: 'Từ khóa cơ bản',
          premium: 'Bộ lọc nâng cao (kỹ năng, học vấn, kinh nghiệm, lương)',
        },
        {
          name: 'Mở khóa liên hệ & tải CV ứng viên (theo ngày UTC+7)',
          free: '5 lượt/ngày',
          verified: '5 lượt/ngày',
          premium: hrSearchLimitText,
        },
      ],
    },
    {
      category: '3. AI Sàng lọc & Thanh toán doanh nghiệp',
      features: [
        {
          name: 'Xếp hạng điểm phù hợp CV & Xuất CSV ứng viên',
          free: true,
          verified: true,
          premium: true,
        },
        {
          name: 'Xem phân tích chi tiết AI (kỹ năng khớp, còn thiếu, nhận xét)',
          free: false,
          verified: false,
          premium: true,
        },
        {
          name: 'Yêu cầu gửi hóa đơn VAT qua email khi thanh toán gói',
          free: false,
          verified: false,
          premium: true,
        },
      ],
    },
  ];

  const activeMatrix = isCandidate ? candidateMatrix : hrMatrix;
  const activePrice = isCandidate ? candPrice : hrPrice;
  const activeOriginal = isCandidate ? candOriginal : hrOriginal;
  const activeDiscount = isCandidate ? candDiscount : hrDiscount;
  const activePeriodText = getPeriodText(billingCycle, activePrice);

  const handleSelectPremium = () => {
    if (isCandidate) {
      onSelectPlan({
        planType: 'CANDIDATE_PREMIUM',
        packageId: dynamicCandPkg?._id,
        billingCycle,
        price: candPrice,
        originalPrice: candOriginal,
        title:
          dynamicCandPkg?.name ||
          `Candidate Premium (${getCycleLabel(billingCycle)})`,
      });
    } else {
      onSelectPlan({
        planType: 'HR_PREMIUM',
        packageId: dynamicHrPkg?._id,
        billingCycle,
        price: hrPrice,
        originalPrice: hrOriginal,
        title:
          dynamicHrPkg?.name || `HR Premium (${getCycleLabel(billingCycle)})`,
      });
    }
  };

  return (
    <div className="space-y-12">
      {/* 1. Billing Cycle Segmented Switcher */}
      <div className="flex flex-col items-center justify-center gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Chọn chu kỳ sử dụng
        </span>
        <div
          role="tablist"
          aria-label="Chu kỳ thanh toán"
          className="inline-flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/90 p-1.5 shadow-inner dark:border-slate-700/80 dark:bg-slate-800/90"
        >
          <button
            type="button"
            role="tab"
            aria-selected={billingCycle === 'monthly'}
            onClick={() => setBillingCycle('monthly')}
            className={`rounded-xl px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
              billingCycle === 'monthly'
                ? 'bg-white text-primary shadow-sm dark:bg-slate-900 dark:text-primary-light'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            1 Tháng
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={billingCycle === 'semi_annual'}
            onClick={() => setBillingCycle('semi_annual')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
              billingCycle === 'semi_annual'
                ? 'bg-white text-primary shadow-sm dark:bg-slate-900 dark:text-primary-light'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <span>6 Tháng</span>
            {semiAnnualDiscount > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                -{semiAnnualDiscount}%
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={billingCycle === 'annual'}
            onClick={() => setBillingCycle('annual')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 sm:px-6 py-2.5 text-xs sm:text-sm font-bold transition-all duration-200 cursor-pointer active:scale-95 ${
              billingCycle === 'annual'
                ? 'bg-primary text-white shadow-md shadow-primary/25'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <span>1 Năm</span>
            {annualDiscount > 0 && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                  billingCycle === 'annual'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-amber-400/20 text-amber-700 dark:text-amber-300'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Tiết kiệm {annualDiscount}%
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 2. Three-Tier Plan Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 max-w-6xl mx-auto items-stretch">
        {/* Card 1: Miễn phí / Cơ bản */}
        <div className="relative flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-7 shadow-xs transition-all duration-200 hover:border-slate-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/80">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {isCandidate ? 'Thường' : 'HR Tiêu chuẩn'}
              </h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                Cơ bản
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed min-h-[36px]">
              {isCandidate
                ? 'Tạo CV tiêu chuẩn, ứng tuyển việc làm và dùng AI Career Assistant giới hạn mỗi ngày.'
                : 'Đăng tuyển và quản lý tối đa 6 tin đang hoạt động cùng lúc.'}
            </p>

            <div className="my-5 border-y border-slate-100 py-4 dark:border-slate-800/80">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-slate-900 dark:text-white">
                  0 đ
                </span>
                <span className="text-xs text-slate-400">/ vĩnh viễn</span>
              </div>
            </div>

            <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              {isCandidate ? (
                <>
                  <li className="flex items-start gap-2.5">
                    <Bot className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" />
                    <span>
                      {t('pricingChatbot.name')}:{' '}
                      <strong>{freeChatbotLimitText}</strong>
                      {typeof freeChatbotDailyLimit === 'number' &&
                        freeChatbotDailyLimit > 0 && (
                          <span className="text-slate-400"> (reset mỗi ngày UTC+7)</span>
                        )}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Tạo tối đa 3 CV trực tuyến (mẫu Tiêu chuẩn ATS)</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Xuất CV PDF (có gắn watermark hệ thống)</span>
                  </li>
                  <li className="flex items-start gap-2.5 text-slate-400">
                    <CloseIcon className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                    <span>Chưa hỗ trợ đẩy Top hồ sơ và bản đồ GPS</span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Tối đa 6 tin tuyển dụng đang hoạt động cùng lúc</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Đẩy HOT tin tuyển dụng 1 lượt/tháng (24 giờ)</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Mở khóa 5 CV ứng viên/ngày & xếp hạng điểm AI</span>
                  </li>
                  <li className="flex items-start gap-2.5 text-slate-400">
                    <CloseIcon className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                    <span>Chưa mở khóa bộ lọc nâng cao & phân tích AI chi tiết</span>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div className="mt-8 pt-2">
            <button
              type="button"
              disabled
              className="w-full rounded-2xl border border-slate-200 bg-slate-100 py-3 text-xs font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 cursor-not-allowed"
            >
              Gói mặc định
            </button>
          </div>
        </div>

        {/* Card 2: Đã Xác Thực */}
        <div className="relative flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-7 shadow-xs transition-all duration-200 hover:border-primary/40 hover:shadow-md dark:border-slate-800 dark:bg-slate-900/80">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                {isCandidate ? 'Đã xác thực' : 'Doanh nghiệp xác minh'}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-primary dark:bg-blue-950/50 dark:text-primary-light">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Xác thực</span>
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed min-h-[36px]">
              {isCandidate
                ? 'Xác thực email để nâng hạn mức lưu trữ CV và mở khóa lượt đẩy Top định kỳ hàng tháng.'
                : 'Hoàn tất xác minh hồ sơ doanh nghiệp (GPKD / MST) để hiển thị huy hiệu tin cậy.'}
            </p>

            <div className="my-5 border-y border-slate-100 py-4 dark:border-slate-800/80">
              <div className="flex items-baseline gap-1.5">
                <span className="text-3xl font-black text-slate-900 dark:text-white">
                  0 đ
                </span>
                <span className="text-xs text-slate-400">/ miễn phí sau xác thực</span>
              </div>
            </div>

            <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
              {isCandidate ? (
                <>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Huy hiệu tài khoản đã xác thực</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Tạo tối đa 6 CV trực tuyến (gấp 2 lần bản Thường)</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Đẩy Top hồ sơ 1 lần/tháng (hiệu lực 24 giờ)</span>
                  </li>
                  <li className="flex items-start gap-2.5 text-slate-400">
                    <CloseIcon className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                    <span>{t('pricingChatbot.name')}: {freeChatbotLimitText}</span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Huy hiệu Công ty đã xác minh trên tin tuyển dụng</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span>Giữ nguyên hạn mức 6 tin đang mở & 5 lượt CV/ngày</span>
                  </li>
                  <li className="flex items-start gap-2.5 text-slate-400">
                    <CloseIcon className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0 mt-0.5" />
                    <span>Chưa mở khóa phân tích AI chi tiết & tin HOT nhiều vị trí</span>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div className="mt-8 pt-2">
            <button
              type="button"
              disabled
              className="w-full rounded-2xl border border-primary/25 bg-primary/5 py-3 text-xs font-bold text-primary dark:border-primary/40 dark:bg-primary/10 dark:text-primary-light cursor-not-allowed"
            >
              Miễn phí khi xác thực
            </button>
          </div>
        </div>

        {/* Card 3: Candidate / HR Premium */}
        <div className="relative flex flex-col justify-between rounded-3xl border-2 border-primary bg-gradient-to-b from-primary/5 via-white to-primary/10 p-7 shadow-xl shadow-primary/15 dark:from-primary/20 dark:via-slate-900 dark:to-primary/10 dark:border-primary-light">
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full bg-gradient-to-r from-primary to-primary-dark px-4 py-1 text-[11px] font-black text-white shadow-md shadow-primary/30 whitespace-nowrap">
            <Crown className="h-3.5 w-3.5 text-amber-300" />
            <span>
              {billingCycle === 'annual'
                ? 'PHỔ BIẾN NHẤT'
                : isCandidate
                ? 'CANDIDATE PREMIUM'
                : 'HR PREMIUM'}
            </span>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-3 mt-1">
              <h3 className="text-xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-500 shrink-0" />
                <span>{isCandidate ? 'Candidate Premium' : 'HR Premium'}</span>
              </h3>
              <span className="rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[11px] font-black">
                {getCycleLabel(billingCycle)}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed min-h-[36px]">
              {isCandidate
                ? 'Mở khóa mẫu CV Cao Cấp, PDF không watermark, đẩy Top mỗi ngày, bản đồ GPS và quota AI mở rộng.'
                : 'Đăng tin không giới hạn, đẩy HOT nhiều tin cùng lúc, bộ lọc CV nâng cao và phân tích AI chi tiết.'}
            </p>

            {/* Price section */}
            <div className="my-5 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-4 dark:border-primary/30 dark:bg-primary/10">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-3xl sm:text-4xl font-black text-primary dark:text-primary-light tracking-tight">
                  {activePrice.toLocaleString('vi-VN')} đ
                </span>
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {activePeriodText}
                </span>
              </div>
              {activeOriginal > activePrice && (
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-xs text-slate-400 line-through">
                    {activeOriginal.toLocaleString('vi-VN')} đ
                  </span>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                    {activeDiscount}
                  </span>
                </div>
              )}
            </div>

            {/* Real Package Quota Highlight */}
            <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-primary/20 bg-white/80 px-3.5 py-2.5 text-xs text-slate-700 shadow-2xs dark:border-primary/30 dark:bg-slate-900/70 dark:text-slate-200">
              <Bot className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <span>
                {isCandidate ? (
                  <>
                    {t('pricingChatbot.name')}:{' '}
                    <strong className="text-primary dark:text-primary-light">
                      {candChatbotLimitText}
                    </strong>
                    {typeof candChatbotDailyLimit === 'number' &&
                      candChatbotDailyLimit > 0 && (
                        <span className="text-slate-500 dark:text-slate-400">
                          {' '}
                          (làm mới lúc 00:00 UTC+7)
                        </span>
                      )}
                  </>
                ) : (
                  <>
                    Mở khóa CV ứng viên:{' '}
                    <strong className="text-primary dark:text-primary-light">
                      {hrSearchLimitText}
                    </strong>{' '}
                    &bull; Đẩy HOT cùng lúc:{' '}
                    <strong className="text-primary dark:text-primary-light">
                      {hrHotJobLimit} tin
                    </strong>
                  </>
                )}
              </span>
            </div>

            {/* Verified Real Features */}
            <ul className="space-y-3 text-xs text-slate-700 dark:text-slate-200 font-medium">
              {isCandidate ? (
                <>
                  <li className="flex items-start gap-2.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shrink-0">
                      <TrendingUp className="h-3 w-3" />
                    </div>
                    <span>
                      <strong>Đẩy Top hồ sơ 1 lần/ngày</strong> (giữ ưu tiên 24 giờ) &amp; huy hiệu Premium
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shrink-0">
                      <FileCheck2 className="h-3 w-3" />
                    </div>
                    <span>
                      Tạo <strong>không giới hạn CV</strong>, dùng mẫu Cao Cấp 2 cột &amp; xuất PDF không watermark
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shrink-0">
                      <MapPin className="h-3 w-3" />
                    </div>
                    <span>
                      <strong>Tìm việc theo bản đồ GPS</strong> &amp; xem số người đã ứng tuyển ({candWeeklyApplicantText})
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shrink-0">
                      <Check className="h-3.5 w-3.5" />
                    </div>
                    <span>
                      <strong>Đăng tin tuyển dụng không giới hạn</strong> (gỡ trần 6 tin đang hoạt động)
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shrink-0">
                      <Check className="h-3.5 w-3.5" />
                    </div>
                    <span>
                      <strong>Bộ lọc tìm kiếm CV nâng cao</strong> &amp; xem phân tích AI chi tiết từng ứng viên
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white shrink-0">
                      <Check className="h-3.5 w-3.5" />
                    </div>
                    <span>Hỗ trợ điền thông tin xuất hóa đơn VAT khi thanh toán</span>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div className="mt-8 pt-2">
            <button
              type="button"
              onClick={handleSelectPremium}
              className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-primary to-primary-dark hover:from-primary-dark hover:to-primary py-3.5 text-sm font-extrabold text-white shadow-lg shadow-primary/30 transition-all duration-200 hover:scale-[1.01] active:scale-95 cursor-pointer"
            >
              <span>{isUserPremium ? 'Gia hạn gói Premium' : 'Nâng cấp ngay'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Feature Comparison Matrix (Verified System Capabilities Only) */}
      <div className="rounded-3xl border border-slate-200/90 bg-white overflow-hidden shadow-xs dark:border-slate-800 dark:bg-slate-900/90 max-w-6xl mx-auto">
        <div className="p-6 sm:p-8 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-primary dark:text-primary-light">
                Đối chiếu quyền lợi thực tế trên hệ thống
              </span>
              <h3 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                So sánh chi tiết theo cấp tài khoản
              </h3>
            </div>
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Chu kỳ đang xem: <strong className="text-slate-800 dark:text-slate-200">{getCycleLabel(billingCycle)}</strong>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/90 dark:border-slate-800 dark:bg-slate-800/60 text-xs font-extrabold text-slate-700 dark:text-slate-200">
                <th className="py-4 px-6 w-[40%]">Quyền lợi &amp; Hạn mức</th>
                <th className="py-4 px-4 text-center w-[20%]">
                  <div className="font-bold text-slate-700 dark:text-slate-300">
                    {isCandidate ? 'Thường' : 'HR Tiêu chuẩn'}
                  </div>
                  <div className="text-[11px] font-normal text-slate-500">Miễn phí</div>
                </th>
                <th className="py-4 px-4 text-center w-[20%]">
                  <div className="font-bold text-slate-700 dark:text-slate-300">
                    {isCandidate ? 'Đã xác thực' : 'DN Xác minh'}
                  </div>
                  <div className="text-[11px] font-normal text-slate-500">Miễn phí</div>
                </th>
                <th className="py-4 px-4 text-center w-[20%] bg-primary/10 dark:bg-primary/20 border-l border-r border-primary/20">
                  <div className="flex items-center justify-center gap-1 text-primary dark:text-primary-light font-black">
                    <Crown className="h-3.5 w-3.5 text-amber-500" />
                    <span>{isCandidate ? 'Candidate Premium' : 'HR Premium'}</span>
                  </div>
                  <div className="text-[11px] font-extrabold text-primary dark:text-primary-light mt-0.5">
                    {activePrice.toLocaleString('vi-VN')} đ
                  </div>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs sm:text-sm">
              {activeMatrix.map((cat, catIdx) => (
                <React.Fragment key={catIdx}>
                  <tr className="bg-slate-100/70 dark:bg-slate-800/80 font-extrabold text-slate-900 dark:text-white">
                    <td
                      colSpan={4}
                      className="py-3 px-6 text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300"
                    >
                      {cat.category}
                    </td>
                  </tr>

                  {cat.features.map((feat, featIdx) => (
                    <tr
                      key={featIdx}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="py-3.5 px-6 font-medium text-slate-800 dark:text-slate-200">
                        {feat.name}
                      </td>

                      <td className="py-3.5 px-4 text-center text-slate-600 dark:text-slate-400">
                        {typeof feat.free === 'boolean' ? (
                          feat.free ? (
                            <Check className="h-4 w-4 text-emerald-500 mx-auto" />
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">&mdash;</span>
                          )
                        ) : (
                          feat.free
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center text-slate-600 dark:text-slate-400">
                        {typeof feat.verified === 'boolean' ? (
                          feat.verified ? (
                            <Check className="h-4 w-4 text-emerald-500 mx-auto" />
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">&mdash;</span>
                          )
                        ) : (
                          feat.verified
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-center font-bold text-primary dark:text-primary-light bg-primary/5 dark:bg-primary/15 border-l border-r border-primary/20">
                        {typeof feat.premium === 'boolean' ? (
                          feat.premium ? (
                            <div className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-white mx-auto">
                              <Check className="h-3.5 w-3.5" />
                            </div>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">&mdash;</span>
                          )
                        ) : (
                          <span className="font-extrabold text-primary dark:text-primary-light">
                            {feat.premium}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </React.Fragment>
              ))}

              <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700">
                <td className="py-4 px-6 font-bold text-slate-700 dark:text-slate-300">
                  Đăng ký theo chu kỳ đã chọn
                </td>
                <td className="py-4 px-4 text-center">
                  <span className="text-xs font-semibold text-slate-400">Miễn phí</span>
                </td>
                <td className="py-4 px-4 text-center">
                  <span className="text-xs font-semibold text-primary/80 dark:text-primary-light">
                    Miễn phí xác thực
                  </span>
                </td>
                <td className="py-4 px-4 text-center bg-primary/10 dark:bg-primary/20 border-l border-r border-primary/20">
                  <button
                    type="button"
                    onClick={handleSelectPremium}
                    className="rounded-xl bg-primary hover:bg-primary-dark px-5 py-2.5 text-xs font-black text-white shadow-md shadow-primary/30 transition-all active:scale-95 cursor-pointer"
                  >
                    {isUserPremium ? 'Gia hạn gói' : 'Nâng cấp ngay'}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
