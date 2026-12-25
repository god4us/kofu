import { Suspense } from "react";
import { Skeleton } from "@/components/ui/Skeleton";
import { AdminProductEditorView } from "@/features/admin/AdminProductEditorView";

export default function AdminProductEditorPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-5">
          <Skeleton className="h-8 w-56 rounded-[8px]" />
          <Skeleton className="h-72 w-full rounded-[16px]" />
        </div>
      }
    >
      <AdminProductEditorView />
    </Suspense>
  );
}
