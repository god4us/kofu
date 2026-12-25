import { type ButtonHTMLAttributes, forwardRef } from "react";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "soft-rose"
  | "whatsapp"
  | "dark"
  | "danger"
  | "ghost"
  | "icon-circle";

export type ButtonSize = "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[#9E475C] text-white hover:bg-[#84384B] active:bg-[#6E2D3D] disabled:bg-[#D7D0CE] disabled:text-[#5E585A]",
  secondary:
    "bg-white text-[#171516] border border-[#ECE8E6] hover:bg-[#F7F5F3] active:bg-[#ECE8E6] disabled:text-[#6E686A]",
  "soft-rose":
    "bg-[#F9EFF1] text-[#84384B] border border-[#EAD8DC] hover:bg-[#F5EAEB] active:bg-[#EFE0E2]",
  whatsapp:
    "bg-[#1F5E3E] text-white hover:bg-[#184B31] active:bg-[#15402A]",
  dark:
    "bg-[#171516] text-white hover:bg-[#2E2A2B] active:bg-[#0D0C0C] disabled:bg-[#D7D0CE] disabled:text-[#5E585A]",
  danger:
    "bg-[#B91C1C] text-white hover:bg-[#991B1B] active:bg-[#7F1D1D] disabled:bg-[#D7D0CE] disabled:text-[#5E585A]",
  ghost:
    "bg-transparent text-[#171516] hover:bg-[#F7F5F3] active:bg-[#ECE8E6]",
  "icon-circle":
    "bg-white/95 text-[#171516] border border-[#ECE8E6] shadow-[0_2px_8px_rgba(23,21,22,0.08)] hover:bg-[#9E475C] hover:text-white hover:border-[#9E475C]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[44px] px-4 text-[14px] font-semibold rounded-[12px]",
  lg: "min-h-[48px] px-6 text-[15px] font-semibold rounded-[12px]",
  icon: "min-h-[44px] min-w-[44px] p-0 rounded-full",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      fullWidth = false,
      className = "",
      type = "button",
      ...props
    },
    ref,
  ) {
    const classes = [
      "inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed select-none",
      VARIANT_CLASSES[variant],
      SIZE_CLASSES[size],
      fullWidth ? "w-full" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    return <button ref={ref} type={type} className={classes} {...props} />;
  },
);
