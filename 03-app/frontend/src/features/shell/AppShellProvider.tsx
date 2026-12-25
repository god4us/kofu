"use client";

import { usePathname } from "next/navigation";
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { cartService, subscribeCartChange } from "@/services/cartService";
import {
  notificationService,
  subscribeNotificationsChange,
} from "@/services/notificationService";
import {
  readMockSettings,
  subscribeStorefrontChange,
} from "@/services/mockDb";
import {
  type AppSettings,
  type CartSummary,
  type Product,
  type SessionUser,
  type UserRole,
} from "@/services/schemas";
import {
  sessionService,
  subscribeSessionChange,
} from "@/services/sessionService";
import { type MockHomeScenario } from "@/services/storefrontService";
import { SearchOverlay } from "@/features/search/SearchOverlay";
import { QuickAddOverlay } from "@/features/catalog/QuickAddOverlay";
import { DesktopNavbar } from "./DesktopNavbar";
import { MobileHeader } from "./MobileHeader";
import { MobileBottomNav } from "./MobileBottomNav";
import { SiteFooter } from "./SiteFooter";
import { MockRoleSwitcher } from "./MockRoleSwitcher";

interface ToastMessage {
  id: number;
  tone: "success" | "error" | "info";
  text: string;
}

interface AppShellContextValue {
  hydrated: boolean;
  role: UserRole;
  user: SessionUser | null;
  cart: CartSummary;
  unreadCount: number;
  settings: AppSettings;
  serverOffsetMs: number;
  mockScenario: MockHomeScenario;
  setMockScenario: (scenario: MockHomeScenario) => void;
  setServerOffsetMs: (offsetMs: number) => void;
  setSettings: (settings: AppSettings) => void;
  switchRole: (role: UserRole) => void;
  refreshCart: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  openSearch: () => void;
  openQuickAdd: (product: Product) => void;
  showToast: (text: string, tone?: ToastMessage["tone"]) => void;
}

const EMPTY_CART: CartSummary = {
  items: [],
  total_qty: 0,
  subtotal: 0,
  total_weight_grams: 0,
};

const AppShellContext = createContext<AppShellContextValue | null>(null);

export function useAppShell(): AppShellContextValue {
  const ctx = useContext(AppShellContext);
  if (!ctx) {
    throw new Error("useAppShell harus dipakai di dalam AppShellProvider.");
  }
  return ctx;
}

