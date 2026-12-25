CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. Identity, Auth, OTP, Refresh Tokens & Addresses
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name VARCHAR(120) NOT NULL,
    username VARCHAR(30) NOT NULL,
    wa_number VARCHAR(20) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('MEMBER', 'MEMBER_VIP', 'ADMIN')),
    status VARCHAR(30) NOT NULL DEFAULT 'PENDING_WA_VERIFICATION'
        CHECK (status IN ('PENDING_WA_VERIFICATION', 'ACTIVE', 'SUSPENDED')),
    wa_promo_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
    lifetime_spend BIGINT NOT NULL DEFAULT 0 CHECK (lifetime_spend >= 0),
    avatar_url TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_users_username UNIQUE (username),
    CONSTRAINT uq_users_wa_number UNIQUE (wa_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_username_lower ON users (LOWER(username));
CREATE INDEX IF NOT EXISTS idx_users_role_optin ON users (role, wa_promo_opt_in);
CREATE INDEX IF NOT EXISTS idx_users_status ON users (status);

CREATE TABLE IF NOT EXISTS wa_otps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    wa_number VARCHAR(20) NOT NULL,
    purpose VARCHAR(30) NOT NULL CHECK (purpose IN ('REGISTER', 'RESET_PASSWORD')),
    otp_hash TEXT NOT NULL,
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= 5),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_otps_user_id ON wa_otps (user_id);
CREATE INDEX IF NOT EXISTS idx_wa_otps_lookup ON wa_otps (wa_number, purpose, created_at DESC);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    device_info TEXT NOT NULL DEFAULT '',
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_active
    ON refresh_tokens (user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS user_addresses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    label VARCHAR(50) NOT NULL,
    recipient_name VARCHAR(120) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    province_id VARCHAR(20) NOT NULL,
    province_name VARCHAR(80) NOT NULL,
    city_id VARCHAR(20) NOT NULL,
    city_name VARCHAR(80) NOT NULL,
    district_id VARCHAR(20) NOT NULL,
    district_name VARCHAR(80) NOT NULL,
    postal_code VARCHAR(10) NOT NULL,
    address_detail TEXT NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_default_address
    ON user_addresses (user_id) WHERE is_default = TRUE;
CREATE INDEX IF NOT EXISTS idx_user_addresses_user_id ON user_addresses (user_id, updated_at DESC);

-- ============================================================
-- 2. Catalog, Size Guides, Products, Images & Variants
-- ============================================================

CREATE TABLE IF NOT EXISTS categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(80) NOT NULL,
    slug VARCHAR(100) NOT NULL UNIQUE,
    image_url TEXT NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_categories_active_sort ON categories (is_active, sort_order);

CREATE TABLE IF NOT EXISTS size_guides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    columns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    rows_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    notes TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category_id UUID NOT NULL REFERENCES categories(id),
    size_guide_id UUID NULL REFERENCES size_guides(id),
    name VARCHAR(160) NOT NULL,
    slug VARCHAR(180) NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    tag VARCHAR(20) NOT NULL DEFAULT 'REGULAR'
        CHECK (tag IN ('NEW_DROP', 'BESTSELLER', 'CLEARANCE', 'REGULAR')),
    vip_release_at TIMESTAMPTZ NULL,
    public_release_at TIMESTAMPTZ NULL,
    is_featured BOOLEAN NOT NULL DEFAULT FALSE,
    is_bestseller BOOLEAN NOT NULL DEFAULT FALSE,
    is_clearance BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_products_release_order
        CHECK (vip_release_at IS NULL OR public_release_at IS NULL OR vip_release_at <= public_release_at)
);

