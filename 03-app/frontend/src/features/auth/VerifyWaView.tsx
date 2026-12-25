"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { AlertCircle, Clock, Info, MessageCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import {
  authService,
  getMockOtpMeta,
  maskWaNumber,
} from "@/services/authService";
import { MOCK_OTP_DEMO_CODE } from "@/services/mockDb";
import { VerifyWaOtpInputSchema } from "@/services/schemas";
import { isMockModeEnabled } from "@/services/sessionService";
import { AuthShell } from "./AuthShell";
import { formatMmSs, getSafeNextPath } from "./authHelpers";
import { OtpInput } from "./OtpInput";

function getRemainingSeconds(iso: string | null): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 0;
  return Math.max(0, Math.ceil((ms - Date.now()) / 1000));
}

export function VerifyWaView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshCart, refreshNotifications, showToast } = useAppShell();

  const waParam = searchParams.get("wa") ?? "";
  const maskedParam = searchParams.get("masked");
  const nextParam = searchParams.get("next");
  const expParam = searchParams.get("exp");
  const resendParam = searchParams.get("resend");

  const maskedWa = maskedParam || (waParam ? maskWaNumber(waParam) : "");
  const [skipAutoRedirect, setSkipAutoRedirect] = useState(false);
  const showMockHint = isMockModeEnabled();

  const [otpCode, setOtpCode] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const [expiresAtIso, setExpiresAtIso] = useState<string | null>(expParam);
  const [resendAtIso, setResendAtIso] = useState<string | null>(resendParam);
  const [expirySec, setExpirySec] = useState<number>(300);
  const [cooldownSec, setCooldownSec] = useState<number>(60);

  // Sync timer metadata from mock OTP store on mount if query param absent
  useEffect(() => {
    if (!waParam) return;
    if (expParam && resendParam) {
      setExpiresAtIso(expParam);
      setResendAtIso(resendParam);
      return;
    }
    const meta = getMockOtpMeta(waParam, "REGISTER_VERIFY");
    if (meta) {
      setExpiresAtIso(meta.expires_at);
      setResendAtIso(meta.resend_available_at);
    }
  }, [waParam, expParam, resendParam]);

  useEffect(() => {
    const updateTimers = () => {
      setExpirySec(
        expiresAtIso ? getRemainingSeconds(expiresAtIso) : 0,
      );
      setCooldownSec(
        resendAtIso ? getRemainingSeconds(resendAtIso) : 0,
      );
    };
    updateTimers();
    const timer = window.setInterval(updateTimers, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAtIso, resendAtIso]);

  const handleResend = useCallback(async () => {
    if (!waParam || resending || cooldownSec > 0) return;
    setResending(true);
    setFormError(null);
    setOtpError(null);
    try {
      const dispatch = await authService.resendOtp({
        wa_number: waParam,
        purpose: "REGISTER_VERIFY",
      });
      setExpiresAtIso(dispatch.expires_at);
      setResendAtIso(dispatch.resend_available_at);
      setOtpCode("");
      showToast("Kode OTP baru telah dikirim ke WhatsApp Anda.", "success");
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        setFormError(err.message);
      } else {
        setFormError("Gagal mengirim ulang kode OTP. Silakan coba lagi.");
      }
    } finally {
      setResending(false);
    }
  }, [waParam, resending, cooldownSec, showToast]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!waParam || submitting) return;

    setOtpError(null);
    setFormError(null);

    const parsed = VerifyWaOtpInputSchema.safeParse({
      wa_number: waParam,
      otp_code: otpCode,
    });
    if (!parsed.success) {
      setOtpError(parsed.error.issues[0]?.message ?? "Masukkan 6 digit angka OTP.");
      return;
    }

    setSubmitting(true);
    setSkipAutoRedirect(true);
    try {
      const result = await authService.verifyWaOtp(parsed.data);
      await Promise.all([refreshCart(), refreshNotifications()]);

      const firstClamp = result.clamped_messages[0];
      if (firstClamp) {
        showToast(firstClamp, "info");
      } else {
        showToast(
          `Akun berhasil diverifikasi! Selamat datang, ${result.user.full_name}.`,
          "success",
        );
      }

      router.replace(getSafeNextPath(nextParam, "/"));
    } catch (err: unknown) {
      setSkipAutoRedirect(false);
      if (err instanceof HttpClientError) {
        const fieldErr = err.errors?.find((i) => i.field === "otp_code");
        setOtpError(fieldErr?.message ?? null);
        setFormError(err.message);
      } else {
        setFormError("Verifikasi belum berhasil. Silakan coba lagi.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!waParam) {
    return (
      <AuthShell
        title="Verifikasi WhatsApp"
        subtitle="Selesaikan pendaftaran Anda dengan memasukkan 6 digit kode OTP."
        backHref="/auth/register"
        backLabel="Kembali ke Daftar"
      >
        <EmptyState
          icon={<MessageCircle className="h-6 w-6 text-[#1F5E3E]" aria-hidden="true" />}
          title="Belum ada nomor WhatsApp"
          description="Mulai dari halaman pendaftaran atau masuk ke akun yang belum terverifikasi untuk menerima kode OTP."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/auth/register"
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
              >
                Daftar Akun
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-white border border-[#ECE8E6] text-[#171516] text-[14px] font-semibold hover:bg-[#F7F5F3] transition-colors"
              >
                Masuk
              </Link>
            </div>
          }
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Verifikasi Nomor WhatsApp"
      subtitle={`Masukkan 6 digit kode OTP yang telah kami kirim ke ${maskedWa}.`}
      backHref="/auth/register"
      backLabel="Ubah Nomor"
      skipRedirectIfAuthed={skipAutoRedirect}
    >
      {showMockHint ? (
        <div className="flex items-start gap-2.5 rounded-[12px] bg-[#EEF5F0] border border-[#DCEAE1] p-3.5 text-[12px] text-[#1F5E3E]">
          <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            Mode simulasi aktif: gunakan kode verifikasi{" "}
            <strong className="font-bold tabular-nums">{MOCK_OTP_DEMO_CODE}</strong>{" "}
            untuk mengaktifkan akun.
          </span>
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

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
        <OtpInput
          value={otpCode}
          onChange={(val) => {
            setOtpCode(val);
            if (otpError) setOtpError(null);
          }}
          disabled={submitting}
          error={otpError}
        />

        <div className="flex items-center justify-center gap-2 text-[13px] text-[#5E585A]">
          <Clock className="h-4 w-4 text-[#84384B]" aria-hidden="true" />
          {expiresAtIso && expirySec > 0 ? (
            <span className="tabular-nums">
              Kode berlaku{" "}
              <strong className="font-semibold text-[#171516]">
                {formatMmSs(expirySec)}
              </strong>
            </span>
          ) : (
            <span className="text-[#B91C1C] font-medium">
              Kode telah kedaluwarsa. Silakan kirim ulang.
            </span>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting || otpCode.length < 6}
        >
          {submitting ? "Memverifikasi..." : "Verifikasi & Aktifkan Akun"}
        </Button>
      </form>

      <div className="flex flex-col items-center gap-2 pt-1">
        <p className="text-[13px] text-[#5E585A]">Tidak menerima kode di WhatsApp?</p>
        <Button
          variant="secondary"
          disabled={resending || cooldownSec > 0}
          onClick={() => void handleResend()}
          className="min-w-[200px]"
        >
          <RefreshCw
            className={["h-4 w-4", resending ? "animate-spin" : ""].join(" ")}
            aria-hidden="true"
          />
          <span className="tabular-nums">
            {cooldownSec > 0
              ? `Kirim Ulang OTP (${cooldownSec}d)`
              : resending
                ? "Mengirim..."
                : "Kirim Ulang OTP"}
          </span>
        </Button>
      </div>
    </AuthShell>
  );
}
