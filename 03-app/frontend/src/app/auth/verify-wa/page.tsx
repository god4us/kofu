import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyWaView } from "@/features/auth/VerifyWaView";

export const metadata: Metadata = {
  title: "Verifikasi WhatsApp",
  description: "Masukkan 6 digit kode OTP WhatsApp untuk mengaktifkan akun Kofu.",
};

export default function VerifyWaPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-[#F6F4F2]" />}>
      <VerifyWaView />
    </Suspense>
  );
}
