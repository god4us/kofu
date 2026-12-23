openapi: 3.0.3
info:
  title: Kofu D2C Kids Clothing API (PRJ-02)
  version: 1.0.0
  description: |
    REST API kontrak untuk platform Kofu (Tier 3 Full-Stack Production).
    Seluruh respons menggunakan uniform envelope (`success`, `message`, `data`, `errors`).
    Timestamp menggunakan format RFC3339 (UTC); nilai mata uang menggunakan integer Rupiah (IDR).
servers:
  - url: http://localhost:8080/api/v1
    description: Local Development Server
  - url: https://api.kofu.id/api/v1
    description: Production Server

tags:
  - name: Health
  - name: Auth
  - name: Storefront & Catalog
  - name: Profile & Addresses
  - name: Cart
  - name: Checkout & Shipping
  - name: Orders & Payments
  - name: Webhooks
  - name: Notifications
  - name: Admin

components:
  securitySchemes:
    bearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT

  parameters:
    IdempotencyKey:
      name: Idempotency-Key
      in: header
      required: true
      schema: { type: string, format: uuid }
    PageParam:
      name: page
      in: query
      schema: { type: integer, minimum: 1, default: 1 }
    LimitParam:
      name: limit
      in: query
      schema: { type: integer, minimum: 1, maximum: 100, default: 20 }

  schemas:
    EnvelopeBase:
      type: object
      required: [success, message, data, errors]
      properties:
        success: { type: boolean }
        message: { type: string }
        data: { nullable: true }
        errors:
          type: array
          nullable: true
          items: { $ref: '#/components/schemas/FieldError' }

    FieldError:
      type: object
      required: [code, message]
      properties:
        field: { type: string, nullable: true }
        code: { type: string }
        message: { type: string }

    ErrorEnvelope:
      type: object
      required: [success, message, data, errors]
      properties:
        success: { type: boolean, enum: [false] }
        message: { type: string }
        data: { nullable: true, example: null }
        errors:
          type: array
          items: { $ref: '#/components/schemas/FieldError' }

    AddressInput:
      type: object
      required: [label, recipient_name, phone, province_id, province_name, city_id, city_name, district_id, district_name, postal_code, address_detail]
      properties:
        label: { type: string }
        recipient_name: { type: string }
        phone: { type: string }
        province_id: { type: string }
        province_name: { type: string }
        city_id: { type: string }
        city_name: { type: string }
        district_id: { type: string }
        district_name: { type: string }
        postal_code: { type: string }
        address_detail: { type: string }
        is_default: { type: boolean, default: false }

  responses:
    Unauthorized:
      description: Token tidak ada, tidak valid, atau kedaluwarsa.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    Forbidden:
      description: Peran tidak berwenang, akun belum verifikasi WA, atau akses produk/voucher VIP ditolak.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    NotFound:
      description: Resource tidak ditemukan.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    Conflict:
      description: Konflik data (duplikat, stok habis, transisi status ilegal, atau version mismatch).
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    ValidationError:
      description: Input tidak valid.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    TooManyRequests:
      description: Melebihi batas rate limit atau cooldown OTP.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    InternalError:
      description: Kesalahan internal server.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }
    BadGateway:
      description: Layanan pihak ketiga (Midtrans, RajaOngkir, WA OTP, atau Storage) gagal/timeout.
      content: { application/json: { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } }

