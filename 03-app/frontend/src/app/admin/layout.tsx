import type { ReactNode } from "react";
import type { Metadata } from "next";
import { AdminShell } from "@/features/admin/AdminShell";

export const metadata: Metadata = {
  title: "Panel Admin — Kofu",
  description:
    "Portal pengelolaan produk, pesanan, voucher, pelanggan, konten, dan pengaturan toko Kofu.",
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminShell>{children}</AdminShell>;
}
