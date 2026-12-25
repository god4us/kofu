"use client";

import { Ruler } from "lucide-react";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Modal } from "@/components/ui/Modal";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { type SizeGuide } from "@/services/schemas";

export interface SizeGuideOverlayProps {
  open: boolean;
  onClose: () => void;
  sizeGuide: SizeGuide | null;
  productName: string;
}

export function SizeGuideOverlay({
  open,
  onClose,
  sizeGuide,
  productName,
}: SizeGuideOverlayProps) {
  const isDesktop = useIsDesktop();

  if (!sizeGuide) return null;

  const isBottom = sizeGuide.columns.some((col) =>
    col.toLowerCase().includes("pinggang"),
  );

  const content = (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-3.5">
        <Ruler
          className="h-4 w-4 text-[#84384B] shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <p className="text-[13px] text-[#5E585A] leading-relaxed">
          Tabel ukuran khusus untuk{" "}
          <strong className="text-[#171516]">{productName}</strong>.
        </p>
      </div>

      <div className="overflow-x-auto rounded-[12px] border border-[#ECE8E6]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6]">
              {sizeGuide.columns.map((column) => (
                <th
                  key={column}
                  className="px-3.5 py-3 text-[12px] font-semibold text-[#171516] whitespace-nowrap"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECE8E6]">
            {sizeGuide.rows.map((row) => (
              <tr key={row.size} className="bg-white">
                <td className="px-3.5 py-3 text-[14px] font-semibold text-[#171516] whitespace-nowrap">
                  {row.size}
                </td>
                <td className="px-3.5 py-3 text-[14px] text-[#5E585A] tabular-nums whitespace-nowrap">
                  {row.age_range}
                </td>
                <td className="px-3.5 py-3 text-[14px] text-[#171516] tabular-nums whitespace-nowrap">
                  {isBottom ? (row.waist_cm ?? "-") : row.chest_cm}
                </td>
                <td className="px-3.5 py-3 text-[14px] text-[#171516] tabular-nums whitespace-nowrap">
                  {row.length_cm}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[13px] text-[#5E585A] leading-relaxed">
        {sizeGuide.notes}
      </p>
    </div>
  );

  if (isDesktop) {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title={sizeGuide.name}
        maxWidthClass="max-w-[560px]"
      >
        {content}
      </Modal>
    );
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={sizeGuide.name}>
      {content}
    </BottomSheet>
  );
}
