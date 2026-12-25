"use client";

import Image from "next/image";
import Link from "next/link";
import { Bell, Crown, Search, ShoppingBag } from "lucide-react";
import { useAppShell } from "./AppShellProvider";

export function MobileHeader() {
  const { role, user, cart, unreadCount, openSearch } = useAppShell();
  const isVip = role === "MEMBER_VIP";
  const isLoggedIn = role !== "GUEST" && user !== null;

  return (
    <header className="md:hidden sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[#ECE8E6] pt-safe">
      <div className="h-[56px] px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center min-h-[44px] shrink-0"
            aria-label="Kofu Beranda"
          >
            <Image
              src="/images/kofu-logo-dark.png"
              alt="KOFU"
              width={96}
              height={28}
              priority
              className="h-6 w-auto object-contain"
            />
          </Link>
          {isVip ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F8F3EA] border border-[#E5D4B7] text-[#755223] text-[12px] font-semibold">
              <Crown className="h-3 w-3" aria-hidden="true" />
              <span>VIP</span>
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={openSearch}
            aria-label="Cari produk"
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#171516] hover:bg-[#F7F5F3] transition-colors cursor-pointer"
          >
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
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
        </div>
      </div>
    </header>
  );
}
