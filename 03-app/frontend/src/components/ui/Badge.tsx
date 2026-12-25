import { type ReactNode } from "react";

export type BadgeVariant =
  | "neutral"
  | "rose"
  | "vip"
  | "warning"
  | "success"
  | "danger"
  | "dark"
  | "glass";

export interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
}

const VARIANT_STYLES: Record<BadgeVariant, string> = {
  neutral: "bg-[#F7F5F3] text-[#5E585A] border border-[#ECE8E6]",
  rose: "bg-[#F9EFF1] text-[#84384B] border border-[#EAD8DC]",
  vip: "bg-[#F8F3EA] text-[#755223] border border-[#E5D4B7]",
  warning: "bg-[#FEF4E4] text-[#8C5200] border border-[#F5DDB5]",
  success: "bg-[#E8F7EF] text-[#156E42] border border-[#C6E8D5]",
  danger: "bg-[#FDECEC] text-[#B91C1C] border border-[#F6CFCF]",
  dark: "bg-[#171516] text-white",
  glass: "bg-white/90 text-[#171516] border border-[#ECE8E6] backdrop-blur-md",
};

export function Badge({
  variant = "neutral",
  children,
  className = "",
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[12px] font-semibold leading-[1.2] tracking-[0.01em] whitespace-nowrap",
        VARIANT_STYLES[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </span>
  );
}
