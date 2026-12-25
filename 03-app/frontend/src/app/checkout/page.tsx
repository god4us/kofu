import type { Metadata } from "next";
import { CheckoutView } from "@/features/checkout/CheckoutView";

export const metadata: Metadata = {
  title: "Checkout — Kofu",
  description:
    "Selesaikan pilihan alamat, kurir pengiriman, voucher, dan pembayaran pesanan Kofu Anda.",
};

export default function CheckoutPage() {
  return <CheckoutView />;
}
