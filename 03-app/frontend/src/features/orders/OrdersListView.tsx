"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Crown,
  Package,
  RotateCcw,
  Truck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolveSafeImageSrc } from "@/lib/media";
import { AccountNav } from "@/features/account/AccountNav";
import { AccountRoleGate } from "@/features/account/AccountRoleGate";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { orderService } from "@/services/orderService";
import {
  type OrderCounts,
  type OrderDetail,
  type OrderGroup,
  type ReorderResult,
  OrderGroupSchema,
} from "@/services/schemas";
import { CompleteOrderDialog } from "./CompleteOrderDialog";
import { formatOrderDate } from "./orderHelpers";
import { OrderStatusPill } from "./OrderStatusPill";
import { ReorderResultModal } from "./ReorderResultModal";
import { VipUpgradeModal } from "./VipUpgradeModal";

const ORDER_TABS: Array<{ value: OrderGroup; label: string }> = [
  { value: "active", label: "Aktif" },
  { value: "completed", label: "Selesai" },
  { value: "failed", label: "Batal / Gagal" },
];

const EMPTY_COPY: Record<
  OrderGroup,
  { title: string; description: string }
> = {
  active: {
    title: "Belum ada pesanan aktif",
    description:
      "Pesanan yang sedang menunggu pembayaran, dikemas, atau dikirim akan tampil di tab ini.",
  },
  completed: {
    title: "Belum ada pesanan selesai",
    description:
      "Setelah pesanan diterima, riwayat belanja dan perolehan EXP Member VIP Anda tercatat di sini.",
  },
  failed: {
    title: "Tidak ada pesanan batal atau gagal",
    description:
      "Semua transaksi yang dibatalkan atau melewati batas pembayaran akan muncul di sini.",
  },
};

