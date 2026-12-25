"use client";

import { type InputHTMLAttributes, forwardRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  error?: string | null;
  helperText?: string;
}

export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput(
    { label, error, helperText, id, className = "", ...props },
    ref,
  ) {
    const [visible, setVisible] = useState(false);

    const borderClass = error
      ? "border-[#B91C1C] focus:border-[#B91C1C]"
      : "border-[#8F888B] focus:border-[#9E475C]";

    return (
      <div className="w-full space-y-1.5">
        <label
          htmlFor={id}
          className="block text-[14px] font-semibold text-[#171516]"
        >
          {label}
        </label>
        <div className="relative flex items-center">
          <input
            ref={ref}
            id={id}
            type={visible ? "text" : "password"}
            aria-invalid={Boolean(error)}
            className={[
              "w-full min-h-[48px] pl-4 pr-12 text-[16px] leading-[1.5] text-[#171516] placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border transition-colors focus:bg-white",
              borderClass,
              className,
            ]
              .filter(Boolean)
              .join(" ")}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
            className="absolute right-0.5 inline-flex h-[44px] w-[44px] items-center justify-center rounded-[10px] text-[#5E585A] hover:text-[#171516] hover:bg-[#ECE8E6]/60 transition-colors cursor-pointer"
          >
            {visible ? (
              <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </button>
        </div>
        {error ? (
          <p role="alert" className="text-[12px] font-medium text-[#B91C1C]">
            {error}
          </p>
        ) : helperText ? (
          <p className="text-[12px] text-[#5E585A]">{helperText}</p>
        ) : null}
      </div>
    );
  },
);
