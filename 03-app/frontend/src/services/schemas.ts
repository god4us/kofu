import { z } from "zod";

export const UserRoleSchema = z.enum(["GUEST", "MEMBER", "MEMBER_VIP", "ADMIN"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const ReleasePhaseSchema = z.enum([
  "OPEN",
  "VIP_EARLY_ACCESS",
  "COMING_SOON",
]);
export type ReleasePhase = z.infer<typeof ReleasePhaseSchema>;

export const ProductTagSchema = z.enum([
  "NEW_DROP",
  "BESTSELLER",
  "CLEARANCE",
  "REGULAR",
]);
export type ProductTag = z.infer<typeof ProductTagSchema>;

export const CategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  image_url: z.string().nullable(),
  sort_order: z.number().int(),
  is_active: z.boolean(),
});
export type Category = z.infer<typeof CategorySchema>;

export const SizeGuideRowSchema = z.object({
  size: z.string(),
  age_range: z.string(),
  chest_cm: z.string(),
  length_cm: z.string(),
  waist_cm: z.string().optional(),
});

export const SizeGuideSchema = z.object({
  id: z.string(),
  name: z.string(),
  columns: z.array(z.string()),
  rows: z.array(SizeGuideRowSchema),
  notes: z.string(),
});
export type SizeGuide = z.infer<typeof SizeGuideSchema>;

export const ProductVariantSchema = z.object({
  id: z.string(),
  sku: z.string(),
  color_name: z.string(),
  color_hex: z.string(),
  size_label: z.string(),
  weight_grams: z.number().int().positive(),
  price_regular: z.number().int().positive(),
  price_vip: z.number().int().positive(),
  stock_qty: z.number().int().min(0),
  is_active: z.boolean(),
});
export type ProductVariant = z.infer<typeof ProductVariantSchema>;

export const ProductImageSchema = z.object({
  id: z.string(),
  image_url: z.string(),
  alt_text: z.string().default(""),
  sort_order: z.number().int().default(0),
  is_primary: z.boolean().default(false),
});
export type ProductImageItem = z.infer<typeof ProductImageSchema>;

export const ColorSwatchSchema = z.object({
  name: z.string(),
  hex: z.string(),
});
export type ColorSwatch = z.infer<typeof ColorSwatchSchema>;

