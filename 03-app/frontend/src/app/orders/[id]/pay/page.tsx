import type { Metadata } from "next";
import { OrderPaymentView } from "@/features/orders/OrderPaymentView";

export const metadata: Metadata = {
  title: "Instruksi Pembayaran — Kofu",
  description:
    "Selesaikan pembayaran QRIS atau Virtual Account untuk pesanan Kofu Anda.",
};

export default async function OrderPayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderPaymentView orderId={id} />;
}
