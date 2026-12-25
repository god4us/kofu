"use client";

import { type ReactNode, useEffect } from "react";
import { X } from "lucide-react";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center animate-kofu-fade"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#171516]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-[540px] bg-white rounded-t-[20px] shadow-[0_12px_32px_rgba(23,21,22,0.16)] max-h-[90dvh] flex flex-col overflow-hidden animate-kofu-sheet pb-safe">
        <div className="flex flex-col items-center pt-2.5 pb-1 shrink-0">
          <div className="h-1.5 w-10 rounded-full bg-[#D7D0CE]" aria-hidden="true" />
        </div>
        <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-1 border-b border-[#ECE8E6] shrink-0">
          <h2 className="text-[16px] font-semibold text-[#171516] leading-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain-sheet px-4 py-4">
          {children}
        </div>
      </div>
    </div>
  );
}
