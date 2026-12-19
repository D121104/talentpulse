import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Crown,
  CheckCircle2,
  ShieldCheck,
  ArrowRight,
  ReceiptText,
  Loader2,
  QrCode,
  Lock,
} from 'lucide-react';
import { BillingCycle } from './PremiumPricingTable';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../auth/AuthContext';
import { paymentApi } from '../../lib/paymentApi';

import { WaitingPaymentInfo } from './PaymentWaitingModal';

const VAT_TAX_CODE_REGEX = /^\d{10}(-\d{3})?$/;

interface VatDefaultInfo {
  companyName?: string;
  taxCode?: string;
  address?: string;
}

interface PremiumCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  planInfo: {
    packageId?: string;
    planType: 'CANDIDATE_PREMIUM' | 'HR_PREMIUM';
    billingCycle: BillingCycle;
    price: number;
    originalPrice: number;
    title: string;
  } | null;
  userEmail?: string;
  userName?: string;
  defaultVatInfo?: VatDefaultInfo;
  onPaymentCreated?: (paymentInfo: WaitingPaymentInfo) => void;
}

export const PremiumCheckoutModal: React.FC<PremiumCheckoutModalProps> = ({
  isOpen,
  onClose,
  planInfo,
  defaultVatInfo,
  onPaymentCreated,
}) => {
  const { accessToken } = useAuth();
  const { error: toastError, success: toastSuccess } = useToast();

  const [needVatInvoice, setNeedVatInvoice] = useState(false);
  const [companyTaxCode, setCompanyTaxCode] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [vatErrors, setVatErrors] = useState<{
    companyTaxCode?: string;
    companyName?: string;
  }>({});
  const [isLoadingVatDefaults, setIsLoadingVatDefaults] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const defaultCompanyName = defaultVatInfo?.companyName;
  const defaultTaxCode = defaultVatInfo?.taxCode;
  const defaultAddress = defaultVatInfo?.address;

  useEffect(() => {
    if (!isOpen) return;
    setVatErrors({});
    setIsProcessing(false);
    if (defaultCompanyName || defaultTaxCode || defaultAddress) {
      setCompanyName((prev) => prev || defaultCompanyName || '');
      setCompanyTaxCode((prev) => prev || defaultTaxCode || '');
      setCompanyAddress((prev) => prev || defaultAddress || '');
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, defaultCompanyName, defaultTaxCode, defaultAddress, isProcessing, onClose]);

  if (!isOpen || !planInfo) return null;

  const handleToggleVat = async (checked: boolean) => {
    setNeedVatInvoice(checked);
    if (!checked) {
      setVatErrors({});
      return;
    }

    const needsFetch =
      (!companyName.trim() || !companyTaxCode.trim()) && accessToken;
    if (needsFetch) {
      setIsLoadingVatDefaults(true);
      try {
        const defaults = await paymentApi.getVatDefaults(accessToken);
        setCompanyName((prev) => prev.trim() || defaults.companyName || '');
        setCompanyTaxCode((prev) => prev.trim() || defaults.taxCode || '');
        setCompanyAddress((prev) => prev.trim() || defaults.address || '');
      } catch {
        // Silent fallback: user can fill fields manually
      } finally {
        setIsLoadingVatDefaults(false);
      }
    }
  };

  const isHr = planInfo.planType === 'HR_PREMIUM';
  const discountPercent =
    planInfo.originalPrice && planInfo.originalPrice > planInfo.price
      ? Math.round((1 - planInfo.price / planInfo.originalPrice) * 100)
      : 0;

  const shortCycleLabel =
    planInfo.billingCycle === 'annual'
      ? '1 Năm'
      : planInfo.billingCycle === 'semi_annual'
      ? '6 Tháng'
      : '1 Tháng';

  const discountAmount =
    planInfo.originalPrice > planInfo.price
      ? planInfo.originalPrice - planInfo.price
      : 0;

  const handleCreatePayosOrder = async () => {
    if (!accessToken) {
      toastError('Vui lòng đăng nhập để thực hiện thanh toán.');
      return;
    }

    if (needVatInvoice) {
      const nextErrors: { companyTaxCode?: string; companyName?: string } = {};
      const trimmedTaxCode = companyTaxCode.trim();
      const trimmedCompanyName = companyName.trim();

      if (!trimmedTaxCode) {
        nextErrors.companyTaxCode = 'Vui lòng nhập Mã số thuế doanh nghiệp.';
      } else if (!VAT_TAX_CODE_REGEX.test(trimmedTaxCode)) {
        nextErrors.companyTaxCode =
          'Mã số thuế phải gồm 10 chữ số (hoặc 10-3 số, VD: 0101234567).';
      }

      if (!trimmedCompanyName) {
        nextErrors.companyName = 'Vui lòng nhập Tên công ty / doanh nghiệp.';
      }

      if (nextErrors.companyTaxCode || nextErrors.companyName) {
        setVatErrors(nextErrors);
        toastError(
          nextErrors.companyTaxCode ||
            nextErrors.companyName ||
            'Thông tin hóa đơn VAT chưa hợp lệ.',
        );
        return;
      }
      setVatErrors({});
    }

    try {
      if (!planInfo.packageId) throw new Error('Gói chưa sẵn sàng. Vui lòng tải lại bảng giá.');
      setIsProcessing(true);

      const result = await paymentApi.createPaymentOrder(accessToken, {
        packageId: planInfo.packageId,
        planType: planInfo.planType,
        billingCycle: planInfo.billingCycle,
        vatInvoiceRequested: needVatInvoice,
        vatCompanyName: needVatInvoice ? companyName.trim() : undefined,
        vatTaxCode: needVatInvoice ? companyTaxCode.trim() : undefined,
        vatAddress: needVatInvoice ? companyAddress.trim() : undefined,
      });

      if (result?.checkoutUrl) {
        // Open PayOS checkout in a new tab without navigating away
        window.open(result.checkoutUrl, '_blank', 'noopener,noreferrer');
        setIsProcessing(false);
        onClose();
        if (onPaymentCreated) {
          onPaymentCreated({
            orderCode: result.orderCode,
            amount: result.amount || planInfo.price,
            planTitle: planInfo.title,
            checkoutUrl: result.checkoutUrl,
            expiresAt: result.expiresAt,
            planType: planInfo.planType,
          });
        } else {
          toastSuccess('Đã mở trang thanh toán PayOS trong tab mới.', 'Vui lòng hoàn tất thanh toán trên tab vừa mở.');
        }
      } else {
        throw new Error('Không nhận được liên kết thanh toán từ PayOS');
      }
    } catch (err: any) {
      setIsProcessing(false);
      toastError(err?.message || 'Không thể tạo đơn hàng thanh toán PayOS. Vui lòng thử lại.');
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="premium-checkout-title"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm transition-opacity"
        onClick={() => !isProcessing && onClose()}
      />

      {/* Modal Container */}
      <div className="relative z-10 flex max-h-[90dvh] w-full max-w-[520px] flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="relative shrink-0 overflow-hidden border-b border-white/10 bg-gradient-to-br from-slate-900 via-[#0f2454] to-primary-dark px-5 py-4 text-white sm:px-6 sm:py-5">
          <div className="pointer-events-none absolute -right-10 -bottom-10 h-32 w-32 rounded-full bg-white/10 blur-xl" />

          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/25 bg-amber-400/15 shadow-inner">
                <Crown className="h-5 w-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <span className="block truncate text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  Cổng thanh toán PayOS &bull; Tự động 24/7
                </span>
                <h3
                  id="premium-checkout-title"
                  className="mt-0.5 text-base sm:text-lg font-extrabold leading-snug text-white"
                >
                  Xác nhận nâng cấp gói Premium
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={() => !isProcessing && onClose()}
              disabled={isProcessing}
              aria-label="Đóng cửa sổ thanh toán"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
          {/* Order Summary Card */}
          <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-slate-50 p-4 dark:border-slate-700/70 dark:bg-slate-800/50 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Gói dịch vụ
                  </span>
                  <span className="shrink-0 whitespace-nowrap rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary dark:bg-primary/20 dark:text-blue-300">
                    {isHr ? 'HR Enterprise' : 'Candidate Premium'}
                  </span>
                </div>
                <h4 className="text-base font-extrabold leading-snug text-slate-900 dark:text-white">
                  {planInfo.title}
                </h4>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-700/60 sm:flex-col sm:items-end sm:gap-1 sm:border-t-0 sm:pt-0 sm:text-right">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Chu kỳ
                </span>
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  <span className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100">
                    {shortCycleLabel}
                  </span>
                  {discountPercent > 0 && (
                    <span className="rounded-md border border-emerald-500/25 bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                      Tiết kiệm {discountPercent}%
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-200/80 pt-3.5 text-xs tabular-nums dark:border-slate-700/60">
              {discountAmount > 0 && (
                <>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Giá gốc</span>
                    <span className="font-medium line-through">
                      {planInfo.originalPrice.toLocaleString('vi-VN')} đ
                    </span>
                  </div>
                  <div className="flex items-center justify-between font-semibold text-emerald-600 dark:text-emerald-400">
                    <span>Ưu đãi gói chu kỳ</span>
                    <span>-{discountAmount.toLocaleString('vi-VN')} đ</span>
                  </div>
                </>
              )}
              <div
                className={`flex items-baseline justify-between ${
                  discountAmount > 0
                    ? 'border-t border-dashed border-slate-200 pt-2.5 dark:border-slate-700/80'
                    : ''
                }`}
              >
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Tổng thanh toán
                </span>
                <span className="text-xl font-black tracking-tight text-primary dark:text-blue-400">
                  {planInfo.price.toLocaleString('vi-VN')} đ
                </span>
              </div>
            </div>
          </div>

          {/* PayOS Gateway Branding Card */}
          <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] p-4 dark:bg-primary/10">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-white text-primary shadow-xs dark:bg-slate-800/90 dark:text-blue-400">
                <QrCode className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-slate-900 dark:text-white">
                    Thanh toán tự động qua PayOS
                  </span>
                  <span className="shrink-0 whitespace-nowrap rounded-md border border-emerald-500/20 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                    Kích hoạt tức thì
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  Hỗ trợ quét mã VietQR trên mọi ngân hàng, thẻ ATM nội địa &amp; thẻ Quốc tế 24/7.
                </p>
              </div>
            </div>
          </div>

          {/* VAT Invoice Accordion */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-4 transition-colors dark:border-slate-700/70 dark:bg-slate-800/40">
            <label className="flex cursor-pointer items-center justify-between gap-3 select-none">
              <div className="flex min-w-0 items-center gap-2.5">
                <ReceiptText className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
                <span className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Xuất hóa đơn tài chính VAT (Điện tử)
                </span>
              </div>
              <span className="relative inline-flex shrink-0 items-center">
                <input
                  type="checkbox"
                  checked={needVatInvoice}
                  onChange={(e) => void handleToggleVat(e.target.checked)}
                  className="peer sr-only"
                />
                <span className="h-[22px] w-10 rounded-full bg-slate-300 transition-colors peer-checked:bg-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 dark:bg-slate-700 dark:peer-focus-visible:ring-offset-slate-900 after:absolute after:top-[3px] after:left-[3px] after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-xs after:transition-transform after:content-[''] peer-checked:after:translate-x-[18px]" />
              </span>
            </label>

            {needVatInvoice && (
              <div className="mt-3.5 space-y-3 border-t border-slate-200/70 pt-3.5 text-xs dark:border-slate-700/60">
                {isLoadingVatDefaults && (
                  <p className="flex items-center gap-1.5 text-[11px] text-primary dark:text-blue-400">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Đang tải thông tin doanh nghiệp...</span>
                  </p>
                )}
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Mã số thuế doanh nghiệp *
                  </label>
                  <input
                    type="text"
                    value={companyTaxCode}
                    onChange={(e) => {
                      setCompanyTaxCode(e.target.value);
                      if (vatErrors.companyTaxCode) {
                        setVatErrors((prev) => ({
                          ...prev,
                          companyTaxCode: undefined,
                        }));
                      }
                    }}
                    placeholder="VD: 0101234567 hoặc 0101234567-001"
                    className={`w-full rounded-xl border bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 dark:bg-slate-900 dark:text-white ${
                      vatErrors.companyTaxCode
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 focus:ring-primary dark:border-slate-700'
                    }`}
                  />
                  {vatErrors.companyTaxCode && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {vatErrors.companyTaxCode}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Tên công ty / Doanh nghiệp *
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => {
                      setCompanyName(e.target.value);
                      if (vatErrors.companyName) {
                        setVatErrors((prev) => ({
                          ...prev,
                          companyName: undefined,
                        }));
                      }
                    }}
                    placeholder="VD: CÔNG TY CỔ PHẦN CÔNG NGHỆ TALENTPULSE"
                    className={`w-full rounded-xl border bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 dark:bg-slate-900 dark:text-white ${
                      vatErrors.companyName
                        ? 'border-rose-400 focus:ring-rose-500'
                        : 'border-slate-200 focus:ring-primary dark:border-slate-700'
                    }`}
                  />
                  {vatErrors.companyName && (
                    <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {vatErrors.companyName}
                    </p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Địa chỉ công ty
                  </label>
                  <input
                    type="text"
                    value={companyAddress}
                    onChange={(e) => setCompanyAddress(e.target.value)}
                    placeholder="VD: Tầng 12, Tòa nhà Keangnam, Hà Nội"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-primary dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 space-y-3 border-t border-slate-200/80 bg-slate-50/90 px-5 py-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 sm:px-6">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
              Bảo mật SSL 256-bit
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary dark:text-blue-400" />
              Hoàn tiền 100% trong 7 ngày
            </span>
          </div>

          <button
            type="button"
            onClick={handleCreatePayosOrder}
            disabled={isProcessing}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary-dark py-3.5 text-sm sm:text-base font-extrabold text-white tabular-nums shadow-lg shadow-primary/25 transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
          >
            {isProcessing ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>Đang kết nối PayOS Gateway...</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                <span>Thanh Toán Ngay &bull; {planInfo.price.toLocaleString('vi-VN')} đ</span>
                <ArrowRight className="ml-0.5 h-4 w-4" />
              </>
            )}
          </button>

          <p className="text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Bằng việc bấm thanh toán, bạn đồng ý với Điều khoản dịch vụ &amp; Chính sách bảo mật của TalentPulse.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};
