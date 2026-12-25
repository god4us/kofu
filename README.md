# KOFU (`PRJ-02`)

**Modern Kids Clothing D2C, Member VIP & Full-Control Web Admin**

> **Status Rilis:** `v5.0-live` · **QA Verdict:** `GO — APPROVED FOR RELEASE` · **Open Bugs:** `0` (`10 CLOSED / VERIFIED`)

Platform D2C pakaian anak *mobile-first* yang menggabungkan *editorial storefront* (`iOS Safari 390×844` & `Desktop 1440×900`), sistem loyalitas **Member VIP** berbasis akumulasi EXP belanja seumur hidup dengan *Tiered Drop* (akses awal 12 jam), autentikasi **WhatsApp OTP 6-digit**, keranjang sinkron lintas perangkat, transaksi otomatis (ongkir per kecamatan + Midtrans QRIS/VA + *Self-Cancel* + *Auto-Complete* 3h+48j), serta **Web Admin Full-Control**.

---

## Live Demo & Production Deployment

| Layanan | URL Resmi |
| :--- | :--- |
| **Live Web App (Storefront & Admin)** | `https://kofukids.vercel.app` |
| **Live API Healthcheck** | `https://kofu.up.railway.app/readyz` |

### Arsitektur Cloud Produksi
- **Frontend — Vercel:** Next.js `15` (App Router, TypeScript strict, Tailwind CSS, standalone build, CSP ketat tanpa `'unsafe-eval'`).
- **Backend API & Worker — Railway:** Go (`chi`, `pgx/v5`, `sqlc`) dalam container Docker multi-stage (`alpine:3.21`), structured JSON logging (`slog`), rate limiter proxy-aware, dan embedded background worker (`SKIP LOCKED`).
- **Database & Storage — Supabase:** PostgreSQL `16` melalui Supabase Pooler (`pgx.QueryExecModeCacheDescribe` + registrasi tipe UUID `AfterConnect` untuk kompatibilitas PgBouncer/Supavisor) serta S3-compatible Storage bucket **`kofu-media`**.
- **Pembayaran — Midtrans Sandbox:** QRIS & Virtual Account dengan verifikasi webhook SHA-512 idempoten.

```mermaid
flowchart LR
    User["Pelanggan & Admin (Mobile / Desktop)"] --> Vercel["Vercel (Next.js 15)"]
    Vercel --> Railway["Railway (Go chi / pgx/v5 / sqlc)"]
    Railway --> SupabaseDB["Supabase PostgreSQL 16 (Pooler cache_describe)"]
    Railway --> SupabaseS3["Supabase S3 Storage (kofu-media)"]
    Railway --> Midtrans["Midtrans Sandbox (QRIS / VA + Webhook)"]
```

---

## Akun Demo Publik (Penguji / Perekrut)

Seluruh akun demo menggunakan **kata sandi:** `Kofu1234` dan **OTP WhatsApp simulasi:** `123456`.

| Peran | Username | Nomor WhatsApp | Rute Utama |
| :--- | :--- | :--- | :--- |
| **Member VIP** | `bunda_rina` | `6281234567890` | `/` (Storefront & Akses Awal VIP) |
| **Member Reguler** | `ibu_sari` | `6281298765432` | `/` (Storefront & Checkout) |
| **Web Admin** | `admin_kofu` | `6281100000001` | `/admin` (Portal Full-Control) |

> **Catatan Keamanan:** Akun di atas adalah data demo publik untuk pengujian. Secret produksi, server key, dan `DATABASE_URL` tidak pernah disimpan di repositori.

---

## 4 Pilar Fitur Utama

1. **Auth Fokus WhatsApp & Cross-Device Cart** — Login Username/Nomor WA + password, verifikasi OTP 6-digit WhatsApp, dan keranjang belanja sinkron otomatis antara HP & Desktop.
2. **Member VIP & Tiered Drop** — Akumulasi EXP belanja seumur hidup tanpa reset tahunan, harga khusus VIP otomatis, voucher eksklusif `VIP_ONLY`, dan akses awal 12 jam sebelum rilis umum.
3. **Transaksi Otomatis & Ulangi Transaksi** — Perhitungan ongkir domestik otomatis (cache 60 menit), pembayaran Midtrans QRIS/VA, *Self-Cancel* order pending (stok kembali ke katalog), *Auto-Complete* 3 hari + 48 jam, dan *Ulangi Transaksi* dengan penyaringan SKU habis otomatis.
4. **Web Admin Full-Control** — CMS banner & top-bar, FAQ publik, editor produk multi-foto & jadwal rilis bertingkat, manajemen pesanan dengan *Hold Auto-Complete*, override tier VIP dengan alasan wajib, Export CSV WA Opt-In, serta Audit Log *append-only*.

---

## Ringkasan Metrik QA (`04-qa/qa-report.md`)

- **Verdict Rilis:** **`GO — APPROVED FOR RELEASE`**
- **Status Defect (`04-qa/bug-log.md`):** `10` ditemukan → **`10 CLOSED (VERIFIED)`**, **`0 OPEN`** (`0 P0`, `0 P1`, `0 P2`, `0 P3`)

| Pilar QA | Hasil | Verdict |
| :--- | :--- | :---: |
| **Q1A — Functional E2E Live** (`TC-001`–`TC-040`) | **`40/40 PASS`**, `0 FAIL`, `0 HTTP 500` | **PASS** |
| **Q1B — iOS Safari & Responsive Audit** (`20` rute × `4` viewport) | **`80/80 PASS`**, `0` overflow, `0` font `<12px`, `0` input `<16px`, `0` target `<44px`, `0` broken image, `0` console/CSP/hydration error | **PASS** |
| **Q2A — Apache JMeter 5.5 CLI Load Test** | **`2.505` sample**, **`0` HTTP `5xx`**, Read `p95 = 1–3ms`, `POST /orders p95 = 8.90ms`, Throughput **`234.6 req/s`** | **PASS** |
| **Q2B — Race Condition & DB Invariants** | **`4/4 PASS`**, `negative_stock_rows=0`, `duplicate_idem=0`, `orphan_order_items=0` | **PASS** |
| **Q3A/B/C — OWASP Top 10, STRIDE & Prod Guards** | **`24/24 PASS`** Q3A, **`0` static sinks**, **`Q3C_OVERALL=PASS`**, FE prod tanpa `X-Powered-By` & tanpa `'unsafe-eval'` | **PASS** |
| **Build, Lint & Automated Tests** | Go `vet=0`, `build=0`, `test`: `100% PASS` (`0` SKIP); FE `eslint=0`, `next build=0` (`27/27` halaman) | **PASS** |

---

## Struktur Repositori

- `01-spec/` — PRD, SDD (ERD, RTM, Debugging Runbook), `openapi.yaml`, dan backlog tugas.
- `02-design/` — Design System v2.0 (`DESIGN.md`, `design-tokens.json`, `kofu.figcraft`).
- `03-app/` — Kode produksi `frontend/` (Next.js 15) dan `backend/` (Go `chi`/`pgx/v5`/`sqlc`).
- `04-qa/` — `test-plan.md`, `bug-log.md`, `qa-report.md`, skrip audit, dan skenario JMeter.
- `05-portfolio/` — [PORTFOLIO_CARD.md](05-portfolio/PORTFOLIO_CARD.md) dan 7 slide showcase resolusi `2x`.
