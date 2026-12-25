"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Plus,
  Star,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolveSafeImageSrc } from "@/lib/media";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import {
  type AdminProductVariantInput,
  type Category,
  type ProductTag,
  type SizeGuide,
  AdminProductInputSchema,
} from "@/services/schemas";

function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromDateTimeLocal(value: string): string | null {
  if (!value.trim()) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function makeEmptyVariant(idx: number): AdminProductVariantInput {
  return {
    sku: `KFU-NEW-${String(Date.now()).slice(-4)}-${idx + 1}`,
    color_name: "Dusty Rose",
    color_hex: "#D595A2",
    size_label: "4T",
    weight_grams: 180,
    price_regular: 149_000,
    price_vip: 129_000,
    stock_qty: 10,
    is_active: true,
  };
}

export function AdminProductEditorView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("id");
  const isEdit = Boolean(editId);
  const { showToast } = useAppShell();

  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sizeGuides, setSizeGuides] = useState<SizeGuide[]>([]);

  // Card 1: Basic Info
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [sizeGuideId, setSizeGuideId] = useState("");
  const [description, setDescription] = useState("");
  const [galleryUrls, setGalleryUrls] = useState<string[]>([
    "/images/prod-01-ruffle.png",
  ]);
  const [tag, setTag] = useState<ProductTag>("REGULAR");
  const [isFeaturedDrop, setIsFeaturedDrop] = useState(false);
  const [isBestseller, setIsBestseller] = useState(false);
  const [isClearance, setIsClearance] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);

  // Card 2: Scheduled Drop
  const [isScheduled, setIsScheduled] = useState(false);
  const [vipReleaseLocal, setVipReleaseLocal] = useState("");
  const [publicReleaseLocal, setPublicReleaseLocal] = useState("");

  // Card 3: Variants
  const [variants, setVariants] = useState<AdminProductVariantInput[]>([
    makeEmptyVariant(0),
  ]);

  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadEditor = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const cms = await adminService.getAdminCms();
      setCategories(cms.categories);
      setSizeGuides(cms.size_guides);

      if (editId) {
        const product = await adminService.getAdminProductById(editId);
        setName(product.name);
        setCategoryId(product.category_id);
        setSizeGuideId(product.size_guide_id);
        setDescription(product.description);
        const initialGallery = Array.from(
          new Set(
            [product.image_url, ...product.gallery_urls].filter(
              (u): u is string => typeof u === "string" && u.trim().length > 0,
            ),
          ),
        ).slice(0, 5);
        setGalleryUrls(
          initialGallery.length > 0
            ? initialGallery
            : ["/images/prod-01-ruffle.png"],
        );
        setTag(product.tag);
        setIsFeaturedDrop(product.is_featured_drop);
        setIsBestseller(product.is_bestseller);
        setIsClearance(product.is_clearance);
        setIsActive(product.is_active);
        setIsScheduled(
          Boolean(product.vip_release_at || product.public_release_at),
        );
        setVipReleaseLocal(toDateTimeLocal(product.vip_release_at));
        setPublicReleaseLocal(toDateTimeLocal(product.public_release_at));
        setVariants(
          product.variants.map((v) => ({
            id: v.id,
            sku: v.sku,
            color_name: v.color_name,
            color_hex: v.color_hex,
            size_label: v.size_label,
            weight_grams: v.weight_grams,
            price_regular: v.price_regular,
            price_vip: v.price_vip,
            stock_qty: v.stock_qty,
            is_active: v.is_active,
          })),
        );
      } else {
        setCategoryId(cms.categories[0]?.id ?? "");
        setSizeGuideId(cms.size_guides[0]?.id ?? "");
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat data editor produk.",
      );
    } finally {
      setLoading(false);
    }
  }, [editId]);

  useEffect(() => {
    void loadEditor();
  }, [loadEditor]);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    if (files.length === 0) return;

    const remainingSlots = Math.max(0, 5 - galleryUrls.length);
    if (remainingSlots <= 0) {
      setFormError("Maksimal 5 foto produk sudah tercapai.");
      event.target.value = "";
      return;
    }

    const filesToUpload = files.slice(0, remainingSlots);
    const truncated = files.length > remainingSlots;

    setUploading(true);
    setFormError(null);
    try {
      const uploadedUrls: string[] = [];
      for (const file of filesToUpload) {
        const url = await adminService.uploadMockProductImage(file);
        uploadedUrls.push(url);
      }
      setGalleryUrls((prev) =>
        Array.from(new Set([...prev, ...uploadedUrls])).slice(0, 5),
      );
      showToast(
        truncated
          ? `${uploadedUrls.length} foto berhasil diunggah (batas maksimal 5 foto per produk).`
          : `${uploadedUrls.length} foto produk berhasil diunggah.`,
        truncated ? "info" : "success",
      );
    } catch (err: unknown) {
      setFormError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal mengunggah foto produk.",
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  function handleSetPrimaryImage(targetIndex: number) {
    if (targetIndex <= 0) return;
    setGalleryUrls((prev) => {
      const picked = prev[targetIndex];
      if (!picked) return prev;
      return [picked, ...prev.filter((_, idx) => idx !== targetIndex)];
    });
    showToast("Foto utama produk diperbarui.", "info");
  }

  function handleRemoveImage(targetIndex: number) {
    if (galleryUrls.length <= 1) {
      setFormError("Minimal 1 foto produk harus dipertahankan.");
      return;
    }
    setGalleryUrls((prev) => prev.filter((_, idx) => idx !== targetIndex));
  }

  function updateVariant<K extends keyof AdminProductVariantInput>(
    index: number,
    key: K,
    value: AdminProductVariantInput[K],
  ) {
    setVariants((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [key]: value } : row)),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const payload = {
      id: editId ?? undefined,
      name,
      category_id: categoryId,
      size_guide_id: sizeGuideId,
      description,
      image_url: galleryUrls[0] ?? "",
      gallery_urls: galleryUrls,
      is_scheduled: isScheduled,
      vip_release_at: isScheduled ? fromDateTimeLocal(vipReleaseLocal) : null,
      public_release_at: isScheduled
        ? fromDateTimeLocal(publicReleaseLocal)
        : null,
      tag,
      is_featured_drop: isFeaturedDrop,
      is_bestseller: isBestseller,
      is_clearance: isClearance,
      is_active: isActive,
      variants,
    };

    const parsed = AdminProductInputSchema.safeParse(payload);
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? "Periksa kembali isian produk.",
      );
      return;
    }

    setSaving(true);
    try {
      const saved = await adminService.saveAdminProduct(parsed.data);
      showToast(
        `Produk "${saved.name}" berhasil disimpan.`,
        "success",
      );
      router.push("/admin/products");
    } catch (err: unknown) {
      setFormError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan produk. Silakan coba lagi.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-56 rounded-[8px]" />
        <Skeleton className="h-72 w-full rounded-[16px]" />
        <Skeleton className="h-44 w-full rounded-[16px]" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <ErrorState
        title="Gagal memuat editor produk"
        description={errorMessage}
        onRetry={() => void loadEditor()}
      />
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/admin/products"
            className="inline-flex items-center gap-1.5 min-h-[44px] -my-2 text-[13px] font-semibold text-[#5E585A] hover:text-[#171516]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Daftar Produk</span>
          </Link>
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516]">
            {isEdit ? "Edit Produk & Varian" : "Tambah Produk Baru"}
          </h1>
        </div>
        <Button type="submit" variant="primary" size="lg" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan Produk"}
        </Button>
      </div>

      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-4 text-[13px] font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      {/* Card 1: Basic Info & Image Upload */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-5">
        <h2 className="text-[17px] font-bold text-[#171516]">
          1. Informasi Dasar &amp; Foto Produk
        </h2>

        <div className="space-y-5">
          {/* Multi-photo gallery (min 1, max 5) */}
          <div className="rounded-[14px] border border-[#ECE8E6] bg-[#FAF9F8] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-[14px] font-bold text-[#171516]">
                  Galeri Foto Produk (Min. 1 · Maks. 5)
                </p>
                <p className="text-[12px] text-[#5E585A]">
                  Foto pertama otomatis menjadi cover utama di etalase &amp;
                  katalog. Format JPG, PNG, atau WebP (maks. 5 MB per foto).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center rounded-full bg-white border border-[#ECE8E6] px-3 py-1.5 text-[12px] font-bold text-[#171516] tabular-nums">
                  {galleryUrls.length} / 5 Foto
                </span>
                <label
                  aria-disabled={uploading || galleryUrls.length >= 5}
                  className={[
                    "inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[12px] border text-[13px] font-semibold transition-colors",
                    uploading || galleryUrls.length >= 5
                      ? "bg-[#EFECE9] border-[#E0DCDA] text-[#6E686A] cursor-not-allowed opacity-75"
                      : "bg-white border-[#8F888B] text-[#171516] hover:bg-[#F7F5F3] cursor-pointer",
                  ].join(" ")}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {uploading
                      ? "Mengunggah..."
                      : galleryUrls.length >= 5
                        ? "Batas 5 Foto Tercapai"
                        : "Unggah Foto"}
                  </span>
                  <input
                    type="file"
                    multiple
                    disabled={uploading || galleryUrls.length >= 5}
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleFileChange(e)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
              {galleryUrls.map((url, idx) => {
                const previewSrc = resolveSafeImageSrc(url);
                const isPrimary = idx === 0;
                const canDelete = galleryUrls.length > 1;
                return (
                  <div
                    key={`${url}-${idx}`}
                    className={[
                      "rounded-[12px] bg-white border overflow-hidden flex flex-col",
                      isPrimary
                        ? "border-[#9E475C] ring-1 ring-[#9E475C]/30"
                        : "border-[#ECE8E6]",
                    ].join(" ")}
                  >
                    <div className="relative aspect-[3/4] w-full bg-[#F7F5F3]">
                      {previewSrc ? (
                        <Image
                          src={previewSrc}
                          alt={`Foto produk ${idx + 1}`}
                          fill
                          sizes="(max-width: 639px) 45vw, 180px"
                          className="object-cover"
                          unoptimized={
                            previewSrc.startsWith("data:") ||
                            previewSrc.startsWith("blob:")
                          }
                        />
                      ) : (
                        <ImagePlaceholder
                          icon="image"
                          iconClassName="h-7 w-7"
                          label={`Foto ${idx + 1}`}
                        />
                      )}
                      {isPrimary ? (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-[#9E475C] px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm">
                          <Star className="h-3 w-3 fill-white" aria-hidden="true" />
                          <span>Utama</span>
                        </span>
                      ) : (
                        <span className="absolute top-2 left-2 rounded-full bg-[#171516]/70 px-2 py-0.5 text-[12px] font-semibold text-white tabular-nums">
                          #{idx + 1}
                        </span>
                      )}
                    </div>

                    <div className="p-2 flex flex-col gap-1.5 mt-auto">
                      {!isPrimary ? (
                        <button
                          type="button"
                          onClick={() => handleSetPrimaryImage(idx)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] border border-[#ECE8E6] bg-[#F7F5F3] px-2 text-[12px] font-semibold text-[#171516] hover:bg-[#F9EFF1] hover:border-[#EAD8DC] hover:text-[#84384B] cursor-pointer"
                        >
                          Jadikan Utama
                        </button>
                      ) : (
                        <div className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] bg-[#F9EFF1] px-2 text-[12px] font-semibold text-[#84384B]">
                          Cover Etalase
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={!canDelete}
                        onClick={() => handleRemoveImage(idx)}
                        title={
                          canDelete
                            ? `Hapus foto ${idx + 1}`
                            : "Minimal 1 foto produk wajib dipertahankan"
                        }
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#ECE8E6] bg-white px-2 text-[12px] font-semibold text-[#B91C1C] hover:bg-[#FDECEC] hover:border-[#F6CFCF] disabled:text-[#6E686A] disabled:bg-[#F7F5F3] disabled:opacity-70 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{canDelete ? "Hapus" : "Min. 1 Foto"}</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-4">
            <Input
              id="prd-name"
              label="Nama Produk"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Kemeja Ruffle Muslin Nara"
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="prd-category"
                  className="block text-[14px] font-semibold text-[#171516]"
                >
                  Kategori
                </label>
                <select
                  id="prd-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="prd-size-guide"
                  className="block text-[14px] font-semibold text-[#171516]"
                >
                  Panduan Ukuran
                </label>
                <select
                  id="prd-size-guide"
                  value={sizeGuideId}
                  onChange={(e) => setSizeGuideId(e.target.value)}
                  className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                >
                  {sizeGuides.map((guide) => (
                    <option key={guide.id} value={guide.id}>
                      {guide.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="prd-tag"
                  className="block text-[14px] font-semibold text-[#171516]"
                >
                  Label Etalase
                </label>
                <select
                  id="prd-tag"
                  value={tag}
                  onChange={(e) => setTag(e.target.value as ProductTag)}
                  className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                >
                  <option value="REGULAR">Reguler</option>
                  <option value="NEW_DROP">Rilis Baru</option>
                  <option value="BESTSELLER">Terfavorit</option>
                  <option value="CLEARANCE">Cuci Gudang</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="prd-desc"
                className="block text-[14px] font-semibold text-[#171516]"
              >
                Deskripsi Produk
              </label>
              <textarea
                id="prd-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ceritakan bahan, kenyamanan, dan detail jahitan pakaian anak..."
                className="w-full min-h-[96px] p-3.5 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] focus:bg-white focus:border-[#9E475C]"
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              {[
                { label: "Produk Aktif", checked: isActive, set: setIsActive },
                { label: "Baris Rilis Baru", checked: isFeaturedDrop, set: setIsFeaturedDrop },
                { label: "Produk Terfavorit", checked: isBestseller, set: setIsBestseller },
                { label: "Cuci Gudang", checked: isClearance, set: setIsClearance },
              ].map((item) => (
                <label
                  key={item.label}
                  className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer text-[13px] font-medium text-[#171516]"
                >
                  <input
                    type="checkbox"
                    checked={item.checked}
                    onChange={(e) => item.set(e.target.checked)}
                    className="h-4 w-4 accent-[#9E475C]"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Card 2: Scheduled Drop */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#755223]" aria-hidden="true" />
            <h2 className="text-[17px] font-bold text-[#171516]">
              2. Jadwal Rilis Bertingkat (VIP Early Access)
            </h2>
          </div>
          <label className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-full bg-[#F8F3EA] border border-[#E5D4B7] text-[13px] font-semibold text-[#755223] cursor-pointer">
            <input
              type="checkbox"
              checked={isScheduled}
              onChange={(e) => setIsScheduled(e.target.checked)}
              className="h-4 w-4 accent-[#9E475C]"
            />
            <span>Aktifkan Jadwal Rilis</span>
          </label>
        </div>

        {isScheduled ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <label
                htmlFor="prd-vip-at"
                className="block text-[14px] font-semibold text-[#171516]"
              >
                Mulai Akses Awal Member VIP
              </label>
              <input
                id="prd-vip-at"
                type="datetime-local"
                value={vipReleaseLocal}
                onChange={(e) => setVipReleaseLocal(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="prd-pub-at"
                className="block text-[14px] font-semibold text-[#171516]"
              >
                Mulai Rilis Umum
              </label>
              <input
                id="prd-pub-at"
                type="datetime-local"
                value={publicReleaseLocal}
                onChange={(e) => setPublicReleaseLocal(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] tabular-nums"
              />
            </div>
          </div>
        ) : (
          <p className="text-[13px] text-[#5E585A]">
            Produk langsung terbuka untuk semua pelanggan segera setelah
            disimpan.
          </p>
        )}
      </section>

      {/* Card 3: Variants Table */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[17px] font-bold text-[#171516]">
            3. Varian Produk (Warna × Ukuran × Harga × Stok)
          </h2>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setVariants((prev) => [...prev, makeEmptyVariant(prev.length)])
            }
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Baris</span>
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                <th className="py-2.5 px-2.5">Kode Varian</th>
                <th className="py-2.5 px-2.5">Warna</th>
                <th className="py-2.5 px-2.5">Ukuran</th>
                <th className="py-2.5 px-2.5">Berat (g)</th>
                <th className="py-2.5 px-2.5">Harga Reguler</th>
                <th className="py-2.5 px-2.5">Harga VIP</th>
                <th className="py-2.5 px-2.5">Stok</th>
                <th className="py-2.5 px-2.5 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8E6]">
              {variants.map((row, idx) => {
                const invalidVip = row.price_vip > row.price_regular;
                return (
                  <tr key={row.id ?? idx} className="align-top">
                    <td className="py-2.5 px-2">
                      <input
                        type="text"
                        value={row.sku}
                        onChange={(e) =>
                          updateVariant(idx, "sku", e.target.value.toUpperCase())
                        }
                        aria-label={`Kode varian baris ${idx + 1}`}
                        className="w-[140px] min-h-[44px] px-2.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] font-mono text-[#171516]"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={row.color_hex}
                          onChange={(e) =>
                            updateVariant(idx, "color_hex", e.target.value)
                          }
                          aria-label={`Hex warna baris ${idx + 1}`}
                          className="h-[44px] w-[44px] shrink-0 rounded-[8px] border border-[#8F888B] p-0.5 bg-white cursor-pointer"
                        />
                        <input
                          type="text"
                          value={row.color_name}
                          onChange={(e) =>
                            updateVariant(idx, "color_name", e.target.value)
                          }
                          aria-label={`Nama warna baris ${idx + 1}`}
                          className="w-[120px] min-h-[44px] px-2.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="text"
                        value={row.size_label}
                        onChange={(e) =>
                          updateVariant(idx, "size_label", e.target.value)
                        }
                        aria-label={`Ukuran baris ${idx + 1}`}
                        className="w-[74px] min-h-[44px] px-2.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="number"
                        min={1}
                        value={row.weight_grams}
                        onChange={(e) =>
                          updateVariant(
                            idx,
                            "weight_grams",
                            Math.max(0, Number(e.target.value) || 0),
                          )
                        }
                        aria-label={`Berat gram baris ${idx + 1}`}
                        className="w-[88px] min-h-[44px] px-2.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] tabular-nums text-[#171516]"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="number"
                        min={1}
                        value={row.price_regular}
                        onChange={(e) =>
                          updateVariant(
                            idx,
                            "price_regular",
                            Math.max(0, Number(e.target.value) || 0),
                          )
                        }
                        aria-label={`Harga reguler baris ${idx + 1}`}
                        className="w-[124px] min-h-[44px] px-2.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] tabular-nums text-[#171516]"
                      />
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="number"
                        min={1}
                        value={row.price_vip}
                        onChange={(e) =>
                          updateVariant(
                            idx,
                            "price_vip",
                            Math.max(0, Number(e.target.value) || 0),
                          )
                        }
                        aria-label={`Harga VIP baris ${idx + 1}`}
                        className={[
                          "w-[124px] min-h-[44px] px-2.5 rounded-[10px] border text-[16px] tabular-nums text-[#171516]",
                          invalidVip
                            ? "border-[#B91C1C] bg-[#FDECEC]"
                            : "border-[#8F888B] bg-[#F7F5F3]",
                        ].join(" ")}
                      />
                      {invalidVip ? (
                        <p className="text-[12px] font-medium text-[#B91C1C] mt-1">
                          Harus &le; harga reguler
                        </p>
                      ) : null}
                    </td>
                    <td className="py-2.5 px-2">
                      <input
                        type="number"
                        min={0}
                        value={row.stock_qty}
                        onChange={(e) =>
                          updateVariant(
                            idx,
                            "stock_qty",
                            Math.max(0, Number(e.target.value) || 0),
                          )
                        }
                        aria-label={`Stok baris ${idx + 1}`}
                        className="w-[82px] min-h-[44px] px-2.5 rounded-[10px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] tabular-nums text-[#171516]"
                      />
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <button
                        type="button"
                        disabled={variants.length <= 1}
                        onClick={() =>
                          setVariants((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Hapus varian baris ${idx + 1}`}
                        className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#6E686A] hover:bg-[#FDECEC] hover:text-[#B91C1C] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap justify-end gap-3 pb-4">
        <Link href="/admin/products">
          <Button type="button" variant="secondary">
            Batal
          </Button>
        </Link>
        <Button type="submit" variant="primary" size="lg" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan Produk"}
        </Button>
      </div>
    </form>
  );
}
