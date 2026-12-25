import { resolveSafeImageSrc } from "@/lib/media";
import type {
  AdminCustomerItem,
  AdminDashboardSummary,
  AdminSettings,
  AuditEntityType,
  AuditLogItem,
  Banner,
  CartItem,
  CartSummary,
  Category,
  FaqItem,
  NotificationItem,
  NotificationList,
  NotificationType,
  OrderDetail,
  OrderItem,
  PaymentMethod,
  Product,
  ProductTag,
  ReleasePhase,
  ShippingRateOption,
  SizeGuide,
  Voucher,
} from "./schemas";

type JsonRecord = Record<string, unknown>;

function asRec(val: unknown): JsonRecord {
  return typeof val === "object" && val !== null ? (val as JsonRecord) : {};
}

function asStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val : fallback;
}

function asOptStr(val: unknown): string | null {
  return typeof val === "string" && val.length > 0 ? val : null;
}

function asNum(val: unknown, fallback = 0): number {
  return typeof val === "number" && Number.isFinite(val) ? val : fallback;
}

function asBool(val: unknown, fallback = false): boolean {
  return typeof val === "boolean" ? val : fallback;
}

function asArr(val: unknown): unknown[] {
  return Array.isArray(val) ? val : [];
}

export function mapLiveCategory(raw: unknown): Category {
  const r = asRec(raw);
  return {
    id: asStr(r.id),
    name: asStr(r.name),
    slug: asStr(r.slug),
    image_url: resolveSafeImageSrc(asOptStr(r.image_url)),
    sort_order: asNum(r.sort_order),
    is_active: r.is_active === undefined ? true : asBool(r.is_active, true),
  };
}

export function mapLiveBanner(raw: unknown): Banner {
  const r = asRec(raw);
  const desktop = resolveSafeImageSrc(asOptStr(r.image_url_desktop));
  const mobile = resolveSafeImageSrc(asOptStr(r.image_url_mobile)) ?? desktop;
  return {
    id: asStr(r.id),
    badge_text: asStr(r.badge_text),
    title: asStr(r.title),
    subtitle: asStr(r.subtitle),
    cta_label: asStr(r.cta_label, "Jelajahi Koleksi"),
    cta_href: asStr(r.cta_href, "/catalog"),
    image_url_desktop: desktop,
    image_url_mobile: mobile,
    sort_order: asNum(r.sort_order),
    is_active: r.is_active === undefined ? true : asBool(r.is_active, true),
  };
}

export function mapLiveFaq(raw: unknown): FaqItem {
  const r = asRec(raw);
  return {
    id: asStr(r.id),
    category: asStr(r.category, "Umum"),
    question: asStr(r.question),
    answer: asStr(r.answer),
    sort_order: asNum(r.sort_order),
    is_active: r.is_active === undefined ? true : asBool(r.is_active, true),
  };
}

export function mapLiveSizeGuide(raw: unknown): SizeGuide {
  const r = asRec(raw);
  const cols = asArr(r.columns).map((c) => asStr(c));
  const rows = asArr(r.rows).map((row) => {
    const rr = asRec(row);
    return {
      size: asStr(rr.size),
      age_range: asStr(rr.age_range),
      chest_cm: asStr(rr.chest_cm, asStr(rr.waist_cm, "-")),
      length_cm: asStr(rr.length_cm, "-"),
      waist_cm: typeof rr.waist_cm === "string" ? rr.waist_cm : undefined,
    };
  });
  return {
    id: asStr(r.id),
    name: asStr(r.name),
    columns: cols,
    rows,
    notes: asStr(r.notes),
  };
}

