import { httpClient, HttpClientError } from "@/lib/httpClient";
import { normalizeWaNumber } from "@/lib/format";
import {
  readMockOrdersStore,
  writeMockOrdersStore,
} from "./checkoutService";
import {
  adjustMockVariantStock,
  appendMockAuditLog,
  buildMockProducts,
  buildMockVouchers,
  getTotalProductStock,
  readMockAuditLogs,
  readMockBanners,
  readMockCategories,
  readMockFaqs,
  readMockSettings,
  readMockSizeGuides,
  writeMockBanners,
  writeMockCategories,
  writeMockFaqs,
  writeMockSettings,
  writeMockSizeGuides,
  writeMockStoredProducts,
  writeMockVouchersStore,
} from "./mockDb";
import { addMockNotification } from "./notificationService";
import {
  type AdminCmsData,
  type AdminCustomerItem,
  type AdminDashboardSummary,
  type AdminProductInput,
  type AdminSettings,
  type AdminSettingsInput,
  type AdminVoucherInput,
  type AuditEntityType,
  type AuditLogItem,
  type Banner,
  type BannerInput,
  type Category,
  type CategoryInput,
  type FaqInput,
  type FaqItem,
  type LowStockVariantItem,
  type OrderDetail,
  type OrderStatus,
  type Product,
  type ReleasePhase,
  type SizeGuide,
  type SizeGuideInput,
  type Voucher,
  AdminCmsDataSchema,
  AdminCustomerItemSchema,
  AdminDashboardSummarySchema,
  AdminProductInputSchema,
  AdminSettingsInputSchema,
  AdminSettingsSchema,
  AdminVoucherInputSchema,
  AuditLogItemSchema,
  BannerInputSchema,
  BannerSchema,
  CategoryInputSchema,
  CategorySchema,
  FaqInputSchema,
  FaqItemSchema,
  OrderDetailSchema,
  ProductSchema,
  SizeGuideInputSchema,
  SizeGuideSchema,
  VoucherSchema,
  resolveReleasePhase,
} from "./schemas";
import {
  mapLiveAdminCustomer,
  mapLiveAdminDashboard,
  mapLiveAdminSettings,
  mapLiveAuditLog,
  mapLiveBanner,
  mapLiveCategory,
  mapLiveFaq,
  mapLiveOrder,
  mapLiveProduct,
  mapLiveSizeGuide,
  mapLiveVoucher,
} from "./liveMappers";
import {
  emitSessionChange,
  getStoredMockSession,
  isMockModeEnabled,
  readMockUsers,
  writeMockUsers,
} from "./sessionService";
import { z } from "zod";

const LOW_STOCK_THRESHOLD = 5;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

function requireAdminSession() {
  const session = getStoredMockSession();
  if (session.role === "GUEST" || !session.user) {
    throw new HttpClientError({
      message: "Silakan masuk menggunakan akun Admin terlebih dahulu.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  if (session.role !== "ADMIN") {
    throw new HttpClientError({
      message: "Akses ditolak. Halaman ini khusus pengelola Admin Kofu.",
      status: 403,
      code: "ADMIN_ROLE_REQUIRED",
    });
  }
  return session.user;
}

function parseOrThrow422<S extends z.ZodTypeAny>(
  schema: S,
  raw: unknown,
): z.output<S> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new HttpClientError({
      message:
        result.error.issues[0]?.message ?? "Periksa kembali isian formulir Anda.",
      status: 422,
      code: "VALIDATION_ERROR",
      errors: result.error.issues.map((issue) => ({
        field: issue.path.join(".") || null,
        code: "VALIDATION_ERROR",
        message: issue.message,
      })),
    });
  }
  return result.data as z.output<S>;
}

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface AdminProductFilters {
  q?: string;
  category_id?: string;
  release_phase?: ReleasePhase | "ALL";
  status?: "ALL" | "ACTIVE" | "INACTIVE";
}

export interface AdminOrderFilters {
  q?: string;
  status?: OrderStatus | "ALL" | "HELD";
}

export interface AdminVoucherFilters {
  q?: string;
  tab?: "ALL" | "ALL_MEMBERS" | "VIP_ONLY" | "ACTIVE" | "EXPIRED";
}

export interface AdminCustomerFilters {
  q?: string;
  role?: "ALL" | "MEMBER" | "MEMBER_VIP";
  opt_in?: "ALL" | "OPT_IN" | "OPT_OUT";
}