export function AppShellProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isAuthRoute = pathname.startsWith("/auth");
  const isAdminRoute = pathname.startsWith("/admin");
  const hideStorefrontChrome = isAuthRoute || isAdminRoute;

  const [hydrated, setHydrated] = useState(false);
  const [role, setRole] = useState<UserRole>("GUEST");
  const [user, setUser] = useState<SessionUser | null>(null);
  const [cart, setCart] = useState<CartSummary>(EMPTY_CART);
  const [unreadCount, setUnreadCount] = useState(0);
  const [settings, setSettings] = useState<AppSettings>(() =>
    readMockSettings(),
  );
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [mockScenario, setMockScenario] = useState<MockHomeScenario>("normal");

  const [searchOpen, setSearchOpen] = useState(false);
  const [quickAddProduct, setQuickAddProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (text: string, tone: ToastMessage["tone"] = "info") => {
      setToast({ id: Date.now(), tone, text });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadSessionAndCart = useCallback(async () => {
    const session = await sessionService.getCurrentSession();
    setRole(session.role);
    setUser(session.user);
    if (session.role === "GUEST") {
      setCart(cartService.getLocalGuestCart());
      setUnreadCount(0);
      return;
    }
    if (session.role === "ADMIN" || isAdminRoute) {
      setCart(EMPTY_CART);
    } else {
      try {
        const summary = await cartService.getCart();
        setCart(summary);
      } catch {
        setCart(EMPTY_CART);
      }
    }
    if (isAuthRoute) {
      setUnreadCount(0);
      return;
    }
    try {
      const notif = await notificationService.getNotifications(session.role);
      setUnreadCount(notif.unread_count);
    } catch {
      setUnreadCount(0);
    }
  }, [isAdminRoute, isAuthRoute]);

  const refreshCart = useCallback(async () => {
    const session = await sessionService.getCurrentSession();
    if (session.role === "GUEST") {
      setCart(cartService.getLocalGuestCart());
      return;
    }
    if (session.role === "ADMIN" || isAdminRoute) {
      setCart(EMPTY_CART);
      return;
    }
    try {
      const summary = await cartService.getCart();
      setCart(summary);
    } catch {
      setCart(EMPTY_CART);
    }
  }, [isAdminRoute]);

  const refreshNotifications = useCallback(async () => {
    if (isAuthRoute) {
      setUnreadCount(0);
      return;
    }
    try {
      const session = await sessionService.getCurrentSession();
      if (session.role === "GUEST") {
        setUnreadCount(0);
        return;
      }
      const notif = await notificationService.getNotifications(session.role);
      setUnreadCount(notif.unread_count);
    } catch {
      setUnreadCount(0);
    }
  }, [isAuthRoute]);

  useEffect(() => {
    setHydrated(true);
    void loadSessionAndCart();
    const unsubSession = subscribeSessionChange(() => {
      void loadSessionAndCart();
    });
    const unsubCart = subscribeCartChange(() => {
      void refreshCart();
    });
    const unsubNotif = subscribeNotificationsChange(() => {
      void refreshNotifications();
    });
    const unsubStorefront = subscribeStorefrontChange(() => {
      setSettings(readMockSettings());
      void refreshCart();
    });
    return () => {
      unsubSession();
      unsubCart();
      unsubNotif();
      unsubStorefront();
    };
  }, [loadSessionAndCart, refreshCart, refreshNotifications]);

  const switchRole = useCallback(
    (nextRole: UserRole) => {
      const snapshot = sessionService.switchMockRole(nextRole);
      setRole(snapshot.role);
      setUser(snapshot.user);
      void refreshCart();
      const labelMap: Record<UserRole, string> = {
        GUEST: "Pengunjung (Guest)",
        MEMBER: "Member Reguler",
        MEMBER_VIP: "Member VIP",
        ADMIN: "Admin Kofu",
      };
      showToast(`Mode tampilan beralih ke ${labelMap[nextRole]}.`, "info");
    },
    [refreshCart, showToast],
  );

  const openSearch = useCallback(() => setSearchOpen(true), []);
  const openQuickAdd = useCallback((product: Product) => {
    setQuickAddProduct(product);
  }, []);

  const value = useMemo<AppShellContextValue>(
    () => ({
      hydrated,
      role,
      user,
      cart,
      unreadCount,
      settings,
      serverOffsetMs,
      mockScenario,
      setMockScenario,
      setServerOffsetMs,
      setSettings,
      switchRole,
      refreshCart,
      refreshNotifications,
      openSearch,
      openQuickAdd,
      showToast,
    }),
    [
      hydrated,
      role,
      user,
      cart,
      unreadCount,
      settings,
      serverOffsetMs,
      mockScenario,
      switchRole,
      refreshCart,
      refreshNotifications,
      openSearch,
      openQuickAdd,
      showToast,
    ],
  );

  const toastClasses =
    toast?.tone === "success"
      ? "bg-[#156E42] text-white"
      : toast?.tone === "error"
        ? "bg-[#B91C1C] text-white"
        : "bg-[#171516] text-white";

  return (
    <AppShellContext.Provider value={value}>
      <div className="min-h-[100dvh] flex flex-col bg-white text-[#171516]">
        {hideStorefrontChrome ? null : <DesktopNavbar />}
        {hideStorefrontChrome ? null : <MobileHeader />}
        <main className="flex-1 w-full">{children}</main>
        {hideStorefrontChrome ? null : <SiteFooter />}
        {hideStorefrontChrome ? null : <MobileBottomNav />}
      </div>

      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
      />

      <QuickAddOverlay
        product={quickAddProduct}
        onClose={() => setQuickAddProduct(null)}
      />

      <MockRoleSwitcher />

      {toast ? (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          className={[
            "fixed left-1/2 -translate-x-1/2 bottom-[96px] md:bottom-6 z-[60] max-w-[92vw] px-4 py-3 rounded-[12px] text-[14px] font-medium shadow-[0_12px_32px_rgba(23,21,22,0.18)] animate-kofu-fade",
            toastClasses,
          ].join(" ")}
        >
          {toast.text}
        </div>
      ) : null}
    </AppShellContext.Provider>
  );
}
