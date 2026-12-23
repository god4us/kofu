# `01-spec/TASKS.md` — Kofu (`PRJ-02`) Backlog Personal Kanban

> **Aturan Change Request (Spec-Sync):** *"Setiap perubahan scope di tengah TASKS wajib memperbarui `PRD.md`, `SDD.md` (ADR + RTM), `openapi.yaml`, dan `TASKS.md` dalam commit yang sama."*
>
> **Status:** `[ ]` To Do | `[-]` In Progress | `[x]` Done

---

## Stage 2 — Design (UI/UX Baru dari Nol — Mobile-First + Web Admin)

- [ ] **DES-01** (`FR-003`, `FR-004`, `FR-009`) — Definisikan Design System & Tokens baru Kofu (warna, tipografi ramah iOS Safari ≥16px, komponen dasar, layout Mobile 390×844 & Desktop 1440×900).
- [ ] **DES-02** (`FR-001`, `FR-002`) — Rancang alur layar Auth (Daftar Username+WA, Verifikasi WA OTP, Login Username/WA, Lupa Password WA OTP) & halaman Akun/Profil/Alamat + Bar Progres EXP Member VIP.
- [ ] **DES-03** (`FR-003`, `FR-004`, `FR-009`) — Rancang layar Storefront: Beranda (Banner + Seksi Tiered Drop Countdown), Katalog & Filter, Detail Produk Multi-Varian + Panduan Ukuran, dan halaman `/faq` sederhana.
- [ ] **DES-04** (`FR-005`–`FR-008`) — Rancang layar Transaksi: Keranjang Lintas Perangkat, Checkout (Alamat, Ongkir, Voucher), Instruksi Bayar QRIS/VA + Timer, Riwayat & Detail Order (Resi, Self-Cancel, Ulangi Transaksi, Konfirmasi Diterima).
- [ ] **DES-05** (`FR-010`–`FR-014`) — Rancang seluruh layar Web Admin (`/admin/*`): Dashboard, CMS Banner & FAQ, Produk & Jadwal Drop, Voucher, Pesanan (Resi & Hold Auto-Complete), Pelanggan (Cari WA, Override VIP, Export CSV), Pengaturan Dinamis, dan Audit Log.

---

## Stage 3A — Dev Backend (Go + PostgreSQL + Pluggable Adapters)

- [ ] **BE-01** (`ADR-001`, `ADR-003`) — Inisialisasi proyek Go (`chi`, `pgx/v5`, `sqlc`, `golang-migrate`), konfigurasi env, structured logging (`slog` + redaction), CORS, rate limiter, `/healthz`, dan migrasi skema DB penuh.
- [ ] **BE-02** (`FR-001`, `ADR-002`) — Bangun `WhatsAppAdapter` (interface + mock dev + provider), normalisasi nomor WA, hash Argon2id, alur Register, Verifikasi WA OTP, Login (Username/WA), Lupa/Reset Password, Refresh Cookie, & Middleware RBAC 2 Arah.
- [ ] **BE-03** (`FR-002`, `FR-003`, `FR-004`) — Bangun endpoint Profil, Buku Alamat (`uq_user_default_address`), Beranda, Katalog/Filter, Detail Produk (hitung fase `COMING_SOON`/`VIP_EARLY_ACCESS`/`OPEN` & harga Reg/VIP), serta `/faqs`.
- [ ] **BE-04** (`FR-005`) — Bangun Cross-Device Persistent Cart (`/cart`, `/cart/items`, `/cart/merge` dengan auto-clamp stok & blokir role `ADMIN`).
- [ ] **BE-05** (`FR-006`, `ADR-002`) — Bangun `ShippingAdapter` (RajaOngkir/Komerce Starter + `shipping_rate_cache` 60 menit + retry backoff) dan validasi Voucher berbasis waktu & target tier (`ALL_MEMBERS`/`VIP_ONLY`).
- [ ] **BE-06** (`FR-007`, `ADR-002`, `ADR-004`) — Bangun `PaymentAdapter` (Midtrans QRIS/VA), `POST /orders` dengan `Idempotency-Key` & deterministic locking (`carts` → `product_variants ORDER BY id ASC FOR UPDATE`), kompensasi stok gagal PG, Webhook verifikasi SHA-512, `sync-payment`, dan `Self-Cancel`.
- [ ] **BE-07** (`FR-008`, `ADR-005`) — Bangun `POST /orders/{id}/reorder` (Ulangi Transaksi), `POST /orders/{id}/complete`, dan **Background Worker** (`SKIP LOCKED`): Auto-Expire Order, Auto-Complete (3 hari + 48 jam, hormati `is_auto_complete_held`) + Auto-Upgrade VIP, dan Cleanup Order Gagal Lama.
- [ ] **BE-08** (`FR-010`–`FR-014`, `ADR-002`) — Bangun `StorageAdapter` (local + S3/R2) dan seluruh endpoint `/admin/*`: Dashboard, CMS Banner/FAQ/Kategori/Size Guide, Produk/Varian/Drop, Voucher, Order (optimistic locking `version` + Resi + Hold), Pelanggan (Cari WA + Override VIP + Export CSV), Settings Dinamis, dan Audit Log *append-only*.

