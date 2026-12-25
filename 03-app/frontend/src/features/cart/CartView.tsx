"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Crown,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Trash2,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { resolveSafeImageSrc } from "@/lib/media";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { cartService } from "@/services/cartService";
import { type CartSummary } from "@/services/schemas";

function formatWeight(grams: number): string {
  if (grams >= 1000) {
    return `${(grams / 1000).toFixed(2).replace(".", ",")} kg (${grams} g)`;
  }
  return `${grams} g`;
}

export function CartView() {
  const {
    role,
    user,
    settings,
    mockScenario,
    refreshCart,
    showToast,
  } = useAppShell();

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyVariantId, setBusyVariantId] = useState<string | null>(null);
  const [clampNotice, setClampNotice] = useState<string | null>(null);

  const loadCart = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      if (mockScenario === "error") {
        throw new HttpClientError({
          message:
            "Gagal memuat keranjang belanja saat ini. Silakan coba lagi. (Kode Ref: KFU71C2A)",
          status: 500,
          code: "MOCK_CART_ERROR",
          requestId: "kfu71c2a-mock-500",
        });
      }
      if (role === "ADMIN") {
        setCart(null);
        setLoading(false);
        return;
      }
      if (role === "GUEST") {
        setCart(cartService.getLocalGuestCart());
        setLoading(false);
        return;
      }
      const data = await cartService.getCart();
      setCart(data);
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal memuat keranjang belanja. Silakan muat ulang.");
      }
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, [mockScenario, role]);

  useEffect(() => {
    void loadCart();
  }, [loadCart, role]);

  const handleUpdateQty = async (variantId: string, nextQty: number) => {
    setBusyVariantId(variantId);
    setClampNotice(null);
    try {
      const result = await cartService.updateItemQty(variantId, nextQty);
      setCart(result.cart);
      await refreshCart();
      if (result.clamped_message) {
        setClampNotice(result.clamped_message);
        showToast(result.clamped_message, "info");
      }
    } catch (err: unknown) {
      const msg =
        err instanceof HttpClientError
          ? err.message
          : "Gagal memperbarui jumlah barang.";
      setClampNotice(msg);
      showToast(msg, "error");
    } finally {
      setBusyVariantId(null);
    }
  };

  const handleRemove = async (variantId: string, productName: string) => {
    setBusyVariantId(variantId);
    setClampNotice(null);
    try {
      const updated = await cartService.removeItem(variantId);
      setCart(updated);
      await refreshCart();
      showToast(`${productName} dihapus dari keranjang.`, "info");
    } catch (err: unknown) {
      const msg =
        err instanceof HttpClientError
          ? err.message
          : "Gagal menghapus barang dari keranjang.";
      showToast(msg, "error");
    } finally {
      setBusyVariantId(null);
    }
  };

  const isAdmin = role === "ADMIN";
  const isVip = role === "MEMBER_VIP";
  const isMember = role === "MEMBER" && user !== null;
  const isGuest = role === "GUEST";

  const checkoutHref = isGuest ? "/auth/login?next=/checkout" : "/checkout";

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20 space-y-6">
        <Skeleton className="h-8 w-52 rounded-[8px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-4">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="flex gap-4 p-4 rounded-[16px] border border-[#ECE8E6]"
              >
                <Skeleton className="h-28 w-[84px] rounded-[10px] shrink-0" />
                <div className="flex-1 space-y-2.5">
                  <Skeleton className="h-5 w-2/3 rounded-[6px]" />
                  <Skeleton className="h-4 w-1/3 rounded-[6px]" />
                  <Skeleton className="h-10 w-36 rounded-[10px]" />
                </div>
              </div>
            ))}
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-64 w-full rounded-[16px]" />
          </div>
        </div>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <ErrorState
          title="Gagal memuat keranjang"
          description={errorMessage}
          onRetry={() => void loadCart()}
        />
      </div>
    );
  }

  if (isAdmin) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6 text-[#8C5200]" aria-hidden="true" />}
          title="Akun Admin tidak dapat berbelanja"
          description="Untuk menjaga pemisahan peran operasional, akun Admin tidak memiliki akses keranjang maupun checkout pelanggan. Gunakan panel Admin untuk mengelola toko."
          action={
            <Link
              href="/admin"
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-[#171516] text-white text-[14px] font-semibold hover:bg-[#2E2A2B] transition-colors"
            >
              Buka Panel Admin
            </Link>
          }
        />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-16 space-y-6">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Keranjang Belanja
        </h1>
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />}
          title="Keranjang Anda masih kosong"
          description="Jelajahi koleksi pakaian anak terbaru kami dan temukan pilihan nyaman untuk si kecil."
          action={
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
            >
              Lihat Koleksi
            </Link>
          }
        />
      </div>
    );
  }

  const threshold = settings.vip_threshold_amount;
  const currentSpend = user?.lifetime_spend ?? 0;
  const projectedSpend = currentSpend + cart.subtotal;
  const currentPct = Math.min(100, Math.round((currentSpend / threshold) * 100));
  const projectedPct = Math.min(
    100,
    Math.round((projectedSpend / threshold) * 100),
  );
  const remainingAfterCart = Math.max(0, threshold - projectedSpend);

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-32 lg:pb-20 space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#ECE8E6]">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Keranjang Belanja
        </h1>
        <p className="text-[14px] text-[#5E585A] tabular-nums">
          {cart.total_qty} barang
        </p>
      </div>

      {clampNotice ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-3.5 text-[13px] font-medium text-[#8C5200]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{clampNotice}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Cart items + VIP EXP Progress */}
        <div className="lg:col-span-8 space-y-6">
          {/* VIP EXP Progress / Status Card */}
          {isVip ? (
            <div className="rounded-[16px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 md:p-5 flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#E5D4B7] text-[#755223]">
                <Crown className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-0.5">
                <p className="text-[14px] font-semibold text-[#755223]">
                  Status Member VIP Aktif
                </p>
                <p className="text-[13px] text-[#5E585A] leading-relaxed">
                  Seluruh produk di keranjang Anda otomatis menggunakan harga
                  khusus Member VIP.
                </p>
              </div>
            </div>
          ) : isMember ? (
            <div className="rounded-[16px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 md:p-5 space-y-3">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#E5D4B7] text-[#755223]">
                  <Crown className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="text-[14px] font-semibold text-[#755223]">
                    Progres EXP Member VIP
                  </p>
                  <p className="text-[13px] text-[#5E585A] tabular-nums leading-relaxed">
                    Saat ini{" "}
                    <strong className="text-[#171516]">
                      {formatRupiah(currentSpend)}
                    </strong>{" "}
                    + estimasi keranjang{" "}
                    <strong className="text-[#9E475C]">
                      +{formatRupiah(cart.subtotal)}
                    </strong>{" "}
                    dari target {formatRupiah(threshold)}.
                  </p>
                </div>
              </div>

              <div className="relative h-2.5 w-full rounded-full bg-[#EFE6D8] overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[#E5C5CC] transition-all duration-300"
                  style={{ width: `${projectedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[#9E475C] transition-all duration-300"
                  style={{ width: `${currentPct}%` }}
                />
              </div>

              <p className="text-[12px] font-medium text-[#755223] tabular-nums">
                {remainingAfterCart === 0
                  ? "Setelah pesanan ini selesai, akun Anda otomatis naik menjadi Member VIP!"
                  : `Setelah pesanan ini selesai, sisa ${formatRupiah(remainingAfterCart)} lagi menuju Member VIP.`}
              </p>
            </div>
          ) : (
            <div className="rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6] p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#ECE8E6] text-[#84384B]">
                  <UserCheck className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-[14px] font-semibold text-[#171516]">
                    Simpan keranjang lintas perangkat
                  </p>
                  <p className="text-[13px] text-[#5E585A]">
                    Masuk atau daftar akun agar isi keranjang tersimpan dan EXP
                    belanja tercatat.
                  </p>
                </div>
              </div>
              <Link
                href="/auth/login?next=/cart"
                className="inline-flex shrink-0 items-center justify-center min-h-[44px] px-4 rounded-[12px] bg-white border border-[#ECE8E6] text-[13px] font-semibold text-[#84384B] hover:bg-[#F9EFF1] transition-colors"
              >
                Masuk / Daftar
              </Link>
            </div>
          )}

          {/* Cart items list */}
          <div className="divide-y divide-[#ECE8E6] border-t border-b border-[#ECE8E6]">
            {cart.items.map((item) => {
              const busy = busyVariantId === item.variant_id;
              return (
                <div
                  key={item.id}
                  className="py-5 flex gap-4 items-start"
                >
                  <Link
                    href={`/products/${item.product_slug}`}
                    className="relative aspect-[3/4] w-[88px] sm:w-[104px] shrink-0 overflow-hidden rounded-[12px] bg-[#F7F5F3]"
                  >
                    {(() => {
                      const imgSrc = resolveSafeImageSrc(item.image_url);
                      return imgSrc ? (
                        <Image
                          src={imgSrc}
                          alt={item.product_name}
                          fill
                          sizes="104px"
                          className="object-cover"
                        />
                      ) : (
                        <ImagePlaceholder
                          icon="package"
                          iconClassName="h-6 w-6"
                          label={item.product_name}
                        />
                      );
                    })()}
                  </Link>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/products/${item.product_slug}`}
                          className="inline-flex items-center min-h-[44px] text-[15px] font-semibold text-[#171516] hover:text-[#9E475C] transition-colors"
                        >
                          <span className="line-clamp-2">{item.product_name}</span>
                        </Link>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span className="inline-flex items-center gap-1.5 text-[13px] text-[#5E585A]">
                            <span
                              className="h-3 w-3 rounded-full border border-[#171516]/15 shrink-0"
                              style={{ backgroundColor: item.color_hex }}
                              aria-hidden="true"
                            />
                            {item.color_name}
                          </span>
                          <span className="text-[#D7D0CE]" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[13px] text-[#5E585A]">
                            Ukuran {item.size_label}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleRemove(item.variant_id, item.product_name)
                        }
                        aria-label={`Hapus ${item.product_name}`}
                        className="inline-flex h-[44px] w-[44px] -mr-2 -mt-2 shrink-0 items-center justify-center rounded-full text-[#6E686A] hover:bg-[#FDECEC] hover:text-[#B91C1C] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={[
                          "text-[15px] font-bold tabular-nums",
                          isVip ? "text-[#9E475C]" : "text-[#171516]",
                        ].join(" ")}
                      >
                        {formatRupiah(item.unit_price)}
                      </span>
                      {isVip && item.price_vip < item.price_regular ? (
                        <>
                          <span className="text-[12px] text-[#6E686A] line-through tabular-nums">
                            {formatRupiah(item.price_regular)}
                          </span>
                          <Badge variant="vip">VIP</Badge>
                        </>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="inline-flex items-center gap-1 rounded-[12px] border border-[#ECE8E6] bg-[#F7F5F3] p-0.5">
                        <button
                          type="button"
                          disabled={busy || item.qty <= 1}
                          onClick={() =>
                            void handleUpdateQty(item.variant_id, item.qty - 1)
                          }
                          aria-label={`Kurangi jumlah ${item.product_name}`}
                          className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] bg-white text-[#171516] disabled:text-[#6E686A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Minus className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <span className="min-w-[36px] text-center text-[14px] font-semibold text-[#171516] tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void handleUpdateQty(item.variant_id, item.qty + 1)
                          }
                          aria-label={`Tambah jumlah ${item.product_name}`}
                          className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] bg-white text-[#171516] disabled:text-[#6E686A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <Plus className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>

                      <div className="text-right">
                        <p className="text-[12px] text-[#6E686A] tabular-nums">
                          Stok: {item.stock_qty} pcs
                        </p>
                        <p className="text-[15px] font-bold text-[#171516] tabular-nums">
                          {formatRupiah(item.line_total)}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Order Summary (Desktop) */}
        <aside className="hidden lg:block lg:col-span-4 sticky top-[116px]">
          <div className="rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6] p-6 space-y-5">
            <h2 className="text-[18px] font-bold text-[#171516]">
              Ringkasan Belanja
            </h2>

            <div className="space-y-3 text-[14px]">
              <div className="flex items-center justify-between">
                <span className="text-[#5E585A]">
                  Subtotal ({cart.total_qty} barang)
                </span>
                <span className="font-semibold text-[#171516] tabular-nums">
                  {formatRupiah(cart.subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5E585A]">Total Berat</span>
                <span className="font-medium text-[#171516] tabular-nums">
                  {formatWeight(cart.total_weight_grams)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#5E585A]">Ongkos Kirim</span>
                <span className="text-[13px] text-[#6E686A]">
                  Dihitung di checkout
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-[#ECE8E6] flex items-baseline justify-between">
              <span className="text-[15px] font-semibold text-[#171516]">
                Total Sementara
              </span>
              <span className="text-[20px] font-bold text-[#171516] tabular-nums">
                {formatRupiah(cart.subtotal)}
              </span>
            </div>

            <Link href={checkoutHref} className="block">
              <Button variant="primary" size="lg" fullWidth>
                <span>Lanjut ke Checkout</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>

            <p className="text-[12px] text-[#6E686A] leading-relaxed text-center">
              {isGuest
                ? "Anda akan diminta masuk atau mendaftar terlebih dahulu sebelum checkout."
                : "Diskon voucher dapat diterapkan pada halaman checkout."}
            </p>
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Bar */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#ECE8E6] shadow-[0_-4px_16px_rgba(23,21,22,0.06)] px-4 pt-3 pb-safe">
        <div className="pb-3 flex items-center gap-3">
          <div className="shrink-0">
            <p className="text-[12px] text-[#6E686A] tabular-nums">
              Total ({cart.total_qty} item · {formatWeight(cart.total_weight_grams).split(" ")[0]}{" "}
              {cart.total_weight_grams >= 1000 ? "kg" : "g"})
            </p>
            <p className="text-[17px] font-bold text-[#171516] tabular-nums">
              {formatRupiah(cart.subtotal)}
            </p>
          </div>
          <Link href={checkoutHref} className="flex-1">
            <Button variant="primary" size="lg" fullWidth>
              <span>Checkout</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