export const adminService = {
  async getDashboardSummary(): Promise<AdminDashboardSummary> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      const orders = readMockOrdersStore().sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
      );
      const users = readMockUsers().filter((u) => u.role !== "ADMIN");
      const products = buildMockProducts(Date.now(), { includeInactive: true });
      const settings = readMockSettings();

      const todayStartMs = new Date().setHours(0, 0, 0, 0);
      const todayRevenue = orders
        .filter((o) => {
          const isCounted =
            o.status === "PAID" ||
            o.status === "PROCESSED" ||
            o.status === "SHIPPED" ||
            o.status === "COMPLETED";
          if (!isCounted) return false;
          const refMs = Date.parse(o.paid_at ?? o.created_at);
          return refMs >= todayStartMs;
        })
        .reduce((sum, o) => sum + o.grand_total, 0);

      // Include recent paid/processed orders revenue fallback for lively demo KPI
      const activePaidRevenue =
        todayRevenue > 0
          ? todayRevenue
          : orders
              .filter(
                (o) =>
                  o.status === "PAID" ||
                  o.status === "PROCESSED" ||
                  o.status === "SHIPPED",
              )
              .reduce((sum, o) => sum + o.grand_total, 0);

      const ordersToProcess = orders.filter(
        (o) => o.status === "PAID" || o.status === "PROCESSED",
      ).length;
      const totalVipMembers = users.filter(
        (u) => u.role === "MEMBER_VIP" && u.status === "ACTIVE",
      ).length;
      const waOptInCount = users.filter(
        (u) => u.status === "ACTIVE" && u.wa_promo_opt_in,
      ).length;

      const lowStockVariants: LowStockVariantItem[] = [];
      for (const product of products) {
        if (!product.is_active) continue;
        for (const variant of product.variants) {
          if (!variant.is_active) continue;
          if (variant.stock_qty <= LOW_STOCK_THRESHOLD) {
            lowStockVariants.push({
              product_id: product.id,
              product_name: product.name,
              variant_id: variant.id,
              sku: variant.sku,
              color_name: variant.color_name,
              size_label: variant.size_label,
              stock_qty: variant.stock_qty,
            });
          }
        }
      }
      lowStockVariants.sort((a, b) => a.stock_qty - b.stock_qty);

      return AdminDashboardSummarySchema.parse({
        today_revenue: activePaidRevenue,
        orders_to_process: ordersToProcess,
        total_vip_members: totalVipMembers,
        low_stock_sku_count: lowStockVariants.length,
        recent_orders: orders.slice(0, 6),
        low_stock_variants: lowStockVariants.slice(0, 8),
        wa_opt_in_count: waOptInCount,
        vip_threshold_amount: settings.vip_threshold_amount,
      });
    }

    const [response, settingsRes] = await Promise.all([
      httpClient.get<unknown>("/admin/dashboard"),
      httpClient.get<unknown>("/admin/settings"),
    ]);
    const settings = mapLiveAdminSettings(settingsRes.data);
    return AdminDashboardSummarySchema.parse(
      mapLiveAdminDashboard(response.data, settings.vip_threshold_amount),
    );
  },

  // ==================== Products & Drops ====================

  async getAdminProducts(filters: AdminProductFilters = {}): Promise<Product[]> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      let list = buildMockProducts(Date.now(), { includeInactive: true });

      if (filters.q && filters.q.trim().length > 0) {
        const needle = filters.q.trim().toLowerCase();
        list = list.filter(
          (p) =>
            p.name.toLowerCase().includes(needle) ||
            p.category_name.toLowerCase().includes(needle) ||
            p.variants.some((v) => v.sku.toLowerCase().includes(needle)),
        );
      }

      if (filters.category_id && filters.category_id !== "ALL") {
        list = list.filter((p) => p.category_id === filters.category_id);
      }

      if (filters.release_phase && filters.release_phase !== "ALL") {
        list = list.filter((p) => p.release_phase === filters.release_phase);
      }

      if (filters.status === "ACTIVE") {
        list = list.filter((p) => p.is_active);
      } else if (filters.status === "INACTIVE") {
        list = list.filter((p) => !p.is_active);
      }

      return list;
    }

    const search = new URLSearchParams();
    if (filters.q) search.set("q", filters.q);
    if (filters.category_id && filters.category_id !== "ALL") {
      search.set("category_id", filters.category_id);
    }
    const response = await httpClient.get<unknown>(
      `/admin/products?${search.toString()}`,
    );
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const list = Array.isArray(response.data)
      ? response.data
      : Array.isArray(raw.items)
        ? raw.items
        : [];
    return z.array(ProductSchema).parse(list.map(mapLiveProduct));
  },

  async getAdminProductById(id: string): Promise<Product> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      const found = buildMockProducts(Date.now(), {
        includeInactive: true,
      }).find((p) => p.id === id);
      if (!found) {
        throw new HttpClientError({
          message: "Produk tidak ditemukan.",
          status: 404,
          code: "PRODUCT_NOT_FOUND",
        });
      }
      return found;
    }

    const response = await httpClient.get<unknown>(
      `/admin/products/${encodeURIComponent(id)}`,
    );
    return ProductSchema.parse(mapLiveProduct(response.data));
  },

  async saveAdminProduct(input: AdminProductInput): Promise<Product> {
    const valid = parseOrThrow422(AdminProductInputSchema, input);

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const all = buildMockProducts(Date.now(), { includeInactive: true });
      const categories = readMockCategories();
      const category = categories.find((c) => c.id === valid.category_id);
      if (!category) {
        throw new HttpClientError({
          message: "Kategori produk tidak ditemukan.",
          status: 422,
          code: "INVALID_CATEGORY",
        });
      }

      // Check unique SKU across products (and inside the same submission)
      const incomingSkus = new Set<string>();
      for (const v of valid.variants) {
        const key = v.sku.trim().toUpperCase();
        if (incomingSkus.has(key)) {
          throw new HttpClientError({
            message: `Kode varian "${key}" duplikat di dalam formulir ini.`,
            status: 409,
            code: "DUPLICATE_SKU",
          });
        }
        incomingSkus.add(key);
      }

      for (const product of all) {
        if (valid.id && product.id === valid.id) continue;
        for (const variant of product.variants) {
          if (incomingSkus.has(variant.sku.trim().toUpperCase())) {
            throw new HttpClientError({
              message: `Kode varian "${variant.sku}" sudah digunakan oleh produk ${product.name}.`,
              status: 409,
              code: "DUPLICATE_SKU",
            });
          }
        }
      }

      const vipReleaseAt = valid.is_scheduled
        ? valid.vip_release_at || null
        : null;
      const publicReleaseAt = valid.is_scheduled
        ? valid.public_release_at || null
        : null;

      const productId = valid.id || `prd-${Date.now()}`;
      const existing = valid.id ? all.find((p) => p.id === valid.id) : null;
      const slug =
        existing?.slug || `${slugify(valid.name)}-${String(Date.now()).slice(-4)}`;

      const normalizedGallery = Array.from(
        new Set(
          [valid.image_url, ...valid.gallery_urls]
            .map((u) => u.trim())
            .filter(Boolean),
        ),
      ).slice(0, 5);
      if (normalizedGallery.length < 1) {
        throw new HttpClientError({
          message: "Minimal 1 foto produk wajib diunggah.",
          status: 422,
          code: "VALIDATION_ERROR",
        });
      }

      const savedProduct: Product = {
        id: productId,
        category_id: category.id,
        category_name: category.name,
        size_guide_id: valid.size_guide_id,
        name: valid.name,
        slug,
        description: valid.description,
        image_url: normalizedGallery[0] ?? valid.image_url,
        gallery_urls: normalizedGallery,
        images: normalizedGallery.map((url, idx) => ({
          id: `${productId}-img-${idx}`,
          image_url: url,
          alt_text:
            idx === 0
              ? "Tampak Depan — Siluet & Potongan"
              : idx === 1
                ? "Detail Bahan & Tekstur Kain"
                : `Detail Foto ${idx + 1}`,
          sort_order: idx,
          is_primary: idx === 0,
        })),
        colors: Array.from(
          new Map(
            valid.variants.map((v) => [
              v.color_name.trim().toLowerCase(),
              { name: v.color_name.trim(), hex: v.color_hex },
            ]),
          ).values(),
        ),
        vip_release_at: vipReleaseAt,
        public_release_at: publicReleaseAt,
        release_phase: resolveReleasePhase(vipReleaseAt, publicReleaseAt),
        tag: valid.tag,
        is_featured_drop: valid.is_featured_drop,
        is_bestseller: valid.is_bestseller,
        is_clearance: valid.is_clearance,
        is_active: valid.is_active,
        variants: valid.variants.map((v, idx) => ({
          id: v.id || `${productId}-v-${idx}-${Date.now()}`,
          sku: v.sku.trim().toUpperCase(),
          color_name: v.color_name,
          color_hex: v.color_hex,
          size_label: v.size_label,
          weight_grams: v.weight_grams,
          price_regular: v.price_regular,
          price_vip: v.price_vip,
          stock_qty: v.stock_qty,
          is_active: v.is_active,
        })),
      };

      const nextList = existing
        ? all.map((p) => (p.id === savedProduct.id ? savedProduct : p))
        : [savedProduct, ...all];
      writeMockStoredProducts(nextList);

      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: existing ? "UPDATE_PRODUCT" : "CREATE_PRODUCT",
        entity_type: "PRODUCT",
        entity_id: savedProduct.id,
        summary: `${existing ? "Memperbarui" : "Menambahkan"} produk "${savedProduct.name}" (${savedProduct.variants.length} varian, total stok ${getTotalProductStock(savedProduct)} pcs).`,
      });

      return savedProduct;
    }

    const normalizedImages = Array.from(
      new Set(
        [valid.image_url, ...valid.gallery_urls]
          .map((u) => u.trim())
          .filter(Boolean),
      ),
    );
    if (normalizedImages.length < 1 || normalizedImages.length > 5) {
      throw new HttpClientError({
        message: "Jumlah foto produk harus antara 1 sampai 5 foto.",
        status: 422,
        code: "VALIDATION_ERROR",
      });
    }

    const livePayload = {
      category_id: valid.category_id,
      size_guide_id: valid.size_guide_id || null,
      name: valid.name,
      slug: `${slugify(valid.name)}-${String(Date.now()).slice(-4)}`,
      description: valid.description,
      tag: valid.tag,
      vip_release_at: valid.is_scheduled ? valid.vip_release_at || null : null,
      public_release_at: valid.is_scheduled
        ? valid.public_release_at || null
        : null,
      is_featured: valid.is_featured_drop,
      is_bestseller: valid.is_bestseller,
      is_clearance: valid.is_clearance,
      is_active: valid.is_active,
      images: normalizedImages.map((url, idx) => ({
        url,
        image_url: url,
        alt_text: valid.name,
        sort_order: idx,
        is_primary: idx === 0,
      })),
      variants: valid.variants.map((v) => ({
        id: v.id || undefined,
        sku: v.sku.trim().toUpperCase(),
        color_name: v.color_name,
        color_hex: v.color_hex,
        size_label: v.size_label,
        weight_grams: v.weight_grams,
        price_regular: v.price_regular,
        price_vip: v.price_vip,
        stock_qty: v.stock_qty,
        is_active: v.is_active,
      })),
    };
    const response = valid.id
      ? await httpClient.patch<unknown>(
          `/admin/products/${encodeURIComponent(valid.id)}`,
          livePayload,
        )
      : await httpClient.post<unknown>("/admin/products", livePayload);
    return ProductSchema.parse(mapLiveProduct(response.data));
  },

  async toggleProductActive(id: string): Promise<Product> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const all = buildMockProducts(Date.now(), { includeInactive: true });
      const target = all.find((p) => p.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Produk tidak ditemukan.",
          status: 404,
          code: "PRODUCT_NOT_FOUND",
        });
      }
      const updated: Product = { ...target, is_active: !target.is_active };
      writeMockStoredProducts(all.map((p) => (p.id === id ? updated : p)));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "TOGGLE_PRODUCT_ACTIVE",
        entity_type: "PRODUCT",
        entity_id: updated.id,
        summary: `${updated.is_active ? "Mengaktifkan" : "Mengarsipkan"} produk "${updated.name}".`,
      });
      return updated;
    }

    const response = await httpClient.delete<unknown>(
      `/admin/products/${encodeURIComponent(id)}`,
    );
    return ProductSchema.parse(mapLiveProduct(response.data));
  },

  async uploadMockProductImage(file: File): Promise<string> {
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      throw new HttpClientError({
        message: "Format gambar harus JPG, PNG, atau WebP.",
        status: 422,
        code: "INVALID_FILE_TYPE",
      });
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new HttpClientError({
        message: "Ukuran gambar maksimal 5 MB.",
        status: 422,
        code: "FILE_TOO_LARGE",
      });
    }

    if (isMockModeEnabled()) {
      requireAdminSession();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") {
            resolve(reader.result);
          } else {
            resolve("/images/prod-01-ruffle.png");
          }
        };
        reader.onerror = () =>
          reject(
            new HttpClientError({
              message: "Gagal membaca berkas gambar.",
              status: 502,
              code: "UPLOAD_FAILED",
            }),
          );
        reader.readAsDataURL(file);
      });
    }

    const formData = new FormData();
    formData.append("file", file);
    const response = await httpClient.post<unknown>(
      "/admin/uploads/image",
      formData,
    );
    const data = response.data as { url?: string } | null;
    if (!data?.url) {
      throw new HttpClientError({
        message: "Gagal mengunggah gambar produk.",
        status: 502,
        code: "UPLOAD_FAILED",
      });
    }
    return data.url;
  },

  // ==================== Orders ====================

  async getAdminOrders(filters: AdminOrderFilters = {}): Promise<OrderDetail[]> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      let list = readMockOrdersStore().sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
      );

      if (filters.status === "HELD") {
        list = list.filter((o) => o.is_auto_complete_held);
      } else if (filters.status && filters.status !== "ALL") {
        list = list.filter((o) => o.status === filters.status);
      }

      if (filters.q && filters.q.trim().length > 0) {
        const rawNeedle = filters.q.trim().toLowerCase();
        const normalizedDigits = normalizeWaNumber(filters.q);
        list = list.filter(
          (o) =>
            o.order_number.toLowerCase().includes(rawNeedle) ||
            o.shipping_address.recipient_name.toLowerCase().includes(rawNeedle) ||
            o.shipping_address.phone.includes(rawNeedle) ||
            (normalizedDigits.length >= 6 &&
              o.shipping_address.phone.includes(normalizedDigits)),
        );
      }

      return list;
    }

    const search = new URLSearchParams();
    if (filters.q) search.set("q", filters.q);
    if (filters.status && filters.status !== "ALL") {
      search.set("status", filters.status);
    }
    const response = await httpClient.get<unknown>(
      `/admin/orders?${search.toString()}`,
    );
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const list = Array.isArray(response.data)
      ? response.data
      : Array.isArray(raw.items)
        ? raw.items
        : [];
    return z.array(OrderDetailSchema).parse(list.map(mapLiveOrder));
  },

  async processOrder(id: string, version: number): Promise<OrderDetail> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const orders = readMockOrdersStore();
      const target = orders.find((o) => o.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Pesanan tidak ditemukan.",
          status: 404,
          code: "ORDER_NOT_FOUND",
        });
      }
      if (target.version !== version) {
        throw new HttpClientError({
          message:
            "Data pesanan telah berubah di tab lain. Muat ulang pesanan sebelum menyimpan.",
          status: 409,
          code: "VERSION_CONFLICT",
        });
      }
      if (target.status !== "PAID") {
        throw new HttpClientError({
          message: "Hanya pesanan berstatus Dibayar yang dapat diproses.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const updated: OrderDetail = {
        ...target,
        status: "PROCESSED",
        updated_at: new Date().toISOString(),
        version: target.version + 1,
      };
      writeMockOrdersStore(orders.map((o) => (o.id === id ? updated : o)));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "PROCESS_ORDER",
        entity_type: "ORDER",
        entity_id: updated.order_number,
        summary: "Mengubah status pesanan dari Dibayar menjadi Sedang Dikemas.",
      });
      return updated;
    }

    const response = await httpClient.patch<unknown>(
      `/admin/orders/${encodeURIComponent(id)}/process`,
      { version },
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  async shipOrder(
    id: string,
    payload: {
      version: number;
      courier_code: string;
      courier_service: string;
      tracking_number: string;
    },
  ): Promise<OrderDetail> {
    const cleanResi = payload.tracking_number.trim();
    if (cleanResi.length < 4) {
      throw new HttpClientError({
        message: "Nomor resi wajib diisi (minimal 4 karakter).",
        status: 422,
        code: "TRACKING_REQUIRED",
      });
    }

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const orders = readMockOrdersStore();
      const target = orders.find((o) => o.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Pesanan tidak ditemukan.",
          status: 404,
          code: "ORDER_NOT_FOUND",
        });
      }
      if (target.version !== payload.version) {
        throw new HttpClientError({
          message:
            "Data pesanan sudah diperbarui di tempat lain. Muat ulang sebelum mengirim.",
          status: 409,
          code: "VERSION_CONFLICT",
        });
      }
      if (target.status !== "PROCESSED" && target.status !== "PAID") {
        throw new HttpClientError({
          message: "Pesanan harus berstatus Dibayar atau Sedang Dikemas untuk dikirim.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const settings = readMockSettings();
      const nowMs = Date.now();
      const shippedAtIso = new Date(nowMs).toISOString();
      const etdDays = settings.default_estimated_delivery_days;
      const autoCompleteAtIso = new Date(
        nowMs + etdDays * DAY_MS + settings.auto_complete_grace_hours * HOUR_MS,
      ).toISOString();

      const courierNameMap: Record<string, string> = {
        jne: "JNE",
        jnt: "J&T",
        sicepat: "SiCepat",
      };
      const courierCode = payload.courier_code.toLowerCase();
      const courierName =
        courierNameMap[courierCode] ?? payload.courier_code.toUpperCase();

      const updated: OrderDetail = {
        ...target,
        status: "SHIPPED",
        courier_code: courierCode,
        courier_name: courierName,
        courier_service: payload.courier_service.trim().toUpperCase(),
        tracking_number: cleanResi,
        estimated_delivery_days: etdDays,
        shipped_at: shippedAtIso,
        auto_complete_at: autoCompleteAtIso,
        updated_at: shippedAtIso,
        version: target.version + 1,
      };
      writeMockOrdersStore(orders.map((o) => (o.id === id ? updated : o)));

      addMockNotification({
        role: updated.applied_tier,
        user_id: updated.user_id,
        type: "ORDER",
        title: `Pesanan ${updated.order_number} Sedang Dikirim`,
        body: `Paket Anda telah diserahkan ke ${courierName} ${updated.courier_service} dengan nomor resi ${cleanResi}.`,
        href: `/orders/${updated.id}`,
      });

      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "SHIP_ORDER",
        entity_type: "ORDER",
        entity_id: updated.order_number,
        summary: `Mengirim pesanan via ${courierName} ${updated.courier_service} dengan resi ${cleanResi}.`,
      });
      return updated;
    }

    const response = await httpClient.patch<unknown>(
      `/admin/orders/${encodeURIComponent(id)}/ship`,
      payload,
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  async toggleOrderHold(
    id: string,
    payload: { version: number; is_held: boolean; reason?: string },
  ): Promise<OrderDetail> {
    if (payload.is_held && (!payload.reason || payload.reason.trim().length < 4)) {
      throw new HttpClientError({
        message: "Alasan menahan selesai otomatis wajib diisi.",
        status: 422,
        code: "HOLD_REASON_REQUIRED",
      });
    }

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const orders = readMockOrdersStore();
      const target = orders.find((o) => o.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Pesanan tidak ditemukan.",
          status: 404,
          code: "ORDER_NOT_FOUND",
        });
      }
      if (target.version !== payload.version) {
        throw new HttpClientError({
          message:
            "Data pesanan sudah diperbarui di tempat lain. Muat ulang sebelum mengubah status tahan.",
          status: 409,
          code: "VERSION_CONFLICT",
        });
      }
      if (target.status !== "SHIPPED") {
        throw new HttpClientError({
          message: "Status tahan hanya berlaku untuk pesanan Sedang Dikirim.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const updated: OrderDetail = {
        ...target,
        is_auto_complete_held: payload.is_held,
        hold_reason: payload.is_held ? payload.reason?.trim() || null : null,
        updated_at: new Date().toISOString(),
        version: target.version + 1,
      };
      writeMockOrdersStore(orders.map((o) => (o.id === id ? updated : o)));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: payload.is_held ? "HOLD_AUTO_COMPLETE" : "RELEASE_AUTO_COMPLETE",
        entity_type: "ORDER",
        entity_id: updated.order_number,
        summary: payload.is_held
          ? "Menahan penyelesaian otomatis pesanan."
          : "Melepas penahanan penyelesaian otomatis pesanan.",
        reason: payload.reason?.trim() || null,
      });
      return updated;
    }

    const response = await httpClient.patch<unknown>(
      `/admin/orders/${encodeURIComponent(id)}/hold`,
      {
        version: payload.version,
        is_auto_complete_held: payload.is_held,
        reason: payload.reason ?? "",
      },
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  async completeAdminOrder(id: string, version: number): Promise<OrderDetail> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const orders = readMockOrdersStore();
      const target = orders.find((o) => o.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Pesanan tidak ditemukan.",
          status: 404,
          code: "ORDER_NOT_FOUND",
        });
      }
      if (target.version !== version) {
        throw new HttpClientError({
          message:
            "Data pesanan sudah berubah di tab lain. Muat ulang sebelum menyelesaikan.",
          status: 409,
          code: "VERSION_CONFLICT",
        });
      }
      if (target.status !== "SHIPPED") {
        throw new HttpClientError({
          message: "Hanya pesanan berstatus Dikirim yang dapat diselesaikan.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const nowIso = new Date().toISOString();
      const updated: OrderDetail = {
        ...target,
        status: "COMPLETED",
        is_auto_complete_held: false,
        completed_at: nowIso,
        updated_at: nowIso,
        version: target.version + 1,
      };
      writeMockOrdersStore(orders.map((o) => (o.id === id ? updated : o)));

      // Add EXP & auto-upgrade customer if threshold reached
      const users = readMockUsers();
      const userIdx = users.findIndex((u) => u.id === target.user_id);
      const settings = readMockSettings();
      let upgradedToVip = false;
      if (userIdx >= 0) {
        const record = users[userIdx];
        if (record) {
          const newSpend = record.lifetime_spend + updated.exp_eligible_amount;
          let nextRole = record.role;
          if (
            record.role === "MEMBER" &&
            newSpend >= settings.vip_threshold_amount
          ) {
            nextRole = "MEMBER_VIP";
            upgradedToVip = true;
          }
          const nextUsers = [...users];
          nextUsers[userIdx] = {
            ...record,
            role: nextRole,
            lifetime_spend: newSpend,
          };
          writeMockUsers(nextUsers);
          emitSessionChange();
          addMockNotification({
            role: nextRole === "MEMBER_VIP" ? "MEMBER_VIP" : "MEMBER",
            user_id: record.id,
            type: upgradedToVip ? "VIP_UPGRADE" : "ORDER",
            title: upgradedToVip
              ? "Selamat! Anda Kini Resmi Member VIP"
              : `Pesanan ${updated.order_number} Selesai`,
            body: upgradedToVip
              ? "Total belanja selesai Anda telah mencapai ambang Member VIP. Nikmati harga khusus dan akses awal rilis baru."
              : `Pesanan telah diselesaikan. +Rp ${updated.exp_eligible_amount.toLocaleString("id-ID")} EXP tercatat di akun Anda.`,
            href: upgradedToVip
              ? "/catalog?release_phase=VIP_EARLY_ACCESS"
              : `/orders/${updated.id}`,
          });
        }
      }

      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "COMPLETE_ORDER",
        entity_type: "ORDER",
        entity_id: updated.order_number,
        summary: `Menyelesaikan pesanan manual (+Rp ${updated.exp_eligible_amount.toLocaleString("id-ID")} EXP${upgradedToVip ? ", auto-upgrade ke Member VIP" : ""}).`,
      });
      return updated;
    }

    const response = await httpClient.patch<unknown>(
      `/admin/orders/${encodeURIComponent(id)}/complete`,
      { version },
    );
    const raw = (response.data ?? {}) as Record<string, unknown>;
    return OrderDetailSchema.parse(mapLiveOrder(raw.order ?? raw));
  },

  async cancelAdminOrder(
    id: string,
    payload: { version: number; reason: string },
  ): Promise<OrderDetail> {
    if (!payload.reason || payload.reason.trim().length < 4) {
      throw new HttpClientError({
        message: "Alasan pembatalan wajib diisi.",
        status: 422,
        code: "CANCEL_REASON_REQUIRED",
      });
    }

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const orders = readMockOrdersStore();
      const target = orders.find((o) => o.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Pesanan tidak ditemukan.",
          status: 404,
          code: "ORDER_NOT_FOUND",
        });
      }
      if (target.version !== payload.version) {
        throw new HttpClientError({
          message:
            "Data pesanan sudah berubah di tab lain. Muat ulang sebelum membatalkan.",
          status: 409,
          code: "VERSION_CONFLICT",
        });
      }
      if (
        target.status === "COMPLETED" ||
        target.status === "CANCELLED" ||
        target.status === "EXPIRED"
      ) {
        throw new HttpClientError({
          message: "Pesanan yang sudah selesai atau dibatalkan tidak dapat dibatalkan lagi.",
          status: 409,
          code: "INVALID_STATE_TRANSITION",
        });
      }

      const nowIso = new Date().toISOString();
      const updated: OrderDetail = {
        ...target,
        status: "CANCELLED",
        is_auto_complete_held: false,
        cancelled_at: nowIso,
        cancel_reason: payload.reason.trim(),
        updated_at: nowIso,
        version: target.version + 1,
      };
      adjustMockVariantStock(
        target.items.map((item) => ({
          variant_id: item.variant_id,
          delta: item.qty,
        })),
      );
      writeMockOrdersStore(orders.map((o) => (o.id === id ? updated : o)));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "CANCEL_ORDER",
        entity_type: "ORDER",
        entity_id: updated.order_number,
        summary: "Membatalkan pesanan dan mengembalikan stok produk.",
        reason: payload.reason.trim(),
      });
      return updated;
    }

    const response = await httpClient.patch<unknown>(
      `/admin/orders/${encodeURIComponent(id)}/cancel`,
      payload,
    );
    return OrderDetailSchema.parse(mapLiveOrder(response.data));
  },

  // ==================== Vouchers ====================

  async getAdminVouchers(
    filters: AdminVoucherFilters = {},
  ): Promise<Voucher[]> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      let list = buildMockVouchers();
      const nowMs = Date.now();

      if (filters.q && filters.q.trim().length > 0) {
        const needle = filters.q.trim().toLowerCase();
        list = list.filter(
          (v) =>
            v.code.toLowerCase().includes(needle) ||
            v.title.toLowerCase().includes(needle),
        );
      }

      if (filters.tab === "ALL_MEMBERS") {
        list = list.filter((v) => v.target_tier === "ALL_MEMBERS");
      } else if (filters.tab === "VIP_ONLY") {
        list = list.filter((v) => v.target_tier === "VIP_ONLY");
      } else if (filters.tab === "ACTIVE") {
        list = list.filter(
          (v) =>
            v.is_active &&
            nowMs >= Date.parse(v.starts_at) &&
            nowMs <= Date.parse(v.ends_at),
        );
      } else if (filters.tab === "EXPIRED") {
        list = list.filter(
          (v) => !v.is_active || nowMs > Date.parse(v.ends_at),
        );
      }

      return list;
    }

    const response = await httpClient.get<unknown>("/admin/vouchers");
    const list = Array.isArray(response.data) ? response.data : [];
    return z.array(VoucherSchema).parse(list.map(mapLiveVoucher));
  },

  async saveAdminVoucher(input: AdminVoucherInput): Promise<Voucher> {
    const valid = parseOrThrow422(AdminVoucherInputSchema, input);
    const upperCode = valid.code.trim().toUpperCase();

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = buildMockVouchers();
      const duplicate = list.find(
        (v) => v.code.toUpperCase() === upperCode && v.id !== valid.id,
      );
      if (duplicate) {
        throw new HttpClientError({
          message: `Kode voucher "${upperCode}" sudah digunakan.`,
          status: 409,
          code: "DUPLICATE_VOUCHER_CODE",
        });
      }

      const existing = valid.id ? list.find((v) => v.id === valid.id) : null;
      const saved: Voucher = {
        id: valid.id || `vch-${Date.now()}`,
        code: upperCode,
        title: valid.title,
        description: valid.description,
        discount_type: valid.discount_type,
        discount_value: valid.discount_value,
        max_discount:
          valid.discount_type === "PERCENTAGE"
            ? (valid.max_discount ?? null)
            : null,
        min_order_amount: valid.min_order_amount,
        target_tier: valid.target_tier,
        starts_at: new Date(valid.starts_at).toISOString(),
        ends_at: new Date(valid.ends_at).toISOString(),
        is_active: valid.is_active,
      };

      const nextList = existing
        ? list.map((v) => (v.id === saved.id ? saved : v))
        : [saved, ...list];
      writeMockVouchersStore(nextList);

      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: existing ? "UPDATE_VOUCHER" : "CREATE_VOUCHER",
        entity_type: "VOUCHER",
        entity_id: saved.code,
        summary: `${existing ? "Memperbarui" : "Membuat"} voucher ${saved.code} (${saved.target_tier === "VIP_ONLY" ? "Khusus VIP" : "Semua Member"}).`,
      });
      return saved;
    }

    const liveVoucher = {
      code: upperCode,
      title: valid.title,
      description: valid.description,
      discount_type: valid.discount_type,
      discount_value: valid.discount_value,
      max_discount:
        valid.discount_type === "PERCENTAGE"
          ? (valid.max_discount ?? null)
          : null,
      min_order_amount: valid.min_order_amount,
      target_role: valid.target_tier,
      starts_at: new Date(valid.starts_at).toISOString(),
      ends_at: new Date(valid.ends_at).toISOString(),
      is_active: valid.is_active,
    };
    const response = valid.id
      ? await httpClient.patch<unknown>(
          `/admin/vouchers/${encodeURIComponent(valid.id)}`,
          liveVoucher,
        )
      : await httpClient.post<unknown>("/admin/vouchers", liveVoucher);
    return VoucherSchema.parse(mapLiveVoucher(response.data));
  },

  async toggleVoucherActive(id: string): Promise<Voucher> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = buildMockVouchers();
      const target = list.find((v) => v.id === id);
      if (!target) {
        throw new HttpClientError({
          message: "Voucher tidak ditemukan.",
          status: 404,
          code: "VOUCHER_NOT_FOUND",
        });
      }
      const updated: Voucher = { ...target, is_active: !target.is_active };
      writeMockVouchersStore(list.map((v) => (v.id === id ? updated : v)));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "TOGGLE_VOUCHER_ACTIVE",
        entity_type: "VOUCHER",
        entity_id: updated.code,
        summary: `${updated.is_active ? "Mengaktifkan" : "Menonaktifkan"} voucher ${updated.code}.`,
      });
      return updated;
    }

    const all = await this.getAdminVouchers();
    const target = all.find((v) => v.id === id);
    if (!target) {
      throw new HttpClientError({
        message: "Voucher tidak ditemukan.",
        status: 404,
        code: "VOUCHER_NOT_FOUND",
      });
    }
    const response = await httpClient.patch<unknown>(
      `/admin/vouchers/${encodeURIComponent(id)}`,
      {
        code: target.code,
        title: target.title,
        description: target.description,
        discount_type: target.discount_type,
        discount_value: target.discount_value,
        max_discount: target.max_discount,
        min_order_amount: target.min_order_amount,
        target_role: target.target_tier,
        starts_at: target.starts_at,
        ends_at: target.ends_at,
        is_active: !target.is_active,
      },
    );
    return VoucherSchema.parse(mapLiveVoucher(response.data));
  },

  // ==================== Customers & WA Export ====================

  async getAdminCustomers(
    filters: AdminCustomerFilters = {},
  ): Promise<AdminCustomerItem[]> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      const orders = readMockOrdersStore();
      let list: AdminCustomerItem[] = readMockUsers()
        .filter((u) => u.role === "MEMBER" || u.role === "MEMBER_VIP")
        .map((u) => ({
          id: u.id,
          full_name: u.full_name,
          username: u.username,
          wa_number: u.wa_number,
          role: u.role === "MEMBER_VIP" ? "MEMBER_VIP" : "MEMBER",
          status: u.status,
          lifetime_spend: u.lifetime_spend,
          wa_promo_opt_in: u.wa_promo_opt_in,
          order_count: orders.filter((o) => o.user_id === u.id).length,
          avatar_url: u.avatar_url,
        }));

      if (filters.role && filters.role !== "ALL") {
        list = list.filter((c) => c.role === filters.role);
      }
      if (filters.opt_in === "OPT_IN") {
        list = list.filter((c) => c.wa_promo_opt_in);
      } else if (filters.opt_in === "OPT_OUT") {
        list = list.filter((c) => !c.wa_promo_opt_in);
      }
      if (filters.q && filters.q.trim().length > 0) {
        const needle = filters.q.trim().toLowerCase();
        const waDigits = normalizeWaNumber(filters.q);
        list = list.filter(
          (c) =>
            c.full_name.toLowerCase().includes(needle) ||
            c.username.toLowerCase().includes(needle) ||
            c.wa_number.includes(needle) ||
            (waDigits.length >= 4 && c.wa_number.includes(waDigits)),
        );
      }

      return z.array(AdminCustomerItemSchema).parse(list);
    }

    const search = new URLSearchParams();
    if (filters.q) search.set("q", filters.q);
    if (filters.role && filters.role !== "ALL") search.set("role", filters.role);
    if (filters.opt_in === "OPT_IN") search.set("wa_promo_opt_in", "true");
    else if (filters.opt_in === "OPT_OUT") search.set("wa_promo_opt_in", "false");
    const response = await httpClient.get<unknown>(
      `/admin/customers?${search.toString()}`,
    );
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const list = Array.isArray(response.data)
      ? response.data
      : Array.isArray(raw.items)
        ? raw.items
        : [];
    return z.array(AdminCustomerItemSchema).parse(list.map(mapLiveAdminCustomer));
  },

  async overrideCustomerTier(
    userId: string,
    payload: { target_role: "MEMBER" | "MEMBER_VIP"; reason: string },
  ): Promise<AdminCustomerItem> {
    if (!payload.reason || payload.reason.trim().length < 4) {
      throw new HttpClientError({
        message: "Alasan perubahan tier wajib diisi (minimal 4 karakter).",
        status: 422,
        code: "REASON_REQUIRED",
      });
    }

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const users = readMockUsers();
      const idx = users.findIndex(
        (u) => u.id === userId && (u.role === "MEMBER" || u.role === "MEMBER_VIP"),
      );
      if (idx < 0) {
        throw new HttpClientError({
          message: "Data pelanggan tidak ditemukan.",
          status: 404,
          code: "CUSTOMER_NOT_FOUND",
        });
      }
      const target = users[idx];
      if (!target) {
        throw new HttpClientError({
          message: "Data pelanggan tidak ditemukan.",
          status: 404,
          code: "CUSTOMER_NOT_FOUND",
        });
      }

      const oldRole = target.role;
      const updatedRecord = {
        ...target,
        role: payload.target_role,
      };
      const nextUsers = [...users];
      nextUsers[idx] = updatedRecord;
      writeMockUsers(nextUsers);
      emitSessionChange();

      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "OVERRIDE_CUSTOMER_TIER",
        entity_type: "CUSTOMER",
        entity_id: updatedRecord.username,
        summary: `Mengubah tier ${updatedRecord.full_name} dari ${oldRole} menjadi ${payload.target_role}.`,
        reason: payload.reason.trim(),
      });

      const orderCount = readMockOrdersStore().filter(
        (o) => o.user_id === updatedRecord.id,
      ).length;
      return {
        id: updatedRecord.id,
        full_name: updatedRecord.full_name,
        username: updatedRecord.username,
        wa_number: updatedRecord.wa_number,
        role: payload.target_role,
        status: updatedRecord.status,
        lifetime_spend: updatedRecord.lifetime_spend,
        wa_promo_opt_in: updatedRecord.wa_promo_opt_in,
        order_count: orderCount,
        avatar_url: updatedRecord.avatar_url,
      };
    }

    const response = await httpClient.patch<unknown>(
      `/admin/customers/${encodeURIComponent(userId)}/tier`,
      {
        role: payload.target_role,
        reason: payload.reason.trim(),
      },
    );
    return AdminCustomerItemSchema.parse(mapLiveAdminCustomer(response.data));
  },

  async exportWaOptInCsv(): Promise<{ filename: string; csv: string; count: number }> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const eligible = readMockUsers().filter(
        (u) =>
          (u.role === "MEMBER" || u.role === "MEMBER_VIP") &&
          u.status === "ACTIVE" &&
          u.wa_promo_opt_in,
      );

      const header = "nama,username,wa_number,role,lifetime_spend";
      const rows = eligible.map((u) =>
        [
          escapeCsvCell(u.full_name),
          escapeCsvCell(u.username),
          escapeCsvCell(u.wa_number),
          escapeCsvCell(u.role),
          escapeCsvCell(u.lifetime_spend),
        ].join(","),
      );
      const csv = [header, ...rows].join("\n");
      const dateStr = new Date().toISOString().slice(0, 10);
      const filename = `kofu-wa-optin-${dateStr}.csv`;

      if (typeof window !== "undefined") {
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }

      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "EXPORT_WA_CSV",
        entity_type: "CUSTOMER",
        entity_id: filename,
        summary: `Mengekspor ${eligible.length} kontak WhatsApp pelanggan aktif opt-in promo.`,
      });

      return { filename, csv, count: eligible.length };
    }

    const { blob, filename } = await httpClient.getBlob(
      "/admin/customers/export-wa",
    );
    const csv = await blob.text();
    if (typeof window !== "undefined") {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
    const lines = csv.split(/\r?\n/).filter(Boolean);
    return {
      filename,
      csv,
      count: Math.max(0, lines.length - 1),
    };
  },

  // ==================== Dynamic CMS & FAQ ====================

  async getAdminCms(): Promise<AdminCmsData> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      const settings = readMockSettings();
      return AdminCmsDataSchema.parse({
        topbar_announcement: settings.topbar_announcement,
        cs_wa_number: settings.cs_wa_number,
        banners: readMockBanners(),
        faqs: readMockFaqs(),
        categories: readMockCategories(),
        size_guides: readMockSizeGuides(),
      });
    }

    const response = await httpClient.get<unknown>("/admin/cms");
    const raw = (response.data ?? {}) as Record<string, unknown>;
    return AdminCmsDataSchema.parse({
      topbar_announcement:
        typeof raw.topbar_announcement === "string" ? raw.topbar_announcement : "",
      cs_wa_number:
        typeof raw.cs_wa_number === "string" ? raw.cs_wa_number : "6281200000000",
      banners: Array.isArray(raw.banners) ? raw.banners.map(mapLiveBanner) : [],
      faqs: Array.isArray(raw.faqs) ? raw.faqs.map(mapLiveFaq) : [],
      categories: Array.isArray(raw.categories)
        ? raw.categories.map(mapLiveCategory)
        : [],
      size_guides: Array.isArray(raw.size_guides)
        ? raw.size_guides.map(mapLiveSizeGuide)
        : [],
    });
  },

  async saveBanner(input: BannerInput): Promise<Banner> {
    const valid = parseOrThrow422(BannerInputSchema, input);
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = readMockBanners();
      const existing = valid.id ? list.find((b) => b.id === valid.id) : null;
      const saved: Banner = {
        ...valid,
        id: valid.id || `bnr-${Date.now()}`,
      };
      const nextList = existing
        ? list.map((b) => (b.id === saved.id ? saved : b))
        : [saved, ...list];
      writeMockBanners(nextList);
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: existing ? "UPDATE_BANNER" : "CREATE_BANNER",
        entity_type: "CMS",
        entity_id: saved.id,
        summary: `${existing ? "Memperbarui" : "Menambahkan"} banner "${saved.title}".`,
      });
      return saved;
    }

    const response = valid.id
      ? await httpClient.patch<unknown>(
          `/admin/cms/banners/${encodeURIComponent(valid.id)}`,
          valid,
        )
      : await httpClient.post<unknown>("/admin/cms/banners", valid);
    return BannerSchema.parse(response.data);
  },

  async deleteBanner(id: string): Promise<void> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = readMockBanners();
      const target = list.find((b) => b.id === id);
      writeMockBanners(list.filter((b) => b.id !== id));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "DELETE_BANNER",
        entity_type: "CMS",
        entity_id: id,
        summary: `Menghapus banner "${target?.title ?? id}".`,
      });
      return;
    }
    await httpClient.delete(`/admin/cms/banners/${encodeURIComponent(id)}`);
  },

  async saveFaq(input: FaqInput): Promise<FaqItem> {
    const valid = parseOrThrow422(FaqInputSchema, input);
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = readMockFaqs();
      const existing = valid.id ? list.find((f) => f.id === valid.id) : null;
      const saved: FaqItem = {
        ...valid,
        id: valid.id || `faq-${Date.now()}`,
      };
      const nextList = existing
        ? list.map((f) => (f.id === saved.id ? saved : f))
        : [...list, saved];
      writeMockFaqs(nextList);
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: existing ? "UPDATE_FAQ" : "CREATE_FAQ",
        entity_type: "CMS",
        entity_id: saved.id,
        summary: `${existing ? "Memperbarui" : "Menambahkan"} FAQ "${saved.question}".`,
      });
      return saved;
    }

    const response = valid.id
      ? await httpClient.patch<unknown>(
          `/admin/cms/faqs/${encodeURIComponent(valid.id)}`,
          valid,
        )
      : await httpClient.post<unknown>("/admin/cms/faqs", valid);
    return FaqItemSchema.parse(response.data);
  },

  async deleteFaq(id: string): Promise<void> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = readMockFaqs();
      const target = list.find((f) => f.id === id);
      writeMockFaqs(list.filter((f) => f.id !== id));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "DELETE_FAQ",
        entity_type: "CMS",
        entity_id: id,
        summary: `Menghapus FAQ "${target?.question ?? id}".`,
      });
      return;
    }
    await httpClient.delete(`/admin/cms/faqs/${encodeURIComponent(id)}`);
  },

  async saveCategory(input: CategoryInput): Promise<Category> {
    const valid = parseOrThrow422(CategoryInputSchema, input);
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = readMockCategories();
      const existing = valid.id ? list.find((c) => c.id === valid.id) : null;
      const baseSlug = slugify(valid.slug || valid.name) || "kategori";
      const usedSlugs = new Set(
        list.filter((c) => c.id !== existing?.id).map((c) => c.slug.toLowerCase()),
      );
      let uniqueSlug = existing?.slug || baseSlug;
      if (!existing && usedSlugs.has(uniqueSlug.toLowerCase())) {
        let counter = 2;
        while (usedSlugs.has(`${baseSlug}-${counter}`)) {
          counter += 1;
        }
        uniqueSlug = `${baseSlug}-${counter}`;
      }
      const saved: Category = {
        id: valid.id || `cat-${Date.now()}`,
        name: valid.name.trim(),
        slug: uniqueSlug,
        image_url: existing?.image_url ?? null,
        sort_order: valid.sort_order,
        is_active: valid.is_active,
      };
      const nextList = existing
        ? list.map((c) => (c.id === saved.id ? saved : c))
        : [...list, saved];
      writeMockCategories(nextList);
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: existing ? "UPDATE_CATEGORY" : "CREATE_CATEGORY",
        entity_type: "CMS",
        entity_id: saved.id,
        summary: `${existing ? "Memperbarui" : "Menambahkan"} kategori "${saved.name}".`,
      });
      return saved;
    }

    const liveCategoryPayload = {
      name: valid.name.trim(),
      sort_order: valid.sort_order,
      is_active: valid.is_active,
    };
    const response = valid.id
      ? await httpClient.patch<unknown>(
          `/admin/cms/categories/${encodeURIComponent(valid.id)}`,
          liveCategoryPayload,
        )
      : await httpClient.post<unknown>(
          "/admin/cms/categories",
          liveCategoryPayload,
        );
    return CategorySchema.parse(mapLiveCategory(response.data));
  },

  async deleteCategory(id: string): Promise<void> {
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const usedBy = buildMockProducts(Date.now(), {
        includeInactive: true,
      }).some((p) => p.category_id === id);
      if (usedBy) {
        throw new HttpClientError({
          message:
            "Kategori masih digunakan oleh produk dan tidak dapat dihapus. Nonaktifkan kategori jika ingin menyembunyikannya.",
          status: 409,
          code: "CATEGORY_IN_USE",
        });
      }
      const list = readMockCategories();
      const target = list.find((c) => c.id === id);
      writeMockCategories(list.filter((c) => c.id !== id));
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "DELETE_CATEGORY",
        entity_type: "CMS",
        entity_id: id,
        summary: `Menghapus kategori "${target?.name ?? id}".`,
      });
      return;
    }
    await httpClient.delete(`/admin/cms/categories/${encodeURIComponent(id)}`);
  },

  async saveSizeGuide(input: SizeGuideInput): Promise<SizeGuide> {
    const valid = parseOrThrow422(SizeGuideInputSchema, input);
    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const list = readMockSizeGuides();
      const existing = valid.id ? list.find((g) => g.id === valid.id) : null;
      const saved: SizeGuide = {
        ...valid,
        id: valid.id || `sg-${Date.now()}`,
      };
      const nextList = existing
        ? list.map((g) => (g.id === saved.id ? saved : g))
        : [...list, saved];
      writeMockSizeGuides(nextList);
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: existing ? "UPDATE_SIZE_GUIDE" : "CREATE_SIZE_GUIDE",
        entity_type: "CMS",
        entity_id: saved.id,
        summary: `${existing ? "Memperbarui" : "Menambahkan"} panduan ukuran "${saved.name}".`,
      });
      return saved;
    }

    const response = valid.id
      ? await httpClient.patch<unknown>(
          `/admin/cms/size-guides/${encodeURIComponent(valid.id)}`,
          valid,
        )
      : await httpClient.post<unknown>("/admin/cms/size-guides", valid);
    return SizeGuideSchema.parse(mapLiveSizeGuide(response.data));
  },

  // ==================== Settings & Audit Log ====================

  async getAdminSettings(): Promise<AdminSettings> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      const s = readMockSettings();
      return AdminSettingsSchema.parse({
        vip_threshold_amount: s.vip_threshold_amount,
        payment_expire_minutes: s.order_expire_minutes,
        default_shipping_etd_days: s.default_estimated_delivery_days,
        auto_complete_grace_hours: s.auto_complete_grace_hours,
        failed_order_retention_days: s.failed_order_retention_days,
        warehouse_origin_label: s.warehouse_origin_label,
        cs_wa_number: s.cs_wa_number,
        topbar_announcement: s.topbar_announcement,
      });
    }

    const response = await httpClient.get<unknown>("/admin/settings");
    return AdminSettingsSchema.parse(mapLiveAdminSettings(response.data));
  },

  async updateAdminSettings(input: AdminSettingsInput): Promise<AdminSettings> {
    const valid = parseOrThrow422(AdminSettingsInputSchema, input);
    const normalizedWa = normalizeWaNumber(valid.cs_wa_number);

    if (isMockModeEnabled()) {
      const admin = requireAdminSession();
      const prev = readMockSettings();
      const nextSettings = {
        cs_wa_number: normalizedWa,
        vip_threshold_amount: valid.vip_threshold_amount,
        order_expire_minutes: valid.payment_expire_minutes,
        default_estimated_delivery_days: valid.default_shipping_etd_days,
        auto_complete_grace_hours: valid.auto_complete_grace_hours,
        failed_order_retention_days: valid.failed_order_retention_days,
        warehouse_origin_label: valid.warehouse_origin_label,
        topbar_announcement: valid.topbar_announcement,
      };
      // Grandfathered: MEMBER_VIP users are untouched when vip_threshold_amount increases.
      writeMockSettings(nextSettings);

      const thresholdChanged =
        prev.vip_threshold_amount !== nextSettings.vip_threshold_amount;
      appendMockAuditLog({
        actor_name: admin.full_name,
        actor_username: admin.username,
        action: "UPDATE_SETTINGS",
        entity_type: "SETTINGS",
        entity_id: thresholdChanged ? "vip_threshold_amount" : "app_settings",
        summary: thresholdChanged
          ? `Mengubah ambang EXP VIP dari Rp ${prev.vip_threshold_amount.toLocaleString("id-ID")} menjadi Rp ${nextSettings.vip_threshold_amount.toLocaleString("id-ID")} (VIP aktif tetap dipertahankan).`
          : "Memperbarui pengaturan operasional toko & informasi layanan.",
      });

      return AdminSettingsSchema.parse({
        vip_threshold_amount: nextSettings.vip_threshold_amount,
        payment_expire_minutes: nextSettings.order_expire_minutes,
        default_shipping_etd_days: nextSettings.default_estimated_delivery_days,
        auto_complete_grace_hours: nextSettings.auto_complete_grace_hours,
        failed_order_retention_days: nextSettings.failed_order_retention_days,
        warehouse_origin_label: nextSettings.warehouse_origin_label,
        cs_wa_number: nextSettings.cs_wa_number,
        topbar_announcement: nextSettings.topbar_announcement,
      });
    }

    const response = await httpClient.patch<unknown>("/admin/settings", {
      ...valid,
      cs_wa_number: normalizedWa,
    });
    return AdminSettingsSchema.parse(mapLiveAdminSettings(response.data));
  },

  async getAuditLogs(
    filters: { entity_type?: AuditEntityType | "ALL" } = {},
  ): Promise<AuditLogItem[]> {
    if (isMockModeEnabled()) {
      requireAdminSession();
      let list = readMockAuditLogs();
      if (filters.entity_type && filters.entity_type !== "ALL") {
        list = list.filter((item) => item.entity_type === filters.entity_type);
      }
      return list;
    }

    const search = new URLSearchParams();
    if (filters.entity_type && filters.entity_type !== "ALL") {
      search.set("entity_type", filters.entity_type);
    }
    const response = await httpClient.get<unknown>(
      `/admin/audit-logs?${search.toString()}`,
    );
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const list = Array.isArray(response.data)
      ? response.data
      : Array.isArray(raw.items)
        ? raw.items
        : [];
    return z.array(AuditLogItemSchema).parse(list.map(mapLiveAuditLog));
  },
};
