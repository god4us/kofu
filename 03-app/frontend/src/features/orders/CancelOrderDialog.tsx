"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";

export interface CancelOrderDialogProps {
  open: boolean;
  orderNumber: string;
  submitting: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function CancelOrderDialog({
  open,
  orderNumber,
  submitting,
  errorMessage,
  onClose,
  onConfirm,
}: CancelOrderDialogProps) {
  const isDesktop = useIsDesktop();
  const [reason, setReason] = useState("");

  useEffect(() => {
    if (open) {
      setReason("");
    }
  }, [open]);

  const content = (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-3.5 text-[13px] text-[#8C5200]">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="leading-relaxed">
          Apakah Anda yakin ingin membatalkan pesanan{" "}
          <strong className="font-semibold tabular-nums">{orderNumber}</strong>?
          Stok produk akan langsung dikembalikan ke katalog dan tagihan ini tidak
          dapat dibuka kembali.
        </p>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="cancel-order-reason"
          className="block text-[14px] font-semibold text-[#171516]"
        >
          Alasan Pembatalan <span className="font-normal text-[#6E686A]">(Opsional)</span>
        </label>
        <textarea
          id="cancel-order-reason"
          rows={3}
          maxLength={200}
          disabled={submitting}
          placeholder="Contoh: Ingin mengganti ukuran atau metode pembayaran"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full min-h-[88px] p-3.5 text-[16px] leading-[1.5] text-[#171516] placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border border-[#8F888B] focus:bg-white focus:border-[#9E475C] resize-y"
        />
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
          Kembali
        </Button>
        <Button
          type="button"
          variant="danger"
          disabled={submitting}
          onClick={() => onConfirm(reason)}
        >
          {submitting ? "Membatalkan..." : "Ya, Batalkan Pesanan"}
        </Button>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Batalkan Pesanan"
        maxWidthClass="max-w-[480px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Batalkan Pesanan">
      {content}
    </BottomSheet>
  );
}
