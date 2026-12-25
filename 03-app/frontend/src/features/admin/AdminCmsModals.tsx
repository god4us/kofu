"use client";

import Image from "next/image";
import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { AlertCircle, Upload } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { HttpClientError } from "@/lib/httpClient";
import { resolveSafeImageSrc } from "@/lib/media";
import { adminService } from "@/services/adminService";
import {
  type Banner,
  type Category,
  type FaqItem,
  type SizeGuide,
} from "@/services/schemas";

export function BannerFormModal({
  open,
  initialBanner,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialBanner: Banner | null;
  onClose: () => void;
  onSaved: (saved: Banner) => void;
}) {
  const isDesktop = useIsDesktop();
  const [badgeText, setBadgeText] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaHref, setCtaHref] = useState("/catalog");
  const [imageDesktop, setImageDesktop] = useState("/images/banner-hero-desktop.png");
  const [imageMobile, setImageMobile] = useState("/images/banner-hero-mobile.png");
  const [sortOrder, setSortOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [uploadingDesktop, setUploadingDesktop] = useState(false);
  const [uploadingMobile, setUploadingMobile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialBanner) {
      setBadgeText(initialBanner.badge_text);
      setTitle(initialBanner.title);
      setSubtitle(initialBanner.subtitle);
      setCtaLabel(initialBanner.cta_label);
      setCtaHref(initialBanner.cta_href);
      setImageDesktop(initialBanner.image_url_desktop ?? "");
      setImageMobile(initialBanner.image_url_mobile ?? "");
      setSortOrder(initialBanner.sort_order);
      setIsActive(initialBanner.is_active);
    } else {
      setBadgeText("Koleksi Baru 2026");
      setTitle("");
      setSubtitle("");
      setCtaLabel("Jelajahi Koleksi");
      setCtaHref("/catalog");
      setImageDesktop("/images/banner-hero-desktop.png");
      setImageMobile("/images/banner-hero-mobile.png");
      setSortOrder(1);
      setIsActive(true);
    }
  }, [open, initialBanner]);

  async function handleBannerUpload(
    event: ChangeEvent<HTMLInputElement>,
    target: "desktop" | "mobile",
  ) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null);
    if (target === "desktop") setUploadingDesktop(true);
    else setUploadingMobile(true);
    try {
      const uploadedUrl = await adminService.uploadMockProductImage(file);
      if (target === "desktop") {
        setImageDesktop(uploadedUrl);
        if (!imageMobile.trim()) {
          setImageMobile(uploadedUrl);
        }
      } else {
        setImageMobile(uploadedUrl);
      }
    } catch (err: unknown) {
      setError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal mengunggah foto banner.",
      );
    } finally {
      if (target === "desktop") setUploadingDesktop(false);
      else setUploadingMobile(false);
      event.target.value = "";
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await adminService.saveBanner({
        id: initialBanner?.id,
        badge_text: badgeText,
        title,
        subtitle,
        cta_label: ctaLabel,
        cta_href: ctaHref,
        image_url_desktop: imageDesktop,
        image_url_mobile: imageMobile || imageDesktop,
        sort_order: sortOrder,
        is_active: isActive,
      });
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof HttpClientError ? err.message : "Gagal menyimpan banner.");
    } finally {
      setSaving(false);
    }
  }

  const form = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-3.5">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-[10px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <Input id="bnr-badge" label="Badge Kecil" value={badgeText} onChange={(e) => setBadgeText(e.target.value)} />
        </div>
        <Input
          id="bnr-sort"
          type="number"
          min={0}
          label="Urutan Tampil"
          value={sortOrder}
          onChange={(e) => setSortOrder(Math.max(0, Number(e.target.value) || 0))}
          className="tabular-nums"
        />
      </div>
      <Input id="bnr-title" label="Judul Utama" value={title} onChange={(e) => setTitle(e.target.value)} />
      <div className="space-y-1.5">
        <label htmlFor="bnr-sub" className="block text-[14px] font-semibold text-[#171516]">Subjudul</label>
        <textarea id="bnr-sub" rows={2} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="w-full min-h-[76px] p-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px]" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input id="bnr-cta" label="Label Tombol" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} />
        <Input id="bnr-href" label="Tujuan Tautan" value={ctaHref} onChange={(e) => setCtaHref(e.target.value)} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-[12px] border border-[#ECE8E6] bg-[#FAF9F8] p-3 space-y-2.5">
          <p className="text-[13px] font-semibold text-[#171516]">Foto Banner Desktop</p>
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[8px] bg-[#F5EAEB]">
            {(() => {
              const src = resolveSafeImageSrc(imageDesktop);
              return src ? (
                <Image
                  src={src}
                  alt="Pratinjau banner desktop"
                  fill
                  sizes="260px"
                  className="object-cover"
                  unoptimized={src.startsWith("data:") || src.startsWith("blob:")}
                />
              ) : (
                <ImagePlaceholder icon="image" iconClassName="h-5 w-5" label="Desktop" />
              );
            })()}
          </div>
          <label className="inline-flex w-full items-center justify-center gap-2 min-h-[44px] px-3 rounded-[10px] border border-[#8F888B] bg-white text-[13px] font-semibold text-[#171516] hover:bg-[#F7F5F3] cursor-pointer">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{uploadingDesktop ? "Mengunggah..." : "Unggah Foto Banner"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingDesktop}
              onChange={(e) => void handleBannerUpload(e, "desktop")}
              className="sr-only"
            />
          </label>
        </div>

        <div className="rounded-[12px] border border-[#ECE8E6] bg-[#FAF9F8] p-3 space-y-2.5">
          <p className="text-[13px] font-semibold text-[#171516]">Foto Banner Mobile</p>
          <div className="relative aspect-[16/9] w-full overflow-hidden rounded-[8px] bg-[#F5EAEB]">
            {(() => {
              const src = resolveSafeImageSrc(imageMobile || imageDesktop);
              return src ? (
                <Image
                  src={src}
                  alt="Pratinjau banner mobile"
                  fill
                  sizes="260px"
                  className="object-cover"
                  unoptimized={src.startsWith("data:") || src.startsWith("blob:")}
                />
              ) : (
                <ImagePlaceholder icon="image" iconClassName="h-5 w-5" label="Mobile" />
              );
            })()}
          </div>
          <label className="inline-flex w-full items-center justify-center gap-2 min-h-[44px] px-3 rounded-[10px] border border-[#8F888B] bg-white text-[13px] font-semibold text-[#171516] hover:bg-[#F7F5F3] cursor-pointer">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{uploadingMobile ? "Mengunggah..." : "Unggah Foto Mobile"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={uploadingMobile}
              onChange={(e) => void handleBannerUpload(e, "mobile")}
              className="sr-only"
            />
          </label>
        </div>
      </div>
      <p className="text-[12px] text-[#5E585A]">
        Format JPG, PNG, atau WebP (maks. 5 MB). Banner aktif otomatis berganti setiap 8 detik di halaman depan.
      </p>
      <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer text-[14px] font-medium">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 accent-[#9E475C]" />
        <span>Tampilkan Banner Aktif</span>
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
        <Button type="submit" variant="primary" disabled={saving || uploadingDesktop || uploadingMobile}>{saving ? "Menyimpan..." : "Simpan Banner"}</Button>
      </div>
    </form>
  );

  const label = initialBanner ? "Edit Banner Hero" : "Tambah Banner Hero";
  return isDesktop ? (
    <Modal open={open} onClose={onClose} title={label} maxWidthClass="max-w-[560px]">{form}</Modal>
  ) : (
    <BottomSheet open={open} onClose={onClose} title={label}>{form}</BottomSheet>
  );
}

export function FaqFormModal({
  open,
  initialFaq,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialFaq: FaqItem | null;
  onClose: () => void;
  onSaved: (saved: FaqItem) => void;
}) {
  const isDesktop = useIsDesktop();
  const [category, setCategory] = useState("Member VIP");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [sortOrder, setSortOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialFaq) {
      setCategory(initialFaq.category);
      setQuestion(initialFaq.question);
      setAnswer(initialFaq.answer);
      setSortOrder(initialFaq.sort_order);
      setIsActive(initialFaq.is_active);
    } else {
      setCategory("Member VIP");
      setQuestion("");
      setAnswer("");
      setSortOrder(5);
      setIsActive(true);
    }
  }, [open, initialFaq]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await adminService.saveFaq({
        id: initialFaq?.id,
        category,
        question,
        answer,
        sort_order: sortOrder,
        is_active: isActive,
      });
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof HttpClientError ? err.message : "Gagal menyimpan FAQ.");
    } finally {
      setSaving(false);
    }
  }

  const form = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-3.5">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-[10px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <Input id="faq-cat" label="Kategori" value={category} onChange={(e) => setCategory(e.target.value)} />
        </div>
        <Input id="faq-sort" type="number" label="Urutan" value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value) || 0)} className="tabular-nums" />
      </div>
      <Input id="faq-q" label="Pertanyaan" value={question} onChange={(e) => setQuestion(e.target.value)} />
      <div className="space-y-1.5">
        <label htmlFor="faq-a" className="block text-[14px] font-semibold text-[#171516]">Jawaban</label>
        <textarea id="faq-a" rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} className="w-full min-h-[108px] p-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px]" />
      </div>
      <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer text-[14px] font-medium">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 accent-[#9E475C]" />
        <span>Tampilkan di Halaman FAQ Publik</span>
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? "Menyimpan..." : "Simpan FAQ"}</Button>
      </div>
    </form>
  );

  const label = initialFaq ? "Edit Pertanyaan FAQ" : "Tambah Pertanyaan FAQ";
  return isDesktop ? (
    <Modal open={open} onClose={onClose} title={label} maxWidthClass="max-w-[540px]">{form}</Modal>
  ) : (
    <BottomSheet open={open} onClose={onClose} title={label}>{form}</BottomSheet>
  );
}

