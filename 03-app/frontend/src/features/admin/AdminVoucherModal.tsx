"use client";

import { type FormEvent, useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import {
  type Voucher,
  AdminVoucherInputSchema,
} from "@/services/schemas";

export interface AdminVoucherModalProps {
  open: boolean;
  initialVoucher: Voucher | null;
  onClose: () => void;
  onSaved: (voucher: Voucher) => void;
}

function toDateTimeLocal(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminVoucherModal({
  open,
  initialVoucher,
  onClose,
  onSaved,
}: AdminVoucherModalProps) {
  const isDesktop = useIsDesktop();
  const isEdit = Boolean(initialVoucher);

  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] = useState<"FIXED" | "PERCENTAGE">(
    "FIXED",
  );
  const [discountValue, setDiscountValue] = useState(20_000);
  const [maxDiscount, setMaxDiscount] = useState<string>("");
  const [minOrderAmount, setMinOrderAmount] = useState(150_000);
  const [targetTier, setTargetTier] = useState<"ALL_MEMBERS" | "VIP_ONLY">(
    "ALL_MEMBERS",
  );
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [isActive, setIsActive] = useState(true);

  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (initialVoucher) {
      setCode(initialVoucher.code);
      setTitle(initialVoucher.title);
      setDescription(initialVoucher.description);
      setDiscountType(initialVoucher.discount_type);
      setDiscountValue(initialVoucher.discount_value);
      setMaxDiscount(
        initialVoucher.max_discount !== null
          ? String(initialVoucher.max_discount)
          : "",
      );
      setMinOrderAmount(initialVoucher.min_order_amount);
      setTargetTier(initialVoucher.target_tier);
      setStartsAt(toDateTimeLocal(initialVoucher.starts_at));
      setEndsAt(toDateTimeLocal(initialVoucher.ends_at));
      setIsActive(initialVoucher.is_active);
    } else {
      const now = Date.now();
      setCode("");
      setTitle("");
      setDescription("");
      setDiscountType("FIXED");
      setDiscountValue(20_000);
      setMaxDiscount("");
      setMinOrderAmount(150_000);
      setTargetTier("ALL_MEMBERS");
      setStartsAt(toDateTimeLocal(new Date(now).toISOString()));
      setEndsAt(toDateTimeLocal(new Date(now + 14 * 86_400_000).toISOString()));
      setIsActive(true);
    }
  }, [open, initialVoucher]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const parsed = AdminVoucherInputSchema.safeParse({
      id: initialVoucher?.id,
      code,
      title,
      description,
      discount_type: discountType,
      discount_value: discountValue,
      max_discount:
        discountType === "PERCENTAGE" && maxDiscount.trim()
          ? Number(maxDiscount)
          : null,
      min_order_amount: minOrderAmount,
      target_tier: targetTier,
      starts_at: startsAt ? new Date(startsAt).toISOString() : "",
      ends_at: endsAt ? new Date(endsAt).toISOString() : "",
      is_active: isActive,
    });

    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? "Periksa kembali isian voucher.",
      );
      return;
    }

    setSaving(true);
    try {
      const saved = await adminService.saveAdminVoucher(parsed.data);
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      setFormError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan voucher.",
      );
    } finally {
      setSaving(false);
    }
  }

  const content = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3 text-[13px] text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="vch-code"
          label="Kode Voucher"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Contoh: HEMAT20"
          className="uppercase font-mono"
        />

        <div className="space-y-1.5">
          <label
            htmlFor="vch-tier"
            className="block text-[14px] font-semibold text-[#171516]"
          >
            Target Pelanggan
          </label>
          <select
            id="vch-tier"
            value={targetTier}
            onChange={(e) =>
              setTargetTier(e.target.value as "ALL_MEMBERS" | "VIP_ONLY")
            }
            className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
          >
            <option value="ALL_MEMBERS">Semua Member</option>
            <option value="VIP_ONLY">Khusus Member VIP</option>
          </select>
        </div>
      </div>

      <Input
        id="vch-title"
        label="Judul Voucher"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Contoh: Potongan Rp 20.000 Akhir Bulan"
      />

      <Input
        id="vch-desc"
        label="Deskripsi Singkat"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        placeholder="Syarat pemakaian singkat untuk pelanggan"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="vch-type"
            className="block text-[14px] font-semibold text-[#171516]"
          >
            Tipe Diskon
          </label>
          <select
            id="vch-type"
            value={discountType}
            onChange={(e) =>
              setDiscountType(e.target.value as "FIXED" | "PERCENTAGE")
            }
            className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
          >
            <option value="FIXED">Nominal Tetap (Rp)</option>
            <option value="PERCENTAGE">Persentase (%)</option>
          </select>
        </div>

        <Input
          id="vch-value"
          type="number"
          label={discountType === "PERCENTAGE" ? "Nilai Diskon (%)" : "Nominal Diskon (Rp)"}
          value={discountValue}
          onChange={(e) => setDiscountValue(Number(e.target.value) || 0)}
          className="tabular-nums"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {discountType === "PERCENTAGE" ? (
          <Input
            id="vch-max"
            type="number"
            label="Maksimal Potongan (Rp)"
            value={maxDiscount}
            onChange={(e) => setMaxDiscount(e.target.value)}
            placeholder="Contoh: 30000"
            className="tabular-nums"
          />
        ) : null}

        <Input
          id="vch-min"
          type="number"
          label="Minimal Belanja (Rp)"
          value={minOrderAmount}
          onChange={(e) => setMinOrderAmount(Number(e.target.value) || 0)}
          className="tabular-nums"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label
            htmlFor="vch-start"
            className="block text-[14px] font-semibold text-[#171516]"
          >
            Mulai Berlaku
          </label>
          <input
            id="vch-start"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <label
            htmlFor="vch-end"
            className="block text-[14px] font-semibold text-[#171516]"
          >
            Berakhir Pada
          </label>
          <input
            id="vch-end"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="w-full min-h-[48px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] tabular-nums"
          />
        </div>
      </div>

      <label className="flex items-center gap-3 min-h-[44px] px-3.5 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="h-4 w-4 accent-[#9E475C]"
        />
        <span className="text-[14px] font-medium text-[#171516]">
          Voucher Aktif
        </span>
      </label>

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
        <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
          Batal
        </Button>
        <Button type="submit" variant="primary" disabled={saving}>
          {saving ? "Menyimpan..." : isEdit ? "Simpan Perubahan" : "Buat Voucher"}
        </Button>
      </div>
    </form>
  );

  const modalTitle = isEdit ? "Edit Voucher" : "Buat Voucher Baru";

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={modalTitle}
        maxWidthClass="max-w-[580px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={modalTitle}>
      {content}
    </BottomSheet>
  );
}
