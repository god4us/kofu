"use client";

import { type FormEvent, useEffect, useState } from "react";
import { AlertCircle, Crown } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import { type AdminCustomerItem } from "@/services/schemas";

export interface AdminTierOverrideModalProps {
  customer: AdminCustomerItem | null;
  onClose: () => void;
  onSaved: (updated: AdminCustomerItem) => void;
}

export function AdminTierOverrideModal({
  customer,
  onClose,
  onSaved,
}: AdminTierOverrideModalProps) {
  const isDesktop = useIsDesktop();
  const [targetRole, setTargetRole] = useState<"MEMBER" | "MEMBER_VIP">(
    "MEMBER_VIP",
  );
  const [reason, setReason] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!customer) return;
    setTargetRole(customer.role === "MEMBER_VIP" ? "MEMBER" : "MEMBER_VIP");
    setReason("");
    setErrorMessage(null);
  }, [customer]);

  if (!customer) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer || saving) return;
    setErrorMessage(null);
    if (reason.trim().length < 4) {
      setErrorMessage("Alasan perubahan tier wajib diisi (minimal 4 karakter).");
      return;
    }
    setSaving(true);
    try {
      const updated = await adminService.overrideCustomerTier(customer.id, {
        target_role: targetRole,
        reason: reason.trim(),
      });
      onSaved(updated);
      onClose();
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal mengubah tier pelanggan.",
      );
    } finally {
      setSaving(false);
    }
  }

  const content = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
      <div className="rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-3.5 text-[13px]">
        <p className="font-bold text-[#171516]">{customer.full_name}</p>
        <p className="text-[#5E585A] tabular-nums">
          @{customer.username} · +{customer.wa_number}
        </p>
        <p className="text-[12px] text-[#755223] font-semibold mt-1 inline-flex items-center gap-1">
          <Crown className="h-3.5 w-3.5" aria-hidden="true" />
          Tier saat ini:{" "}
          {customer.role === "MEMBER_VIP" ? "Member VIP" : "Member Reguler"}
        </p>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="space-y-1.5">
        <label
          htmlFor="tier-target"
          className="block text-[14px] font-semibold text-[#171516]"
        >
          Tier Tujuan
        </label>
        <select
          id="tier-target"
          value={targetRole}
          onChange={(e) =>
            setTargetRole(e.target.value as "MEMBER" | "MEMBER_VIP")
          }
          className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
        >
          <option value="MEMBER_VIP">Naikkan ke Member VIP</option>
          <option value="MEMBER">Turunkan ke Member Reguler</option>
        </select>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="tier-reason"
          className="block text-[14px] font-semibold text-[#171516]"
        >
          Alasan Perubahan (Wajib)
        </label>
        <textarea
          id="tier-reason"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Contoh: Apresiasi pelanggan setia dari pameran / koreksi tier"
          className="w-full min-h-[88px] p-3.5 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
        />
      </div>

      <p className="text-[12px] text-[#6E686A]">
        Perubahan tier manual selalu dicatat ke dalam Log Audit.
      </p>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-1">
        <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
          Batal
        </Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Menyimpan..." : "Simpan Perubahan Tier"}
        </Button>
      </div>
    </form>
  );

  if (isDesktop) {
    return (
      <Modal
        open={Boolean(customer)}
        onClose={onClose}
        title="Ubah Tier Member VIP"
        maxWidthClass="max-w-[480px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet
      open={Boolean(customer)}
      onClose={onClose}
      title="Ubah Tier Member VIP"
    >
      {content}
    </BottomSheet>
  );
}
