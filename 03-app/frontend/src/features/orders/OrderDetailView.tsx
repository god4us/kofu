"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  MapPin,
  MessageCircle,
  RotateCcw,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { ErrorState } from "@/components/ui/ErrorState";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolveSafeImageSrc } from "@/lib/media";
import { AccountRoleGate } from "@/features/account/AccountRoleGate";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { buildWaLink, formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { orderService } from "@/services/orderService";
import { type OrderDetail, type ReorderResult } from "@/services/schemas";
import { CancelOrderDialog } from "./CancelOrderDialog";
import { CompleteOrderDialog } from "./CompleteOrderDialog";
import {
  copyTextToClipboard,
  formatOrderDateTime,
  getCourierTrackingUrl,
  ORDER_STATUS_META,
} from "./orderHelpers";
import { OrderStatusPill } from "./OrderStatusPill";
import { ReorderResultModal } from "./ReorderResultModal";
import { VipUpgradeModal } from "./VipUpgradeModal";

const TIMELINE_STEPS = [
  "Menunggu Bayar",
  "Dikemas",
  "Dikirim",
  "Selesai",
] as const;

export interface OrderDetailViewProps {
  orderId: string;
}

export function OrderDetailView({ orderId }: OrderDetailViewProps) {
  const {
    hydrated,
    role,
    settings,
    serverOffsetMs,
    refreshCart,
    refreshNotifications,
    showToast,
  } = useAppShell();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedResi, setCopiedResi] = useState(false);

  // Cancel modal (OV07)
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Complete modal (OV08)
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [vipUpgradeSpend, setVipUpgradeSpend] = useState<number | null>(null);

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
          : "Gagal memuat detail pesanan.",
      );
    } finally {
      setLoading(false);
    }
  }, [orderId, role]);

  useEffect(() => {
    if (!hydrated) return;
    void loadOrder();
  }, [hydrated, loadOrder]);

  async function handleCopyResi(resi: string) {
    const ok = await copyTextToClipboard(resi);
    if (ok) {
      setCopiedResi(true);
      showToast("Nomor resi disalin.", "success");
      window.setTimeout(() => setCopiedResi(false), 2000);
    } else {
      showToast("Gagal menyalin resi. Silakan salin manual.", "error");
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
      showToast("Pesanan dibatalkan dan stok dikembalikan.", "info");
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

  async function handleConfirmComplete() {
    if (!order || completing) return;
    setCompleting(true);
    setCompleteError(null);
    try {
      const result = await orderService.completeOrder(order.id);
      setOrder(result.order);
      setCompleteOpen(false);
      await refreshNotifications();
      if (result.upgraded_to_vip) {
        setVipUpgradeSpend(result.new_lifetime_spend);
      } else {
        showToast(
          `Pesanan selesai! +${formatRupiah(result.exp_added)} EXP ditambahkan.`,
          "success",
        );
      }
    } catch (err: unknown) {
      setCompleteError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyelesaikan pesanan.",
      );
    } finally {
      setCompleting(false);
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
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20 space-y-6">
        <Skeleton className="h-6 w-56 rounded-[6px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-5">
            <Skeleton className="h-44 w-full rounded-[16px]" />
            <Skeleton className="h-60 w-full rounded-[16px]" />
            <Skeleton className="h-36 w-full rounded-[16px]" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-72 w-full rounded-[16px]" />
          </div>
        </div>
      </div>
    );
  }

  if (role === "GUEST" || role === "ADMIN") {
    return <AccountRoleGate role={role} nextPath={`/orders/${orderId}`} />;
  }

  if (errorMessage || !order) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <ErrorState
          title="Pesanan tidak ditemukan"
          description={errorMessage ?? "Detail pesanan tidak dapat dimuat."}
          onRetry={() => void loadOrder()}
        />
      </div>
    );
  }

  const meta = ORDER_STATUS_META[order.status];
  const isPending = order.status === "PENDING_PAYMENT";
  const isShipped = order.status === "SHIPPED";
  const isCompleted = order.status === "COMPLETED";
  const isFailed = order.status === "CANCELLED" || order.status === "EXPIRED";
  const trackingUrl = getCourierTrackingUrl(order.courier_code);
  const waHref = buildWaLink(
    settings.cs_wa_number,
    `Halo Admin Kofu, saya ingin bertanya mengenai pesanan ${order.order_number}.`,
  );

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-28 lg:pb-20 space-y-6">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-[13px] text-[#5E585A]"
      >
        <Link
          href="/orders"
          className="inline-flex items-center min-h-[44px] -my-2 font-medium hover:text-[#171516]"
        >
          Pesanan Saya
        </Link>
        <ChevronRight className="h-4 w-4 text-[#D7D0CE]" aria-hidden="true" />
        <span className="font-semibold text-[#171516] tabular-nums">
          {order.order_number}
        </span>
      </nav>

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE8E6]">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[22px] md:text-[28px] font-bold text-[#171516] tabular-nums">
              {order.order_number}
            </h1>
            <OrderStatusPill status={order.status} />
          </div>
          <p className="text-[13px] text-[#5E585A] tabular-nums">
            Dipesan pada {formatOrderDateTime(order.created_at)}
          </p>
        </div>
        {order.applied_tier === "MEMBER_VIP" ? (
          <Badge variant="vip">
            <Crown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Harga Member VIP</span>
          </Badge>
        ) : null}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* Status & Shipping Card */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-5">
            <div className="space-y-1">
              <h2 className="text-[17px] font-bold text-[#171516]">
                Status &amp; Pengiriman
              </h2>
              <p className="text-[13px] text-[#5E585A]">{meta.description}</p>
            </div>

            {/* Compact Timeline */}
            {meta.stepIndex >= 0 ? (
              <ol className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {TIMELINE_STEPS.map((label, idx) => {
                  const done = idx < meta.stepIndex;
                  const current = idx === meta.stepIndex;
                  return (
                    <li
                      key={label}
                      className={[
                        "rounded-[12px] border px-3 py-2.5 flex items-center gap-2",
                        current
                          ? "border-[#9E475C] bg-[#F9EFF1] text-[#84384B]"
                          : done
                            ? "border-[#C6E8D5] bg-[#E8F7EF]/60 text-[#156E42]"
                            : "border-[#ECE8E6] bg-[#F7F5F3] text-[#6E686A]",
                      ].join(" ")}
                    >
                      <span
                        className={[
                          "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[12px] font-bold",
                          current
                            ? "bg-[#9E475C] text-white"
                            : done
                              ? "bg-[#156E42] text-white"
                              : "bg-white text-[#6E686A] border border-[#D7D0CE]",
                        ].join(" ")}
                      >
                        {done ? (
                          <Check className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          idx + 1
                        )}
                      </span>
                      <span className="text-[12px] font-semibold leading-tight">
                        {label}
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <div className="rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3.5 flex items-start gap-2.5 text-[13px] text-[#B91C1C]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p>
                  {order.cancel_reason ??
                    "Pesanan ini tidak dapat dilanjutkan karena dibatalkan atau kedaluwarsa."}
                </p>
              </div>
            )}

            {/* Pending countdown banner */}
            {isPending ? (
              <div className="rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <span className="text-[13px] font-medium text-[#8C5200]">
                  Selesaikan pembayaran sebelum {formatOrderDateTime(order.expires_at)}
                </span>
                <CountdownTimer
                  targetIsoTime={order.expires_at}
                  serverOffsetMs={serverOffsetMs}
                  expiredLabel="Waktu Habis"
                  tone="rose"
                />
              </div>
            ) : null}

            {/* Shipped Auto-Complete / Hold banner */}
            {isShipped ? (
              order.is_auto_complete_held ? (
                <div className="rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-4 flex items-start gap-3 text-[13px] text-[#8C5200]">
                  <Clock className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      Penyelesaian Otomatis Sedang Ditahan Admin
                    </p>
                    <p className="leading-relaxed">
                      {order.hold_reason ??
                        "Tim Kofu sedang membantu memantau pengiriman paket Anda."}
                    </p>
                  </div>
                </div>
              ) : order.auto_complete_at ? (
                <div className="rounded-[12px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-semibold text-[#755223]">
                      Otomatis Selesai Jika Belum Dikonfirmasi
                    </p>
                    <p className="text-[12px] text-[#5E585A] tabular-nums">
                      Estimasi tiba ({order.estimated_delivery_days} hari) + 48
                      jam masa tunggu: {formatOrderDateTime(order.auto_complete_at)}
                    </p>
                  </div>
                  <CountdownTimer
                    targetIsoTime={order.auto_complete_at}
                    serverOffsetMs={serverOffsetMs}
                    expiredLabel="Segera Selesai"
                    tone="vip"
                    className="self-start sm:self-center"
                  />
                </div>
              ) : null
            ) : null}

            {/* Completed EXP banner */}
            {isCompleted ? (
              <div className="rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] p-4 flex items-center gap-3 text-[#156E42]">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <p className="text-[13px] font-medium tabular-nums">
                  Pesanan selesai
                  {order.completed_at
                    ? ` pada ${formatOrderDateTime(order.completed_at)}`
                    : ""}
                  . EXP belanja sebesar{" "}
                  <strong>+{formatRupiah(order.exp_eligible_amount)}</strong>{" "}
                  telah tercatat di akun Anda.
                </p>
              </div>
            ) : null}

            {/* Courier & Tracking number (external link only) */}
            <div className="rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171516]">
                  <Truck className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
                  <span>
                    {order.courier_name} {order.courier_service}
                  </span>
                </div>
                <p className="text-[13px] text-[#5E585A] tabular-nums">
                  Nomor Resi:{" "}
                  <strong className="text-[#171516]">
                    {order.tracking_number ?? "Belum tersedia"}
                  </strong>
                </p>
                {order.shipped_at ? (
                  <p className="text-[12px] text-[#6E686A] tabular-nums">
                    Dikirim: {formatOrderDateTime(order.shipped_at)}
                  </p>
                ) : null}
              </div>

              {order.tracking_number ? (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() =>
                      void handleCopyResi(order.tracking_number ?? "")
                    }
                  >
                    {copiedResi ? (
                      <>
                        <Check className="h-4 w-4 text-[#156E42]" aria-hidden="true" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        <span>Salin Resi</span>
                      </>
                    )}
                  </Button>
                  <a
                    href={trackingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-[12px] bg-white border border-[#ECE8E6] text-[13px] font-semibold text-[#171516] hover:bg-[#F5EAEB] transition-colors"
                  >
                    <span>Cek di Kurir</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </div>
              ) : null}
            </div>
          </section>

          {/* Items list */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
            <h2 className="text-[17px] font-bold text-[#171516]">
              Daftar Produk Pesanan
            </h2>
            <div className="divide-y divide-[#ECE8E6]">
              {order.items.map((item) => {
                const imgSrc = resolveSafeImageSrc(item.image_url_snapshot);
                return (
                <div
                  key={item.id}
                  className="py-4 first:pt-1 last:pb-1 flex gap-3.5 items-start"
                >
                  <Link
                    href={`/products/${item.product_slug}`}
                    className="relative aspect-[3/4] w-[72px] shrink-0 overflow-hidden rounded-[10px] bg-[#F7F5F3]"
                  >
                    {imgSrc ? (
                      <Image
                        src={imgSrc}
                        alt={item.product_name_snapshot}
                        fill
                        sizes="72px"
                        className="object-cover"
                      />
                    ) : (
                      <ImagePlaceholder
                        icon="package"
                        iconClassName="h-6 w-6"
                        label={item.product_name_snapshot}
                      />
                    )}
                  </Link>
                  <div className="flex-1 min-w-0 space-y-1">
                    <Link
                      href={`/products/${item.product_slug}`}
                      className="text-[14px] md:text-[15px] font-semibold text-[#171516] hover:text-[#9E475C] transition-colors"
                    >
                      {item.product_name_snapshot}
                    </Link>
                    <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#5E585A]">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-3 w-3 rounded-full border border-[#171516]/15 shrink-0"
                          style={{ backgroundColor: item.color_hex_snapshot }}
                          aria-hidden="true"
                        />
                        {item.color_snapshot}
                      </span>
                      <span className="text-[#D7D0CE]" aria-hidden="true">
                        ·
                      </span>
                      <span>Ukuran {item.size_snapshot}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <span className="text-[13px] text-[#5E585A] tabular-nums">
                        {formatRupiah(item.unit_price)} × {item.qty}
                      </span>
                      <span className="text-[14px] font-bold text-[#171516] tabular-nums">
                        {formatRupiah(item.line_total)}
                      </span>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
          </section>

          {/* Shipping address */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-3">
            <h2 className="text-[17px] font-bold text-[#171516]">
              Alamat Pengiriman
            </h2>
            <div className="space-y-1 text-[13px] md:text-[14px] text-[#5E585A]">
              <div className="flex flex-wrap items-center gap-2 text-[#171516]">
                <MapPin className="h-4 w-4 text-[#9E475C] shrink-0" aria-hidden="true" />
                <span className="font-bold">
                  {order.shipping_address.label}
                </span>
                <span className="text-[#D7D0CE]" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold">
                  {order.shipping_address.recipient_name}
                </span>
              </div>
              <p className="pl-6 tabular-nums">
                +{order.shipping_address.phone}
              </p>
              <p className="pl-6 leading-relaxed">
                {order.shipping_address.address_detail}
              </p>
              <p className="pl-6">
                {order.shipping_address.district_name},{" "}
                {order.shipping_address.city_name},{" "}
                {order.shipping_address.province_name}{" "}
                {order.shipping_address.postal_code}
              </p>
            </div>
            {order.notes ? (
              <div className="mt-3 pt-3 border-t border-[#ECE8E6] text-[13px] text-[#5E585A]">
                <span className="font-semibold text-[#171516]">Catatan: </span>
                {order.notes}
              </div>
            ) : null}
          </section>
        </div>

        {/* Right column (4 cols): Payment summary & Actions */}
        <aside className="lg:col-span-4 lg:sticky lg:top-[116px] space-y-4">
          <div className="rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6] p-5 space-y-5">
            <h2 className="text-[18px] font-bold text-[#171516]">
              Ringkasan Pembayaran
            </h2>

            <div className="space-y-2.5 text-[14px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5E585A]">Metode</span>
                <span className="font-semibold text-[#171516] text-right">
                  {order.payment.method_label}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5E585A]">Subtotal Produk</span>
                <span className="font-semibold text-[#171516] tabular-nums">
                  {formatRupiah(order.subtotal)}
                </span>
              </div>
              {order.discount_amount > 0 ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#5E585A]">
                    Diskon{" "}
                    {order.voucher_code_snapshot
                      ? `(${order.voucher_code_snapshot})`
                      : ""}
                  </span>
                  <span className="font-semibold text-[#156E42] tabular-nums">
                    -{formatRupiah(order.discount_amount)}
                  </span>
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5E585A]">
                  Ongkir ({order.courier_name} {order.courier_service})
                </span>
                <span className="font-semibold text-[#171516] tabular-nums">
                  {formatRupiah(order.shipping_cost)}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-[#ECE8E6] flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-bold text-[#171516]">
                Total Bayar
              </span>
              <span className="text-[22px] font-bold text-[#171516] tabular-nums">
                {formatRupiah(order.grand_total)}
              </span>
            </div>

            {order.exp_eligible_amount > 0 ? (
              <div className="rounded-[12px] bg-[#F8F3EA] border border-[#E5D4B7] px-3.5 py-2.5 flex items-center gap-2.5">
                <Crown className="h-4 w-4 text-[#755223] shrink-0" aria-hidden="true" />
                <p className="text-[12px] font-medium text-[#755223] tabular-nums">
                  {isCompleted
                    ? `EXP tercatat: +${formatRupiah(order.exp_eligible_amount)}`
                    : `Estimasi EXP: +${formatRupiah(order.exp_eligible_amount)} saat selesai`}
                </p>
              </div>
            ) : null}

            {/* Contextual CTAs */}
            <div className="space-y-2.5 pt-1">
              {isPending ? (
                <>
                  <Link href={`/orders/${order.id}/pay`} className="block">
                    <Button variant="primary" size="lg" fullWidth>
                      Lanjut Pembayaran
                    </Button>
                  </Link>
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
                </>
              ) : null}

              {isShipped ? (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => {
                    setCompleteError(null);
                    setCompleteOpen(true);
                  }}
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Pesanan Diterima</span>
                </Button>
              ) : null}

              {isFailed ? (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  fullWidth
                  disabled={reordering}
                  onClick={() => void handleReorder()}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {reordering ? "Menyalin..." : "Ulangi Transaksi"}
                  </span>
                </Button>
              ) : null}

              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[12px] bg-[#EEF5F0] border border-[#DCEAE1] text-[14px] font-semibold text-[#1F5E3E] hover:bg-[#1F5E3E] hover:text-white transition-colors"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                <span>Tanya Admin via WhatsApp</span>
              </a>
            </div>
          </div>
        </aside>
      </div>

      <CancelOrderDialog
        open={cancelOpen}
        orderNumber={order.order_number}
        submitting={cancelling}
        errorMessage={cancelError}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => void handleConfirmCancel(reason)}
      />

      <CompleteOrderDialog
        open={completeOpen}
        orderNumber={order.order_number}
        expEligibleAmount={order.exp_eligible_amount}
        submitting={completing}
        errorMessage={completeError}
        onClose={() => setCompleteOpen(false)}
        onConfirm={() => void handleConfirmComplete()}
      />

      <VipUpgradeModal
        open={vipUpgradeSpend !== null}
        newLifetimeSpend={vipUpgradeSpend ?? 0}
        onClose={() => setVipUpgradeSpend(null)}
      />

      <ReorderResultModal
        open={Boolean(reorderResult)}
        result={reorderResult}
        onClose={() => setReorderResult(null)}
      />
    </div>
  );
}
