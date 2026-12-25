"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Edit2, Plus, Search, Shirt } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolveSafeImageSrc } from "@/lib/media";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import {
  getTotalProductStock,
  readMockCategories,
} from "@/services/mockDb";
import {
  type Category,
  type Product,
  type ReleasePhase,
} from "@/services/schemas";

function releasePhaseLabel(phase: ReleasePhase) {
  if (phase === "COMING_SOON") return { label: "Segera Hadir", variant: "neutral" as const };
  if (phase === "VIP_EARLY_ACCESS") return { label: "Akses Awal VIP", variant: "vip" as const };
  return { label: "Terbuka", variant: "success" as const };
}

export function AdminProductsView() {
  const { showToast } = useAppShell();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("ALL");
  const [releasePhase, setReleasePhase] = useState<ReleasePhase | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [list, cms] = await Promise.all([
        adminService.getAdminProducts({
          q: query,
          category_id: categoryId,
          release_phase: releasePhase,
          status: statusFilter,
        }),
        adminService.getAdminCms().catch(() => null),
      ]);
      setProducts(list);
      setCategories(cms?.categories ?? readMockCategories());
    } catch (err: unknown) {
      setProducts([]);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat daftar produk.",
      );
    } finally {
      setLoading(false);
    }
  }, [query, categoryId, releasePhase, statusFilter]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  async function handleToggleActive(product: Product) {
    if (togglingId) return;
    setTogglingId(product.id);
    try {
      const updated = await adminService.toggleProductActive(product.id);
      setProducts((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      showToast(
        `${updated.name} ${updated.is_active ? "diaktifkan" : "diarsipkan"}.`,
        "success",
      );
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal mengubah status produk.",
        "error",
      );
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Produk &amp; Jadwal Rilis
          </h1>
          <p className="text-[14px] text-[#5E585A]">
            Kelola katalog, varian warna &amp; ukuran, stok, serta jadwal akses
            awal Member VIP.
          </p>
        </div>

        <Link href="/admin/products/editor" className="inline-flex items-center min-h-[44px]">
          <Button variant="primary" size="lg">
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Produk</span>
          </Button>
        </Link>
      </div>

      {/* Filters */}
      <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2 flex items-center">
          <Search
            className="h-4 w-4 text-[#6E686A] absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama produk atau kode varian..."
            aria-label="Cari produk"
            className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] placeholder:text-[#6E686A] focus:bg-white focus:border-[#9E475C]"
          />
        </div>

        <select
          value={categoryId}
          onChange={(e) => setCategoryId(e.target.value)}
          aria-label="Filter kategori"
          className="min-h-[44px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
        >
          <option value="ALL">Semua Kategori</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-2">
          <select
            value={releasePhase}
            onChange={(e) =>
              setReleasePhase(e.target.value as ReleasePhase | "ALL")
            }
            aria-label="Filter fase rilis"
            className="min-h-[44px] px-2.5 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
          >
            <option value="ALL">Semua Fase</option>
            <option value="OPEN">Terbuka</option>
            <option value="VIP_EARLY_ACCESS">Akses VIP</option>
            <option value="COMING_SOON">Segera Hadir</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")
            }
            aria-label="Filter status"
            className="min-h-[44px] px-2.5 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
          >
            <option value="ALL">Semua</option>
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Arsip</option>
          </select>
        </div>
      </div>

      {/* Table / States */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-[14px]" />
          ))}
        </div>
      ) : errorMessage ? (
        <ErrorState
          title="Gagal memuat produk"
          description={errorMessage}
          onRetry={() => void loadProducts()}
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Shirt className="h-6 w-6" aria-hidden="true" />}
          title="Produk tidak ditemukan"
          description="Coba ubah filter pencarian atau tambahkan produk baru ke katalog Kofu."
          action={
            <Link href="/admin/products/editor">
              <Button variant="primary">Tambah Produk Pertama</Button>
            </Link>
          }
        />
      ) : (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                  <th className="py-3 px-4">Produk</th>
                  <th className="py-3 px-4">Varian</th>
                  <th className="py-3 px-4">Harga Reg / VIP</th>
                  <th className="py-3 px-4">Stok</th>
                  <th className="py-3 px-4">Fase Rilis</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E6] text-[14px]">
                {products.map((product) => {
                  const totalStock = getTotalProductStock(product);
                  const minReg = Math.min(
                    ...product.variants.map((v) => v.price_regular),
                  );
                  const minVip = Math.min(
                    ...product.variants.map((v) => v.price_vip),
                  );
                  const phase = releasePhaseLabel(product.release_phase);
                  const busy = togglingId === product.id;

                  return (
                    <tr key={product.id} className="hover:bg-[#F7F5F3]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <div className="relative aspect-[3/4] w-[44px] shrink-0 overflow-hidden rounded-[8px] bg-[#F7F5F3]">
                            {(() => {
                              const thumbSrc = resolveSafeImageSrc(
                                product.image_url,
                              );
                              return thumbSrc ? (
                                <Image
                                  src={thumbSrc}
                                  alt={product.name}
                                  fill
                                  sizes="44px"
                                  className="object-cover"
                                />
                              ) : (
                                <ImagePlaceholder
                                  icon="image"
                                  iconClassName="h-4 w-4"
                                  label={product.name}
                                />
                              );
                            })()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#171516] line-clamp-1">
                              {product.name}
                            </p>
                            <p className="text-[12px] text-[#5E585A]">
                              {product.category_name}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[13px] text-[#5E585A] tabular-nums whitespace-nowrap">
                        {product.variants.length} varian
                      </td>
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-[#171516]">
                          {formatRupiah(minReg)}
                        </p>
                        <p className="text-[12px] font-semibold text-[#9E475C]">
                          VIP {formatRupiah(minVip)}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Badge
                          variant={
                            totalStock === 0
                              ? "danger"
                              : totalStock <= 10
                                ? "warning"
                                : "neutral"
                          }
                        >
                          <span className="tabular-nums">{totalStock} pcs</span>
                        </Badge>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <Badge variant={phase.variant}>{phase.label}</Badge>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={product.is_active}
                          aria-label={`Ubah status aktif ${product.name}`}
                          disabled={busy}
                          onClick={() => void handleToggleActive(product)}
                          className="inline-flex h-[44px] w-[52px] items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <span
                            className={[
                              "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                              product.is_active
                                ? "bg-[#156E42]"
                                : "bg-[#D7D0CE]",
                            ].join(" ")}
                          >
                            <span
                              className={[
                                "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
                                product.is_active
                                  ? "translate-x-6"
                                  : "translate-x-1",
                              ].join(" ")}
                            />
                          </span>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Link
                          href={`/admin/products/editor?id=${encodeURIComponent(product.id)}`}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px]"
                        >
                          <Button variant="secondary">
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
