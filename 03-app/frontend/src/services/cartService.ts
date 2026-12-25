import { httpClient, HttpClientError } from "@/lib/httpClient";
import { buildMockProducts } from "./mockDb";
import {
  type CartItem,
  type CartMergeResult,
  type CartSummary,
  type UserRole,
  CartItemInputSchema,
  CartMergeResponseSchema,
  CartSummarySchema,
} from "./schemas";
import { mapLiveCart } from "./liveMappers";
import { getStoredMockSession, isMockModeEnabled } from "./sessionService";
import { z } from "zod";

const MOCK_CART_KEY_PREFIX = "kofu.mock.cart.";
const MOCK_GUEST_CART_STORAGE_KEY = "kofu.mock.cart.v1";
const CART_EVENT_NAME = "kofu:cart-change";

const StoredCartItemSchema = z.object({
  variant_id: z.string(),
  qty: z.number().int().min(1),
});
type StoredCartItem = z.infer<typeof StoredCartItemSchema>;

export interface CartMutationResult {
  cart: CartSummary;
  clamped_message?: string;
}

function getActiveCartStorageKey(): string {
  const session = getStoredMockSession();
  if (
    (session.role === "MEMBER" || session.role === "MEMBER_VIP") &&
    session.user
  ) {
    return `${MOCK_CART_KEY_PREFIX}user.${session.user.id}.v1`;
  }
  return MOCK_GUEST_CART_STORAGE_KEY;
}

function readStoredCartByKey(key: string): StoredCartItem[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = z.array(StoredCartItemSchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function writeStoredCartByKey(key: string, items: StoredCartItem[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore private mode storage errors
  }
  window.dispatchEvent(new CustomEvent(CART_EVENT_NAME));
}

function clearStoredCartByKey(key: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage issues
  }
}

export function clearActiveMockCart(): void {
  if (!isMockModeEnabled()) {
    return;
  }
  clearStoredCartByKey(getActiveCartStorageKey());
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CART_EVENT_NAME));
  }
}

export function addOrMergeMockCartItems(
  entries: Array<{ variant_id: string; qty: number }>,
): void {
  if (!isMockModeEnabled() || typeof window === "undefined") {
    return;
  }
  const current = readStoredCart();
  const map = new Map<string, number>();
  for (const item of current) {
    map.set(item.variant_id, item.qty);
  }
  for (const entry of entries) {
    const match = findVariantAndProduct(entry.variant_id);
    if (!match || match.variant.stock_qty <= 0) continue;
    const prev = map.get(entry.variant_id) ?? 0;
    const nextQty = Math.min(prev + entry.qty, match.variant.stock_qty);
    if (nextQty > 0) {
      map.set(entry.variant_id, nextQty);
    }
  }
  const nextArr: StoredCartItem[] = Array.from(map.entries()).map(
    ([variant_id, qty]) => ({ variant_id, qty }),
  );
  writeStoredCart(nextArr);
}

function readStoredCart(): StoredCartItem[] {
  return readStoredCartByKey(getActiveCartStorageKey());
}

function writeStoredCart(items: StoredCartItem[]): void {
  writeStoredCartByKey(getActiveCartStorageKey(), items);
}

function findVariantAndProduct(variantId: string) {
  const products = buildMockProducts();
  for (const product of products) {
    const variant = product.variants.find((v) => v.id === variantId);
    if (variant) {
      return { product, variant };
    }
  }
  return null;
}

function buildCartSummaryFromStored(
  role: UserRole,
  stored: StoredCartItem[],
): CartSummary {
  const products = buildMockProducts();
  const items: CartItem[] = [];

  for (const entry of stored) {
    for (const product of products) {
      const variant = product.variants.find((v) => v.id === entry.variant_id);
      if (!variant) continue;
      const unitPrice =
        role === "MEMBER_VIP" ? variant.price_vip : variant.price_regular;
      const clampedQty = Math.min(entry.qty, Math.max(variant.stock_qty, 0));
      if (clampedQty <= 0) continue;

      items.push({
        id: `ci-${variant.id}`,
        product_id: product.id,
        product_name: product.name,
        product_slug: product.slug,
        image_url: product.image_url,
        variant_id: variant.id,
        sku: variant.sku,
        color_name: variant.color_name,
        color_hex: variant.color_hex,
        size_label: variant.size_label,
        weight_grams: variant.weight_grams,
        price_regular: variant.price_regular,
        price_vip: variant.price_vip,
        unit_price: unitPrice,
        stock_qty: variant.stock_qty,
        qty: clampedQty,
        line_total: unitPrice * clampedQty,
      });
      break;
    }
  }

  return {
    items,
    total_qty: items.reduce((sum, item) => sum + item.qty, 0),
    subtotal: items.reduce((sum, item) => sum + item.line_total, 0),
    total_weight_grams: items.reduce(
      (sum, item) => sum + item.weight_grams * item.qty,
      0,
    ),
  };
}

