"use client";

import Image from "next/image";
import Link from "next/link";
import { Bell, Crown, Search, ShoppingBag, User } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useAppShell } from "./AppShellProvider";

export function DesktopNavbar() {
  const { role, user, cart, unreadCount, settings, openSearch } = useAppShell();
  const isVip = role === "MEMBER_VIP";
  const isLoggedIn = role !== "GUEST" && user !== null;
  const accountHref = isLoggedIn ? "/account" : "/auth/login";

  return (
    <header className="hidden md:block sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[#ECE8E6]">
      {settings.topbar_announcement ? (
        <div className="bg-[#F5EAEB] border-b border-[#EAD8DC]/70">
          <div className="mx-auto max-w-[1280px] px-8 py-2 text-center text-[12px] font-medium text-[#84384B]">
            {settings.topbar_announcement}
          </div>
        </div>
      ) : null}
      <div className="mx-auto max-w-[1280px] h-[72px] px-8 flex items-center justify-between gap-6">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            className="inline-flex items-center min-h-[44px] shrink-0"
            aria-label="Kofu Beranda"
          >
            <Image
              src="/images/kofu-logo-dark.png"
              alt="KOFU"
              width={112}
              height={32}
              priority
              className="h-7 w-auto object-contain"
            />
          </Link>
          <nav aria-label="Navigasi utama">
            <Link
              href="/catalog"
              className="inline-flex items-center min-h-[44px] px-2 text-[15px] font-medium text-[#171516] hover:text-[#9E475C] transition-colors"
            >
              Katalog
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={openSearch}
            aria-label="Cari produk"
            className="inline-flex items-center gap-2.5 min-h-[44px] px-4 rounded-full bg-[#F7F5F3] border border-[#ECE8E6] text-[14px] text-[#5E585A] hover:border-[#D7D0CE] hover:text-[#171516] transition-colors cursor-pointer"
          >
            <Search className="h-4 w-4 text-[#5E585A]" aria-hidden="true" />
            <span className="pr-4">Cari pakaian anak...</span>
          </button>

          {isVip ? (
            <Badge variant="vip" className="min-h-[36px] px-3">
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>VIP</span>
            </Badge>
          ) : null}

          {isLoggedIn ? (
            <Link
              href="/notifications"
              aria-label={`Notifikasi (${unreadCount} belum dibaca)`}
              className="relative inline-flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#171516] hover:bg-[#F7F5F3] transition-colors"
            >
              <Bell className="h-5 w-5" aria-hidden="true" />
              {unreadCount > 0 ? (
                <span className="absolute top-1 right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[#9E475C] text-white text-[12px] font-semibold leading-none inline-flex items-center justify-center tabular-nums">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </Link>
          ) : null}

          <Link
            href="/cart"
            aria-label={`Keranjang belanja (${cart.total_qty} item)`}
            className="relative inline-flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#171516] hover:bg-[#F7F5F3] transition-colors"
          >
            <ShoppingBag className="h-5 w-5" aria-hidden="true" />
            {cart.total_qty > 0 ? (
              <span className="absolute top-1 right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[#9E475C] text-white text-[12px] font-semibold leading-none inline-flex items-center justify-center tabular-nums">
                {cart.total_qty > 99 ? "99+" : cart.total_qty}
              </span>
            ) : null}
          </Link>

          <Link
            href={accountHref}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-full border border-[#ECE8E6] bg-white text-[14px] font-semibold text-[#171516] hover:bg-[#F7F5F3] transition-colors"
          >
            <User className="h-4 w-4 text-[#5E585A]" aria-hidden="true" />
            <span>{isLoggedIn ? user.full_name.split(" ")[0] : "Masuk"}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}
