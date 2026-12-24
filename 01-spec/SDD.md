# `01-spec/SDD.md` — Kofu (`PRJ-02`) v1.0

> **Standar Acuan:** IEEE 1016 + C4 Model + STRIDE + MADR + ISO 25010  
> **Status:** Spec Locked v1.0 (Stage 1)  
> **Project ID:** `PRJ-02` — Kofu (Kids Clothing D2C)

---

## 1. Arsitektur Sistem — C4 Model

### Level 1 — System Context Diagram

```mermaid
C4Context
    title System Context — Kofu D2C Kids Clothing (PRJ-02)

    Person(guest, "Guest", "Pengunjung publik (melihat katalog, countdown drop, FAQ, keranjang lokal)")
    Person(member, "Member & Member VIP", "Pelanggan terverifikasi WA (checkout, keranjang lintas device, akses awal VIP)")
    Person(admin, "Admin Kofu", "Pemilik usaha / operasional (kelola CMS, produk, voucher, order, pelanggan, pengaturan)")

    System(kofu, "Kofu Platform (PRJ-02)", "Mobile-First D2C Storefront + Web Admin + REST API + Background Workers")

    System_Ext(payment_gw, "Payment Gateway (Default: Midtrans)", "QRIS & Virtual Account + Webhook status pembayaran (via PaymentAdapter)")
    System_Ext(shipping_api, "Shipping API (Default: RajaOngkir/Komerce)", "Kalkulasi tarif ongkir domestik (via ShippingAdapter + Cache)")
    System_Ext(wa_provider, "WhatsApp OTP Provider", "Pengiriman kode OTP registrasi & lupa password (via WhatsAppAdapter)")
    System_Ext(storage, "Object Storage (R2 / S3)", "Penyimpanan gambar produk, banner CMS, dan panduan ukuran")

    Rel(guest, kofu, "Jelajahi katalog, FAQ, keranjang lokal", "HTTPS")
    Rel(member, kofu, "Belanja, checkout, pantau order & EXP VIP", "HTTPS")
    Rel(admin, kofu, "Kontrol penuh CMS, produk, resi, pengaturan", "HTTPS")

    Rel(kofu, payment_gw, "Buat QRIS/VA & cek status", "HTTPS/JSON")
    Rel(payment_gw, kofu, "Kirim notifikasi pembayaran (Webhook)", "HTTPS/JSON")
    Rel(kofu, shipping_api, "Ambil tarif kurir", "HTTPS/JSON")
    Rel(kofu, wa_provider, "Kirim 6-digit OTP WA", "HTTPS/JSON")
    Rel(kofu, storage, "Upload & baca aset gambar", "HTTPS/S3 API")
```

### Level 2 — Container Diagram

```mermaid
C4Container
    title Container Diagram — Kofu Platform (PRJ-02)

    Person(users, "Guest / Member / Member VIP / Admin", "iOS Safari (390x844) & Desktop Browser (1440x900)")

    Container_Boundary(kofu_sys, "Kofu Platform") {
        Container(web_app, "Web App (Next.js App Router)", "TypeScript, Tailwind CSS", "Storefront Mobile-First (SSR/ISR) + Portal Web Admin (/admin) + Client Cart Sync")
        Container(api_server, "Core API Server", "Go (chi, pgx/v5, sqlc)", "REST API v1, Auth JWT/Cookie, RBAC, Transaksi Atomik, Webhook Handler, Pluggable Adapters")
        Container(worker, "Background Worker", "Go Goroutine Scheduler / Cron", "Auto-Expire Order, Auto-Complete (3h+48j) + Upgrade VIP, Cleanup Order Gagal Lama")
        ContainerDb(postgres, "Primary Database", "PostgreSQL 16", "Users, OTP, Products/SKU, Carts, Orders, Payments, Vouchers, CMS/FAQ, Settings, Audit Logs, Rate Cache")
    }

    System_Ext(storage, "Object Storage", "Cloudflare R2 / AWS S3 / Local Dev FS")
    System_Ext(ext_apis, "External Providers", "Midtrans, RajaOngkir/Komerce, WA OTP Gateway")

    Rel(users, web_app, "Akses halaman & interaksi UI", "HTTPS")
    Rel(web_app, api_server, "Panggil REST API (/api/v1/*)", "HTTPS/JSON")
    Rel(api_server, postgres, "Query & transaksi terkunci (FOR UPDATE)", "TCP/TLS (pgxpool)")
    Rel(worker, postgres, "Poll & update batch transaksi terjadwal", "TCP/TLS (pgxpool)")
    Rel(api_server, storage, "Upload & generate URL gambar", "HTTPS")
    Rel(api_server, ext_apis, "Panggil via Adapter Interface", "HTTPS/JSON")
    Rel(worker, ext_apis, "Cancel/Expire tagihan PG (best-effort)", "HTTPS/JSON")
```

