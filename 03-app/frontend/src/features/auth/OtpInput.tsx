"use client";

import { type ClipboardEvent, type KeyboardEvent, useRef } from "react";

export interface OtpInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  disabled?: boolean;
  error?: string | null;
  length?: number;
}

export function OtpInput({
  value,
  onChange,
  disabled = false,
  error = null,
  length = 6,
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, idx) => value[idx] ?? "");

  function focusIndex(idx: number) {
    const clamped = Math.max(0, Math.min(length - 1, idx));
    inputRefs.current[clamped]?.focus();
  }

  function handleChange(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      const next = digits.map((d, i) => (i === index ? "" : d)).join("");
      onChange(next);
      return;
    }

    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, length);
      const nextArr = Array.from({ length }, (_, i) => {
        if (i >= index && i - index < pasted.length) {
          return pasted[i - index] ?? "";
        }
        return digits[i] ?? "";
      });
      if (index === 0) {
        onChange(pasted.padEnd(0, ""));
        focusIndex(Math.min(pasted.length - 1, length - 1));
      } else {
        onChange(nextArr.join("").slice(0, length));
        focusIndex(Math.min(index + pasted.length, length - 1));
      }
      return;
    }

    const nextArr = [...digits];
    nextArr[index] = cleaned;
    onChange(nextArr.join(""));
    if (index < length - 1) {
      focusIndex(index + 1);
    }
  }

  function handleKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      if (!digits[index] && index > 0) {
        event.preventDefault();
        const nextArr = [...digits];
        nextArr[index - 1] = "";
        onChange(nextArr.join(""));
        focusIndex(index - 1);
      }
      return;
    }
    if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === "ArrowRight" && index < length - 1) {
      event.preventDefault();
      focusIndex(index + 1);
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!text) return;
    event.preventDefault();
    const sliced = text.slice(0, length);
    onChange(sliced);
    focusIndex(Math.min(sliced.length - 1, length - 1));
  }

  return (
    <div className="space-y-2">
      <div
        className="grid grid-cols-6 gap-2 sm:gap-2.5"
        role="group"
        aria-label="Masukkan 6 digit kode OTP"
      >
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            pattern="[0-9]*"
            maxLength={length}
            disabled={disabled}
            value={digit}
            aria-label={`Digit OTP ke-${index + 1}`}
            aria-invalid={Boolean(error)}
            onChange={(event) => handleChange(index, event.target.value)}
            onKeyDown={(event) => handleKeyDown(index, event)}
            onPaste={handlePaste}
            onFocus={(event) => event.currentTarget.select()}
            className={[
              "h-[52px] sm:h-[56px] w-full min-w-[44px] rounded-[12px] border bg-[#F7F5F3] text-center text-[20px] font-bold text-[#171516] tabular-nums transition-colors focus:bg-white disabled:opacity-60",
              error
                ? "border-[#B91C1C] focus:border-[#B91C1C]"
                : digit
                  ? "border-[#9E475C] bg-white"
                  : "border-[#8F888B] focus:border-[#9E475C]",
            ].join(" ")}
          />
        ))}
      </div>
      {error ? (
        <p role="alert" className="text-[12px] font-medium text-[#B91C1C] text-center">
          {error}
        </p>
      ) : null}
    </div>
  );
}
