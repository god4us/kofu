"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, MapPin, Package, User } from "lucide-react";

const ACCOUNT_NAV_ITEMS = [
  { href: "/account", label: "Akun Saya", icon: User, exact: true },
  { href: "/orders", label: "Pesanan Saya", icon: Package, exact: false },
  { href: "/account/addresses", label: "Buku Alamat", icon: MapPin, exact: false },
  { href: "/notifications", label: "Notifikasi", icon: Bell, exact: false },
] as const;

export function AccountNav() {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile horizontal pill tabs */}
      <nav
        aria-label="Navigasi akun"
        className="lg:hidden -mx-4 px-4 overflow-x-auto no-scrollbar pb-1"
      >
        <div className="flex items-center gap-2 w-max">
          {ACCOUNT_NAV_ITEMS.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={[
                  "inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full text-[13px] font-semibold border whitespace-nowrap transition-colors",
                  active
                    ? "bg-[#9E475C] text-white border-[#9E475C]"
                    : "bg-[#F7F5F3] text-[#5E585A] border-[#ECE8E6] hover:text-[#171516]",
                ].join(" ")}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Desktop 260px sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0">
        <nav
          aria-label="Navigasi akun"
          className="sticky top-[116px] rounded-[16px] border border-[#ECE8E6] bg-white p-2.5 space-y-1"
        >
          {ACCOUNT_NAV_ITEMS.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={[
                  "flex items-center gap-3 min-h-[46px] px-3.5 rounded-[12px] text-[14px] font-semibold transition-colors",
                  active
                    ? "bg-[#F9EFF1] text-[#84384B]"
                    : "text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516]",
                ].join(" ")}
              >
                <Icon
                  className={[
                    "h-[18px] w-[18px] shrink-0",
                    active ? "text-[#9E475C]" : "text-[#6E686A]",
                  ].join(" ")}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
