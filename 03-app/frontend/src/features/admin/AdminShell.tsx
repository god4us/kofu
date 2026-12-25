"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import {
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldAlert,
  Shirt,
  Store,
  Ticket,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { authService } from "@/services/authService";
import { isMockModeEnabled } from "@/services/sessionService";
import { MOCK_DEMO_PASSWORD_HINT } from "@/services/mockDb";

const ADMIN_NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/products", label: "Produk & Drop", icon: Shirt, exact: false },
  { href: "/admin/orders", label: "Pesanan", icon: Package, exact: false },
  { href: "/admin/vouchers", label: "Voucher", icon: Ticket, exact: false },
  {
    href: "/admin/customers",
    label: "Pelanggan & WA",
    icon: Users,
    exact: false,
  },
  {
    href: "/admin/cms",
    label: "CMS & FAQ",
    icon: LayoutTemplate,
    exact: false,
  },
  {
    href: "/admin/settings",
    label: "Pengaturan & Audit",
    icon: Settings,
    exact: false,
  },
] as const;

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { hydrated, role, user, refreshCart, refreshNotifications, showToast } =
    useAppShell();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [drawerOpen]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await authService.logout();
      await Promise.all([refreshCart(), refreshNotifications()]);
      showToast("Anda telah keluar dari akun Admin.", "info");
      router.replace("/");
    } finally {
      setLoggingOut(false);
    }
  }

  if (!hydrated) {
    return (
      <div className="min-h-[100dvh] bg-[#F6F4F2] p-6 space-y-4">
        <Skeleton className="h-12 w-56 rounded-[12px]" />
        <Skeleton className="h-80 w-full rounded-[16px]" />
      </div>
    );
  }

  if (role === "GUEST") {
    const mockMode = isMockModeEnabled();
    return (
      <div className="min-h-[100dvh] bg-[#F6F4F2] flex items-center justify-center p-4">
        <div className="w-full max-w-[460px] rounded-[20px] border border-[#ECE8E6] bg-white p-6 md:p-8 shadow-[0_8px_24px_rgba(23,21,22,0.06)]">
          <EmptyState
            icon={<UserCheck className="h-6 w-6 text-[#84384B]" aria-hidden="true" />}
            title="Masuk ke Portal Admin Kofu"
            description="Halaman ini khusus pemilik usaha dan tim operasional Kofu untuk mengelola toko, pesanan, dan pelanggan."
            action={
              <div className="w-full space-y-3">
                <Link
                  href="/auth/login?next=/admin"
                  className="w-full inline-flex items-center justify-center min-h-[48px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
                >
                  Masuk sebagai Admin
                </Link>
                {mockMode ? (
                  <p className="text-[12px] text-[#5E585A] leading-relaxed bg-[#F7F5F3] border border-[#ECE8E6] rounded-[10px] p-3">
                    Akun Demo Admin: <strong>admin_kofu</strong> · Sandi:{" "}
                    <strong>{MOCK_DEMO_PASSWORD_HINT}</strong>
                  </p>
                ) : null}
                <Link
                  href="/"
                  className="w-full inline-flex items-center justify-center min-h-[44px] text-[13px] font-semibold text-[#5E585A] hover:text-[#171516]"
                >
                  Kembali ke Beranda Toko
                </Link>
              </div>
            }
          />
        </div>
      </div>
    );
  }

  if (role !== "ADMIN") {
    return (
      <div className="min-h-[100dvh] bg-[#F6F4F2] flex items-center justify-center p-4">
        <div className="w-full max-w-[460px] rounded-[20px] border border-[#ECE8E6] bg-white p-6 md:p-8 shadow-[0_8px_24px_rgba(23,21,22,0.06)]">
          <EmptyState
            icon={<ShieldAlert className="h-6 w-6 text-[#B91C1C]" aria-hidden="true" />}
            title="403 — Akses Khusus Admin"
            description="Akun Anda saat ini terdaftar sebagai pelanggan dan tidak memiliki izin untuk membuka panel pengelolaan Kofu."
            action={
              <Link
                href="/"
                className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#171516] text-white text-[14px] font-semibold hover:bg-[#2E2A2B] transition-colors"
              >
                Kembali ke Toko
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="h-[72px] px-5 flex items-center gap-2.5 border-b border-[#ECE8E6] shrink-0">
        <Link
          href="/admin"
          className="inline-flex items-center gap-2.5 min-h-[44px]"
          aria-label="Kofu Admin Dashboard"
        >
          <Image
            src="/images/kofu-logo-dark.png"
            alt="KOFU"
            width={88}
            height={24}
            className="h-5 w-auto object-contain"
          />
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#171516] text-white text-[12px] font-semibold leading-none">
            Admin
          </span>
        </Link>
      </div>

      <nav
        aria-label="Menu Admin"
        className="flex-1 overflow-y-auto overscroll-contain-sheet p-3 space-y-1"
      >
        {ADMIN_NAV_ITEMS.map((item) => {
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

      <div className="p-3 border-t border-[#ECE8E6] space-y-1.5 shrink-0">
        <div className="px-3 py-2 rounded-[10px] bg-[#F7F5F3]">
          <p className="text-[13px] font-semibold text-[#171516] truncate">
            {user?.full_name ?? "Admin Kofu"}
          </p>
          <p className="text-[12px] text-[#5E585A] truncate">
            @{user?.username ?? "admin_kofu"}
          </p>
        </div>

        <Link
          href="/"
          className="flex items-center gap-2.5 min-h-[44px] px-3 rounded-[10px] text-[13px] font-semibold text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516] transition-colors"
        >
          <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Lihat Toko</span>
        </Link>

        <Button
          type="button"
          variant="ghost"
          fullWidth
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          className="justify-start px-3 text-[#B91C1C] hover:bg-[#FDECEC]"
        >
          <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{loggingOut ? "Keluar..." : "Keluar"}</span>
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-[#F6F4F2] text-[#171516] flex">
      {/* Desktop Fixed Sidebar 248px */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[248px] lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-[#ECE8E6] z-30">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-50 flex animate-kofu-fade"
          role="dialog"
          aria-modal="true"
          aria-label="Navigasi Admin"
        >
          <div
            className="fixed inset-0 bg-[#171516]/45 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[276px] max-w-[85vw] h-[100dvh] bg-white border-r border-[#ECE8E6] shadow-[0_12px_32px_rgba(23,21,22,0.18)] flex flex-col">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Tutup menu"
              className="absolute top-3.5 right-3 inline-flex h-[44px] w-[44px] items-center justify-center rounded-full text-[#5E585A] hover:bg-[#F7F5F3] cursor-pointer"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            {navContent}
          </aside>
        </div>
      ) : null}

      {/* Main workspace */}
      <div className="flex-1 min-w-0 lg:pl-[248px] flex flex-col min-h-[100dvh]">
        {/* Mobile Top Bar */}
        <header className="lg:hidden sticky top-0 z-20 h-[56px] px-3 bg-white/95 backdrop-blur-md border-b border-[#ECE8E6] flex items-center justify-between gap-2 pt-safe">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu Admin"
              className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[#171516] hover:bg-[#F7F5F3] cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-[15px] font-bold text-[#171516] truncate">
              Kofu Admin
            </span>
          </div>

          <Link
            href="/admin/orders"
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-[#F9EFF1] border border-[#EAD8DC] text-[12px] font-semibold text-[#84384B] whitespace-nowrap"
          >
            <Package className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Antrean Order</span>
          </Link>
        </header>

        <div className="flex-1 w-full min-w-0 p-4 md:p-6 lg:p-8 pb-20 lg:pb-10">
          {children}
        </div>
      </div>
    </div>
  );
}
