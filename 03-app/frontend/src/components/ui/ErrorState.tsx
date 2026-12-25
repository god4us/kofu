import { type ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "./Button";

export interface ErrorStateProps {
  title?: string;
  description: string;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
}

export function ErrorState({
  title = "Belum dapat memuat data",
  description,
  onRetry,
  retryLabel = "Muat Ulang",
  action,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-[16px] bg-[#FDECEC]/60 border border-[#F6CFCF]"
    >
      <div className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-white border border-[#F6CFCF] text-[#B91C1C] mb-4">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h3 className="text-[18px] font-semibold text-[#171516] mb-1.5">
        {title}
      </h3>
      <p className="text-[14px] text-[#5E585A] max-w-[420px] leading-relaxed">
        {description}
      </p>
      {onRetry || action ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {onRetry ? (
            <Button variant="primary" onClick={onRetry}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {retryLabel}
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}
