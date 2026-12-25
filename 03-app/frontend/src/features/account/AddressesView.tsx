"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { useIsDesktop } from "@/features/shell/useIsDesktop";
import { HttpClientError } from "@/lib/httpClient";
import { accountService } from "@/services/accountService";
import { type Address } from "@/services/schemas";
import { AccountNav } from "./AccountNav";
import { AccountRoleGate } from "./AccountRoleGate";
import { AddressFormModal } from "./AddressFormModal";

export function AddressesView() {
  const isDesktop = useIsDesktop();
  const { hydrated, role, mockScenario, showToast } = useAppShell();

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Address | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAddresses = useCallback(async () => {
    if (role === "GUEST" || role === "ADMIN") {
      setAddresses([]);
      setLoading(false);
      setErrorMessage(null);
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    try {
      if (mockScenario === "error") {
        throw new HttpClientError({
          message: "Gagal memuat daftar alamat pengiriman. Silakan coba lagi. (Kode Ref: KFU8C31D)",
          status: 500,
          code: "MOCK_ADDRESS_ERROR",
          requestId: "kfu8c31d-mock-500",
        });
      }
      if (mockScenario === "empty") {
        setAddresses([]);
        return;
      }
      const list = await accountService.getAddresses();
      setAddresses(list);
    } catch (err: unknown) {
      setAddresses([]);
      setErrorMessage(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat buku alamat. Silakan muat ulang.",
      );
    } finally {
      setLoading(false);
    }
  }, [role, mockScenario]);

  useEffect(() => {
    if (!hydrated) return;
    void loadAddresses();
  }, [hydrated, loadAddresses]);

  async function handleSetDefault(address: Address) {
    if (busyId || address.is_default) return;
    setBusyId(address.id);
    try {
      await accountService.updateAddress(address.id, {
        label: address.label,
        recipient_name: address.recipient_name,
        phone: address.phone,
        province_id: address.province_id,
        province_name: address.province_name,
        city_id: address.city_id,
        city_name: address.city_name,
        district_id: address.district_id,
        district_name: address.district_name,
        postal_code: address.postal_code,
        address_detail: address.address_detail,
        is_default: true,
      });
      await loadAddresses();
      showToast(`${address.label} ditetapkan sebagai Alamat Utama.`, "success");
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memperbarui alamat utama.",
        "error",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || busyId) return;
    const target = deleteTarget;
    setBusyId(target.id);
    try {
      await accountService.deleteAddress(target.id);
      setDeleteTarget(null);
      await loadAddresses();
      showToast(`Alamat "${target.label}" telah dihapus.`, "info");
    } catch (err: unknown) {
      showToast(
        err instanceof HttpClientError
          ? err.message
          : "Gagal menghapus alamat.",
        "error",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (!hydrated || (loading && role !== "GUEST" && role !== "ADMIN")) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20">
        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8">
          <div className="hidden lg:block w-[260px] shrink-0">
            <Skeleton className="h-[220px] w-full rounded-[16px]" />
          </div>
          <div className="flex-1 space-y-4">
            <Skeleton className="h-12 w-56 rounded-[12px]" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
          </div>
        </div>
      </div>
    );
  }

  if (role === "GUEST" || role === "ADMIN") {
    return <AccountRoleGate role={role} nextPath="/account/addresses" />;
  }

  const deleteDialogContent = (
    <div className="space-y-5">
      <p className="text-[14px] text-[#5E585A] leading-relaxed">
        Apakah Anda yakin ingin menghapus alamat{" "}
        <strong className="text-[#171516]">
          {deleteTarget?.label ?? ""}
        </strong>
        ? Alamat yang sudah dihapus tidak dapat dikembalikan.
      </p>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
        <Button
          type="button"
          variant="secondary"
          disabled={Boolean(busyId)}
          onClick={() => setDeleteTarget(null)}
        >
          Batal
        </Button>
        <Button
          type="button"
          disabled={Boolean(busyId)}
          onClick={() => void handleConfirmDelete()}
          className="bg-[#B91C1C] text-white hover:bg-[#991B1B]"
        >
          {busyId ? "Menghapus..." : "Hapus Alamat"}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-28 lg:pb-20 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#ECE8E6]">
        <div>
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Buku Alamat
          </h1>
          <p className="text-[14px] text-[#5E585A] mt-0.5">
            Simpan alamat pengiriman lengkap dengan kecamatan dan kode pos untuk hitung ongkir otomatis.
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          onClick={() => {
            setEditingAddress(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Tambah Alamat Baru</span>
        </Button>
      </div>

      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        <AccountNav />

        <div className="w-full flex-1 min-w-0 space-y-4">
          {errorMessage ? (
            <ErrorState
              title="Gagal memuat buku alamat"
              description={errorMessage}
              onRetry={() => void loadAddresses()}
            />
          ) : addresses.length === 0 ? (
            <EmptyState
              icon={<MapPin className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada alamat tersimpan"
              description="Tambahkan alamat rumah atau kantor agar proses checkout lebih cepat dan ongkos kirim langsung terhitung."
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    setEditingAddress(null);
                    setFormOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Alamat Pertama</span>
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {addresses.map((address) => {
                const isBusy = busyId === address.id;
                return (
                  <article
                    key={address.id}
                    className={[
                      "rounded-[16px] border p-5 space-y-3 transition-colors",
                      address.is_default
                        ? "bg-[#F9EFF1]/45 border-[#9E475C]"
                        : "bg-white border-[#ECE8E6]",
                    ].join(" ")}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-[16px] font-bold text-[#171516]">
                          {address.label}
                        </h2>
                        {address.is_default ? (
                          <Badge variant="rose">Alamat Utama</Badge>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-1 text-[14px] text-[#5E585A] leading-relaxed">
                      <p className="font-semibold text-[#171516]">
                        {address.recipient_name}{" "}
                        <span className="font-normal text-[#6E686A] tabular-nums">
                          · +{address.phone}
                        </span>
                      </p>
                      <p>{address.address_detail}</p>
                      <p className="tabular-nums">
                        Kec. {address.district_name}, {address.city_name},{" "}
                        {address.province_name} {address.postal_code}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-[#ECE8E6] flex flex-wrap items-center gap-2">
                      {!address.is_default ? (
                        <Button
                          type="button"
                          variant="soft-rose"
                          disabled={isBusy}
                          onClick={() => void handleSetDefault(address)}
                        >
                          <Check className="h-4 w-4" aria-hidden="true" />
                          <span>Jadikan Utama</span>
                        </Button>
                      ) : null}

                      <Button
                        type="button"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => {
                          setEditingAddress(address);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => setDeleteTarget(address)}
                        className="text-[#B91C1C] hover:bg-[#FDECEC]"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        <span>Hapus</span>
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <AddressFormModal
        open={formOpen}
        initialAddress={editingAddress}
        onClose={() => setFormOpen(false)}
        onSaved={(_saved, isEdit) => {
          void loadAddresses();
          showToast(
            isEdit
              ? "Alamat berhasil diperbarui."
              : "Alamat baru berhasil ditambahkan.",
            "success",
          );
        }}
      />

      {isDesktop ? (
        <Modal
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Hapus Alamat?"
          maxWidthClass="max-w-[440px]"
        >
          {deleteDialogContent}
        </Modal>
      ) : (
        <BottomSheet
          open={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          title="Hapus Alamat?"
        >
          {deleteDialogContent}
        </BottomSheet>
      )}
    </div>
  );
}