export const ProductSchema = z.object({
  id: z.string(),
  category_id: z.string(),
  category_name: z.string(),
  size_guide_id: z.string(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  image_url: z.string().nullable(),
  gallery_urls: z.array(z.string()),
  images: z.array(ProductImageSchema).default([]),
  colors: z.array(ColorSwatchSchema).default([]),
  vip_release_at: z.string().nullable(),
  public_release_at: z.string().nullable(),
  release_phase: ReleasePhaseSchema,
  tag: ProductTagSchema,
  is_featured_drop: z.boolean(),
  is_bestseller: z.boolean(),
  is_clearance: z.boolean(),
  is_active: z.boolean(),
  variants: z.array(ProductVariantSchema).min(1),
});
export type Product = z.infer<typeof ProductSchema>;

export const BannerSchema = z.object({
  id: z.string(),
  badge_text: z.string(),
  title: z.string(),
  subtitle: z.string(),
  cta_label: z.string(),
  cta_href: z.string(),
  image_url_desktop: z.string().nullable(),
  image_url_mobile: z.string().nullable(),
  sort_order: z.number().int(),
  is_active: z.boolean(),
});
export type Banner = z.infer<typeof BannerSchema>;

export const VoucherSchema = z.object({
  id: z.string(),
  code: z.string(),
  title: z.string(),
  description: z.string(),
  discount_type: z.enum(["FIXED", "PERCENTAGE"]),
  discount_value: z.number().int().positive(),
  max_discount: z.number().int().positive().nullable(),
  min_order_amount: z.number().int().min(0),
  target_tier: z.enum(["ALL_MEMBERS", "VIP_ONLY"]),
  starts_at: z.string(),
  ends_at: z.string(),
  is_active: z.boolean(),
});
export type Voucher = z.infer<typeof VoucherSchema>;

export const FaqItemSchema = z.object({
  id: z.string(),
  category: z.string(),
  question: z.string(),
  answer: z.string(),
  sort_order: z.number().int(),
  is_active: z.boolean(),
});
export type FaqItem = z.infer<typeof FaqItemSchema>;

export const AppSettingsSchema = z.object({
  cs_wa_number: z.string(),
  vip_threshold_amount: z.number().int().positive(),
  order_expire_minutes: z.number().int().positive(),
  default_estimated_delivery_days: z.number().int().positive(),
  auto_complete_grace_hours: z.number().int().positive(),
  failed_order_retention_days: z.number().int().positive().default(30),
  warehouse_origin_label: z
    .string()
    .default("Gudang Kofu — Kebayoran Baru, Jakarta Selatan"),
  topbar_announcement: z.string(),
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const SessionUserSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  username: z.string(),
  wa_number: z.string(),
  role: UserRoleSchema,
  lifetime_spend: z.number().int().min(0),
  avatar_url: z.string().nullable(),
  wa_promo_opt_in: z.boolean(),
});
export type SessionUser = z.infer<typeof SessionUserSchema>;

export const StorefrontHomeSchema = z.object({
  server_time: z.string(),
  settings: AppSettingsSchema,
  hero_banner: BannerSchema.nullable(),
  banners: z.array(BannerSchema).default([]),
  categories: z.array(CategorySchema),
  drops_and_vip: z.array(ProductSchema),
  bestsellers: z.array(ProductSchema),
  clearance: z.array(ProductSchema),
  all_products: z.array(ProductSchema),
  active_vouchers: z.array(VoucherSchema),
});
export type StorefrontHomeData = z.infer<typeof StorefrontHomeSchema>;

export const CartItemInputSchema = z.object({
  variant_id: z.string().min(1),
  qty: z.number().int().min(1).max(99),
});
export type CartItemInput = z.infer<typeof CartItemInputSchema>;

export const CartItemSchema = z.object({
  id: z.string(),
  product_id: z.string(),
  product_name: z.string(),
  product_slug: z.string(),
  image_url: z.string().nullable(),
  variant_id: z.string(),
  sku: z.string(),
  color_name: z.string(),
  color_hex: z.string(),
  size_label: z.string(),
  weight_grams: z.number().int().positive(),
  price_regular: z.number().int().positive(),
  price_vip: z.number().int().positive(),
  unit_price: z.number().int().positive(),
  stock_qty: z.number().int().min(0),
  qty: z.number().int().min(1),
  line_total: z.number().int().min(0),
});
export type CartItem = z.infer<typeof CartItemSchema>;

export const CartSummarySchema = z.object({
  items: z.array(CartItemSchema),
  total_qty: z.number().int().min(0),
  subtotal: z.number().int().min(0),
  total_weight_grams: z.number().int().min(0),
});
export type CartSummary = z.infer<typeof CartSummarySchema>;

export const ProductSortSchema = z.enum([
  "newest",
  "price_asc",
  "price_desc",
  "release_soon",
]);
export type ProductSort = z.infer<typeof ProductSortSchema>;

export const ProductQuerySchema = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  size: z.string().optional(),
  release_phase: ReleasePhaseSchema.optional(),
  tag: z.enum(["clearance", "new_drop", "bestseller"]).optional(),
  in_stock_only: z.boolean().optional(),
  sort: ProductSortSchema.optional(),
  page: z.number().int().min(1).default(1),
  limit: z.number().int().min(1).max(60).default(12),
});
export type ProductQueryParams = z.infer<typeof ProductQuerySchema>;