export function mapLiveProduct(raw: unknown): Product {
  const r = asRec(raw);
  const rawImgs = asArr(r.images)
    .map((im, idx) => {
      const ir = asRec(im);
      const safeUrl = resolveSafeImageSrc(asOptStr(ir.image_url) ?? asOptStr(ir.url));
      if (!safeUrl) return null;
      return {
        id: asStr(ir.id, `${asStr(r.id)}-img-${idx}`),
        image_url: safeUrl,
        alt_text: asStr(ir.alt_text),
        sort_order: asNum(ir.sort_order, idx),
        is_primary: asBool(ir.is_primary, idx === 0),
      };
    })
    .filter((im): im is NonNullable<typeof im> => im !== null)
    .sort((a, b) => a.sort_order - b.sort_order);

  const gallery = rawImgs.map((im) => im.image_url);
  const primaryImg =
    gallery[0] ?? resolveSafeImageSrc(asOptStr(r.primary_image_url)) ?? null;
  const rawPhase = asStr(r.release_phase, "OPEN");
  const phase: ReleasePhase =
    rawPhase === "COMING_SOON" || rawPhase === "VIP_EARLY_ACCESS" ? rawPhase : "OPEN";
  const rawTag = asStr(r.tag, "REGULAR");
  const tag: ProductTag =
    rawTag === "NEW_DROP" || rawTag === "BESTSELLER" || rawTag === "CLEARANCE"
      ? rawTag
      : "REGULAR";

  const variants = asArr(r.variants).map((v) => {
    const vr = asRec(v);
    return {
      id: asStr(vr.id),
      sku: asStr(vr.sku),
      color_name: asStr(vr.color_name),
      color_hex: asStr(vr.color_hex, "#171516"),
      size_label: asStr(vr.size_label),
      weight_grams: Math.max(1, asNum(vr.weight_grams, 200)),
      price_regular: Math.max(1, asNum(vr.price_regular, 100000)),
      price_vip: Math.max(1, asNum(vr.price_vip, 90000)),
      stock_qty: Math.max(0, asNum(vr.stock_qty, 0)),
      is_active: vr.is_active === undefined ? true : asBool(vr.is_active, true),
    };
  });

  const rawColors = asArr(r.colors)
    .map((c) => {
      const cr = asRec(c);
      const name = asStr(cr.name);
      if (!name) return null;
      return { name, hex: asStr(cr.hex, "#171516") };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  const colors =
    rawColors.length > 0
      ? rawColors
      : Array.from(
          new Map(
            variants.map((v) => [v.color_name.toLowerCase(), { name: v.color_name, hex: v.color_hex }]),
          ).values(),
        );

  return {
    id: asStr(r.id),
    category_id: asStr(r.category_id),
    category_name: asStr(r.category_name),
    size_guide_id: asStr(r.size_guide_id),
    name: asStr(r.name),
    slug: asStr(r.slug),
    description: asStr(r.description),
    image_url: primaryImg,
    gallery_urls:
      gallery.length > 0 ? gallery : primaryImg ? [primaryImg] : [],
    images:
      rawImgs.length > 0
        ? rawImgs
        : primaryImg
          ? [
              {
                id: `${asStr(r.id)}-img-0`,
                image_url: primaryImg,
                alt_text: "Tampak Depan — Siluet & Potongan",
                sort_order: 0,
                is_primary: true,
              },
            ]
          : [],
    colors,
    vip_release_at: asOptStr(r.vip_release_at),
    public_release_at: asOptStr(r.public_release_at),
    release_phase: phase,
    tag,
    is_featured_drop: asBool(r.is_featured) || tag === "NEW_DROP",
    is_bestseller: asBool(r.is_bestseller) || tag === "BESTSELLER",
    is_clearance: asBool(r.is_clearance) || tag === "CLEARANCE",
    is_active: r.is_active === undefined ? true : asBool(r.is_active, true),
    variants:
      variants.length > 0
        ? variants
        : [
            {
              id: asStr(r.id),
              sku: "DEFAULT",
              color_name: "Default",
              color_hex: "#171516",
              size_label: "ALL",
              weight_grams: 200,
              price_regular: 100000,
              price_vip: 90000,
              stock_qty: 0,
              is_active: false,
            },
          ],
  };
}

export function mapLiveCart(raw: unknown): CartSummary {
  const r = asRec(raw);
  const items: CartItem[] = asArr(r.items).map((it) => {
    const ir = asRec(it);
    return {
      id: asStr(ir.cart_item_id, asStr(ir.variant_id)),
      product_id: asStr(ir.product_id),
      product_name: asStr(ir.product_name),
      product_slug: asStr(ir.product_slug),
      image_url: resolveSafeImageSrc(asOptStr(ir.image_url)),
      variant_id: asStr(ir.variant_id),
      sku: asStr(ir.sku),
      color_name: asStr(ir.color_name),
      color_hex: asStr(ir.color_hex, "#171516"),
      size_label: asStr(ir.size_label),
      weight_grams: Math.max(1, asNum(ir.weight_grams, 200)),
      price_regular: Math.max(1, asNum(ir.price_regular, 1)),
      price_vip: Math.max(1, asNum(ir.price_vip, 1)),
      unit_price: Math.max(1, asNum(ir.unit_price, 1)),
      stock_qty: Math.max(0, asNum(ir.stock_qty, 0)),
      qty: Math.max(1, asNum(ir.qty, 1)),
      line_total: Math.max(0, asNum(ir.line_total, 0)),
    };
  });
  return {
    items,
    total_qty: asNum(r.total_items, items.reduce((s, x) => s + x.qty, 0)),
    subtotal: asNum(r.subtotal, items.reduce((s, x) => s + x.line_total, 0)),
    total_weight_grams: asNum(
      r.total_weight_grams,
      items.reduce((s, x) => s + x.weight_grams * x.qty, 0),
    ),
  };
}

export function mapLiveVoucher(raw: unknown): Voucher {
  const r = asRec(raw);
  const dType = asStr(r.discount_type) === "PERCENTAGE" ? "PERCENTAGE" : "FIXED";
  const target = asStr(r.target_role, asStr(r.target_tier));
  return {
    id: asStr(r.id),
    code: asStr(r.code),
    title: asStr(r.title),
    description: asStr(r.description),
    discount_type: dType,
    discount_value: Math.max(1, asNum(r.discount_value, 1)),
    max_discount:
      typeof r.max_discount === "number" && r.max_discount > 0 ? r.max_discount : null,
    min_order_amount: Math.max(0, asNum(r.min_order_amount, 0)),
    target_tier: target === "VIP_ONLY" ? "VIP_ONLY" : "ALL_MEMBERS",
    starts_at: asStr(r.starts_at),
    ends_at: asStr(r.ends_at),
    is_active: r.is_active === undefined ? true : asBool(r.is_active, true),
  };
}

export function mapLiveShippingRate(raw: unknown): ShippingRateOption {
  const r = asRec(raw);
  const code = asStr(r.courier_code);
  const name = asStr(r.courier_name, code.toUpperCase());
  const svc = asStr(r.service, asStr(r.courier_service));
  return {
    courier_code: code,
    courier_name: name,
    courier_service: svc,
    service_name: `${name} ${svc}`.trim(),
    description: asStr(r.description),
    cost: Math.max(0, asNum(r.cost, 0)),
    etd_days: Math.max(1, asNum(r.etd_days, 3)),
    etd_label: asStr(r.etd_label, "2–3 hari"),
  };
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  qris: "QRIS",
  bca_va: "BCA Virtual Account",
  bni_va: "BNI Virtual Account",
  bri_va: "BRI Virtual Account",
  mandiri_bill: "Mandiri Bill",
};

export function mapLiveOrder(raw: unknown): OrderDetail {
  const r = asRec(raw);
  const addr = asRec(r.shipping_address);
  const pay = asRec(r.payment);
  const inst = asRec(pay.instruction);
  const rawMethod = asStr(pay.method, "qris");
  const method: PaymentMethod =
    rawMethod === "bca_va" ||
    rawMethod === "bni_va" ||
    rawMethod === "bri_va" ||
    rawMethod === "mandiri_bill"
      ? rawMethod
      : "qris";

  const items: OrderItem[] = asArr(r.items).map((it) => {
    const ir = asRec(it);
    return {
      id: asStr(ir.id),
      product_id: asStr(ir.product_id),
      product_slug: asStr(ir.product_slug),
      variant_id: asStr(ir.variant_id),
      product_name_snapshot: asStr(ir.product_name, asStr(ir.product_name_snapshot)),
      sku_snapshot: asStr(ir.sku, asStr(ir.sku_snapshot)),
      color_snapshot: asStr(ir.color, asStr(ir.color_snapshot)),
      color_hex_snapshot: asStr(ir.color_hex, asStr(ir.color_hex_snapshot, "#171516")),
      size_snapshot: asStr(ir.size, asStr(ir.size_snapshot)),
      image_url_snapshot:
        resolveSafeImageSrc(asOptStr(ir.image_url)) ??
        resolveSafeImageSrc(asOptStr(ir.image_url_snapshot)),
      unit_price: Math.max(1, asNum(ir.unit_price, 1)),
      qty: Math.max(1, asNum(ir.qty, 1)),
      weight_grams: Math.max(1, asNum(ir.weight_grams, 200)),
      line_total: Math.max(0, asNum(ir.line_total, 0)),
    };
  });

  const fallbackCreated = asStr(r.created_at, new Date().toISOString());
  const rawStatus = asStr(r.status, "PENDING_PAYMENT");
  const status: OrderDetail["status"] =
    rawStatus === "PAID" ||
    rawStatus === "PROCESSED" ||
    rawStatus === "SHIPPED" ||
    rawStatus === "COMPLETED" ||
    rawStatus === "CANCELLED" ||
    rawStatus === "EXPIRED"
      ? rawStatus
      : "PENDING_PAYMENT";

  return {
    id: asStr(r.id),
    order_number: asStr(r.order_number),
    user_id: asStr(r.user_id, asStr(r.customer_username)),
    status,
    applied_tier: asStr(r.applied_tier) === "MEMBER_VIP" ? "MEMBER_VIP" : "MEMBER",
    subtotal: Math.max(0, asNum(r.subtotal, 0)),
    discount_amount: Math.max(0, asNum(r.discount_amount, 0)),
    shipping_cost: Math.max(0, asNum(r.shipping_cost, 0)),
    grand_total: Math.max(0, asNum(r.grand_total, 0)),
    exp_eligible_amount: Math.max(0, asNum(r.exp_eligible_amount, 0)),
    voucher_code_snapshot: asOptStr(r.voucher_code ?? r.voucher_code_snapshot),
    notes: asOptStr(r.notes),
    shipping_address: {
      label: asStr(addr.label, "Alamat"),
      recipient_name: asStr(addr.recipient_name, asStr(r.customer_name)),
      phone: asStr(addr.phone, asStr(r.customer_wa)),
      province_name: asStr(addr.province_name),
      city_name: asStr(addr.city_name),
      district_name: asStr(addr.district_name),
      postal_code: asStr(addr.postal_code),
      address_detail: asStr(addr.address_detail),
    },
    courier_code: asStr(r.courier_code),
    courier_name: asStr(r.courier_name, asStr(r.courier_code).toUpperCase()),
    courier_service: asStr(r.courier_service),
    tracking_number: asOptStr(r.tracking_number),
    estimated_delivery_days: Math.max(1, asNum(r.estimated_delivery_days, 3)),
    expires_at: asStr(r.expires_at, fallbackCreated),
    paid_at: asOptStr(r.paid_at),
    shipped_at: asOptStr(r.shipped_at),
    auto_complete_at: asOptStr(r.auto_complete_at),
    is_auto_complete_held: asBool(r.is_auto_complete_held),
    hold_reason: asOptStr(r.hold_reason),
    completed_at: asOptStr(r.completed_at),
    cancelled_at: asOptStr(r.cancelled_at),
    cancel_reason: asOptStr(r.cancel_reason),
    version: Math.max(1, asNum(r.version, 1)),
    created_at: fallbackCreated,
    updated_at: asStr(r.updated_at, fallbackCreated),
    items:
      items.length > 0
        ? items
        : [
            {
              id: asStr(r.id),
              product_id: asStr(r.id),
              product_slug: "",
              variant_id: asStr(r.id),
              product_name_snapshot: "Item Pesanan",
              sku_snapshot: "-",
              color_snapshot: "-",
              color_hex_snapshot: "#171516",
              size_snapshot: "-",
              image_url_snapshot: null,
              unit_price: Math.max(1, asNum(r.grand_total, 1)),
              qty: 1,
              weight_grams: 200,
              line_total: Math.max(0, asNum(r.grand_total, 0)),
            },
          ],
    payment: {
      provider: asStr(pay.provider, "midtrans"),
      method,
      method_label: METHOD_LABELS[method],
      bank_name: asOptStr(inst.bank),
      va_number: asOptStr(inst.va_number ?? inst.bill_key),
      bill_code: asOptStr(inst.biller_code),
      qris_payload: asOptStr(inst.qr_string),
      amount: Math.max(0, asNum(pay.amount, asNum(r.grand_total, 0))),
      expires_at: asStr(pay.expires_at, asStr(r.expires_at, fallbackCreated)),
      paid_at: asOptStr(pay.paid_at ?? r.paid_at),
    },
  };
}

export function mapLiveNotifications(raw: unknown): NotificationList {
  const r = asRec(raw);
  const items: NotificationItem[] = asArr(r.items).map((it) => {
    const nr = asRec(it);
    const rawType = asStr(nr.type);
    const type: NotificationType = rawType.startsWith("VIP")
      ? "VIP_UPGRADE"
      : rawType.startsWith("DROP")
        ? "DROP"
        : "ORDER";
    return {
      id: asStr(nr.id),
      type,
      title: asStr(nr.title),
      body: asStr(nr.body),
      href: asStr(nr.href, "/"),
      is_read: asBool(nr.is_read),
      created_at: asStr(nr.created_at),
    };
  });
  return {
    items,
    unread_count: asNum(r.unread_count, items.filter((x) => !x.is_read).length),
  };
}

export function mapLiveAdminCustomer(raw: unknown): AdminCustomerItem {
  const r = asRec(raw);
  return {
    id: asStr(r.id),
    full_name: asStr(r.full_name),
    username: asStr(r.username),
    wa_number: asStr(r.wa_number),
    role: asStr(r.role) === "MEMBER_VIP" ? "MEMBER_VIP" : "MEMBER",
    status:
      asStr(r.status) === "PENDING_WA_VERIFICATION" || asStr(r.status) === "SUSPENDED"
        ? (asStr(r.status) as AdminCustomerItem["status"])
        : "ACTIVE",
    lifetime_spend: Math.max(0, asNum(r.lifetime_spend, 0)),
    wa_promo_opt_in: asBool(r.wa_promo_opt_in),
    order_count: Math.max(0, asNum(r.total_orders, asNum(r.order_count, 0))),
    avatar_url: resolveSafeImageSrc(asOptStr(r.avatar_url)),
  };
}

export function mapLiveAdminDashboard(
  raw: unknown,
  vipThresholdAmount: number,
): AdminDashboardSummary {
  const r = asRec(raw);
  const recent = asArr(r.recent_orders).map(mapLiveOrder);
  const lowStock = asArr(r.low_stock_items).map((item) => {
    const lr = asRec(item);
    return {
      product_id: asStr(lr.product_id),
      product_name: asStr(lr.product_name),
      variant_id: asStr(lr.variant_id),
      sku: asStr(lr.sku),
      color_name: asStr(lr.color_name),
      size_label: asStr(lr.size_label),
      stock_qty: Math.max(0, asNum(lr.stock_qty, 0)),
    };
  });
  return {
    today_revenue: Math.max(0, asNum(r.revenue_today, 0)),
    orders_to_process: Math.max(0, asNum(r.orders_to_process, 0)),
    total_vip_members: Math.max(0, asNum(r.total_vip_members, 0)),
    low_stock_sku_count: Math.max(0, asNum(r.low_stock_sku_count, 0)),
    recent_orders: recent,
    low_stock_variants: lowStock,
    wa_opt_in_count: Math.max(0, asNum(r.wa_opt_in_count, 0)),
    vip_threshold_amount: Math.max(1, vipThresholdAmount),
  };
}

export function mapLiveAdminSettings(raw: unknown): AdminSettings {
  const r = asRec(raw);
  const s = r.settings ? asRec(r.settings) : r;
  return {
    vip_threshold_amount: Math.max(100_000, asNum(s.vip_threshold_amount, 2_500_000)),
    payment_expire_minutes: Math.max(10, asNum(s.payment_expire_minutes, 60)),
    default_shipping_etd_days: Math.max(1, asNum(s.default_shipping_etd_days, 3)),
    auto_complete_grace_hours: Math.max(1, asNum(s.auto_complete_grace_hours, 48)),
    failed_order_retention_days: Math.max(1, asNum(s.failed_order_retention_days, 30)),
    warehouse_origin_label: asStr(
      s.warehouse_origin_label,
      "Bandung, Jawa Barat (40115)",
    ),
    cs_wa_number: asStr(s.cs_wa_number, "6281200000000"),
    topbar_announcement: asStr(s.topbar_announcement),
  };
}

export function mapLiveAuditLog(raw: unknown): AuditLogItem {
  const r = asRec(raw);
  const et = asStr(r.entity_type, "SETTINGS");
  const entityType: AuditEntityType =
    et === "ORDER" ||
    et === "PRODUCT" ||
    et === "VOUCHER" ||
    et === "CUSTOMER" ||
    et === "CMS" ||
    et === "SETTINGS"
      ? et
      : "SETTINGS";
  return {
    id: asStr(r.id),
    actor_name: asStr(r.actor_name, "Admin Kofu"),
    actor_username: asStr(r.actor_username, "admin_kofu"),
    action: asStr(r.action),
    entity_type: entityType,
    entity_id: asStr(r.entity_id),
    summary: asStr(r.summary),
    reason: asOptStr(r.reason),
    created_at: asStr(r.created_at),
  };
}
