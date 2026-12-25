import { httpClient, HttpClientError } from "@/lib/httpClient";
import {
  buildMockProducts,
  buildMockVouchers,
  getMockServerTimeIso,
  getTotalProductStock,
  isProductPurchasableForRole,
  readMockBanners,
  readMockCategories,
  readMockFaqs,
  readMockSettings,
  readMockSizeGuides,
} from "./mockDb";
import {
  type FaqItem,
  type Product,
  type ProductDetailResponse,
  type ProductListResponse,
  type ProductQueryParams,
  type SizeGuide,
  type StorefrontHomeData,
  type UserRole,
  FaqItemSchema,
  ProductDetailResponseSchema,
  ProductListResponseSchema,
  ProductQuerySchema,
  ProductSchema,
  SizeGuideSchema,
  StorefrontHomeSchema,
} from "./schemas";
import {
  mapLiveBanner,
  mapLiveCategory,
  mapLiveFaq,
  mapLiveProduct,
  mapLiveSizeGuide,
  mapLiveVoucher,
} from "./liveMappers";
import { isMockModeEnabled } from "./sessionService";
import { z } from "zod";

export type MockHomeScenario = "normal" | "empty" | "error";

export interface GetHomeOptions {
  mockScenario?: MockHomeScenario;
  simulateDelayMs?: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getMinPrice(product: Product, role: UserRole): number {
  return Math.min(
    ...product.variants.map((v) =>
      role === "MEMBER_VIP" ? v.price_vip : v.price_regular,
    ),
  );
}

export const storefrontService = {
  async getHome(options: GetHomeOptions = {}): Promise<StorefrontHomeData> {
    const { mockScenario = "normal", simulateDelayMs = 260 } = options;

    if (isMockModeEnabled()) {
      if (simulateDelayMs > 0) {
        await sleep(simulateDelayMs);
      }

      if (mockScenario === "error") {
        throw new HttpClientError({
          message:
            "Gagal memuat beranda Kofu saat ini. Silakan coba lagi. (Kode Ref: KFU84A1C)",
          status: 500,
          code: "MOCK_SERVER_ERROR",
          requestId: "kfu84a1c-mock-500",
        });
      }

      const products = mockScenario === "empty" ? [] : buildMockProducts();
      const settings = readMockSettings();
      const banners = readMockBanners()
        .filter((b) => b.is_active)
        .sort((a, b) => a.sort_order - b.sort_order);
      const categories = readMockCategories().filter((c) => c.is_active);
      const payload: StorefrontHomeData = {
        server_time: getMockServerTimeIso(),
        settings,
        hero_banner: banners[0] ?? null,
        banners,
        categories,
        drops_and_vip: products.filter((p) => p.is_featured_drop),
        bestsellers: products.filter((p) => p.is_bestseller),
        clearance: products.filter((p) => p.is_clearance),
        all_products: products,
        active_vouchers: buildMockVouchers().filter((v) => v.is_active),
      };

      return StorefrontHomeSchema.parse(payload);
    }

    const [homeRes, vouchersRes] = await Promise.all([
      httpClient.get<unknown>("/storefront"),
      httpClient.get<unknown>("/vouchers/active"),
    ]);
    const raw = (homeRes.data ?? {}) as Record<string, unknown>;
    const banners = Array.isArray(raw.banners)
      ? raw.banners.map(mapLiveBanner).sort((a, b) => a.sort_order - b.sort_order)
      : [];
    const categories = Array.isArray(raw.categories)
      ? raw.categories.map(mapLiveCategory)
      : [];
    const drops = Array.isArray(raw.new_vip_releases)
      ? raw.new_vip_releases.map(mapLiveProduct)
      : [];
    const bestsellers = Array.isArray(raw.featured_products)
      ? raw.featured_products.map(mapLiveProduct)
      : [];
    const clearance = Array.isArray(raw.clearance_products)
      ? raw.clearance_products.map(mapLiveProduct)
      : [];
    const seen = new Set<string>();
    const allProducts: Product[] = [];
    for (const p of [...drops, ...bestsellers, ...clearance]) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        allProducts.push(p);
      }
    }
    const activeVouchers = Array.isArray(vouchersRes.data)
      ? vouchersRes.data.map(mapLiveVoucher)
      : [];

