"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import { type AuditEntityType, type AuditLogItem } from "@/services/schemas";
import { AdminAuditLogSection } from "./AdminAuditLogSection";

export function AdminAuditLogsView() {
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [entityFilter, setEntityFilter] = useState<AuditEntityType | "ALL">(
    "ALL",
  );

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const logs = await adminService.getAuditLogs({
        entity_type: entityFilter,
      });
      setAuditLogs(logs);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat log audit aktivitas.",
      );
    } finally {
      setLoading(false);
    }
  }, [entityFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Log Audit Aktivitas
          </h1>
          <p className="text-[14px] text-[#5E585A]">
            Riwayat append-only seluruh aksi operasional, override VIP, ekspor
            WA, dan perubahan pengaturan sistem.
          </p>
        </div>

        <Link
          href="/admin/settings"
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-[12px] border border-[#ECE8E6] bg-white text-[14px] font-semibold text-[#171516] hover:bg-[#F7F5F3] transition-colors"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Pengaturan Sistem</span>
        </Link>
      </div>

      {loading ? (
        <Skeleton className="h-72 w-full rounded-[16px]" />
      ) : errorMessage ? (
        <ErrorState
          title="Gagal memuat log audit"
          description={errorMessage}
          onRetry={() => void loadLogs()}
        />
      ) : (
        <AdminAuditLogSection
          auditLogs={auditLogs}
          entityFilter={entityFilter}
          onEntityFilterChange={setEntityFilter}
          title="Catatan Log Audit (Hanya Baca)"
        />
      )}
    </div>
  );
}