---

## 2. State Machine & Sequence Diagram

### 2.1 Order Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT : Checkout sukses (Stok dikunci & dipotong)

    PENDING_PAYMENT --> PAID : Webhook Midtrans valid / Sync Status sukses
    PENDING_PAYMENT --> CANCELLED : Self-Cancel oleh Member (Stok kembali)
    PENDING_PAYMENT --> EXPIRED : Lewat expires_at oleh Worker (Stok kembali)

    PAID --> PROCESSED : Admin mulai memproses / packing
    PAID --> CANCELLED : Pembatalan oleh Admin + alasan (Stok kembali, refund manual)

    PROCESSED --> SHIPPED : Admin input kurir & nomor resi (Set auto_complete_at)
    PROCESSED --> CANCELLED : Pembatalan oleh Admin + alasan (Stok kembali)

    SHIPPED --> COMPLETED : Member klik "Diterima" / Admin selesaikan / Worker Auto-Complete (tidak di-hold)
    SHIPPED --> CANCELLED : Admin batalkan kasus khusus/retur (Stok & refund manual)

    COMPLETED --> [*] : Tambah EXP (lifetime_spend) & Cek Auto-Upgrade VIP
    CANCELLED --> [*] : Tersedia aksi "Ulangi Transaksi" (Retensi pembersihan 30 hari)
    EXPIRED --> [*] : Tersedia aksi "Ulangi Transaksi" (Retensi pembersihan 30 hari)
```

**Aturan Transisi Ilegal (Wajib Ditolak `409 INVALID_STATE_TRANSITION`):**
* `PAID`, `PROCESSED`, `SHIPPED`, `COMPLETED` → `PENDING_PAYMENT` atau `EXPIRED`.
* `CANCELLED` atau `EXPIRED` → status aktif mana pun (wajib buat order baru lewat *Ulangi Transaksi*).
* `SELF_CANCEL` oleh Member pada status selain `PENDING_PAYMENT`.
* `SHIPPED` → `COMPLETED` oleh *Worker* apabila `is_auto_complete_held = true`.
* `COMPLETED` → `CANCELLED`.

### 2.2 Critical Transaction Sequence Diagram (Checkout, Locking & Webhook)

```mermaid
sequenceDiagram
    autonumber
    actor User as Member / Member VIP
    participant Web as Next.js Storefront
    participant API as Go API Server
    participant DB as PostgreSQL
    participant PG as PaymentAdapter (Midtrans)

    User->>Web: Klik "Bayar Sekarang" (bawa Idempotency-Key UUID)
    Web->>API: POST /api/v1/orders (Header: Idempotency-Key)

    API->>DB: BEGIN TRANSACTION
    API->>DB: SELECT cart FOR UPDATE (Kunci parent keranjang user)
    API->>DB: INSERT idempotency_keys ON CONFLICT DO NOTHING
    alt Idempotency-Key sudah ada & selesai
        DB-->>API: Return respons tersimpan sebelumnya
        API-->>Web: 200/201 (Order yang sama, tanpa potong stok ulang)
    end

    API->>DB: SELECT product_variants WHERE id IN (...) ORDER BY id ASC FOR UPDATE
    API->>API: Validasi: Fase Drop (VIP/Publik), Harga DB (Reg/VIP), Stok >= Qty, Voucher Aktif
    alt Stok kurang / Fase belum buka / Voucher hangus
        API->>DB: ROLLBACK
        API-->>Web: 403 / 409 (Detail konflik spesifik)
    end

    API->>DB: UPDATE product_variants SET stock_qty = stock_qty - qty
    API->>DB: INSERT orders (PENDING_PAYMENT) & order_items
    API->>DB: DELETE cart_items (Kosongkan keranjang user)
    API->>DB: COMMIT TRANSACTION

    Note over API,PG: Panggilan HTTP eksternal dilakukan DI LUAR DB Transaction agar tidak menahan row lock!
    API->>PG: CreateCharge(order_number, grand_total, method) [Timeout 10s]
    alt Midtrans Sukses
        PG-->>API: QRIS string / VA number + external_id
        API->>DB: INSERT payments + UPDATE idempotency_keys (response snapshot)
        API-->>Web: 201 Created (Detail Order + Instruksi Bayar)
    else Midtrans Gagal / Timeout (502)
        API->>DB: Kompensasi Atomik: Set Order CANCELLED + Kembalikan Stok + Hapus Idempotency Key
        API-->>Web: 502 PAYMENT_GATEWAY_UNAVAILABLE
    end

    Note over PG,DB: Asynchronous Webhook Callback
    PG->>API: POST /api/v1/webhooks/payments/midtrans
    API->>API: Verifikasi SHA-512 Signature Key
    API->>DB: BEGIN -> SELECT orders FOR UPDATE
    alt Status == PENDING_PAYMENT & Paid valid
        API->>DB: UPDATE orders SET status='PAID', paid_at=NOW()
        API->>DB: UPDATE payments SET status='SETTLED' + INSERT notifications
        API->>DB: COMMIT
        API-->>PG: 200 OK
    else Sudah PAID (Webhook duplikat)
        API->>DB: ROLLBACK
        API-->>PG: 200 OK (Idempoten, abaikan duplikat)
    end
