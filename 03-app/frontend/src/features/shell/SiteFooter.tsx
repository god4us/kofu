"use client";

import Image from "next/image";
import Link from "next/link";
import { HelpCircle, MessageCircle } from "lucide-react";
import { buildWaLink } from "@/lib/format";
import { useAppShell } from "./AppShellProvider";

export function SiteFooter() {
  const { settings } = useAppShell();
  const waHref = buildWaLink(
    settings.cs_wa_number,
    "Halo Admin Kofu, saya ingin bertanya seputar koleksi Kofu.",
  );

  return (
    <footer className="w-full bg-white border-t border-[#ECE8E6] pb-[92px] md:pb-0">
      <div className="mx-auto max-w-[1280px] h-[72px] md:h-[76px] px-4 md:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            aria-label="Kofu Beranda"
            className="inline-flex items-center min-h-[44px] shrink-0"
          >
            <Image
              src="/images/kofu-logo-dark.png"
              alt="KOFU"
              width={88}
              height={24}
              loading="eager"
              className="h-5 w-auto object-contain"
            />
          </Link>
          <span className="text-[#D7D0CE]" aria-hidden="true">
            ·
          </span>
          <p className="text-[12px] text-[#6E686A] whitespace-nowrap">
            © 2026 Kofu
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Link
            href="/faq"
            aria-label="Pusat FAQ"
            className="footer-expand-btn border border-[#ECE8E6] bg-[#F7F5F3] text-[#171516] hover:bg-[#F9EFF1] hover:border-[#EAD8DC] hover:text-[#84384B]"
          >
            <HelpCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="footer-expand-label text-[13px] font-semibold">
              Pusat FAQ
            </span>
          </Link>

          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Chat Admin melalui WhatsApp"
            className="footer-expand-btn border border-[#DCEAE1] bg-[#EEF5F0] text-[#1F5E3E] hover:bg-[#1F5E3E] hover:border-[#1F5E3E] hover:text-white"
          >
            <MessageCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="footer-expand-label text-[13px] font-semibold">
              Chat Admin
            </span>
          </a>
        </div>
      </div>
    </footer>
  );
}