export const ProductListResponseSchema = z.object({
  items: z.array(ProductSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  server_time: z.string(),
  categories: z.array(CategorySchema),
});
export type ProductListResponse = z.infer<typeof ProductListResponseSchema>;

export const ProductDetailResponseSchema = z.object({
  product: ProductSchema,
  size_guide: SizeGuideSchema.nullable(),
  can_purchase: z.boolean(),
  purchase_block_reason: z
    .enum(["OUT_OF_STOCK", "COMING_SOON", "VIP_ONLY", "ADMIN_BLOCKED"])
    .nullable(),
  related_products: z.array(ProductSchema).default([]),
  server_time: z.string(),
  cs_wa_number: z.string(),
  vip_threshold_amount: z.number().int().positive(),
});
export type ProductDetailResponse = z.infer<typeof ProductDetailResponseSchema>;

export const NotificationTypeSchema = z.enum(["ORDER", "VIP_UPGRADE", "DROP"]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const NotificationItemSchema = z.object({
  id: z.string(),
  type: NotificationTypeSchema,
  title: z.string(),
  body: z.string(),
  href: z.string(),
  is_read: z.boolean(),
  created_at: z.string(),
});
export type NotificationItem = z.infer<typeof NotificationItemSchema>;

export const NotificationListSchema = z.object({
  items: z.array(NotificationItemSchema),
  unread_count: z.number().int().min(0),
});
export type NotificationList = z.infer<typeof NotificationListSchema>;

// ==================== Auth, Profile & Addresses ====================

export const AccountStatusSchema = z.enum([
  "PENDING_WA_VERIFICATION",
  "ACTIVE",
  "SUSPENDED",
]);
export type AccountStatus = z.infer<typeof AccountStatusSchema>;

export const OtpPurposeSchema = z.enum(["REGISTER_VERIFY", "RESET_PASSWORD"]);
export type OtpPurpose = z.infer<typeof OtpPurposeSchema>;

const USERNAME_REGEX = /^[a-z0-9_]{4,30}$/;
const OTP_CODE_REGEX = /^[0-9]{6}$/;

export function isValidIndonesianWa(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  const normalized = digits.startsWith("62")
    ? digits
    : digits.startsWith("0")
      ? `62${digits.slice(1)}`
      : digits.startsWith("8")
        ? `62${digits}`
        : digits;
  return /^628\d{7,12}$/.test(normalized) && normalized.length >= 10 && normalized.length <= 15;
}

export const StrongPasswordSchema = z
  .string()
  .min(8, "Password minimal 8 karakter.")
  .max(72, "Password maksimal 72 karakter.")
  .refine(
    (val) => /[A-Za-z]/.test(val) && /\d/.test(val),
    "Password harus mengandung kombinasi huruf dan angka.",
  );

export const RegisterInputSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      USERNAME_REGEX,
      "Username 4–30 karakter, hanya huruf kecil, angka, atau garis bawah (_).",
    ),
  wa_number: z
    .string()
    .trim()
    .min(9, "Nomor WhatsApp tidak valid.")
    .refine(
      isValidIndonesianWa,
      "Gunakan nomor WhatsApp Indonesia yang valid (contoh: 081234567890).",
    ),
  password: StrongPasswordSchema,
  wa_promo_opt_in: z.boolean().default(true),
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const VerifyWaOtpInputSchema = z.object({
  wa_number: z.string().trim().min(9, "Nomor WhatsApp tidak valid."),
  otp_code: z
    .string()
    .trim()
    .regex(OTP_CODE_REGEX, "Kode OTP harus terdiri dari 6 digit angka."),
});
export type VerifyWaOtpInput = z.infer<typeof VerifyWaOtpInputSchema>;

export const ResendOtpInputSchema = z.object({
  wa_number: z.string().trim().min(9, "Nomor WhatsApp tidak valid."),
  purpose: OtpPurposeSchema,
});
export type ResendOtpInput = z.infer<typeof ResendOtpInputSchema>;

export const LoginInputSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Masukkan username atau nomor WhatsApp Anda."),
  password: z.string().min(1, "Password wajib diisi."),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

export const ForgotPasswordInputSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, "Masukkan username atau nomor WhatsApp terdaftar."),
});
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordInputSchema>;

