import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

export default function NotFoundPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-16">
      <EmptyState
        title="Halaman tidak ditemukan"
        description="Halaman yang Anda tuju belum tersedia atau alamatnya telah berubah. Silakan kembali ke beranda Kofu."
        action={
          <Link
            href="/"
            className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
          >
            Kembali ke Beranda
          </Link>
        }
      />
    </div>
  );
}
