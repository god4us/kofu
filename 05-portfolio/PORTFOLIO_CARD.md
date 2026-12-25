# PORTFOLIO CARD — Kofu (`PRJ-02`)

## Ringkasan Proyek
**Kofu — Modern Kids Clothing D2C, Member VIP & Full-Control Web Admin**

Platform D2C pakaian anak *mobile-first* yang menggabungkan *editorial storefront* berkecepatan tinggi (`iOS Safari 390×844` & `Desktop 1440×900`), sistem loyalitas **Member VIP** berbasis akumulasi EXP belanja seumur hidup dengan *Tiered Drop* (akses awal 12 jam), autentikasi **WhatsApp OTP 6-digit**, keranjang sinkron lintas perangkat, transaksi otomatis (ongkir per kecamatan + Midtrans QRIS/VA + *Self-Cancel* + *Auto-Complete* 3h+48j), serta **Web Admin Full-Control** tanpa fitur berlebih (*zero dropship, zero live chat bloat, zero wishlist noise*).

---

## Live Demo & Production Deployment
- **Live Web App (Storefront & Admin):** `https://kofukids.vercel.app`
- **Live API Healthcheck:** `https://kofu.up.railway.app/readyz`

### Akun Demo Publik (Penguji / Perekrut)
Sandi seluruh akun demo: **`Kofu1234`** · OTP WhatsApp simulasi: **`123456`**

| Peran | Username | Nomor WhatsApp | Rute |
| :--- | :--- | :--- | :--- |
| **Member VIP** | `bunda_rina` | `6281234567890` | `/` |
| **Member Reguler** | `ibu_sari` | `6281298765432` | `/` |
| **Web Admin** | `admin_kofu` | `6281100000001` | `/admin` |

---

## Stack & Arsitektur Cloud Produksi
- **Frontend (Vercel):** Next.js 15 (App Router, TypeScript, Tailwind CSS)
- **Backend API & Worker (Railway):** Go (`chi`, `pgx/v5`, `sqlc`, Goroutine Scheduler, Docker `alpine:3.21`)
- **Database & Storage (Supabase):** PostgreSQL 16 (Pooler mode `cache_describe`) + S3 Storage bucket `kofu-media`
- **Integrasi Eksternal (Pluggable Adapters):** Midtrans Sandbox (QRIS/VA + Webhook SHA-512), RajaOngkir Starter (Cache 60 menit), WhatsApp OTP Gateway

---

## 4 Pilar Fitur Utama
1. **Auth Fokus WhatsApp & Cross-Device Cart** — Login Username/Nomor WA + password, verifikasi OTP 6-digit WhatsApp, dan keranjang belanja sinkron otomatis antara HP & Desktop.
2. **Member VIP & Tiered Drop** — Akumulasi EXP belanja seumur hidup tanpa reset tahunan, harga khusus VIP otomatis, voucher eksklusif `VIP_ONLY`, dan akses awal 12 jam sebelum rilis umum.
3. **Transaksi Otomatis & Ulangi Transaksi** — Perhitungan ongkir domestik otomatis, pembayaran Midtrans QRIS/VA, *Self-Cancel* order pending (stok kembali ke katalog), *Auto-Complete* 3 hari + 48 jam, dan aksi *Ulangi Transaksi* dengan penyaringan SKU habis otomatis.
4. **Web Admin Full-Control** — CMS banner & top-bar, FAQ publik sederhana, editor produk & jadwal rilis bertingkat, tabel pesanan lebar penuh dengan *Hold Auto-Complete*, override tier VIP dengan alasan wajib, Export CSV WA Opt-In, serta Audit Log *append-only*.

---

## Metrik Desain & Prototipe (Terverifikasi dari `figcraft-cli info`)
| Metrik | Nilai Nyata |
| :--- | :--- |
| **Total Nodes (`kofu.figcraft`)** | **`6,610` nodes** (`4` halaman bersih) |
| **Layar & Standalone Overlays Aktif** | **`69` frames** (`38` Desktop `02A` · `31` Mobile `02B`) |
| **Portfolio Showcase (`00`)** | **`7` slides** (`364` nodes) · `--scale 2` PNG |
| **Master Components (`01`)** | **`47` komponen** *(termasuk `CMP-05` Hover-Expand & `CMP-10` Borderless Card)* |
| **Native Design Variables** | **`91` variabel** (`Editorial Fashion v2.0`) |
| **Text Styles & Tipografi** | **`13` styles** · `Plus Jakarta Sans` (`0` missing fonts · lantai **`>= 12px`**) |
| **Prototype Zero Dead-End (`02A` & `02B`)** | **`579` interaksi live** (`420` Desktop + `159` Mobile) · `0` broken · `0` cross-page · `0` orphan |
| **Embedded Images** | **`101` images** *(aset produk, logo transparan & capture showcase)* |

---

## Metrik QA & Release Readiness (`04-qa/qa-report.md`)
- **Verdict Rilis:** **`GO — APPROVED FOR RELEASE`** (`v5.0-live`)
- **Status Defect (`04-qa/bug-log.md`):** **`10 CLOSED (VERIFIED)`** · **`0 OPEN`** (`0 P0`, `0 P1`, `0 P2`, `0 P3`)

| Pilar QA | Hasil |
| :--- | :--- |
| **Q1A — Functional E2E Live** | **`40/40 PASS`**, `0 FAIL`, `0 HTTP 500` |
| **Q1B — iOS Safari & Responsive Audit** | **`80/80 PASS`** (`20` rute × `4` viewport, `0` overflow/font/input/touch/image/console error) |
| **Q2A — Apache JMeter 5.5 Load Test** | **`2.505` sample**, **`0` HTTP `5xx`**, Read `p95 = 1–3ms`, `POST /orders p95 = 8.90ms`, **`234.6 req/s`** |
| **Q2B — Race Condition & DB Invariants** | **`4/4 PASS`**, `negative_stock_rows=0`, `duplicate_idem=0`, `orphan_order_items=0` |
| **Q3A/B/C — Security & Prod Guards** | **`24/24 PASS`**, `0` static sinks, **`Q3C_OVERALL=PASS`** |
| **Build, Lint & Automated Tests** | Go `vet=0`, `build=0`, `test` PASS (`0` SKIP); FE `eslint=0`, `next build=0` (`27/27` halaman) |

---

## Galeri 7 Slide (`05-portfolio/`, `--scale 2`)
1. `00-dribbble-cover.png` (`3200×2400`) — Dribbble Cover
2. `01-behance-hero.png` (`2800×1800`) — Behance Hero Cover
3. `02-architecture-pillars.png` (`2800×1560`) — Product Architecture & 4 Core Pillars
4. `03-design-system.png` (`2800×1960`) — Design System v2.0 Highlight
5. `04-flow-storefront-checkout.png` (`2800×1960`) — Core Flow 01: Tiered Drop, Auth WA OTP & Checkout
6. `05-flow-vip-admin.png` (`2800×1960`) — Core Flow 02: Post-Purchase, Member VIP & Full-Control Admin
7. `06-complete-gallery.png` (`2800×5324`) — Complete Curated Screen & Overlay Gallery (`42` captures)