---

## Stage 3B — Dev Frontend (Next.js App Router + TypeScript + Tailwind CSS)

- [ ] **FE-01** (`ADR-001`) — Setup Next.js App Router, Tailwind CSS, Design Tokens, API Client (auto-refresh token + `Idempotency-Key` helper), dan layout responsif iOS Safari (`100dvh`, `safe-area-inset`).
- [ ] **FE-02** (`FR-001`, `FR-002`) — Implementasi halaman Daftar, Verifikasi WA OTP (countdown 60s), Login (Username/WA), Lupa Password WA OTP, Profil, Buku Alamat, dan Tracker EXP Member VIP.
- [ ] **FE-03** (`FR-003`, `FR-004`, `FR-009`) — Implementasi Beranda (Banner + Countdown Tiered Drop), Katalog & Filter, Detail Produk Multi-Varian + Modal Panduan Ukuran, halaman `/faq` accordion, Notifikasi, dan tombol Redirect WA Admin.
- [ ] **FE-04** (`FR-005`, `FR-006`) — Implementasi Keranjang (Guest localStorage + auto-merge + sinkron server) dan halaman Checkout (pilih alamat, kurir ongkir otomatis, input voucher).
- [ ] **FE-05** (`FR-007`, `FR-008`) — Implementasi halaman Pembayaran QRIS/VA (timer expire + cek status), Riwayat Order (tab Aktif/Selesai/Gagal), Detail Order (Salin Resi + Link Lacak, Self-Cancel, Ulangi Transaksi, Konfirmasi Diterima).
- [ ] **FE-06** (`FR-010`–`FR-014`) — Implementasi Portal Web Admin (`/admin/*`): Dashboard, CMS (Banner, FAQ, Kategori, Panduan Ukuran), Produk & Jadwal Drop, Voucher, Pesanan (Resi & Hold Auto-Complete), Pelanggan (Cari WA, Override VIP, Export CSV), Pengaturan Dinamis, dan Audit Log.

---

## Stage 4 — Integration, UAT, QA & Release

- [ ] **QA-01** (`FR-001`–`FR-014`) — Uji integrasi End-to-End seluruh alur + 6 state error matrix (Happy, Empty, 422, 401/403, 409, 502) & lengkapi kolom RTM di `SDD.md`.
- [ ] **QA-02** (`SDD §6`) — Uji keamanan STRIDE: Webhook signature palsu, tampering harga/fase VIP, IDOR order/alamat, rate limit OTP, dan RBAC 2 arah (termasuk blokir `ADMIN` belanja).
- [ ] **QA-03** (`SDD §4`, `§5`) — Uji konkurensi checkout SKU terakhir (anti-overselling), uji tampilan iOS Safari (390×844) & Desktop (1440×900), serta verifikasi Core Web Vitals.
- [ ] **REL-01** (`SDD §7`) — Setup environment produksi (PostgreSQL TLS, R2/S3, Midtrans Live/Sandbox, RajaOngkir, WA OTP, dynamic `PORT`, CORS), jalankan migrasi, dan rilis `v1.0`.