"use client";

import { CheckCircle2, Crown, Sparkles, Tag, Timer } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { formatRupiah } from "@/lib/format";

export interface VipExpCardProps {
  isVip: boolean;
  lifetimeSpend: number;
  thresholdAmount: number;
}

const VIP_BENEFITS = [
  { icon: Tag, text: "Harga khusus Member VIP di seluruh koleksi" },
  { icon: Timer, text: "Akses awal 12 jam lebih cepat saat rilis baru" },
  { icon: Sparkles, text: "Voucher potongan khusus Member VIP" },
] as const;

export function VipExpCard({
  isVip,
  lifetimeSpend,
  thresholdAmount,
}: VipExpCardProps) {
  const safeThreshold = Math.max(1, thresholdAmount);
  const pct = isVip
    ? 100
    : Math.min(100, Math.round((lifetimeSpend / safeThreshold) * 100));
  const remaining = Math.max(0, safeThreshold - lifetimeSpend);

  return (
    <section
      aria-label="Progres EXP Member VIP"
      className="rounded-[16px] bg-[#F8F3EA] border border-[#E5D4B7] p-5 md:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white border border-[#E5D4B7] text-[#755223]">
            <Crown className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <h2 className="text-[16px] font-bold text-[#755223]">
              Progres EXP Member VIP
            </h2>
            <p className="text-[13px] text-[#5E585A] leading-relaxed">
              {isVip
                ? "Seluruh keistimewaan Member VIP sudah aktif pada akun Anda."
                : "Total belanja selesai akan terkumpul otomatis tanpa batas waktu."}
            </p>
          </div>
        </div>
        <Badge variant="vip" className="tabular-nums">
          {isVip ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>100% · Aktif</span>
            </>
          ) : (
            <span>{pct}%</span>
          )}
        </Badge>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[14px] tabular-nums">
          <span className="font-bold text-[#171516]">
            {formatRupiah(lifetimeSpend)}
          </span>
          <span className="text-[13px] text-[#755223] font-medium">
            Target {formatRupiah(safeThreshold)}
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Persentase progres Member VIP"
          className="h-2.5 w-full rounded-full bg-[#EFE6D8] overflow-hidden"
        >
          <div
            className="h-full rounded-full bg-[#9E475C] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>

        {!isVip ? (
          <p className="text-[13px] font-medium text-[#755223] tabular-nums">
            Kurang{" "}
            <strong className="font-bold">{formatRupiah(remaining)}</strong>{" "}
            belanja selesai lagi untuk naik otomatis menjadi Member VIP.
          </p>
        ) : null}
      </div>

      <div className="pt-3 border-t border-[#E5D4B7] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {VIP_BENEFITS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.text}
              className="flex items-start gap-2 rounded-[12px] bg-white/75 border border-[#E5D4B7]/70 p-3 text-[12px] text-[#5E585A] leading-snug"
            >
              <Icon
                className="h-4 w-4 text-[#755223] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>{item.text}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
