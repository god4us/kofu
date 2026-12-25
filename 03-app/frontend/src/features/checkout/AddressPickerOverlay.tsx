"use client";

import { Check, MapPin, Plus } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { type Address } from "@/services/schemas";

export interface AddressPickerOverlayProps {
  open: boolean;
  addresses: Address[];
  selectedAddressId: string | null;
  onClose: () => void;
  onSelect: (address: Address) => void;
  onAddNew: () => void;
}

export function AddressPickerOverlay({
  open,
  addresses,
  selectedAddressId,
  onClose,
  onSelect,
  onAddNew,
}: AddressPickerOverlayProps) {
  const isDesktop = useIsDesktop();

  const content = (
    <div className="space-y-3">
      {addresses.length === 0 ? (
        <p className="text-[14px] text-[#5E585A] py-4 text-center">
          Belum ada alamat tersimpan. Tambahkan alamat pengiriman terlebih dahulu.
        </p>
      ) : (
        <div className="space-y-2.5">
          {addresses.map((address) => {
            const selected = address.id === selectedAddressId;
            return (
              <button
                key={address.id}
                type="button"
                onClick={() => {
                  onSelect(address);
                  onClose();
                }}
                className={[
                  "w-full text-left rounded-[14px] border p-4 transition-colors cursor-pointer",
                  selected
                    ? "border-[#9E475C] bg-[#F9EFF1]/60"
                    : "border-[#ECE8E6] bg-white hover:bg-[#F7F5F3]",
                ].join(" ")}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin
                      className={[
                        "h-4 w-4 shrink-0",
                        selected ? "text-[#9E475C]" : "text-[#6E686A]",
                      ].join(" ")}
                      aria-hidden="true"
                    />
                    <span className="text-[14px] font-bold text-[#171516]">
                      {address.label}
                    </span>
                    {address.is_default ? (
                      <Badge variant="rose">Utama</Badge>
                    ) : null}
                  </div>
                  {selected ? (
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#9E475C] text-white">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  ) : null}
                </div>

                <div className="mt-2 space-y-0.5 text-[13px] text-[#5E585A] pl-6">
                  <p className="font-semibold text-[#171516]">
                    {address.recipient_name}{" "}
                    <span className="font-normal text-[#6E686A] tabular-nums">
                      · +{address.phone}
                    </span>
                  </p>
                  <p className="leading-relaxed">{address.address_detail}</p>
                  <p>
                    {address.district_name}, {address.city_name},{" "}
                    {address.province_name} {address.postal_code}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="pt-2">
        <Button
          type="button"
          variant="secondary"
          fullWidth
          onClick={() => {
            onClose();
            onAddNew();
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Alamat Baru</span>
        </Button>
      </div>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Pilih Alamat Pengiriman"
        maxWidthClass="max-w-[560px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Pilih Alamat Pengiriman">
      {content}
    </BottomSheet>
  );
}
