"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AlertCircle, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { authService } from "@/services/authService";
import { RegisterInputSchema } from "@/services/schemas";
import { AuthShell } from "./AuthShell";
import { PasswordInput } from "./PasswordInput";

type RegisterFieldErrors = Partial<
  Record<"full_name" | "username" | "wa_number" | "password", string>
>;

export function RegisterView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useAppShell();
  const nextParam = searchParams.get("next");

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [waNumber, setWaNumber] = useState("");
  const [password, setPassword] = useState("");
  const [waPromoOptIn, setWaPromoOptIn] = useState(true);

  const [fieldErrors, setFieldErrors] = useState<RegisterFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const parsed = RegisterInputSchema.safeParse({
      full_name: fullName,
      username,
      wa_number: waNumber,
      password,
      wa_promo_opt_in: waPromoOptIn,
    });

    if (!parsed.success) {
      const errors: RegisterFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          key === "full_name" ||
          key === "username" ||
          key === "wa_number" ||
          key === "password"
        ) {
          errors[key] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const dispatch = await authService.register(parsed.data);
      showToast("Kode verifikasi 6 digit telah dikirim ke WhatsApp Anda.", "success");

      const query = new URLSearchParams({
        wa: dispatch.wa_number,
        masked: dispatch.masked_wa,
        purpose: "REGISTER_VERIFY",
        exp: dispatch.expires_at,
        resend: dispatch.resend_available_at,
      });
      if (nextParam) query.set("next", nextParam);
      router.push(`/auth/verify-wa?${query.toString()}`);
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        const nextErr: RegisterFieldErrors = {};
        if (err.errors) {
          for (const item of err.errors) {
            if (
              item.field === "full_name" ||
              item.field === "username" ||
              item.field === "wa_number" ||
              item.field === "password"
            ) {
              nextErr[item.field] = item.message;
            }
          }
        }
        setFieldErrors(nextErr);
        setFormError(err.message);
      } else {
        setFormError("Gagal membuat akun. Silakan coba beberapa saat lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Daftar Akun Baru"
      subtitle="Buat akun untuk menyimpan keranjang, melacak pesanan, dan mengumpulkan EXP Member VIP."
      backHref="/auth/login"
      backLabel="Kembali ke Masuk"
    >
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3.5 text-[13px] font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        <Input
          id="reg-full-name"
          name="full_name"
          type="text"
          label="Nama Lengkap"
          placeholder="Contoh: Bunda Rina Wijaya"
          autoComplete="name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          error={fieldErrors.full_name}
          disabled={submitting}
        />

        <Input
          id="reg-username"
          name="username"
          type="text"
          label="Username"
          placeholder="Contoh: bunda_rina"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase())}
          error={fieldErrors.username}
          helperText="4–30 karakter: huruf kecil, angka, atau garis bawah (_)."
          disabled={submitting}
        />

        <Input
          id="reg-wa-number"
          name="wa_number"
          type="tel"
          inputMode="tel"
          label="Nomor WhatsApp"
          placeholder="Contoh: 081234567890"
          autoComplete="tel"
          value={waNumber}
          onChange={(e) => setWaNumber(e.target.value)}
          error={fieldErrors.wa_number}
          helperText="Kode OTP 6 digit akan dikirim ke nomor ini."
          disabled={submitting}
        />

        <PasswordInput
          id="reg-password"
          name="password"
          label="Password"
          placeholder="Minimal 8 karakter"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          helperText="Gunakan minimal 8 karakter dengan kombinasi huruf dan angka."
          disabled={submitting}
        />

        <label
          htmlFor="reg-wa-opt-in"
          className="flex items-start gap-3 min-h-[44px] p-3 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer hover:bg-[#F5EAEB]/50 transition-colors"
        >
          <input
            id="reg-wa-opt-in"
            type="checkbox"
            checked={waPromoOptIn}
            onChange={(e) => setWaPromoOptIn(e.target.checked)}
            disabled={submitting}
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#9E475C] rounded cursor-pointer"
          />
          <span className="text-[13px] text-[#5E585A] leading-snug">
            <span className="inline-flex items-center gap-1 font-semibold text-[#171516]">
              <MessageSquare className="h-3.5 w-3.5 text-[#1F5E3E]" aria-hidden="true" />
              Info promo &amp; rilis baru via WhatsApp
            </span>
            <br />
            Saya bersedia menerima kabar koleksi terbaru dan promo khusus dari Kofu.
          </span>
        </label>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting}
        >
          {submitting ? "Mengirim Kode OTP..." : "Daftar & Kirim OTP WA"}
        </Button>
      </form>

      <p className="text-center text-[14px] text-[#5E585A]">
        Sudah punya akun?{" "}
        <Link
          href={
            nextParam
              ? `/auth/login?next=${encodeURIComponent(nextParam)}`
              : "/auth/login"
          }
          className="inline-flex items-center min-h-[44px] font-semibold text-[#84384B] hover:text-[#6E2D3D] transition-colors"
        >
          Masuk di sini
        </Link>
      </p>
    </AuthShell>
  );
}
