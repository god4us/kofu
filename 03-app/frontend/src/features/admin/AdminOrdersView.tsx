"use client";

import { useCallback, useEffect, useState } from "react";
import { Package, Search, Truck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { OrderStatusPill } from "@/features/orders/OrderStatusPill";
import { formatOrderDate } from "@/features/orders/orderHelpers";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import { type OrderDetail, type OrderStatus } from "@/services/schemas";
import { AdminOrderDrawer } from "./AdminOrderDrawer";

type OrderTab = OrderStatus | "ALL" | "HELD";

const ORDER_TABS: Array<{ value: OrderTab; label: string }> = [
  { value: "ALL", label: "Semua" },
  { value: "PENDING_PAYMENT", label: "Menunggu Bayar" },
  { value: "PAID", label: "Dibayar" },
  { value: "PROCESSED", label: "Diproses" },
  { value: "SHIPPED", label: "Dikirim" },
  { value: "HELD", label: "Ditahan / Hold" },
  { value: "COMPLETED", label: "Selesai" },
  { value: "CANCELLED", label: "Dibatalkan" },
  { value: "EXPIRED", label: "Kedaluwarsa" },
];

export function AdminOrdersView() {
  const { showToast } = useAppShell();
  const [orders, setOrders] = useState<OrderDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OrderTab>("ALL");
  const [query, setQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<OrderDetail | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const list = await adminService.getAdminOrders({
        q: query,
        status: activeTab,
      });
      setOrders(list);
    } catch (err: unknown) {
      setOrders([]);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat daftar pesanan.",
      );
    } finally {
      setLoading(false);
    }
  }, [query, activeTab]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Manajemen Pesanan
        </h1>
        <p className="text-[14px] text-[#5E585A]">
          Proses pesanan masuk, input nomor resi kurir, tahan selesai otomatis
          bila diperlukan, dan pantau pembayaran.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {ORDER_TABS.map((tab) => {
          const active = activeTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => setActiveTab(tab.value)}
              className={[
                "min-h-[44px] px-4 rounded-full border text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer",
                active
                  ? "bg-[#171516] text-white border-[#171516]"
                  : "bg-white text-[#5E585A] border-[#ECE8E6] hover:text-[#171516]",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-4">
        <div className="relative flex items-center">
          <Search
            className="h-4 w-4 text-[#6E686A] absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nomor pesanan (#KFU-...), nama penerima, atau nomor WhatsApp..."
            aria-label="Cari pesanan"
            className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] placeholder:text-[#6E686A] focus:bg-white focus:border-[#9E475C]"
          />
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24 w-full rounded-[16px]" />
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
          title="Tidak ada pesanan pada filter ini"
          description="Coba pilih tab status lain atau hapus kata kunci pencarian."
        />
      ) : (
        <>
          {/* Mobile Compact Cards (M018) */}
          <div className="md:hidden space-y-3">
            {orders.map((order) => (
              <article
                key={order.id}
                className="rounded-[16px] border border-[#ECE8E6] bg-white p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[14px] font-bold text-[#171516] tabular-nums">
                      {order.order_number}
                    </p>
                    <p className="text-[12px] text-[#5E585A]">
                      {order.shipping_address.recipient_name} ·{" "}
                      <span className="tabular-nums">
                        +{order.shipping_address.phone}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <OrderStatusPill status={order.status} compact />
                    {order.is_auto_complete_held ? (
                      <Badge variant="warning">Hold</Badge>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#ECE8E6]">
                  <div>
                    <p className="text-[12px] text-[#6E686A]">
                      {formatOrderDate(order.created_at)}
                    </p>
                    <p className="text-[15px] font-bold text-[#171516] tabular-nums">
                      {formatRupiah(order.grand_total)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant={
                      order.status === "PAID" || order.status === "PROCESSED"
                        ? "primary"
                        : "secondary"
                    }
                    onClick={() => setSelectedOrder(order)}
                  >
                    {order.status === "PAID"
                      ? "Proses"
                      : order.status === "PROCESSED"
                        ? "Input Resi"
                        : "Kelola"}
                  </Button>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Full-Width Table */}
          <section className="hidden md:block rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                    <th className="py-3 px-4">No. Pesanan</th>
                    <th className="py-3 px-4">Pembeli &amp; WA</th>
                    <th className="py-3 px-4">Kurir / Resi</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECE8E6] text-[14px]">
                  {orders.map((order) => (
                    <tr key={order.id} className="hover:bg-[#F7F5F3]/60">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#171516] tabular-nums">
                          {order.order_number}
                        </p>
                        <p className="text-[12px] text-[#6E686A]">
                          {formatOrderDate(order.created_at)}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#171516]">
                          {order.shipping_address.recipient_name}
                        </p>
                        <p className="text-[12px] text-[#5E585A] tabular-nums">
                          +{order.shipping_address.phone}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[13px] whitespace-nowrap">
                        <p className="font-medium text-[#171516]">
                          {order.courier_name} {order.courier_service}
                        </p>
                        <p className="text-[12px] text-[#5E585A] tabular-nums inline-flex items-center gap-1">
                          {order.tracking_number ? (
                            <>
                              <Truck className="h-3 w-3" aria-hidden="true" />
                              {order.tracking_number}
                            </>
                          ) : (
                            "Belum ada resi"
                          )}
                        </p>
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#171516] tabular-nums whitespace-nowrap">
                        {formatRupiah(order.grand_total)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <OrderStatusPill status={order.status} compact />
                          {order.is_auto_complete_held ? (
                            <Badge variant="warning">Hold</Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          variant={
                            order.status === "PAID" ||
                            order.status === "PROCESSED"
                              ? "primary"
                              : "secondary"
                          }
                          onClick={() => setSelectedOrder(order)}
                        >
                          {order.status === "PAID"
                            ? "Proses"
                            : order.status === "PROCESSED"
                              ? "Input Resi"
                              : "Detail"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      <AdminOrderDrawer
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdated={(updated, msg) => {
          setSelectedOrder(updated);
          showToast(msg, "success");
          void loadOrders();
        }}
      />
    </div>
  );
}
