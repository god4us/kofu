"use client";

import Link from "next/link";
import { Crown, Sparkles } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { formatRupiah } from "@/lib/format";

export interface VipUpgradeModalProps {
  open: boolean;
  newLifetimeSpend: number;
  onClose: () => void;
}

export function VipUpgradeModal({
  open,
  newLifetimeSpend,
  onClose,
}: VipUpgradeModalProps) {
  const isDesktop = useIsDesktop();

  const content = (
    <div className="space-y-5 text-center py-2">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#F8F3EA] border border-[#E5D4B7] text-[#755223]">
        <Crown className="h-8 w-8" aria-hidden="true" />
      </div>

      <div className="space-y-2">
        <p className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#755223]">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Naik Tingkat</span>
        </p>
        <h3 className="text-[22px] font-bold text-[#171516] leading-tight">
          Selamat! Anda Kini Member VIP
        </h3>
        <p className="text-[14px] text-[#5E585A] leading-relaxed tabular-nums">
          Total akumulasi belanja selesai Anda mencapai{" "}
          <strong className="text-[#755223]">
            {formatRupiah(newLifetimeSpend)}
          </strong>
          . Semua keuntungan Member VIP kini aktif otomatis.
        </p>
      </div>

      <div className="rounded-[14px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 text-left space-y-2 text-[13px] text-[#755223]">
        <p className="font-semibold">Keuntungan Member VIP Anda:</p>
        <ul className="space-y-1.5 list-disc pl-5 text-[#5E585A]">
          <li>Harga khusus Member VIP otomatis di seluruh katalog</li>
          <li>Akses checkout lebih awal 12 jam sebelum rilis umum</li>
          <li>Berhak menggunakan kode voucher eksklusif VIP</li>
        </ul>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
        <Button
          type="button"
          variant="secondary"
          fullWidth
          onClick={onClose}
        >
          Tutup
        </Button>
        <Link href="/catalog?release_phase=VIP_EARLY_ACCESS" className="flex-1">
          <Button variant="primary" fullWidth onClick={onClose}>
            Lihat Akses Awal VIP
          </Button>
        </Link>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Member VIP Aktif"
        maxWidthClass="max-w-[460px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Member VIP Aktif">
      {content}
    </BottomSheet>
  );
}
