import { httpClient, HttpClientError } from "@/lib/httpClient";
import { accountService } from "./accountService";
import { cartService, clearActiveMockCart } from "./cartService";
import {
  adjustMockVariantStock,
  buildMockOrders,
  buildMockProducts,
  buildMockVouchers,
  readMockSettings,
} from "./mockDb";
import {
  type CreateOrderInput,
  type OrderDetail,
  type OrderPaymentInstruction,
  type PaymentMethod,
  type ShippingRateOption,
  type VoucherItem,
  type VoucherValidationResult,
  CreateOrderInputSchema,
  OrderDetailSchema,
  ShippingRateOptionSchema,
  VoucherSchema,
  VoucherValidationResultSchema,
} from "./schemas";
import {
  mapLiveOrder,
  mapLiveShippingRate,
  mapLiveVoucher,
} from "./liveMappers";
import { getStoredMockSession, isMockModeEnabled } from "./sessionService";
import { z } from "zod";

export const MOCK_ORDERS_STORAGE_KEY = "kofu.mock.orders.v1";
const MOCK_IDEMPOTENCY_STORAGE_KEY = "kofu.mock.idempotency.v1";

function requireShopperSession() {
  const session = getStoredMockSession();
  if (session.role === "GUEST" || !session.user) {
    throw new HttpClientError({
      message: "Silakan masuk terlebih dahulu untuk melanjutkan checkout.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  if (session.role === "ADMIN") {
    throw new HttpClientError({
      message: "Akun Admin tidak dapat melakukan transaksi belanja.",
      status: 403,
      code: "ADMIN_CANNOT_TRANSACT",
    });
  }
  return {
    role: session.role as "MEMBER" | "MEMBER_VIP",
    user: session.user,
  };
}

export function readMockOrdersStore(): OrderDetail[] {
  if (typeof window === "undefined") {
    return buildMockOrders();
  }
  try {
    const raw = window.localStorage.getItem(MOCK_ORDERS_STORAGE_KEY);
    if (!raw) {
      return buildMockOrders();
    }
    const parsed = z.array(OrderDetailSchema).safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return buildMockOrders();
    }
    return parsed.data;
  } catch {
    return buildMockOrders();
  }
}

export function writeMockOrdersStore(orders: OrderDetail[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      MOCK_ORDERS_STORAGE_KEY,
      JSON.stringify(orders),
    );
  } catch {
    // Ignore storage quota issues
  }
}

function readIdempotencyMap(): Record<string, string> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(MOCK_IDEMPOTENCY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null) return {};
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") map[k] = v;
    }
    return map;
  } catch {
    return {};
  }
}

function writeIdempotencyMap(map: Record<string, string>): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      MOCK_IDEMPOTENCY_STORAGE_KEY,
      JSON.stringify(map),
    );
  } catch {
    // Ignore storage quota issues
  }
}

function resolveZoneRates(provinceId: string): {
  baseJne: number;
  baseJnt: number;
  baseSicepat: number;
  etdOffset: number;
} {
  // Jabodetabek & Banten
  if (provinceId === "31" || provinceId === "36") {
    return { baseJne: 12_000, baseJnt: 11_000, baseSicepat: 10_000, etdOffset: 0 };
  }
  // Jawa Barat
  if (provinceId === "32") {
    return { baseJne: 14_000, baseJnt: 13_000, baseSicepat: 12_000, etdOffset: 0 };
  }
  // Jawa Tengah, DIY, Jawa Timur
  if (provinceId === "33" || provinceId === "34" || provinceId === "35") {
    return { baseJne: 19_000, baseJnt: 18_000, baseSicepat: 17_000, etdOffset: 1 };
  }
  // Bali & wilayah lainnya
  return { baseJne: 28_000, baseJnt: 27_000, baseSicepat: 26_000, etdOffset: 2 };
}