```

---

## 3. Data Model (ERD `snake_case`) & Data Dictionary

### 3.1 Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o{ wa_otps : "has"
    users ||--o{ refresh_tokens : "has"
    users ||--o{ user_addresses : "owns"
    users ||--|| carts : "owns"
    users ||--o{ orders : "places"
    users ||--o{ tier_histories : "tracks"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "performs (admin)"

    categories ||--o{ products : "groups"
    size_guides ||--o{ products : "references"
    products ||--o{ product_images : "has"
    products ||--o{ product_variants : "has"

    carts ||--o{ cart_items : "contains"
    product_variants ||--o{ cart_items : "selected_in"
    product_variants ||--o{ order_items : "ordered_as"

    vouchers ||--o{ orders : "applied_to"
    orders ||--o{ order_items : "contains"
    orders ||--o{ payments : "paid_via"
```

### 3.2 Data Dictionary & Constraints (PostgreSQL 16)

Seluruh Primary Key menggunakan `UUID` (`gen_random_uuid()`), timestamp menggunakan `TIMESTAMPTZ` (UTC), dan nilai uang menggunakan `BIGINT` (Rupiah bulat).

| Tabel | Kolom Utama & Tipe | Constraints, Indexes & Catatan |
| :--- | :--- | :--- |
| **`users`** | `id UUID PK`, `full_name VARCHAR(120)`, `username VARCHAR(30) NOT NULL`, `wa_number VARCHAR(20) NOT NULL`, `password_hash TEXT NOT NULL`, `role VARCHAR(20) NOT NULL`, `status VARCHAR(30) NOT NULL`, `lifetime_spend BIGINT DEFAULT 0`, `wa_promo_opt_in BOOLEAN DEFAULT FALSE`, `created_at`, `updated_at` | `CHECK (role IN ('MEMBER','MEMBER_VIP','ADMIN'))`; `CHECK (status IN ('PENDING_WA_VERIFICATION','ACTIVE','SUSPENDED'))`; `CHECK (lifetime_spend >= 0)`. **Unique Index:** `UNIQUE (LOWER(username))`, `UNIQUE (wa_number)`. **Index:** `idx_users_role_optin (role, wa_promo_opt_in)`. |
| **`wa_otps`** | `id UUID PK`, `user_id UUID FK`, `wa_number VARCHAR(20)`, `purpose VARCHAR(30)`, `code_hash TEXT NOT NULL`, `attempts INT DEFAULT 0`, `expires_at TIMESTAMPTZ`, `consumed_at TIMESTAMPTZ`, `created_at` | `CHECK (purpose IN ('REGISTER_VERIFY','RESET_PASSWORD'))`; `CHECK (attempts <= 5)`. **Index:** `idx_wa_otps_lookup (wa_number, purpose, created_at DESC)`. |
| **`refresh_tokens`** | `id UUID PK`, `user_id UUID FK`, `token_hash TEXT UNIQUE`, `device_info TEXT`, `expires_at TIMESTAMPTZ`, `revoked_at TIMESTAMPTZ`, `created_at` | **Index:** `idx_refresh_tokens_user (user_id) WHERE revoked_at IS NULL`. |
| **`user_addresses`** | `id UUID PK`, `user_id UUID FK`, `label VARCHAR(50)`, `recipient_name VARCHAR(120)`, `phone VARCHAR(20)`, `province_id`, `province_name`, `city_id`, `city_name`, `district_id`, `district_name`, `postal_code`, `address_detail TEXT`, `is_default BOOLEAN DEFAULT FALSE`, `created_at`, `updated_at` | **Partial Unique Index:** `CREATE UNIQUE INDEX uq_user_default_address ON user_addresses(user_id) WHERE is_default = TRUE;`. |
| **`categories`** | `id UUID PK`, `name VARCHAR(80)`, `slug VARCHAR(100) UNIQUE`, `sort_order INT DEFAULT 0`, `is_active BOOLEAN DEFAULT TRUE`, `created_at` | **Index:** `idx_categories_active_sort (is_active, sort_order)`. |
| **`size_guides`** | `id UUID PK`, `name VARCHAR(100)`, `columns_json JSONB`, `rows_json JSONB`, `notes TEXT`, `updated_at` | Tabel panduan ukuran anak dinamis dari CMS Admin. |
| **`products`** | `id UUID PK`, `category_id UUID FK`, `size_guide_id UUID FK NULL`, `name VARCHAR(160)`, `slug VARCHAR(180) UNIQUE`, `description TEXT`, `vip_release_at TIMESTAMPTZ NULL`, `public_release_at TIMESTAMPTZ NULL`, `is_active BOOLEAN DEFAULT TRUE`, `created_at`, `updated_at` | `CHECK (vip_release_at IS NULL OR public_release_at IS NULL OR vip_release_at <= public_release_at)`. **Indexes:** `idx_products_catalog`, `idx_products_release`. |
| **`product_images`** | `id UUID PK`, `product_id UUID FK ON DELETE CASCADE`, `image_url TEXT`, `alt_text VARCHAR(160)`, `sort_order INT DEFAULT 0`, `is_primary BOOLEAN DEFAULT FALSE` | **Index:** `idx_product_images_product (product_id, sort_order)`. |
| **`product_variants`** | `id UUID PK`, `product_id UUID FK ON DELETE CASCADE`, `sku VARCHAR(64) UNIQUE`, `color_name VARCHAR(50)`, `color_hex VARCHAR(7)`, `size_label VARCHAR(20)`, `weight_grams INT NOT NULL`, `price_regular BIGINT NOT NULL`, `price_vip BIGINT NOT NULL`, `stock_qty INT NOT NULL`, `is_active BOOLEAN DEFAULT TRUE`, `updated_at` | `CHECK (price_vip > 0 AND price_vip <= price_regular)`; `CHECK (weight_grams > 0)`; `CHECK (stock_qty >= 0)`. **Index:** `idx_variants_product (product_id, is_active)`. |
| **`carts` & `cart_items`** | `carts`: `id UUID PK`, `user_id UUID UNIQUE FK`, `updated_at`.<br>`cart_items`: `id UUID PK`, `cart_id UUID FK ON DELETE CASCADE`, `variant_id UUID FK`, `qty INT NOT NULL`, `updated_at` | `CHECK (qty > 0)`. **Unique Index:** `UNIQUE (cart_id, variant_id)`. |
| **`vouchers`** | `id UUID PK`, `code VARCHAR(40) NOT NULL`, `description VARCHAR(200)`, `discount_type VARCHAR(20)`, `discount_value BIGINT NOT NULL`, `max_discount BIGINT NULL`, `min_order_amount BIGINT DEFAULT 0`, `target_tier VARCHAR(20) NOT NULL`, `starts_at TIMESTAMPTZ NOT NULL`, `ends_at TIMESTAMPTZ NOT NULL`, `is_active BOOLEAN DEFAULT TRUE`, `created_at` | `CHECK (discount_type IN ('FIXED','PERCENTAGE'))`; `CHECK (target_tier IN ('ALL_MEMBERS','VIP_ONLY'))`; `CHECK (starts_at < ends_at)`. **Unique Index:** `UNIQUE (UPPER(code))`. |
| **`orders`** | `id UUID PK`, `order_number VARCHAR(30) UNIQUE`, `user_id UUID FK`, `status VARCHAR(30) NOT NULL`, `applied_tier VARCHAR(20)`, `subtotal BIGINT`, `discount_amount BIGINT`, `shipping_cost BIGINT`, `grand_total BIGINT`, `exp_eligible_amount BIGINT`, `voucher_id UUID FK NULL`, `voucher_code_snapshot VARCHAR(40) NULL`, `shipping_address_json JSONB`, `courier_code VARCHAR(30)`, `courier_service VARCHAR(60)`, `tracking_number VARCHAR(80) NULL`, `estimated_delivery_days INT DEFAULT 3`, `expires_at TIMESTAMPTZ`, `paid_at TIMESTAMPTZ NULL`, `shipped_at TIMESTAMPTZ NULL`, `auto_complete_at TIMESTAMPTZ NULL`, `is_auto_complete_held BOOLEAN DEFAULT FALSE`, `hold_reason TEXT NULL`, `completed_at TIMESTAMPTZ NULL`, `cancelled_at TIMESTAMPTZ NULL`, `cancel_reason TEXT NULL`, `version INT DEFAULT 1`, `created_at`, `updated_at` | **Indexes:** `idx_orders_user_created`, `idx_orders_expire_scan`, `idx_orders_autocomplete_scan`, `idx_orders_cleanup_scan`. Kolom `version` untuk *optimistic locking* Admin. |
| **`order_items`** | `id UUID PK`, `order_id UUID FK ON DELETE CASCADE`, `product_id UUID`, `variant_id UUID`, `product_name_snapshot`, `sku_snapshot`, `color_snapshot`, `size_snapshot`, `image_url_snapshot`, `unit_price BIGINT`, `qty INT`, `weight_grams INT`, `line_total BIGINT` | Immutable snapshot. **Index:** `idx_order_items_order (order_id)`. |
| **`payments`** | `id UUID PK`, `order_id UUID FK`, `provider VARCHAR(30)`, `method VARCHAR(40)`, `external_id VARCHAR(120)`, `amount BIGINT`, `status VARCHAR(30)`, `instruction_json JSONB`, `raw_webhook_json JSONB`, `expires_at TIMESTAMPTZ`, `paid_at TIMESTAMPTZ NULL`, `created_at`, `updated_at` | **Unique Index:** `UNIQUE (provider, external_id)`. **Index:** `idx_payments_order (order_id)`. |
| **`idempotency_keys`** | `user_id UUID`, `key VARCHAR(100)`, `request_hash VARCHAR(64)`, `response_status INT NULL`, `response_body JSONB NULL`, `expires_at TIMESTAMPTZ`, `created_at` | **Composite PK:** `PRIMARY KEY (user_id, key)`. |
| **`shipping_rate_cache`** | `cache_key VARCHAR(120) PRIMARY KEY`, `provider VARCHAR(30)`, `rates_json JSONB`, `expires_at TIMESTAMPTZ`, `created_at` | TTL 60 menit untuk menghemat kuota RajaOngkir Starter. |
| **`tier_histories`** | `id UUID PK`, `user_id UUID FK`, `old_role`, `new_role`, `trigger_type`, `order_id UUID FK NULL`, `changed_by UUID FK NULL`, `reason TEXT`, `created_at` | `CHECK (trigger_type IN ('AUTO_UPGRADE','ADMIN_OVERRIDE'))`. |
| **`notifications`** | `id UUID PK`, `user_id UUID FK`, `type VARCHAR(40)`, `title VARCHAR(140)`, `body TEXT`, `reference_id UUID NULL`, `is_read BOOLEAN DEFAULT FALSE`, `created_at` | **Index:** `idx_notifications_user_unread (user_id, is_read, created_at DESC)`. |
| **`cms_banners` & `cms_faqs`** | `cms_banners`: `id`, `title`, `subtitle`, `image_url_desktop`, `image_url_mobile`, `link_url`, `sort_order`, `is_active`, `updated_at`.<br>`cms_faqs`: `id`, `category`, `question`, `answer`, `sort_order`, `is_active`, `updated_at` | Dikelola dari `/admin/cms`. |
| **`app_settings`** | `key VARCHAR(80) PRIMARY KEY`, `value_json JSONB NOT NULL`, `updated_by UUID FK NULL`, `updated_at TIMESTAMPTZ` | Menyimpan konfigurasi dinamis non-rahasia (`vip_threshold_amount`, `order_expire_minutes`, `default_estimated_delivery_days`, `auto_complete_grace_hours`, `failed_order_retention_days`, `cs_wa_number`, `topbar_announcement`, `origin_district_id`, dll.). |
| **`audit_logs`** | `id UUID PK`, `actor_id UUID FK`, `action VARCHAR(80)`, `entity_type VARCHAR(50)`, `entity_id VARCHAR(64)`, `before_json JSONB NULL`, `after_json JSONB NULL`, `reason TEXT NULL`, `ip_address VARCHAR(45)`, `created_at TIMESTAMPTZ` | *Append-only*. **Indexes:** `idx_audit_logs_created`, `idx_audit_logs_entity`. |

