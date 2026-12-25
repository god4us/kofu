"use client";

import { useCallback, useEffect, useState } from "react";
import { Crown, Edit2, Plus, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatOrderDate } from "@/features/orders/orderHelpers";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { adminService, type AdminVoucherFilters } from "@/services/adminService";
import { type Voucher } from "@/services/schemas";
import { AdminVoucherModal } from "./AdminVoucherModal";

const VOUCHER_TABS: Array<{
  value: NonNullable<AdminVoucherFilters["tab"]>;
  label: string;
}> = [
  { value: "ALL", label: "Semua" },
  { value: "ALL_MEMBERS", label: "Semua Member" },
  { value: "VIP_ONLY", label: "Khusus Member VIP" },
  { value: "ACTIVE", label: "Aktif" },
  { value: "EXPIRED", label: "Kedaluwarsa" },
];

export function AdminVouchersView() {
  const { showToast } = useAppShell();
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] =
    useState<NonNullable<AdminVoucherFilters["tab"]>>("ALL");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<Voucher | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadVouchers = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const list = await adminService.getAdminVouchers({ tab: activeTab });
      setVouchers(list);
    } catch (err: unknown) {
      setVouchers([]);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat daftar voucher.",
      );
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    void loadVouchers();
  }, [loadVouchers]);

  async function handleToggle(voucher: Voucher) {
    if (togglingId) return;
    setTogglingId(voucher.id);
    try {
      const updated = await adminService.toggleVoucherActive(voucher.id);
      showToast(
        `Voucher ${updated.code} ${updated.is_active ? "diaktifkan" : "dinonaktifkan"}.`,
        "success",
      );
      void loadVouchers();
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memperbarui status voucher.",
        "error",
      );
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Voucher &amp; Promo
          </h1>
          <p className="text-[14px] text-[#5E585A]">
            Atur kode diskon berbasis waktu untuk semua member maupun khusus
            Member VIP.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="lg"
          onClick={() => {
            setEditingVoucher(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Buat Voucher</span>
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {VOUCHER_TABS.map((tab) => {
          const active = activeTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => setActiveTab(tab.value)}
              className={[
                "min-h-[44px] px-4 rounded-full border text-[13px] font-semibold whitespace-nowrap transition-colors cursor-pointer",
                active
                  ? "bg-[#171516] text-white border-[#171516]"
                  : "bg-white text-[#5E585A] border-[#ECE8E6] hover:text-[#171516]",
              ].join(" ")}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-[14px]" />
          ))}
        </div>
      ) : errorMessage ? (
        <ErrorState
          title="Gagal memuat voucher"
          description={errorMessage}
          onRetry={() => void loadVouchers()}
        />
      ) : vouchers.length === 0 ? (
        <EmptyState
          icon={<Ticket className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada voucher di kategori ini"
          description="Tambahkan kode voucher promo baru untuk mendorong transaksi pelanggan."
        />
      ) : (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                  <th className="py-3 px-4">Kode &amp; Judul</th>
                  <th className="py-3 px-4">Potongan</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Periode</th>
                  <th className="py-3 px-4">Aktif</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E6] text-[14px]">
                {vouchers.map((voucher) => {
                  const isExpired = Date.parse(voucher.ends_at) < Date.now();
                  return (
                    <tr key={voucher.id} className="hover:bg-[#F7F5F3]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#171516]">
                            {voucher.code}
                          </span>
                          {isExpired ? (
                            <Badge variant="danger">Kedaluwarsa</Badge>
                          ) : null}
                        </div>
                        <p className="text-[12px] text-[#5E585A] mt-0.5">
                          {voucher.title}
                        </p>
                      </td>
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-[#171516]">
                          {voucher.discount_type === "PERCENTAGE"
                            ? `${voucher.discount_value}%`
                            : formatRupiah(voucher.discount_value)}
                        </p>
                        <p className="text-[12px] text-[#5E585A]">
                          Min. {formatRupiah(voucher.min_order_amount)}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {voucher.target_tier === "VIP_ONLY" ? (
                          <Badge variant="vip">
                            <Crown className="h-3 w-3" aria-hidden="true" />
                            <span>Khusus VIP</span>
                          </Badge>
                        ) : (
                          <Badge variant="neutral">Semua Member</Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[12px] text-[#5E585A] tabular-nums whitespace-nowrap">
                        {formatOrderDate(voucher.starts_at)} –{" "}
                        {formatOrderDate(voucher.ends_at)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={voucher.is_active}
                          aria-label={`Ubah status voucher ${voucher.code}`}
                          disabled={togglingId === voucher.id}
                          onClick={() => void handleToggle(voucher)}
                          className="inline-flex h-[44px] w-[52px] items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <span
                            className={[
                              "relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
                              voucher.is_active
                                ? "bg-[#156E42]"
                                : "bg-[#D7D0CE]",
                            ].join(" ")}
                          >
                            <span
                              className={[
                                "inline-block h-4 w-4 rounded-full bg-white shadow transition-transform",
                                voucher.is_active
                                  ? "translate-x-6"
                                  : "translate-x-1",
                              ].join(" ")}
                            />
                          </span>
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => {
                            setEditingVoucher(voucher);
                            setModalOpen(true);
                          }}
                        >
                          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <AdminVoucherModal
        open={modalOpen}
        initialVoucher={editingVoucher}
        onClose={() => setModalOpen(false)}
        onSaved={(saved) => {
          showToast(`Voucher ${saved.code} berhasil disimpan.`, "success");
          void loadVouchers();
        }}
      />
    </div>
  );
}
