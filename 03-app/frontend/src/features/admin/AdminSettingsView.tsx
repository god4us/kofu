"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Crown, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatOrderDateTime } from "@/features/orders/orderHelpers";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import {
  type AuditEntityType,
  type AuditLogItem,
  AdminSettingsInputSchema,
} from "@/services/schemas";

const AUDIT_ENTITY_FILTERS: Array<{ value: AuditEntityType | "ALL"; label: string }> = [
  { value: "ALL", label: "Semua Entitas" },
  { value: "ORDER", label: "Pesanan" },
  { value: "PRODUCT", label: "Produk" },
  { value: "VOUCHER", label: "Voucher" },
  { value: "CUSTOMER", label: "Pelanggan" },
  { value: "CMS", label: "CMS & FAQ" },
  { value: "SETTINGS", label: "Pengaturan" },
];

export function AdminSettingsView() {
  const { showToast } = useAppShell();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [vipThreshold, setVipThreshold] = useState(2_500_000);
  const [expireMinutes, setExpireMinutes] = useState(60);
  const [etdDays, setEtdDays] = useState(3);
  const [graceHours, setGraceHours] = useState(48);
  const [retentionDays, setRetentionDays] = useState(30);
  const [warehouseLabel, setWarehouseLabel] = useState("");
  const [csWaNumber, setCsWaNumber] = useState("");
  const [topbar, setTopbar] = useState("");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [entityFilter, setEntityFilter] = useState<AuditEntityType | "ALL">("ALL");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [settings, logs] = await Promise.all([
        adminService.getAdminSettings(),
        adminService.getAuditLogs({ entity_type: entityFilter }),
      ]);
      setVipThreshold(settings.vip_threshold_amount);
      setExpireMinutes(settings.payment_expire_minutes);
      setEtdDays(settings.default_shipping_etd_days);
      setGraceHours(settings.auto_complete_grace_hours);
      setRetentionDays(settings.failed_order_retention_days);
      setWarehouseLabel(settings.warehouse_origin_label);
      setCsWaNumber(settings.cs_wa_number);
      setTopbar(settings.topbar_announcement);
      setAuditLogs(logs);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat pengaturan dan log audit.",
      );
    } finally {
      setLoading(false);
    }
  }, [entityFilter]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFormError(null);
    setSavedNotice(null);

    const parsed = AdminSettingsInputSchema.safeParse({
      vip_threshold_amount: vipThreshold,
      payment_expire_minutes: expireMinutes,
      default_shipping_etd_days: etdDays,
      auto_complete_grace_hours: graceHours,
      failed_order_retention_days: retentionDays,
      warehouse_origin_label: warehouseLabel,
      cs_wa_number: csWaNumber,
      topbar_announcement: topbar,
    });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ?? "Periksa kembali nilai pengaturan.",
      );
      return;
    }

    setSaving(true);
    try {
      await adminService.updateAdminSettings(parsed.data);
      setSavedNotice("Pengaturan berhasil disimpan dan tercatat di Log Audit.");
      showToast("Pengaturan sistem berhasil diperbarui.", "success");
      const logs = await adminService.getAuditLogs({ entity_type: entityFilter });
      setAuditLogs(logs);
    } catch (err: unknown) {
      setFormError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menyimpan pengaturan.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-56 rounded-[8px]" />
        <Skeleton className="h-80 w-full rounded-[16px]" />
        <Skeleton className="h-64 w-full rounded-[16px]" />
      </div>
    );
  }

  if (errorMessage) {
    return (
      <ErrorState
        title="Gagal memuat pengaturan"
        description={errorMessage}
        onRetry={() => void loadAll()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
          Pengaturan &amp; Log Audit
        </h1>
        <p className="text-[14px] text-[#5E585A]">
          Atur parameter aturan bisnis secara dinamis dan tinjau catatan seluruh
          aktivitas pengelolaan toko.
        </p>
      </div>

      {/* Dynamic Settings Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        noValidate
        className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 md:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#ECE8E6]">
          <h2 className="text-[18px] font-bold text-[#171516]">
            Parameter Operasional Toko
          </h2>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? "Menyimpan..." : "Simpan Pengaturan"}
          </Button>
        </div>

        {savedNotice ? (
          <div
            role="status"
            className="flex items-center gap-2 rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] px-4 py-3 text-[13px] font-medium text-[#156E42]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{savedNotice}</span>
          </div>
        ) : null}

        {formError ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] px-4 py-3 text-[13px] font-medium text-[#B91C1C]"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        ) : null}

        <div className="rounded-[12px] bg-[#F8F3EA] border border-[#E5D4B7] p-4 flex items-start gap-3">
          <Crown className="h-5 w-5 text-[#755223] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[13px] text-[#755223] leading-relaxed">
            <strong>Perlindungan Member VIP Aktif:</strong> Apabila Ambang EXP
            VIP dinaikkan, pelanggan yang sudah berstatus Member VIP tetap
            mempertahankan statusnya kecuali diubah manual oleh Admin.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            id="set-vip"
            type="number"
            label="Ambang EXP Member VIP (Rp)"
            value={vipThreshold}
            onChange={(e) => setVipThreshold(Number(e.target.value) || 0)}
            className="tabular-nums"
          />
          <Input
            id="set-expire"
            type="number"
            label="Batas Waktu Bayar (menit)"
            value={expireMinutes}
            onChange={(e) => setExpireMinutes(Number(e.target.value) || 0)}
            className="tabular-nums"
          />
          <Input
            id="set-etd"
            type="number"
            label="Estimasi Tiba Default (hari)"
            value={etdDays}
            onChange={(e) => setEtdDays(Number(e.target.value) || 0)}
            className="tabular-nums"
          />
          <Input
            id="set-grace"
            type="number"
            label="Masa Tunggu Selesai Otomatis (jam)"
            value={graceHours}
            onChange={(e) => setGraceHours(Number(e.target.value) || 0)}
            className="tabular-nums"
          />
          <Input
            id="set-retention"
            type="number"
            label="Retensi Pesanan Gagal (hari)"
            value={retentionDays}
            onChange={(e) => setRetentionDays(Number(e.target.value) || 0)}
            className="tabular-nums"
          />
          <Input
            id="set-wa"
            label="Nomor WhatsApp CS"
            value={csWaNumber}
            onChange={(e) => setCsWaNumber(e.target.value)}
            className="tabular-nums"
          />
          <div className="md:col-span-2">
            <Input
              id="set-warehouse"
              label="Asal Gudang Pengiriman"
              value={warehouseLabel}
              onChange={(e) => setWarehouseLabel(e.target.value)}
            />
          </div>
          <div className="md:col-span-2">
            <Input
              id="set-topbar"
              label="Teks Pengumuman Top-Bar Beranda"
              value={topbar}
              onChange={(e) => setTopbar(e.target.value)}
            />
          </div>
        </div>
      </form>

      {/* Read-only Integration Status Strip (no secrets / keys!) */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-3">
        <div className="flex items-center gap-2 text-[#171516]">
          <ShieldCheck className="h-5 w-5 text-[#156E42]" aria-hidden="true" />
          <h2 className="text-[16px] font-bold">
            Status Layanan Terhubung (Hanya Baca)
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { name: "Pembayaran Otomatis", desc: "QRIS & Virtual Account" },
            { name: "Tarif Ongkos Kirim", desc: "Kalkulasi Otomatis Kurir" },
            { name: "Pengiriman OTP WhatsApp", desc: "Verifikasi & Reset Akun" },
          ].map((item) => (
            <div
              key={item.name}
              className="rounded-[12px] border border-[#ECE8E6] bg-[#F7F5F3] p-3.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-[#171516]">
                  {item.name}
                </p>
                <p className="text-[12px] text-[#5E585A]">{item.desc}</p>
              </div>
              <Badge variant="success">Siap</Badge>
            </div>
          ))}
        </div>
        <p className="text-[12px] text-[#6E686A]">
          Demi keamanan, kredensial dan kunci layanan disimpan secara terpisah
          di server dan tidak pernah ditampilkan di antarmuka ini.
        </p>
      </section>

      {/* Append-only Read-Only Audit Log Table */}
      <section className="rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ECE8E6] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[17px] font-bold text-[#171516]">
              Log Audit Aktivitas (Hanya Baca)
            </h2>
            <p className="text-[12px] text-[#5E585A]">
              Setiap perubahan harga, order, tier VIP, ekspor WA, dan pengaturan
              terekam permanen.
            </p>
          </div>
          <select
            value={entityFilter}
            onChange={(e) =>
              setEntityFilter(e.target.value as AuditEntityType | "ALL")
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
    </div>
  );
}
