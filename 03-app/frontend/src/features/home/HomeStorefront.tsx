"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Crown } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ProductCardSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { ProductCard } from "@/features/catalog/ProductCard";
import { useAppShell } from "@/features/shell/AppShellProvider";
import {
  computeServerTimeOffsetMs,
  formatRupiah,
} from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { type Product, type StorefrontHomeData } from "@/services/schemas";
import { storefrontService } from "@/services/storefrontService";
import { HeroBanner } from "./HeroBanner";

interface ProductRowProps {
  id: string;
  title: string;
  subtitle?: string;
  ctaHref: string;
  products: Product[];
}

export function HomeStorefront() {
  const {
    role,
    user,
    serverOffsetMs,
    mockScenario,
    setMockScenario,
    setServerOffsetMs,
    setSettings,
    openQuickAdd,
  } = useAppShell();

  const [data, setData] = useState<StorefrontHomeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadHome = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await storefrontService.getHome({ mockScenario });
      setData(response);
      setSettings(response.settings);
      setServerOffsetMs(computeServerTimeOffsetMs(response.server_time));
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal memuat halaman beranda. Silakan muat ulang.");
      }
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [mockScenario, setServerOffsetMs, setSettings]);

  useEffect(() => {
    void loadHome();
  }, [loadHome]);

  if (loading) {
    return (
      <div className="pb-14">
        <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-4 md:pt-6">
          <Skeleton className="h-[400px] w-full rounded-[16px]" />
        </div>
        {[0, 1, 2].map((sectionIdx) => (
          <section
            key={sectionIdx}
            className="mx-auto max-w-[1280px] px-4 md:px-8 pt-10 md:pt-12 space-y-5"
          >
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-7 w-64 rounded-[8px]" />
              <Skeleton className="h-5 w-24 rounded-[6px]" />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-6">
              {[0, 1, 2, 3].map((cardIdx) => (
                <ProductCardSkeleton key={cardIdx} />
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-12 md:py-16">
        <ErrorState
          title="Gagal memuat koleksi Kofu"
          description={errorMessage}
          onRetry={() => {
            if (mockScenario === "error") {
              setMockScenario("normal");
            } else {
              void loadHome();
            }
          }}
          retryLabel="Muat Ulang"
        />
      </div>
    );
  }

  if (!data || data.all_products.length === 0) {
    return (
      <div className="pb-14">
        {data?.banners && data.banners.length > 0 ? (
          <HeroBanner banners={data.banners} />
        ) : data?.hero_banner ? (
          <HeroBanner banners={[data.hero_banner]} />
        ) : null}
        <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-10">
          <EmptyState
            title="Belum ada koleksi yang tampil"
            description="Koleksi pakaian anak terbaru sedang kami siapkan. Silakan kembali sebentar lagi atau muat ulang halaman."
            action={
              <button
                type="button"
                onClick={() => {
                  if (mockScenario === "empty") {
                    setMockScenario("normal");
                  } else {
                    void loadHome();
                  }
                }}
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors cursor-pointer"
              >
                Tampilkan Koleksi
              </button>
            }
          />
        </div>
      </div>
    );
  }

  const rows: ProductRowProps[] = [
    {
      id: "rilis-baru-vip",
      title: "Rilis Baru & Akses Awal VIP",
      subtitle: "Jadwal eksklusif untuk Member VIP 12 jam lebih cepat.",
      ctaHref: "/catalog?sort=release_soon",
      products: data.drops_and_vip,
    },
    {
      id: "produk-terfavorit",
      title: "Produk Terfavorit",
      subtitle: "Pilihan harian bunda untuk kenyamanan aktivitas si kecil.",
      ctaHref: "/catalog",
      products: data.bestsellers,
    },
    {
      id: "cuci-gudang",
      title: "Cuci Gudang · Diskon Spesial",
      subtitle: "Stok terbatas dengan harga terbaik sebelum habis.",
      ctaHref: "/catalog?tag=clearance",
      products: data.clearance,
    },
  ];

  const isMember = role === "MEMBER" && user !== null;
  const vipRemaining = isMember
    ? Math.max(0, data.settings.vip_threshold_amount - user.lifetime_spend)
    : 0;
  const vipProgressPct = isMember
    ? Math.min(
        100,
        Math.round(
          (user.lifetime_spend / data.settings.vip_threshold_amount) * 100,
        ),
      )
    : 0;

  return (
    <div className="pb-14 md:pb-20">
      {data.banners.length > 0 ? (
        <HeroBanner banners={data.banners} />
      ) : data.hero_banner ? (
        <HeroBanner banners={[data.hero_banner]} />
      ) : null}

      {/* Minimalist Champagne VIP progress strip for logged-in MEMBER */}
      {isMember ? (
        <section
          aria-label="Progres Member VIP"
          className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6"
        >
          <div className="rounded-[16px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 md:px-6 md:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white border border-[#E5D4B7] text-[#755223]">
                <Crown className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[14px] font-semibold text-[#755223]">
                  Belanja {formatRupiah(vipRemaining)} lagi untuk jadi Member VIP
                </p>
                <p className="text-[12px] text-[#5E585A] tabular-nums">
                  Akumulasi selesai: {formatRupiah(user.lifetime_spend)} dari{" "}
                  {formatRupiah(data.settings.vip_threshold_amount)}
                </p>
              </div>
            </div>
            <div className="w-full md:w-[220px] shrink-0">
              <div className="h-2.5 w-full rounded-full bg-[#EFE6D8] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#9E475C] transition-all duration-300"
                  style={{ width: `${vipProgressPct}%` }}
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {/* 3 Curated Editorial Merchandising Rows */}
      {rows.map((row) =>
        row.products.length > 0 ? (
          <section
            key={row.id}
            aria-labelledby={`heading-${row.id}`}
            className="mx-auto max-w-[1280px] px-4 md:px-8 pt-10 md:pt-14 space-y-5"
          >
            <div className="flex items-end justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <h2
                  id={`heading-${row.id}`}
                  className="text-[18px] md:text-[22px] font-bold text-[#171516] tracking-[-0.01em] leading-[1.3]"
                >
                  {row.title}
                </h2>
                {row.subtitle ? (
                  <p className="text-[13px] md:text-[14px] text-[#5E585A]">
                    {row.subtitle}
                  </p>
                ) : null}
              </div>

              <Link
                href={row.ctaHref}
                className="inline-flex items-center gap-1 min-h-[44px] px-1 shrink-0 text-[13px] md:text-[14px] font-semibold text-[#84384B] hover:text-[#6E2D3D] transition-colors"
              >
                <span>Lihat Semua</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-3 gap-y-6 md:gap-x-6 md:gap-y-8">
              {row.products.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  role={role}
                  serverOffsetMs={serverOffsetMs}
                  onQuickAdd={openQuickAdd}
                />
              ))}
            </div>
          </section>
        ) : null,
      )}
    </div>
  );
}
