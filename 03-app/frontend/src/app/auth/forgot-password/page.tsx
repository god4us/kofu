import type { Metadata } from "next";
import { Suspense } from "react";
import { ForgotPasswordView } from "@/features/auth/ForgotPasswordView";

export const metadata: Metadata = {
  title: "Lupa Password",
  description: "Pulihkan password akun Kofu melalui kode OTP WhatsApp.",
};

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-[#F6F4F2]" />}>
      <ForgotPasswordView />
    </Suspense>
  );
}
