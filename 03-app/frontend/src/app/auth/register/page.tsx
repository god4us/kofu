import type { Metadata } from "next";
import { Suspense } from "react";
import { RegisterView } from "@/features/auth/RegisterView";

export const metadata: Metadata = {
  title: "Daftar Akun Baru",
  description: "Daftar akun Kofu dengan verifikasi WhatsApp OTP.",
};

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-[#F6F4F2]" />}>
      <RegisterView />
    </Suspense>
  );
}
