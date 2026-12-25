import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginView } from "@/features/auth/LoginView";

export const metadata: Metadata = {
  title: "Masuk Akun",
  description: "Masuk ke akun Kofu menggunakan username atau nomor WhatsApp Anda.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[100dvh] bg-[#F6F4F2]" />}>
      <LoginView />
    </Suspense>
  );
}
