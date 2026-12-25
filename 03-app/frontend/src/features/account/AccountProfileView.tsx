"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Crown,
  LogOut,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { PasswordInput } from "@/features/auth/PasswordInput";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { resolveSafeImageSrc } from "@/lib/media";
import { accountService } from "@/services/accountService";
import { authService } from "@/services/authService";
import {
  type UserProfile,
  ChangePasswordInputSchema,
  UpdateProfileInputSchema,
} from "@/services/schemas";
import { AccountNav } from "./AccountNav";
import { AccountRoleGate } from "./AccountRoleGate";
import { VipExpCard } from "./VipExpCard";

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}

export function AccountProfileView() {
  const router = useRouter();
  const {
    hydrated,
    role,
    mockScenario,
    refreshCart,
    refreshNotifications,
    showToast,
  } = useAppShell();

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Edit profile form
  const [fullName, setFullName] = useState("");
  const [waPromoOptIn, setWaPromoOptIn] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdErrors, setPwdErrors] = useState<{
    current_password?: string;
    new_password?: string;
    confirm_password?: string;
  }>({});
  const [pwdFormError, setPwdFormError] = useState<string | null>(null);
  const [pwdSuccessMsg, setPwdSuccessMsg] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [loggingOut, setLoggingOut] = useState(false);

  const loadProfile = useCallback(async () => {
    if (role === "GUEST" || role === "ADMIN") {
      setProfile(null);
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      if (mockScenario === "error") {
        throw new HttpClientError({
          message: "Gagal memuat data akun Anda saat ini. Silakan coba lagi. (Kode Ref: KFU4A12E)",
          status: 500,
          code: "MOCK_ACCOUNT_ERROR",
          requestId: "kfu4a12e-mock-500",
        });
      }
      const data = await accountService.getProfile();
      setProfile(data);
      setFullName(data.full_name);
      setWaPromoOptIn(data.wa_promo_opt_in);
    } catch (err: unknown) {
      setProfile(null);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat profil akun. Silakan muat ulang.",
      );
    } finally {
      setLoading(false);
    }
  }, [role, mockScenario]);

  useEffect(() => {
    if (!hydrated) return;
    void loadProfile();
  }, [hydrated, loadProfile]);

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingProfile) return;

    setProfileError(null);
    setProfileSavedMsg(null);

    const parsed = UpdateProfileInputSchema.safeParse({
      full_name: fullName,
      wa_promo_opt_in: waPromoOptIn,
    });
    if (!parsed.success) {
      setProfileError(parsed.error.issues[0]?.message ?? "Periksa nama lengkap Anda.");
      return;
    }

    setSavingProfile(true);
    try {
      const updated = await accountService.updateProfile(parsed.data);
      setProfile(updated);
      setFullName(updated.full_name);
      setWaPromoOptIn(updated.wa_promo_opt_in);
      setProfileSavedMsg("Perubahan profil berhasil disimpan.");
      showToast("Profil berhasil diperbarui.", "success");
    } catch (err: unknown) {
      const msg =
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan profil. Silakan coba lagi.";
      setProfileError(msg);
      showToast(msg, "error");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPassword) return;

    setPwdErrors({});
    setPwdFormError(null);
    setPwdSuccessMsg(null);

    const parsed = ChangePasswordInputSchema.safeParse({
      current_password: currentPassword,
      new_password: newPassword,
    });

    const nextErr: typeof pwdErrors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "current_password") {
          nextErr.current_password = issue.message;
        }
        if (issue.path[0] === "new_password") {
          nextErr.new_password = issue.message;
        }
      }
    }
    if (newPassword !== confirmPassword) {
      nextErr.confirm_password = "Konfirmasi password tidak cocok.";
    }
    if (Object.keys(nextErr).length > 0) {
      setPwdErrors(nextErr);
      return;
    }

    setSavingPassword(true);
    try {
      await accountService.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwdSuccessMsg("Password akun berhasil diperbarui.");
      showToast("Password berhasil diganti.", "success");
    } catch (err: unknown) {
      if (err instanceof HttpClientError) {
        const nextServerErr: typeof pwdErrors = {};
        if (err.errors) {
          for (const item of err.errors) {
            if (item.field === "current_password") {
              nextServerErr.current_password = item.message;
            }
            if (item.field === "new_password") {
              nextServerErr.new_password = item.message;
            }
          }
        }
        setPwdErrors(nextServerErr);
        setPwdFormError(err.message);
      } else {
        setPwdFormError("Gagal mengganti password. Silakan coba lagi.");
      }
    } finally {
      setSavingPassword(false);
    }
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await authService.logout();
      await Promise.all([refreshCart(), refreshNotifications()]);
      showToast("Anda telah keluar dari akun.", "info");
      router.replace("/");
    } finally {
      setLoggingOut(false);
    }
  }

  if (!hydrated || (loading && role !== "GUEST" && role !== "ADMIN")) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20">
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
          <div className="hidden lg:block w-[260px] shrink-0">
            <Skeleton className="h-[220px] w-full rounded-[16px]" />
          </div>
          <div className="flex-1 space-y-6">
            <Skeleton className="h-28 w-full rounded-[16px]" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
            <Skeleton className="h-64 w-full rounded-[16px]" />
          </div>
        </div>
      </div>
    );
  }

  if (role === "GUEST" || role === "ADMIN") {
    return <AccountRoleGate role={role} nextPath="/account" />;
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-28 lg:pb-20 space-y-6">
      <div className="pb-4 border-b border-[#ECE8E6]">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Akun Saya
        </h1>
        <p className="text-[14px] text-[#5E585A] mt-0.5">
          Kelola data diri, progres Member VIP, dan keamanan akun Anda.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <AccountNav />

        <div className="w-full flex-1 min-w-0 space-y-6">
          {errorMessage || !profile ? (
            <ErrorState
              title="Gagal memuat profil akun"
              description={errorMessage ?? "Data akun tidak dapat ditampilkan."}
              onRetry={() => void loadProfile()}
            />
          ) : (
            <>
              {/* Profile Header Card */}
              <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="relative h-16 w-16 shrink-0 rounded-full overflow-hidden bg-[#F5EAEB] border border-[#EAD8DC] flex items-center justify-center text-[20px] font-bold text-[#84384B]">
                  {(() => {
                    const avatarSrc = resolveSafeImageSrc(profile.avatar_url);
                    return avatarSrc ? (
                      <Image
                        src={avatarSrc}
                        alt={profile.full_name}
                        fill
                        sizes="64px"
                        className="object-cover"
                      />
                    ) : (
                      <span>{getInitials(profile.full_name)}</span>
                    );
                  })()}
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[20px] font-bold text-[#171516] leading-tight">
                      {profile.full_name}
                    </h2>
                    {profile.role === "MEMBER_VIP" ? (
                      <Badge variant="vip">
                        <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Member VIP</span>
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Member</Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#5E585A]">
                    <span>@{profile.username}</span>
                    <span className="text-[#D7D0CE]" aria-hidden="true">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <ShieldCheck
                        className="h-4 w-4 text-[#1F5E3E]"
                        aria-hidden="true"
                      />
                      <span>+{profile.wa_number}</span>
                      <span className="text-[#1F5E3E] font-medium">
                        Terverifikasi
                      </span>
                    </span>
                  </div>
                </div>
              </section>

              {/* VIP EXP Progress Card */}
              <VipExpCard
                isVip={profile.role === "MEMBER_VIP"}
                lifetimeSpend={profile.lifetime_spend}
                thresholdAmount={profile.vip_threshold_amount}
              />

              {/* Edit Profile Form */}
              <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-4">
                <div className="space-y-0.5">
                  <h2 className="text-[18px] font-bold text-[#171516]">
                    Informasi Profil
                  </h2>
                  <p className="text-[13px] text-[#5E585A]">
                    Perbarui nama tampilan dan preferensi kabar WhatsApp Anda.
                  </p>
                </div>

                {profileSavedMsg ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] px-3.5 py-2.5 text-[13px] font-medium text-[#156E42]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{profileSavedMsg}</span>
                  </div>
                ) : null}

                {profileError ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] px-3.5 py-2.5 text-[13px] font-medium text-[#B91C1C]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{profileError}</span>
                  </div>
                ) : null}

                <form
                  onSubmit={(e) => void handleSaveProfile(e)}
                  noValidate
                  className="space-y-4"
                >
                  <Input
                    id="acc-full-name"
                    type="text"
                    label="Nama Lengkap"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                      if (profileSavedMsg) setProfileSavedMsg(null);
                    }}
                    disabled={savingProfile}
                  />

                  <div className="flex items-center justify-between gap-4 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-3.5">
                    <div className="space-y-0.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[#171516]">
                        <MessageSquare
                          className="h-4 w-4 text-[#1F5E3E] shrink-0"
                          aria-hidden="true"
                        />
                        <span>Info Promo &amp; Rilis Baru via WhatsApp</span>
                      </span>
                      <p className="text-[12px] text-[#5E585A]">
                        Terima kabar koleksi terbaru dan voucher pilihan di WhatsApp.
                      </p>
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={waPromoOptIn}
                      aria-label="Aktifkan info promo dan rilis baru via WhatsApp"
                      disabled={savingProfile}
                      onClick={() => {
                        setWaPromoOptIn((prev) => !prev);
                        if (profileSavedMsg) setProfileSavedMsg(null);
                      }}
                      className="inline-flex h-[44px] w-[56px] shrink-0 items-center justify-center cursor-pointer disabled:opacity-60"
                    >
                      <span
                        className={[
                          "relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200",
                          waPromoOptIn ? "bg-[#9E475C]" : "bg-[#D7D0CE]",
                        ].join(" ")}
                      >
                        <span
                          className={[
                            "inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200",
                            waPromoOptIn ? "translate-x-6" : "translate-x-1",
                          ].join(" ")}
                        />
                      </span>
                    </button>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={savingProfile}
                    >
                      {savingProfile ? "Menyimpan..." : "Simpan Profil"}
                    </Button>
                  </div>
                </form>
              </section>

              {/* Change Password Card */}
              <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-4">
                <div className="space-y-0.5">
                  <h2 className="text-[18px] font-bold text-[#171516]">
                    Ganti Password
                  </h2>
                  <p className="text-[13px] text-[#5E585A]">
                    Gunakan kombinasi huruf dan angka minimal 8 karakter untuk menjaga keamanan akun.
                  </p>
                </div>

                {pwdSuccessMsg ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] px-3.5 py-2.5 text-[13px] font-medium text-[#156E42]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{pwdSuccessMsg}</span>
                  </div>
                ) : null}

                {pwdFormError ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] px-3.5 py-2.5 text-[13px] font-medium text-[#B91C1C]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{pwdFormError}</span>
                  </div>
                ) : null}

                <form
                  onSubmit={(e) => void handleChangePassword(e)}
                  noValidate
                  className="space-y-4"
                >
                  <PasswordInput
                    id="pwd-current"
                    label="Password Saat Ini"
                    placeholder="Masukkan password saat ini"
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    error={pwdErrors.current_password}
                    disabled={savingPassword}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <PasswordInput
                      id="pwd-new"
                      label="Password Baru"
                      placeholder="Minimal 8 karakter"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      error={pwdErrors.new_password}
                      disabled={savingPassword}
                    />
                    <PasswordInput
                      id="pwd-confirm"
                      label="Konfirmasi Password Baru"
                      placeholder="Ulangi password baru"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      error={pwdErrors.confirm_password}
                      disabled={savingPassword}
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={savingPassword}
                    >
                      {savingPassword ? "Memperbarui..." : "Perbarui Password"}
                    </Button>
                  </div>
                </form>
              </section>

              {/* Logout Section */}
              <section className="rounded-[16px] border border-[#ECE8E6] bg-[#F7F5F3] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <p className="text-[15px] font-semibold text-[#171516]">
                    Keluar dari Akun
                  </p>
                  <p className="text-[13px] text-[#5E585A]">
                    Keranjang dan riwayat belanja tetap tersimpan aman di akun Anda.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={loggingOut}
                  onClick={() => void handleLogout()}
                  className="text-[#B91C1C] border-[#F6CFCF] hover:bg-[#FDECEC]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{loggingOut ? "Keluar..." : "Keluar Akun"}</span>
                </Button>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