paths:
  /healthz:
    get:
      tags: [Health]
      summary: Liveness & readiness check
      responses:
        '200': { description: OK, content: { application/json: { schema: { $ref: '#/components/schemas/EnvelopeBase' } } } }

  /auth/register:
    post:
      tags: [Auth]
      summary: Daftar akun (Username + No. WA + Password) & kirim WA OTP
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [full_name, username, wa_number, password]
              properties:
                full_name: { type: string, minLength: 2, maxLength: 120 }
                username: { type: string, pattern: '^[a-z0-9_]{4,30}$' }
                wa_number: { type: string }
                password: { type: string, minLength: 8 }
                wa_promo_opt_in: { type: boolean, default: true }
      responses:
        '201': { description: Akun dibuat & OTP terkirim }
        '409': { $ref: '#/components/responses/Conflict' }
        '422': { $ref: '#/components/responses/ValidationError' }
        '429': { $ref: '#/components/responses/TooManyRequests' }
        '502': { $ref: '#/components/responses/BadGateway' }

  /auth/verify-wa-otp:
    post:
      tags: [Auth]
      summary: Verifikasi 6-digit WA OTP
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [wa_number, otp_code]
              properties:
                wa_number: { type: string }
                otp_code: { type: string, pattern: '^[0-9]{6}$' }
      responses:
        '200': { description: Akun aktif & sesi diterbitkan }
        '422': { $ref: '#/components/responses/ValidationError' }
        '429': { $ref: '#/components/responses/TooManyRequests' }

  /auth/resend-otp:
    post:
      tags: [Auth]
      summary: Kirim ulang WA OTP (cooldown 60 detik)
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [wa_number, purpose]
              properties:
                wa_number: { type: string }
                purpose: { type: string, enum: [REGISTER_VERIFY, RESET_PASSWORD] }
      responses:
        '200': { description: OTP terkirim }
        '404': { $ref: '#/components/responses/NotFound' }
        '429': { $ref: '#/components/responses/TooManyRequests' }
        '502': { $ref: '#/components/responses/BadGateway' }

  /auth/login:
    post:
      tags: [Auth]
      summary: Login pakai Username atau Nomor WA + Password
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [identifier, password]
              properties:
                identifier: { type: string }
                password: { type: string }
      responses:
        '200': { description: Login sukses }
        '401': { $ref: '#/components/responses/Unauthorized' }
        '403': { $ref: '#/components/responses/Forbidden' }
        '422': { $ref: '#/components/responses/ValidationError' }
        '429': { $ref: '#/components/responses/TooManyRequests' }

  /auth/forgot-password:
    post:
      tags: [Auth]
      summary: Minta OTP WA untuk lupa password
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [identifier]
              properties:
                identifier: { type: string }
      responses:
        '200': { description: OTP terkirim ke WA terdaftar }
        '429': { $ref: '#/components/responses/TooManyRequests' }
        '502': { $ref: '#/components/responses/BadGateway' }

  /auth/reset-password:
    post:
      tags: [Auth]
      summary: Reset password dengan WA OTP & cabut semua sesi lama
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [wa_number, otp_code, new_password]
              properties:
                wa_number: { type: string }
                otp_code: { type: string, pattern: '^[0-9]{6}$' }
                new_password: { type: string, minLength: 8 }
      responses:
        '200': { description: Password diperbarui }
        '422': { $ref: '#/components/responses/ValidationError' }

  /auth/refresh:
    post:
      tags: [Auth]
      summary: Refresh Access Token dari HttpOnly cookie
      responses:
        '200': { description: Access token baru }
        '401': { $ref: '#/components/responses/Unauthorized' }

  /auth/logout:
    post:
      tags: [Auth]
      security: [{ bearerAuth: [] }]
      summary: Logout & cabut refresh token
      responses:
        '200': { description: Logout berhasil }
        '401': { $ref: '#/components/responses/Unauthorized' }

  /storefront/home:
    get:
      tags: [Storefront & Catalog]
      summary: Data beranda (top-bar, banner, produk rilis terjadwal, kategori, WA CS, server_time)
      responses:
        '200': { description: Data beranda }
        '500': { $ref: '#/components/responses/InternalError' }

  /products:
    get:
      tags: [Storefront & Catalog]
      summary: Katalog produk + filter + fase rilis sesuai role
      parameters:
        - { name: q, in: query, schema: { type: string } }
        - { name: category, in: query, schema: { type: string } }
        - { name: size, in: query, schema: { type: string } }
        - { name: release_phase, in: query, schema: { type: string, enum: [COMING_SOON, VIP_EARLY_ACCESS, OPEN] } }
        - { name: in_stock_only, in: query, schema: { type: boolean } }
        - { name: sort, in: query, schema: { type: string, enum: [newest, price_asc, price_desc, release_soon], default: newest } }
        - { $ref: '#/components/parameters/PageParam' }
        - { $ref: '#/components/parameters/LimitParam' }
      responses:
        '200': { description: Daftar produk }
        '422': { $ref: '#/components/responses/ValidationError' }

  /products/{slug}:
    get:
      tags: [Storefront & Catalog]
      summary: Detail produk multi-varian, panduan ukuran & status fase rilis
      parameters: [{ name: slug, in: path, required: true, schema: { type: string } }]
      responses:
        '200': { description: Detail produk }
        '404': { $ref: '#/components/responses/NotFound' }

  /faqs:
    get:
      tags: [Storefront & Catalog]
      summary: Daftar FAQ publik
      responses: { '200': { description: Daftar FAQ aktif } }

  /me:
    get:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Profil user, EXP & progres Member VIP
      responses:
        '200': { description: Profil user }
        '401': { $ref: '#/components/responses/Unauthorized' }
    patch:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Update nama & preferensi WA promo
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              properties:
                full_name: { type: string }
                wa_promo_opt_in: { type: boolean }
      responses:
        '200': { description: Profil diperbarui }
        '422': { $ref: '#/components/responses/ValidationError' }

  /me/password:
    patch:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Ganti password
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [current_password, new_password]
              properties:
                current_password: { type: string }
                new_password: { type: string, minLength: 8 }
      responses:
        '200': { description: Password diganti }
        '422': { $ref: '#/components/responses/ValidationError' }

  /me/addresses:
    get:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Daftar alamat user
      responses: { '200': { description: Daftar alamat } }
    post:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Tambah alamat
      requestBody:
        required: true
        content: { application/json: { schema: { $ref: '#/components/schemas/AddressInput' } } }
      responses:
        '201': { description: Alamat dibuat }
        '422': { $ref: '#/components/responses/ValidationError' }

  /me/addresses/{id}:
    patch:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Edit alamat
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      requestBody:
        required: true
        content: { application/json: { schema: { $ref: '#/components/schemas/AddressInput' } } }
      responses:
        '200': { description: Alamat diperbarui }
        '404': { $ref: '#/components/responses/NotFound' }
    delete:
      tags: [Profile & Addresses]
      security: [{ bearerAuth: [] }]
      summary: Hapus alamat
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Alamat dihapus } }

  /cart:
    get:
      tags: [Cart]
      security: [{ bearerAuth: [] }]
      summary: Ambil keranjang lintas perangkat dari DB
      responses:
        '200': { description: Isi keranjang }
        '401': { $ref: '#/components/responses/Unauthorized' }
        '403': { $ref: '#/components/responses/Forbidden' }

  /cart/items:
    post:
      tags: [Cart]
      security: [{ bearerAuth: [] }]
      summary: Tambah varian ke keranjang
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [variant_id, qty]
              properties:
                variant_id: { type: string, format: uuid }
                qty: { type: integer, minimum: 1 }
      responses:
        '200': { description: Item ditambahkan }
        '403': { $ref: '#/components/responses/Forbidden' }
        '409': { $ref: '#/components/responses/Conflict' }
        '422': { $ref: '#/components/responses/ValidationError' }

  /cart/items/{id}:
    patch:
      tags: [Cart]
      security: [{ bearerAuth: [] }]
      summary: Ubah qty item keranjang
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [qty]
              properties: { qty: { type: integer, minimum: 1 } }
      responses:
        '200': { description: Qty diperbarui }
        '409': { $ref: '#/components/responses/Conflict' }
    delete:
      tags: [Cart]
      security: [{ bearerAuth: [] }]
      summary: Hapus item keranjang
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Item dihapus } }

  /cart/merge:
    post:
      tags: [Cart]
      security: [{ bearerAuth: [] }]
      summary: Merge keranjang lokal Guest ke DB pasca-login
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [items]
              properties:
                items:
                  type: array
                  items:
                    type: object
                    required: [variant_id, qty]
                    properties:
                      variant_id: { type: string, format: uuid }
                      qty: { type: integer, minimum: 1 }
      responses: { '200': { description: Keranjang digabungkan } }

  /shipping/destinations:
    get:
      tags: [Checkout & Shipping]
      security: [{ bearerAuth: [] }]
      summary: Cari kecamatan/kode pos tujuan
      parameters: [{ name: q, in: query, required: true, schema: { type: string, minLength: 3 } }]
      responses:
        '200': { description: Daftar lokasi }
        '502': { $ref: '#/components/responses/BadGateway' }

  /shipping/rates:
    post:
      tags: [Checkout & Shipping]
      security: [{ bearerAuth: [] }]
      summary: Cek tarif ongkir via ShippingAdapter + Cache
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [address_id]
              properties: { address_id: { type: string, format: uuid } }
      responses:
        '200': { description: Opsi kurir & tarif }
        '502': { $ref: '#/components/responses/BadGateway' }

  /vouchers/validate:
    post:
      tags: [Checkout & Shipping]
      security: [{ bearerAuth: [] }]
      summary: Validasi kode voucher waktu & tier
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [code]
              properties: { code: { type: string } }
      responses:
        '200': { description: Voucher valid }
        '403': { $ref: '#/components/responses/Forbidden' }
        '404': { $ref: '#/components/responses/NotFound' }
        '409': { $ref: '#/components/responses/Conflict' }

  /orders:
    get:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Riwayat pesanan user
      parameters:
        - { name: group, in: query, schema: { type: string, enum: [active, completed, failed] } }
        - { $ref: '#/components/parameters/PageParam' }
        - { $ref: '#/components/parameters/LimitParam' }
      responses: { '200': { description: Daftar pesanan } }
    post:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Buat pesanan & instruksi pembayaran QRIS/VA secara atomik & idempoten
      parameters: [{ $ref: '#/components/parameters/IdempotencyKey' }]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [address_id, courier_code, courier_service, payment_method]
              properties:
                address_id: { type: string, format: uuid }
                courier_code: { type: string }
                courier_service: { type: string }
                voucher_code: { type: string, nullable: true }
                payment_method: { type: string, enum: [qris, bca_va, bni_va, bri_va, mandiri_bill] }
                notes: { type: string, maxLength: 300, nullable: true }
      responses:
        '201': { description: Pesanan dibuat }
        '403': { $ref: '#/components/responses/Forbidden' }
        '409': { $ref: '#/components/responses/Conflict' }
        '422': { $ref: '#/components/responses/ValidationError' }
        '429': { $ref: '#/components/responses/TooManyRequests' }
        '502': { $ref: '#/components/responses/BadGateway' }

  /orders/{id}:
    get:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Detail pesanan user
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses:
        '200': { description: Detail pesanan }
        '403': { $ref: '#/components/responses/Forbidden' }
        '404': { $ref: '#/components/responses/NotFound' }

  /orders/{id}/sync-payment:
    post:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Cek ulang status bayar ke PaymentAdapter
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses:
        '200': { description: Status pembayaran terbaru }
        '429': { $ref: '#/components/responses/TooManyRequests' }
        '502': { $ref: '#/components/responses/BadGateway' }

  /orders/{id}/cancel:
    post:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Self-Cancel pesanan PENDING_PAYMENT
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses:
        '200': { description: Pesanan dibatalkan & stok kembali }
        '409': { $ref: '#/components/responses/Conflict' }

  /orders/{id}/reorder:
    post:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Ulangi Transaksi (salin SKU tersedia dari order gagal ke keranjang)
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Item tersedia masuk keranjang } }

  /orders/{id}/complete:
    post:
      tags: [Orders & Payments]
      security: [{ bearerAuth: [] }]
      summary: Konfirmasi pesanan diterima (SHIPPED -> COMPLETED, tambah EXP & cek VIP)
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses:
        '200': { description: Pesanan selesai }
        '409': { $ref: '#/components/responses/Conflict' }

  /webhooks/payments/{provider}:
    post:
      tags: [Webhooks]
      summary: Webhook Payment Gateway (verifikasi signature)
      parameters: [{ name: provider, in: path, required: true, schema: { type: string } }]
      requestBody:
        required: true
        content: { application/json: { schema: { type: object } } }
      responses:
        '200': { description: Diproses idempoten }
        '401': { $ref: '#/components/responses/Unauthorized' }

  /notifications:
    get:
      tags: [Notifications]
      security: [{ bearerAuth: [] }]
      summary: Daftar notifikasi user
      responses: { '200': { description: Daftar notifikasi } }

  /notifications/{id}/read:
    patch:
      tags: [Notifications]
      security: [{ bearerAuth: [] }]
      summary: Tandai notifikasi dibaca
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Dibaca } }

  # ==================== ADMIN ====================
  /admin/dashboard:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Metrik ringkasan dashboard
      responses:
        '200': { description: Ringkasan omzet, order, VIP & stok menipis }
        '403': { $ref: '#/components/responses/Forbidden' }

  /admin/uploads/image:
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Upload gambar ke StorageAdapter
      responses:
        '201': { description: URL gambar }
        '422': { $ref: '#/components/responses/ValidationError' }
        '502': { $ref: '#/components/responses/BadGateway' }

  /admin/categories:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar kategori produk
      responses: { '200': { description: Daftar kategori } }
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Tambah kategori baru
      responses: { '201': { description: Kategori dibuat } }

  /admin/categories/{id}:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Edit kategori
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Kategori diperbarui } }
    delete:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Hapus/arsipkan kategori
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Kategori dihapus } }

  /admin/size-guides:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar panduan ukuran anak
      responses: { '200': { description: Daftar panduan ukuran } }
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Buat panduan ukuran baru
      responses: { '201': { description: Panduan ukuran dibuat } }

  /admin/size-guides/{id}:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Edit panduan ukuran
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Panduan ukuran diperbarui } }

  /admin/products:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar produk admin
      responses: { '200': { description: Daftar produk } }
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Buat produk + varian SKU + jadwal drop
      responses:
        '201': { description: Produk dibuat }
        '409': { $ref: '#/components/responses/Conflict' }
        '422': { $ref: '#/components/responses/ValidationError' }

  /admin/products/{id}:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Edit produk, varian/stok & jadwal drop
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Produk diperbarui } }

  /admin/vouchers:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar voucher
      responses: { '200': { description: Daftar voucher } }
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Buat/generate voucher waktu & tier
      responses:
        '201': { description: Voucher dibuat }
        '409': { $ref: '#/components/responses/Conflict' }

  /admin/vouchers/{id}:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Edit / matikan voucher
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Voucher diperbarui } }

  /admin/orders:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar pesanan (filter status, cari nomor order / nomor WA)
      responses: { '200': { description: Daftar pesanan } }

  /admin/orders/{id}/process:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: PAID -> PROCESSED (wajib version)
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses:
        '200': { description: PROCESSED }
        '409': { $ref: '#/components/responses/Conflict' }

  /admin/orders/{id}/ship:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: PROCESSED -> SHIPPED + input resi & hitung auto_complete_at
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses:
        '200': { description: SHIPPED }
        '409': { $ref: '#/components/responses/Conflict' }
        '422': { $ref: '#/components/responses/ValidationError' }

  /admin/orders/{id}/hold:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Tahan/lepas Auto-Complete pesanan SHIPPED
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Hold diperbarui } }

  /admin/orders/{id}/complete:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Selesaikan pesanan manual (picu EXP & cek VIP)
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: COMPLETED } }

  /admin/orders/{id}/cancel:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Batalkan pesanan oleh Admin + kembalikan stok
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: CANCELLED } }

  /admin/customers:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Cari pelanggan berdasarkan Nomor WA, Username, atau Nama
      responses: { '200': { description: Daftar pelanggan } }

  /admin/customers/{id}/tier:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Override promote/demote Member VIP manual (wajib alasan)
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: Tier diubah } }

  /admin/customers/export-wa:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Export CSV nomor WA pelanggan aktif yang opt-in promo
      responses:
        '200': { description: File CSV }
        '403': { $ref: '#/components/responses/Forbidden' }

  /admin/cms/banners:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar banner CMS
      responses: { '200': { description: Daftar banner } }
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Tambah banner CMS
      responses: { '201': { description: Banner dibuat } }

  /admin/cms/faqs:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Daftar FAQ CMS
      responses: { '200': { description: Daftar FAQ } }
    post:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Tambah item FAQ
      responses: { '201': { description: FAQ dibuat } }

  /admin/cms/faqs/{id}:
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Edit item FAQ
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: FAQ diperbarui } }
    delete:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Hapus item FAQ
      parameters: [{ name: id, in: path, required: true, schema: { type: string, format: uuid } }]
      responses: { '200': { description: FAQ dihapus } }

  /admin/settings:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Ambil pengaturan dinamis sistem
      responses: { '200': { description: Pengaturan dinamis } }
    patch:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Perbarui pengaturan dinamis sistem
      responses: { '200': { description: Pengaturan diperbarui } }

  /admin/audit-logs:
    get:
      tags: [Admin]
      security: [{ bearerAuth: [] }]
      summary: Baca Audit Log aktivitas Admin (read-only)
      responses: { '200': { description: Daftar audit log } }