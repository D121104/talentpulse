import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Header from '../../components/layout/Header';
import Footer from '../../components/layout/Footer';
import { PremiumPricingTable } from '../../components/premium/PremiumPricingTable';
import { PremiumCheckoutModal } from '../../components/premium/PremiumCheckoutModal';
import {
  PaymentWaitingModal,
  WaitingPaymentInfo,
} from '../../components/premium/PaymentWaitingModal';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  Bot,
  ChevronDown,
  Crown,
  FileCheck2,
  MapPin,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';

export default function PremiumPage() {
  const { user, accessToken } = useAuth();
  const { info: toastInfo } = useToast();
  const navigate = useNavigate();
  const [selectedPlanInfo, setSelectedPlanInfo] = useState<any | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [waitingPayment, setWaitingPayment] = useState<WaitingPaymentInfo | null>(
    null,
  );
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  // HR users use their dedicated dashboard tab
  if (user?.role === 'HR') {
    return <Navigate to="/dashboard?tab=premium" replace />;
  }

  const faqs = [
    {
      q: 'Hạn mức AI Career Assistant giữa gói Thường và Candidate Premium khác nhau thế nào?',
      a: 'Tài khoản Thường hoặc Đã xác thực có tối đa 10 tin nhắn/ngày và tự làm mới sang ngày mới lúc 00:00 (UTC+7). Tài khoản Candidate Premium được sử dụng AI Career Assistant không giới hạn số tin nhắn trong suốt thời hạn gói (trừ khi Admin cấu hình giới hạn riêng cho gói).',
    },
    {
      q: 'Tạo CV và xuất PDF trên bản Premium có gì khác biệt?',
      a: 'Bạn không bị giới hạn 3 CV (Thường) hay 6 CV (Đã xác thực), được dùng mẫu CV Cao Cấp (bố cục 2 cột) và có thể tải file PDF không gắn watermark TalentPulse.',
    },
    {
      q: 'Đẩy Top hồ sơ, tìm việc theo bản đồ và xem cạnh tranh hoạt động ra sao?',
      a: 'Candidate Premium cho phép đẩy Top hồ sơ 1 lần/ngày (giữ ưu tiên 24 giờ thay vì 1 lần/tháng), tìm việc theo bán kính GPS từ 1 đến 200 km và xem số lượng người đã ứng tuyển không giới hạn.',
    },
    {
      q: 'Thanh toán qua cổng nào và kích hoạt trong bao lâu?',
      a: 'Thanh toán thực hiện trực tiếp qua cổng PayOS bằng mã VietQR ngân hàng 24/7. Gói được kích hoạt tự động ngay khi webhook xác nhận giao dịch thành công, và bạn có thể yêu cầu xuất hóa đơn VAT điện tử gửi về email ngay bước thanh toán.',
    },
  ];

  const handleSelectPlan = (planInfo: any) => {
    if (!user || !accessToken) {
      toastInfo('Vui lòng đăng nhập tài khoản trước khi đăng ký gói Premium.');
      navigate('/login?redirect=/premium');
      return;
    }
    setSelectedPlanInfo(planInfo);
    setIsCheckoutOpen(true);
  };

  const formattedExpiry = user?.premiumExpiresAt
    ? new Date(user.premiumExpiresAt).toLocaleDateString('vi-VN')
    : null;

  return (
    <div className="flex min-h-dvh flex-col bg-slate-50/50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100">
      <Header />

      <main className="flex-1 pt-24 pb-20">
        {/* 1. Hero Section */}
        <section className="relative overflow-hidden pt-6 pb-12 text-center">
          <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-[640px] rounded-full bg-primary/10 dark:bg-primary/20 blur-3xl" />

          <div className="relative mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-white/80 backdrop-blur-xs px-4 py-1.5 text-xs font-extrabold text-primary shadow-xs dark:border-primary/30 dark:bg-slate-900/80 dark:text-primary-light">
              <Crown className="h-4 w-4 text-amber-500" />
              <span>CANDIDATE PREMIUM</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 dark:text-white leading-[1.15]">
              Công cụ tìm việc và tối ưu CV{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-blue-600 dark:from-primary-light dark:to-cyan-400">
                cho ứng viên chủ động
              </span>
            </h1>

            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
              Nhắn tin AI Career Assistant không giới hạn trong thời hạn gói, lưu trữ không giới hạn CV, đẩy Top hồ sơ mỗi ngày và tra cứu mức độ cạnh tranh việc làm theo đúng quyền lợi tài khoản.
            </p>

            {user?.isPremium && (
              <div className="inline-flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-bold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Tài khoản của bạn đang kích hoạt gói Candidate Premium
                  {formattedExpiry ? ` (hiệu lực đến ${formattedExpiry})` : ''}
                </span>
              </div>
            )}
          </div>
        </section>

        {/* 2. Pricing Cards & Verified Comparison Table */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <PremiumPricingTable
            audience="candidate"
            currentPlan={user?.premiumPlan}
            isUserPremium={user?.isPremium}
            onSelectPlan={handleSelectPlan}
          />
        </section>

        {/* 3. Real System Highlights (Bento 2x2 Grid) */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 mt-16 sm:mt-20">
          <div className="text-center mb-10 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary dark:text-primary-light">
              Quyền lợi được kích hoạt
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              Chi tiết tính năng khi nâng cấp gói
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/90 shadow-xs space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
                <TrendingUp className="h-5 w-5" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Đẩy Top hồ sơ 1 lần mỗi ngày
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Tài khoản đã xác thực được đẩy Top 1 lần/tháng, trong khi Candidate Premium được đẩy Top 1 lần/ngày (hiệu lực 24 giờ mỗi lượt) để ưu tiên vị trí trong kết quả tìm kiếm CV của nhà tuyển dụng.
              </p>
            </div>

            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/90 shadow-xs space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
                <FileCheck2 className="h-5 w-5" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Không giới hạn CV &amp; xuất PDF không watermark
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Gỡ giới hạn 3 CV (Thường) và 6 CV (Đã xác thực), sử dụng đầy đủ các mẫu CV trên hệ thống gồm mẫu Executive 2 cột và xuất file PDF không chèn watermark.
              </p>
            </div>

            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/90 shadow-xs space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
                <MapPin className="h-5 w-5" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Bản đồ việc làm GPS &amp; thống kê người ứng tuyển
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Quét việc làm gần bạn theo bán kính 1–200 km và xem số lượng ứng viên đã nộp hồ sơ không giới hạn cho mọi gói Candidate Premium.
              </p>
            </div>

            <div className="rounded-3xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-slate-900/90 shadow-xs space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary dark:bg-primary/20 dark:text-primary-light">
                <Bot className="h-5 w-5" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                AI Career Assistant không giới hạn lượt hỏi đáp
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Tài khoản Thường bị giới hạn 10 tin nhắn/ngày (làm mới lúc 00:00 UTC+7). Candidate Premium bỏ giới hạn lượt nhắn tin mỗi ngày khi hỏi đáp nghề nghiệp, phân tích CV và so sánh độ khớp công việc.
              </p>
            </div>
          </div>
        </section>

        {/* 4. FAQ Accordion */}
        <section className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 mt-16 sm:mt-20">
          <div className="text-center mb-8 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary dark:text-primary-light">
              Giải đáp thắc mắc
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              Câu hỏi thường gặp
            </h2>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-slate-900 transition-all"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between p-5 text-left text-sm sm:text-base font-bold text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`h-5 w-5 text-slate-400 transition-transform duration-200 shrink-0 ml-3 ${
                        isOpen ? 'rotate-180 text-primary' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 pt-2 text-xs sm:text-sm text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. PayOS Payment Security Strip */}
        <section className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 mt-14">
          <div className="rounded-3xl border border-primary/20 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-5 dark:border-primary/30 dark:from-primary/20 dark:via-primary/10">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary text-white shrink-0 shadow-lg shadow-primary/25">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <div className="space-y-1 text-center sm:text-left">
              <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Thanh toán minh bạch qua PayOS VietQR
              </h4>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Giao dịch được xử lý qua cổng thanh toán PayOS, tự động kích hoạt quyền lợi ngay sau khi ngân hàng xác nhận và lưu đầy đủ chứng từ tại mục Lịch sử thanh toán.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Checkout Modal */}
      <PremiumCheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => setIsCheckoutOpen(false)}
        planInfo={selectedPlanInfo}
        userEmail={user?.email}
        userName={user?.name}
        onPaymentCreated={(info) => {
          setWaitingPayment(info);
        }}
      />

      {/* Waiting for Payment Countdown Modal */}
      <PaymentWaitingModal
        isOpen={!!waitingPayment}
        onClose={() => setWaitingPayment(null)}
        paymentInfo={waitingPayment}
      />

      <Footer />
    </div>
  );
}
