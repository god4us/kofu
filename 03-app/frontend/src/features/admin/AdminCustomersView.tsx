"use client";

import { useCallback, useEffect, useState } from "react";
import { Crown, Download, MessageCircle, Search, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { adminService } from "@/services/adminService";
import { type AdminCustomerItem } from "@/services/schemas";
import { AdminExportWaModal } from "./AdminExportWaModal";
import { AdminTierOverrideModal } from "./AdminTierOverrideModal";

export function AdminCustomersView() {
  const { showToast } = useAppShell();
  const [customers, setCustomers] = useState<AdminCustomerItem[]>([]);
  const [allCustomers, setAllCustomers] = useState<AdminCustomerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | "MEMBER" | "MEMBER_VIP">("ALL");
  const [optInFilter, setOptInFilter] = useState<"ALL" | "OPT_IN" | "OPT_OUT">("ALL");

  const [overrideTarget, setOverrideTarget] =
    useState<AdminCustomerItem | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [filtered, full] = await Promise.all([
        adminService.getAdminCustomers({
          q: query,
          role: roleFilter,
          opt_in: optInFilter,
        }),
        adminService.getAdminCustomers({}),
      ]);
      setCustomers(filtered);
      setAllCustomers(full);
    } catch (err: unknown) {
      setCustomers([]);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat data pelanggan.",
      );
    } finally {
      setLoading(false);
    }
  }, [query, roleFilter, optInFilter]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const totalActive = allCustomers.filter((c) => c.status === "ACTIVE").length;
  const totalVip = allCustomers.filter((c) => c.role === "MEMBER_VIP").length;
  const totalOptIn = allCustomers.filter(
    (c) => c.status === "ACTIVE" && c.wa_promo_opt_in,
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Pelanggan &amp; Kontak WA
          </h1>
          <p className="text-[14px] text-[#5E585A]">
            Cari cepat berdasarkan nomor WhatsApp, atur tier Member VIP, dan
            ekspor daftar kontak opt-in promo.
          </p>
        </div>

        <Button
          type="button"
          variant="whatsapp"
          size="lg"
          onClick={() => setExportOpen(true)}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span className="tabular-nums">Export WA CSV ({totalOptIn})</span>
        </Button>
      </div>

      {/* 3 Mini Summaries */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-4 flex items-center justify-between">
          <div>
            <p className="text-[12px] font-medium text-[#5E585A]">
              Total Pelanggan Aktif
            </p>
            <p className="text-[22px] font-bold text-[#171516] tabular-nums mt-0.5">
              {totalActive}
            </p>
          </div>
          <Users className="h-5 w-5 text-[#6E686A]" aria-hidden="true" />
        </div>

        <div className="rounded-[16px] border border-[#E5D4B7] bg-[#F8F3EA] p-4 flex items-center justify-between">
          <div>
            <p className="text-[12px] font-medium text-[#755223]">Member VIP</p>
            <p className="text-[22px] font-bold text-[#755223] tabular-nums mt-0.5">
              {totalVip}
            </p>
          </div>
          <Crown className="h-5 w-5 text-[#755223]" aria-hidden="true" />
        </div>

        <div className="rounded-[16px] border border-[#DCEAE1] bg-[#EEF5F0] p-4 flex items-center justify-between">
          <div>
            <p className="text-[12px] font-medium text-[#1F5E3E]">
              Opt-In Info Promo WA
            </p>
            <p className="text-[22px] font-bold text-[#1F5E3E] tabular-nums mt-0.5">
              {totalOptIn}
            </p>
          </div>
          <MessageCircle className="h-5 w-5 text-[#1F5E3E]" aria-hidden="true" />
        </div>
      </div>

      {/* Search & Filters */}
      <div className="rounded-[16px] border border-[#ECE8E6] bg-white p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="relative md:col-span-2 flex items-center">
          <Search
            className="h-4 w-4 text-[#6E686A] absolute left-3.5 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nomor WA (08xxx / 628xxx), username, atau nama..."
            aria-label="Cari pelanggan"
            className="w-full min-h-[44px] pl-10 pr-4 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516] placeholder:text-[#6E686A] focus:bg-white focus:border-[#9E475C]"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) =>
            setRoleFilter(e.target.value as "ALL" | "MEMBER" | "MEMBER_VIP")
          }
          aria-label="Filter tier pelanggan"
          className="min-h-[44px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
        >
          <option value="ALL">Semua Tier</option>
          <option value="MEMBER_VIP">Member VIP</option>
          <option value="MEMBER">Member Reguler</option>
        </select>

        <select
          value={optInFilter}
          onChange={(e) =>
            setOptInFilter(e.target.value as "ALL" | "OPT_IN" | "OPT_OUT")
          }
          aria-label="Filter opt-in WhatsApp"
          className="min-h-[44px] px-3 rounded-[12px] border border-[#8F888B] bg-[#F7F5F3] text-[16px] text-[#171516]"
        >
          <option value="ALL">Semua Status WA</option>
          <option value="OPT_IN">Opt-In Promo</option>
          <option value="OPT_OUT">Tidak Opt-In</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-[14px]" />
          ))}
        </div>
      ) : errorMessage ? (
        <ErrorState
          title="Gagal memuat pelanggan"
          description={errorMessage}
          onRetry={() => void loadCustomers()}
        />
      ) : customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="Pelanggan tidak ditemukan"
          description="Coba periksa kembali nomor WhatsApp, username, atau filter yang dipilih."
        />
      ) : (
        <section className="rounded-[16px] border border-[#ECE8E6] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F5F3] border-b border-[#ECE8E6] text-[12px] font-semibold text-[#5E585A]">
                  <th className="py-3 px-4">Pelanggan</th>
                  <th className="py-3 px-4">Nomor WA</th>
                  <th className="py-3 px-4">Tier</th>
                  <th className="py-3 px-4">EXP Belanja</th>
                  <th className="py-3 px-4">Pesanan</th>
                  <th className="py-3 px-4">Promo WA</th>
                  <th className="py-3 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECE8E6] text-[14px]">
                {customers.map((customer) => (
                  <tr key={customer.id} className="hover:bg-[#F7F5F3]/60">
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#171516]">
                        {customer.full_name}
                      </p>
                      <p className="text-[12px] text-[#5E585A]">
                        @{customer.username}
                      </p>
                    </td>
                    <td className="py-3 px-4 tabular-nums text-[#171516] whitespace-nowrap">
                      +{customer.wa_number}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {customer.role === "MEMBER_VIP" ? (
                        <Badge variant="vip">
                          <Crown className="h-3 w-3" aria-hidden="true" />
                          <span>VIP</span>
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Member</Badge>
                      )}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#171516] tabular-nums whitespace-nowrap">
                      {formatRupiah(customer.lifetime_spend)}
                    </td>
                    <td className="py-3 px-4 text-[#5E585A] tabular-nums whitespace-nowrap">
                      {customer.order_count} order
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <Badge
                        variant={customer.wa_promo_opt_in ? "success" : "neutral"}
                      >
                        {customer.wa_promo_opt_in ? "Opt-In" : "Nonaktif"}
                      </Badge>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setOverrideTarget(customer)}
                      >
                        Ubah Tier
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <AdminTierOverrideModal
        customer={overrideTarget}
        onClose={() => setOverrideTarget(null)}
        onSaved={(updated) => {
          showToast(
            `Tier ${updated.full_name} diperbarui menjadi ${updated.role === "MEMBER_VIP" ? "Member VIP" : "Member Reguler"}.`,
            "success",
          );
          void loadCustomers();
        }}
      />

      <AdminExportWaModal
        open={exportOpen}
        optInCount={totalOptIn}
        onClose={() => setExportOpen(false)}
        onExported={(filename, count) => {
          showToast(`Berhasil mengunduh ${filename} (${count} kontak).`, "success");
        }}
      />
    </div>
  );
}
