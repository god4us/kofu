"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { AlertCircle, Clock, Info, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { authService } from "@/services/authService";
import { MOCK_OTP_DEMO_CODE } from "@/services/mockDb";
import {
  ForgotPasswordInputSchema,
  ResetPasswordInputSchema,
} from "@/services/schemas";
import { isMockModeEnabled } from "@/services/sessionService";
import { AuthShell } from "./AuthShell";
import { formatMmSs } from "./authHelpers";
import { OtpInput } from "./OtpInput";
import { PasswordInput } from "./PasswordInput";

function getRemainingSeconds(iso: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.ceil((ms - Date.now()) / 1000));
}

export function ForgotPasswordView() {
  const router = useRouter();
  const { showToast } = useAppShell();
  const showMockHint = isMockModeEnabled();

  const [step, setStep] = useState<1 | 2>(1);
  const [identifier, setIdentifier] = useState("");
  const [waNumber, setWaNumber] = useState("");
  const [maskedWa, setMaskedWa] = useState("");
  const [expiresAtIso, setExpiresAtIso] = useState<string | null>(null);
  const [resendAtIso, setResendAtIso] = useState<string | null>(null);

  const [expirySec, setExpirySec] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [fieldErrors, setFieldErrors] = useState<{
    identifier?: string;
    otp_code?: string;
    new_password?: string;
    confirm_password?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (step !== 2) return;
    const update = () => {
      setExpirySec(getRemainingSeconds(expiresAtIso));
      setCooldownSec(getRemainingSeconds(resendAtIso));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [step, expiresAtIso, resendAtIso]);

  async function handleRequestOtp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const parsed = ForgotPasswordInputSchema.safeParse({ identifier });
    if (!parsed.success) {
      setFieldErrors({ identifier: parsed.error.issues[0]?.message });
      return;
    }

    setSubmitting(true);
    try {
      const dispatch = await authService.forgotPassword(parsed.data);
      setWaNumber(dispatch.wa_number);
      setMaskedWa(dispatch.masked_wa);
      setExpiresAtIso(dispatch.expires_at);
      setResendAtIso(dispatch.resend_available_at);
      setStep(2);
      showToast("Kode OTP pemulihan telah dikirim ke WhatsApp Anda.", "success");
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setFormError(err.message);
      } else {
        setFormError("Gagal mengirim kode pemulihan. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const handleResend = useCallback(async () => {
    if (!waNumber || resending || cooldownSec > 0) return;
    setResending(true);
    setFormError(null);
    try {
      const dispatch = await authService.resendOtp({
        wa_number: waNumber,
        purpose: "RESET_PASSWORD",
      });
      setExpiresAtIso(dispatch.expires_at);
      setResendAtIso(dispatch.resend_available_at);
      setOtpCode("");
      showToast("Kode OTP baru telah dikirim ke WhatsApp Anda.", "success");
    } catch (err: unknown) {
      setFormError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal mengirim ulang kode OTP.",
      );
    } finally {
      setResending(false);
    }
  }, [waNumber, resending, cooldownSec, showToast]);

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const parsed = ResetPasswordInputSchema.safeParse({
      wa_number: waNumber,
      otp_code: otpCode,
      new_password: newPassword,
    });

    const nextErrors: typeof fieldErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === "otp_code") nextErrors.otp_code = issue.message;
        if (key === "new_password") nextErrors.new_password = issue.message;
      }
    }
    if (newPassword !== confirmPassword) {
      nextErrors.confirm_password = "Konfirmasi password tidak cocok.";
    }
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    try {
      await authService.resetPassword({
        wa_number: waNumber,
        otp_code: otpCode,
        new_password: newPassword,
      });
      showToast("Password berhasil diubah. Silakan masuk kembali.", "success");
      router.replace("/auth/login?reset=success");
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        const otpIssue = err.errors?.find((i) => i.field === "otp_code");
        setFieldErrors({ otp_code: otpIssue?.message });
        setFormError(err.message);
      } else {
        setFormError("Gagal memperbarui password. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Lupa Password"
      subtitle={
        step === 1
          ? "Masukkan username atau nomor WhatsApp terdaftar untuk menerima kode OTP pemulihan."
          : `Kami mengirim 6 digit kode pemulihan ke ${maskedWa}.`
      }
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

      {step === 1 ? (
        <form onSubmit={(e) => void handleRequestOtp(e)} noValidate className="space-y-4">
          <Input
            id="forgot-identifier"
            name="identifier"
            type="text"
            label="Username atau Nomor WhatsApp"
            placeholder="Contoh: ibu_sari atau 081298765432"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            error={fieldErrors.identifier}
            disabled={submitting}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={submitting}
          >
            {submitting ? "Mengirim OTP..." : "Kirim Kode OTP ke WhatsApp"}
          </Button>
        </form>
      ) : (
        <div className="space-y-5">
          {showMockHint ? (
            <div className="flex items-start gap-2.5 rounded-[12px] bg-[#EEF5F0] border border-[#DCEAE1] p-3.5 text-[12px] text-[#1F5E3E]">
              <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Mode simulasi aktif: gunakan kode{" "}
                <strong className="font-bold tabular-nums">{MOCK_OTP_DEMO_CODE}</strong>{" "}
                untuk mengatur ulang password.
              </span>
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleResetPassword(e)}
            noValidate
            className="space-y-4"
          >
            <div className="space-y-2">
              <p className="text-[14px] font-semibold text-[#171516]">
                Kode OTP WhatsApp
              </p>
              <OtpInput
                value={otpCode}
                onChange={(val) => {
                  setOtpCode(val);
                  if (fieldErrors.otp_code) {
                    setFieldErrors((prev) => ({ ...prev, otp_code: undefined }));
                  }
                }}
                disabled={submitting}
                error={fieldErrors.otp_code}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 text-[12px] text-[#5E585A] tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[#84384B]" aria-hidden="true" />
                  {expirySec > 0
                    ? `Berlaku ${formatMmSs(expirySec)}`
                    : "Kode kedaluwarsa"}
                </span>
                <button
                  type="button"
                  disabled={resending || cooldownSec > 0}
                  onClick={() => void handleResend()}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-2 text-[12px] font-semibold text-[#84384B] disabled:text-[#6E686A] cursor-pointer disabled:cursor-not-allowed tabular-nums"
                >
                  <RefreshCw
                    className={["h-3.5 w-3.5", resending ? "animate-spin" : ""].join(" ")}
                    aria-hidden="true"
                  />
                  {cooldownSec > 0
                    ? `Kirim ulang (${cooldownSec}d)`
                    : "Kirim ulang OTP"}
                </button>
              </div>
            </div>

            <PasswordInput
              id="reset-new-password"
              name="new_password"
              label="Password Baru"
              placeholder="Minimal 8 karakter (huruf & angka)"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              error={fieldErrors.new_password}
              disabled={submitting}
            />

            <PasswordInput
              id="reset-confirm-password"
              name="confirm_password"
              label="Konfirmasi Password Baru"
              placeholder="Ulangi password baru Anda"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={fieldErrors.confirm_password}
              disabled={submitting}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              disabled={submitting}
            >
              {submitting ? "Menyimpan Password..." : "Simpan Password Baru"}
            </Button>
          </form>

          <button
            type="button"
            onClick={() => {
              setStep(1);
              setOtpCode("");
              setFormError(null);
              setFieldErrors({});
            }}
            className="w-full min-h-[44px] text-[13px] font-semibold text-[#5E585A] hover:text-[#171516] transition-colors cursor-pointer"
          >
            Ganti username / nomor WhatsApp
          </button>
        </div>
      )}

      <p className="text-center text-[14px] text-[#5E585A]">
        Sudah ingat password?{" "}
        <Link
          href="/auth/login"
          className="inline-flex items-center min-h-[44px] font-semibold text-[#84384B] hover:text-[#6E2D3D] transition-colors"
        >
          Masuk ke Akun
        </Link>
      </p>
    </AuthShell>
  );
}
