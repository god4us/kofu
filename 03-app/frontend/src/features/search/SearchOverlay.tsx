"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { resolveSafeImageSrc } from "@/lib/media";
import { formatRupiah } from "@/lib/format";
import { type Product } from "@/services/schemas";
import { storefrontService } from "@/services/storefrontService";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { useIsDesktop } from "@/features/shell/useIsDesktop";

export interface SearchOverlayProps {
  open: boolean;
  onClose: () => void;
}

const POPULAR_TERMS = ["Ruffle", "Legging", "Cardigan", "Baggy", "Jaket"];

export function SearchOverlay({ open, onClose }: SearchOverlayProps) {
  const isDesktop = useIsDesktop();
  const { role } = useAppShell();
  const isVip = role === "MEMBER_VIP";

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void storefrontService
        .searchProducts(query)
        .then((items) => {
          if (!cancelled) {
            setResults(items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
          }
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const body = (
    <div className="space-y-4">
      <div className="relative">
        <Input
          id="kofu-search-input"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari kemeja, tunik, legging, cardigan..."
          aria-label="Kata kunci pencarian"
          autoFocus
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12px] font-medium text-[#6E686A]">
          Populer:
        </span>
        {POPULAR_TERMS.map((term) => (
          <button
            key={term}
            type="button"
            onClick={() => setQuery(term)}
            className="min-h-[44px] px-3.5 rounded-full bg-[#F7F5F3] border border-[#ECE8E6] text-[13px] font-medium text-[#171516] hover:bg-[#F5EAEB] hover:border-[#EAD8DC] hover:text-[#84384B] transition-colors cursor-pointer"
          >
            {term}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3 pt-1">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="flex items-center gap-3">
              <Skeleton className="h-16 w-12 shrink-0 rounded-[8px]" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3 rounded-[6px]" />
                <Skeleton className="h-3.5 w-1/3 rounded-[6px]" />
              </div>
            </div>
          ))}
        </div>
      ) : results.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" aria-hidden="true" />}
          title="Produk belum ditemukan"
          description="Coba gunakan kata kunci lain seperti Ruffle, Legging, atau Cardigan."
        />
      ) : (
        <div className="divide-y divide-[#ECE8E6]">
          {results.map((product) => {
            const regularPrice = Math.min(
              ...product.variants.map((v) => v.price_regular),
            );
            const vipPrice = Math.min(
              ...product.variants.map((v) => v.price_vip),
            );
            return (
              <Link
                key={product.id}
                href={`/products/${product.slug}`}
                onClick={onClose}
                className="flex items-center gap-3.5 py-3 hover:bg-[#F7F5F3]/70 -mx-2 px-2 rounded-[10px] transition-colors"
              >
                <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-[8px] bg-[#F7F5F3]">
                  {(() => {
                    const imgSrc = resolveSafeImageSrc(product.image_url);
                    return imgSrc ? (
                      <Image
                        src={imgSrc}
                        alt={product.name}
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    ) : (
                      <ImagePlaceholder
                        icon="image"
                        iconClassName="h-5 w-5"
                        label={product.name}
                      />
                    );
                  })()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] text-[#6E686A] truncate">
                    {product.category_name}
                  </p>
                  <p className="text-[14px] font-semibold text-[#171516] truncate">
                    {product.name}
                  </p>
                  <p
                    className={[
                      "text-[13px] font-bold tabular-nums",
                      isVip ? "text-[#9E475C]" : "text-[#171516]",
                    ].join(" ")}
                  >
                    {formatRupiah(isVip ? vipPrice : regularPrice)}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Cari Koleksi Kofu"
        maxWidthClass="max-w-[580px]"
      >
        {body}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Cari Koleksi Kofu">
      {body}
    </BottomSheet>
  );
}
