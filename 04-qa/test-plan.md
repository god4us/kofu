# `04-qa/test-plan.md` — Kofu (`PRJ-02`) Master QA Test Plan

> **Stage / Phase:** Stage 4 — Phase Q0 & Q1 (Read-Only terhadap `03-app/`)  
> **Project:** Kofu D2C Kids Clothing (`PRJ-02`)  
> **Spec Acuan:** [PRD.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/01-spec/PRD.md), [SDD.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/01-spec/SDD.md), [openapi.yaml](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/01-spec/openapi.yaml)  
> **Status:** Locked untuk Eksekusi Phase Q1A & Q1B

---

## 1. Ruang Lingkup & Lingkungan Uji

| Parameter | Nilai |
| :--- | :--- |
| **Baseline Repo / Commit** | `65218e9` (`feat(app): complete full-stack cloud-native build & UAT sync` / baseline `v3.0-dev`) |
| **Frontend URL (Live)** | `http://localhost:3000` (Next.js App Router, TypeScript, Tailwind CSS) |
| **Backend API URL (Live)** | `http://localhost:8080` (Go REST API + `chi` + `pgx/v5` + `sqlc`, base `/api/v1`) |
| **Health / Readiness** | `GET http://localhost:8080/healthz`, `GET http://localhost:8080/readyz` |
| **Database** | PostgreSQL (`kofu_db`), reset bersih via `go run ./cmd/seed -reset` di `03-app/backend/` |
| **Akun Seed Uji** | `bunda_rina` (`MEMBER_VIP`, spend Rp 2.850.000), `ibu_sari` (`MEMBER`, spend Rp 1.450.000), `admin_kofu` (`ADMIN`), password `Kofu1234`, OTP mock `123456` |
| **Browser Audit Viewports** | `375x812` (iPhone SE/mini), `390x844` (iPhone 14/15), `768x1024` (iPad Portrait), `1440x900` (Desktop) |
| **Integrasi Mode Dev** | `PaymentAdapter` (mock Midtrans), `ShippingAdapter` (mock RajaOngkir), `WhatsAppAdapter` (mock OTP `123456`), `StorageAdapter` (local) |
| **Aturan Disiplin Q0–Q1** | **STRICT READ-ONLY** terhadap seluruh isi `03-app/` (0 baris diubah/ditambah; `03-app/frontend/package.json` tidak dimodifikasi). Semua defect dicatat jujur ke `04-qa/bug-log.md`. |

### Cakupan Pengujian
1. **Q1A — Functional E2E Live (`04-qa/scripts/q1_e2e_functional.mjs`)**: `TC-001` s.d. `TC-040` mencakup seluruh `FR-001..FR-014`, `BR-001..BR-012`, RBAC 2 arah, dan 6 kondisi error uniform envelope (`401`, `403`, `404`, `409`, `422`, `429`).
2. **Q1B — iOS Safari & Responsive Browser Audit (`04-qa/scripts/q1_ios_ui_audit.mjs`)**: `TC-041` s.d. `TC-045` mencakup Strict Non-Goals DOM check serta 6 kriteria mutlak lintas 4 viewport pada seluruh rute Publik, Member, dan Web Admin.

### Di Luar Ruang Lingkup Phase Q1 (Dijadwalkan Phase Q2–Q4)
- Load testing Apache JMeter & stress race-condition DB invariant (Phase Q2).
- Penetration testing STRIDE penuh termasuk `APP_ENV=production` & tampering JWT (Phase Q3).
- Perbaikan kode defect & regression re-run (Phase Q4).

---

## 2. Definisi Severity Defect

