"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Crown,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Ticket,
  Truck,
  UserCheck,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ImagePlaceholder } from "@/components/ui/ImagePlaceholder";
import { resolveSafeImageSrc } from "@/lib/media";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/Skeleton";
import { AddressFormModal } from "@/features/account/AddressFormModal";
import {
  formatWeightLabel,
  generateUuidV4,
  PAYMENT_METHOD_OPTIONS,
} from "@/features/orders/orderHelpers";
import { useAppShell } from "@/features/shell/AppShellProvider";
import { buildWaLink, formatRupiah } from "@/lib/format";
import { HttpClientError } from "@/lib/httpClient";
import { accountService } from "@/services/accountService";
import { cartService } from "@/services/cartService";
import { checkoutService } from "@/services/checkoutService";
import {
  type Address,
  type CartSummary,
  type PaymentMethod,
  type ShippingRateOption,
  type VoucherItem,
  type VoucherValidationResult,
} from "@/services/schemas";
import { isMockModeEnabled } from "@/services/sessionService";
import { AddressPickerOverlay } from "./AddressPickerOverlay";
import { VoucherPickerOverlay } from "./VoucherPickerOverlay";

export function CheckoutView() {
  const router = useRouter();
  const { hydrated, role, settings, refreshCart, showToast } = useAppShell();

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    null,
  );
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);

  // Address modals
  const [addressPickerOpen, setAddressPickerOpen] = useState(false);
  const [addressFormOpen, setAddressFormOpen] = useState(false);

  // Shipping rates
  const [shippingRates, setShippingRates] = useState<ShippingRateOption[]>([]);
  const [selectedRateKey, setSelectedRateKey] = useState<string | null>(null);
  const [loadingRates, setLoadingRates] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [ratesStatus, setRatesStatus] = useState<number | null>(null);
  const [simulateShipping502, setSimulateShipping502] = useState(false);

  // Voucher
  const [voucherCodeInput, setVoucherCodeInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] =
    useState<VoucherValidationResult | null>(null);
  const [voucherError, setVoucherError] = useState<string | null>(null);
  const [validatingVoucher, setValidatingVoucher] = useState(false);
  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [activeVouchers, setActiveVouchers] = useState<VoucherItem[]>([]);
  const [applyingVoucherCode, setApplyingVoucherCode] = useState<string | null>(
    null,
  );

  // Payment & Notes
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("qris");
  const [notes, setNotes] = useState("");

  // Submit & idempotency guard
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateUuidV4());

  const loadInitialData = useCallback(async () => {
    if (role === "GUEST" || role === "ADMIN") {
      setLoadingInitial(false);
      setInitialError(null);
      return;
    }

    setLoadingInitial(true);
    setInitialError(null);
    try {
      const [cartData, addressData, voucherData] = await Promise.all([
        cartService.getCart(),
        accountService.getAddresses(),
        checkoutService.getActiveVouchers(),
      ]);
      setCart(cartData);
      setAddresses(addressData);
      setActiveVouchers(voucherData);
      const defaultAddr =
        addressData.find((item) => item.is_default) ?? addressData[0] ?? null;
      setSelectedAddressId(defaultAddr?.id ?? null);
    } catch (err: unknown) {
      setInitialError(
        err instanceof HttpClientError
          ? err.message
          : "Gagal memuat halaman checkout. Silakan coba lagi.",
      );
    } finally {
      setLoadingInitial(false);
    }
  }, [role]);

  useEffect(() => {
    if (!hydrated) return;
    void loadInitialData();
  }, [hydrated, loadInitialData]);

  const loadShippingRates = useCallback(
    async (addressId: string, forceBadGateway = false) => {
      setLoadingRates(true);
      setRatesError(null);
      setRatesStatus(null);
      try {
        const rates = await checkoutService.getShippingRates(addressId, {
          simulateBadGateway: forceBadGateway,
        });
        setShippingRates(rates);
        setSelectedRateKey((prev) => {
          if (
            prev &&
            rates.some((r) => `${r.courier_code}:${r.courier_service}` === prev)
          ) {
            return prev;
          }
          const first = rates[0];
          return first ? `${first.courier_code}:${first.courier_service}` : null;
        });
      } catch (err: unknown) {
        setShippingRates([]);
        setSelectedRateKey(null);
        if (err instanceof HttpClientError) {
          setRatesError(err.message);
          setRatesStatus(err.status);
        } else {
          setRatesError("Gagal memuat ongkos kirim. Silakan coba lagi.");
          setRatesStatus(500);
        }
      } finally {
        setLoadingRates(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (
      !hydrated ||
      role === "GUEST" ||
      role === "ADMIN" ||
      !selectedAddressId ||
      !cart ||
      cart.items.length === 0
    ) {
      return;
    }
    void loadShippingRates(selectedAddressId, simulateShipping502);
  }, [hydrated, role, selectedAddressId, cart, simulateShipping502, loadShippingRates]);

  const selectedAddress =
    addresses.find((item) => item.id === selectedAddressId) ?? null;
  const selectedRate =
    shippingRates.find(
      (rate) => `${rate.courier_code}:${rate.courier_service}` === selectedRateKey,
    ) ?? null;

  async function handleValidateVoucher(codeToCheck: string) {
    const cleaned = codeToCheck.trim().toUpperCase();
    if (!cleaned) {
      setVoucherError("Masukkan kode voucher terlebih dahulu.");
      return;
    }
    setVoucherError(null);
    setValidatingVoucher(true);
    setApplyingVoucherCode(cleaned);
    try {
      const result = await checkoutService.validateVoucher(cleaned);
      setAppliedVoucher(result);
      setVoucherCodeInput(result.voucher.code);
      setVoucherModalOpen(false);
      showToast(
        `Voucher ${result.voucher.code} berhasil dipasang (hemat ${formatRupiah(result.discount_amount)}).`,
        "success",
      );
    } catch (err: unknown) {
      const msg =
        err instanceof HttpClientError
          ? err.message
          : "Kode voucher tidak dapat digunakan.";
      setVoucherError(msg);
      showToast(msg, "error");
    } finally {
      setValidatingVoucher(false);
      setApplyingVoucherCode(null);
    }
  }

  function handleRemoveVoucher() {
    setAppliedVoucher(null);
    setVoucherError(null);
    setVoucherCodeInput("");
  }

  function handleAddressSaved(saved: Address) {
    setAddresses((prev) => {
      const filtered = prev.filter((item) => item.id !== saved.id);
      const resetPrev = saved.is_default
        ? filtered.map((item) => ({ ...item, is_default: false }))
        : filtered;
      return [saved, ...resetPrev];
    });
    setSelectedAddressId(saved.id);
    showToast("Alamat baru disimpan dan langsung dipilih.", "success");
  }

  async function handlePlaceOrder() {
    if (submitLockRef.current || submittingOrder) return;
    setSubmitError(null);

    if (!selectedAddress) {
      setSubmitError("Tambahkan dan pilih alamat pengiriman terlebih dahulu.");
      return;
    }
    if (!selectedRate) {
      setSubmitError("Pilih salah satu layanan pengiriman yang tersedia.");
      return;
    }

    submitLockRef.current = true;
    setSubmittingOrder(true);
    try {
      const created = await checkoutService.createOrder(
        {
          address_id: selectedAddress.id,
          courier_code: selectedRate.courier_code,
          courier_service: selectedRate.courier_service,
          voucher_code: appliedVoucher?.voucher.code ?? null,
          payment_method: paymentMethod,
          notes: notes.trim() || null,
        },
        idempotencyKeyRef.current,
      );
      await refreshCart();
      showToast(`Pesanan ${created.order_number} berhasil dibuat.`, "success");
      router.push(`/orders/${created.id}/pay`);
    } catch (err: unknown) {
      const msg =
        err instanceof HttpClientError
          ? err.message
          : "Pesanan belum dapat dibuat. Silakan coba beberapa saat lagi.";
      setSubmitError(msg);
      showToast(msg, "error");
      // Reset idempotency key only on validation/conflict so user can fix & retry cleanly
      if (
        err instanceof HttpClientError &&
        (err.status === 409 || err.status === 422 || err.status === 403)
      ) {
        idempotencyKeyRef.current = generateUuidV4();
      }
    } finally {
      submitLockRef.current = false;
      setSubmittingOrder(false);
    }
  }

  if (!hydrated || loadingInitial) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-20 space-y-6">
        <Skeleton className="h-8 w-44 rounded-[8px]" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-8 space-y-5">
            <Skeleton className="h-36 w-full rounded-[16px]" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
            <Skeleton className="h-28 w-full rounded-[16px]" />
            <Skeleton className="h-56 w-full rounded-[16px]" />
          </div>
          <div className="lg:col-span-4">
            <Skeleton className="h-80 w-full rounded-[16px]" />
          </div>
        </div>
      </div>
    );
  }

  if (role === "GUEST") {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <EmptyState
          icon={<UserCheck className="h-6 w-6 text-[#84384B]" aria-hidden="true" />}
          title="Masuk untuk melanjutkan checkout"
          description="Agar pesanan, ongkir otomatis, dan EXP Member VIP Anda tercatat dengan aman, silakan masuk atau daftar akun Kofu terlebih dahulu."
          action={
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/auth/login?next=/checkout"
                className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
              >
                Masuk ke Akun
              </Link>
              <Link
                href="/auth/register?next=/checkout"
                className="inline-flex items-center justify-center min-h-[44px] px-5 rounded-[12px] bg-white border border-[#ECE8E6] text-[#171516] text-[14px] font-semibold hover:bg-[#F7F5F3] transition-colors"
              >
                Daftar Baru
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  if (role === "ADMIN") {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <EmptyState
          icon={<ShieldAlert className="h-6 w-6 text-[#8C5200]" aria-hidden="true" />}
          title="Akun Admin tidak dapat berbelanja"
          description="Akun ini dikhususkan untuk mengelola operasional toko. Gunakan akun pelanggan jika ingin melakukan pemesanan."
          action={
            <Link
              href="/admin"
              className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#171516] text-white text-[14px] font-semibold hover:bg-[#2E2A2B] transition-colors"
            >
              Buka Panel Admin
            </Link>
          }
        />
      </div>
    );
  }

  if (initialError) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 py-14">
        <ErrorState
          title="Gagal memuat halaman checkout"
          description={initialError}
          onRetry={() => void loadInitialData()}
        />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-16 space-y-6">
        <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516]">
          Checkout
        </h1>
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />}
          title="Keranjang belanja Anda kosong"
          description="Tambahkan produk pilihan ke keranjang sebelum melanjutkan ke proses checkout."
          action={
            <Link
              href="/catalog"
              className="inline-flex items-center justify-center min-h-[44px] px-6 rounded-[12px] bg-[#9E475C] text-white text-[14px] font-semibold hover:bg-[#84384B] transition-colors"
            >
              Lihat Koleksi
            </Link>
          }
        />
      </div>
    );
  }

  const isVip = role === "MEMBER_VIP";
  const subtotal = cart.subtotal;
  const discountAmount = appliedVoucher
    ? Math.min(appliedVoucher.discount_amount, subtotal)
    : 0;
  const shippingCost = selectedRate?.cost ?? 0;
  const expEligible = Math.max(0, subtotal - discountAmount);
  const grandTotal = expEligible + shippingCost;
  const waAdminHref = buildWaLink(
    settings.cs_wa_number,
    "Halo Admin Kofu, saya butuh bantuan cek ongkir di halaman checkout.",
  );
  const mockMode = isMockModeEnabled();

  return (
    <div className="mx-auto max-w-[1280px] px-4 md:px-8 pt-6 pb-36 lg:pb-20 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE8E6]">
        <div className="space-y-1">
          <Link
            href="/cart"
            className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#5E585A] hover:text-[#171516] min-h-[44px] -my-2"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Keranjang</span>
          </Link>
          <h1 className="text-[24px] md:text-[28px] font-bold text-[#171516] tracking-[-0.012em]">
            Checkout
          </h1>
        </div>
        {isVip ? (
          <Badge variant="vip">
            <Crown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Harga Member VIP Aktif</span>
          </Badge>
        ) : null}
      </div>

      {submitError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-[#FDECEC] border border-[#F6CFCF] p-3.5 text-[13px] font-medium text-[#B91C1C]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column — 4 sections */}
        <div className="lg:col-span-8 space-y-6">
          {/* Seksi 1: Alamat Pengiriman */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F9EFF1] text-[13px] font-bold text-[#84384B]">
                  1
                </span>
                <h2 className="text-[17px] font-bold text-[#171516]">
                  Alamat Pengiriman
                </h2>
              </div>
              {selectedAddress ? (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setAddressPickerOpen(true)}
                  >
                    Ganti Alamat
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setAddressFormOpen(true)}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Alamat Baru</span>
                  </Button>
                </div>
              ) : null}
            </div>

            {selectedAddress ? (
              <div className="rounded-[12px] bg-[#F7F5F3] border border-[#ECE8E6] p-4 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <MapPin
                    className="h-4 w-4 text-[#9E475C] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[14px] font-bold text-[#171516]">
                    {selectedAddress.label}
                  </span>
                  {selectedAddress.is_default ? (
                    <Badge variant="rose">Utama</Badge>
                  ) : null}
                </div>
                <p className="text-[14px] font-semibold text-[#171516] pl-6">
                  {selectedAddress.recipient_name}{" "}
                  <span className="font-normal text-[#5E585A] tabular-nums">
                    · +{selectedAddress.phone}
                  </span>
                </p>
                <p className="text-[13px] text-[#5E585A] leading-relaxed pl-6">
                  {selectedAddress.address_detail}
                </p>
                <p className="text-[13px] text-[#5E585A] pl-6">
                  {selectedAddress.district_name}, {selectedAddress.city_name},{" "}
                  {selectedAddress.province_name} {selectedAddress.postal_code}
                </p>
              </div>
            ) : (
              <div className="rounded-[12px] border border-dashed border-[#D7D0CE] bg-[#F7F5F3]/60 p-6 text-center space-y-3">
                <p className="text-[14px] text-[#5E585A]">
                  Belum ada alamat pengiriman tersimpan di akun Anda.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => setAddressFormOpen(true)}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Alamat Baru</span>
                </Button>
              </div>
            )}
          </section>

          {/* Seksi 2: Opsi Pengiriman Otomatis */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F9EFF1] text-[13px] font-bold text-[#84384B]">
                  2
                </span>
                <h2 className="text-[17px] font-bold text-[#171516]">
                  Opsi Pengiriman
                </h2>
              </div>
              <span className="text-[12px] font-medium text-[#6E686A] tabular-nums">
                Total berat: {formatWeightLabel(cart.total_weight_grams)}
              </span>
            </div>

            {!selectedAddress ? (
              <p className="text-[13px] text-[#5E585A]">
                Pilih alamat pengiriman terlebih dahulu untuk melihat daftar kurir
                dan tarif ongkos kirim.
              </p>
            ) : loadingRates ? (
              <div className="space-y-2.5">
                <Skeleton className="h-[72px] w-full rounded-[12px]" />
                <Skeleton className="h-[72px] w-full rounded-[12px]" />
                <Skeleton className="h-[72px] w-full rounded-[12px]" />
              </div>
            ) : ratesError ? (
              <div
                role="alert"
                className="rounded-[12px] bg-[#FEF4E4] border border-[#F5DDB5] p-4 space-y-3"
              >
                <div className="flex items-start gap-2.5 text-[13px] text-[#8C5200]">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-0.5">
                    <p className="font-semibold">
                      {ratesStatus === 502
                        ? "Layanan ongkir sedang gangguan sementara"
                        : "Gagal memuat ongkos kirim"}
                    </p>
                    <p className="leading-relaxed">{ratesError}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setSimulateShipping502(false);
                      if (selectedAddress) {
                        void loadShippingRates(selectedAddress.id, false);
                      }
                    }}
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    <span>Coba Lagi</span>
                  </Button>
                  <a
                    href={waAdminHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-[12px] bg-[#EEF5F0] border border-[#DCEAE1] text-[13px] font-semibold text-[#1F5E3E] hover:bg-[#1F5E3E] hover:text-white transition-colors"
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    <span>Hubungi WA Admin</span>
                  </a>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {shippingRates.map((rate) => {
                  const key = `${rate.courier_code}:${rate.courier_service}`;
                  const active = selectedRateKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSelectedRateKey(key)}
                      className={[
                        "w-full min-h-[68px] text-left rounded-[12px] border p-4 flex items-center justify-between gap-4 transition-colors cursor-pointer",
                        active
                          ? "border-[#9E475C] bg-[#F9EFF1]/60"
                          : "border-[#ECE8E6] bg-white hover:bg-[#F7F5F3]",
                      ].join(" ")}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span
                          className={[
                            "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                            active
                              ? "border-[#9E475C] bg-[#9E475C] text-white"
                              : "border-[#8F888B] bg-white",
                          ].join(" ")}
                        >
                          {active ? (
                            <Check className="h-3 w-3" aria-hidden="true" />
                          ) : null}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <Truck
                              className="h-4 w-4 text-[#6E686A] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="text-[14px] font-bold text-[#171516]">
                              {rate.service_name}
                            </span>
                            <Badge variant="neutral" className="tabular-nums">
                              Estimasi {rate.etd_label}
                            </Badge>
                          </div>
                          <p className="text-[12px] text-[#5E585A] mt-0.5">
                            {rate.description}
                          </p>
                        </div>
                      </div>
                      <span className="text-[15px] font-bold text-[#171516] tabular-nums shrink-0">
                        {formatRupiah(rate.cost)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {mockMode && selectedAddress ? (
              <div className="pt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => setSimulateShipping502((prev) => !prev)}
                  className="text-[12px] font-medium text-[#6E686A] underline hover:text-[#171516] min-h-[44px] px-2 cursor-pointer"
                >
                  {simulateShipping502
                    ? "Matikan Simulasi Gangguan Ongkir"
                    : "Simulasi Gangguan Ongkir (Demo)"}
                </button>
              </div>
            ) : null}
          </section>

          {/* Seksi 3: Voucher Belanja */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F9EFF1] text-[13px] font-bold text-[#84384B]">
                  3
                </span>
                <h2 className="text-[17px] font-bold text-[#171516]">
                  Voucher Belanja
                </h2>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setVoucherModalOpen(true)}
              >
                <Ticket className="h-4 w-4 text-[#9E475C]" aria-hidden="true" />
                <span>Lihat Voucher Aktif</span>
              </Button>
            </div>

            {appliedVoucher ? (
              <div className="flex items-center justify-between gap-3 rounded-[12px] bg-[#E8F7EF] border border-[#C6E8D5] px-4 py-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Ticket
                    className="h-4 w-4 text-[#156E42] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[14px] font-bold text-[#156E42] font-mono">
                      {appliedVoucher.voucher.code}
                    </p>
                    <p className="text-[12px] text-[#156E42] tabular-nums">
                      Hemat {formatRupiah(appliedVoucher.discount_amount)} ·{" "}
                      {appliedVoucher.voucher.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRemoveVoucher}
                  aria-label="Lepas voucher"
                  className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-[#156E42] hover:bg-white transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleValidateVoucher(voucherCodeInput);
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  value={voucherCodeInput}
                  onChange={(e) => {
                    setVoucherCodeInput(e.target.value.toUpperCase());
                    if (voucherError) setVoucherError(null);
                  }}
                  placeholder="Masukkan kode voucher (mis. KOFU10)"
                  aria-label="Kode voucher"
                  disabled={validatingVoucher}
                  className="flex-1 min-h-[48px] px-4 text-[16px] uppercase tracking-wide text-[#171516] placeholder:normal-case placeholder:tracking-normal placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border border-[#8F888B] focus:bg-white focus:border-[#9E475C]"
                />
                <Button
                  type="submit"
                  variant="dark"
                  disabled={validatingVoucher}
                  className="sm:w-[128px]"
                >
                  {validatingVoucher ? "Memeriksa..." : "Pakai"}
                </Button>
              </form>
            )}

            {voucherError ? (
              <p
                role="alert"
                className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{voucherError}</span>
              </p>
            ) : (
              <p className="text-[12px] text-[#6E686A]">
                Maksimal 1 voucher dapat digunakan untuk setiap pesanan.
              </p>
            )}
          </section>

          {/* Seksi 4: Metode Pembayaran & Catatan */}
          <section className="rounded-[16px] border border-[#ECE8E6] bg-white p-5 space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F9EFF1] text-[13px] font-bold text-[#84384B]">
                4
              </span>
              <h2 className="text-[17px] font-bold text-[#171516]">
                Metode Pembayaran
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PAYMENT_METHOD_OPTIONS.map((option) => {
                const active = paymentMethod === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setPaymentMethod(option.value)}
                    className={[
                      "min-h-[68px] text-left rounded-[12px] border p-3.5 flex items-start gap-3 transition-colors cursor-pointer",
                      active
                        ? "border-[#9E475C] bg-[#F9EFF1]/60"
                        : "border-[#ECE8E6] bg-white hover:bg-[#F7F5F3]",
                    ].join(" ")}
                  >
                    <span
                      className={[
                        "mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2",
                        active
                          ? "border-[#9E475C] bg-[#9E475C] text-white"
                          : "border-[#8F888B] bg-white",
                      ].join(" ")}
                    >
                      {active ? (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      ) : null}
                    </span>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[14px] font-bold text-[#171516]">
                          {option.label}
                        </span>
                        {option.tag ? (
                          <Badge variant="success">{option.tag}</Badge>
                        ) : null}
                      </div>
                      <p className="text-[12px] text-[#5E585A] leading-snug">
                        {option.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[#ECE8E6]">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="checkout-notes"
                  className="text-[14px] font-semibold text-[#171516]"
                >
                  Catatan Pesanan{" "}
                  <span className="font-normal text-[#6E686A]">(Opsional)</span>
                </label>
                <span className="text-[12px] text-[#6E686A] tabular-nums">
                  {notes.length}/300
                </span>
              </div>
              <textarea
                id="checkout-notes"
                rows={2}
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Contoh: Bungkus rapi untuk kado atau patokan rumah"
                className="w-full min-h-[76px] p-3.5 text-[16px] leading-[1.5] text-[#171516] placeholder:text-[#6E686A] bg-[#F7F5F3] rounded-[12px] border border-[#8F888B] focus:bg-white focus:border-[#9E475C] resize-y"
              />
            </div>
          </section>
        </div>

        {/* Right column: Order summary */}
        <aside className="lg:col-span-4 lg:sticky lg:top-[116px] space-y-4">
          <div className="rounded-[16px] bg-[#F7F5F3] border border-[#ECE8E6] p-5 space-y-5">
            <h2 className="text-[18px] font-bold text-[#171516]">
              Ringkasan Belanja
            </h2>

            {/* Compact item list */}
            <div className="space-y-3 max-h-[260px] overflow-y-auto pr-1">
              {cart.items.map((item) => {
                const imgSrc = resolveSafeImageSrc(item.image_url);
                return (
                <div key={item.id} className="flex gap-3 items-start">
                  <div className="relative aspect-[3/4] w-[48px] shrink-0 overflow-hidden rounded-[8px] bg-white border border-[#ECE8E6]">
                    {imgSrc ? (
                      <Image
                        src={imgSrc}
                        alt={item.product_name}
                        fill
                        sizes="48px"
                        className="object-cover"
                      />
                    ) : (
                      <ImagePlaceholder
                        icon="package"
                        iconClassName="h-4 w-4"
                        label={item.product_name}
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-[#171516] line-clamp-1">
                      {item.product_name}
                    </p>
                    <p className="text-[12px] text-[#5E585A]">
                      {item.color_name} · {item.size_label} · x{item.qty}
                    </p>
                    <p className="text-[13px] font-semibold text-[#171516] tabular-nums mt-0.5">
                      {formatRupiah(item.line_total)}
                    </p>
                  </div>
                </div>
                );
              })}
            </div>

            <div className="pt-4 border-t border-[#ECE8E6] space-y-2.5 text-[14px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5E585A]">
                  Subtotal ({cart.total_qty} item)
                </span>
                <span className="font-semibold text-[#171516] tabular-nums">
                  {formatRupiah(subtotal)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5E585A]">Potongan Voucher</span>
                <span
                  className={[
                    "font-semibold tabular-nums",
                    discountAmount > 0 ? "text-[#156E42]" : "text-[#6E686A]",
                  ].join(" ")}
                >
                  {discountAmount > 0
                    ? `-${formatRupiah(discountAmount)}`
                    : "Rp 0"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#5E585A]">
                  Ongkir{" "}
                  {selectedRate ? `(${selectedRate.service_name})` : ""}
                </span>
                <span className="font-semibold text-[#171516] tabular-nums">
                  {selectedRate ? formatRupiah(shippingCost) : "-"}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-[#ECE8E6] flex items-baseline justify-between gap-2">
              <span className="text-[15px] font-bold text-[#171516]">
                Total Bayar
              </span>
              <span className="text-[22px] font-bold text-[#171516] tabular-nums">
                {formatRupiah(grandTotal)}
              </span>
            </div>

            <div className="rounded-[12px] bg-[#F8F3EA] border border-[#E5D4B7] px-3.5 py-2.5 flex items-center gap-2.5">
              <Crown className="h-4 w-4 text-[#755223] shrink-0" aria-hidden="true" />
              <p className="text-[12px] font-medium text-[#755223] leading-snug tabular-nums">
                Estimasi EXP belanja:{" "}
                <strong>+{formatRupiah(expEligible)}</strong> saat pesanan selesai.
              </p>
            </div>

            <div className="hidden lg:block space-y-2">
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                disabled={submittingOrder || !selectedAddress || !selectedRate}
                onClick={() => void handlePlaceOrder()}
              >
                {submittingOrder
                  ? "Membuat Pesanan..."
                  : "Buat Pesanan & Bayar"}
              </Button>
              <p className="text-[12px] text-[#6E686A] text-center leading-relaxed">
                Batas waktu pembayaran {settings.order_expire_minutes} menit
                setelah pesanan dibuat.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Sticky Bottom Action Bar */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#ECE8E6] shadow-[0_-4px_16px_rgba(23,21,22,0.06)] px-4 pt-3 pb-safe">
        <div className="pb-3 flex items-center gap-3">
          <div className="shrink-0">
            <p className="text-[12px] text-[#6E686A]">Total Bayar</p>
            <p className="text-[17px] font-bold text-[#171516] tabular-nums">
              {formatRupiah(grandTotal)}
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="lg"
            fullWidth
            disabled={submittingOrder || !selectedAddress || !selectedRate}
            onClick={() => void handlePlaceOrder()}
          >
            {submittingOrder ? "Memproses..." : "Buat Pesanan & Bayar"}
          </Button>
        </div>
      </div>

      <AddressPickerOverlay
        open={addressPickerOpen}
        addresses={addresses}
        selectedAddressId={selectedAddressId}
        onClose={() => setAddressPickerOpen(false)}
        onSelect={(addr) => setSelectedAddressId(addr.id)}
        onAddNew={() => setAddressFormOpen(true)}
      />

      <AddressFormModal
        open={addressFormOpen}
        initialAddress={null}
        onClose={() => setAddressFormOpen(false)}
        onSaved={handleAddressSaved}
      />

      <VoucherPickerOverlay
        open={voucherModalOpen}
        vouchers={activeVouchers}
        role={role}
        subtotal={subtotal}
        appliedCode={appliedVoucher?.voucher.code ?? null}
        applyingCode={applyingVoucherCode}
        onClose={() => setVoucherModalOpen(false)}
        onApply={(code) => void handleValidateVoucher(code)}
      />
    </div>
  );
}