    return StorefrontHomeSchema.parse({
      server_time:
        typeof raw.server_time === "string"
          ? raw.server_time
          : new Date().toISOString(),
      settings: {
        cs_wa_number:
          typeof raw.cs_wa_number === "string" ? raw.cs_wa_number : "6281200000000",
        vip_threshold_amount:
          typeof raw.vip_threshold_amount === "number"
            ? raw.vip_threshold_amount
            : 2_500_000,
        order_expire_minutes: 60,
        default_estimated_delivery_days: 3,
        auto_complete_grace_hours: 48,
        failed_order_retention_days: 30,
        warehouse_origin_label: "Bandung, Jawa Barat (40115)",
        topbar_announcement:
          typeof raw.topbar_announcement === "string" ? raw.topbar_announcement : "",
      },
      hero_banner: banners[0] ?? null,
      banners,
      categories,
      drops_and_vip: drops,
      bestsellers,
      clearance,
      all_products: allProducts,
      active_vouchers: activeVouchers,
    });
  },

  async getProducts(
    rawParams: Partial<ProductQueryParams>,
    role: UserRole = "GUEST",
    options: { mockScenario?: MockHomeScenario } = {},
  ): Promise<ProductListResponse> {
    const params = ProductQuerySchema.parse(rawParams);

    if (isMockModeEnabled()) {
      await sleep(220);

      if (options.mockScenario === "error") {
        throw new HttpClientError({
          message:
            "Gagal memuat katalog produk saat ini. Silakan coba muat ulang. (Kode Ref: KFU29B4E)",
          status: 500,
          code: "MOCK_CATALOG_ERROR",
          requestId: "kfu29b4e-mock-500",
        });
      }

      let list = buildMockProducts();

      if (params.q && params.q.trim().length > 0) {
        const needle = params.q.trim().toLowerCase();
        list = list.filter(
          (p) =>
            p.name.toLowerCase().includes(needle) ||
            p.category_name.toLowerCase().includes(needle) ||
            p.description.toLowerCase().includes(needle),
        );
      }

      if (params.category && params.category !== "all") {
        const targetCategory = readMockCategories().find(
          (c) => c.slug === params.category || c.id === params.category,
        );
        list = targetCategory
          ? list.filter((p) => p.category_id === targetCategory.id)
          : [];
      }

      if (params.size && params.size !== "all") {
        const wantedSize = params.size.toUpperCase();
        list = list.filter((p) =>
          p.variants.some(
            (v) => v.size_label.toUpperCase() === wantedSize && v.stock_qty > 0,
          ),
        );
      }

      if (params.release_phase) {
        list = list.filter((p) => p.release_phase === params.release_phase);
      }

      if (params.tag === "clearance") {
        list = list.filter((p) => p.is_clearance);
      } else if (params.tag === "new_drop") {
        list = list.filter((p) => p.is_featured_drop);
      } else if (params.tag === "bestseller") {
        list = list.filter((p) => p.is_bestseller);
      }

      if (params.in_stock_only) {
        list = list.filter((p) => getTotalProductStock(p) > 0);
      }

      const sortKey = params.sort ?? "newest";
      const sorted = [...list];
      if (sortKey === "price_asc") {
        sorted.sort((a, b) => getMinPrice(a, role) - getMinPrice(b, role));
      } else if (sortKey === "price_desc") {
        sorted.sort((a, b) => getMinPrice(b, role) - getMinPrice(a, role));
      } else if (sortKey === "release_soon") {
        const rank = (phase: Product["release_phase"]) =>
          phase === "VIP_EARLY_ACCESS" ? 0 : phase === "COMING_SOON" ? 1 : 2;
        sorted.sort((a, b) => rank(a.release_phase) - rank(b.release_phase));
      }

      const total = sorted.length;
      const start = (params.page - 1) * params.limit;
      const items = sorted.slice(start, start + params.limit);

      return ProductListResponseSchema.parse({
        items,
        total,
        page: params.page,
        limit: params.limit,
        server_time: getMockServerTimeIso(),
        categories: readMockCategories().filter((c) => c.is_active),
      });
    }

    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.category) search.set("category", params.category);
    if (params.size) search.set("size", params.size);
    if (params.release_phase) search.set("release_phase", params.release_phase);
    if (params.tag) search.set("tag", params.tag);
    if (params.in_stock_only) search.set("in_stock_only", "true");
    if (params.sort) search.set("sort", params.sort);
    search.set("page", String(params.page));
    search.set("limit", String(params.limit));

    const [response, homeRes] = await Promise.all([
      httpClient.get<unknown>(`/products?${search.toString()}`),
      httpClient.get<unknown>("/storefront"),
    ]);
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const homeRaw = (homeRes.data ?? {}) as Record<string, unknown>;
    const items = Array.isArray(raw.items) ? raw.items.map(mapLiveProduct) : [];
    const categories = Array.isArray(homeRaw.categories)
      ? homeRaw.categories.map(mapLiveCategory)
      : [];
    return ProductListResponseSchema.parse({
      items,
      total: typeof raw.total_items === "number" ? raw.total_items : items.length,
      page: typeof raw.page === "number" ? raw.page : params.page,
      limit: typeof raw.limit === "number" ? raw.limit : params.limit,
      server_time:
        typeof raw.server_time === "string"
          ? raw.server_time
          : new Date().toISOString(),
      categories,
    });
  },

  async getProductBySlug(
    slug: string,
    role: UserRole = "GUEST",
  ): Promise<ProductDetailResponse> {
    const cleanSlug = slug.trim();

    if (isMockModeEnabled()) {
      await sleep(220);
      const products = buildMockProducts();
      const product = products.find((p) => p.slug === cleanSlug);
      if (!product) {
        throw new HttpClientError({
          message: "Produk tidak ditemukan.",
          status: 404,
          code: "PRODUCT_NOT_FOUND",
        });
      }

      const settings = readMockSettings();
      const sizeGuide =
        readMockSizeGuides().find((g) => g.id === product.size_guide_id) ?? null;
      const access = isProductPurchasableForRole(product, role);

      const targetSizes = new Set(
        product.variants.map((v) => v.size_label.toUpperCase()),
      );
      const relatedProducts = products
        .filter((p) => p.id !== product.id && p.is_active)
        .map((cand) => {
          let score = 0;
          if (cand.category_id === product.category_id) score += 4;
          if (
            cand.variants.some((v) =>
              targetSizes.has(v.size_label.toUpperCase()),
            )
          ) {
            score += 2;
          }
          if (getTotalProductStock(cand) > 0) score += 1;
          return { cand, score, stock: getTotalProductStock(cand) };
        })
        .sort((a, b) => b.score - a.score || b.stock - a.stock)
        .slice(0, 3)
        .map((entry) => entry.cand);

      return ProductDetailResponseSchema.parse({
        product,
        size_guide: sizeGuide,
        can_purchase: access.allowed,
        purchase_block_reason: access.reason ?? null,
        related_products: relatedProducts,
        server_time: getMockServerTimeIso(),
        cs_wa_number: settings.cs_wa_number,
        vip_threshold_amount: settings.vip_threshold_amount,
      });
    }

    const [response, homeRes] = await Promise.all([
      httpClient.get<unknown>(`/products/${encodeURIComponent(cleanSlug)}`),
      httpClient.get<unknown>("/storefront"),
    ]);
    const raw = (response.data ?? {}) as Record<string, unknown>;
    const homeRaw = (homeRes.data ?? {}) as Record<string, unknown>;
    const product = mapLiveProduct(raw);
    const sizeGuide = raw.size_guide ? mapLiveSizeGuide(raw.size_guide) : null;
    const rawReason =
      typeof raw.purchase_block_reason === "string" ? raw.purchase_block_reason : "";
    let reason: ProductDetailResponse["purchase_block_reason"] = null;
    if (rawReason === "PRODUCT_NOT_RELEASED") reason = "COMING_SOON";
    else if (rawReason === "VIP_ACCESS_REQUIRED") reason = "VIP_ONLY";
    else if (rawReason === "ADMIN_CANNOT_TRANSACT") reason = "ADMIN_BLOCKED";
    else if (rawReason === "OUT_OF_STOCK") reason = "OUT_OF_STOCK";

    const relatedRaw = Array.isArray(raw.related_products)
      ? raw.related_products.map(mapLiveProduct).slice(0, 3)
      : [];

    return ProductDetailResponseSchema.parse({
      product,
      size_guide: sizeGuide,
      can_purchase: Boolean(raw.can_purchase),
      purchase_block_reason: reason,
      related_products: relatedRaw,
      server_time:
        typeof raw.server_time === "string"
          ? raw.server_time
          : new Date().toISOString(),
      cs_wa_number:
        typeof homeRaw.cs_wa_number === "string"
          ? homeRaw.cs_wa_number
          : "6281200000000",
      vip_threshold_amount:
        typeof homeRaw.vip_threshold_amount === "number"
          ? homeRaw.vip_threshold_amount
          : 2_500_000,
    });
  },

  async searchProducts(query: string): Promise<Product[]> {
    const trimmed = query.trim().toLowerCase();

    if (isMockModeEnabled()) {
      await sleep(160);
      const products = buildMockProducts();
      if (!trimmed) {
        return products.slice(0, 6);
      }
      return products.filter(
        (p) =>
          p.name.toLowerCase().includes(trimmed) ||
          p.category_name.toLowerCase().includes(trimmed) ||
          p.description.toLowerCase().includes(trimmed),
      );
    }

    const response = await httpClient.get<unknown>(
      `/products?q=${encodeURIComponent(query.trim())}&limit=12`,
    );
    const data = response.data;
    if (Array.isArray(data)) {
      return z.array(ProductSchema).parse(data.map(mapLiveProduct));
    }
    if (typeof data === "object" && data !== null && "items" in data) {
      const items = (data as { items: unknown }).items;
      return Array.isArray(items)
        ? z.array(ProductSchema).parse(items.map(mapLiveProduct))
        : [];
    }
    return [];
  },

  async getFaqs(): Promise<FaqItem[]> {
    if (isMockModeEnabled()) {
      await sleep(150);
      return z
        .array(FaqItemSchema)
        .parse(readMockFaqs().filter((item) => item.is_active));
    }
    const response = await httpClient.get<unknown>("/faqs");
    const raw = response.data;
    const list = Array.isArray(raw)
      ? raw
      : typeof raw === "object" && raw !== null && "items" in raw && Array.isArray((raw as { items: unknown }).items)
        ? (raw as { items: unknown[] }).items
        : [];
    return z.array(FaqItemSchema).parse(list.map(mapLiveFaq));
  },

  async getSizeGuideById(id: string): Promise<SizeGuide | null> {
    if (isMockModeEnabled()) {
      const found = readMockSizeGuides().find((guide) => guide.id === id) ?? null;
      return found ? SizeGuideSchema.parse(found) : null;
    }
    return null;
  },
};
