export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "" }: SkeletonProps) {
  return (
    <div
      className={["skeleton-shimmer rounded-[10px]", className]
        .filter(Boolean)
        .join(" ")}
      aria-hidden="true"
    />
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="flex flex-col gap-2.5" aria-hidden="true">
      <Skeleton className="aspect-[3/4] w-full rounded-[12px]" />
      <div className="space-y-2 px-0.5">
        <Skeleton className="h-3.5 w-1/2 rounded-[6px]" />
        <Skeleton className="h-4 w-5/6 rounded-[6px]" />
        <Skeleton className="h-4 w-2/5 rounded-[6px]" />
      </div>
    </div>
  );
}