> **Kebijakan RLS:** Seluruh akses DB melalui Go API menggunakan role DB khusus (*least privilege*). Jika di-host di Supabase PostgreSQL, RLS aktif dengan kebijakan *deny-all* untuk `anon` dan `authenticated`.

---

## 4. Concurrency, Idempotency & Locking Strategy

1. **Urutan Penguncian Deterministik (Anti-Deadlock):**
   1. Lock parent `carts` (`SELECT id FROM carts WHERE user_id = $1 FOR UPDATE`).
   2. Cek `idempotency_keys` (`INSERT ... ON CONFLICT DO NOTHING`).
   3. Lock child `product_variants` terurut (`WHERE id = ANY($1::uuid[]) ORDER BY id ASC FOR UPDATE`).
   4. Validasi fase rilis, stok, voucher → potong stok → insert `orders` & `order_items` → kosongkan `cart_items` → `COMMIT`.
2. **Isolasi HTTP Eksternal:** Panggilan Midtrans dilakukan **di luar transaksi DB**; jika gagal/timeout, jalankan kompensasi atomik mengembalikan stok.
3. **Optimistic Locking Admin:** Mutasi status order oleh Admin wajib mengirim `version` (`WHERE id = $1 AND version = $2`, gagal → `409`).
4. **Worker Aman Multi-Instance:** Semua job worker memakai `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 50`.

