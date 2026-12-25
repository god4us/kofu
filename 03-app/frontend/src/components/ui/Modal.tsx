"use client";

import { type ReactNode, useEffect } from "react";
import { X } from "lucide-react";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  maxWidthClass?: string;
}

export function Modal({
  open,
  onClose,
  title,
  children,
  maxWidthClass = "max-w-[560px]",
}: ModalProps) {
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 animate-kofu-fade"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#171516]/45 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={[
          "relative z-10 w-full bg-white rounded-[20px] shadow-[0_12px_32px_rgba(23,21,22,0.12)] border border-[#ECE8E6] max-h-[88dvh] flex flex-col overflow-hidden",
          maxWidthClass,
        ].join(" ")}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-[#ECE8E6]">
          <h2 className="text-[18px] font-semibold text-[#171516] leading-tight">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[#5E585A] hover:bg-[#F7F5F3] hover:text-[#171516] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto overscroll-contain-sheet px-5 py-5">
          {children}
        </div>
      </div>
    </div>
  );
}
