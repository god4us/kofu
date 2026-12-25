import { Suspense } from "react";
import type { Metadata } from "next";
import { Skeleton } from "@/components/ui/Skeleton";
import { OrdersListView } from "@/features/orders/OrdersListView";

export const metadata: Metadata = {
  title: "Pesanan Saya — Kofu",
  description:
    "Lihat daftar pesanan aktif, selesai, dan dibatalkan di akun Kofu Anda.",
};

export default function OrdersPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20 space-y-4">
          <Skeleton className="h-8 w-48 rounded-[8px]" />
          <Skeleton className="h-48 w-full rounded-[16px]" />
        </div>
      }
    >
      <OrdersListView />
    </Suspense>
  );
}
