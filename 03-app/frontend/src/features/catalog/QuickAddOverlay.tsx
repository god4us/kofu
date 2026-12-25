"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, Minus, Plus, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { resolveSafeImageSrc } from "@/lib/media";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { HttpClientError } from "@/lib/httpClient";
import { formatRupiah } from "@/lib/format";
import { cartService } from "@/services/cartService";
import { type Product } from "@/services/schemas";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { useIsDesktop } from "@/features/shell/useIsDesktop";

export interface QuickAddOverlayProps {
  product: Product | null;
  onClose: () => void;
}

export function QuickAddOverlay({ product, onClose }: QuickAddOverlayProps) {
  const isDesktop = useIsDesktop();
  const { role, refreshCart, showToast } = useAppShell();
  const isVip = role === "MEMBER_VIP";
  const isAdmin = role === "ADMIN";

  const colors = useMemo(() => {
    if (!product) return [];
    const seen = new Map<string, string>();
    for (const v of product.variants) {
      if (!seen.has(v.color_name)) {
        seen.set(v.color_name, v.color_hex);
      }
    }
    return Array.from(seen.entries()).map(([name, hex]) => ({ name, hex }));
  }, [product]);

  const [selectedColor, setSelectedColor] = useState<string>("");
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [qty, setQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!product) return;
    const firstAvailable =
      product.variants.find((v) => v.stock_qty > 0) ?? product.variants[0];
    setSelectedColor(firstAvailable?.color_name ?? "");
    setSelectedSize(firstAvailable?.size_label ?? "");
    setQty(1);
    setErrorMsg(null);
  }, [product]);

  const sizeOptions = useMemo(() => {
    if (!product) return [];
    return product.variants.filter((v) => v.color_name === selectedColor);
  }, [product, selectedColor]);

  const activeVariant = useMemo(() => {
    if (!product) return null;
    return (
      product.variants.find(
        (v) => v.color_name === selectedColor && v.size_label === selectedSize,
      ) ?? null
    );
  }, [product, selectedColor, selectedSize]);

  if (!product) return null;

  const displayPrice = activeVariant
    ? isVip
      ? activeVariant.price_vip
      : activeVariant.price_regular
    : 0;
  const maxStock = activeVariant?.stock_qty ?? 0;

  async function handleAdd() {
    if (!activeVariant || !product) return;
    if (isAdmin) {
      setErrorMsg(
        "Akun Admin hanya untuk mengelola toko dan tidak dapat menambah produk ke keranjang.",
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await cartService.addItem({ variant_id: activeVariant.id, qty });
      await refreshCart();
      showToast(
        `${product.name} (${activeVariant.color_name}, ${activeVariant.size_label}) masuk ke keranjang.`,
        "success",
      );
      onClose();
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Gagal menambahkan produk ke keranjang. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const content = (
    <div className="space-y-5">
      <div className="flex gap-4">
        <div className="relative h-28 w-[84px] shrink-0 overflow-hidden rounded-[12px] bg-[#F7F5F3]">
          {(() => {
            const imgSrc = resolveSafeImageSrc(product.image_url);
            return imgSrc ? (
              <Image
                src={imgSrc}
                alt={product.name}
                fill
                sizes="84px"
                className="object-cover"
              />
            ) : (
              <ImagePlaceholder
                icon="image"
                iconClassName="h-6 w-6"
                label={product.name}
              />
            );
          })()}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[12px] font-medium uppercase tracking-[0.04em] text-[#6E686A]">
            {product.category_name}
          </p>
          <h3 className="text-[16px] font-semibold text-[#171516] leading-snug">
            {product.name}
          </h3>
          {activeVariant ? (
            <div className="flex flex-wrap items-baseline gap-2 pt-0.5">
              <span
                className={[
                  "text-[18px] font-bold tabular-nums",
                  isVip ? "text-[#9E475C]" : "text-[#171516]",
                ].join(" ")}
              >
                {formatRupiah(displayPrice)}
              </span>
              {isVip && activeVariant.price_vip < activeVariant.price_regular ? (
                <span className="text-[13px] text-[#6E686A] line-through tabular-nums">
                  {formatRupiah(activeVariant.price_regular)}
                </span>
              ) : null}
            </div>
          ) : null}
          {activeVariant ? (
            <div className="pt-1">
              {maxStock > 0 ? (
                <Badge variant="neutral">
                  Stok tersisa: {maxStock} pcs
                </Badge>
              ) : (
                <Badge variant="danger">Stok habis</Badge>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {isAdmin ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-3.5 text-[13px] text-[#8C5200]"
        >
          <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            Anda sedang masuk sebagai <strong>Admin</strong>. Akun Admin tidak
            diperbolehkan melakukan transaksi belanja pelanggan.
          </p>
        </div>
      ) : null}

      {/* Color selector */}
      <div className="space-y-2">
        <p className="text-[14px] font-semibold text-[#171516]">
          Warna:{" "}
          <span className="font-normal text-[#5E585A]">{selectedColor}</span>
        </p>
        <div className="flex flex-wrap gap-2">
          {colors.map((color) => {
            const active = color.name === selectedColor;
            return (
              <button
                key={color.name}
                type="button"
                onClick={() => {
                  setSelectedColor(color.name);
                  setQty(1);
                  setErrorMsg(null);
                  const firstInColor =
                    product.variants.find(
                      (v) => v.color_name === color.name && v.stock_qty > 0,
                    ) ?? product.variants.find((v) => v.color_name === color.name);
                  if (firstInColor) {
                    setSelectedSize(firstInColor.size_label);
                  }
                }}
                className={[
                  "inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-[12px] border text-[13px] font-semibold transition-colors cursor-pointer",
                  active
                    ? "border-[#9E475C] bg-[#F9EFF1] text-[#84384B]"
                    : "border-[#ECE8E6] bg-white text-[#171516] hover:bg-[#F7F5F3]",
                ].join(" ")}
              >
                <span
                  className="h-4 w-4 rounded-full border border-[#171516]/15 inline-flex items-center justify-center shrink-0"
                  style={{ backgroundColor: color.hex }}
                  aria-hidden="true"
                >
                  {active ? (
                    <Check className="h-3 w-3 text-[#171516]" strokeWidth={2.5} />
                  ) : null}
                </span>
                <span>{color.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Size selector */}
      <div className="space-y-2">
        <p className="text-[14px] font-semibold text-[#171516]">Ukuran Anak</p>
        <div className="flex flex-wrap gap-2">
          {sizeOptions.map((variant) => {
            const active = variant.size_label === selectedSize;
            const outOfStock = variant.stock_qty <= 0;
            return (
              <button
                key={variant.id}
                type="button"
                disabled={outOfStock}
                onClick={() => {
                  setSelectedSize(variant.size_label);
                  setQty(1);
                  setErrorMsg(null);
                }}
                className={[
                  "min-h-[44px] min-w-[58px] px-3 rounded-[12px] border text-[14px] font-semibold transition-colors",
                  outOfStock
                    ? "border-[#ECE8E6] bg-[#F7F5F3] text-[#6E686A] line-through opacity-60 cursor-not-allowed"
                    : active
                      ? "border-[#9E475C] bg-[#9E475C] text-white cursor-pointer"
                      : "border-[#ECE8E6] bg-white text-[#171516] hover:border-[#8F888B] cursor-pointer",
                ].join(" ")}
              >
                {variant.size_label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Quantity stepper */}
      <div className="flex items-center justify-between pt-1">
        <span className="text-[14px] font-semibold text-[#171516]">Jumlah</span>
        <div className="inline-flex items-center gap-1 rounded-[12px] border border-[#ECE8E6] bg-[#F7F5F3] p-1">
          <button
            type="button"
            disabled={qty <= 1 || isAdmin}
            onClick={() => setQty((prev) => Math.max(1, prev - 1))}
            aria-label="Kurangi jumlah"
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] bg-white text-[#171516] disabled:text-[#6E686A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-[40px] text-center text-[15px] font-semibold text-[#171516] tabular-nums">
            {qty}
          </span>
          <button
            type="button"
            disabled={qty >= maxStock || isAdmin}
            onClick={() => setQty((prev) => Math.min(maxStock, prev + 1))}
            aria-label="Tambah jumlah"
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] bg-white text-[#171516] disabled:text-[#6E686A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      <div className="pt-2">
        <Button
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting || isAdmin || maxStock <= 0}
          onClick={() => void handleAdd()}
        >
          {submitting
            ? "Menambahkan..."
            : isAdmin
              ? "Tidak Tersedia untuk Admin"
              : maxStock <= 0
                ? "Stok Habis"
                : `Tambah ke Keranjang · ${formatRupiah(displayPrice * qty)}`}
        </Button>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={Boolean(product)}
        onClose={onClose}
        title="Pilih Varian Produk"
        maxWidthClass="max-w-[520px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet
      open={Boolean(product)}
      onClose={onClose}
      title="Pilih Varian Produk"
    >
      {content}
    </BottomSheet>
  );
}
