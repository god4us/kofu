"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { formatCountdownLabel, getCountdownParts } from "@/lib/format";

export interface CountdownTimerProps {
  targetIsoTime: string;
  serverOffsetMs?: number;
  prefixLabel?: string;
  expiredLabel?: string;
  tone?: "vip" | "neutral" | "rose";
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<CountdownTimerProps["tone"]>, string> = {
  vip: "bg-[#FFFFFFEB] text-[#755223] border border-[#E5D4B7]",
  rose: "bg-[#F9EFF1] text-[#84384B] border border-[#EAD8DC]",
  neutral: "bg-white/92 text-[#171516] border border-[#ECE8E6]",
};

export function CountdownTimer({
  targetIsoTime,
  serverOffsetMs = 0,
  prefixLabel,
  expiredLabel = "Dibuka",
  tone = "neutral",
  className = "",
}: CountdownTimerProps) {
  const [label, setLabel] = useState<string>("--:--:--");

  useEffect(() => {
    const update = () => {
      const parts = getCountdownParts(targetIsoTime, serverOffsetMs);
      setLabel(parts.isExpired ? expiredLabel : formatCountdownLabel(parts));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [targetIsoTime, serverOffsetMs, expiredLabel]);

  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-semibold tabular-nums leading-[1.2] backdrop-blur-md",
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        {prefixLabel ? `${prefixLabel} ` : ""}
        {label}
      </span>
    </span>
  );
}