function computeVoucherDiscount(voucher: VoucherItem, subtotal: number): number {
  if (voucher.discount_type === "FIXED") {
    return Math.min(voucher.discount_value, subtotal);
  }
  const raw = Math.round((subtotal * voucher.discount_value) / 100);
  const capped =
    voucher.max_discount !== null ? Math.min(raw, voucher.max_discount) : raw;
  return Math.min(capped, subtotal);
}

function buildPaymentInstruction(params: {
  method: PaymentMethod;
  orderNumber: string;
  amount: number;
  expiresAt: string;
}): OrderPaymentInstruction {
  const digits = params.orderNumber.replace(/\D/g, "").slice(-4) || "0001";
  switch (params.method) {
    case "qris":
      return {
        provider: "midtrans",
        method: "qris",
        method_label: "QRIS",
        bank_name: null,
        va_number: null,
        bill_code: null,
        qris_payload: `00020101021226620014ID.CO.KOFU.WWW0118936009180000${digits}0208KFU${digits}5204569153033605406${params.amount}5802ID5909KOFU KIDS6007JAKARTA6304KOFU`,
        amount: params.amount,
        expires_at: params.expiresAt,
        paid_at: null,
      };
    case "bca_va":
      return {
        provider: "midtrans",
        method: "bca_va",
        method_label: "BCA Virtual Account",
        bank_name: "BCA",
        va_number: `390108123456${digits}`,
        bill_code: null,
        qris_payload: null,
        amount: params.amount,
        expires_at: params.expiresAt,
        paid_at: null,
      };
    case "bni_va":
      return {
        provider: "midtrans",
        method: "bni_va",
        method_label: "BNI Virtual Account",
        bank_name: "BNI",
        va_number: `988108123456${digits}`,
        bill_code: null,
        qris_payload: null,
        amount: params.amount,
        expires_at: params.expiresAt,
        paid_at: null,
      };
    case "bri_va":
      return {
        provider: "midtrans",
        method: "bri_va",
        method_label: "BRI Virtual Account",
        bank_name: "BRI",
        va_number: `262158123456${digits}`,
        bill_code: null,
        qris_payload: null,
        amount: params.amount,
        expires_at: params.expiresAt,
        paid_at: null,
      };
    case "mandiri_bill":
      return {
        provider: "midtrans",
        method: "mandiri_bill",
        method_label: "Mandiri Bill",
        bank_name: "Mandiri",
        va_number: `88908123456${digits}`,
        bill_code: "70012",
        qris_payload: null,
        amount: params.amount,
        expires_at: params.expiresAt,
        paid_at: null,
      };
  }
}

