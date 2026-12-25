"use client";

import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { formatOrderDateTime } from "@/features/orders/orderHelpers";
import { type AuditEntityType, type AuditLogItem } from "@/services/schemas";

export const AUDIT_ENTITY_FILTERS: Array<{
  value: AuditEntityType | "ALL";
  label: string;
}> = [
  { value: "ALL", label: "Semua Entitas" },
  { value: "ORDER", label: "Pesanan" },
  { value: "PRODUCT", label: "Produk" },
  { value: "VOUCHER", label: "Voucher" },
  { value: "CUSTOMER", label: "Pelanggan" },
  { value: "CMS", label: "CMS & FAQ" },
  { value: "SETTINGS", label: "Pengaturan" },
];

export interface AdminAuditLogSectionProps {
  auditLogs: AuditLogItem[];
  entityFilter: AuditEntityType | "ALL";
  onEntityFilterChange: (next: AuditEntityType | "ALL") => void;
  title?: string;
}

export function AdminAuditLogSection({
  auditLogs,
  entityFilter,
  onEntityFilterChange,
  title = "Log Audit Aktivitas (Hanya Baca)",
}: AdminAuditLogSectionProps) {
  return (
    <section className="rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
      <div className="px-5 py-4 border-b border-[#ECE8E6] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-bold text-[#171516]">{title}</h2>
          <p className="text-[12px] text-[#5E585A]">
            Setiap perubahan harga, order, tier VIP, ekspor WA, dan pengaturan
            terekam permanen.
          </p>
        </div>
        <select
          value={entityFilter}
          onChange={(e) =>
            onEntityFilterChange(e.target.value as AuditEntityType | "ALL")
          }
          aria-label="Filter entitas log audit"
          className="min-h-[44px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
        >
          {AUDIT_ENTITY_FILTERS.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </div>

      {auditLogs.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
            title="Belum ada catatan log pada filter ini"
            description="Coba pilih Semua Entitas untuk melihat seluruh riwayat aktivitas Admin."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left border-collapse">
            <thead>
              <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                <th className="py-3 px-4">Waktu</th>
                <th className="py-3 px-4">Aktor</th>
                <th className="py-3 px-4">Entitas</th>
                <th className="py-3 px-4">Aktivitas</th>
                <th className="py-3 px-4">Ringkasan &amp; Alasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE8E6] text-[13px]">
              {auditLogs.map((log) => (
                <tr key={log.id} className="hover:bg-[#F7F5F3]/60">
                  <td className="py-3 px-4 text-[12px] text-[#5E585A] tabular-nums whitespace-nowrap">
                    {formatOrderDateTime(log.created_at)}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <p className="font-semibold text-[#171516]">
                      {log.actor_name}
                    </p>
                    <p className="text-[12px] text-[#6E686A]">
                      @{log.actor_username}
                    </p>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <Badge variant="neutral">{log.entity_type}</Badge>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-mono text-[12px] font-semibold text-[#171516]">
                      {log.action}
                    </span>
                    <p className="text-[12px] text-[#6E686A] tabular-nums">
                      {log.entity_id}
                    </p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="text-[#171516] leading-snug">{log.summary}</p>
                    {log.reason ? (
                      <p className="text-[12px] text-[#755223] mt-0.5">
                        Alasan: {log.reason}
                      </p>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
