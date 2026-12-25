import { Suspense } from "react";
import { ProductCardSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { CatalogView } from "@/features/catalog/CatalogView";

function CatalogFallback() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-16 space-y-6">
      <div className="space-y-2 pb-5 border-b border-[#ECE8E6]">
        <Skeleton className="h-8 w-56 rounded-[8px]" />
        <Skeleton className="h-4 w-80 max-w-full rounded-[6px]" />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3 gap-y-6 md:gap-x-6 md:gap-y-8">
        {[0, 1, 2, 3, 4, 5].map((idx) => (
          <ProductCardSkeleton key={idx} />
        ))}
      </div>
    </div>
  );
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<CatalogFallback />}>
      <CatalogView />
    </Suspense>
  );
}