export function OrdersListView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    hydrated,
    role,
    serverOffsetMs,
    mockScenario,
    refreshCart,
    refreshNotifications,
    showToast,
  } = useAppShell();

  const rawGroup = searchParams.get("group");
  const parsedGroup = OrderGroupSchema.safeParse(rawGroup);
  const activeGroup: OrderGroup = parsedGroup.success
    ? parsedGroup.data
    : "active";

  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [counts, setCounts] = useState<OrderCounts>({
    active: 0,
    completed: 0,
    failed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Complete order dialog (OV08)
  const [completeTarget, setCompleteTarget] = useState<OrderDetail | null>(null);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [vipUpgradeSpend, setVipUpgradeSpend] = useState<number | null>(null);

  // Reorder dialog (OV09)
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [reorderResult, setReorderResult] = useState<ReorderResult | null>(null);

  const loadOrders = useCallback(async () => {
    if (role === "GUEST" || role === "ADMIN") {
      setOrders([]);
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      if (mockScenario === "error") {
        throw new HttpClientError({
          message:
            "Gagal memuat riwayat pesanan saat ini. Silakan coba lagi. (Kode Ref: KFU92B4D)",
          status: 500,
          code: "MOCK_ORDERS_ERROR",
          requestId: "kfu92b4d-mock-500",
        });
      }
      const data = await orderService.getOrders({
        group: activeGroup,
        page: 1,
        limit: 20,
      });
      setOrders(data.items);
      setCounts(data.counts);
    } catch (err: unknown) {
      setOrders([]);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat daftar pesanan. Silakan muat ulang.",
      );
    } finally {
      setLoading(false);
    }
  }, [role, activeGroup, mockScenario]);

  useEffect(() => {
    if (!hydrated) return;
    void loadOrders();
  }, [hydrated, loadOrders]);

  function handleTabChange(nextGroup: OrderGroup) {
    if (nextGroup === activeGroup) return;
    router.push(`/orders?group=${nextGroup}`);
  }

  async function handleConfirmComplete() {
    if (!completeTarget || completing) return;
    setCompleting(true);
    setCompleteError(null);
    try {
      const result = await orderService.completeOrder(completeTarget.id);
      setCompleteTarget(null);
      await refreshNotifications();
      if (result.upgraded_to_vip) {
        setVipUpgradeSpend(result.new_lifetime_spend);
      } else {
        showToast(
          `Pesanan selesai! +${formatRupiah(result.exp_added)} EXP ditambahkan.`,
          "success",
        );
      }
      await loadOrders();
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

  async function handleReorder(order: OrderDetail) {
    if (reorderingId) return;
    setReorderingId(order.id);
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
      setReorderingId(null);
    }
  }

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20">
        <Skeleton className="h-8 w-52 rounded-[8px] mb-6" />
        <Skeleton className="h-64 w-full rounded-[16px]" />
      </div>
    );
  }

  if (role === "GUEST" || role === "ADMIN") {
    return <AccountRoleGate role={role} nextPath="/orders" />;
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-28 lg:pb-20 space-y-6">
      <div className="pb-4 border-b border-[#ECE8E6]">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Pesanan Saya
        </h1>
        <p className="text-[14px] text-[#5E585A] mt-0.5">
          Pantau status pembayaran, resi pengiriman, dan riwayat belanja Anda.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <AccountNav />

        <div className="w-full flex-1 min-w-0 space-y-5">
          {/* 3 Tabs synced with URL ?group=active|completed|failed */}
          <div
            role="tablist"
            aria-label="Filter status pesanan"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          >
            {ORDER_TABS.map((tab) => {
              const active = activeGroup === tab.value;
              const count = counts[tab.value];
              return (
                <button
                  key={tab.value}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => handleTabChange(tab.value)}
                  className={[
                    "inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-[13px] font-semibold border whitespace-nowrap transition-colors cursor-pointer",
                    active
                      ? "bg-[#171516] text-white border-[#171516]"
                      : "bg-[#F7F5F3] text-[#5E585A] border-[#ECE8E6] hover:text-[#171516]",
                  ].join(" ")}
                >
                  <span>{tab.label}</span>
                  <span
                    className={[
                      "inline-flex items-center justify-center min-w-[22px] h-[20px] px-1.5 rounded-full text-[12px] font-semibold tabular-nums",
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-[#5E585A]",
                    ].join(" ")}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Content states */}
          {loading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((idx) => (
                <Skeleton key={idx} className="h-[188px] w-full rounded-[16px]" />
              ))}
            </div>
          ) : errorMessage ? (
            <ErrorState
              title="Gagal memuat pesanan"
              description={errorMessage}
              onRetry={() => void loadOrders()}
            />
          ) : orders.length === 0 ? (
            <EmptyState
              icon={<Package className="h-6 w-6" aria-hidden="true" />}
              title={EMPTY_COPY[activeGroup].title}
              description={EMPTY_COPY[activeGroup].description}
              action={
                <Link
                  href="/catalog"
                  className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
                >
                  Jelajahi Katalog
                </Link>
              }
            />
          ) : (
            <div className="space-y-4">
              {orders.map((order) => {
                const firstItem = order.items[0];
                const extraCount = order.items.length - 1;
                const isPending = order.status === "PENDING_PAYMENT";
                const isShipped = order.status === "SHIPPED";
                const isCompleted = order.status === "COMPLETED";
                const isFailed =
                  order.status === "CANCELLED" || order.status === "EXPIRED";

                return (
                  <article
                    key={order.id}
                    className="rounded-[16px] border border-[#ECE8E6] bg-white p-4 md:p-5 space-y-4"
                  >
                    {/* Card top row */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECE8E6]">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="text-[14px] font-bold text-[#171516] tabular-nums">
                          {order.order_number}
                        </span>
                        <span className="text-[#D7D0CE]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[13px] text-[#5E585A]">
                          {formatOrderDate(order.created_at)}
                        </span>
                      </div>
                      <OrderStatusPill status={order.status} />
                    </div>

                    {/* Product preview */}
                    <div className="flex gap-3.5 items-start">
                      {firstItem ? (
                        <Link
                          href={`/orders/${order.id}`}
                          className="relative aspect-[3/4] w-[68px] shrink-0 overflow-hidden rounded-[10px] bg-[#F7F5F3]"
                        >
                          {(() => {
                            const thumbSrc = resolveSafeImageSrc(
                              firstItem.image_url_snapshot,
                            );
                            return thumbSrc ? (
                              <Image
                                src={thumbSrc}
                                alt={firstItem.product_name_snapshot}
                                fill
                                sizes="68px"
                                className="object-cover"
                              />
                            ) : (
                              <ImagePlaceholder
                                icon="package"
                                iconClassName="h-5 w-5"
                                label={firstItem.product_name_snapshot}
                              />
                            );
                          })()}
                        </Link>
                      ) : null}

                      <div className="flex-1 min-w-0 space-y-1.5">
                        <Link
                          href={`/orders/${order.id}`}
                          className="inline-flex items-center min-h-[44px] text-[15px] font-semibold text-[#171516] hover:text-[#9E475C] transition-colors"
                        >
                          <span className="line-clamp-1">
                            {firstItem?.product_name_snapshot ?? "Pesanan Kofu"}
                          </span>
                        </Link>
                        {firstItem ? (
                          <p className="text-[13px] text-[#5E585A]">
                            {firstItem.color_snapshot} ·{" "}
                            {firstItem.size_snapshot} ·{" "}
                            <span className="tabular-nums">
                              x{firstItem.qty}
                            </span>
                            {extraCount > 0 ? (
                              <span className="text-[#6E686A]">
                                {" "}
                                (+{extraCount} produk lain)
                              </span>
                            ) : null}
                          </p>
                        ) : null}

                        {/* Status-specific compact info */}
                        {isPending ? (
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            <CountdownTimer
                              targetIsoTime={order.expires_at}
                              serverOffsetMs={serverOffsetMs}
                              prefixLabel="Bayar dalam"
                              expiredLabel="Kedaluwarsa"
                              tone="rose"
                            />
                          </div>
                        ) : null}

                        {isShipped ? (
                          <div className="pt-1 space-y-1.5">
                            {order.tracking_number ? (
                              <p className="inline-flex items-center gap-1.5 text-[12px] text-[#5E585A] tabular-nums">
                                <Truck
                                  className="h-3.5 w-3.5 shrink-0 text-[#171516]"
                                  aria-hidden="true"
                                />
                                <span>
                                  {order.courier_name} {order.courier_service}:{" "}
                                  <strong className="text-[#171516]">
                                    {order.tracking_number}
                                  </strong>
                                </span>
                              </p>
                            ) : null}
                            {order.is_auto_complete_held ? (
                              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF4E4] border border-[#F5DDB5] px-2.5 py-1 text-[12px] font-medium text-[#8C5200]">
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Selesai otomatis sedang ditahan Admin</span>
                              </div>
                            ) : order.auto_complete_at ? (
                              <div className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-[#F8F3EA] border border-[#E5D4B7] px-2.5 py-1 text-[12px] font-medium text-[#755223] tabular-nums">
                                <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                  Selesai otomatis{" "}
                                  {formatOrderDate(order.auto_complete_at)}
                                </span>
                              </div>
                            ) : null}
                          </div>
                        ) : null}

                        {isCompleted ? (
                          <div className="pt-1">
                            <Badge variant="vip" className="tabular-nums">
                              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                +{formatRupiah(order.exp_eligible_amount)} EXP
                              </span>
                            </Badge>
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Footer: Total + Contextual Actions */}
                    <div className="pt-3 border-t border-[#ECE8E6] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[12px] text-[#6E686A]">Total Bayar</p>
                        <p className="text-[16px] font-bold text-[#171516] tabular-nums">
                          {formatRupiah(order.grand_total)}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/orders/${order.id}`}>
                          <Button variant="secondary">Detail</Button>
                        </Link>

                        {isPending ? (
                          <Link href={`/orders/${order.id}/pay`}>
                            <Button variant="primary">Bayar Sekarang</Button>
                          </Link>
                        ) : null}

                        {isShipped ? (
                          <Button
                            type="button"
                            variant="primary"
                            onClick={() => {
                              setCompleteError(null);
                              setCompleteTarget(order);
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
                            disabled={reorderingId === order.id}
                            onClick={() => void handleReorder(order)}
                          >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                            <span>
                              {reorderingId === order.id
                                ? "Menyalin..."
                                : "Ulangi Transaksi"}
                            </span>
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <CompleteOrderDialog
        open={Boolean(completeTarget)}
        orderNumber={completeTarget?.order_number ?? ""}
        expEligibleAmount={completeTarget?.exp_eligible_amount ?? 0}
        submitting={completing}
        errorMessage={completeError}
        onClose={() => setCompleteTarget(null)}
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
