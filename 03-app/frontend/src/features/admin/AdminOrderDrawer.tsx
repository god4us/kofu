"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MapPin,
  Package,
  Truck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { resolveSafeImageSrc } from "@/lib/media";
import { OrderStatusPill } from "@/features/orders/OrderStatusPill";
import { formatOrderDateTime } from "@/features/orders/orderHelpers";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import { type OrderDetail } from "@/services/schemas";

export interface AdminOrderDrawerProps {
  order: OrderDetail | null;
  onClose: () => void;
  onUpdated: (updated: OrderDetail, message: string) => void;
}

export function AdminOrderDrawer({
  order,
  onClose,
  onUpdated,
}: AdminOrderDrawerProps) {
  const [courierCode, setCourierCode] = useState("jne");
  const [courierService, setCourierService] = useState("REG");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [holdReason, setHoldReason] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [showCancelForm, setShowCancelForm] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setCourierCode(order.courier_code || "jne");
    setCourierService(order.courier_service || "REG");
    setTrackingNumber(order.tracking_number ?? "");
    setHoldReason(order.hold_reason ?? "");
    setCancelReason("");
    setShowCancelForm(false);
    setErrorMessage(null);
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [order, onClose]);

  if (!order) return null;

  async function runAction(
    fn: () => Promise<OrderDetail>,
    successMessage: string,
  ) {
    if (busy) return;
    setBusy(true);
    setErrorMessage(null);
    try {
      const updated = await fn();
      onUpdated(updated, successMessage);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memperbarui status pesanan.",
      );
    } finally {
      setBusy(false);
    }
  }

  const isPaid = order.status === "PAID";
  const isProcessed = order.status === "PROCESSED";
  const isShipped = order.status === "SHIPPED";
  const canCancel =
    order.status === "PENDING_PAYMENT" ||
    order.status === "PAID" ||
    order.status === "PROCESSED" ||
    order.status === "SHIPPED";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end items-end md:items-stretch animate-kofu-fade"
      role="dialog"
      aria-modal="true"
      aria-label={`Kelola pesanan ${order.order_number}`}
    >
      <div
        className="fixed inset-0 bg-[#171516]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full md:max-w-[520px] max-h-[92dvh] md:max-h-[100dvh] md:h-[100dvh] bg-white rounded-t-[20px] md:rounded-none shadow-[0_12px_32px_rgba(23,21,22,0.2)] flex flex-col overflow-hidden pb-safe">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECE8E6] shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[17px] font-bold text-[#171516] tabular-nums">
                {order.order_number}
              </h2>
              <OrderStatusPill status={order.status} compact />
              {order.is_auto_complete_held ? (
                <Badge variant="warning">Ditahan</Badge>
              ) : null}
            </div>
            <p className="text-[12px] text-[#5E585A] tabular-nums">
              Versi data: v{order.version} · {formatOrderDateTime(order.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel pesanan"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[#5E585A] hover:bg-[#F7F5F3] cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto overscroll-contain-sheet p-5 space-y-5">
          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3.5 text-[13px] font-medium text-[#B91C1C]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          ) : null}

          {/* Buyer & Shipping Address */}
          <div className="rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-4 space-y-1.5 text-[13px]">
            <div className="flex items-center gap-2 text-[#171516] font-bold">
              <MapPin className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
              <span>{order.shipping_address.recipient_name}</span>
              <span className="font-normal text-[#5E585A] tabular-nums">
                (+{order.shipping_address.phone})
              </span>
            </div>
            <p className="text-[#5E585A] pl-6 leading-relaxed">
              {order.shipping_address.address_detail},{" "}
              {order.shipping_address.district_name},{" "}
              {order.shipping_address.city_name},{" "}
              {order.shipping_address.province_name}{" "}
              {order.shipping_address.postal_code}
            </p>
            {order.notes ? (
              <p className="text-[#171516] pl-6 pt-1">
                <span className="font-semibold">Catatan: </span>
                {order.notes}
              </p>
            ) : null}
          </div>

          {/* Items */}
          <div className="space-y-2.5">
            <h3 className="text-[14px] font-bold text-[#171516]">
              Produk ({order.items.length})
            </h3>
            <div className="divide-y divide-[#ECE8E6] rounded-[12px] border border-[#ECE8E6] px-3.5">
              {order.items.map((item) => {
                const imgSrc = resolveSafeImageSrc(item.image_url_snapshot);
                return (
                <div key={item.id} className="py-3 flex gap-3 items-start">
                  <div className="relative aspect-[3/4] w-[48px] shrink-0 overflow-hidden rounded-[8px] bg-[#F7F5F3]">
                    {imgSrc ? (
                      <Image
                        src={imgSrc}
                        alt={item.product_name_snapshot}
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    ) : (
                      <ImagePlaceholder
                        icon="package"
                        iconClassName="h-4 w-4"
                        label={item.product_name_snapshot}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-[#171516] line-clamp-1">
                      {item.product_name_snapshot}
                    </p>
                    <p className="text-[12px] text-[#5E585A]">
                      {item.color_snapshot} · {item.size_snapshot} ·{" "}
                      <span className="tabular-nums font-mono">
                        {item.sku_snapshot}
                      </span>
                    </p>
                    <p className="text-[13px] font-semibold text-[#171516] tabular-nums mt-0.5">
                      {formatRupiah(item.unit_price)} × {item.qty} ={" "}
                      {formatRupiah(item.line_total)}
                    </p>
                  </div>
                </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[14px] px-1 pt-1">
              <span className="text-[#5E585A]">
                Total Tagihan ({order.payment.method_label})
              </span>
              <span className="font-bold text-[#171516] tabular-nums">
                {formatRupiah(order.grand_total)}
              </span>
            </div>
          </div>

          {/* Process button (PAID -> PROCESSED) */}
          {isPaid ? (
            <div className="rounded-[12px] border border-[#EAD8DC] bg-[#F9EFF1] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[#84384B] text-[14px] font-bold">
                <Package className="h-4 w-4" aria-hidden="true" />
                <span>Pesanan Siap Diproses</span>
              </div>
              <Button
                type="button"
                variant="primary"
                fullWidth
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => adminService.processOrder(order.id, order.version),
                    `${order.order_number} diubah menjadi Sedang Dikemas.`,
                  )
                }
              >
                {busy ? "Memproses..." : "Proses Pesanan"}
              </Button>
            </div>
          ) : null}

          {/* Ship form (PROCESSED / PAID -> SHIPPED) */}
          {isProcessed || isPaid ? (
            <div className="rounded-[12px] border border-[#ECE8E6] bg-white p-4 space-y-3">
              <div className="flex items-center gap-2 text-[#171516] text-[14px] font-bold">
                <Truck className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
                <span>Input Kurir &amp; Nomor Resi</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="drawer-courier"
                    className="block text-[12px] font-semibold text-[#5E585A]"
                  >
                    Kurir
                  </label>
                  <select
                    id="drawer-courier"
                    value={courierCode}
                    onChange={(e) => setCourierCode(e.target.value)}
                    disabled={busy}
                    className="w-full min-h-[44px] px-3 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                  >
                    <option value="jne">JNE</option>
                    <option value="jnt">J&amp;T</option>
                    <option value="sicepat">SiCepat</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label
                    htmlFor="drawer-service"
                    className="block text-[12px] font-semibold text-[#5E585A]"
                  >
                    Layanan
                  </label>
                  <input
                    id="drawer-service"
                    type="text"
                    value={courierService}
                    onChange={(e) => setCourierService(e.target.value)}
                    disabled={busy}
                    placeholder="REG / EZ"
                    className="w-full min-h-[44px] px-3 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="drawer-resi"
                  className="block text-[12px] font-semibold text-[#5E585A]"
                >
                  Nomor Resi
                </label>
                <input
                  id="drawer-resi"
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  disabled={busy}
                  placeholder="Contoh: JP202604988112"
                  className="w-full min-h-[48px] px-3.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] tabular-nums text-[#171516]"
                />
              </div>

              <Button
                type="button"
                variant="primary"
                fullWidth
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () =>
                      adminService.shipOrder(order.id, {
                        version: order.version,
                        courier_code: courierCode,
                        courier_service: courierService,
                        tracking_number: trackingNumber,
                      }),
                    `Resi berhasil disimpan. ${order.order_number} kini Sedang Dikirim.`,
                  )
                }
              >
                {busy ? "Menyimpan..." : "Simpan Resi & Kirim"}
              </Button>
            </div>
          ) : null}

          {/* Shipped Controls: Hold Auto-Complete & Manual Complete */}
          {isShipped ? (
            <div className="space-y-4">
              <div className="rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="inline-flex items-center gap-1.5 text-[14px] font-bold text-[#8C5200]">
                      <Clock className="h-4 w-4" aria-hidden="true" />
                      <span>Tahan Selesai Otomatis</span>
                    </p>
                    <p className="text-[12px] text-[#8C5200]/90 leading-relaxed tabular-nums">
                      {order.auto_complete_at
                        ? `Jadwal selesai otomatis: ${formatOrderDateTime(order.auto_complete_at)}`
                        : "Aktifkan jika pembeli melapor paket terlambat."}
                    </p>
                  </div>
                  <Badge variant={order.is_auto_complete_held ? "danger" : "success"}>
                    {order.is_auto_complete_held ? "Ditahan" : "Aktif"}
                  </Badge>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="drawer-hold-reason"
                    className="block text-[12px] font-semibold text-[#8C5200]"
                  >
                    Alasan Penahanan{" "}
                    {order.is_auto_complete_held ? "(Catatan saat ini)" : "(Wajib saat menahan)"}
                  </label>
                  <textarea
                    id="drawer-hold-reason"
                    rows={2}
                    value={holdReason}
                    onChange={(e) => setHoldReason(e.target.value)}
                    disabled={busy}
                    placeholder="Contoh: Pembeli konfirmasi via WA paket belum tiba."
                    className="w-full min-h-[72px] p-3 rounded-[10px] border border-[#D4B684] bg-white text-[16px] text-[#171516]"
                  />
                </div>

                <Button
                  type="button"
                  variant={order.is_auto_complete_held ? "secondary" : "dark"}
                  fullWidth
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () =>
                        adminService.toggleOrderHold(order.id, {
                          version: order.version,
                          is_held: !order.is_auto_complete_held,
                          reason: holdReason,
                        }),
                      order.is_auto_complete_held
                        ? "Penahanan selesai otomatis dilepas."
                        : "Selesai otomatis pesanan berhasil ditahan.",
                    )
                  }
                >
                  {order.is_auto_complete_held
                    ? "Lepas Tahan Otomatis"
                    : "Aktifkan Tahan Otomatis"}
                </Button>
              </div>

              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () =>
                      adminService.completeAdminOrder(order.id, order.version),
                    `${order.order_number} diselesaikan dan EXP pelanggan ditambahkan.`,
                  )
                }
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Selesaikan Pesanan</span>
              </Button>
            </div>
          ) : null}

          {/* Cancel Order with required reason */}
          {canCancel ? (
            <div className="pt-2 border-t border-[#ECE8E6] space-y-3">
              {!showCancelForm ? (
                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  onClick={() => setShowCancelForm(true)}
                  className="text-[#B91C1C] border-[#F6CFCF] hover:bg-[#FDECEC]"
                >
                  Batalkan Pesanan
                </Button>
              ) : (
                <div className="rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-4 space-y-3">
                  <label
                    htmlFor="drawer-cancel-reason"
                    className="block text-[13px] font-bold text-[#B91C1C]"
                  >
                    Alasan Pembatalan (Wajib)
                  </label>
                  <textarea
                    id="drawer-cancel-reason"
                    rows={2}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    disabled={busy}
                    placeholder="Contoh: Permintaan pembeli / kendala stok fisik"
                    className="w-full min-h-[72px] p-3 rounded-[10px] border border-[#E5A3A3] bg-white text-[16px] text-[#171516]"
                  />
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setShowCancelForm(false)}
                    >
                      Batal
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      fullWidth
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () =>
                            adminService.cancelAdminOrder(order.id, {
                              version: order.version,
                              reason: cancelReason,
                            }),
                          `${order.order_number} dibatalkan dan stok dikembalikan.`,
                        )
                      }
                    >
                      {busy ? "Membatalkan..." : "Konfirmasi Batal"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