| Severity | Label | Definisi & Dampak | Contoh |
| :--- | :--- | :--- | :--- |
| **`P0`** | Blocker | Sistem crash, *data corruption*, kebocoran stok/saldo, *auth bypass*, RBAC jebol, secret bocor, atau alur inti checkout/login tidak bisa berjalan sama sekali. | `MEMBER` bisa akses `/admin/*`, `stock_qty < 0`, duplicate order dari `Idempotency-Key` sama, `500` pada alur utama. |
| **`P1`** | Critical | Kegagalan fungsi utama terhadap AC `FR`/`BR`, kegagalan uniform error envelope, halaman rute wajib `404`/crash, **iOS input auto-zoom (`font-size < 16px`)**, atau **horizontal overflow** pada viewport target. | `input` mobile `14px`, `scrollWidth > innerWidth`, voucher `VIP_ONLY` bisa dipakai `MEMBER`, harga VIP salah hitung, broken image aset produk. |
| **`P2`** | Major | Pelanggaran UX & aksesibilitas penting: **touch target mobile `< 44x44px`**, **lantai tipografi `< 12px`** (termasuk di `/admin/*`), hydration/console/CSP warning/error, atau kekurangan metadata PWA/iOS. | Tombol mobile `36x36px`, badge teks `11px`, React hydration warning, `apple-touch-icon` gagal muat. |
| **`P3`** | Minor | Masalah kosmetik minor, copywriting kurang konsisten, alignment kecil, atau ketidaksesuaian dokumentasi non-fungsional. | Typo minor, spacing tidak rata 2px, label tooltip minor. |

---

## 3. Matriks Test Case Lengkap (`TC-001` s.d. `TC-045`)