CREATE INDEX IF NOT EXISTS idx_products_category_id ON products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_size_guide_id ON products (size_guide_id);
CREATE INDEX IF NOT EXISTS idx_products_catalog ON products (is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_release ON products (vip_release_at, public_release_at);

CREATE TABLE IF NOT EXISTS product_images (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    image_url TEXT NOT NULL,
    alt_text VARCHAR(160) NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images (product_id, sort_order);

CREATE TABLE IF NOT EXISTS product_variants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    sku VARCHAR(64) NOT NULL UNIQUE,
    color_name VARCHAR(50) NOT NULL,
    color_hex VARCHAR(7) NOT NULL DEFAULT '#171516',
    size_label VARCHAR(20) NOT NULL,
    weight_grams INT NOT NULL CHECK (weight_grams > 0),
    price_regular BIGINT NOT NULL CHECK (price_regular > 0),
    price_vip BIGINT NOT NULL CHECK (price_vip > 0 AND price_vip <= price_regular),
    stock_qty INT NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants (product_id, is_active);

-- ============================================================
-- 3. Persistent Cart & Shipping Cache
-- ============================================================

CREATE TABLE IF NOT EXISTS carts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cart_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cart_id UUID NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
    variant_id UUID NOT NULL REFERENCES product_variants(id),
    qty INT NOT NULL CHECK (qty > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_cart_variant UNIQUE (cart_id, variant_id)
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_variant_id ON cart_items (variant_id);

CREATE TABLE IF NOT EXISTS shipping_rate_cache (
    cache_key VARCHAR(120) PRIMARY KEY,
    provider VARCHAR(30) NOT NULL,
    rates_json JSONB NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shipping_rate_cache_expires ON shipping_rate_cache (expires_at);

-- ============================================================
-- 4. Vouchers, Orders, Payments & Idempotency
-- ============================================================

CREATE TABLE IF NOT EXISTS vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL,
    title VARCHAR(120) NOT NULL DEFAULT '',
    description VARCHAR(200) NOT NULL DEFAULT '',
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('FIXED', 'PERCENTAGE')),
    discount_value BIGINT NOT NULL CHECK (discount_value > 0),
    max_discount BIGINT NULL,
    min_order_amount BIGINT NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
    target_role VARCHAR(20) NOT NULL CHECK (target_role IN ('ALL_MEMBERS', 'VIP_ONLY')),
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_vouchers_window CHECK (starts_at < ends_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_vouchers_upper_code ON vouchers (UPPER(code));
CREATE INDEX IF NOT EXISTS idx_vouchers_active_window ON vouchers (is_active, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number VARCHAR(30) NOT NULL UNIQUE,
    user_id UUID NOT NULL REFERENCES users(id),
    status VARCHAR(30) NOT NULL CHECK (status IN (
        'PENDING_PAYMENT', 'PAID', 'PROCESSED', 'SHIPPED',
        'COMPLETED', 'CANCELLED', 'EXPIRED'
    )),
    applied_tier VARCHAR(20) NOT NULL CHECK (applied_tier IN ('MEMBER', 'MEMBER_VIP')),
    subtotal BIGINT NOT NULL CHECK (subtotal >= 0),
    discount_amount BIGINT NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
    shipping_cost BIGINT NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
    grand_total BIGINT NOT NULL CHECK (grand_total >= 0),
    exp_eligible_amount BIGINT NOT NULL DEFAULT 0 CHECK (exp_eligible_amount >= 0),
    voucher_id UUID NULL REFERENCES vouchers(id),
    voucher_code_snapshot VARCHAR(40) NULL,
    notes TEXT NULL,
    shipping_address_json JSONB NOT NULL,
    courier_code VARCHAR(30) NOT NULL,
    courier_name VARCHAR(60) NOT NULL DEFAULT '',
    courier_service VARCHAR(60) NOT NULL,
    tracking_number VARCHAR(80) NULL,
    estimated_delivery_days INT NOT NULL DEFAULT 3 CHECK (estimated_delivery_days > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ NULL,
    shipped_at TIMESTAMPTZ NULL,
    auto_complete_at TIMESTAMPTZ NULL,
    is_auto_complete_held BOOLEAN NOT NULL DEFAULT FALSE,
    hold_reason TEXT NULL,
    completed_at TIMESTAMPTZ NULL,
    cancelled_at TIMESTAMPTZ NULL,
    cancel_reason TEXT NULL,
    version INT NOT NULL DEFAULT 1 CHECK (version > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_created ON orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_voucher_id ON orders (voucher_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_expire_scan
    ON orders (expires_at) WHERE status = 'PENDING_PAYMENT';
CREATE INDEX IF NOT EXISTS idx_orders_autocomplete_scan
    ON orders (auto_complete_at) WHERE status = 'SHIPPED' AND is_auto_complete_held = FALSE;
CREATE INDEX IF NOT EXISTS idx_orders_cleanup_scan
    ON orders (updated_at) WHERE status IN ('CANCELLED', 'EXPIRED');

CREATE TABLE IF NOT EXISTS order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(id),
    product_slug VARCHAR(180) NOT NULL DEFAULT '',
    variant_id UUID NOT NULL REFERENCES product_variants(id),
    product_name_snapshot VARCHAR(160) NOT NULL,
    sku_snapshot VARCHAR(64) NOT NULL,
    color_snapshot VARCHAR(50) NOT NULL,
    color_hex_snapshot VARCHAR(7) NOT NULL DEFAULT '#171516',
    size_snapshot VARCHAR(20) NOT NULL,
    image_url_snapshot TEXT NOT NULL DEFAULT '',
    unit_price BIGINT NOT NULL CHECK (unit_price > 0),
    qty INT NOT NULL CHECK (qty > 0),
    weight_grams INT NOT NULL CHECK (weight_grams > 0),
    line_total BIGINT NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON order_items (product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_variant_id ON order_items (variant_id);

CREATE TABLE IF NOT EXISTS payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    provider VARCHAR(30) NOT NULL,
    method VARCHAR(40) NOT NULL,
    external_id VARCHAR(120) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount >= 0),
    status VARCHAR(30) NOT NULL,
    instruction_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_webhook_json JSONB NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    paid_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_payments_provider_external UNIQUE (provider, external_id)
);

CREATE INDEX IF NOT EXISTS idx_payments_order ON payments (order_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key VARCHAR(100) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    response_status INT NULL,
    response_body JSONB NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, key)
);

CREATE INDEX IF NOT EXISTS idx_idempotency_expires ON idempotency_keys (expires_at);

-- ============================================================
-- 5. Tier History, Notifications, CMS, Settings & Audit Logs
-- ============================================================

CREATE TABLE IF NOT EXISTS tier_histories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    old_role VARCHAR(20) NOT NULL,
    new_role VARCHAR(20) NOT NULL,
    trigger_type VARCHAR(30) NOT NULL CHECK (trigger_type IN ('AUTO_UPGRADE', 'ADMIN_OVERRIDE')),
    order_id UUID NULL REFERENCES orders(id) ON DELETE SET NULL,
    changed_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tier_histories_user ON tier_histories (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tier_histories_order_id ON tier_histories (order_id);
CREATE INDEX IF NOT EXISTS idx_tier_histories_changed_by ON tier_histories (changed_by);

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(40) NOT NULL,
    title VARCHAR(140) NOT NULL,
    body TEXT NOT NULL,
    href VARCHAR(200) NOT NULL DEFAULT '/',
    reference_id UUID NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
    ON notifications (user_id, is_read, created_at DESC);

CREATE TABLE IF NOT EXISTS cms_banners (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    badge_text VARCHAR(80) NOT NULL DEFAULT '',
    title VARCHAR(180) NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    cta_label VARCHAR(80) NOT NULL DEFAULT 'Jelajahi Koleksi',
    cta_href VARCHAR(200) NOT NULL DEFAULT '/catalog',
    image_url_desktop TEXT NOT NULL,
    image_url_mobile TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cms_banners_active_sort ON cms_banners (is_active, sort_order);

CREATE TABLE IF NOT EXISTS cms_faqs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(80) NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cms_faqs_active_sort ON cms_faqs (is_active, sort_order);

CREATE TABLE IF NOT EXISTS app_settings (
    key VARCHAR(80) PRIMARY KEY,
    value_json JSONB NOT NULL,
    updated_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_settings_updated_by ON app_settings (updated_by);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    actor_name VARCHAR(120) NOT NULL DEFAULT '',
    actor_username VARCHAR(30) NOT NULL DEFAULT '',
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_id VARCHAR(64) NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    before_json JSONB NULL,
    after_json JSONB NULL,
    reason TEXT NULL,
    ip_address VARCHAR(45) NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON audit_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity_type, entity_id);

-- ============================================================
-- 6. Row-Level Security (Deny-all for anon/authenticated public roles)
-- Backend Go API connects with its dedicated DB role; enabling RLS without
-- permissive public policies prevents accidental exposure if hosted on Supabase.
-- ============================================================

DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'users', 'wa_otps', 'refresh_tokens', 'user_addresses',
        'categories', 'size_guides', 'products', 'product_images',
        'product_variants', 'carts', 'cart_items', 'shipping_rate_cache',
        'vouchers', 'orders', 'order_items', 'payments', 'idempotency_keys',
        'tier_histories', 'notifications', 'cms_banners', 'cms_faqs',
        'app_settings', 'audit_logs'
    ] LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    END LOOP;
END $$;
