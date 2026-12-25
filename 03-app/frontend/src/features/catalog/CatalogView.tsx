"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ProductCardSkeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { computeServerTimeOffsetMs } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import {
  type Category,
  type Product,
  type ProductSort,
  type ReleasePhase,
  ProductSortSchema,
  ReleasePhaseSchema,
} from "@/services/schemas";
import { storefrontService } from "@/services/storefrontService";
import {
  type CatalogFilterValues,
  CatalogFilters,
  RELEASE_PHASE_OPTIONS,
} from "./CatalogFilters";
import { ProductCard } from "./ProductCard";

const SORT_OPTIONS: Array<{ value: ProductSort; label: string }> = [
  { value: "newest", label: "Terbaru" },
  { value: "price_asc", label: "Harga Terendah" },
  { value: "price_desc", label: "Harga Tertinggi" },
  { value: "release_soon", label: "Segera Rilis" },
];

export function CatalogView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { role, serverOffsetMs, mockScenario, setServerOffsetMs, openQuickAdd } =
    useAppShell();

  const urlQuery = searchParams.get("q") ?? "";
  const urlCategory = searchParams.get("category") ?? "";
  const urlSize = searchParams.get("size") ?? "";
  const parsedPhase = ReleasePhaseSchema.safeParse(
    searchParams.get("release_phase") ?? undefined,
  );
  const urlPhase: ReleasePhase | "" = parsedPhase.success ? parsedPhase.data : "";
  const urlInStock = searchParams.get("in_stock_only") === "true";
  const parsedSort = ProductSortSchema.safeParse(
    searchParams.get("sort") ?? undefined,
  );
  const urlSort: ProductSort = parsedSort.success ? parsedSort.data : "newest";
  const rawTag = searchParams.get("tag");
  const urlTag: CatalogFilterValues["tag"] =
    rawTag === "clearance" || rawTag === "new_drop" || rawTag === "bestseller"
      ? rawTag
      : "";

  const [searchInput, setSearchInput] = useState(urlQuery);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  const [items, setItems] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(urlQuery);
  }, [urlQuery]);

  const updateUrlParams = useCallback(
    (patch: Record<string, string | boolean | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === "" || value === false) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      }
      const queryString = next.toString();
      router.replace(queryString ? `${pathname}?${queryString}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams],
  );

  // Debounce mobile search input to URL
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput.trim() !== urlQuery.trim()) {
        updateUrlParams({ q: searchInput.trim() || null });
      }
    }, 260);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlQuery, updateUrlParams]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const response = await storefrontService.getProducts(
        {
          q: urlQuery || undefined,
          category: urlCategory || undefined,
          size: urlSize || undefined,
          release_phase: urlPhase || undefined,
          tag: urlTag || undefined,
          in_stock_only: urlInStock || undefined,
          sort: urlSort,
          page: 1,
          limit: 24,
        },
        role,
        { mockScenario: mockScenario === "error" ? "error" : "normal" },
      );
      setItems(response.items);
      setTotal(response.total);
      setCategories(response.categories);
      setServerOffsetMs(computeServerTimeOffsetMs(response.server_time));
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal memuat katalog produk. Silakan muat ulang.");
      }
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [
    mockScenario,
    role,
    setServerOffsetMs,
    urlCategory,
    urlInStock,
    urlPhase,
    urlQuery,
    urlSize,
    urlSort,
    urlTag,
  ]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const filterValues: CatalogFilterValues = useMemo(
    () => ({
      category: urlCategory,
      size: urlSize,
      release_phase: urlPhase,
      in_stock_only: urlInStock,
      tag: urlTag,
    }),
    [urlCategory, urlInStock, urlPhase, urlSize, urlTag],
  );

  const handleFilterChange = useCallback(
    (patch: Partial<CatalogFilterValues>) => {
      updateUrlParams(patch);
    },
    [updateUrlParams],
  );

  const handleResetFilters = useCallback(() => {
    setSearchInput("");
    router.replace(pathname, { scroll: false });
  }, [pathname, router]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (urlQuery) {
      chips.push({
        key: "q",
        label: `Cari: ${urlQuery}`,
        clear: () => {
          setSearchInput("");
          updateUrlParams({ q: null });
        },
      });
    }
    if (urlCategory) {
      const cat = categories.find((c) => c.slug === urlCategory);
      chips.push({
        key: "category",
        label: cat?.name ?? urlCategory,
        clear: () => updateUrlParams({ category: null }),
      });
    }
    if (urlSize) {
      chips.push({
        key: "size",
        label: `Ukuran ${urlSize}`,
        clear: () => updateUrlParams({ size: null }),
      });
    }
    if (urlPhase) {
      const opt = RELEASE_PHASE_OPTIONS.find((p) => p.value === urlPhase);
      chips.push({
        key: "release_phase",
        label: opt?.label ?? urlPhase,
        clear: () => updateUrlParams({ release_phase: null }),
      });
    }
    if (urlTag) {
      const tagLabel =
        urlTag === "clearance"
          ? "Cuci Gudang"
          : urlTag === "new_drop"
            ? "Rilis Baru"
            : "Terfavorit";
      chips.push({
        key: "tag",
        label: tagLabel,
        clear: () => updateUrlParams({ tag: null }),
      });
    }
    if (urlInStock) {
      chips.push({
        key: "in_stock_only",
        label: "Stok Tersedia",
        clear: () => updateUrlParams({ in_stock_only: null }),
      });
    }
    return chips;
  }, [
    categories,
    updateUrlParams,
    urlCategory,
    urlInStock,
    urlPhase,
    urlQuery,
    urlSize,
    urlTag,
  ]);

  const hasActiveFilters = activeChips.length > 0;

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-16 md:pt-8 md:pb-20">
      {/* Header */}
      <div className="space-y-1.5 pb-5 border-b border-[#ECE8E6]">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Katalog Koleksi Kofu
        </h1>
        <p className="text-[14px] text-[#5E585A]">
          Temukan pakaian anak nyaman berdasarkan kategori, ukuran, dan jadwal
          rilis.
        </p>
      </div>

      {/* Mobile Search + Filter button row */}
      <div className="md:hidden pt-4 flex items-center gap-2.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="h-4 w-4 text-[#6E686A] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Cari pakaian anak..."
            aria-label="Cari produk di katalog"
            className="w-full min-h-[48px] pl-10 pr-3 rounded-[12px] bg-[#F7F5F3] border border-[#8F888B] text-[16px] text-[#171516] placeholder:text-[#6E686A] focus:bg-white focus:border-[#9E475C]"
          />
        </div>
        <button
          type="button"
          onClick={() => setFilterSheetOpen(true)}
          aria-label="Buka filter katalog"
          className="relative inline-flex h-[48px] min-w-[48px] px-3.5 shrink-0 items-center justify-center gap-1.5 rounded-[12px] border border-[#ECE8E6] bg-white text-[14px] font-semibold text-[#171516] hover:bg-[#F7F5F3] cursor-pointer"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span>Filter</span>
          {hasActiveFilters ? (
            <span className="min-w-[20px] h-[20px] px-1 rounded-full bg-[#9E475C] text-white text-[12px] font-semibold inline-flex items-center justify-center tabular-nums">
              {activeChips.length}
            </span>
          ) : null}
        </button>
      </div>

      {/* Main layout: Desktop left sidebar (260px) + right grid */}
      <div className="pt-6 md:pt-8 flex flex-col md:flex-row gap-8 lg:gap-10">
        <aside className="hidden md:block w-[260px] shrink-0">
          <div className="sticky top-[116px]">
            <CatalogFilters
              categories={categories}
              values={filterValues}
              onChange={handleFilterChange}
              onReset={handleResetFilters}
              hasActiveFilters={hasActiveFilters}
            />
          </div>
        </aside>

        <div className="flex-1 min-w-0 space-y-5">
          {/* Toolbar: result count + sort dropdown */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-[#5E585A] tabular-nums">
              {loading ? (
                "Memuat koleksi..."
              ) : (
                <>
                  Menampilkan{" "}
                  <strong className="font-semibold text-[#171516]">
                    {total}
                  </strong>{" "}
                  produk
                </>
              )}
            </p>

            <div className="flex items-center gap-2">
              <label
                htmlFor="catalog-sort"
                className="hidden sm:inline text-[13px] font-medium text-[#5E585A]"
              >
                Urutkan:
              </label>
              <select
                id="catalog-sort"
                value={urlSort}
                onChange={(event) =>
                  updateUrlParams({ sort: event.target.value })
                }
                className="min-h-[44px] px-3.5 pr-8 rounded-[12px] bg-[#F7F5F3] border border-[#8F888B] text-[16px] sm:text-[14px] font-medium text-[#171516] focus:bg-white focus:border-[#9E475C] cursor-pointer"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Active filter chips */}
          {hasActiveFilters ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-[#F9EFF1] border border-[#EAD8DC] text-[13px] font-semibold text-[#84384B] hover:bg-[#F5EAEB] transition-colors cursor-pointer"
                >
                  <span>{chip.label}</span>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ))}
              <button
                type="button"
                onClick={handleResetFilters}
                className="min-h-[44px] px-2.5 text-[13px] font-semibold text-[#5E585A] hover:text-[#171516] underline underline-offset-4 cursor-pointer"
              >
                Reset Filter
              </button>
            </div>
          ) : null}

          {/* Content states */}
          {loading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3 gap-y-6 md:gap-x-6 md:gap-y-8">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <ProductCardSkeleton key={idx} />
              ))}
            </div>
          ) : errorMessage ? (
            <ErrorState
              title="Gagal memuat katalog"
              description={errorMessage}
              onRetry={() => void loadCatalog()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              title="Tidak ada produk yang cocok"
              description="Coba ubah kata kunci atau reset pilihan filter untuk melihat seluruh koleksi Kofu."
              action={
                <Button variant="primary" onClick={handleResetFilters}>
                  Reset Filter
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3 gap-y-6 md:gap-x-6 md:gap-y-8">
              {items.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  role={role}
                  serverOffsetMs={serverOffsetMs}
                  onQuickAdd={openQuickAdd}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile Filter Bottom Sheet (OV03) */}
      <BottomSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter Katalog"
      >
        <div className="space-y-6">
          <CatalogFilters
            categories={categories}
            values={filterValues}
            onChange={handleFilterChange}
            onReset={() => {
              handleResetFilters();
              setFilterSheetOpen(false);
            }}
            hasActiveFilters={hasActiveFilters}
          />
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => setFilterSheetOpen(false)}
          >
            Tampilkan {total} Produk
          </Button>
        </div>
      </BottomSheet>
    </div>
  );
}
