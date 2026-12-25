"use client";

import Image from "next/image";
import Link from "next/link";
import {
  type TouchEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Crown } from "lucide-react";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { resolveSafeImageSrc } from "@/lib/media";
import { type Banner } from "@/services/schemas";

const AUTO_SLIDE_INTERVAL_MS = 8_000;
const SWIPE_THRESHOLD_PX = 45;

export interface HeroBannerProps {
  banners: Banner[];
}

export function HeroBanner({ banners }: HeroBannerProps) {
  const orderedBanners = useMemo(
    () =>
      [...banners]
        .filter((b) => b.is_active)
        .sort((a, b) => a.sort_order - b.sort_order),
    [banners],
  );

  const count = orderedBanners.length;
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [timerTick, setTimerTick] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    setActiveIndex((prev) => (prev >= count ? 0 : prev));
  }, [count]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mediaQuery.matches);
    const onChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };
    mediaQuery.addEventListener("change", onChange);
    return () => mediaQuery.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibilityChange = () => {
      setIsTabHidden(document.visibilityState === "hidden");
    };
    onVisibilityChange();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  const goToIndex = useCallback(
    (nextIndex: number) => {
      if (count <= 1) return;
      const wrapped = ((nextIndex % count) + count) % count;
      setActiveIndex(wrapped);
      setTimerTick((t) => t + 1);
    },
    [count],
  );

  const goNext = useCallback(() => {
    goToIndex(activeIndex + 1);
  }, [activeIndex, goToIndex]);

  const goPrev = useCallback(() => {
    goToIndex(activeIndex - 1);
  }, [activeIndex, goToIndex]);

  useEffect(() => {
    if (count <= 1 || isHovered || isTabHidden) return;
    const id = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % count);
      setTimerTick((t) => t + 1);
    }, AUTO_SLIDE_INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [count, isHovered, isTabHidden, timerTick]);

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStartXRef.current = event.touches[0]?.clientX ?? null;
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null || count <= 1) return;
    const endX = event.changedTouches[0]?.clientX;
    if (typeof endX !== "number") return;
    const delta = startX - endX;
    if (Math.abs(delta) < SWIPE_THRESHOLD_PX) return;
    if (delta > 0) {
      goNext();
    } else {
      goPrev();
    }
  }

  if (count === 0) return null;

  return (
    <section
      aria-label="Koleksi unggulan"
      aria-roledescription="carousel"
      className="mx-auto max-w-[1280px] px-4 md:px-8 pt-4 md:pt-6"
    >
      <div
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="relative overflow-hidden rounded-[16px] hero-mist-surface min-h-[456px] md:min-h-[420px]"
      >
        {/* Crossfading slides stacked with stable height to guarantee 0 CLS */}
        <div className="grid">
          {orderedBanners.map((banner, idx) => {
            const isActive = idx === activeIndex;
            const desktopSrc = resolveSafeImageSrc(banner.image_url_desktop);
            const mobileSrc =
              resolveSafeImageSrc(banner.image_url_mobile) ?? desktopSrc;
            return (
              <div
                key={banner.id}
                aria-hidden={!isActive}
                className={[
                  "col-start-1 row-start-1 grid grid-cols-1 md:grid-cols-12 items-stretch min-h-[456px] md:min-h-[420px]",
                  prefersReducedMotion
                    ? ""
                    : "transition-all duration-700 ease-out",
                  isActive
                    ? "opacity-100 translate-x-0 z-10 pointer-events-auto"
                    : "opacity-0 translate-x-2 z-0 pointer-events-none",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {/* Editorial copy column */}
                <div className="relative z-10 order-2 md:order-1 md:col-span-6 flex flex-col justify-center px-5 pt-5 pb-14 md:px-12 md:pt-10 md:pb-16 gap-3.5 md:gap-4">
                  <div className="inline-flex self-start items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFFFFFEB] border border-[#E5D4B7] text-[#755223] text-[12px] font-semibold">
                    <Crown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{banner.badge_text}</span>
                  </div>

                  {idx === 0 ? (
                    <h1 className="text-[24px] md:text-[36px] font-bold text-[#171516] leading-[1.2] tracking-[-0.015em]">
                      {banner.title}
                    </h1>
                  ) : (
                    <h2 className="text-[24px] md:text-[36px] font-bold text-[#171516] leading-[1.2] tracking-[-0.015em]">
                      {banner.title}
                    </h2>
                  )}

                  <p className="text-[14px] md:text-[15px] text-[#5E585A] leading-[1.55] max-w-[460px]">
                    {banner.subtitle}
                  </p>

                  <div className="pt-1">
                    <Link
                      href={banner.cta_href}
                      tabIndex={isActive ? 0 : -1}
                      className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[15px] font-semibold hover:bg-[#84384B] active:bg-[#6E2D3D] transition-colors"
                    >
                      <span>{banner.cta_label}</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {/* Responsive editorial photography */}
                <div className="relative order-1 md:order-2 md:col-span-6 aspect-[16/10] md:aspect-auto md:min-h-[420px] w-full overflow-hidden bg-[#F7F5F3]">
                  {!desktopSrc && !mobileSrc ? (
                    <ImagePlaceholder
                      icon="image"
                      iconClassName="h-10 w-10"
                      label={banner.title}
                    />
                  ) : (
                    <>
                      {desktopSrc ? (
                        <Image
                          src={desktopSrc}
                          alt={banner.title}
                          fill
                          priority={idx === 0}
                          loading={idx === 0 ? undefined : "eager"}
                          sizes="(max-width: 767px) 0px, 50vw"
                          className="hidden md:block object-cover object-top"
                          unoptimized={
                            desktopSrc.startsWith("data:") ||
                            desktopSrc.startsWith("blob:")
                          }
                        />
                      ) : null}
                      {mobileSrc ? (
                        <Image
                          src={mobileSrc}
                          alt={banner.title}
                          fill
                          priority={idx === 0}
                          loading={idx === 0 ? undefined : "eager"}
                          sizes="(max-width: 767px) 100vw, 0px"
                          className="md:hidden object-cover object-center"
                          unoptimized={
                            mobileSrc.startsWith("data:") ||
                            mobileSrc.startsWith("blob:")
                          }
                        />
                      ) : null}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Prev / Next buttons (44x44px) */}
        {count > 1 ? (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Banner sebelumnya"
              className="hidden md:inline-flex absolute left-3 top-1/2 -translate-y-1/2 z-20 h-[44px] w-[44px] items-center justify-center rounded-full bg-white/85 backdrop-blur-sm border border-[#ECE8E6] text-[#171516] shadow-sm hover:bg-white hover:border-[#8F888B] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Banner berikutnya"
              className="hidden md:inline-flex absolute right-3 top-1/2 -translate-y-1/2 z-20 h-[44px] w-[44px] items-center justify-center rounded-full bg-white/85 backdrop-blur-sm border border-[#ECE8E6] text-[#171516] shadow-sm hover:bg-white hover:border-[#8F888B] transition-colors cursor-pointer"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>

            {/* Bottom indicator pills/dots with accessible touch targets */}
            <div
              role="tablist"
              aria-label="Pilih slide banner"
              className="absolute inset-x-0 bottom-1.5 z-20 flex items-center justify-center md:justify-start md:left-12 gap-0.5"
            >
              {orderedBanners.map((banner, idx) => {
                const active = idx === activeIndex;
                return (
                  <button
                    key={banner.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Tampilkan slide ${idx + 1} dari ${count}`}
                    onClick={() => goToIndex(idx)}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-1 cursor-pointer"
                  >
                    <span
                      className={[
                        "block h-2 rounded-full transition-all duration-300",
                        active
                          ? "w-7 bg-[#9E475C]"
                          : "w-2 bg-[#171516]/25 hover:bg-[#171516]/45",
                      ].join(" ")}
                    />
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
