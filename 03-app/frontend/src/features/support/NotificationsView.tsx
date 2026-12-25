"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck, Crown, Package, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { notificationService } from "@/services/notificationService";
import { type NotificationItem } from "@/services/schemas";

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (Number.isNaN(diffMs) || diffMs < 60_000) return "Baru saja";
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  return `${days} hari lalu`;
}

export function NotificationsView() {
  const router = useRouter();
  const { role, refreshNotifications, showToast } = useAppShell();
  const isGuest = role === "GUEST";

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    if (role === "GUEST") {
      setItems([]);
      setUnreadCount(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await notificationService.getNotifications(role);
      setItems(data.items);
      setUnreadCount(data.unread_count);
    } catch {
      setItems([]);
      setUnreadCount(0);
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  async function handleMarkAllRead() {
    const updated = await notificationService.markAllAsRead(role);
    setItems(updated.items);
    setUnreadCount(updated.unread_count);
    await refreshNotifications();
    showToast("Semua notifikasi ditandai sudah dibaca.", "success");
  }

  async function handleOpenItem(item: NotificationItem) {
    if (!item.is_read) {
      const updated = await notificationService.markAsRead(item.id, role);
      setItems(updated.items);
      setUnreadCount(updated.unread_count);
      await refreshNotifications();
    }
    router.push(item.href);
  }

  return (
    <div className="mx-auto max-w-[820px] px-4 md:px-8 pt-6 pb-16 md:pt-10 md:pb-20 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[#ECE8E6]">
        <div className="space-y-1">
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Notifikasi
          </h1>
          <p className="text-[14px] text-[#5E585A] tabular-nums">
            {isGuest
              ? "Pembaruan pesanan dan kabar Member VIP."
              : unreadCount > 0
                ? `${unreadCount} notifikasi belum dibaca`
                : "Semua notifikasi sudah dibaca"}
          </p>
        </div>

        {!isGuest && unreadCount > 0 ? (
          <Button variant="secondary" onClick={() => void handleMarkAllRead()}>
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Tandai Semua Dibaca</span>
          </Button>
        ) : null}
      </div>

      {isGuest ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" aria-hidden="true" />}
          title="Masuk untuk melihat notifikasi Anda"
          description="Pantau perubahan status pesanan dan pengumuman kenaikan Member VIP langsung dari akun Anda."
          action={
            <Link
              href="/auth/login?next=/notifications"
              className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
            >
              Masuk ke Akun
            </Link>
          }
        />
      ) : loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <Skeleton key={idx} className="h-24 w-full rounded-[16px]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada notifikasi"
          description="Kabar terbaru mengenai pesanan dan rilis koleksi Kofu akan muncul di halaman ini."
          action={
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
            >
              Jelajahi Katalog
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isVipNotif = item.type === "VIP_UPGRADE";
            const isOrder = item.type === "ORDER";
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => void handleOpenItem(item)}
                className={[
                  "w-full text-left rounded-[16px] border p-4 md:p-5 flex items-start gap-3.5 transition-colors cursor-pointer",
                  item.is_read
                    ? "bg-white border-[#ECE8E6] hover:bg-[#F7F5F3]"
                    : isVipNotif
                      ? "bg-[#F8F3EA]/75 border-[#E5D4B7] hover:bg-[#F8F3EA]"
                      : "bg-[#F9EFF1]/75 border-[#EAD8DC] hover:bg-[#F9EFF1]",
                ].join(" ")}
              >
                <span
                  className={[
                    "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border",
                    isVipNotif
                      ? "bg-white border-[#E5D4B7] text-[#755223]"
                      : isOrder
                        ? "bg-white border-[#EAD8DC] text-[#84384B]"
                        : "bg-white border-[#ECE8E6] text-[#171516]",
                  ].join(" ")}
                >
                  {isVipNotif ? (
                    <Crown className="h-5 w-5" aria-hidden="true" />
                  ) : isOrder ? (
                    <Package className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={
                          isVipNotif ? "vip" : isOrder ? "rose" : "neutral"
                        }
                      >
                        {isVipNotif
                          ? "Member VIP"
                          : isOrder
                            ? "Pesanan"
                            : "Rilis Baru"}
                      </Badge>
                      {!item.is_read ? (
                        <span
                          className="h-2 w-2 rounded-full bg-[#9E475C]"
                          aria-label="Belum dibaca"
                        />
                      ) : null}
                    </div>
                    <span className="text-[12px] text-[#6E686A] tabular-nums">
                      {formatRelativeTime(item.created_at)}
                    </span>
                  </div>

                  <p className="text-[15px] font-semibold text-[#171516] leading-snug">
                    {item.title}
                  </p>
                  <p className="text-[13px] md:text-[14px] text-[#5E585A] leading-relaxed">
                    {item.body}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
