import { httpClient, HttpClientError } from "@/lib/httpClient";
import { addOrMergeMockCartItems } from "./cartService";
import {
  readMockOrdersStore,
  writeMockOrdersStore,
} from "./checkoutService";
import {
  adjustMockVariantStock,
  buildMockProducts,
  readMockSettings,
} from "./mockDb";
import { addMockNotification } from "./notificationService";
import {
  type CompleteOrderResult,
  type OrderDetail,
  type OrderGroup,
  type OrderListResponse,
  type ReorderAddedItem,
  type ReorderResult,
  type ReorderUnavailableItem,
  CompleteOrderResultSchema,
  OrderDetailSchema,
  OrderListResponseSchema,
  ReorderResultSchema,
} from "./schemas";
import { mapLiveOrder } from "./liveMappers";
import {
  emitSessionChange,
  getStoredMockSession,
  isMockModeEnabled,
  readMockUsers,
  writeMockUsers,
} from "./sessionService";

const SYNC_COOLDOWN_KEY = "kofu.mock.syncCooldown.v1";
const SYNC_COOLDOWN_MS = 15_000;

function requireShopperSession() {
  const session = getStoredMockSession();
  if (session.role === "GUEST" || !session.user) {
    throw new HttpClientError({
      message: "Silakan masuk terlebih dahulu untuk melihat pesanan Anda.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  if (session.role === "ADMIN") {
    throw new HttpClientError({
      message: "Akun Admin tidak memiliki riwayat pesanan belanja pelanggan.",
      status: 403,
      code: "ADMIN_CANNOT_TRANSACT",
    });
  }
  return {
    role: session.role as "MEMBER" | "MEMBER_VIP",
    user: session.user,
  };
}

function getGroupForStatus(status: OrderDetail["status"]): OrderGroup {
  if (status === "COMPLETED") return "completed";
  if (status === "CANCELLED" || status === "EXPIRED") return "failed";
  return "active";
}

function readCooldownMap(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SYNC_COOLDOWN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null) return {};
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeCooldownMap(map: Record<string, number>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SYNC_COOLDOWN_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage issues
  }
}

function autoExpirePendingOrders(orders: OrderDetail[]): OrderDetail[] {
  const nowMs = Date.now();
  let mutated = false;
  const stockRestores: Array<{ variant_id: string; delta: number }> = [];

  const updated = orders.map((order) => {
    if (
      order.status === "PENDING_PAYMENT" &&
      Date.parse(order.expires_at) <= nowMs
    ) {
      mutated = true;
      for (const item of order.items) {
        stockRestores.push({ variant_id: item.variant_id, delta: item.qty });
      }
      return {
        ...order,
        status: "EXPIRED" as const,
        cancel_reason: "Batas waktu pembayaran berakhir otomatis.",
        updated_at: new Date(nowMs).toISOString(),
        version: order.version + 1,
      };
    }
    return order;
  });

  if (mutated) {
    if (stockRestores.length > 0) {
      adjustMockVariantStock(stockRestores);
    }
    writeMockOrdersStore(updated);
  }
  return updated;
}

function findOwnedOrder(
  orders: OrderDetail[],
  id: string,
  userId: string,
): OrderDetail {
  const target = orders.find((item) => item.id === id);
  if (!target) {
    throw new HttpClientError({
      message: "Pesanan tidak ditemukan.",
      status: 404,
      code: "ORDER_NOT_FOUND",
    });
  }
  if (target.user_id !== userId) {
    throw new HttpClientError({
      message: "Anda tidak memiliki akses ke pesanan ini.",
      status: 403,
      code: "FORBIDDEN",
    });
  }
  return target;
}

export const orderService = {
  async getOrders(params: {
    group?: OrderGroup;
    page?: number;
    limit?: number;
  } = {}): Promise<OrderListResponse> {
    const group = params.group ?? "active";
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.max(1, Math.min(50, params.limit ?? 20));

    if (isMockModeEnabled()) {
      const { user } = requireShopperSession();
      const allOrders = autoExpirePendingOrders(readMockOrdersStore());
      const userOrders = allOrders
        .filter((order) => order.user_id === user.id)
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

      const counts = {
        active: userOrders.filter((o) => getGroupForStatus(o.status) === "active")
          .length,
        completed: userOrders.filter(
          (o) => getGroupForStatus(o.status) === "completed",
        ).length,
        failed: userOrders.filter((o) => getGroupForStatus(o.status) === "failed")
          .length,
      };

      const filtered = userOrders.filter(
        (order) => getGroupForStatus(order.status) === group,
      );
      const start = (page - 1) * limit;
      const sliced = filtered.slice(start, start + limit);

      return OrderListResponseSchema.parse({
        items: sliced,
        total: filtered.length,
        page,
        limit,
        counts,
      });
    }

    const query = new URLSearchParams({
      group,
      page: String(page),
      limit: String(limit),
    });
    const response = await httpClient.get<unknown>(`/orders?${query.toString()}`);
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const items = Array.isArray(raw.items) ? raw.items.map(mapLiveOrder) : [];
    const total = typeof raw.total_items === "number" ? raw.total_items : items.length;
    return OrderListResponseSchema.parse({
      items,
      total,
      page: typeof raw.page === "number" ? raw.page : page,
      limit: typeof raw.limit === "number" ? raw.limit : limit,
      counts: {
        active: group === "active" ? total : 0,
        completed: group === "completed" ? total : 0,
        failed: group === "failed" ? total : 0,
      },
    });
  },

  async getOrderById(id: string): Promise<OrderDetail> {
    if (isMockModeEnabled()) {
      const { user } = requireShopperSession();
      const orders = autoExpirePendingOrders(readMockOrdersStore());
      return findOwnedOrder(orders, id, user.id);
    }

    const response = await httpClient.get<unknown>(
      `/orders/${encodeURIComponent(id)}`,
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  async syncPayment(id: string): Promise<OrderDetail> {
    if (isMockModeEnabled()) {
      const { user } = requireShopperSession();
      const nowMs = Date.now();
      const cooldownMap = readCooldownMap();
      const lastSyncMs = cooldownMap[id] ?? 0;
      const elapsed = nowMs - lastSyncMs;

      if (elapsed < SYNC_COOLDOWN_MS) {
        const waitSeconds = Math.ceil((SYNC_COOLDOWN_MS - elapsed) / 1000);
        throw new HttpClientError({
          message: `Tunggu ${waitSeconds} detik sebelum mengecek status pembayaran lagi.`,
          status: 429,
          code: "SYNC_COOLDOWN",
        });
      }

      cooldownMap[id] = nowMs;
      writeCooldownMap(cooldownMap);

      const orders = autoExpirePendingOrders(readMockOrdersStore());
      return findOwnedOrder(orders, id, user.id);
    }

    const response = await httpClient.post<unknown>(
      `/orders/${encodeURIComponent(id)}/sync-payment`,
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  async simulateMockPaymentPaid(id: string): Promise<OrderDetail> {
    if (!isMockModeEnabled()) {
      const response = await httpClient.post<unknown>(
        `/orders/${encodeURIComponent(id)}/sync-payment`,
        { mock_action: "mark_paid" },
      );
      return OrderDetailSchema.parse(mapLiveOrder(response.data));
    }

    const { user, role } = requireShopperSession();
    const orders = autoExpirePendingOrders(readMockOrdersStore());
    const target = findOwnedOrder(orders, id, user.id);

    if (target.status !== "PENDING_PAYMENT") {
      throw new HttpClientError({
        message: "Pesanan ini tidak lagi berada dalam status menunggu pembayaran.",
        status: 409,
        code: "INVALID_STATE_TRANSITION",
      });
    }

    const nowIso = new Date().toISOString();
    const updatedOrder: OrderDetail = {
      ...target,
      status: "PAID",
      paid_at: nowIso,
      updated_at: nowIso,
      version: target.version + 1,
      payment: {
        ...target.payment,
        paid_at: nowIso,
      },
    };

    writeMockOrdersStore(
      orders.map((item) => (item.id === id ? updatedOrder : item)),
    );

    addMockNotification({
      role,
      user_id: user.id,
      type: "ORDER",
      title: `Pembayaran ${updatedOrder.order_number} Berhasil`,
      body: "Terima kasih, pembayaran Anda sudah kami terima dan pesanan segera disiapkan untuk pengiriman.",
      href: `/orders/${updatedOrder.id}`,
    });

    return updatedOrder;
  },

  async cancelOrder(id: string, reason?: string): Promise<OrderDetail> {
    if (isMockModeEnabled()) {
      const { user } = requireShopperSession();
      const orders = autoExpirePendingOrders(readMockOrdersStore());
      const target = findOwnedOrder(orders, id, user.id);

      if (target.status !== "PENDING_PAYMENT") {
        throw new HttpClientError({
          message: "Hanya pesanan yang belum dibayar yang dapat dibatalkan.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const nowIso = new Date().toISOString();
      const updatedOrder: OrderDetail = {
        ...target,
        status: "CANCELLED",
        cancelled_at: nowIso,
        cancel_reason:
          reason?.trim() || "Dibatalkan oleh pembeli sebelum pembayaran.",
        updated_at: nowIso,
        version: target.version + 1,
      };

      adjustMockVariantStock(
        target.items.map((item) => ({
          variant_id: item.variant_id,
          delta: item.qty,
        })),
      );
      writeMockOrdersStore(
        orders.map((item) => (item.id === id ? updatedOrder : item)),
      );

      return updatedOrder;
    }

    const response = await httpClient.post<unknown>(
      `/orders/${encodeURIComponent(id)}/cancel`,
      { reason: reason?.trim() || null },
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  async reorderOrder(id: string): Promise<ReorderResult> {
    if (isMockModeEnabled()) {
      const { user, role } = requireShopperSession();
      const orders = autoExpirePendingOrders(readMockOrdersStore());
      const target = findOwnedOrder(orders, id, user.id);

      if (target.status !== "CANCELLED" && target.status !== "EXPIRED") {
        throw new HttpClientError({
          message:
            "Ulangi transaksi hanya tersedia untuk pesanan yang dibatalkan atau kedaluwarsa.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const products = buildMockProducts();
      const addedItems: ReorderAddedItem[] = [];
      const unavailableItems: ReorderUnavailableItem[] = [];
      const toMerge: Array<{ variant_id: string; qty: number }> = [];

      for (const orderItem of target.items) {
        const product = products.find((p) => p.id === orderItem.product_id);
        const variant = product?.variants.find(
          (v) => v.id === orderItem.variant_id,
        );

        if (!product || !variant || !product.is_active || !variant.is_active) {
          unavailableItems.push({
            product_name: orderItem.product_name_snapshot,
            color_name: orderItem.color_snapshot,
            size_label: orderItem.size_snapshot,
            reason_code: "INACTIVE",
            reason_label: "Produk sudah tidak tersedia",
          });
          continue;
        }

        if (product.release_phase === "COMING_SOON") {
          unavailableItems.push({
            product_name: product.name,
            color_name: variant.color_name,
            size_label: variant.size_label,
            reason_code: "COMING_SOON",
            reason_label: "Produk belum dibuka kembali",
          });
          continue;
        }

        if (
          product.release_phase === "VIP_EARLY_ACCESS" &&
          role !== "MEMBER_VIP"
        ) {
          unavailableItems.push({
            product_name: product.name,
            color_name: variant.color_name,
            size_label: variant.size_label,
            reason_code: "VIP_ONLY",
            reason_label: "Terkunci untuk Akses Awal Member VIP",
          });
          continue;
        }

        if (variant.stock_qty <= 0) {
          unavailableItems.push({
            product_name: product.name,
            color_name: variant.color_name,
            size_label: variant.size_label,
            reason_code: "OUT_OF_STOCK",
            reason_label: "Stok varian sedang habis",
          });
          continue;
        }

        const clampedQty = Math.min(orderItem.qty, variant.stock_qty);
        toMerge.push({ variant_id: variant.id, qty: clampedQty });
        addedItems.push({
          variant_id: variant.id,
          product_name: product.name,
          color_name: variant.color_name,
          size_label: variant.size_label,
          qty: clampedQty,
          image_url: product.image_url,
        });
      }

      if (toMerge.length > 0) {
        addOrMergeMockCartItems(toMerge);
      }

      return ReorderResultSchema.parse({
        added_items: addedItems,
        unavailable_items: unavailableItems,
        total_added_qty: addedItems.reduce((sum, item) => sum + item.qty, 0),
      });
    }

    const response = await httpClient.post<unknown>(
      `/orders/${encodeURIComponent(id)}/reorder`,
    );
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const addedRaw = Array.isArray(raw.added_items) ? raw.added_items : [];
    const unavailRaw = Array.isArray(raw.unavailable_items)
      ? raw.unavailable_items
      : [];
    const addedItems: ReorderAddedItem[] = addedRaw.map((it) => {
      const r = (typeof it === "object" && it !== null ? it : {}) as Record<string, unknown>;
      return {
        variant_id: typeof r.variant_id === "string" ? r.variant_id : "",
        product_name: typeof r.product_name === "string" ? r.product_name : "",
        color_name: typeof r.color_name === "string" ? r.color_name : "-",
        size_label: typeof r.size === "string" ? r.size : "",
        qty: typeof r.added_qty === "number" ? r.added_qty : 1,
        image_url: "/images/prod-01-ruffle.png",
      };
    });
    const unavailableItems: ReorderUnavailableItem[] = unavailRaw.map((it) => {
      const r = (typeof it === "object" && it !== null ? it : {}) as Record<string, unknown>;
      return {
        product_name: typeof r.product_name === "string" ? r.product_name : "",
        color_name: "-",
        size_label: typeof r.size === "string" ? r.size : "",
        reason_code: "OUT_OF_STOCK",
        reason_label:
          typeof r.reason === "string" ? r.reason : "Varian tidak tersedia",
      };
    });
    return ReorderResultSchema.parse({
      added_items: addedItems,
      unavailable_items: unavailableItems,
      total_added_qty: addedItems.reduce((sum, x) => sum + x.qty, 0),
    });
  },

  async completeOrder(id: string): Promise<CompleteOrderResult> {
    if (isMockModeEnabled()) {
      const { user } = requireShopperSession();
      const orders = autoExpirePendingOrders(readMockOrdersStore());
      const target = findOwnedOrder(orders, id, user.id);

      if (target.status !== "SHIPPED") {
        throw new HttpClientError({
          message:
            "Konfirmasi diterima hanya dapat dilakukan untuk pesanan yang sedang dikirim.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const nowIso = new Date().toISOString();
      const updatedOrder: OrderDetail = {
        ...target,
        status: "COMPLETED",
        completed_at: nowIso,
        updated_at: nowIso,
        version: target.version + 1,
      };

      writeMockOrdersStore(
        orders.map((item) => (item.id === id ? updatedOrder : item)),
      );

      // Update EXP (lifetime_spend) & cek auto-upgrade VIP
      const users = readMockUsers();
      const userIdx = users.findIndex((item) => item.id === user.id);
      let newLifetimeSpend = user.lifetime_spend + updatedOrder.exp_eligible_amount;
      let upgradedToVip = false;
      let nextRole: "MEMBER" | "MEMBER_VIP" =
        user.role === "MEMBER_VIP" ? "MEMBER_VIP" : "MEMBER";

      if (userIdx >= 0) {
        const record = users[userIdx];
        if (record) {
          newLifetimeSpend =
            record.lifetime_spend + updatedOrder.exp_eligible_amount;
          if (
            record.role === "MEMBER" &&
            newLifetimeSpend >= readMockSettings().vip_threshold_amount
          ) {
            nextRole = "MEMBER_VIP";
            upgradedToVip = true;
          }
          const updatedUsers = [...users];
          updatedUsers[userIdx] = {
            ...record,
            role: nextRole,
            lifetime_spend: newLifetimeSpend,
          };
          writeMockUsers(updatedUsers);
          if (typeof window !== "undefined") {
            window.localStorage.setItem("kofu.mock.role.v1", nextRole);
          }
          emitSessionChange();
        }
      }

      if (upgradedToVip) {
        addMockNotification({
          role: "MEMBER_VIP",
          user_id: user.id,
          type: "VIP_UPGRADE",
          title: "Selamat! Anda Kini Resmi Member VIP",
          body: "Total belanja selesai Anda telah mencapai ambang VIP. Nikmati harga khusus VIP, akses awal 12 jam lebih cepat, dan voucher eksklusif VIP.",
          href: "/catalog?release_phase=VIP_EARLY_ACCESS",
        });
      } else {
        addMockNotification({
          role: nextRole,
          user_id: user.id,
          type: "ORDER",
          title: `Pesanan ${updatedOrder.order_number} Selesai`,
          body: `Terima kasih telah berbelanja di Kofu. +Rp ${updatedOrder.exp_eligible_amount.toLocaleString("id-ID")} EXP telah ditambahkan ke akun Anda.`,
          href: `/orders/${updatedOrder.id}`,
        });
      }

      return CompleteOrderResultSchema.parse({
        order: updatedOrder,
        exp_added: updatedOrder.exp_eligible_amount,
        new_lifetime_spend: newLifetimeSpend,
        upgraded_to_vip: upgradedToVip,
      });
    }

    const response = await httpClient.post<unknown>(
      `/orders/${encodeURIComponent(id)}/complete`,
    );
    emitSessionChange();
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const order = mapLiveOrder(raw.order ?? raw);
    return CompleteOrderResultSchema.parse({
      order,
      exp_added: order.exp_eligible_amount,
      new_lifetime_spend:
        typeof raw.lifetime_spend === "number" ? raw.lifetime_spend : 0,
      upgraded_to_vip: Boolean(raw.upgraded_to_vip),
    });
  },
};
