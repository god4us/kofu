"use client";

import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Kofu route error boundary:", error);
  }, [error]);

  return (
    <div className="min-h-[60dvh] flex items-center justify-center px-4 py-16">
      <div className="max-w-[440px] w-full text-center rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6] p-8">
        <h1 className="text-[22px] font-bold text-[#171516] mb-2">
          Terjadi kendala saat menampilkan halaman
        </h1>
        <p className="text-[14px] text-[#5E585A] leading-relaxed mb-6">
          Mohon coba muat ulang halaman ini. Jika kendala masih berlangsung,
          hubungi admin kami melalui WhatsApp.
          {error.digest ? (
            <span className="block mt-2 text-[12px] text-[#6E686A] tabular-nums">
              Kode Ref: {error.digest.slice(0, 8).toUpperCase()}
            </span>
          ) : null}
        </p>
        <Button variant="primary" size="lg" onClick={reset} fullWidth>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Pulihkan Halaman
        </Button>
      </div>
    </div>
  );
}
