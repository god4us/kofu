"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { authService, maskWaNumber } from "@/services/authService";
import { MOCK_DEMO_PASSWORD_HINT } from "@/services/mockDb";
import { LoginInputSchema } from "@/services/schemas";
import { isMockModeEnabled } from "@/services/sessionService";
import { AuthShell } from "./AuthShell";
import { getSafeNextPath } from "./authHelpers";
import { PasswordInput } from "./PasswordInput";

export function LoginView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshCart, refreshNotifications, showToast } = useAppShell();

  const nextParam = searchParams.get("next");
  const resetSuccess = searchParams.get("reset") === "success";
  const [skipAutoRedirect, setSkipAutoRedirect] = useState(false);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const showMockHint = isMockModeEnabled();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const parsed = LoginInputSchema.safeParse({ identifier, password });
    if (!parsed.success) {
      const nextErrors: { identifier?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "identifier") nextErrors.identifier = issue.message;
        if (key === "password") nextErrors.password = issue.message;
      }
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setSkipAutoRedirect(true);

    try {
      const result = await authService.login(parsed.data);
      await Promise.all([refreshCart(), refreshNotifications()]);

      const firstClamp = result.clamped_messages[0];
      if (firstClamp) {
        showToast(firstClamp, "info");
      } else {
        showToast(`Selamat datang kembali, ${result.user.full_name}!`, "success");
      }

      if (result.user.role === "ADMIN") {
        router.replace("/admin");
      } else {
        router.replace(getSafeNextPath(nextParam, "/"));
      }
    } catch (err: unknown) {
      setSkipAutoRedirect(false);
      if (err instanceof HttpClientError) {
        if (err.code === "WA_VERIFICATION_REQUIRED") {
          const waFromErr = err.errors?.[0]?.code ?? "";
          showToast("Selesaikan verifikasi WhatsApp OTP terlebih dahulu.", "info");
          const query = new URLSearchParams({
            wa: waFromErr,
            masked: maskWaNumber(waFromErr),
            purpose: "REGISTER_VERIFY",
          });
          if (nextParam) query.set("next", nextParam);
          router.push(`/auth/verify-wa?${query.toString()}`);
          return;
        }
        setFormError(err.message);
      } else {
        setFormError("Terjadi kendala saat masuk. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Masuk ke Akun Kofu"
      subtitle="Gunakan username atau nomor WhatsApp terdaftar untuk melanjutkan belanja."
      skipRedirectIfAuthed={skipAutoRedirect}
    >
      {resetSuccess ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] p-3.5 text-[13px] font-medium text-[#156E42]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Password berhasil diperbarui. Silakan masuk dengan password baru Anda.</span>
        </div>
      ) : null}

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
          id="login-identifier"
          name="identifier"
          type="text"
          label="Username atau Nomor WhatsApp"
          placeholder="Contoh: bunda_rina atau 081234567890"
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={fieldErrors.identifier}
          disabled={submitting}
        />

        <div className="space-y-1.5">
          <PasswordInput
            id="login-password"
            name="password"
            label="Password"
            placeholder="Masukkan password Anda"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            disabled={submitting}
          />
          <div className="flex justify-end">
            <Link
              href="/auth/forgot-password"
              className="inline-flex items-center min-h-[44px] px-1 text-[13px] font-semibold text-[#84384B] hover:text-[#6E2D3D] transition-colors"
            >
              Lupa Password?
            </Link>
          </div>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting}
        >
          {submitting ? "Memeriksa Akun..." : "Masuk"}
        </Button>
      </form>

      <p className="text-center text-[14px] text-[#5E585A]">
        Belum punya akun Kofu?{" "}
        <Link
          href={
            nextParam
              ? `/auth/register?next=${encodeURIComponent(nextParam)}`
              : "/auth/register"
          }
          className="inline-flex items-center min-h-[44px] font-semibold text-[#84384B] hover:text-[#6E2D3D] transition-colors"
        >
          Daftar Akun Baru
        </Link>
      </p>

      {showMockHint ? (
        <div className="rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-3.5 space-y-2 text-[12px] text-[#5E585A]">
          <div className="flex items-center gap-1.5 font-semibold text-[#171516]">
            <Info className="h-3.5 w-3.5 text-[#84384B]" aria-hidden="true" />
            <span>Akun Demo Simulasi (Password: {MOCK_DEMO_PASSWORD_HINT})</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: "bunda_rina", label: "Member VIP" },
              { id: "ibu_sari", label: "Member" },
              { id: "admin_kofu", label: "Admin" },
            ].map((demo) => (
              <button
                key={demo.id}
                type="button"
                onClick={() => {
                  setIdentifier(demo.id);
                  setPassword(MOCK_DEMO_PASSWORD_HINT);
                  setFieldErrors({});
                  setFormError(null);
                }}
                className="min-h-[44px] px-3 rounded-[10px] bg-white border border-[#ECE8E6] text-[12px] font-semibold text-[#171516] hover:bg-[#F9EFF1] hover:border-[#EAD8DC] hover:text-[#84384B] transition-colors cursor-pointer"
              >
                {demo.id} ({demo.label})
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </AuthShell>
  );
}
