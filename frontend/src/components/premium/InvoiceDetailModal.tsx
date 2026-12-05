import React from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Printer,
  Receipt,
  X,
  XCircle,
} from 'lucide-react';
import {
  getCycleLabel,
  PaymentOrder,
  PaymentStatus,
} from '../../lib/paymentApi';
import { formatDateTime } from '../../lib/dateUtils';
import { PaymentCountdownBadge } from './PaymentCountdownBadge';

export const PaymentStatusBadge: React.FC<{
  status: PaymentStatus;
  expiresAt?: string | null;
}> = ({ status, expiresAt }) => {
  switch (status) {
    case 'PAID':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Đã thanh toán
        </span>
      );
    case 'PENDING':
      return <PaymentCountdownBadge expiresAt={expiresAt} />;
    case 'CANCELLED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-500/10 px-3 py-1 text-xs font-bold text-slate-500 dark:text-slate-400 border border-slate-500/20">
          <XCircle className="h-3.5 w-3.5" />
          Đã hủy
        </span>
      );
    case 'EXPIRED':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-xs font-bold text-rose-600 dark:text-rose-400 border border-rose-500/20">
          <AlertTriangle className="h-3.5 w-3.5" />
          Hết hạn
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
          {status}
        </span>
      );
  }
};

interface InvoiceDetailModalProps {
  order: PaymentOrder | null;
  onClose: () => void;
}

export const InvoiceDetailModal: React.FC<InvoiceDetailModalProps> = ({
  order,
  onClose,
}) => {
  if (!order) return null;

  const isCandidate = order.planType === 'CANDIDATE_PREMIUM';

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm no-print"
        onClick={onClose}
      />

      <div
        id="vat-invoice-print-sheet"
        className="relative z-10 w-full max-w-lg overflow-hidden rounded-3xl bg-white dark:bg-slate-900 shadow-2xl border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Print-only formal receipt header */}
        <div className="hidden print:flex items-start justify-between border-b-2 border-slate-900 pb-4 mb-5">
          <div>
            <p className="text-base font-black tracking-tight text-slate-900">
              TALENTPULSE
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Hệ thống Tuyển dụng &amp; Đánh giá Năng lực Nhân sự
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
              {order.vatInvoiceRequested
                ? 'Phiếu thông tin hóa đơn VAT'
                : 'Biên lai thanh toán điện tử'}
            </p>
            <p className="text-xs font-mono font-bold text-slate-700 mt-0.5">
              Mã đơn: #{order.orderCode}
            </p>
          </div>
        </div>

        {/* Interactive modal header (hidden on paper print) */}
        <div className="bg-gradient-to-r from-slate-900 to-primary p-6 text-white flex items-center justify-between print:hidden">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 backdrop-blur-md">
              <Receipt className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <h3 className="text-lg font-black">Chi Tiết Hóa Đơn Điện Tử</h3>
              <p className="text-xs text-slate-200">Đơn hàng #{order.orderCode}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ"
            className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Receipt Body */}
        <div className="p-6 print:p-0 space-y-5 text-xs">
          {/* Status Header */}
          <div className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-slate-800/60 print:bg-slate-50 p-4 border border-slate-200/80 dark:border-slate-700/60">
            <div>
              <span className="text-slate-400 print:text-slate-600 block text-[10px] uppercase tracking-wider font-bold">
                Trạng thái đơn hàng
              </span>
              <div className="mt-1">
                <PaymentStatusBadge
                  status={order.status}
                  expiresAt={order.expiresAt}
                />
              </div>
            </div>
            <div className="text-right">
              <span className="text-slate-400 print:text-slate-600 block text-[10px] uppercase tracking-wider font-bold">
                Loại gói
              </span>
              <span className="font-extrabold text-slate-900 dark:text-white print:text-slate-900">
                {isCandidate ? 'Candidate Premium' : 'HR Premium Enterprise'}
              </span>
            </div>
          </div>

          {/* Details Breakdown */}
          <div className="space-y-2.5 border-b border-dashed border-slate-200 dark:border-slate-700/80 pb-4">
            <div className="flex justify-between text-slate-600 dark:text-slate-300 print:text-slate-700">
              <span>Chu kỳ đăng ký:</span>
              <span className="font-bold">
                {getCycleLabel(order.billingCycle)} ({order.durationDays} ngày)
              </span>
            </div>
            <div className="flex justify-between text-slate-600 dark:text-slate-300 print:text-slate-700">
              <span>Thời gian khởi tạo:</span>
              <span className="font-medium">{formatDateTime(order.createdAt)}</span>
            </div>
            {order.paidAt && (
              <div className="flex justify-between text-slate-600 dark:text-slate-300 print:text-slate-700">
                <span>Thời gian thanh toán:</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">
                  {formatDateTime(order.paidAt)}
                </span>
              </div>
            )}
            {order.transactionReference && (
              <div className="flex justify-between text-slate-600 dark:text-slate-300 print:text-slate-700">
                <span>Mã đối soát PayOS:</span>
                <span className="font-mono font-bold">{order.transactionReference}</span>
              </div>
            )}
            {order.counterAccountName && (
              <div className="flex justify-between text-slate-600 dark:text-slate-300 print:text-slate-700">
                <span>Tài khoản thanh toán:</span>
                <span className="font-medium">
                  {order.counterAccountName}
                  {order.counterAccountBankName
                    ? ` (${order.counterAccountBankName})`
                    : ''}
                </span>
              </div>
            )}
          </div>

          {/* VAT Info (if requested) */}
          {order.vatInvoiceRequested && (
            <div className="rounded-2xl bg-blue-50/70 dark:bg-blue-950/30 print:bg-slate-50 p-4 border border-blue-200/80 dark:border-blue-900/40 print:border-slate-300 text-xs space-y-1.5">
              <span className="font-extrabold text-blue-900 dark:text-blue-300 print:text-slate-900 block uppercase tracking-wide text-[11px]">
                Thông Tin Xuất Hóa Đơn VAT
              </span>
              <p className="text-slate-700 dark:text-slate-300 print:text-slate-800">
                <strong>Tên doanh nghiệp:</strong> {order.vatCompanyName}
              </p>
              <p className="text-slate-700 dark:text-slate-300 print:text-slate-800">
                <strong>Mã số thuế:</strong>{' '}
                <span className="font-mono">{order.vatTaxCode}</span>
              </p>
              <p className="text-slate-700 dark:text-slate-300 print:text-slate-800">
                <strong>Địa chỉ:</strong>{' '}
                {order.vatAddress || 'Chưa cung cấp địa chỉ'}
              </p>
            </div>
          )}

          {/* Total */}
          <div className="flex justify-between items-center text-sm font-black pt-1">
            <span className="print:text-slate-900">
              {order.status === 'PAID'
                ? 'Tổng tiền đã thanh toán:'
                : 'Tổng tiền đơn hàng:'}
            </span>
            <span className="text-xl text-primary dark:text-primary-light print:text-slate-900">
              {Number(order.amount).toLocaleString('vi-VN')} đ
            </span>
          </div>

          {/* Modal Actions (hidden on print) */}
          <div className="flex items-center gap-3 pt-3 no-print">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 dark:bg-slate-800 py-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <Printer className="h-4 w-4" />
              <span>In hóa đơn</span>
            </button>
            {order.status === 'PENDING' && order.checkoutUrl && (
              <a
                href={order.checkoutUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-xs font-bold text-white shadow-md hover:bg-primary-dark transition-colors cursor-pointer"
              >
                <span>Thanh toán ngay</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
