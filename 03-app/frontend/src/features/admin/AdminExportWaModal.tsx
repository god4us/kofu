"use client";

import { useState } from "react";
import { Download, MessageCircle } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";

export interface AdminExportWaModalProps {
  open: boolean;
  optInCount: number;
  onClose: () => void;
  onExported: (filename: string, count: number) => void;
}

export function AdminExportWaModal({
  open,
  optInCount,
  onClose,
  onExported,
}: AdminExportWaModalProps) {
  const isDesktop = useIsDesktop();
  const [downloading, setDownloading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleExport() {
    if (downloading) return;
    setDownloading(true);
    setErrorMessage(null);
    try {
      const result = await adminService.exportWaOptInCsv();
      onExported(result.filename, result.count);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal mengekspor daftar kontak WhatsApp.",
      );
    } finally {
      setDownloading(false);
    }
  }

  const content = (
    <div className="space-y-4">
      <div className="rounded-[14px] bg-[#EEF5F0] border border-[#DCEAE1] p-4 flex items-start gap-3">
        <MessageCircle
          className="h-5 w-5 text-[#1F5E3E] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="space-y-1 text-[13px] text-[#1F5E3E]">
          <p className="font-bold tabular-nums">
            {optInCount} kontak siap diekspor
          </p>
          <p className="leading-relaxed text-[#1F5E3E]/90">
            Berkas CSV hanya memuat pelanggan aktif yang telah terverifikasi
            WhatsApp dan menyetujui info promo (kolom:{" "}
            <span className="font-mono text-[12px]">
              nama, username, wa_number, role, lifetime_spend
            </span>
            ).
          </p>
        </div>
      </div>

      <p className="text-[12px] text-[#5E585A] leading-relaxed">
        Aktivitas unduhan akan otomatis dicatat pada Log Audit untuk menjaga
        keamanan data pelanggan.
      </p>

      {errorMessage ? (
        <p role="alert" className="text-[13px] font-medium text-[#B91C1C]">
          {errorMessage}
        </p>
      ) : null}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
        <Button
          type="button"
          variant="secondary"
          disabled={downloading}
          onClick={onClose}
        >
          Batal
        </Button>
        <Button
          type="button"
          variant="whatsapp"
          disabled={downloading || optInCount === 0}
          onClick={() => void handleExport()}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>{downloading ? "Menyiapkan CSV..." : "Unduh File CSV"}</span>
        </Button>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Export Kontak WhatsApp Opt-In"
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
      title="Export Kontak WhatsApp Opt-In"
    >
      {content}
    </BottomSheet>
  );
}
