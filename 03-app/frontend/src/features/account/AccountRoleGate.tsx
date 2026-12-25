"use client";

import Link from "next/link";
import { ShieldAlert, UserCheck } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { type UserRole } from "@/services/schemas";

export interface AccountRoleGateProps {
  role: UserRole;
  nextPath: string;
}

export function AccountRoleGate({ role, nextPath }: AccountRoleGateProps) {
  if (role === "ADMIN") {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6 text-[#8C5200]" aria-hidden="true" />}
          title="Akun Admin tidak dapat bertransaksi belanja"
          description="Akun ini dikhususkan untuk pengelolaan toko, katalog, pesanan, dan pelanggan. Kelola seluruh operasional dari Panel Admin."
          action={
            <Link
              href="/admin"
              className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#171516] text-white text-[14px] font-semibold hover:bg-[#2E2A2B] transition-colors"
            >
              Buka Panel Admin
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
      <EmptyState
        icon={<UserCheck className="h-6 w-6 text-[#84384B]" aria-hidden="true" />}
        title="Masuk ke akun Kofu Anda"
        description="Akses profil, progres EXP Member VIP, buku alamat pengiriman, serta riwayat pesanan dari satu tempat."
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href={`/auth/login?next=${encodeURIComponent(nextPath)}`}
              className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
            >
              Masuk ke Akun
            </Link>
            <Link
              href={`/auth/register?next=${encodeURIComponent(nextPath)}`}
              className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-white border border-[#ECE8E6] text-[#171516] text-[14px] font-semibold hover:bg-[#F7F5F3] transition-colors"
            >
              Daftar Baru
            </Link>
          </div>
        }
      />
    </div>
  );
}