export const ResetPasswordInputSchema = z.object({
  wa_number: z.string().trim().min(9, "Nomor WhatsApp tidak valid."),
  otp_code: z
    .string()
    .trim()
    .regex(OTP_CODE_REGEX, "Kode OTP harus terdiri dari 6 digit angka."),
  new_password: StrongPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordInputSchema>;

export const UserProfileSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  username: z.string(),
  wa_number: z.string(),
  role: UserRoleSchema,
  wa_promo_opt_in: z.boolean(),
  lifetime_spend: z.number().int().min(0),
  vip_threshold_amount: z.number().int().positive(),
  avatar_url: z.string().nullable(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const UpdateProfileInputSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Nama lengkap minimal 2 karakter.")
    .max(120, "Nama lengkap maksimal 120 karakter."),
  wa_promo_opt_in: z.boolean(),
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileInputSchema>;

export const ChangePasswordInputSchema = z.object({
  current_password: z.string().min(1, "Password saat ini wajib diisi."),
  new_password: StrongPasswordSchema,
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordInputSchema>;

export const ShippingDestinationSchema = z.object({
  province_id: z.string(),
  province_name: z.string(),
  city_id: z.string(),
  city_name: z.string(),
  district_id: z.string(),
  district_name: z.string(),
  postal_code: z.string(),
  label: z.string(),
});
export type ShippingDestination = z.infer<typeof ShippingDestinationSchema>;

export const AddressInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(2, "Label alamat minimal 2 karakter (contoh: Rumah Utama).")
    .max(50, "Label alamat maksimal 50 karakter."),
  recipient_name: z
    .string()
    .trim()
    .min(2, "Nama penerima minimal 2 karakter.")
    .max(120, "Nama penerima maksimal 120 karakter."),
  phone: z
    .string()
    .trim()
    .min(9, "Nomor telepon tidak valid.")
    .refine(
      isValidIndonesianWa,
      "Gunakan nomor HP Indonesia yang valid (contoh: 081234567890).",
    ),
  province_id: z.string().min(1, "Pilih kecamatan/kota tujuan terlebih dahulu."),
  province_name: z.string().min(1),
  city_id: z.string().min(1),
  city_name: z.string().min(1),
  district_id: z.string().min(1),
  district_name: z.string().min(1),
  postal_code: z.string().min(5, "Kode pos tidak valid."),
  address_detail: z
    .string()
    .trim()
    .min(8, "Alamat lengkap minimal 8 karakter.")
    .max(300, "Alamat lengkap maksimal 300 karakter."),
  is_default: z.boolean().default(false),
});
export type AddressInput = z.infer<typeof AddressInputSchema>;

export const AddressSchema = AddressInputSchema.extend({
  id: z.string(),
  user_id: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Address = z.infer<typeof AddressSchema>;

export const CartMergeResponseSchema = z.object({
  cart: CartSummarySchema,
  clamped_messages: z.array(z.string()).default([]),
});
export type CartMergeResult = z.infer<typeof CartMergeResponseSchema>;

// ==================== Checkout, Vouchers & Orders ====================

export const OrderStatusSchema = z.enum([
  "PENDING_PAYMENT",
  "PAID",
  "PROCESSED",
  "SHIPPED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const OrderGroupSchema = z.enum(["active", "completed", "failed"]);
export type OrderGroup = z.infer<typeof OrderGroupSchema>;

export const PaymentMethodSchema = z.enum([
  "qris",
  "bca_va",
  "bni_va",
  "bri_va",
  "mandiri_bill",
]);
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;

export const ShippingRateOptionSchema = z.object({
  courier_code: z.string(),
  courier_name: z.string(),
  courier_service: z.string(),
  service_name: z.string(),
  description: z.string(),
  cost: z.number().int().min(0),
  etd_days: z.number().int().positive(),
  etd_label: z.string(),
});
export type ShippingRateOption = z.infer<typeof ShippingRateOptionSchema>;

export const VoucherItemSchema = VoucherSchema;
export type VoucherItem = Voucher;

export const VoucherValidationResultSchema = z.object({
  voucher: VoucherSchema,
  subtotal: z.number().int().min(0),
  discount_amount: z.number().int().min(0),
});
export type VoucherValidationResult = z.infer<
  typeof VoucherValidationResultSchema
>;

export const OrderItemSchema = z.object({
  id: z.string(),
  product_id: z.string(),
  product_slug: z.string(),
  variant_id: z.string(),
  product_name_snapshot: z.string(),
  sku_snapshot: z.string(),
  color_snapshot: z.string(),
  color_hex_snapshot: z.string(),
  size_snapshot: z.string(),
  image_url_snapshot: z.string().nullable(),
  unit_price: z.number().int().positive(),
  qty: z.number().int().positive(),
  weight_grams: z.number().int().positive(),
  line_total: z.number().int().min(0),
});
export type OrderItem = z.infer<typeof OrderItemSchema>;

export const OrderShippingAddressSnapshotSchema = z.object({
  label: z.string(),
  recipient_name: z.string(),
  phone: z.string(),
  province_name: z.string(),
  city_name: z.string(),
  district_name: z.string(),
  postal_code: z.string(),
  address_detail: z.string(),
});
export type OrderShippingAddressSnapshot = z.infer<
  typeof OrderShippingAddressSnapshotSchema
>;

export const OrderPaymentInstructionSchema = z.object({
  provider: z.string(),
  method: PaymentMethodSchema,
  method_label: z.string(),
  bank_name: z.string().nullable(),
  va_number: z.string().nullable(),
  bill_code: z.string().nullable(),
  qris_payload: z.string().nullable(),
  amount: z.number().int().min(0),
  expires_at: z.string(),
  paid_at: z.string().nullable(),
});
export type OrderPaymentInstruction = z.infer<
  typeof OrderPaymentInstructionSchema
>;

export const OrderDetailSchema = z.object({
  id: z.string(),
  order_number: z.string(),
  user_id: z.string(),
  status: OrderStatusSchema,
  applied_tier: z.enum(["MEMBER", "MEMBER_VIP"]),
  subtotal: z.number().int().min(0),
  discount_amount: z.number().int().min(0),
  shipping_cost: z.number().int().min(0),
  grand_total: z.number().int().min(0),
  exp_eligible_amount: z.number().int().min(0),
  voucher_code_snapshot: z.string().nullable(),
  notes: z.string().nullable(),
  shipping_address: OrderShippingAddressSnapshotSchema,
  courier_code: z.string(),
  courier_name: z.string(),
  courier_service: z.string(),
  tracking_number: z.string().nullable(),
  estimated_delivery_days: z.number().int().positive(),
  expires_at: z.string(),
  paid_at: z.string().nullable(),
  shipped_at: z.string().nullable(),
  auto_complete_at: z.string().nullable(),
  is_auto_complete_held: z.boolean(),
  hold_reason: z.string().nullable(),
  completed_at: z.string().nullable(),
  cancelled_at: z.string().nullable(),
  cancel_reason: z.string().nullable(),
  version: z.number().int().positive(),
  created_at: z.string(),
  updated_at: z.string(),
  items: z.array(OrderItemSchema).min(1),
  payment: OrderPaymentInstructionSchema,
});
export type OrderDetail = z.infer<typeof OrderDetailSchema>;

export const CreateOrderInputSchema = z.object({
  address_id: z.string().min(1, "Pilih alamat pengiriman terlebih dahulu."),
  courier_code: z.string().min(1, "Pilih kurir pengiriman terlebih dahulu."),
  courier_service: z
    .string()
    .min(1, "Pilih layanan kurir pengiriman terlebih dahulu."),
  voucher_code: z.string().trim().max(40).nullable().optional(),
  payment_method: PaymentMethodSchema,
  notes: z
    .string()
    .trim()
    .max(300, "Catatan pesanan maksimal 300 karakter.")
    .nullable()
    .optional(),
});
export type CreateOrderInput = z.infer<typeof CreateOrderInputSchema>;

export const OrderCountsSchema = z.object({
  active: z.number().int().min(0),
  completed: z.number().int().min(0),
  failed: z.number().int().min(0),
});
export type OrderCounts = z.infer<typeof OrderCountsSchema>;

export const OrderListResponseSchema = z.object({
  items: z.array(OrderDetailSchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  counts: OrderCountsSchema,
});
export type OrderListResponse = z.infer<typeof OrderListResponseSchema>;

export const ReorderAddedItemSchema = z.object({
  variant_id: z.string(),
  product_name: z.string(),
  color_name: z.string(),
  size_label: z.string(),
  qty: z.number().int().positive(),
  image_url: z.string().nullable(),
});
export type ReorderAddedItem = z.infer<typeof ReorderAddedItemSchema>;

export const ReorderUnavailableReasonSchema = z.enum([
  "OUT_OF_STOCK",
  "VIP_ONLY",
  "COMING_SOON",
  "INACTIVE",
]);
export type ReorderUnavailableReason = z.infer<
  typeof ReorderUnavailableReasonSchema
>;

export const ReorderUnavailableItemSchema = z.object({
  product_name: z.string(),
  color_name: z.string(),
  size_label: z.string(),
  reason_code: ReorderUnavailableReasonSchema,
  reason_label: z.string(),
});
export type ReorderUnavailableItem = z.infer<
  typeof ReorderUnavailableItemSchema
>;

export const ReorderResultSchema = z.object({
  added_items: z.array(ReorderAddedItemSchema),
  unavailable_items: z.array(ReorderUnavailableItemSchema),
  total_added_qty: z.number().int().min(0),
});
export type ReorderResult = z.infer<typeof ReorderResultSchema>;

export const CompleteOrderResultSchema = z.object({
  order: OrderDetailSchema,
  exp_added: z.number().int().min(0),
  new_lifetime_spend: z.number().int().min(0),
  upgraded_to_vip: z.boolean(),
});
export type CompleteOrderResult = z.infer<typeof CompleteOrderResultSchema>;

// ==================== Admin Portal (W018–W025) ====================

export const AuditEntityTypeSchema = z.enum([
  "ORDER",
  "PRODUCT",
  "VOUCHER",
  "CUSTOMER",
  "CMS",
  "SETTINGS",
]);
export type AuditEntityType = z.infer<typeof AuditEntityTypeSchema>;

export const AuditLogItemSchema = z.object({
  id: z.string(),
  actor_name: z.string(),
  actor_username: z.string(),
  action: z.string(),
  entity_type: AuditEntityTypeSchema,
  entity_id: z.string(),
  summary: z.string(),
  reason: z.string().nullable(),
  created_at: z.string(),
});
export type AuditLogItem = z.infer<typeof AuditLogItemSchema>;

export const LowStockVariantItemSchema = z.object({
  product_id: z.string(),
  product_name: z.string(),
  variant_id: z.string(),
  sku: z.string(),
  color_name: z.string(),
  size_label: z.string(),
  stock_qty: z.number().int().min(0),
});
export type LowStockVariantItem = z.infer<typeof LowStockVariantItemSchema>;

export const AdminDashboardSummarySchema = z.object({
  today_revenue: z.number().int().min(0),
  orders_to_process: z.number().int().min(0),
  total_vip_members: z.number().int().min(0),
  low_stock_sku_count: z.number().int().min(0),
  recent_orders: z.array(OrderDetailSchema),
  low_stock_variants: z.array(LowStockVariantItemSchema),
  wa_opt_in_count: z.number().int().min(0),
  vip_threshold_amount: z.number().int().positive(),
});
export type AdminDashboardSummary = z.infer<typeof AdminDashboardSummarySchema>;

export const AdminProductVariantInputSchema = z.object({
  id: z.string().optional(),
  sku: z.string().trim().min(2, "Kode varian wajib diisi."),
  color_name: z.string().trim().min(1, "Nama warna wajib diisi."),
  color_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/, "Kode warna hex tidak valid."),
  size_label: z.string().trim().min(1, "Ukuran wajib diisi."),
  weight_grams: z.number().int().positive("Berat wajib > 0 gram."),
  price_regular: z.number().int().positive("Harga reguler wajib > 0."),
  price_vip: z.number().int().positive("Harga VIP wajib > 0."),
  stock_qty: z.number().int().min(0, "Stok tidak boleh negatif."),
  is_active: z.boolean().default(true),
});
export type AdminProductVariantInput = z.infer<
  typeof AdminProductVariantInputSchema
>;

export const AdminProductInputSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().trim().min(2, "Nama produk minimal 2 karakter.").max(160),
    category_id: z.string().min(1, "Pilih kategori produk."),
    size_guide_id: z.string().min(1, "Pilih panduan ukuran."),
    description: z.string().trim().min(10, "Deskripsi minimal 10 karakter."),
    image_url: z.string().min(1, "Minimal 1 foto produk wajib diunggah."),
    gallery_urls: z
      .array(z.string().min(1))
      .min(1, "Minimal 1 foto produk wajib diunggah.")
      .max(5, "Maksimal 5 foto produk yang diperbolehkan."),
    is_scheduled: z.boolean().default(false),
    vip_release_at: z.string().nullable().optional(),
    public_release_at: z.string().nullable().optional(),
    tag: ProductTagSchema.default("REGULAR"),
    is_featured_drop: z.boolean().default(false),
    is_bestseller: z.boolean().default(false),
    is_clearance: z.boolean().default(false),
    is_active: z.boolean().default(true),
    variants: z
      .array(AdminProductVariantInputSchema)
      .min(1, "Minimal 1 varian produk wajib ditambahkan."),
  })
  .superRefine((val, ctx) => {
    for (let i = 0; i < val.variants.length; i++) {
      const v = val.variants[i];
      if (v && v.price_vip > v.price_regular) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Harga VIP tidak boleh melebihi harga reguler pada baris ${i + 1}.`,
          path: ["variants", i, "price_vip"],
        });
      }
    }
    if (val.is_scheduled && val.vip_release_at && val.public_release_at) {
      if (Date.parse(val.vip_release_at) > Date.parse(val.public_release_at)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "Waktu Akses Awal VIP harus lebih awal atau sama dengan Rilis Umum.",
          path: ["vip_release_at"],
        });
      }
    }
  });
export type AdminProductInput = z.infer<typeof AdminProductInputSchema>;

export const AdminVoucherInputSchema = z
  .object({
    id: z.string().optional(),
    code: z
      .string()
      .trim()
      .min(3, "Kode voucher minimal 3 karakter.")
      .max(40, "Kode voucher maksimal 40 karakter."),
    title: z.string().trim().min(3, "Judul promo minimal 3 karakter."),
    description: z.string().trim().min(5, "Deskripsi promo minimal 5 karakter."),
    discount_type: z.enum(["FIXED", "PERCENTAGE"]),
    discount_value: z.number().int().positive("Nilai diskon harus lebih dari 0."),
    max_discount: z.number().int().positive().nullable().optional(),
    min_order_amount: z.number().int().min(0).default(0),
    target_tier: z.enum(["ALL_MEMBERS", "VIP_ONLY"]),
    starts_at: z.string().min(1, "Tanggal mulai wajib diisi."),
    ends_at: z.string().min(1, "Tanggal berakhir wajib diisi."),
    is_active: z.boolean().default(true),
  })
  .superRefine((val, ctx) => {
    if (Date.parse(val.starts_at) >= Date.parse(val.ends_at)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Waktu berakhir harus setelah waktu mulai.",
        path: ["ends_at"],
      });
    }
    if (val.discount_type === "PERCENTAGE" && val.discount_value > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Diskon persentase maksimal 100%.",
        path: ["discount_value"],
      });
    }
  });
export type AdminVoucherInput = z.infer<typeof AdminVoucherInputSchema>;

export const AdminCustomerItemSchema = z.object({
  id: z.string(),
  full_name: z.string(),
  username: z.string(),
  wa_number: z.string(),
  role: z.enum(["MEMBER", "MEMBER_VIP"]),
  status: AccountStatusSchema,
  lifetime_spend: z.number().int().min(0),
  wa_promo_opt_in: z.boolean(),
  order_count: z.number().int().min(0),
  avatar_url: z.string().nullable(),
});
export type AdminCustomerItem = z.infer<typeof AdminCustomerItemSchema>;

export const BannerInputSchema = z.object({
  id: z.string().optional(),
  badge_text: z.string().trim().min(2, "Badge wajib diisi."),
  title: z.string().trim().min(4, "Judul banner minimal 4 karakter."),
  subtitle: z.string().trim().min(6, "Subjudul minimal 6 karakter."),
  cta_label: z.string().trim().min(2, "Label tombol wajib diisi."),
  cta_href: z.string().trim().min(1, "Tautan tombol wajib diisi."),
  image_url_desktop: z.string().min(1, "URL gambar desktop wajib diisi."),
  image_url_mobile: z.string().min(1, "URL gambar mobile wajib diisi."),
  sort_order: z.number().int().min(0).default(1),
  is_active: z.boolean().default(true),
});
export type BannerInput = z.infer<typeof BannerInputSchema>;

export const FaqInputSchema = z.object({
  id: z.string().optional(),
  category: z.string().trim().min(2, "Kategori wajib diisi."),
  question: z.string().trim().min(5, "Pertanyaan minimal 5 karakter."),
  answer: z.string().trim().min(8, "Jawaban minimal 8 karakter."),
  sort_order: z.number().int().min(0).default(1),
  is_active: z.boolean().default(true),
});
export type FaqInput = z.infer<typeof FaqInputSchema>;

export const CategoryInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(80),
  slug: z.string().trim().optional(),
  image_url: z.string().optional(),
  sort_order: z.number().int().min(0).default(1),
  is_active: z.boolean().default(true),
});
export type CategoryInput = z.infer<typeof CategoryInputSchema>;

export const SizeGuideInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(3, "Nama panduan ukuran wajib diisi."),
  columns: z.array(z.string().min(1)).min(2),
  rows: z.array(SizeGuideRowSchema).min(1, "Minimal 1 baris ukuran."),
  notes: z.string().trim().default(""),
});
export type SizeGuideInput = z.infer<typeof SizeGuideInputSchema>;

export const AdminCmsDataSchema = z.object({
  topbar_announcement: z.string(),
  cs_wa_number: z.string(),
  banners: z.array(BannerSchema),
  faqs: z.array(FaqItemSchema),
  categories: z.array(CategorySchema),
  size_guides: z.array(SizeGuideSchema),
});
export type AdminCmsData = z.infer<typeof AdminCmsDataSchema>;

export const AdminSettingsSchema = z.object({
  vip_threshold_amount: z.number().int().positive(),
  payment_expire_minutes: z.number().int().positive(),
  default_shipping_etd_days: z.number().int().positive(),
  auto_complete_grace_hours: z.number().int().positive(),
  failed_order_retention_days: z.number().int().positive(),
  warehouse_origin_label: z.string().min(3),
  cs_wa_number: z.string().min(8),
  topbar_announcement: z.string(),
});
export type AdminSettings = z.infer<typeof AdminSettingsSchema>;

export const AdminSettingsInputSchema = z.object({
  vip_threshold_amount: z
    .number()
    .int()
    .min(100_000, "Ambang VIP minimal Rp 100.000."),
  payment_expire_minutes: z
    .number()
    .int()
    .min(15, "Batas bayar minimal 15 menit.")
    .max(1440, "Batas bayar maksimal 24 jam (1440 menit)."),
  default_shipping_etd_days: z
    .number()
    .int()
    .min(1, "Estimasi tiba minimal 1 hari.")
    .max(14, "Estimasi tiba maksimal 14 hari."),
  auto_complete_grace_hours: z
    .number()
    .int()
    .min(12, "Masa tunggu minimal 12 jam.")
    .max(168, "Masa tunggu maksimal 168 jam (7 hari)."),
  failed_order_retention_days: z
    .number()
    .int()
    .min(7, "Retensi minimal 7 hari.")
    .max(365, "Retensi maksimal 365 hari."),
  warehouse_origin_label: z
    .string()
    .trim()
    .min(3, "Label asal gudang wajib diisi."),
  cs_wa_number: z
    .string()
    .trim()
    .min(9, "Nomor WA CS tidak valid.")
    .refine(isValidIndonesianWa, "Gunakan nomor WhatsApp Indonesia yang valid."),
  topbar_announcement: z.string().trim().max(220),
});
export type AdminSettingsInput = z.infer<typeof AdminSettingsInputSchema>;

export function resolveReleasePhase(
  vipReleaseAt: string | null,
  publicReleaseAt: string | null,
  referenceNowMs = Date.now(),
): ReleasePhase {
  const vipMs = vipReleaseAt ? Date.parse(vipReleaseAt) : Number.NaN;
  const pubMs = publicReleaseAt ? Date.parse(publicReleaseAt) : Number.NaN;

  if (!Number.isNaN(vipMs) && referenceNowMs < vipMs) {
    return "COMING_SOON";
  }
  if (!Number.isNaN(pubMs) && referenceNowMs < pubMs) {
    return !Number.isNaN(vipMs) && referenceNowMs >= vipMs
      ? "VIP_EARLY_ACCESS"
      : "COMING_SOON";
  }
  return "OPEN";
}