---

## 5. Non-Functional Requirements (`NFR` — ISO 25010)

* **Performance:** Read API `p95 < 150ms`, Transaksi `p95 < 300ms` (non-PG), Core Web Vitals Mobile `LCP < 2.5s`, `CLS < 0.1`, `INP < 200ms`.
* **iOS Safari Compatibility:** Font input ≥ `16px`, `100dvh`, `env(safe-area-inset-bottom)`, cookie `SameSite=Lax`.
* **3-Layer Timeouts:**
  * HTTP Server Go: `ReadHeaderTimeout: 5s`, `ReadTimeout: 15s`, `WriteTimeout: 30s`, `IdleTimeout: 60s`.
  * DB Query Context: `5s` (read/write biasa), `10s` (checkout/export).
  * External HTTP Client: Midtrans `10s`, RajaOngkir `8s`, WA OTP `8s`.

---

## 6. STRIDE Threat Model

| Ancaman | Skenario Risiko | Mitigasi Konkret | Cara Uji QA |
| :--- | :--- | :--- | :--- |
| **Spoofing** | Webhook palsu; *brute-force* OTP WA / login. | Verifikasi SHA-512 signature webhook; OTP di-hash + maks 5 salah + rate limit; password hash Argon2id. | Kirim webhook signature palsu → `401`; 6× OTP salah → hangus. |
| **Tampering** | Manipulasi `price_vip` / total di checkout; bypass fase `VIP_EARLY_ACCESS`. | Harga, diskon, ongkir, dan fase rilis dihitung ulang 100% di server dari DB & waktu server. | Ubah harga di payload `POST /orders` → diabaikan; `MEMBER` checkout produk VIP → `403`. |
| **Repudiation** | Staf Admin menyangkal perubahan ambang VIP / override tier. | `audit_logs` (*append-only*) & `tier_histories` merekam aktor, waktu, before/after, alasan, IP. | Lakukan override VIP & export WA → pastikan tercatat di `audit_logs`. |
| **Information Disclosure** | IDOR order/alamat user lain; bocor secret ke bundle JS. | Ownership check ketat (`WHERE id=$1 AND user_id=$2`); larangan `NEXT_PUBLIC_*` untuk secret; redaksi log otomatis. | User A akses order User B → `403/404`; inspeksi bundle JS Next.js. |
| **Denial of Service** | Spam WA OTP, spam cek ongkir, spam order gantung kunci stok. | Rate limiter `X-Forwarded-For` + WA cooldown 60s; cache ongkir 60 menit; maks 3 order `PENDING_PAYMENT` aktif/user. | Kirim 2 OTP dalam 10s → `429`; buat 4 order pending → ditolak. |
| **Elevation of Privilege** | `MEMBER` akses `/admin/*` atau voucher `VIP_ONLY`; `ADMIN` belanja. | Middleware RBAC 2 arah di router Go memeriksa `role` & `status == ACTIVE`. | JWT `MEMBER` ke `/admin/customers` → `403`; JWT `ADMIN` ke `/cart/items` → `403`. |

