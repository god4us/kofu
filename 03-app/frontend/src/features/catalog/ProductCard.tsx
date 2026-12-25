"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Crown, Lock, Plus } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { formatMaskedVipPrice, formatRupiah } from "@/lib/format";
import { resolveSafeImageSrc } from "@/lib/media";
import { getTotalProductStock } from "@/services/mockDb";
import { type Product, type UserRole } from "@/services/schemas";

export interface ProductCardProps {
  product: Product;
  role: UserRole;
  serverOffsetMs?: number;
  onQuickAdd: (product: Product) => void;
}

const MAX_VISIBLE_SWATCHES = 4;

export function ProductCard({
  product,
  role,
  serverOffsetMs = 0,
  onQuickAdd,
}: ProductCardProps) {
  const totalStock = getTotalProductStock(product);
  const isOutOfStock = totalStock <= 0;
  const isVip = role === "MEMBER_VIP";
  const isComingSoon = product.release_phase === "COMING_SOON";
  const isVipEarlyAccess = product.release_phase === "VIP_EARLY_ACCESS";
  const isVipLocked = isVipEarlyAccess && !isVip;

  const hideQuickAdd = isOutOfStock || isComingSoon || isVipLocked;

  const minRegular = Math.min(...product.variants.map((v) => v.price_regular));
  const minVip = Math.min(...product.variants.map((v) => v.price_vip));

  const countdownTarget = isComingSoon
    ? (product.vip_release_at ?? product.public_release_at)
    : isVipEarlyAccess
      ? product.public_release_at
      : null;

  const orderedImageUrls = Array.from(
    new Set(
      [
        ...(product.images ?? [])
          .slice()
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((im) => im.image_url),
        product.image_url ?? "",
        ...(product.gallery_urls ?? []),
      ]
        .map((u) => resolveSafeImageSrc(u))
        .filter((u): u is string => u !== null),
    ),
  );
  const primarySrc = orderedImageUrls[0] ?? null;
  const hoverSrc = orderedImageUrls[1] ?? null;
  const [isDesktopViewport, setIsDesktopViewport] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktopViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const uniqueColors =
    product.colors && product.colors.length > 0
      ? product.colors
      : Array.from(
          new Map(
            product.variants.map((v) => [
              v.color_name.toLowerCase(),
              { name: v.color_name, hex: v.color_hex },
            ]),
          ).values(),
        );
  const visibleColors = uniqueColors.slice(0, MAX_VISIBLE_SWATCHES);
  const extraColorCount = Math.max(0, uniqueColors.length - MAX_VISIBLE_SWATCHES);

  return (
    <article className="group flex flex-col gap-2.5 min-w-0">
      <div className="relative aspect-[3/4] w-full overflow-hidden rounded-[12px] bg-[#F7F5F3]">
        <Link
          href={`/products/${product.slug}`}
          className="block relative h-full w-full"
          aria-label={`Lihat detail ${product.name}`}
        >
          {primarySrc ? (
            <>
              <Image
                src={primarySrc}
                alt={product.name}
                fill
                sizes="(max-width: 767px) 50vw, (max-width: 1279px) 33vw, 25vw"
                unoptimized={
                  primarySrc.startsWith("data:") || primarySrc.startsWith("blob:")
                }
                className={[
                  "object-cover transition-all duration-500 ease-out",
                  hoverSrc
                    ? "md:group-hover:opacity-0 md:group-hover:scale-[1.03]"
                    : "group-hover:scale-[1.03]",
                  isOutOfStock ? "opacity-55 grayscale-[20%]" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              />
              {hoverSrc && isDesktopViewport ? (
                <Image
                  src={hoverSrc}
                  alt={`${product.name} tampak detail`}
                  fill
                  loading="eager"
                  sizes="(max-width: 1279px) 33vw, 25vw"
                  unoptimized={
                    hoverSrc.startsWith("data:") || hoverSrc.startsWith("blob:")
                  }
                  className={[
                    "object-cover opacity-0 scale-[1.0] transition-all duration-500 ease-out group-hover:opacity-100 group-hover:scale-[1.03]",
                    isOutOfStock ? "grayscale-[20%]" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
              ) : null}
            </>
          ) : (
            <ImagePlaceholder
              icon="image"
              iconClassName="h-8 w-8"
              label={product.name}
            />
          )}
        </Link>

        {/* Soft veil for out-of-stock products */}
        {isOutOfStock ? (
          <div
            className="pointer-events-none absolute inset-0 bg-white/40"
            aria-hidden="true"
          />
        ) : null}

        {/* Minimalist top-left phase badge */}
        <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex flex-wrap items-start gap-1.5">
          {isOutOfStock ? (
            <Badge variant="dark">Stok Habis</Badge>
          ) : isComingSoon ? (
            <Badge variant="glass">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Segera Hadir</span>
            </Badge>
          ) : isVipEarlyAccess ? (
            <Badge variant="vip">
              <Crown className="h-3 w-3" aria-hidden="true" />
              <span>{isVip ? "Akses VIP Dibuka" : "Akses Awal VIP"}</span>
            </Badge>
          ) : product.is_clearance ? (
            <Badge variant="rose">Diskon Spesial</Badge>
          ) : null}
        </div>

        {/* Countdown pill for scheduled drop items */}
        {!isOutOfStock && countdownTarget && (isComingSoon || isVipLocked) ? (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5">
            <CountdownTimer
              targetIsoTime={countdownTarget}
              serverOffsetMs={serverOffsetMs}
              tone={isVipLocked ? "vip" : "neutral"}
              prefixLabel={isVipLocked ? "Umum" : "VIP"}
            />
          </div>
        ) : null}

        {/* Circular Quick Add button (+): 40px visual circle inside 44x44px hit area */}
        {!hideQuickAdd ? (
          <button
            type="button"
            onClick={() => onQuickAdd(product)}
            aria-label={`Tambah cepat ${product.name}`}
            className="absolute bottom-1.5 right-1.5 inline-flex h-[44px] w-[44px] items-center justify-center rounded-full cursor-pointer focus-visible:outline-offset-0"
          >
            <span className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-full bg-white/95 text-[#171516] border border-[#ECE8E6] shadow-[0_4px_12px_rgba(23,21,22,0.12)] transition-colors duration-150 hover:bg-[#9E475C] hover:text-white hover:border-[#9E475C]">
              <Plus className="h-5 w-5" aria-hidden="true" />
            </span>
          </button>
        ) : null}
      </div>

      {/* Borderless typography metadata */}
      <div className="flex flex-col gap-1 px-0.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <p className="text-[12px] font-medium uppercase tracking-[0.04em] text-[#6E686A] truncate">
            {product.category_name}
          </p>
          {visibleColors.length > 0 ? (
            <div
              className="flex items-center gap-1.5 shrink-0"
              aria-label={`Tersedia ${uniqueColors.length} warna`}
            >
              {visibleColors.map((swatch) => (
                <span
                  key={swatch.name}
                  title={swatch.name}
                  className="inline-block h-[11px] w-[11px] rounded-full ring-1 ring-[#171516]/20 ring-offset-1 ring-offset-white"
                  style={{ backgroundColor: swatch.hex }}
                  aria-hidden="true"
                />
              ))}
              {extraColorCount > 0 ? (
                <span className="text-[12px] font-medium text-[#6E686A] tabular-nums leading-none">
                  +{extraColorCount}
                </span>
              ) : null}
            </div>
          ) : null}
        </div>

        <Link
          href={`/products/${product.slug}`}
          className="inline-flex items-center min-h-[44px] py-1 text-[14px] md:text-[15px] font-semibold text-[#171516] leading-[1.35] hover:text-[#9E475C] transition-colors"
        >
          <span className="line-clamp-2">{product.name}</span>
        </Link>

        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-0.5">
          {isVip ? (
            <>
              <span className="text-[15px] font-bold text-[#9E475C] tabular-nums">
                {formatRupiah(minVip)}
              </span>
              <span className="text-[12px] text-[#6E686A] line-through tabular-nums">
                {formatRupiah(minRegular)}
              </span>
            </>
          ) : (
            <span className="text-[15px] font-bold text-[#171516] tabular-nums">
              {formatRupiah(minRegular)}
            </span>
          )}
        </div>

        {!isVip && !isOutOfStock && minVip < minRegular ? (
          <p className="inline-flex items-center gap-1 text-[12px] font-medium text-[#755223] tabular-nums">
            <Crown className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>VIP {formatMaskedVipPrice(minVip)}</span>
          </p>
        ) : null}
      </div>
    </article>
  );
}
