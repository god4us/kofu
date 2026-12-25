import type { Metadata } from "next";
import { OrderDetailView } from "@/features/orders/OrderDetailView";

export const metadata: Metadata = {
  title: "Detail Pesanan — Kofu",
  description:
    "Lihat rincian produk, status pengiriman, nomor resi, dan pembayaran pesanan Kofu Anda.",
};

export default async function OrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderDetailView orderId={id} />;
}
