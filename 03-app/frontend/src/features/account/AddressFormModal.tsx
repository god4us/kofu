"use client";

import { type FormEvent, useEffect, useState } from "react";
import { AlertCircle, MapPin, Search } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { HttpClientError } from "@/lib/httpClient";
import { accountService } from "@/services/accountService";
import {
  type Address,
  type AddressInput,
  type ShippingDestination,
  AddressInputSchema,
} from "@/services/schemas";

export interface AddressFormModalProps {
  open: boolean;
  initialAddress: Address | null;
  onClose: () => void;
  onSaved: (address: Address, isEdit: boolean) => void;
}

type AddressFieldErrors = Partial<
  Record<
    "label" | "recipient_name" | "phone" | "province_id" | "address_detail",
    string
  >
>;

export function AddressFormModal({
  open,
  initialAddress,
  onClose,
  onSaved,
}: AddressFormModalProps) {
  const isDesktop = useIsDesktop();
  const isEdit = Boolean(initialAddress);

  const [label, setLabel] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressDetail, setAddressDetail] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  const [destQuery, setDestQuery] = useState("");
  const [selectedDest, setSelectedDest] = useState<ShippingDestination | null>(
    null,
  );
  const [destResults, setDestResults] = useState<ShippingDestination[]>([]);
  const [searchingDest, setSearchingDest] = useState(false);
  const [showDestList, setShowDestList] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<AddressFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFieldErrors({});
    setFormError(null);
    setDestResults([]);
    setShowDestList(false);

    if (initialAddress) {
      setLabel(initialAddress.label);
      setRecipientName(initialAddress.recipient_name);
      setPhone(initialAddress.phone);
      setAddressDetail(initialAddress.address_detail);
      setIsDefault(initialAddress.is_default);
      const dest: ShippingDestination = {
        province_id: initialAddress.province_id,
        province_name: initialAddress.province_name,
        city_id: initialAddress.city_id,
        city_name: initialAddress.city_name,
        district_id: initialAddress.district_id,
        district_name: initialAddress.district_name,
        postal_code: initialAddress.postal_code,
        label: `${initialAddress.district_name}, ${initialAddress.city_name}, ${initialAddress.province_name} (${initialAddress.postal_code})`,
      };
      setSelectedDest(dest);
      setDestQuery(dest.label);
    } else {
      setLabel("");
      setRecipientName("");
      setPhone("");
      setAddressDetail("");
      setIsDefault(false);
      setSelectedDest(null);
      setDestQuery("");
    }
  }, [open, initialAddress]);

  useEffect(() => {
    if (!open || !showDestList) return;
    const trimmed = destQuery.trim();
    if (trimmed.length < 3) {
      setDestResults([]);
      setSearchingDest(false);
      return;
    }

    let cancelled = false;
    setSearchingDest(true);
    const timer = window.setTimeout(() => {
      void accountService
        .searchDestinations(trimmed)
        .then((items) => {
          if (!cancelled) {
            setDestResults(items);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setDestResults([]);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setSearchingDest(false);
          }
        });
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, showDestList, destQuery]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);

    const payload: AddressInput = {
      label,
      recipient_name: recipientName,
      phone,
      province_id: selectedDest?.province_id ?? "",
      province_name: selectedDest?.province_name ?? "",
      city_id: selectedDest?.city_id ?? "",
      city_name: selectedDest?.city_name ?? "",
      district_id: selectedDest?.district_id ?? "",
      district_name: selectedDest?.district_name ?? "",
      postal_code: selectedDest?.postal_code ?? "",
      address_detail: addressDetail,
      is_default: isDefault,
    };

    const parsed = AddressInputSchema.safeParse(payload);
    if (!parsed.success) {
      const nextErr: AddressFieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          key === "label" ||
          key === "recipient_name" ||
          key === "phone" ||
          key === "address_detail"
        ) {
          nextErr[key] = issue.message;
        } else if (
          key === "province_id" ||
          key === "city_id" ||
          key === "district_id" ||
          key === "postal_code"
        ) {
          nextErr.province_id = "Pilih kecamatan, kota, atau kode pos dari hasil pencarian.";
        }
      }
      setFieldErrors(nextErr);
      return;
    }

    setSubmitting(true);
    try {
      const saved = initialAddress
        ? await accountService.updateAddress(initialAddress.id, parsed.data)
        : await accountService.createAddress(parsed.data);
      onSaved(saved, isEdit);
      onClose();
    } catch (err: unknown) {
      setFormError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan alamat. Silakan coba lagi.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const formContent = (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
      {formError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3.5 text-[13px] font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      ) : null}

      <Input
        id="addr-label"
        type="text"
        label="Label Alamat"
        placeholder="Contoh: Rumah Utama, Rumah Nenek, Kantor"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        error={fieldErrors.label}
        disabled={submitting}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          id="addr-recipient"
          type="text"
          label="Nama Penerima"
          placeholder="Nama lengkap penerima"
          value={recipientName}
          onChange={(e) => setRecipientName(e.target.value)}
          error={fieldErrors.recipient_name}
          disabled={submitting}
        />

        <Input
          id="addr-phone"
          type="tel"
          inputMode="tel"
          label="Nomor HP / WhatsApp"
          placeholder="Contoh: 081234567890"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={fieldErrors.phone}
          disabled={submitting}
        />
      </div>

      {/* Autocomplete Kecamatan / Kota / Kode Pos */}
      <div className="space-y-1.5 relative">
        <label
          htmlFor="addr-destination"
          className="block text-[14px] font-semibold text-[#171516]"
        >
          Kecamatan, Kota, atau Kode Pos
        </label>
        <div className="relative flex items-center">
          <Search
            className="absolute left-3.5 h-4 w-4 text-[#6E686A] pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="addr-destination"
            type="text"
            autoComplete="off"
            placeholder="Ketik minimal 3 huruf (mis. Kebayoran, Coblong, 12110)"
            value={destQuery}
            disabled={submitting}
            onFocus={() => setShowDestList(true)}
            onChange={(e) => {
              setDestQuery(e.target.value);
              setSelectedDest(null);
              setShowDestList(true);
              if (fieldErrors.province_id) {
                setFieldErrors((prev) => ({ ...prev, province_id: undefined }));
              }
            }}
            aria-invalid={Boolean(fieldErrors.province_id)}
            className={[
              "w-full min-h-[48px] pl-10 pr-4 text-[16px] leading-[1.5] text-[#171516] placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border transition-colors focus:bg-white",
              fieldErrors.province_id
                ? "border-[#B91C1C]"
                : "border-[#8F888B] focus:border-[#9E475C]",
            ].join(" ")}
          />
        </div>

        {showDestList && destQuery.trim().length >= 3 ? (
          <div className="rounded-[12px] border border-[#ECE8E6] bg-white shadow-[0_8px_24px_rgba(23,21,22,0.1)] max-h-[200px] overflow-y-auto overscroll-contain-sheet divide-y divide-[#ECE8E6]">
            {searchingDest ? (
              <p className="p-3.5 text-[13px] text-[#5E585A]">
                Mencari lokasi tujuan...
              </p>
            ) : destResults.length === 0 ? (
              <p className="p-3.5 text-[13px] text-[#5E585A]">
                Lokasi tidak ditemukan. Coba ketik nama kota atau kode pos lain.
              </p>
            ) : (
              destResults.map((dest) => (
                <button
                  key={`${dest.district_id}-${dest.postal_code}`}
                  type="button"
                  onClick={() => {
                    setSelectedDest(dest);
                    setDestQuery(dest.label);
                    setShowDestList(false);
                    setFieldErrors((prev) => ({
                      ...prev,
                      province_id: undefined,
                    }));
                  }}
                  className="w-full min-h-[46px] px-3.5 py-2.5 text-left flex items-start gap-2.5 hover:bg-[#F9EFF1] transition-colors cursor-pointer"
                >
                  <MapPin
                    className="h-4 w-4 text-[#9E475C] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="text-[13px] text-[#171516] leading-snug">
                    {dest.label}
                  </span>
                </button>
              ))
            )}
          </div>
        ) : null}

        {fieldErrors.province_id ? (
          <p role="alert" className="text-[12px] font-medium text-[#B91C1C]">
            {fieldErrors.province_id}
          </p>
        ) : selectedDest ? (
          <p className="text-[12px] font-medium text-[#156E42]">
            Lokasi dipilih: {selectedDest.district_name}, {selectedDest.city_name} ({selectedDest.postal_code})
          </p>
        ) : (
          <p className="text-[12px] text-[#5E585A]">
            Pilih salah satu lokasi agar tarif ongkir dapat dihitung akurat.
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor="addr-detail"
          className="block text-[14px] font-semibold text-[#171516]"
        >
          Alamat Lengkap
        </label>
        <textarea
          id="addr-detail"
          rows={3}
          placeholder="Nama jalan, nomor rumah, RT/RW, patokan terdekat"
          value={addressDetail}
          onChange={(e) => setAddressDetail(e.target.value)}
          disabled={submitting}
          aria-invalid={Boolean(fieldErrors.address_detail)}
          className={[
            "w-full min-h-[96px] p-3.5 text-[16px] leading-[1.5] text-[#171516] placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border transition-colors focus:bg-white resize-y",
            fieldErrors.address_detail
              ? "border-[#B91C1C]"
              : "border-[#8F888B] focus:border-[#9E475C]",
          ].join(" ")}
        />
        {fieldErrors.address_detail ? (
          <p role="alert" className="text-[12px] font-medium text-[#B91C1C]">
            {fieldErrors.address_detail}
          </p>
        ) : null}
      </div>

      <label
        htmlFor="addr-default"
        className="flex items-center gap-3 min-h-[48px] px-3.5 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] cursor-pointer hover:bg-[#F5EAEB]/50 transition-colors"
      >
        <input
          id="addr-default"
          type="checkbox"
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
          disabled={submitting}
          className="h-5 w-5 shrink-0 accent-[#9E475C] rounded cursor-pointer"
        />
        <span className="text-[14px] font-medium text-[#171516]">
          Jadikan Alamat Utama
        </span>
      </label>

      <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
        <Button
          type="button"
          variant="secondary"
          disabled={submitting}
          onClick={onClose}
        >
          Batal
        </Button>
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting
            ? "Menyimpan..."
            : isEdit
              ? "Simpan Perubahan"
              : "Simpan Alamat"}
        </Button>
      </div>
    </form>
  );

  const modalTitle = isEdit ? "Edit Alamat Pengiriman" : "Tambah Alamat Baru";

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={modalTitle}
        maxWidthClass="max-w-[600px]"
      >
        {formContent}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={modalTitle}>
      {formContent}
    </BottomSheet>
  );
}
