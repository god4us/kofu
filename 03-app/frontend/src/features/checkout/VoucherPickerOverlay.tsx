"use client";

import { Crown, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { formatOrderDate } from "@/features/orders/orderHelpers";
import { formatRupiah } from "@/lib/format";
import { type UserRole, type VoucherItem } from "@/services/schemas";

export interface VoucherPickerOverlayProps {
  open: boolean;
  vouchers: VoucherItem[];
  role: UserRole;
  subtotal: number;
  appliedCode: string | null;
  applyingCode: string | null;
  onClose: () => void;
  onApply: (code: string) => void;
}

export function VoucherPickerOverlay({
  open,
  vouchers,
  role,
  subtotal,
  appliedCode,
  applyingCode,
  onClose,
  onApply,
}: VoucherPickerOverlayProps) {
  const isDesktop = useIsDesktop();
  const isVip = role === "MEMBER_VIP";

  const content = (
    <div className="space-y-3">
      {vouchers.length === 0 ? (
        <p className="text-[14px] text-[#5E585A] py-6 text-center">
          Belum ada voucher aktif yang tersedia saat ini.
        </p>
      ) : (
        vouchers.map((voucher) => {
          const isVipOnly = voucher.target_tier === "VIP_ONLY";
          const lockedByRole = isVipOnly && !isVip;
          const belowMinOrder = subtotal < voucher.min_order_amount;
          const isApplied = appliedCode === voucher.code;
          const isApplying = applyingCode === voucher.code;

          return (
            <div
              key={voucher.id}
              className={[
                "rounded-[14px] border p-4 space-y-3",
                isApplied
                  ? "border-[#9E475C] bg-[#F9EFF1]/60"
                  : isVipOnly
                    ? "border-[#E5D4B7] bg-[#F8F3EA]/60"
                    : "border-[#ECE8E6] bg-white",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[13px] font-bold text-[#171516] bg-white border border-[#D7D0CE] rounded-[8px] px-2.5 py-0.5 tracking-wide">
                      <Ticket className="h-3.5 w-3.5 text-[#9E475C]" aria-hidden="true" />
                      {voucher.code}
                    </span>
                    {isVipOnly ? (
                      <Badge variant="vip">
                        <Crown className="h-3 w-3" aria-hidden="true" />
                        <span>Khusus VIP</span>
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Semua Member</Badge>
                    )}
                  </div>
                  <p className="text-[15px] font-semibold text-[#171516]">
                    {voucher.title}
                  </p>
                  <p className="text-[13px] text-[#5E585A] leading-relaxed">
                    {voucher.description}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#ECE8E6]">
                <div className="space-y-0.5 text-[12px] text-[#6E686A] tabular-nums">
                  <p>Min. belanja {formatRupiah(voucher.min_order_amount)}</p>
                  <p>Berlaku s.d. {formatOrderDate(voucher.ends_at)}</p>
                </div>

                {isApplied ? (
                  <Badge variant="success">Terpasang</Badge>
                ) : (
                  <Button
                    type="button"
                    variant={lockedByRole || belowMinOrder ? "secondary" : "primary"}
                    disabled={isApplying}
                    onClick={() => onApply(voucher.code)}
                  >
                    {isApplying
                      ? "Memeriksa..."
                      : lockedByRole
                        ? "Khusus VIP"
                        : "Pakai"}
                  </Button>
                )}
              </div>

              {lockedByRole ? (
                <p className="text-[12px] font-medium text-[#755223]">
                  Voucher ini hanya berlaku untuk akun Member VIP.
                </p>
              ) : belowMinOrder ? (
                <p className="text-[12px] font-medium text-[#8C5200] tabular-nums">
                  Tambah belanja{" "}
                  {formatRupiah(voucher.min_order_amount - subtotal)} lagi untuk
                  menggunakan voucher ini.
                </p>
              ) : null}
            </div>
          );
        })
      )}
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Voucher Aktif"
        maxWidthClass="max-w-[540px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Voucher Aktif">
      {content}
    </BottomSheet>
  );
}