export function CategoryFormModal({
  open,
  initialCategory,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialCategory: Category | null;
  onClose: () => void;
  onSaved: (saved: Category) => void;
}) {
  const isDesktop = useIsDesktop();
  const [name, setName] = useState("");
  const [sortOrder, setSortOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialCategory) {
      setName(initialCategory.name);
      setSortOrder(initialCategory.sort_order);
      setIsActive(initialCategory.is_active);
    } else {
      setName("");
      setSortOrder(4);
      setIsActive(true);
    }
  }, [open, initialCategory]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await adminService.saveCategory({
        id: initialCategory?.id,
        name,
        sort_order: sortOrder,
        is_active: isActive,
      });
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof HttpClientError ? err.message : "Gagal menyimpan kategori.");
    } finally {
      setSaving(false);
    }
  }

  const form = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-3.5">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-[10px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      <Input
        id="cat-name"
        label="Nama Kategori"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Contoh: Setelan & Piyama"
      />
      <Input
        id="cat-sort"
        type="number"
        min={0}
        label="Urutan Tampil (Sort Order)"
        value={sortOrder}
        onChange={(e) => setSortOrder(Math.max(0, Number(e.target.value) || 0))}
        className="tabular-nums"
      />
      <label className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer text-[14px] font-medium">
        <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 accent-[#9E475C]" />
        <span>Kategori Aktif</span>
      </label>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Kategori"}</Button>
      </div>
    </form>
  );

  const label = initialCategory ? "Edit Kategori" : "Tambah Kategori";
  return isDesktop ? (
    <Modal open={open} onClose={onClose} title={label} maxWidthClass="max-w-[480px]">{form}</Modal>
  ) : (
    <BottomSheet open={open} onClose={onClose} title={label}>{form}</BottomSheet>
  );
}