export function subscribeCartChange(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key && event.key.startsWith(MOCK_CART_KEY_PREFIX)) {
      callback();
    }
  };
  window.addEventListener(CART_EVENT_NAME, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CART_EVENT_NAME, callback);
    window.removeEventListener("storage", onStorage);
  };
}

export const cartService = {
  getLocalGuestCart(): CartSummary {
    return buildCartSummaryFromStored("GUEST", readStoredCartByKey(MOCK_GUEST_CART_STORAGE_KEY));
  },

  async getCart(): Promise<CartSummary> {
    if (isMockModeEnabled()) {
      const { role } = getStoredMockSession();
      if (role === "ADMIN") {
        return { items: [], total_qty: 0, subtotal: 0, total_weight_grams: 0 };
      }
      return buildCartSummaryFromStored(role, readStoredCart());
    }

    const response = await httpClient.get<unknown>("/cart");
    return CartSummarySchema.parse(mapLiveCart(response.data));
  },

  async addItem(input: { variant_id: string; qty: number }): Promise<CartSummary> {
    const valid = CartItemInputSchema.parse(input);

    if (isMockModeEnabled()) {
      const { role } = getStoredMockSession();
      if (role === "ADMIN") {
        throw new HttpClientError({
          message: "Akun Admin tidak dapat menambahkan produk ke keranjang belanja.",
          status: 403,
          code: "ADMIN_CANNOT_TRANSACT",
        });
      }

      const match = findVariantAndProduct(valid.variant_id);
      if (!match) {
        throw new HttpClientError({
          message: "Varian produk tidak ditemukan.",
          status: 404,
          code: "VARIANT_NOT_FOUND",
        });
      }

      const { product: matchedProduct, variant: matchedVariant } = match;

      if (matchedProduct.release_phase === "COMING_SOON") {
        throw new HttpClientError({
          message: "Produk ini segera hadir dan belum dapat dimasukkan ke keranjang.",
          status: 403,
          code: "PRODUCT_NOT_RELEASED",
        });
      }

      if (
        matchedProduct.release_phase === "VIP_EARLY_ACCESS" &&
        role !== "MEMBER_VIP"
      ) {
        throw new HttpClientError({
          message: "Akses awal ini khusus Member VIP. Tunggu jadwal rilis umum dibuka.",
          status: 403,
          code: "VIP_ACCESS_REQUIRED",
        });
      }

      if (matchedVariant.stock_qty <= 0) {
        throw new HttpClientError({
          message: "Stok varian yang dipilih sudah habis.",
          status: 409,
          code: "OUT_OF_STOCK",
        });
      }

      const current = readStoredCart();
      const existing = current.find((i) => i.variant_id === valid.variant_id);
      const nextQty = (existing?.qty ?? 0) + valid.qty;

      if (nextQty > matchedVariant.stock_qty) {
        throw new HttpClientError({
          message: `Jumlah melebihi sisa stok tersedia (${matchedVariant.stock_qty} pcs).`,
          status: 409,
          code: "STOCK_EXCEEDED",
        });
      }

      const updated = existing
        ? current.map((i) =>
            i.variant_id === valid.variant_id ? { ...i, qty: nextQty } : i,
          )
        : [...current, { variant_id: valid.variant_id, qty: valid.qty }];

      writeStoredCart(updated);
      return buildCartSummaryFromStored(role, updated);
    }

    const response = await httpClient.post<unknown>("/cart/items", valid);
    return CartSummarySchema.parse(mapLiveCart(response.data));
  },

  async updateItemQty(
    variantId: string,
    qty: number,
  ): Promise<CartMutationResult> {
    const requestedQty = Math.max(1, Math.floor(qty));

    if (isMockModeEnabled()) {
      const { role } = getStoredMockSession();
      if (role === "ADMIN") {
        throw new HttpClientError({
          message: "Akun Admin tidak dapat mengubah keranjang belanja.",
          status: 403,
          code: "ADMIN_CANNOT_TRANSACT",
        });
      }

      const match = findVariantAndProduct(variantId);
      if (!match) {
        throw new HttpClientError({
          message: "Varian produk tidak ditemukan.",
          status: 404,
          code: "VARIANT_NOT_FOUND",
        });
      }

      const maxStock = match.variant.stock_qty;
      const current = readStoredCart();

      if (maxStock <= 0) {
        const filtered = current.filter((i) => i.variant_id !== variantId);
        writeStoredCart(filtered);
        return {
          cart: buildCartSummaryFromStored(role, filtered),
          clamped_message: `Stok ${match.product.name} (${match.variant.size_label}) telah habis dan dihapus dari keranjang.`,
        };
      }

      let finalQty = requestedQty;
      let clampedMessage: string | undefined;

      if (requestedQty > maxStock) {
        finalQty = maxStock;
        clampedMessage = `Jumlah ${match.product.name} disesuaikan ke sisa stok tersedia (${maxStock} pcs).`;
      }

      const updated = current.map((item) =>
        item.variant_id === variantId ? { ...item, qty: finalQty } : item,
      );
      writeStoredCart(updated);

      return {
        cart: buildCartSummaryFromStored(role, updated),
        clamped_message: clampedMessage,
      };
    }

    const response = await httpClient.patch<unknown>(
      `/cart/items/${encodeURIComponent(variantId)}`,
      { qty: requestedQty },
    );
    return { cart: CartSummarySchema.parse(mapLiveCart(response.data)) };
  },

  async removeItem(variantId: string): Promise<CartSummary> {
    if (isMockModeEnabled()) {
      const { role } = getStoredMockSession();
      if (role === "ADMIN") {
        throw new HttpClientError({
          message: "Akun Admin tidak dapat mengubah keranjang belanja.",
          status: 403,
          code: "ADMIN_CANNOT_TRANSACT",
        });
      }
      const updated = readStoredCart().filter(
        (item) => item.variant_id !== variantId,
      );
      writeStoredCart(updated);
      return buildCartSummaryFromStored(role, updated);
    }

    const response = await httpClient.delete<unknown>(
      `/cart/items/${encodeURIComponent(variantId)}`,
    );
    return CartSummarySchema.parse(mapLiveCart(response.data));
  },

  async mergeGuestCart(): Promise<CartMergeResult> {
    const guestItems = readStoredCartByKey(MOCK_GUEST_CART_STORAGE_KEY);

    if (isMockModeEnabled()) {
      const session = getStoredMockSession();
      if (session.role === "ADMIN" || session.role === "GUEST" || !session.user) {
        return {
          cart: { items: [], total_qty: 0, subtotal: 0, total_weight_grams: 0 },
          clamped_messages: [],
        };
      }

      const userCartKey = `${MOCK_CART_KEY_PREFIX}user.${session.user.id}.v1`;
      const memberItems = readStoredCartByKey(userCartKey);

      if (guestItems.length === 0) {
        return {
          cart: buildCartSummaryFromStored(session.role, memberItems),
          clamped_messages: [],
        };
      }

      const mergedMap = new Map<string, number>();
      for (const item of memberItems) {
        mergedMap.set(item.variant_id, item.qty);
      }

      const clampedMessages: string[] = [];
      for (const guestItem of guestItems) {
        const match = findVariantAndProduct(guestItem.variant_id);
        if (!match) continue;

        const { product, variant } = match;
        if (product.release_phase === "COMING_SOON") {
          clampedMessages.push(
            `${product.name} (${variant.size_label}) dilewati karena belum dirilis.`,
          );
          continue;
        }
        if (
          product.release_phase === "VIP_EARLY_ACCESS" &&
          session.role !== "MEMBER_VIP"
        ) {
          clampedMessages.push(
            `${product.name} (${variant.size_label}) dilewati karena akses awal khusus Member VIP.`,
          );
          continue;
        }
        if (variant.stock_qty <= 0) {
          clampedMessages.push(
            `Stok ${product.name} (${variant.size_label}) habis sehingga tidak digabungkan.`,
          );
          continue;
        }

        const existingQty = mergedMap.get(guestItem.variant_id) ?? 0;
        const combined = existingQty + guestItem.qty;
        if (combined > variant.stock_qty) {
          mergedMap.set(guestItem.variant_id, variant.stock_qty);
          clampedMessages.push(
            `Jumlah ${product.name} (${variant.size_label}) disesuaikan ke sisa stok (${variant.stock_qty} pcs).`,
          );
        } else {
          mergedMap.set(guestItem.variant_id, combined);
        }
      }

      const mergedArray: StoredCartItem[] = Array.from(mergedMap.entries()).map(
        ([variant_id, qty]) => ({ variant_id, qty }),
      );
      clearStoredCartByKey(MOCK_GUEST_CART_STORAGE_KEY);
      writeStoredCartByKey(userCartKey, mergedArray);

      return {
        cart: buildCartSummaryFromStored(session.role, mergedArray),
        clamped_messages: clampedMessages,
      };
    }

    if (guestItems.length === 0) {
      const cartRes = await httpClient.get<unknown>("/cart");
      return {
        cart: CartSummarySchema.parse(mapLiveCart(cartRes.data)),
        clamped_messages: [],
      };
    }
    const response = await httpClient.post<unknown>("/cart/merge", {
      items: guestItems,
    });
    clearStoredCartByKey(MOCK_GUEST_CART_STORAGE_KEY);
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const rawMessages = Array.isArray(raw.warnings) && raw.warnings.length > 0
      ? raw.warnings
      : Array.isArray(raw.clamped_messages)
        ? raw.clamped_messages
        : [];
    const clampedMessages = rawMessages.filter(
      (m): m is string => typeof m === "string",
    );
    return CartMergeResponseSchema.parse({
      cart: mapLiveCart(response.data),
      clamped_messages: clampedMessages,
    });
  },
};