---

## 7. Failure Mode, Cloud-Native & Privacy Design

* **Degradasi Eksternal:** WA OTP gagal → `502` tanpa mengunci akun; RajaOngkir gagal → *exponential backoff retry* 2× (300ms, 900ms) lalu `502`; Midtrans gagal → kompensasi stok; webhook telat → tombol `POST /orders/{id}/sync-payment`.
* **Cloud-Native:** Dynamic `PORT`, `GET /healthz` & `GET /readyz`, multi-origin CORS (`CORS_ALLOWED_ORIGINS`), proxy-aware rate limiter (`TRUSTED_PROXIES`), DB pooler TLS (`sslmode=require`, `simple_protocol`), dual-mode `StorageAdapter` (`local` dev + `s3`/R2 prod), dan pemisahan config dinamis (`app_settings`) vs secret (env var server).

---

## 8. Formal Architecture Decision Records (ADR — Format MADR)

* **`ADR-001` (Stack):** Memilih **Next.js (TS) + Go + PostgreSQL** dibanding Full-TS/Laravel demi efisiensi RAM & *concurrency* saat *Tiered Drop*.
* **`ADR-002` (Pluggable Adapters):** Memilih **Port & Adapter Pattern** (`PaymentAdapter`, `ShippingAdapter`, `WhatsAppAdapter`, `StorageAdapter`) dibanding *direct SDK coupling* agar mudah ganti Midtrans/RajaOngkir/WA provider.
* **`ADR-003` (DB Access):** Memilih **`pgx/v5` + `sqlc`** dibanding GORM demi transparansi SQL `FOR UPDATE` & `SKIP LOCKED`.
* **`ADR-004` (Locking):** Memilih **PostgreSQL Row-Level Lock** dibanding Redis Redlock di v1 untuk menekan biaya & kompleksitas infrastruktur.
* **`ADR-005` (Auth & Order Retention):** Memilih **Auth fokus WA OTP (tanpa Google OAuth v1)** + **Ulangi Transaksi & Cleanup Worker 30 hari** untuk order gagal.
* **`ADR-D01` (Storefront Navigation & 3-Row Merchandising):** Navbar Desktop disederhanakan menjadi Logo `KOFU` + `Katalog` (tanpa menu `Beranda`/`Rilis Baru`/`FAQ`); beranda menata 3 baris terkurasi (*Rilis Baru & Akses Awal VIP*, *Produk Terfavorit*, *Cuci Gudang · Diskon Spesial*).
* **`ADR-D02` (Minimalist Hover-Expand Footer):** Footer hanya menampilkan Logo + 2 tombol ikon bulat *hover-expand* (`Pusat FAQ` & `Chat Admin WA`); *Panduan Ukuran* tampil eksklusif per produk pada PDP (karena *size chart* berbeda tiap potongan baju) dan *Status Pesanan* diakses dari menu Akun/Pesanan.

