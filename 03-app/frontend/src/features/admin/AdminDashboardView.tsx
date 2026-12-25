"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Crown,
  Download,
  LayoutTemplate,
  Package,
  Settings,
  TrendingUp,
} from "lucide-react";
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
import {
  type AdminDashboardSummary,
  type OrderDetail,
} from "@/services/schemas";
import { AdminExportWaModal } from "./AdminExportWaModal";
import { AdminOrderDrawer } from "./AdminOrderDrawer";

export function AdminDashboardView() {
  const { showToast } = useAppShell();
  const [summary, setSummary] = useState<AdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<OrderDetail | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await adminService.getDashboardSummary();
      setSummary(data);
    } catch (err: unknown) {
      setSummary(null);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat ringkasan dashboard.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-48 rounded-[8px]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-[16px]" />
          ))}
        </div>
        <Skeleton className="h-14 w-full rounded-[16px]" />
        <Skeleton className="h-72 w-full rounded-[16px]" />
      </div>
    );
  }

  if (errorMessage || !summary) {
    return (
      <ErrorState
        title="Gagal memuat Dashboard"
        description={errorMessage ?? "Data ringkasan belum tersedia."}
        onRetry={() => void loadDashboard()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Dashboard Operasional
        </h1>
        <p className="text-[14px] text-[#5E585A]">
          Pantau penjualan, antrean pesanan, pelanggan VIP, dan stok yang perlu
          diisi ulang.
        </p>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-[#5E585A]">
            <span className="text-[13px] font-medium">Omzet Hari Ini</span>
            <TrendingUp className="h-4 w-4 text-[#156E42]" aria-hidden="true" />
          </div>
          <p className="text-[22px] font-bold text-[#171516] tabular-nums">
            {formatRupiah(summary.today_revenue)}
          </p>
        </div>

        <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-2">
          <div className="flex items-center justify-between text-[#5E585A]">
            <span className="text-[13px] font-medium">
              Pesanan Perlu Diproses
            </span>
            <Package className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
          </div>
          <p className="text-[24px] font-bold text-[#171516] tabular-nums">
            {summary.orders_to_process}
          </p>
        </div>

        <div className="rounded-[16px] border border-[#E5D4B7] bg-[#F8F3EA] p-5 space-y-2">
          <div className="flex items-center justify-between text-[#755223]">
            <span className="text-[13px] font-medium">Total Member VIP</span>
            <Crown className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-[24px] font-bold text-[#755223] tabular-nums">
            {summary.total_vip_members}
          </p>
        </div>

        <div className="rounded-[16px] border border-[#F5DDB5] bg-[#FEF4E4] p-5 space-y-2">
          <div className="flex items-center justify-between text-[#8C5200]">
            <span className="text-[13px] font-medium">Varian Stok Menipis</span>
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-[24px] font-bold text-[#8C5200] tabular-nums">
            {summary.low_stock_sku_count}
          </p>
        </div>
      </div>

      {/* Horizontal Quick Action Bar */}
      <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-4 flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          variant="whatsapp"
          onClick={() => setExportOpen(true)}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">
            Export WA Opt-In CSV ({summary.wa_opt_in_count})
          </span>
        </Button>

        <Link href="/admin/settings">
          <Button variant="secondary">
            <Settings className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
            <span className="tabular-nums">
              Ambang VIP: {formatRupiah(summary.vip_threshold_amount)}
            </span>
          </Button>
        </Link>

        <Link href="/admin/cms">
          <Button variant="secondary">
            <LayoutTemplate className="h-4 w-4 text-[#5E585A]" aria-hidden="true" />
            <span>Kelola Banner &amp; FAQ</span>
          </Button>
        </Link>
      </div>

      {/* Full-width Recent Orders Table */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ECE8E6] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[17px] font-bold text-[#171516]">
            Pesanan Masuk &amp; Pengiriman
          </h2>
          <Link
            href="/admin/orders"
            className="inline-flex items-center min-h-[44px] text-[13px] font-semibold text-[#84384B] hover:underline"
          >
            Lihat Semua Pesanan
          </Link>
        </div>

        {summary.recent_orders.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Package className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada pesanan masuk"
              description="Pesanan pelanggan akan muncul di sini secara otomatis."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                  <th className="py-3 px-4">No. Pesanan</th>
                  <th className="py-3 px-4">Pembeli</th>
                  <th className="py-3 px-4">Tanggal</th>
                  <th className="py-3 px-4">Total</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E6] text-[14px]">
                {summary.recent_orders.map((order) => (
                  <tr key={order.id} className="hover:bg-[#F7F5F3]/60">
                    <td className="py-3 px-4 font-semibold text-[#171516] tabular-nums whitespace-nowrap">
                      {order.order_number}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#171516]">
                        {order.shipping_address.recipient_name}
                      </p>
                      <p className="text-[12px] text-[#5E585A] tabular-nums">
                        +{order.shipping_address.phone}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-[13px] text-[#5E585A] whitespace-nowrap">
                      {formatOrderDate(order.created_at)}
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
        )}
      </section>

      {/* Low Stock Warning Strip */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-5 w-5 text-[#8C5200]"
              aria-hidden="true"
            />
            <h2 className="text-[16px] font-bold text-[#171516]">
              Peringatan Stok Menipis (5 pcs atau kurang)
            </h2>
          </div>
          <Link
            href="/admin/products"
            className="inline-flex items-center min-h-[44px] text-[13px] font-semibold text-[#84384B] hover:underline"
          >
            Kelola Stok Produk
          </Link>
        </div>

        {summary.low_stock_variants.length === 0 ? (
          <p className="text-[13px] text-[#5E585A]">
            Seluruh varian produk aktif saat ini memiliki stok aman.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {summary.low_stock_variants.map((item) => (
              <Link
                key={item.variant_id}
                href={`/admin/products/editor?id=${encodeURIComponent(item.product_id)}`}
                className="rounded-[12px] border border-[#F5DDB5] bg-[#FEF4E4]/65 p-3.5 hover:bg-[#FEF4E4] transition-colors space-y-1"
              >
                <p className="text-[13px] font-semibold text-[#171516] line-clamp-1">
                  {item.product_name}
                </p>
                <p className="text-[12px] text-[#5E585A]">
                  {item.color_name} · {item.size_label}
                </p>
                <div className="pt-1 flex items-center justify-between">
                  <span className="text-[12px] font-mono text-[#6E686A]">
                    {item.sku}
                  </span>
                  <Badge variant={item.stock_qty === 0 ? "danger" : "warning"}>
                    <span className="tabular-nums">
                      {item.stock_qty === 0
                        ? "Habis"
                        : `Sisa ${item.stock_qty}`}
                    </span>
                  </Badge>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      <AdminOrderDrawer
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdated={(updated, msg) => {
          setSelectedOrder(updated);
          showToast(msg, "success");
          void loadDashboard();
        }}
      />

      <AdminExportWaModal
        open={exportOpen}
        optInCount={summary.wa_opt_in_count}
        onClose={() => setExportOpen(false)}
        onExported={(filename, count) => {
          showToast(`Berhasil mengunduh ${filename} (${count} kontak).`, "success");
        }}
      />
    </div>
  );
}
