"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { ArrowLeft, CheckCircle2, Crown, ShieldCheck } from "lucide-react";
import { useAppShell } from "@/features/shell/AppShellProvider";

export interface AuthShellProps {
  title: string;
  subtitle: string;
  backHref?: string;
  backLabel?: string;
  skipRedirectIfAuthed?: boolean;
  children: ReactNode;
}

const AUTH_BENEFITS = [
  "Keranjang tersinkron otomatis di HP & komputer",
  "Akses awal 12 jam lebih cepat untuk Member VIP",
  "Lacak status pesanan dan resi langsung dari akun",
] as const;

export function AuthShell({
  title,
  subtitle,
  backHref = "/",
  backLabel = "Kembali ke Beranda",
  skipRedirectIfAuthed = false,
  children,
}: AuthShellProps) {
  const router = useRouter();
  const { hydrated, role } = useAppShell();

  useEffect(() => {
    if (!hydrated || skipRedirectIfAuthed) return;
    if (role === "ADMIN") {
      router.replace("/admin");
    } else if (role === "MEMBER" || role === "MEMBER_VIP") {
      router.replace("/");
    }
  }, [hydrated, role, router, skipRedirectIfAuthed]);

  return (
    <div className="min-h-[100dvh] bg-white md:bg-[#F6F4F2] flex flex-col md:items-center md:justify-center md:p-6 lg:p-10">
      {/* Mobile clean top header */}
      <div className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#ECE8E6] pt-safe">
        <div className="h-[56px] px-2 flex items-center justify-between">
          <Link
            href={backHref}
            aria-label={backLabel}
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#171516] hover:bg-[#F7F5F3] transition-colors"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <Link href="/" aria-label="Kofu Beranda" className="inline-flex items-center min-h-[44px]">
            <Image
              src="/images/kofu-logo-dark.png"
              alt="KOFU"
              width={92}
              height={26}
              priority
              className="h-5 w-auto object-contain"
            />
          </Link>
          <span className="h-[44px] w-[44px]" aria-hidden="true" />
        </div>
      </div>

      {/* Main split / centered editorial card */}
      <div className="w-full flex-1 md:flex-none md:max-w-[980px] md:rounded-[24px] bg-white md:border md:border-[#ECE8E6] md:shadow-[0_12px_36px_rgba(23,21,22,0.06)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
        {/* Desktop Editorial Visual Panel */}
        <aside className="hidden md:flex md:col-span-5 relative flex-col justify-between p-8 bg-[#F5EAEB] border-r border-[#EAD8DC] overflow-hidden">
          <div className="relative z-10 space-y-6">
            <Link
              href={backHref}
              className="inline-flex items-center gap-2 min-h-[44px] -ml-2 px-2 rounded-[10px] text-[13px] font-semibold text-[#84384B] hover:bg-white/60 transition-colors"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{backLabel}</span>
            </Link>

            <div className="space-y-2">
              <Image
                src="/images/kofu-logo-dark.png"
                alt="KOFU"
                width={120}
                height={34}
                priority
                className="h-7 w-auto object-contain"
              />
              <p className="text-[22px] font-bold leading-[1.3] text-[#171516] tracking-[-0.012em] pt-2">
                Lembut di kulit, nyaman untuk setiap momen si kecil.
              </p>
            </div>
          </div>

          <div className="relative z-10 mt-6 rounded-[16px] overflow-hidden border border-[#EAD8DC] aspect-[4/3] bg-[#EFE0E2]">
            <Image
              src="/images/hero-editorial.png"
              alt="Koleksi pakaian anak Kofu"
              fill
              sizes="(min-width: 768px) 380px, 100vw"
              className="object-cover"
              priority
            />
          </div>

          <div className="relative z-10 mt-6 space-y-2.5">
            {AUTH_BENEFITS.map((item) => (
              <div
                key={item}
                className="flex items-start gap-2.5 text-[13px] text-[#5E585A] leading-snug"
              >
                <CheckCircle2
                  className="h-4 w-4 text-[#9E475C] shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </aside>

        {/* Form Column */}
        <section className="md:col-span-7 flex flex-col justify-center px-5 py-7 sm:px-8 md:px-10 md:py-10 pb-safe">
          <div className="w-full max-w-[420px] mx-auto space-y-6">
            <header className="space-y-1.5">
              <h1 className="text-[24px] md:text-[26px] font-bold text-[#171516] tracking-[-0.012em] leading-tight">
                {title}
              </h1>
              <p className="text-[14px] text-[#5E585A] leading-relaxed">
                {subtitle}
              </p>
            </header>

            {children}

            <div className="pt-4 border-t border-[#ECE8E6] flex items-center justify-center gap-4 text-[12px] text-[#6E686A]">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#1F5E3E]" aria-hidden="true" />
                Verifikasi WhatsApp
              </span>
              <span className="text-[#D7D0CE]" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Crown className="h-4 w-4 text-[#755223]" aria-hidden="true" />
                Program Member VIP
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