---

## 9. Feature Impact Map

| Modul Diubah | Terdampak |
| :--- | :--- |
| Auth & WA OTP (`FR-001`) | `users`, `wa_otps`, `refresh_tokens`, `WhatsAppAdapter`, Cart Merge, RBAC, Admin Customer Search/Export. |
| Tiered Drop (`FR-004`) | `products`, Katalog/Beranda, Cart, Checkout, Reorder, Form Produk Admin. |
| Member VIP & EXP (`FR-002`, `FR-008`) | `users.role/lifetime_spend`, `tier_histories`, Harga Produk, Voucher `VIP_ONLY`, Worker Auto-Complete, Admin Settings/Override. |
| Shipping (`FR-006`) | `user_addresses`, `product_variants.weight_grams`, `shipping_rate_cache`, `ShippingAdapter`, `app_settings`. |
| Payment & Order (`FR-007`, `FR-008`) | `orders`, `order_items`, `payments`, `idempotency_keys`, `PaymentAdapter`, Stok, Background Worker, Admin Order/Hold. |
| CMS & Settings (`FR-010`) | `cms_banners`, `cms_faqs`, `size_guides`, `categories`, `app_settings`, Beranda & `/faq`. |

---

## 10. End-to-End RTM & Debugging Runbook

| ID `FR` | ID `BR` | Screen *(S2)* | Endpoint API Utama | Tabel DB | File FE & BE *(D5)* | TC QA *(Q4)* | Langkah Tracking Error |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `FR-001` | `BR-001`, `BR-002` | `W005, W006, W013, M005, M006, M013` | `POST /auth/register`, `verify-wa-otp`, `resend-otp`, `login`, `forgot-password`, `reset-password`, `refresh`, `logout` | `users`, `wa_otps`, `refresh_tokens` | *TBD* | *TBD* | Cek `request_id` → `WhatsAppAdapter` → `wa_otps`. |
| `FR-002` | `BR-001`, `BR-005`, `BR-006` | `W007, W013, W014, OV06_D, M007, M013, M014, OV06_M` | `GET/PATCH /me`, `PATCH /me/password`, `CRUD /me/addresses` | `users`, `user_addresses`, `app_settings` | *TBD* | *TBD* | Cek `lifetime_spend` vs `vip_threshold_amount`. |
| `FR-003` | `BR-003`, `BR-004` | `W001, W002, W003, OV01_D, OV03_D, OV04_D, OV05_D, P000a–c, M001, M002, M003, OV01_M, OV02_M, OV03_M, OV04_M, OV05_M` | `GET /storefront/home`, `/products`, `/products/{slug}` | `categories`, `products`, `product_variants`, `size_guides`, `cms_banners` | *TBD* | *TBD* | Cek role JWT & `is_active`. |
| `FR-004` | `BR-004` | `W001, W002, W003, W004, OV03_D, M001, M002, M003, M004, OV03_M` | `GET /products*`, `POST /cart/items` | `products` | *TBD* | *TBD* | Bandingkan `NOW()` UTC vs jadwal drop. |
| `FR-005` | `BR-003`, `BR-007`, `BR-012` | `W003, W007, W017, OV05_D, M003, M007, M017, OV05_M` | `GET /cart`, `CRUD /cart/items`, `POST /cart/merge` | `carts`, `cart_items`, `product_variants` | *TBD* | *TBD* | Cek log *clamp* stok & role non-Admin. |
| `FR-006` | `BR-004`, `BR-008`, `BR-009`, `BR-012` | `W008, W017, OV06_D, OV10_D, M008, M017, OV06_M, OV10_M` | `GET /shipping/destinations`, `POST /shipping/rates`, `POST /vouchers/validate` | `shipping_rate_cache`, `vouchers`, `user_addresses` | *TBD* | *TBD* | Cek cache hit/miss & rentang waktu voucher. |
| `FR-007` | `BR-009`, `BR-010`, `BR-012` | `W008, W009, W012, W017, OV07_D, M008, M009, M012, M017, OV07_M` | `POST /orders`, `cancel`, `sync-payment`, `POST /webhooks/payments/{provider}` | `orders`, `order_items`, `payments`, `idempotency_keys` | *TBD* | *TBD* | Cek `payments.raw_webhook_json` & signature. |
| `FR-008` | `BR-005`, `BR-006`, `BR-010`, `BR-011` | `W010, W011, W012, W016, OV08_D, OV09_D, M010, M011, M012, M016, OV08_M, OV09_M` | `GET /orders`, `/orders/{id}`, `POST /reorder`, `/complete` | `orders`, `users`, `tier_histories`, `notifications` | *TBD* | *TBD* | Cek `auto_complete_at`, `is_auto_complete_held`, `tier_histories`. |
| `FR-009` | `BR-012` | `W001, W003, W012, W015, W016, M001, M003, M012, M015, M016, OV02_M` | `GET /faqs`, `GET /notifications`, `PATCH /notifications/{id}/read` | `cms_faqs`, `notifications`, `app_settings` | *TBD* | *TBD* | Cek `cms_faqs.is_active` & `cs_wa_number`. |
| `FR-010` | `BR-005`, `BR-006`, `BR-010`, `BR-011` | `W018, W024, W025, OV13_D` | `GET /admin/dashboard`, `CRUD /admin/cms/banners`, `/faqs`, `/categories`, `/size-guides`, `GET/PATCH /admin/settings` | `cms_banners`, `cms_faqs`, `categories`, `size_guides`, `app_settings`, `audit_logs` | *TBD* | *TBD* | Cek `audit_logs` & revalidasi cache. |
| `FR-011` | `BR-003`, `BR-004` | `W019, W020` | `CRUD /admin/products`, `POST /admin/uploads/image` | `products`, `product_variants`, `product_images` | *TBD* | *TBD* | Cek constraint harga/jadwal & `StorageAdapter`. |
| `FR-012` | `BR-008` | `W022, OV13_D` | `CRUD /admin/vouchers` | `vouchers`, `audit_logs` | *TBD* | *TBD* | Cek duplikasi `UPPER(code)`. |
| `FR-013` | `BR-010`, `BR-011` | `W021, OV11_D, M018` | `GET /admin/orders`, `PATCH /process`, `/ship`, `/hold`, `/complete`, `/cancel` | `orders`, `product_variants`, `audit_logs` | *TBD* | *TBD* | Cek `orders.version` & `auto_complete_at`. |
| `FR-014` | `BR-001`, `BR-005`, `BR-006` | `W023, W025, OV12_D, OV14_D` | `GET /admin/customers`, `PATCH /tier`, `GET /export-wa`, `GET /admin/audit-logs` | `users`, `tier_histories`, `audit_logs` | *TBD* | *TBD* | Cek normalisasi WA & log `EXPORT_WA_CSV`. |

### Troubleshooting Runbook Awal
* **Sudah bayar tapi masih `PENDING_PAYMENT`:** Cek log webhook & `MIDTRANS_SERVER_KEY`, lalu jalankan `POST /orders/{id}/sync-payment`.
* **Drop masih terkunci bagi VIP:** Bandingkan `server_time` UTC dengan `vip_release_at` di tabel `products`.
* **Ongkir `502`:** Cek kuota harian RajaOngkir Starter & tabel `shipping_rate_cache`.
* **Order `SHIPPED` belum `COMPLETED` lewat 5 hari:** Cek `is_auto_complete_held` dan heartbeat Background Worker.