export function SizeGuideFormModal({
  open,
  initialGuide,
  onClose,
  onSaved,
}: {
  open: boolean;
  initialGuide: SizeGuide | null;
  onClose: () => void;
  onSaved: (saved: SizeGuide) => void;
}) {
  const isDesktop = useIsDesktop();
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [rowsText, setRowsText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialGuide) {
      setName(initialGuide.name);
      setNotes(initialGuide.notes);
      setRowsText(
        initialGuide.rows
          .map((r) => `${r.size}|${r.age_range}|${r.chest_cm}|${r.length_cm}`)
          .join("\n"),
      );
    } else {
      setName("");
      setNotes("Toleransi jahit 1–2 cm.");
      setRowsText("2T|1–2 th|60 cm|38 cm\n4T|3–4 th|66 cm|43 cm");
    }
  }, [open, initialGuide]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const parsedRows = rowsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split("|").map((p) => p.trim());
        return {
          size: parts[0] || "2T",
          age_range: parts[1] || "-",
          chest_cm: parts[2] || "-",
          length_cm: parts[3] || "-",
        };
      });

    try {
      const saved = await adminService.saveSizeGuide({
        id: initialGuide?.id,
        name,
        columns:
          initialGuide?.columns ?? [
            "Ukuran",
            "Estimasi Usia",
            "Lingkar Dada",
            "Panjang Baju",
          ],
        rows: parsedRows,
        notes,
      });
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      setError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan panduan ukuran.",
      );
    } finally {
      setSaving(false);
    }
  }

  const form = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-3.5">
      {error ? (
        <div role="alert" className="flex items-start gap-2 rounded-[10px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] text-[#B91C1C]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      <Input id="sg-name" label="Nama Panduan Ukuran" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="space-y-1.5">
        <label htmlFor="sg-rows" className="block text-[14px] font-semibold text-[#171516]">
          Baris Ukuran (format: Ukuran|Usia|Dada/Pinggang|Panjang)
        </label>
        <textarea
          id="sg-rows"
          rows={5}
          value={rowsText}
          onChange={(e) => setRowsText(e.target.value)}
          className="w-full min-h-[120px] p-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] font-mono"
        />
      </div>
      <Input id="sg-notes" label="Catatan Tambahan" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="secondary" onClick={onClose}>Batal</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? "Menyimpan..." : "Simpan Panduan"}</Button>
      </div>
    </form>
  );

  const label = initialGuide ? "Edit Panduan Ukuran" : "Tambah Panduan Ukuran";
  return isDesktop ? (
    <Modal open={open} onClose={onClose} title={label} maxWidthClass="max-w-[540px]">{form}</Modal>
  ) : (
    <BottomSheet open={open} onClose={onClose} title={label}>{form}</BottomSheet>
  );
}
