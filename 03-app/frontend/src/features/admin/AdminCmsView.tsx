"use client";

import Image from "next/image";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  Edit2,
  FolderTree,
  HelpCircle,
  Info,
  LayoutTemplate,
  Plus,
  Ruler,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { resolveSafeImageSrc } from "@/lib/media";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import {
  type AdminCmsData,
  type Banner,
  type Category,
  type FaqItem,
  type SizeGuide,
} from "@/services/schemas";
import {
  BannerFormModal,
  CategoryFormModal,
  FaqFormModal,
  SizeGuideFormModal,
} from "./AdminCmsModals";

type CmsTab = "banners" | "categories" | "size_guides" | "faqs";

export function AdminCmsView() {
  const { showToast } = useAppShell();
  const [cms, setCms] = useState<AdminCmsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CmsTab>("banners");

  // Top-bar & CS WA inline editor
  const [topbar, setTopbar] = useState("");
  const [csWaNumber, setCsWaNumber] = useState("");
  const [savingTopbar, setSavingTopbar] = useState(false);

  // Modals (OV13)
  const [bannerModalOpen, setBannerModalOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);

  const [faqModalOpen, setFaqModalOpen] = useState(false);
  const [editingFaq, setEditingFaq] = useState<FaqItem | null>(null);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);

  const [sgModalOpen, setSgModalOpen] = useState(false);
  const [editingSg, setEditingSg] = useState<SizeGuide | null>(null);

  const loadCms = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const data = await adminService.getAdminCms();
      setCms(data);
      setTopbar(data.topbar_announcement);
      setCsWaNumber(data.cs_wa_number);
    } catch (err: unknown) {
      setCms(null);
      setErrorMessage(
        err instanceof HttpClientError ? err.message : "Gagal memuat konten CMS.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCms();
  }, [loadCms]);

  async function handleSaveTopbar(e: FormEvent) {
    e.preventDefault();
    if (savingTopbar) return;
    setSavingTopbar(true);
    try {
      const current = await adminService.getAdminSettings();
      await adminService.updateAdminSettings({
        ...current,
        topbar_announcement: topbar,
        cs_wa_number: csWaNumber,
      });
      showToast("Pengumuman Top-Bar & nomor WA CS diperbarui.", "success");
      void loadCms();
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan pengumuman.",
        "error",
      );
    } finally {
      setSavingTopbar(false);
    }
  }

  async function handleDeleteBanner(id: string) {
    try {
      await adminService.deleteBanner(id);
      showToast("Banner berhasil dihapus.", "info");
      void loadCms();
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError ? err.message : "Gagal menghapus banner.",
        "error",
      );
    }
  }

  async function handleDeleteFaq(id: string) {
    try {
      await adminService.deleteFaq(id);
      showToast("Pertanyaan FAQ berhasil dihapus.", "info");
      void loadCms();
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError ? err.message : "Gagal menghapus FAQ.",
        "error",
      );
    }
  }

  async function handleDeleteCategory(id: string) {
    try {
      await adminService.deleteCategory(id);
      showToast("Kategori berhasil dihapus.", "info");
      void loadCms();
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menghapus kategori.",
        "error",
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          CMS, Panduan Ukuran &amp; FAQ
        </h1>
        <p className="text-[14px] text-[#5E585A]">
          Setiap perubahan langsung tampil di halaman depan, detail produk, dan
          pusat FAQ tanpa perlu deploy ulang.
        </p>
      </div>

      {/* 4 Separate Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: "banners" as const, label: "Banner & Top-Bar", icon: LayoutTemplate },
          { id: "categories" as const, label: "Kategori", icon: FolderTree },
          { id: "size_guides" as const, label: "Panduan Ukuran", icon: Ruler },
          { id: "faqs" as const, label: "FAQ Publik", icon: HelpCircle },
        ].map((tab) => {
          const active = activeTab === tab.id;
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={[
                "inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer",
                active
                  ? "bg-[#171516] text-white border-[#171516]"
                  : "bg-white text-[#5E585A] border-[#ECE8E6] hover:text-[#171516]",
              ].join(" ")}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-[16px]" />
          <Skeleton className="h-56 w-full rounded-[16px]" />
        </div>
      ) : errorMessage || !cms ? (
        <ErrorState
          title="Gagal memuat konten CMS"
          description={errorMessage ?? "Data CMS belum tersedia."}
          onRetry={() => void loadCms()}
        />
      ) : activeTab === "banners" ? (
        <div className="space-y-6">
          <form
            onSubmit={(e) => void handleSaveTopbar(e)}
            className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4"
          >
            <h2 className="text-[17px] font-bold text-[#171516]">
              Pengumuman Top-Bar &amp; WhatsApp CS
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <Input
                  id="cms-topbar"
                  label="Teks Pengumuman Top-Bar"
                  value={topbar}
                  onChange={(e) => setTopbar(e.target.value)}
                  placeholder="Contoh: Akses Awal Member VIP dibuka 12 jam lebih cepat"
                />
              </div>
              <Input
                id="cms-wa"
                label="Nomor WhatsApp CS"
                value={csWaNumber}
                onChange={(e) => setCsWaNumber(e.target.value)}
                placeholder="6281200000999"
                className="tabular-nums"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={savingTopbar}>
                {savingTopbar ? "Menyimpan..." : "Simpan Pengumuman & WA"}
              </Button>
            </div>
          </form>

          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">
                <h2 className="text-[17px] font-bold text-[#171516]">
                  Banner Hero Beranda
                </h2>
                <p className="inline-flex items-center gap-1.5 text-[12px] text-[#5E585A]">
                  <Info className="h-3.5 w-3.5 shrink-0 text-[#84384B]" aria-hidden="true" />
                  <span>
                    Banner aktif tampil sebagai carousel di halaman depan dan otomatis berganti setiap 8 detik.
                  </span>
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  setEditingBanner(null);
                  setBannerModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Banner</span>
              </Button>
            </div>

            {cms.banners.length === 0 ? (
              <EmptyState
                icon={<LayoutTemplate className="h-6 w-6" aria-hidden="true" />}
                title="Belum ada banner"
                description="Tambahkan banner utama untuk mempercantik halaman depan toko."
              />
            ) : (
              <div className="space-y-3">
                {cms.banners.map((banner) => (
                  <div
                    key={banner.id}
                    className="rounded-[14px] border border-[#ECE8E6] p-4 flex flex-col sm:flex-row sm:items-center gap-4"
                  >
                    <div className="relative h-24 w-full sm:w-44 shrink-0 overflow-hidden rounded-[10px] bg-[#F5EAEB]">
                      {(() => {
                        const bannerSrc = resolveSafeImageSrc(
                          banner.image_url_desktop,
                        );
                        return bannerSrc ? (
                          <Image
                            src={bannerSrc}
                            alt={banner.title}
                            fill
                            sizes="180px"
                            className="object-cover"
                          />
                        ) : (
                          <ImagePlaceholder
                            icon="image"
                            iconClassName="h-6 w-6"
                            label={banner.title}
                          />
                        );
                      })()}
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="neutral">
                          <span className="tabular-nums">Urutan #{banner.sort_order}</span>
                        </Badge>
                        <Badge variant="rose">{banner.badge_text}</Badge>
                        <Badge variant={banner.is_active ? "success" : "neutral"}>
                          {banner.is_active ? "Aktif" : "Nonaktif"}
                        </Badge>
                      </div>
                      <p className="text-[15px] font-bold text-[#171516]">
                        {banner.title}
                      </p>
                      <p className="text-[13px] text-[#5E585A] line-clamp-2">
                        {banner.subtitle}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setEditingBanner(banner);
                          setBannerModalOpen(true);
                        }}
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteBanner(banner.id)}
                        aria-label={`Hapus banner ${banner.title}`}
                        className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[12px] border border-[#F6CFCF] text-[#B91C1C] hover:bg-[#FDECEC] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : activeTab === "categories" ? (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <h2 className="text-[17px] font-bold text-[#171516]">
                Daftar Kategori Produk
              </h2>
              <p className="text-[12px] text-[#5E585A]">
                Atur nama, urutan tampil, dan status aktif kategori. Tautan katalog dibuat otomatis dari nama kategori.
              </p>
            </div>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setEditingCat(null);
                setCatModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Kategori</span>
            </Button>
          </div>

          {cms.categories.length === 0 ? (
            <EmptyState
              icon={<FolderTree className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada kategori produk"
              description="Tambahkan kategori agar produk mudah ditemukan pelanggan di halaman katalog."
            />
          ) : (
            <div className="space-y-3">
              {cms.categories.map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-[14px] border border-[#ECE8E6] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[15px] font-bold text-[#171516]">
                        {cat.name}
                      </p>
                      <Badge variant={cat.is_active ? "success" : "neutral"}>
                        {cat.is_active ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </div>
                    <p className="text-[12px] text-[#5E585A] tabular-nums">
                      Urutan tampil: {cat.sort_order}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setEditingCat(cat);
                        setCatModalOpen(true);
                      }}
                    >
                      <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteCategory(cat.id)}
                      aria-label={`Hapus kategori ${cat.name}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[12px] border border-[#F6CFCF] text-[#B91C1C] hover:bg-[#FDECEC] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : activeTab === "size_guides" ? (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-[#171516]">
              Daftar Panduan Ukuran Anak
            </h2>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setEditingSg(null);
                setSgModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Panduan</span>
            </Button>
          </div>

          {cms.size_guides.length === 0 ? (
            <EmptyState
              icon={<Ruler className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada panduan ukuran"
              description="Buat tabel panduan ukuran agar orang tua mudah memilih size anak."
            />
          ) : (
            <div className="space-y-3">
              {cms.size_guides.map((guide) => (
                <div
                  key={guide.id}
                  className="rounded-[14px] border border-[#ECE8E6] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <p className="text-[15px] font-bold text-[#171516]">
                      {guide.name}
                    </p>
                    <p className="text-[12px] text-[#5E585A] tabular-nums">
                      {guide.rows.length} baris ukuran · {guide.notes}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setEditingSg(guide);
                      setSgModalOpen(true);
                    }}
                  >
                    <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-[#171516]">
              Daftar Pertanyaan FAQ Publik
            </h2>
            <Button
              type="button"
              variant="primary"
              onClick={() => {
                setEditingFaq(null);
                setFaqModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah FAQ</span>
            </Button>
          </div>

          {cms.faqs.length === 0 ? (
            <EmptyState
              icon={<HelpCircle className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada item FAQ"
              description="Tambahkan jawaban singkat agar pembeli mudah memahami cara belanja di Kofu."
            />
          ) : (
            <div className="space-y-3">
              {cms.faqs.map((faq) => (
                <div
                  key={faq.id}
                  className="rounded-[14px] border border-[#ECE8E6] p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="space-y-1 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="rose">{faq.category}</Badge>
                      <Badge variant={faq.is_active ? "success" : "neutral"}>
                        {faq.is_active ? "Tampil" : "Sembunyi"}
                      </Badge>
                    </div>
                    <p className="text-[15px] font-bold text-[#171516]">
                      {faq.question}
                    </p>
                    <p className="text-[13px] text-[#5E585A] leading-relaxed">
                      {faq.answer}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setEditingFaq(faq);
                        setFaqModalOpen(true);
                      }}
                    >
                      <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFaq(faq.id)}
                      aria-label={`Hapus FAQ ${faq.question}`}
                      className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[12px] border border-[#F6CFCF] text-[#B91C1C] hover:bg-[#FDECEC] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <BannerFormModal
        open={bannerModalOpen}
        initialBanner={editingBanner}
        onClose={() => setBannerModalOpen(false)}
        onSaved={() => {
          showToast("Banner berhasil disimpan.", "success");
          void loadCms();
        }}
      />

      <FaqFormModal
        open={faqModalOpen}
        initialFaq={editingFaq}
        onClose={() => setFaqModalOpen(false)}
        onSaved={() => {
          showToast("Pertanyaan FAQ berhasil disimpan.", "success");
          void loadCms();
        }}
      />

      <CategoryFormModal
        open={catModalOpen}
        initialCategory={editingCat}
        onClose={() => setCatModalOpen(false)}
        onSaved={() => {
          showToast("Kategori berhasil disimpan.", "success");
          void loadCms();
        }}
      />

      <SizeGuideFormModal
        open={sgModalOpen}
        initialGuide={editingSg}
        onClose={() => setSgModalOpen(false)}
        onSaved={() => {
          showToast("Panduan ukuran berhasil disimpan.", "success");
          void loadCms();
        }}
      />
    </div>
  );
}
