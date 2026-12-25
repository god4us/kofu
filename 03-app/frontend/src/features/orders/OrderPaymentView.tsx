"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { AccountRoleGate } from "@/features/account/AccountRoleGate";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { orderService } from "@/services/orderService";
import { type OrderDetail, type ReorderResult } from "@/services/schemas";
import { isMockModeEnabled } from "@/services/sessionService";
import { CancelOrderDialog } from "./CancelOrderDialog";
import {
  copyTextToClipboard,
  formatOrderDateTime,
  getPaymentInstructionsByMethod,
} from "./orderHelpers";
import { OrderStatusPill } from "./OrderStatusPill";
import { QrisCodeCard } from "./QrisCodeCard";
import { ReorderResultModal } from "./ReorderResultModal";

export interface OrderPaymentViewProps {
  orderId: string;
}

export function OrderPaymentView({ orderId }: OrderPaymentViewProps) {
  const {
    hydrated,
    role,
    serverOffsetMs,
    refreshNotifications,
    refreshCart,
    showToast,
  } = useAppShell();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [copiedField, setCopiedField] = useState<"va" | "amount" | "bill" | null>(
    null,
  );
  const [syncing, setSyncing] = useState(false);
  const [syncCooldown, setSyncCooldown] = useState(0);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [simulatingPaid, setSimulatingPaid] = useState(false);

  // Cancel modal (OV07)
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Reorder modal (OV09)
  const [reordering, setReordering] = useState(false);
  const [reorderResult, setReorderResult] = useState<ReorderResult | null>(null);

  const loadOrder = useCallback(async () => {
    if (role === "GUEST" || role === "ADMIN") {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await orderService.getOrderById(orderId);
      setOrder(data);
    } catch (err: unknown) {
      setOrder(null);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat instruksi pembayaran.",
      );
    } finally {
      setLoading(false);
    }
  }, [orderId, role]);

  useEffect(() => {
    if (!hydrated) return;
    void loadOrder();
  }, [hydrated, loadOrder]);

  useEffect(() => {
    if (syncCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setSyncCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [syncCooldown]);

  async function handleCopy(field: "va" | "amount" | "bill", value: string) {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedField(field);
      showToast("Berhasil disalin.", "success");
      window.setTimeout(() => setCopiedField(null), 2000);
    } else {
      showToast("Gagal menyalin. Silakan salin manual.", "error");
    }
  }

  async function handleSyncPayment() {
    if (syncing || syncCooldown > 0 || !order) return;
    setSyncing(true);
    setSyncMessage(null);
    try {
      const latest = await orderService.syncPayment(order.id);
      setOrder(latest);
      setSyncCooldown(15);
      if (latest.status === "PAID") {
        setSyncMessage("Pembayaran Anda telah diterima.");
        showToast("Pembayaran terverifikasi!", "success");
      } else if (latest.status === "PENDING_PAYMENT") {
        setSyncMessage(
          "Pembayaran belum terdeteksi. Coba cek lagi beberapa saat setelah transfer.",
        );
      }
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setSyncMessage(err.message);
        if (err.status === 429) {
          const match = err.message.match(/(\d+)/);
          const sec = match ? Number(match[1]) : 15;
          setSyncCooldown(Number.isFinite(sec) ? sec : 15);
        }
      } else {
        setSyncMessage("Gagal memeriksa status pembayaran. Silakan coba lagi.");
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleSimulatePaid() {
    if (simulatingPaid || !order) return;
    setSimulatingPaid(true);
    setSyncMessage(null);
    try {
      const updated = await orderService.simulateMockPaymentPaid(order.id);
      setOrder(updated);
      await refreshNotifications();
      showToast(
        `Simulasi berhasil: ${updated.order_number} kini berstatus Dibayar.`,
        "success",
      );
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menjalankan simulasi pembayaran.",
        "error",
      );
    } finally {
      setSimulatingPaid(false);
    }
  }

  async function handleConfirmCancel(reason: string) {
    if (!order || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      const updated = await orderService.cancelOrder(order.id, reason);
      setOrder(updated);
      setCancelOpen(false);
      showToast("Pesanan berhasil dibatalkan dan stok dikembalikan.", "info");
    } catch (err: unknown) {
      setCancelError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal membatalkan pesanan.",
      );
    } finally {
      setCancelling(false);
    }
  }

  async function handleReorder() {
    if (!order || reordering) return;
    setReordering(true);
    try {
      const result = await orderService.reorderOrder(order.id);
      await refreshCart();
      setReorderResult(result);
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyalin produk ke keranjang.",
        "error",
      );
    } finally {
      setReordering(false);
    }
  }

  if (!hydrated || (loading && role !== "GUEST" && role !== "ADMIN")) {
    return (
      <div className="mx-auto max-w-[760px] px-4 md:px-8 pt-6 pb-20 space-y-5">
        <Skeleton className="h-8 w-52 rounded-[8px]" />
        <Skeleton className="h-24 w-full rounded-[16px]" />
        <Skeleton className="h-80 w-full rounded-[16px]" />
      </div>
    );
  }

  if (role === "GUEST" || role === "ADMIN") {
    return <AccountRoleGate role={role} nextPath={`/orders/${orderId}/pay`} />;
  }

  if (errorMessage || !order) {
    return (
      <div className="mx-auto max-w-[760px] px-4 md:px-8 py-14">
        <ErrorState
          title="Instruksi pembayaran tidak ditemukan"
          description={errorMessage ?? "Pesanan tidak dapat dimuat."}
          onRetry={() => void loadOrder()}
        />
      </div>
    );
  }

  const isPending = order.status === "PENDING_PAYMENT";
  const isPaidOrFurther =
    order.status === "PAID" ||
    order.status === "PROCESSED" ||
    order.status === "SHIPPED" ||
    order.status === "COMPLETED";
  const isFailed = order.status === "CANCELLED" || order.status === "EXPIRED";
  const isQris = order.payment.method === "qris";
  const instructions = getPaymentInstructionsByMethod(order.payment.method);
  const mockMode = isMockModeEnabled();

  return (
    <div className="mx-auto max-w-[760px] px-4 md:px-8 pt-6 pb-20 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE8E6]">
        <div className="space-y-1">
          <Link
            href={`/orders/${order.id}`}
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5E585A] hover:text-[#171516] min-h-[44px] -my-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Detail Pesanan</span>
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] md:text-[26px] font-bold text-[#171516] tabular-nums">
              {order.order_number}
            </h1>
            <OrderStatusPill status={order.status} />
          </div>
        </div>
      </div>

      {/* Status banners */}
      {isPending ? (
        <div className="rounded-[16px] bg-[#FEF4E4] border border-[#F5DDB5] p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-[14px] font-bold text-[#8C5200]">
              Selesaikan Pembayaran Sebelum Waktu Habis
            </p>
            <p className="text-[13px] text-[#8C5200]/90 tabular-nums">
              Batas bayar: {formatOrderDateTime(order.expires_at)}
            </p>
          </div>
          <CountdownTimer
            targetIsoTime={order.expires_at}
            serverOffsetMs={serverOffsetMs}
            expiredLabel="Waktu Habis"
            tone="rose"
            className="self-start sm:self-center text-[13px] px-3 py-1.5"
          />
        </div>
      ) : null}

      {isPaidOrFurther ? (
        <div className="rounded-[16px] bg-[#E8F7EF] border border-[#C6E8D5] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle2
              className="h-6 w-6 text-[#156E42] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-[16px] font-bold text-[#156E42]">
                Pembayaran Berhasil Dikonfirmasi
              </h2>
              <p className="text-[13px] text-[#156E42]/90 leading-relaxed tabular-nums">
                Pembayaran sebesar {formatRupiah(order.grand_total)} telah kami
                terima
                {order.paid_at ? ` pada ${formatOrderDateTime(order.paid_at)}` : ""}
                . Tim kami segera menyiapkan pesanan Anda.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link href={`/orders/${order.id}`}>
              <Button variant="primary">Lihat Detail Pesanan</Button>
            </Link>
            <Link href="/orders?group=active">
              <Button variant="secondary">Ke Daftar Pesanan</Button>
            </Link>
          </div>
        </div>
      ) : null}

      {isFailed ? (
        <div className="rounded-[16px] bg-[#FDECEC] border border-[#F6CFCF] p-5 space-y-4">
          <div className="flex items-start gap-3">
            <AlertCircle
              className="h-6 w-6 text-[#B91C1C] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <h2 className="text-[16px] font-bold text-[#B91C1C]">
                {order.status === "EXPIRED"
                  ? "Batas Waktu Pembayaran Berakhir"
                  : "Pesanan Telah Dibatalkan"}
              </h2>
              <p className="text-[13px] text-[#B91C1C]/90 leading-relaxed">
                {order.cancel_reason ??
                  "Tagihan ini sudah tidak aktif dan stok telah dikembalikan."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Button
              type="button"
              variant="primary"
              disabled={reordering}
              onClick={() => void handleReorder()}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>{reordering ? "Menyalin..." : "Ulangi Transaksi"}</span>
            </Button>
            <Link href={`/orders/${order.id}`}>
              <Button variant="secondary">Lihat Detail Pesanan</Button>
            </Link>
          </div>
        </div>
      ) : null}

      {/* Main payment card (shown prominently for PENDING_PAYMENT) */}
      {isPending ? (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#ECE8E6]">
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6E686A]">
                Metode Pembayaran
              </p>
              <h2 className="text-[18px] font-bold text-[#171516] mt-0.5">
                {order.payment.method_label}
              </h2>
            </div>
            <div className="text-right">
              <p className="text-[12px] text-[#6E686A]">Total Tagihan</p>
              <p className="text-[20px] font-bold text-[#9E475C] tabular-nums">
                {formatRupiah(order.payment.amount)}
              </p>
            </div>
          </div>

          {isQris ? (
            <div className="space-y-4">
              <QrisCodeCard
                payload={order.payment.qris_payload ?? order.order_number}
                orderNumber={order.order_number}
              />
              <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] px-4 py-3">
                <div>
                  <p className="text-[12px] text-[#6E686A]">Nominal Tepat</p>
                  <p className="text-[18px] font-bold text-[#171516] tabular-nums">
                    {formatRupiah(order.payment.amount)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy("amount", String(order.payment.amount))
                  }
                >
                  {copiedField === "amount" ? (
                    <>
                      <Check className="h-4 w-4 text-[#156E42]" aria-hidden="true" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin Nominal</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {order.payment.bill_code ? (
                <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] px-4 py-3">
                  <div>
                    <p className="text-[12px] text-[#6E686A]">
                      Kode Perusahaan ({order.payment.bank_name})
                    </p>
                    <p className="text-[18px] font-bold text-[#171516] tabular-nums tracking-wider">
                      {order.payment.bill_code}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      void handleCopy("bill", order.payment.bill_code ?? "")
                    }
                  >
                    {copiedField === "bill" ? (
                      <>
                        <Check className="h-4 w-4 text-[#156E42]" aria-hidden="true" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>Salin Kode</span>
                      </>
                    )}
                  </Button>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-[12px] text-[#6E686A]">
                    Nomor Virtual Account {order.payment.bank_name ?? ""}
                  </p>
                  <p className="text-[20px] font-bold text-[#171516] tabular-nums tracking-wider break-all">
                    {order.payment.va_number ?? "-"}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy("va", order.payment.va_number ?? "")
                  }
                >
                  {copiedField === "va" ? (
                    <>
                      <Check className="h-4 w-4 text-[#156E42]" aria-hidden="true" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin Nomor VA</span>
                    </>
                  )}
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] px-4 py-3.5">
                <div>
                  <p className="text-[12px] text-[#6E686A]">Nominal Tepat</p>
                  <p className="text-[18px] font-bold text-[#171516] tabular-nums">
                    {formatRupiah(order.payment.amount)}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    void handleCopy("amount", String(order.payment.amount))
                  }
                >
                  {copiedField === "amount" ? (
                    <>
                      <Check className="h-4 w-4 text-[#156E42]" aria-hidden="true" />
                      <span>Tersalin</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      <span>Salin Nominal</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* Instructions */}
          <div className="space-y-2.5 pt-2 border-t border-[#ECE8E6]">
            <h3 className="text-[15px] font-bold text-[#171516]">
              Cara Pembayaran
            </h3>
            <ol className="list-decimal pl-5 space-y-1.5 text-[13px] md:text-[14px] text-[#5E585A] leading-relaxed">
              {instructions.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>

          {syncMessage ? (
            <p
              role="status"
              className="rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] px-3.5 py-2.5 text-[13px] text-[#5E585A]"
            >
              {syncMessage}
            </p>
          ) : null}

          {/* Actions */}
          <div className="space-y-3 pt-2">
            <Button
              type="button"
              variant="primary"
              size="lg"
              fullWidth
              disabled={syncing || syncCooldown > 0}
              onClick={() => void handleSyncPayment()}
            >
              <RefreshCw
                className={["h-4 w-4", syncing ? "animate-spin" : ""].join(" ")}
                aria-hidden="true"
              />
              <span className="tabular-nums">
                {syncing
                  ? "Memeriksa Status..."
                  : syncCooldown > 0
                    ? `Cek Status Lagi (${syncCooldown} dtk)`
                    : "Cek Status Pembayaran"}
              </span>
            </Button>

            {mockMode ? (
              <Button
                type="button"
                variant="secondary"
                fullWidth
                disabled={simulatingPaid}
                onClick={() => void handleSimulatePaid()}
                className="bg-[#EEF5F0] border-[#DCEAE1] text-[#1F5E3E] hover:bg-[#1F5E3E] hover:text-white"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>
                  {simulatingPaid
                    ? "Memproses Simulasi..."
                    : "Simulasi Bayar Lunas (Mode Demo)"}
                </span>
              </Button>
            ) : null}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                type="button"
                variant="secondary"
                fullWidth
                onClick={() => {
                  setCancelError(null);
                  setCancelOpen(true);
                }}
                className="text-[#B91C1C] border-[#F6CFCF] hover:bg-[#FDECEC]"
              >
                Batalkan Pesanan
              </Button>
              <Link href={`/orders/${order.id}`} className="flex-1">
                <Button variant="ghost" fullWidth>
                  Lihat Detail Pesanan
                </Button>
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <CancelOrderDialog
        open={cancelOpen}
        orderNumber={order.order_number}
        submitting={cancelling}
        errorMessage={cancelError}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => void handleConfirmCancel(reason)}
      />

      <ReorderResultModal
        open={Boolean(reorderResult)}
        result={reorderResult}
        onClose={() => setReorderResult(null)}
      />
    </div>
  );
}
