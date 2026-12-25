"use client";

import { CheckCircle2, Crown } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { formatRupiah } from "@/lib/format";

export interface CompleteOrderDialogProps {
  open: boolean;
  orderNumber: string;
  expEligibleAmount: number;
  submitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onConfirm: () => void;
}

export function CompleteOrderDialog({
  open,
  orderNumber,
  expEligibleAmount,
  submitting,
  errorMessage,
  onClose,
  onConfirm,
}: CompleteOrderDialogProps) {
  const isDesktop = useIsDesktop();

  const content = (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] p-3.5 text-[13px] text-[#156E42]">
        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          Pastikan seluruh produk pada pesanan{" "}
          <strong className="font-semibold tabular-nums">{orderNumber}</strong>{" "}
          sudah diterima dalam kondisi baik. Status pesanan akan berubah menjadi{" "}
          <strong>Selesai</strong>.
        </p>
      </div>

      <div className="flex items-center gap-3 rounded-[12px] bg-[#F8F3EA] border border-[#E5D4B7] p-3.5">
        <Crown className="h-5 w-5 text-[#755223] shrink-0" aria-hidden="true" />
        <p className="text-[13px] text-[#755223] leading-snug tabular-nums">
          EXP belanja sebesar{" "}
          <strong>+{formatRupiah(expEligibleAmount)}</strong> akan langsung
          ditambahkan ke progres Member VIP Anda (tidak termasuk ongkos kirim).
        </p>
      </div>

      {errorMessage ? (
        <p role="alert" className="text-[13px] font-medium text-[#B91C1C]">
          {errorMessage}
        </p>
      ) : null}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
        <Button
          type="button"
          variant="secondary"
          disabled={submitting}
          onClick={onClose}
        >
          Belum Diterima
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={submitting}
          onClick={onConfirm}
        >
          {submitting ? "Memproses..." : "Ya, Pesanan Diterima"}
        </Button>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Konfirmasi Pesanan Diterima"
        maxWidthClass="max-w-[480px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Konfirmasi Pesanan Diterima"
    >
      {content}
    </BottomSheet>
  );
}