export const checkoutService = {
  async getShippingRates(
    addressId: string,
    options?: { simulateBadGateway?: boolean },
  ): Promise<ShippingRateOption[]> {
    if (isMockModeEnabled()) {
      requireShopperSession();

      if (options?.simulateBadGateway) {
        throw new HttpClientError({
          message:
            "Layanan cek ongkir sedang gangguan sementara. Silakan coba beberapa saat lagi atau hubungi Admin via WhatsApp.",
          status: 502,
          code: "SHIPPING_GATEWAY_UNAVAILABLE",
        });
      }

      const [addresses, cart] = await Promise.all([
        accountService.getAddresses(),
        cartService.getCart(),
      ]);
      const address = addresses.find((a) => a.id === addressId);
      if (!address) {
        throw new HttpClientError({
          message: "Alamat pengiriman tidak ditemukan.",
          status: 404,
          code: "ADDRESS_NOT_FOUND",
        });
      }

      const weightKg = Math.max(1, Math.ceil(cart.total_weight_grams / 1000));
      const zone = resolveZoneRates(address.province_id);

      const rates: ShippingRateOption[] = [
        {
          courier_code: "jne",
          courier_name: "JNE",
          courier_service: "REG",
          service_name: "JNE REG",
          description: "Layanan reguler terpercaya ke seluruh Indonesia.",
          cost: zone.baseJne * weightKg,
          etd_days: 2 + zone.etdOffset,
          etd_label: `${2 + zone.etdOffset}–${3 + zone.etdOffset} hari`,
        },
        {
          courier_code: "jnt",
          courier_name: "J&T",
          courier_service: "EZ",
          service_name: "J&T EZ",
          description: "Pengiriman reguler cepat termasuk akhir pekan.",
          cost: zone.baseJnt * weightKg,
          etd_days: 2 + zone.etdOffset,
          etd_label: `${2 + zone.etdOffset}–${3 + zone.etdOffset} hari`,
        },
        {
          courier_code: "sicepat",
          courier_name: "SiCepat",
          courier_service: "REG",
          service_name: "SiCepat REG",
          description: "Tarif hemat dengan layanan penjemputan harian.",
          cost: zone.baseSicepat * weightKg,
          etd_days: 3 + zone.etdOffset,
          etd_label: `${3 + zone.etdOffset}–${4 + zone.etdOffset} hari`,
        },
      ];
      return z.array(ShippingRateOptionSchema).parse(rates);
    }

    const response = await httpClient.post<unknown>("/shipping/rates", {
      address_id: addressId,
    });
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const list = Array.isArray(response.data)
      ? response.data
      : Array.isArray(raw.rates)
        ? raw.rates
        : [];
    return z.array(ShippingRateOptionSchema).parse(list.map(mapLiveShippingRate));
  },

  async getActiveVouchers(): Promise<VoucherItem[]> {
    if (isMockModeEnabled()) {
      const nowMs = Date.now();
      return buildMockVouchers().filter((voucher) => {
        if (!voucher.is_active) return false;
        const startMs = Date.parse(voucher.starts_at);
        const endMs = Date.parse(voucher.ends_at);
        return nowMs >= startMs && nowMs <= endMs;
      });
    }
    const response = await httpClient.get<unknown>("/vouchers/active");
    const list = Array.isArray(response.data) ? response.data : [];
    return z.array(VoucherSchema).parse(list.map(mapLiveVoucher));
  },

  async validateVoucher(code: string): Promise<VoucherValidationResult> {
    const normalizedCode = code.trim().toUpperCase();
    if (!normalizedCode) {
      throw new HttpClientError({
        message: "Masukkan kode voucher terlebih dahulu.",
        status: 422,
        code: "VOUCHER_CODE_REQUIRED",
      });
    }

    if (isMockModeEnabled()) {
      const { role } = requireShopperSession();
      const voucher = buildMockVouchers().find(
        (item) => item.code.toUpperCase() === normalizedCode,
      );
      if (!voucher) {
        throw new HttpClientError({
          message: `Kode voucher "${normalizedCode}" tidak ditemukan.`,
          status: 404,
          code: "VOUCHER_NOT_FOUND",
        });
      }

      const nowMs = Date.now();
      if (
        !voucher.is_active ||
        nowMs < Date.parse(voucher.starts_at) ||
        nowMs > Date.parse(voucher.ends_at)
      ) {
        throw new HttpClientError({
          message: `Masa berlaku voucher "${normalizedCode}" sudah berakhir atau tidak aktif.`,
          status: 409,
          code: "VOUCHER_EXPIRED",
        });
      }

      if (voucher.target_tier === "VIP_ONLY" && role !== "MEMBER_VIP") {
        throw new HttpClientError({
          message: `Voucher "${normalizedCode}" khusus untuk Member VIP.`,
          status: 403,
          code: "VOUCHER_VIP_ONLY",
        });
      }

      const cart = await cartService.getCart();
      if (cart.subtotal < voucher.min_order_amount) {
        throw new HttpClientError({
          message: `Belanja minimum untuk voucher "${normalizedCode}" belum terpenuhi (min. Rp ${voucher.min_order_amount.toLocaleString("id-ID")}).`,
          status: 409,
          code: "VOUCHER_MIN_ORDER_NOT_MET",
        });
      }

      const discountAmount = computeVoucherDiscount(voucher, cart.subtotal);
      return VoucherValidationResultSchema.parse({
        voucher,
        subtotal: cart.subtotal,
        discount_amount: discountAmount,
      });
    }

    const response = await httpClient.post<unknown>("/vouchers/validate", {
      code: normalizedCode,
    });
    const raw = (response.data ?? {}) as Record<string, unknown>;
    return VoucherValidationResultSchema.parse({
      voucher: mapLiveVoucher(raw.voucher),
      subtotal: typeof raw.subtotal === "number" ? raw.subtotal : 0,
      discount_amount:
        typeof raw.discount_amount === "number" ? raw.discount_amount : 0,
    });
  },

  async createOrder(
    payload: CreateOrderInput,
    idempotencyKey: string,
  ): Promise<OrderDetail> {
    const valid = CreateOrderInputSchema.safeParse(payload);
    if (!valid.success) {
      throw new HttpClientError({
        message: valid.error.issues[0]?.message ?? "Periksa kembali data checkout Anda.",
        status: 422,
        code: "VALIDATION_ERROR",
      });
    }

    if (isMockModeEnabled()) {
      const { role, user } = requireShopperSession();
      const idempKey = `${user.id}:${idempotencyKey}`;
      const idempMap = readIdempotencyMap();
      const existingOrderId = idempMap[idempKey];
      if (existingOrderId) {
        const existingOrder = readMockOrdersStore().find(
          (o) => o.id === existingOrderId && o.user_id === user.id,
        );
        if (existingOrder) {
          return existingOrder;
        }
      }

      const [cart, addresses] = await Promise.all([
        cartService.getCart(),
        accountService.getAddresses(),
      ]);
      if (cart.items.length === 0) {
        throw new HttpClientError({
          message: "Keranjang Anda masih kosong. Tambahkan produk terlebih dahulu.",
          status: 422,
          code: "CART_EMPTY",
        });
      }

      const address = addresses.find((a) => a.id === valid.data.address_id);
      if (!address) {
        throw new HttpClientError({
          message: "Alamat pengiriman tidak ditemukan.",
          status: 404,
          code: "ADDRESS_NOT_FOUND",
        });
      }

      // Validasi stok & fase rilis secara langsung terhadap produk terbaru
      const products = buildMockProducts();
      const stockDeltas: Array<{ variant_id: string; delta: number }> = [];
      let recalculatedSubtotal = 0;

      const orderItems = cart.items.map((item, idx) => {
        const product = products.find((p) => p.id === item.product_id);
        const variant = product?.variants.find((v) => v.id === item.variant_id);
        if (!product || !variant || !product.is_active || !variant.is_active) {
          throw new HttpClientError({
            message: `Produk ${item.product_name} sudah tidak tersedia.`,
            status: 409,
            code: "PRODUCT_UNAVAILABLE",
          });
        }
        if (product.release_phase === "COMING_SOON") {
          throw new HttpClientError({
            message: `${product.name} belum dibuka untuk pembelian.`,
            status: 403,
            code: "PRODUCT_NOT_RELEASED",
          });
        }
        if (
          product.release_phase === "VIP_EARLY_ACCESS" &&
          role !== "MEMBER_VIP"
        ) {
          throw new HttpClientError({
            message: `${product.name} sedang dalam fase Akses Awal khusus Member VIP.`,
            status: 403,
            code: "VIP_ACCESS_REQUIRED",
          });
        }
        if (variant.stock_qty < item.qty) {
          throw new HttpClientError({
            message: `Stok ${product.name} (${variant.size_label}) tidak mencukupi (sisa ${variant.stock_qty} pcs).`,
            status: 409,
            code: "OUT_OF_STOCK",
          });
        }

        const unitPrice =
          role === "MEMBER_VIP" ? variant.price_vip : variant.price_regular;
        const lineTotal = unitPrice * item.qty;
        recalculatedSubtotal += lineTotal;
        stockDeltas.push({ variant_id: variant.id, delta: -item.qty });

        return {
          id: `oi-${Date.now()}-${idx}`,
          product_id: product.id,
          product_slug: product.slug,
          variant_id: variant.id,
          product_name_snapshot: product.name,
          sku_snapshot: variant.sku,
          color_snapshot: variant.color_name,
          color_hex_snapshot: variant.color_hex,
          size_snapshot: variant.size_label,
          image_url_snapshot: product.image_url,
          unit_price: unitPrice,
          qty: item.qty,
          weight_grams: variant.weight_grams,
          line_total: lineTotal,
        };
      });

      const rates = await this.getShippingRates(address.id);
      const selectedRate = rates.find(
        (rate) =>
          rate.courier_code === valid.data.courier_code &&
          rate.courier_service === valid.data.courier_service,
      );
      if (!selectedRate) {
        throw new HttpClientError({
          message: "Layanan pengiriman tidak valid. Silakan pilih ulang kurir.",
          status: 422,
          code: "INVALID_SHIPPING_SERVICE",
        });
      }

      let discountAmount = 0;
      let voucherCodeSnapshot: string | null = null;
      if (valid.data.voucher_code && valid.data.voucher_code.trim().length > 0) {
        const voucherResult = await this.validateVoucher(valid.data.voucher_code);
        discountAmount = Math.min(
          voucherResult.discount_amount,
          recalculatedSubtotal,
        );
        voucherCodeSnapshot = voucherResult.voucher.code;
      }

      const expEligibleAmount = Math.max(0, recalculatedSubtotal - discountAmount);
      const grandTotal = expEligibleAmount + selectedRate.cost;
      const settings = readMockSettings();
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAtIso = new Date(
        nowMs + settings.order_expire_minutes * 60_000,
      ).toISOString();

      const existingOrders = readMockOrdersStore();
      const seqNum = String(53 + existingOrders.length).padStart(4, "0");
      const orderNumber = `#KFU-2026-${seqNum}`;
      const orderId = `ord-${nowMs}`;

      const createdOrder: OrderDetail = {
        id: orderId,
        order_number: orderNumber,
        user_id: user.id,
        status: "PENDING_PAYMENT",
        applied_tier: role,
        subtotal: recalculatedSubtotal,
        discount_amount: discountAmount,
        shipping_cost: selectedRate.cost,
        grand_total: grandTotal,
        exp_eligible_amount: expEligibleAmount,
        voucher_code_snapshot: voucherCodeSnapshot,
        notes: valid.data.notes?.trim() || null,
        shipping_address: {
          label: address.label,
          recipient_name: address.recipient_name,
          phone: address.phone,
          province_name: address.province_name,
          city_name: address.city_name,
          district_name: address.district_name,
          postal_code: address.postal_code,
          address_detail: address.address_detail,
        },
        courier_code: selectedRate.courier_code,
        courier_name: selectedRate.courier_name,
        courier_service: selectedRate.courier_service,
        tracking_number: null,
        estimated_delivery_days:
          selectedRate.etd_days || settings.default_estimated_delivery_days,
        expires_at: expiresAtIso,
        paid_at: null,
        shipped_at: null,
        auto_complete_at: null,
        is_auto_complete_held: false,
        hold_reason: null,
        completed_at: null,
        cancelled_at: null,
        cancel_reason: null,
        version: 1,
        created_at: nowIso,
        updated_at: nowIso,
        items: orderItems,
        payment: buildPaymentInstruction({
          method: valid.data.payment_method,
          orderNumber,
          amount: grandTotal,
          expiresAt: expiresAtIso,
        }),
      };

      // Potong stok, simpan order, simpan idempotency key, dan kosongkan keranjang
      adjustMockVariantStock(stockDeltas);
      writeMockOrdersStore([createdOrder, ...existingOrders]);
      idempMap[idempKey] = orderId;
      writeIdempotencyMap(idempMap);
      clearActiveMockCart();

      return createdOrder;
    }

    const response = await httpClient.post<unknown>("/orders", valid.data, {
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
    });
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },
};
