"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutGrid, Package, User } from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Beranda", icon: Home },
  { href: "/catalog", label: "Katalog", icon: LayoutGrid },
  { href: "/orders", label: "Pesanan", icon: Package },
  { href: "/account", label: "Akun", icon: User },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();

  // Sembunyikan bottom nav standar pada halaman Auth, Detail Produk (PDP), Keranjang,
  // Checkout, dan Instruksi Pembayaran agar tidak bertumpuk dengan Sticky Bottom Action Bar.
  if (
    pathname.startsWith("/auth") ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/products/") ||
    pathname === "/cart" ||
    pathname === "/checkout" ||
    /^\/orders\/[^/]+\/pay$/.test(pathname)
  ) {
    return null;
  }

  return (
    <nav
      aria-label="Navigasi bawah"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 px-4 pb-safe pointer-events-none"
    >
      <div className="mx-auto mb-3 max-w-[400px] h-[64px] px-2 rounded-full glass-bubble-nav flex items-center justify-between gap-1 pointer-events-auto">
        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/"
              ? pathname === "/"
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={[
                "flex-1 min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 px-2 transition-colors duration-150",
                isActive
                  ? "glass-bubble-pill-active font-semibold"
                  : "text-[#5E585A] font-medium hover:text-[#171516]",
              ].join(" ")}
            >
              <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
              <span className="text-[12px] leading-none">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
