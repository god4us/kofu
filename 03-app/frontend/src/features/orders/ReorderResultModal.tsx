"use client";

import Image from "next/image";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ShoppingBag } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Modal } from "@/components/ui/Modal";
import { resolveSafeImageSrc } from "@/lib/media";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { type ReorderResult } from "@/services/schemas";

export interface ReorderResultModalProps {
  open: boolean;
  result: ReorderResult | null;
  onClose: () => void;
}

export function ReorderResultModal({
  open,
  result,
  onClose,
}: ReorderResultModalProps) {
  const isDesktop = useIsDesktop();
  if (!result) return null;

  const hasAdded = result.added_items.length > 0;
  const hasUnavailable = result.unavailable_items.length > 0;

  const content = (
    <div className="space-y-5">
      {hasAdded ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#156E42]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {result.total_added_qty} item ditambahkan ke keranjang
            </span>
          </div>
          <div className="space-y-2.5">
            {result.added_items.map((item) => {
              const imgSrc = resolveSafeImageSrc(item.image_url);
              return (
              <div
                key={item.variant_id}
                className="flex items-center gap-3 rounded-[12px] bg-[#E8F7EF]/60 border border-[#C6E8D5] p-2.5"
              >
                <div className="relative h-14 w-[42px] shrink-0 overflow-hidden rounded-[8px] bg-[#F7F5F3]">
                  {imgSrc ? (
                    <Image
                      src={imgSrc}
                      alt={item.product_name}
                      fill
                      sizes="42px"
                      className="object-cover"
                    />
                  ) : (
                    <ImagePlaceholder
                      icon="package"
                      iconClassName="h-4 w-4"
                      label={item.product_name}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-[#171516] line-clamp-1">
                    {item.product_name}
                  </p>
                  <p className="text-[12px] text-[#5E585A]">
                    {item.color_name} · {item.size_label} ·{" "}
                    <span className="tabular-nums font-medium">
                      x{item.qty}
                    </span>
                  </p>
                </div>
              </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {hasUnavailable ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#8C5200]">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Belum dapat ditambahkan</span>
          </div>
          <div className="space-y-2">
            {result.unavailable_items.map((item, idx) => (
              <div
                key={`${item.product_name}-${item.size_label}-${idx}`}
                className="rounded-[12px] bg-[#FEF4E4]/80 border border-[#F5DDB5] p-3"
              >
                <p className="text-[13px] font-semibold text-[#171516]">
                  {item.product_name}
                </p>
                <p className="text-[12px] text-[#5E585A]">
                  {item.color_name} · {item.size_label}
                </p>
                <p className="text-[12px] font-medium text-[#8C5200] mt-1">
                  Alasan: {item.reason_label}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {!hasAdded && !hasUnavailable ? (
        <p className="text-[14px] text-[#5E585A]">
          Tidak ada produk yang dapat disalin dari pesanan ini.
        </p>
      ) : null}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Tutup
        </Button>
        {hasAdded ? (
          <Link href="/cart" className="sm:flex-initial flex-1">
            <Button variant="primary" fullWidth onClick={onClose}>
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>Buka Keranjang</span>
            </Button>
          </Link>
        ) : (
          <Link href="/catalog" className="sm:flex-initial flex-1">
            <Button variant="primary" fullWidth onClick={onClose}>
              Jelajahi Katalog
            </Button>
          </Link>
        )}
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Ringkasan Ulangi Transaksi"
        maxWidthClass="max-w-[500px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Ringkasan Ulangi Transaksi">
      {content}
    </BottomSheet>
  );
}
