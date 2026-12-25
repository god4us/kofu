import { type ReactNode } from "react";
import { PackageOpen } from "lucide-react";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6]">
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-white border border-[#ECE8E6] text-[#5E585A] mb-4">
        {icon ?? <PackageOpen className="h-6 w-6" aria-hidden="true" />}
      </div>
      <h3 className="text-[18px] font-semibold text-[#171516] mb-1.5">
        {title}
      </h3>
      <p className="text-[14px] text-[#5E585A] max-w-[380px] leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
