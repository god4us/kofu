import { type InputHTMLAttributes, forwardRef } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string | null;
  helperText?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, helperText, id, className = "", ...props },
  ref,
) {
  const borderClass = error
    ? "border-[#B91C1C] focus:border-[#B91C1C]"
    : "border-[#8F888B] focus:border-[#9E475C]";

  return (
    <div className="w-full space-y-1.5">
      {label ? (
        <label
          htmlFor={id}
          className="block text-[14px] font-semibold text-[#171516]"
        >
          {label}
        </label>
      ) : null}
      <input
        ref={ref}
        id={id}
        className={[
          "w-full min-h-[48px] px-4 text-[16px] leading-[1.5] text-[#171516] placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border transition-colors focus:bg-white",
          borderClass,
          className,
        ]
          .filter(Boolean)
          .join(" ")}
        aria-invalid={Boolean(error)}
        {...props}
      />
      {error ? (
        <p role="alert" className="text-[12px] font-medium text-[#B91C1C]">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[12px] text-[#5E585A]">{helperText}</p>
      ) : null}
    </div>
  );
});