| TC ID | Pilar | FR / BR | Endpoint / Route (RTM SDD) | Prasyarat | Langkah Uji Ringkas | Ekspektasi Hasil |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `TC-001` | Q1A | `FR-001`, `BR-001`, `BR-002` | `POST /auth/register` | Guest, nomor WA `08xxx` & username unik | Kirim registrasi dengan `wa_number: "085711223344"`, username valid, password ≥ 8 char (huruf+angka). | `201 Created`, `wa_number` dinormalisasi ke `6285711223344`, status `PENDING_WA_VERIFICATION`, `X-Request-ID` ada. |
| `TC-002` | Q1A | `FR-001`, `BR-001` | `POST /auth/login` | Akun hasil `TC-001` belum verifikasi OTP | Coba login memakai username/WA dan password benar sebelum verifikasi OTP. | `403 Forbidden` (akun wajib verifikasi WA OTP terlebih dahulu). |
| `TC-003` | Q1A | `FR-001`, `BR-002` | `POST /auth/resend-otp`, `POST /auth/verify-wa-otp` | Akun `TC-001` baru dibuat (< 60s) | (a) Panggil `resend-otp` < 60 detik; (b) verifikasi OTP mock `123456`. | (a) `429 Too Many Requests`; (b) `200 OK`, akun menjadi `ACTIVE`, access token + refresh cookie diterbitkan. |
| `TC-004` | Q1A | `FR-001`, `BR-001` | `POST /auth/login`, `POST /auth/refresh` | Akun `TC-001` aktif | Login via `username`, login via `wa_number` (`085711223344`), lalu panggil `POST /auth/refresh` membawa cookie `kofu_refresh_token`. | Ketiganya `200 OK`; `refresh` merotasi cookie & menerbitkan access token baru. |
| `TC-005` | Q1A | `FR-001`, `BR-002` | `POST /auth/forgot-password`, `reset-password`, `logout` | Akun `TC-001` aktif | Request lupa password → reset password dengan OTP `123456` → login pakai password baru → `logout` → coba `refresh` ulang cookie lama. | Forgot/reset/logout `200 OK`; login password baru `200 OK`; refresh cookie lama ditolak `401`. |
| `TC-006` | Q1A | `FR-002`, `BR-005` | `GET /me`, `PATCH /me` | Login `ibu_sari` (`MEMBER`) | Ambil profil (`GET /me`), periksa `lifetime_spend` vs `vip_threshold_amount`, ubah `full_name` & `wa_promo_opt_in` lalu kembalikan. | `200 OK`, field EXP & progres VIP akurat (`1.450.000` / `2.500.000`). |
| `TC-007` | Q1A | `FR-002`, `BR-001` | `POST /me/addresses`, `GET /me/addresses` | Login `ibu_sari` | Tambah alamat baru dengan `is_default: true`, lalu list seluruh alamat. | `201 Created`; tepat **1** alamat memiliki `is_default === true` (alamat baru; alamat lama otomatis `false`). |
| `TC-008` | Q1A | `FR-002` (IDOR) | `PATCH/DELETE /me/addresses/{id}` | Login `bunda_rina` & punya ID alamat milik `ibu_sari` | `bunda_rina` mencoba membaca/mengubah/menghapus alamat milik `ibu_sari`. | Ditolak `403` atau `404` (isolasi kepemilikan alamat terjaga). |
| `TC-009` | Q1A | `FR-003`, `FR-010` | `GET /storefront/home` | DB seed bersih, Guest | Panggil `/storefront/home`. | `200 OK`; memuat **3 banner aktif**, **3 baris beranda** (new drop/featured, bestseller, clearance), kategori, CS WA, dan `server_time`. |
| `TC-010` | Q1A | `FR-003` | `GET /products` | Guest & `MEMBER_VIP` | Bandingkan harga katalog `bunda_rina` vs Guest/`ibu_sari` serta cek keberadaan `images`, `colors`, dan filter/sort. | `200 OK`; Guest/`ibu_sari` melihat `price_regular`, `bunda_rina` mendapat `price_vip` (`price_vip <= price_regular`). |
| `TC-011` | Q1A | `FR-003` | `GET /products/legging-flare-rib-oat` | Guest | Ambil detail produk `legging-flare-rib-oat`. | `200 OK`; galeri 1–5 foto terurut dengan `alt_text`, maks. 3 `related_products`, dan `size_guide` terlampir. |
| `TC-012` | Q1A | `FR-003`, `FR-004` | `GET /products/tidak-ada-slug` | Guest | Panggil slug fiktif. | `404 Not Found` dengan uniform JSON envelope & `X-Request-ID`. |
| `TC-013` | Q1A | `FR-004`, `BR-004` | `POST /cart/items` (`VIP_EARLY_ACCESS`) | Login `bunda_rina` (`MEMBER_VIP`) | Tambah varian produk `kemeja-ruffle-muslin-nara` (fase `VIP_EARLY_ACCESS`, stok > 0) ke keranjang. | `200 OK`, item berhasil masuk keranjang VIP. |
| `TC-014` | Q1A | `FR-004`, `BR-004` | `POST /cart/items` (`VIP_EARLY_ACCESS`) | Login `ibu_sari` (`MEMBER`) | Coba tambah varian yang sama (`VIP_EARLY_ACCESS`). | `403 Forbidden` dengan kode error `VIP_ACCESS_REQUIRED`. |
| `TC-015` | Q1A | `FR-004`, `BR-004` | `POST /cart/items` (`COMING_SOON`) | Login `bunda_rina` (`MEMBER_VIP`) | Coba tambah varian produk `jaket-fleece-cozy-sage` (fase `COMING_SOON`). | `403 Forbidden` (`PRODUCT_NOT_RELEASED`). |
| `TC-016` | Q1A | `FR-003`, `BR-004` | `POST /cart/items` (stok 0) | Login `bunda_rina` | Coba tambah varian stok `0` (`tunik-smock-ruffle-blush` 2T / `cardigan-rajut-rosewood-hana` 10T). | Ditolak `409 Conflict` (`INSUFFICIENT_STOCK`). |
| `TC-017` | Q1A | `FR-005`, `BR-007` | `POST /cart/items`, `GET /cart`, `PATCH /cart/items/{variantId}` | Login `ibu_sari` | Tambah item produk `OPEN` (`celana-baggy-yuka-sand` / `legging-flare-rib-oat`), baca keranjang, update qty. | `200 OK`, qty & subtotal sesuai `price_regular` server. |
| `TC-018` | Q1A | `FR-005`, `BR-007` | `PATCH /cart/items/{variantId}` (melebihi stok) | Item aktif di cart `ibu_sari` | Update qty melebihi stok varian (mis. `999`). | Ditolak `409` atau di-clamp ke batas stok tersedia sesuai kontrak API (tidak boleh melebihi stok DB). |
| `TC-019` | Q1A | `FR-005`, `BR-007` | `POST /cart/merge` | Login `ibu_sari` | Kirim payload `items` berisi qty besar melebihi stok varian `OPEN`. | `200 OK`, item di-merge & qty di-clamp ke sisa stok tersedia beserta pesan penyesuaian. |
| `TC-020` | Q1A | `FR-006`, `BR-012` | `GET /shipping/destinations`, `POST /shipping/rates` | Login `bunda_rina` punya cart & alamat | Cari destinasi (`q=kebayoran`), lalu panggil `POST /shipping/rates` 2× berturut-turut untuk alamat sama. | `200 OK`; destinasi valid; respons ongkir ke-2 konsisten & cepat (cache `shipping_rate_cache` bekerja). |
| `TC-021` | Q1A | `FR-006`, `BR-008` | `POST /vouchers/validate` (`KOFU10`) | Login `ibu_sari`, subtotal ≥ Rp 200.000 | Validasi voucher `KOFU10`. | `200 OK`, `discount_amount` dihitung sesuai 10% (maks. Rp 30.000). |
| `TC-022` | Q1A | `FR-006`, `BR-008` | `POST /vouchers/validate` (`VIP25`) | Login `ibu_sari` lalu `bunda_rina` | Validasi `VIP25` oleh `ibu_sari` (`MEMBER`), lalu oleh `bunda_rina` (`MEMBER_VIP`). | `ibu_sari` ditolak `403` (`VOUCHER_VIP_ONLY`); `bunda_rina` lulus `200 OK` potongan Rp 25.000. |
| `TC-023` | Q1A | `FR-006`, `BR-008` | `POST /vouchers/validate` (invalid/expired/empty) | Login `bunda_rina` | Validasi kode kosong `""`, kode ngawur `VOUCHER_NGAWUR_999`, dan voucher kedaluwarsa `DESEMBER5`. | Kode kosong ditolak `422`; kode ngawur ditolak `404` (`VOUCHER_NOT_FOUND` sesuai `openapi.yaml`); `DESEMBER5` ditolak `409` (`VOUCHER_EXPIRED`). |
| `TC-024` | Q1A | `FR-007`, `BR-009` | `POST /orders` (`Idempotency-Key`) | Login `bunda_rina` punya cart + alamat + kurir | Kirim `POST /orders` 2× dengan `Idempotency-Key` UUID yang sama. | Keduanya mengembalikan `order.id` & `order_number` yang **identik** tanpa duplikasi order atau pemotongan stok ganda. |
| `TC-025` | Q1A | `FR-007`, `BR-010` | `POST /orders/{id}/cancel` (`PENDING_PAYMENT`) | Order baru hasil `TC-024` | Catat stok varian, lakukan self-cancel, lalu cek ulang stok varian. | `200 OK`, status berubah menjadi `CANCELLED` dan stok varian kembali persis ke angka semula. |
| `TC-026` | Q1A | `FR-007`, `BR-010` | `POST /orders/{id}/cancel` (non-`PENDING_PAYMENT`) | Order `#KFU-2026-0046` (`SHIPPED`) milik `bunda_rina` | Coba self-cancel order berstatus `SHIPPED`. | Ditolak `409 Conflict` (`INVALID_STATE_TRANSITION`). |
| `TC-027` | Q1A | `FR-008`, `BR-010` | `POST /orders/{id}/reorder` | Order batal hasil `TC-025` / `#KFU-2026-0034` | Panggil `reorder` dari order berstatus `CANCELLED`. | `200 OK`, item tersedia disalin kembali ke keranjang aktif. |
| `TC-028` | Q1A | `FR-007` | `POST /orders/{id}/sync-payment` | Order `PENDING_PAYMENT` `#KFU-2026-0052` | Panggil `sync-payment` 2× beruntun dalam < 15 detik. | Panggilan ke-1 `200 OK`; panggilan ke-2 ditolak `429 Too Many Requests` (cooldown 15 detik). |
| `TC-029` | Q1A | `FR-008`, `BR-005`, `BR-006` | `POST /orders/{id}/complete`, `GET /me`, `GET /notifications` | Order `#KFU-2026-0048` (`SHIPPED`, `exp_eligible=1.122.000`, `shipping=18.000`) milik `ibu_sari` (`1.450.000`) | Konfirmasi terima `#KFU-2026-0048`, cek `GET /me` & `GET /notifications`. | `200 OK`, `lifetime_spend` menjadi `2.572.000` (tanpa ongkir `18.000`), role otomatis naik ke `MEMBER_VIP`, notifikasi selamat VIP muncul. |
| `TC-030` | Q1A | `FR-009` | `GET /faqs`, `GET /notifications`, `PATCH /notifications/{id}/read` | Login `ibu_sari` | Ambil daftar FAQ publik, ambil notifikasi user, tandai 1 notifikasi sebagai dibaca. | Ketiganya `200 OK`; `is_read` berubah menjadi `true`; FAQ memuat data seed aktif. |
| `TC-031` | Q1A | `FR-010..014`, `BR-012` (RBAC) | `GET /admin/dashboard` | Guest & `bunda_rina` (`MEMBER_VIP`) | Akses `/admin/dashboard` tanpa token & dengan token `bunda_rina`. | Guest → `401 Unauthorized`; `bunda_rina` → `403 Forbidden`. |
| `TC-032` | Q1A | `BR-012` (RBAC 2 Arah) | `GET /me/addresses`, `POST /cart/items`, `GET /orders` | Login `admin_kofu` (`ADMIN`) | Akses endpoint transaksi pelanggan menggunakan token `admin_kofu`. | Ketiganya ditolak `403 Forbidden` (`ADMIN_CANNOT_TRANSACT`). |
| `TC-033` | Q1A | `FR-010` | `GET /admin/dashboard` | Login `admin_kofu` | Ambil KPI dashboard admin. | `200 OK`; memuat metrik omzet, order perlu proses, held orders, total VIP, WA opt-in, low stock SKU. |
| `TC-034` | Q1A | `FR-011`, `BR-003`, `BR-004` | `POST /admin/products`, `POST /admin/uploads/image` | Login `admin_kofu` | (a) Submit produk dengan `price_vip > price_regular`; (b) upload file non-gambar / invalid type atau > 5 MB; (c) submit produk valid 1–5 foto lalu arsipkan. | (a) `422`; (b) `422`; (c) `201 Created` lalu archive `200 OK`. |
| `TC-035` | Q1A | `FR-013`, `BR-011` | `PATCH /admin/orders/{id}/hold`, `PATCH /admin/orders/{id}/process` | Login `admin_kofu`, order `#KFU-2026-0046` (`SHIPPED`) | (a) Hold tanpa alasan; (b) Hold dengan alasan & versi benar; (c) Kirim aksi dengan `version` usang. | (a) `422`; (b) `200 OK` (`is_auto_complete_held: true`); (c) `409 Conflict` (`OPTIMISTIC_LOCK_CONFLICT`). |
| `TC-036` | Q1A | `FR-012`, `BR-008` | `POST /admin/vouchers` | Login `admin_kofu` | Coba buat voucher duplikat `kofu10` (lowercase dari `KOFU10`). | Ditolak `409 Conflict` (`UNIQUE (UPPER(code))`). |
| `TC-037` | Q1A | `FR-014`, `BR-001` | `GET /admin/customers?q=081234567890`, `GET /admin/customers/export-wa` | Login `admin_kofu` | Cari pelanggan pakai format `081234567890`; ekspor CSV WA Opt-In. | Pencarian menemukan `bunda_rina` (`6281234567890`); export mengembalikan `200 OK` `Content-Type: text/csv` berisi hanya user opt-in aktif. |
| `TC-038` | Q1A | `FR-010` | `GET /admin/cms`, `POST/DELETE /admin/cms/categories`, `POST/DELETE /admin/cms/faqs` | Login `admin_kofu` | Verifikasi data 4 tab CMS (`banners`, `categories`, `size_guides`, `faqs`), buat kategori tanpa slug lalu cek auto-slug unik & hapus kembali. | `200`/`201 OK`; kategori baru memiliki `slug` otomatis unik dan berhasil dihapus. |
| `TC-039` | Q1A | `FR-010`, `FR-014`, `BR-006` | `PATCH /admin/settings`, `GET /me` (`bunda_rina`), `GET /admin/audit-logs` | Login `admin_kofu` & `bunda_rina` | Ubah `vip_threshold_amount` menjadi `5000000`, verifikasi `bunda_rina` (spend `2.850.000`) tetap `MEMBER_VIP` (*grandfathered*), kembalikan threshold, lalu cek `/admin/audit-logs`. | `bunda_rina` tetap `MEMBER_VIP`; `GET /admin/audit-logs` mencatat seluruh aksi admin (`CREATE/UPDATE/EXPORT`). |
| `TC-040` | Q1A | NFR / SDD Sec 6 | Lintas endpoint error (`401`, `403`, `404`, `409`, `422`, `429`) | Hasil seluruh eksekusi Q1A | Inspeksi struktur body & header respons untuk semua 6 kode error (`401`, `403`, `404`, `409`, `422`, `429`). | Semua memiliki uniform JSON envelope `{ success: false, message, data, errors }`, header `X-Request-ID`, tanpa stack trace dan tanpa `500`. |
| `TC-041` | Q1B | Strict Non-Goals PRD Sec 8 | Halaman publik (`/`, `/catalog`, `/products/legging-flare-rib-oat`, `/faq`) | Browser headless, DB seed bersih | Inspeksi teks & kontrol DOM publik untuk kata/fitur terlarang: wishlist/favorit/hati, rating bintang, dropship, live chat in-app, Google OAuth. | `0` fitur Strict Non-Goals muncul di UI publik. |
| `TC-042` | Q1B | NFR iOS / Responsive | 20 route Publik/Member/Admin × 4 viewport (`375x812`, `390x844`, `768x1024`, `1440x900`) | Sesi `bunda_rina` & `admin_kofu` | Ukur `document.documentElement.scrollWidth <= window.innerWidth` pada setiap kombinasi halaman × viewport. | `0` horizontal overflow pada seluruh kombinasi. |
| `TC-043` | Q1B | NFR iOS Safari | 20 route × 4 viewport (lantai font) + mobile `375x812` & `390x844` (input) | Sesi `bunda_rina` & `admin_kofu` | Ukur `computedStyle.fontSize` seluruh visible text nodes (`>= 12px`, termasuk `/admin/*`) dan seluruh `<input>/<select>/<textarea>` mobile (`>= 16px`). | `0` teks tampak `< 12px`; `0` input mobile `< 16px`. |
| `TC-044` | Q1B | NFR Touch Target | 20 route × mobile `375x812` & `390x844` | Sesi `bunda_rina` & `admin_kofu` | Ukur bounding box seluruh elemen interaktif tampak (`button`, `a`, `[role="button"]`, checkbox/radio wrapper). | `0` kontrol interaktif tampak dengan ukuran `< 44x44px`. |
| `TC-045` | Q1B | NFR Media, Runtime & PWA | 20 route × 4 viewport + `/manifest.webmanifest` + `<link rel="apple-touch-icon">` | Server live lokal | Cek `img.complete && img.naturalWidth > 0`, console error, pageerror, CSP violation, React hydration warning, manifest JSON (`name`, `icons`, `display`), `apple-touch-icon` `200 OK`, dan `viewport-fit=cover`. | `0` broken images, `0` console/page/CSP/hydration error, manifest valid `200 OK`, icon `200 OK`, `viewport-fit=cover` ada. |

---

## 4. Ringkasan Cakupan `FR` & `BR`

| ID | Tercakup pada TC |
| :--- | :--- |
| `FR-001` | `TC-001`..`TC-005` |
| `FR-002` | `TC-006`..`TC-008` |
| `FR-003` | `TC-009`..`TC-012`, `TC-016` |
| `FR-004` | `TC-012`..`TC-015` |
| `FR-005` | `TC-017`..`TC-019` |
| `FR-006` | `TC-020`..`TC-023` |
| `FR-007` | `TC-024`..`TC-026`, `TC-028` |
| `FR-008` | `TC-027`, `TC-029` |
| `FR-009` | `TC-030` |
| `FR-010` | `TC-009`, `TC-033`, `TC-038`, `TC-039` |
| `FR-011` | `TC-034` |
| `FR-012` | `TC-036` |
| `FR-013` | `TC-035` |
| `FR-014` | `TC-037`, `TC-039` |
| `BR-001..BR-012` | Seluruhnya terverifikasi pada `TC-001`..`TC-039` |
| Error Envelope & RBAC 2 Arah | `TC-008`, `TC-031`, `TC-032`, `TC-040` |
| Strict Non-Goals & iOS/Responsive | `TC-041`..`TC-045` |
