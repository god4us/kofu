"use client";

import Image from "next/image";
import Link from "next/link";
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Crown,
  Lock,
  MessageCircle,
  Minus,
  Plus,
  Ruler,
  ShieldAlert,
  ShoppingBag,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CountdownTimer } from "@/components/ui/CountdownTimer";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { Skeleton } from "@/components/ui/Skeleton";
import { ProductCard } from "@/features/catalog/ProductCard";
import { useAppShell } from "@/features/shell/AppShellProvider";
import {
  buildWaLink,
  computeServerTimeOffsetMs,
  formatMaskedVipPrice,
  formatRupiah,
} from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { resolveSafeImageSrc } from "@/lib/media";
import { cartService } from "@/services/cartService";
import { type ProductDetailResponse } from "@/services/schemas";
import { storefrontService } from "@/services/storefrontService";
import { SizeGuideOverlay } from "./SizeGuideOverlay";

interface GallerySlide {
  url: string;
  alt: string;
}

const DEFAULT_CAPTIONS = [
  "Tampak Depan — Siluet & Potongan",
  "Detail Bahan & Tekstur Kain",
  "Inspirasi Padu Padan Koleksi",
  "Detail Jahitan & Finishing",
  "Tampilan Warna Koleksi",
];

export function ProductDetailView({ slug }: { slug: string }) {
  const {
    role,
    serverOffsetMs,
    setServerOffsetMs,
    refreshCart,
    showToast,
    openQuickAdd,
  } = useAppShell();

  const [detail, setDetail] = useState<ProductDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeImage, setActiveImage] = useState(0);
  const [selectedColor, setSelectedColor] = useState("");
  const [selectedSize, setSelectedSize] = useState("");
  const [qty, setQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    isDown: boolean;
    startX: number;
    startScrollLeft: number;
  }>({ isDown: false, startX: 0, startScrollLeft: 0 });
  const scrollRafRef = useRef<number | null>(null);

  const loadProduct = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setErrorMessage(null);
    try {
      const response = await storefrontService.getProductBySlug(slug, role);
      setDetail(response);
      setServerOffsetMs(computeServerTimeOffsetMs(response.server_time));
      setActiveImage(0);
      if (trackRef.current) {
        trackRef.current.scrollTo({ left: 0 });
      }
      const firstAvailable =
        response.product.variants.find((v) => v.stock_qty > 0) ??
        response.product.variants[0];
      setSelectedColor(firstAvailable?.color_name ?? "");
      setSelectedSize(firstAvailable?.size_label ?? "");
      setQty(1);
      setActionError(null);
    } catch (err: unknown) {
      if (err instanceof HttpClientError && err.status === 404) {
        setNotFound(true);
      } else if (err instanceof HttpClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Gagal memuat detail produk. Silakan muat ulang.");
      }
      setDetail(null);
    } finally {
      setLoading(false);
    }
  }, [role, setServerOffsetMs, slug]);

  useEffect(() => {
    void loadProduct();
  }, [loadProduct]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const product = detail?.product ?? null;

  const gallerySlides = useMemo<GallerySlide[]>(() => {
    if (!product) return [];
    const seen = new Set<string>();
    const out: GallerySlide[] = [];

    const orderedObjects = [...(product.images ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    );
    for (const im of orderedObjects) {
      const safe = resolveSafeImageSrc(im.image_url);
      if (!safe || seen.has(safe)) continue;
      seen.add(safe);
      const cleanAlt = im.alt_text.trim();
      out.push({
        url: safe,
        alt:
          cleanAlt.length > 0
            ? cleanAlt
            : (DEFAULT_CAPTIONS[out.length] ?? `${product.name} foto ${out.length + 1}`),
      });
    }

    for (const candidate of [product.image_url, ...product.gallery_urls]) {
      const safe = resolveSafeImageSrc(candidate);
      if (!safe || seen.has(safe)) continue;
      seen.add(safe);
      out.push({
        url: safe,
        alt: DEFAULT_CAPTIONS[out.length] ?? `${product.name} foto ${out.length + 1}`,
      });
    }

    return out.slice(0, 5);
  }, [product]);

  const scrollToSlide = useCallback(
    (index: number) => {
      const el = trackRef.current;
      const maxIdx = Math.max(0, gallerySlides.length - 1);
      const clamped = Math.max(0, Math.min(maxIdx, index));
      setActiveImage(clamped);
      if (el) {
        el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
      }
    },
    [gallerySlides.length],
  );

  function handleTrackScroll() {
    const el = trackRef.current;
    if (!el || gallerySlides.length <= 1) return;
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const width = el.clientWidth;
      if (width <= 0) return;
      const idx = Math.round(el.scrollLeft / width);
      const clamped = Math.max(0, Math.min(gallerySlides.length - 1, idx));
      setActiveImage(clamped);
    });
  }

  function handleCarouselKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (gallerySlides.length <= 1) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      scrollToSlide(activeImage + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      scrollToSlide(activeImage - 1);
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || gallerySlides.length <= 1) return;
    const el = trackRef.current;
    if (!el) return;
    dragStateRef.current = {
      isDown: true,
      startX: event.clientX,
      startScrollLeft: el.scrollLeft,
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragStateRef.current.isDown) return;
    const el = trackRef.current;
    if (!el) return;
    const delta = dragStateRef.current.startX - event.clientX;
    el.scrollLeft = dragStateRef.current.startScrollLeft + delta;
  }

  function handlePointerUpOrLeave() {
    if (!dragStateRef.current.isDown) return;
    dragStateRef.current.isDown = false;
    const el = trackRef.current;
    if (!el || el.clientWidth <= 0) return;
    const idx = Math.round(el.scrollLeft / el.clientWidth);
    scrollToSlide(idx);
  }

  const colors = useMemo(() => {
    if (!product) return [];
    const map = new Map<string, string>();
    for (const variant of product.variants) {
      if (!map.has(variant.color_name)) {
        map.set(variant.color_name, variant.color_hex);
      }
    }
    return Array.from(map.entries()).map(([name, hex]) => ({ name, hex }));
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

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20">
        <Skeleton className="h-5 w-40 mb-6 rounded-[6px]" />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12">
          <div className="md:col-span-6 space-y-3">
            <Skeleton className="aspect-[3/4] w-full rounded-[16px]" />
            <Skeleton className="h-8 w-full rounded-[8px]" />
          </div>
          <div className="md:col-span-6 space-y-4">
            <Skeleton className="h-4 w-28 rounded-[6px]" />
            <Skeleton className="h-8 w-4/5 rounded-[8px]" />
            <Skeleton className="h-7 w-40 rounded-[8px]" />
            <Skeleton className="h-24 w-full rounded-[12px]" />
            <Skeleton className="h-12 w-full rounded-[12px]" />
          </div>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-16">
        <EmptyState
          title="Produk tidak ditemukan"
          description="Produk yang Anda cari mungkin sudah diarsipkan atau alamatnya berubah."
          action={
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
            >
              Kembali ke Katalog
            </Link>
          }
        />
      </div>
    );
  }

  if (errorMessage || !detail || !product) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-16">
        <ErrorState
          title="Gagal memuat detail produk"
          description={errorMessage ?? "Silakan coba beberapa saat lagi."}
          onRetry={() => void loadProduct()}
        />
      </div>
    );
  }

  const isVip = role === "MEMBER_VIP";
  const isAdmin = role === "ADMIN";
  const isComingSoon = product.release_phase === "COMING_SOON";
  const isVipEarlyAccess = product.release_phase === "VIP_EARLY_ACCESS";
  const isVipLocked = isVipEarlyAccess && !isVip;
  const totalStock = product.variants.reduce((sum, v) => sum + v.stock_qty, 0);
  const variantStock = activeVariant?.stock_qty ?? 0;
  const isOutOfStock = totalStock <= 0 || variantStock <= 0;

  const regularPrice = activeVariant?.price_regular ?? 0;
  const vipPrice = activeVariant?.price_vip ?? 0;
  const savingsAmount = Math.max(0, regularPrice - vipPrice);
  const displayPrice = isVip ? vipPrice : regularPrice;

  const ctaDisabled =
    submitting || isAdmin || isComingSoon || isVipLocked || isOutOfStock;

  const ctaLabel = submitting
    ? "Menambahkan..."
    : isAdmin
      ? "Tidak Tersedia untuk Admin"
      : isComingSoon
        ? "Segera Hadir"
        : isVipLocked
          ? "Menunggu Rilis Umum"
          : isOutOfStock
            ? "Stok Habis"
            : "Tambah ke Keranjang";

  const waHref = buildWaLink(
    detail.cs_wa_number,
    `Halo Admin Kofu, saya ingin bertanya tentang produk ${product.name}.`,
  );

  const slideCount = gallerySlides.length;
  const activeSlideMeta = gallerySlides[activeImage] ?? gallerySlides[0] ?? null;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const relatedProducts = detail.related_products.slice(0, 3);

  async function handleAddToCart() {
    if (!activeVariant || ctaDisabled) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await cartService.addItem({ variant_id: activeVariant.id, qty });
      await refreshCart();
      showToast(
        `${product!.name} (${activeVariant.color_name}, ${activeVariant.size_label}) masuk ke keranjang.`,
        "success",
      );
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setActionError(err.message);
      } else {
        setActionError("Gagal menambahkan ke keranjang. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-4 md:pt-6 pb-28 md:pb-20">
      {/* Breadcrumb back */}
      <div className="mb-4 md:mb-6">
        <Link
          href="/catalog"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-[14px] font-medium text-[#5E585A] hover:text-[#171516] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Katalog</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Horizontal Smooth Slide Carousel (scroll-snap + drag + keyboard) */}
        <div
          className="md:col-span-6 space-y-3"
          role="region"
          aria-roledescription="carousel"
          aria-label={`Galeri foto ${product.name}`}
          tabIndex={slideCount > 1 ? 0 : -1}
          onKeyDown={handleCarouselKeyDown}
        >
          <div className="relative overflow-hidden rounded-[16px] bg-[#F7F5F3]">
            {slideCount > 0 ? (
              <div
                ref={trackRef}
                onScroll={handleTrackScroll}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUpOrLeave}
                onPointerLeave={handlePointerUpOrLeave}
                className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar select-none cursor-grab active:cursor-grabbing"
              >
                {gallerySlides.map((slide, idx) => (
                  <div
                    key={`${slide.url}-${idx}`}
                    className="relative aspect-[3/4] w-full shrink-0 snap-center snap-always"
                  >
                    <Image
                      src={slide.url}
                      alt={`${product.name} — ${slide.alt}`}
                      fill
                      priority={idx === 0}
                      draggable={false}
                      sizes="(max-width: 767px) 100vw, 50vw"
                      unoptimized={
                        slide.url.startsWith("data:") ||
                        slide.url.startsWith("blob:")
                      }
                      className={[
                        "object-cover",
                        totalStock <= 0 ? "opacity-55 grayscale-[20%]" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="relative aspect-[3/4] w-full">
                <ImagePlaceholder
                  icon="image"
                  iconClassName="h-10 w-10"
                  label={product.name}
                />
              </div>
            )}

            {totalStock <= 0 ? (
              <div
                className="pointer-events-none absolute inset-0 bg-white/40"
                aria-hidden="true"
              />
            ) : null}

            <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-wrap gap-2">
              {totalStock <= 0 ? (
                <Badge variant="dark">Stok Habis</Badge>
              ) : isComingSoon ? (
                <Badge variant="glass">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Segera Hadir</span>
                </Badge>
              ) : isVipEarlyAccess ? (
                <Badge variant="vip">
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isVip ? "Akses VIP Dibuka" : "Akses Awal VIP"}</span>
                </Badge>
              ) : product.is_clearance ? (
                <Badge variant="rose">Diskon Spesial</Badge>
              ) : null}
            </div>
          </div>

          {/* Info Bar Foto Aktif: 01 / 03 + alt_text kiri, thin progress dots kanan */}
          {slideCount > 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[#ECE8E6] bg-[#FAF9F8] px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="shrink-0 text-[12px] font-bold text-[#171516] tabular-nums">
                  {pad2(activeImage + 1)} / {pad2(slideCount)}
                </span>
                <span
                  className="h-3.5 w-px shrink-0 bg-[#DCD6D4]"
                  aria-hidden="true"
                />
                <p className="text-[12px] font-medium text-[#5E585A] truncate">
                  {activeSlideMeta?.alt ?? product.name}
                </p>
              </div>
              {slideCount > 1 ? (
                <div
                  className="flex items-center gap-1 shrink-0"
                  aria-hidden="true"
                >
                  {gallerySlides.map((_, idx) => (
                    <span
                      key={idx}
                      className={[
                        "block h-1.5 rounded-full transition-all duration-300",
                        idx === activeImage
                          ? "w-5 bg-[#9E475C]"
                          : "w-1.5 bg-[#D5CECC]",
                      ].join(" ")}
                    />
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Row of small aspect-[3/4] Thumbnails */}
          {slideCount > 1 ? (
            <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {gallerySlides.map((slide, idx) => {
                const active = idx === activeImage;
                return (
                  <button
                    key={`${slide.url}-thumb-${idx}`}
                    type="button"
                    onClick={() => scrollToSlide(idx)}
                    aria-label={`Lihat foto ${idx + 1}: ${slide.alt}`}
                    aria-current={active ? "true" : undefined}
                    className={[
                      "relative aspect-[3/4] w-[64px] shrink-0 overflow-hidden rounded-[10px] bg-[#F7F5F3] border-2 transition-colors cursor-pointer",
                      active
                        ? "border-[#9E475C]"
                        : "border-transparent opacity-80 hover:opacity-100",
                    ].join(" ")}
                  >
                    <Image
                      src={slide.url}
                      alt={slide.alt}
                      fill
                      sizes="64px"
                      unoptimized={
                        slide.url.startsWith("data:") ||
                        slide.url.startsWith("blob:")
                      }
                      className="object-cover"
                    />
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* Right: Info & Variant Selection */}
        <div className="md:col-span-6 space-y-6">
          <div className="space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#6E686A]">
              {product.category_name}
            </p>
            <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] leading-[1.25] tracking-[-0.012em]">
              {product.name}
            </h1>

            {/* Pricing block */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <span
                className={[
                  "text-[24px] font-bold tabular-nums",
                  isVip ? "text-[#9E475C]" : "text-[#171516]",
                ].join(" ")}
              >
                {formatRupiah(displayPrice)}
              </span>

              {isVip && savingsAmount > 0 ? (
                <>
                  <span className="text-[15px] text-[#6E686A] line-through tabular-nums">
                    {formatRupiah(regularPrice)}
                  </span>
                  <Badge variant="vip">
                    <Crown className="h-3 w-3" aria-hidden="true" />
                    <span className="tabular-nums">
                      Hemat {formatRupiah(savingsAmount)}
                    </span>
                  </Badge>
                </>
              ) : null}
            </div>

            {!isVip && savingsAmount > 0 ? (
              <p className="inline-flex flex-wrap items-center gap-1.5 text-[13px] font-medium text-[#755223] tabular-nums">
                <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Harga khusus Member VIP: {formatMaskedVipPrice(vipPrice)}
                </span>
                <Link
                  href="/faq"
                  className="inline-flex items-center min-h-[44px] px-1 text-[12px] font-semibold underline underline-offset-4 hover:text-[#171516]"
                >
                  Cara membuka harga
                </Link>
              </p>
            ) : null}
          </div>

          {/* Tiered Drop / Role Notice Banners */}
          {isAdmin ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-[14px] bg-[#FEF4E4] border border-[#F5DDB5] p-4 text-[13px] text-[#8C5200]"
            >
              <ShieldAlert
                className="h-5 w-5 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="leading-relaxed">
                Akun <strong>Admin</strong> hanya dapat melihat pratinjau produk
                dan tidak dapat melakukan transaksi belanja.
              </p>
            </div>
          ) : isComingSoon ? (
            <div className="rounded-[14px] bg-[#F7F5F3] border border-[#ECE8E6] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#171516]">
                <Lock className="h-4 w-4 text-[#84384B]" aria-hidden="true" />
                <span>Rilis Mendatang</span>
              </div>
              <p className="text-[13px] text-[#5E585A] leading-relaxed">
                Koleksi ini belum dibuka untuk pemesanan. Pantau hitung mundur
                hingga waktu rilis dimulai.
              </p>
              {product.vip_release_at ?? product.public_release_at ? (
                <CountdownTimer
                  targetIsoTime={
                    (product.vip_release_at ?? product.public_release_at)!
                  }
                  serverOffsetMs={serverOffsetMs}
                  prefixLabel="Dibuka dalam"
                  tone="rose"
                />
              ) : null}
            </div>
          ) : isVipLocked ? (
            <div className="rounded-[14px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 space-y-3">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#755223]">
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>Saat Ini Khusus Akses Awal Member VIP</span>
              </div>
              <p className="text-[13px] text-[#5E585A] leading-relaxed">
                Member VIP dapat melakukan checkout 12 jam lebih awal. Rilis
                umum untuk semua pembeli segera dibuka.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {product.public_release_at ? (
                  <CountdownTimer
                    targetIsoTime={product.public_release_at}
                    serverOffsetMs={serverOffsetMs}
                    prefixLabel="Rilis umum"
                    tone="vip"
                  />
                ) : null}
                <Link
                  href="/faq"
                  className="inline-flex items-center min-h-[44px] text-[13px] font-semibold text-[#755223] underline underline-offset-4 hover:text-[#171516]"
                >
                  Lihat Cara Jadi Member VIP
                </Link>
              </div>
            </div>
          ) : null}

          {/* Color swatch selector */}
          <div className="space-y-2.5 pt-2 border-t border-[#ECE8E6]">
            <p className="text-[14px] font-semibold text-[#171516]">
              Warna:{" "}
              <span className="font-normal text-[#5E585A]">
                {selectedColor}
              </span>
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
                      setActionError(null);
                      const firstAvailable =
                        product.variants.find(
                          (v) => v.color_name === color.name && v.stock_qty > 0,
                        ) ??
                        product.variants.find(
                          (v) => v.color_name === color.name,
                        );
                      if (firstAvailable) {
                        setSelectedSize(firstAvailable.size_label);
                      }
                    }}
                    className={[
                      "inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-[12px] border text-[14px] font-semibold transition-colors cursor-pointer",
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
                        <Check
                          className="h-3 w-3 text-[#171516]"
                          strokeWidth={2.5}
                        />
                      ) : null}
                    </span>
                    <span>{color.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Size selector + Size guide trigger */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[14px] font-semibold text-[#171516]">
                Ukuran Anak
              </p>
              {detail.size_guide ? (
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-[13px] font-semibold text-[#84384B] hover:text-[#6E2D3D] underline underline-offset-4 cursor-pointer"
                >
                  <Ruler className="h-4 w-4" aria-hidden="true" />
                  <span>Panduan Ukuran</span>
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {sizeOptions.map((variant) => {
                const active = variant.size_label === selectedSize;
                const soldOut = variant.stock_qty <= 0;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    disabled={soldOut}
                    onClick={() => {
                      setSelectedSize(variant.size_label);
                      setQty(1);
                      setActionError(null);
                    }}
                    className={[
                      "min-h-[44px] min-w-[64px] px-3.5 rounded-[12px] border text-[14px] font-semibold transition-colors",
                      soldOut
                        ? "border-[#ECE8E6] bg-[#F7F5F3] text-[#6E686A] opacity-70 cursor-not-allowed"
                        : active
                          ? "border-[#9E475C] bg-[#9E475C] text-white cursor-pointer"
                          : "border-[#ECE8E6] bg-white text-[#171516] hover:border-[#8F888B] cursor-pointer",
                    ].join(" ")}
                  >
                    {soldOut ? `${variant.size_label} · Habis` : variant.size_label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quantity stepper + remaining stock */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-0.5">
              <p className="text-[14px] font-semibold text-[#171516]">Jumlah</p>
              <p className="text-[13px] text-[#5E585A] tabular-nums">
                {variantStock > 0
                  ? `Sisa stok: ${variantStock} pcs`
                  : "Stok varian habis"}
              </p>
            </div>

            <div className="inline-flex items-center gap-1 rounded-[12px] border border-[#ECE8E6] bg-[#F7F5F3] p-1">
              <button
                type="button"
                disabled={qty <= 1 || ctaDisabled}
                onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                aria-label="Kurangi jumlah"
                className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] bg-white text-[#171516] disabled:text-[#6E686A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="min-w-[44px] text-center text-[15px] font-semibold text-[#171516] tabular-nums">
                {qty}
              </span>
              <button
                type="button"
                disabled={qty >= variantStock || ctaDisabled}
                onClick={() =>
                  setQty((prev) => Math.min(variantStock, prev + 1))
                }
                aria-label="Tambah jumlah"
                className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] bg-white text-[#171516] disabled:text-[#6E686A] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {actionError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] font-medium text-[#B91C1C]"
            >
              <AlertCircle
                className="h-4 w-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{actionError}</span>
            </div>
          ) : null}

          {/* Desktop Primary CTA */}
          <div className="hidden md:block pt-1">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={ctaDisabled}
              onClick={() => void handleAddToCart()}
            >
              <ShoppingBag className="h-5 w-5" aria-hidden="true" />
              <span>{ctaLabel}</span>
            </Button>
          </div>

          {/* Materials & Care + WA Admin */}
          <div className="rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6] p-5 space-y-4">
            <div className="space-y-2">
              <h2 className="text-[16px] font-semibold text-[#171516]">
                Detail Bahan &amp; Perawatan
              </h2>
              <p className="text-[14px] text-[#5E585A] leading-relaxed">
                {product.description}
              </p>
              <ul className="text-[13px] text-[#5E585A] space-y-1 list-disc pl-5 pt-1">
                <li>Cuci terpisah menggunakan air dingin atau suhu normal.</li>
                <li>Gunakan deterjen lembut agar serat kain tetap halus.</li>
                <li>Setrika suhu rendah dari bagian dalam.</li>
              </ul>
            </div>

            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center gap-2 min-h-[44px] px-4 rounded-[12px] bg-[#EEF5F0] border border-[#DCEAE1] text-[14px] font-semibold text-[#1F5E3E] hover:bg-[#1F5E3E] hover:text-white transition-colors"
            >
              <MessageCircle className="h-4 w-4" aria-hidden="true" />
              <span>Tanya Admin via WhatsApp</span>
            </a>
          </div>
        </div>
      </div>

      {/* Pilihan Selaras untuk Si Kecil (Exact 3-card editorial grid) */}
      {relatedProducts.length > 0 ? (
        <section
          aria-labelledby="heading-related-products"
          className="mt-14 md:mt-20 pt-10 border-t border-[#ECE8E6] space-y-6"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="space-y-1">
              <h2
                id="heading-related-products"
                className="text-[20px] md:text-[24px] font-bold text-[#171516] tracking-[-0.012em]"
              >
                Pilihan Selaras untuk Si Kecil
              </h2>
              <p className="text-[13px] md:text-[14px] text-[#5E585A]">
                Potongan dan ukuran senada untuk melengkapi koleksi harian.
              </p>
            </div>
            <Link
              href="/catalog"
              className="inline-flex items-center min-h-[44px] text-[13px] md:text-[14px] font-semibold text-[#84384B] hover:text-[#6E2D3D] underline underline-offset-4"
            >
              Lihat Semua Koleksi
            </Link>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4 md:gap-6">
            {relatedProducts.map((relProduct) => (
              <ProductCard
                key={relProduct.id}
                product={relProduct}
                role={role}
                serverOffsetMs={serverOffsetMs}
                onQuickAdd={openQuickAdd}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Mobile Sticky Bottom Action Bar (replaces bottom nav on PDP) */}
      <div className="md:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#ECE8E6] shadow-[0_-4px_16px_rgba(23,21,22,0.06)] px-4 pt-3 pb-safe">
        <div className="pb-3 flex items-center gap-3">
          <div className="shrink-0">
            <p className="text-[12px] text-[#6E686A]">Total</p>
            <p
              className={[
                "text-[16px] font-bold tabular-nums",
                isVip ? "text-[#9E475C]" : "text-[#171516]",
              ].join(" ")}
            >
              {formatRupiah(displayPrice * qty)}
            </p>
          </div>
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={ctaDisabled}
            onClick={() => void handleAddToCart()}
          >
            {ctaLabel}
          </Button>
        </div>
      </div>

      {/* Size Guide Modal / Bottom Sheet (OV04) */}
      <SizeGuideOverlay
        open={sizeGuideOpen}
        onClose={() => setSizeGuideOpen(false)}
        sizeGuide={detail.size_guide}
        productName={product.name}
      />
    </div>
  );
}
