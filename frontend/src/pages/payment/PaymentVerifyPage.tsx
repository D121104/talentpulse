import { useEffect, useState } from 'react';
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Crown,
  Loader2,
  LogIn,
  ReceiptText,
  XCircle,
} from 'lucide-react';
import Header from '../../components/layout/Header';
import Footer from '../../components/layout/Footer';
import { useAuth } from '../../auth/AuthContext';
import { useToast } from '../../context/ToastContext';
import { paymentApi, PaymentOrder } from '../../lib/paymentApi';

export default function PaymentVerifyPage() {
  const { orderCode } = useParams<{ orderCode?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, accessToken, status: authStatus, refreshSession } = useAuth();
  const { error: toastError, success: toastSuccess, info: toastInfo } = useToast();

  const isMock = searchParams.get('mock') === 'true';
  const statusParam = searchParams.get('status') || (isMock ? 'pending' : 'pending');
  const [dots, setDots] = useState('');
  const [order, setOrder] = useState<PaymentOrder | null>(null);
  const [isLoadingOrder, setIsLoadingOrder] = useState(false);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const numericOrderCode = orderCode ? Number(orderCode) : NaN;
  const fallbackHistoryPath =
    user?.role === 'HR' ? '/dashboard?tab=payments' : '/payment-history';

  useEffect(() => {
    const interval = setInterval(() => {
      setDots((prev) => (prev.length >= 3 ? '' : prev + '.'));
    }, 400);
    return () => clearInterval(interval);
  }, []);

  // Load order info (and in real non-mock flow, sync + redirect cleanly)
  useEffect(() => {
    if (authStatus === 'loading') return;

    if (!Number.isFinite(numericOrderCode)) {
      navigate(fallbackHistoryPath, { replace: true });
      return;
    }

    if (!isMock) {
      let active = true;
      const syncAndRedirect = async () => {
        let targetPath = fallbackHistoryPath;
        let finalStatus = statusParam;

        if (accessToken) {
          try {
            const res = await paymentApi.getOrderStatus(
              accessToken,
              numericOrderCode,
            );
            targetPath = res.redirectPath || targetPath;
            finalStatus = res.order.status.toLowerCase();
            if (res.order.status === 'PAID') {
              await refreshSession().catch(() => null);
            }
          } catch {
            // Fall back to query status when unauthenticated or sync fails
          }
        }

        if (!active) return;
        const openInvoiceQuery =
          finalStatus === 'paid' || finalStatus === 'success'
            ? '&openInvoice=true'
            : '';
        setTimeout(() => {
          if (active) {
            navigate(
              `${targetPath}${targetPath.includes('?') ? '&' : '?'}orderCode=${numericOrderCode}&status=${finalStatus}${openInvoiceQuery}`,
              { replace: true },
            );
          }
        }, 1200);
      };

      void syncAndRedirect();
      return () => {
        active = false;
      };
    }

    if (!accessToken) return;

    let cancelled = false;
    setIsLoadingOrder(true);
    setLoadError(null);
    paymentApi
      .getOrderStatus(accessToken, numericOrderCode)
      .then((res) => {
        if (cancelled) return;
        setOrder(res.order);
        if (res.order.status !== 'PENDING') {
          const base = res.redirectPath || fallbackHistoryPath;
          const sep = base.includes('?') ? '&' : '?';
          navigate(
            `${base}${sep}orderCode=${numericOrderCode}&status=${res.order.status.toLowerCase()}${
              res.order.status === 'PAID' ? '&openInvoice=true' : ''
            }`,
            { replace: true },
          );
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setLoadError(
            err?.message || 'Không thể tải thông tin đơn hàng thanh toán.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingOrder(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    authStatus,
    accessToken,
    isMock,
    numericOrderCode,
    statusParam,
    fallbackHistoryPath,
    navigate,
    refreshSession,
  ]);

  const handleConfirmMock = async (outcome: 'success' | 'cancelled') => {
    if (!accessToken || !Number.isFinite(numericOrderCode)) return;
    setIsSubmittingAction(true);
    try {
      const res = await paymentApi.confirmMockPayment(
        accessToken,
        numericOrderCode,
        outcome,
      );
      if (res.status === 'PAID') {
        await refreshSession().catch(() => null);
        toastSuccess(`Thanh toán thành công đơn #${numericOrderCode}.`);
      } else {
        toastInfo(`Đã hủy đơn hàng #${numericOrderCode}.`);
      }
      const base = res.redirectPath || fallbackHistoryPath;
      const sep = base.includes('?') ? '&' : '?';
      navigate(
        `${base}${sep}orderCode=${numericOrderCode}&status=${res.status.toLowerCase()}${
          res.status === 'PAID' ? '&openInvoice=true' : ''
        }`,
        { replace: true },
      );
    } catch (err: any) {
      toastError(err?.message || 'Không thể xử lý xác nhận đơn hàng demo.');
      setIsSubmittingAction(false);
    }
  };

  const loginRedirectUrl = `/login?redirect=${encodeURIComponent(
    location.pathname + location.search,
  )}`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100">
      <Header />

      <main className="flex-1 flex items-center justify-center p-4 pt-24 pb-16">
        <div className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-8 sm:p-10 border border-slate-200/80 dark:border-slate-800 shadow-xl space-y-6 animate-in fade-in zoom-in-95 duration-200">
          {isMock ? (
            authStatus === 'loading' || isLoadingOrder ? (
              <div className="text-center space-y-4 py-6">
                <Loader2 className="h-10 w-10 animate-spin text-primary mx-auto" />
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  Đang tải thông tin đơn hàng #{orderCode}...
                </p>
              </div>
            ) : !user || !accessToken ? (
              <div className="text-center space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                  <LogIn className="h-8 w-8" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    Đăng nhập để xác nhận thanh toán
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Phiên đăng nhập hiện không còn hiệu lực. Đăng nhập lại để hoàn tất xác nhận đơn #{orderCode}.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(loginRedirectUrl)}
                  className="w-full py-3 rounded-2xl bg-primary hover:bg-primary-dark text-white text-xs font-extrabold transition cursor-pointer"
                >
                  Đăng nhập ngay
                </button>
              </div>
            ) : loadError ? (
              <div className="text-center space-y-5">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
                  <XCircle className="h-8 w-8" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    Không thể tải đơn thanh toán
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {loadError}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(fallbackHistoryPath, { replace: true })}
                  className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                >
                  Về lịch sử thanh toán
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="text-center space-y-2">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                    <Crown className="h-8 w-8 text-amber-500" />
                  </div>
                  <span className="inline-block rounded-full bg-amber-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 border border-amber-500/20">
                    Cổng giả lập PayOS (Local Demo)
                  </span>
                  <h2 className="text-xl font-black text-slate-900 dark:text-white">
                    Xác nhận thanh toán đơn #{orderCode}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hệ thống đang chạy chế độ demo do chưa cấu hình PayOS API Key. Bấm xác nhận để kích hoạt gói và gửi email biên nhận thật.
                  </p>
                </div>

                {order && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200/80 dark:border-slate-700/60 text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Gói dịch vụ:</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {order.planType === 'CANDIDATE_PREMIUM'
                          ? 'Candidate Premium'
                          : 'HR Premium Enterprise'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Số tiền thanh toán:</span>
                      <span className="font-extrabold text-primary">
                        {Number(order.amount).toLocaleString('vi-VN')} đ
                      </span>
                    </div>
                    {order.vatInvoiceRequested && (
                      <div className="pt-2 mt-2 border-t border-dashed border-slate-200 dark:border-slate-700 flex items-start gap-2 text-blue-700 dark:text-blue-300">
                        <ReceiptText className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>
                          Kèm hóa đơn VAT: <strong>{order.vatCompanyName}</strong> (MST: {order.vatTaxCode})
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => void handleConfirmMock('success')}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-emerald-600/20 transition cursor-pointer disabled:opacity-60"
                  >
                    {isSubmittingAction ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>Xác nhận thanh toán thành công</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmittingAction}
                    onClick={() => void handleConfirmMock('cancelled')}
                    className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    Hủy giao dịch này
                  </button>
                </div>
              </div>
            )
          ) : (
            <div className="text-center space-y-6">
              <div className="relative mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-primary/10 text-primary dark:bg-primary/20 shadow-inner">
                {statusParam === 'success' || statusParam === 'paid' ? (
                  <CheckCircle2 className="h-10 w-10 text-emerald-500 animate-bounce" />
                ) : statusParam === 'cancelled' ? (
                  <XCircle className="h-10 w-10 text-slate-400" />
                ) : (
                  <Loader2 className="h-10 w-10 animate-spin text-primary" />
                )}
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                  Đang xác nhận kết quả thanh toán{dots}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Mã đơn hàng: <strong className="font-mono text-primary">#{orderCode || 'N/A'}</strong>
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 border border-slate-200/80 dark:border-slate-700/60 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                <p className="flex items-center justify-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  Đang đồng bộ trạng thái đơn hàng...
                </p>
                <p className="text-[11px] text-slate-400">
                  Hệ thống sẽ chuyển bạn đến trang Lịch sử thanh toán ngay sau khi hoàn tất.
                </p>
              </div>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
