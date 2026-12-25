# `04-qa/qa-report.md` — Kofu (`PRJ-02`) Final QA Release Report (`v4.0-qa`)

> **Verdict Rilis:** **`GO — APPROVED FOR RELEASE`**  
> **Tanggal Sign-Off:** 2026-12-25  
> **Proyek:** Kofu D2C Kids Clothing (`PRJ-02`)  
> **Baseline Kode Awal:** `65218e9` (`feat(app): complete full-stack cloud-native build & UAT sync`)  
> **Target Release Tag:** `v4.0-qa`  
> **Dokumen Terkait:** [test-plan.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/test-plan.md) · [bug-log.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/bug-log.md) · [SDD.md](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/01-spec/SDD.md) · [openapi.yaml](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/01-spec/openapi.yaml)

---

## 1. Executive Summary & Release Verdict

Seluruh 4 pilar verifikasi QA Stage 4 (**Q1 Functional & iOS/Responsive**, **Q2 Apache JMeter 5.5 + Concurrency/DB Invariants**, **Q3 OWASP Top 10 / STRIDE / `APP_ENV=production`**, dan **Q4 Bugfix + Full Regression**) telah diselesaikan dengan hasil **100% PASS** dan **`0` defect terbuka (`0 P0`, `0 P1`, `0 P2`, `0 P3`)**.

| Pilar QA | Hasil Regresi Akhir | Verdict |
| :--- | :--- | :---: |
| **Q1A — Functional E2E Live** (`TC-001`–`TC-040`) | **`40/40 PASS`**, `0 FAIL`, `0 HTTP 500` | **PASS** |
| **Q1B — iOS Safari & Responsive Audit** (20 rute × 4 viewport) | **`80/80 PASS`**, `0` overflow, `0` font `<12px`, `0` input `<16px`, `0` target `<44px`, `0` broken image, `0` console/CSP/hydration error | **PASS** |
| **Q2A — Apache JMeter 5.5 CLI Load Test** | **`2.505` sample**, **`0` HTTP `5xx`**, Read `p95 = 1–3ms`, `POST /orders p95 = 8.9ms`, Throughput **`234.6 req/s`** | **PASS** |
| **Q2B — Race Condition & `psql` DB Invariants** | **`4/4` skenario PASS**, `negative_stock_rows=0`, `duplicate_idem=0`, `orphan_order_items=0` | **PASS** |
| **Q3A/B/C — OWASP Top 10, STRIDE & Prod Guards** | **`24/24 PASS`** Q3A, **`0` static sinks** (119 FE / 54 BE), **`Q3C_OVERALL=PASS`**, FE Prod headers bersih (`X-Powered-By` hilang, tanpa `'unsafe-eval'`) | **PASS** |
| **Build, Lint & Automated Tests** | Go `vet=0`, `build=0`, `test`: `13` test + `6` subtest **PASS** (`0` SKIP); FE `eslint=0`, `next build=0` (`27/27` halaman, termasuk `/admin/audit-logs`) | **PASS** |
| **Defect Status (`04-qa/bug-log.md`)** | `10` ditemukan → **`10 CLOSED (VERIFIED)`**, **`0 OPEN`** | **PASS** |

---

## 2. Q1A — Functional E2E Live (`40/40 PASS`)

Sumber: [q1_e2e_functional.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q1_e2e_functional.mjs) · [q1_e2e_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q1_e2e_results.json)

- **Cakupan:** Seluruh `14` Functional Requirements (`FR-001`–`FR-014`), `12` Business Rules (`BR-001`–`BR-012`), RBAC 2 arah (`GUEST`/`MEMBER`/`MEMBER_VIP` vs `ADMIN`), dan 6 kondisi error uniform JSON (`401`, `403`, `404`, `409`, `422`, `429`) lengkap dengan header `X-Request-ID`.
- **Verifikasi Fix Utama Q4:**
  - `TC-019` (`POST /cart/merge`): qty di-clamp ke stok (`12`) dan mengembalikan `warnings` non-kosong (`warnings=1`).
  - `TC-020` (`POST /shipping/rates`): respons konsisten dengan indikator eksplisit `cached: false` (miss) → `cached: true` (hit).
  - `TC-023` (`POST /vouchers/validate`): kode kosong `""` → `422`, kode tidak dikenal → `404 VOUCHER_NOT_FOUND` (sesuai `openapi.yaml`), `DESEMBER5` expired → `409 VOUCHER_EXPIRED`.
  - `TC-029` (`#KFU-2026-0048`): `lifetime_spend` bertambah tanpa ongkir (`1.450.000 + 1.122.000 = 2.572.000`), role otomatis naik ke `MEMBER_VIP` + notifikasi VIP muncul.

---

## 3. Q1B — iOS Safari & Responsive Browser Audit (`80/80 PASS`)

Sumber: [q1_ios_ui_audit.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q1_ios_ui_audit.mjs) · [q1_ios_audit_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q1_ios_audit_results.json)

- **Viewports:** `375x812` (iPhone SE/mini), `390x844` (iPhone 14/15), `768x1024` (iPad Portrait), `1440x900` (Desktop).
- **Rute (20):** 11 rute Publik/Member (`/`, `/catalog`, `/products/legging-flare-rib-oat`, `/cart`, `/checkout`, `/orders`, `/account`, `/faq`, `/notifications`, `/auth/login`, `/auth/register`) + 9 rute Web Admin (`/admin`, `/admin/products`, `/admin/products/editor`, `/admin/orders`, `/admin/vouchers`, `/admin/customers`, `/admin/cms`, `/admin/settings`, `/admin/audit-logs`).

| Kriteria Mutlak | Sebelum Q4A | Sesudah Q4B (`80` cek) | Status |
| :--- | :---: | :---: | :---: |
| Horizontal Overflow (`scrollWidth <= innerWidth`) | `0` | **`0`** | **PASS** |
| Lantai Tipografi `< 12px` (termasuk `/admin/*`) | `0` | **`0`** | **PASS** |
| Input Mobile `< 16px` (`375x812` & `390x844`) | `0` | **`0`** | **PASS** |
| Touch Target Mobile `< 44x44px` | `58` | **`0`** | **PASS** |
| Broken / Unloaded Images (setelah step-scroll) | `84` (lazy) | **`0`** (`0` HTTP `>= 400`) | **PASS** |
| Console Error (`401`/`403`/`404`/`429`) | `139` | **`0`** | **PASS** |
| PageError / CSP Violation / Hydration Warning | `0` | **`0`** | **PASS** |
| PWA `manifest.webmanifest`, `apple-touch-icon`, `viewport-fit=cover` | PASS | **PASS** (`200 OK` / `200 OK` / `true`) | **PASS** |
| Strict Non-Goals DOM Publik | `0` | **`0`** | **PASS** |

---

## 4. Q2 — Load & Concurrency Testing + DB Invariant

### 4.1 Q2A — Apache JMeter 5.5 CLI (Regresi Terbaru)
Sumber: [kofu.jmx](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/jmeter/kofu.jmx) · [statistics.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/jmeter/report-html/statistics.json)

| Endpoint | Samples | `5xx` | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | Req/s | Target NFR |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `GET /api/v1/storefront` | 500 | **0** | 1.54 | 1.0 | **3.0** | 4.0 | 17 | 50.8 | `p95 < 150ms` **PASS** |
| `GET /api/v1/products?limit=12` | 500 | **0** | 2.10 | 2.0 | **3.0** | 5.99 | 8 | 50.9 | `p95 < 150ms` **PASS** |
| `GET /api/v1/products/legging-flare-rib-oat` | 500 | **0** | 1.49 | 1.0 | **2.0** | 3.99 | 20 | 50.9 | `p95 < 150ms` **PASS** |
| `GET /api/v1/faqs` | 500 | **0** | 0.57 | 1.0 | **1.0** | 2.0 | 5 | 50.9 | `p95 < 150ms` **PASS** |
| `GET /api/v1/me` | 100 | **0** | 1.11 | 1.0 | **2.0** | 22.8 | 23 | 21.5 | `p95 < 150ms` **PASS** |
| `GET /api/v1/cart` | 100 | **0** | 1.16 | 1.0 | **2.0** | 2.99 | 3 | 21.6 | `p95 < 150ms` **PASS** |
| `POST /api/v1/shipping/rates` | 100 | **0** | 1.62 | 2.0 | **2.95** | 6.0 | 6 | 21.7 | `p95 < 150ms` **PASS** |
| `POST /api/v1/cart/items` | 100 | **0** | 1.43 | 1.0 | **3.95** | 14.95 | 15 | 21.6 | `0% 5xx` **PASS**\* |
| `POST /api/v1/orders` | 100 | **0** | 3.41 | 2.0 | **8.90** | 24.99 | 25 | 22.4 | `p95 < 300ms` **PASS**\* |
| **Total (termasuk 5 `setUp`)** | **2.505** | **0** | **1.56** | **1.0** | **3.0** | **5.0** | **102** | **234.6** | **PASS (`0% 5xx`)** |

\*Respons non-2xx (`85× 409` pada `/cart/items`, `95× 429` pada `/orders`) adalah bisnis guard normal (stok varian terbatas & `maxPendingPerUser = 3`).

### 4.2 Q2B — Race Condition & `psql` DB Invariants (`4/4 PASS`)
Sumber: [q2_concurrency_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q2_concurrency_results.json)

| Skenario | Distribusi HTTP | DB Orders | Rekonsiliasi Stok | Hasil |
| :--- | :--- | :---: | :---: | :---: |
| S1 — Multi-User Last-Stock Race (10 user, stok 2) | `201`: 2, `409`: 8 (`5xx`: 0) | 2 | `2 -> 0` | **PASS** |
| S2 — Single-User Parallel (8 key beda) | `201`: 1, `422`: 7 (`5xx`: 0) | 1 | `14 -> 13` | **PASS** |
| S3 — Double-Submit (8 key sama) | `201`: 6, `409`: 2 (`uniqueIds=1`, `5xx`: 0) | 1 | `15 -> 14` | **PASS** |
| S4 — Concurrent Cancel (8× paralel) | `200`: 1, `409`: 7 (`5xx`: 0) | Cancel 1× | `8 -> 10` (awal `10`) | **PASS** |

- **PostgreSQL 17.2 Invariant Queries:** `negative_stock_rows = 0`, `duplicate_idem = 0`, `orphan_order_items = 0`.
- **Rekonsiliasi SKU (`sku|stock_after|q2_reserved_qty|q2_cancelled_qty`):** `KFU-05-WAR-2T|14|1|0`, `KFU-06-DUS-4T|13|1|0`, `KFU-07-WAR2-4T|10|0|2`, `KFU-08-WAR2-2T|0|2|0`.

---

## 5. Q3 — Security, OWASP Top 10 & STRIDE Matrix

Sumber: [q3_security_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q3_security_results.json) · [q3_static_scan.mjs](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q3_static_scan.mjs) · [q3c_prod_results.json](file:///C:/Users/RIFKYFRDS/Documents/3.%20PRJ/kofu/04-qa/scripts/q3c_prod_results.json)

- **Q3A OWASP Top 10:** **`24/24 PASS`** (`0 FAIL`): unauth `401`, RBAC 2 arah `403`, IDOR `404`, path traversal `404`, JWT tampering `401`, refresh replay & logout `401`, cookie `HttpOnly; SameSite=Lax`, bcrypt `$2a$` & OTP hash 64 hex, 32 SQLi probes `0` `5xx`/bypass, XSS SSR escaping aman, mass-assignment `400`, price tampering `400`, webhook SHA-512 `401`/`200` idempoten, dangerous/oversize upload `422`, CORS whitelist, OTP 6× salah terkunci `429:OTP_MAX_ATTEMPTS`, brute-force login & forgot-password `429`.
- **Q3B Static Security Scan:** `119` file FE (`0` XSS sink, `0` `NEXT_PUBLIC_*SECRET*`); `54` file BE non-test (`0` `fmt.Sprintf` SQL, `0` raw SQL concat, `0` `/dev/` route, `0` hardcoded prod secret).
- **Q3C `APP_ENV=production` & FE Standalone Headers:**
  - Startup BE menolak: JWT secret pendek (`JWT_ACCESS_SECRET`), `CORS_ALLOWED_ORIGINS=*`, dan `PAYMENT_PROVIDER=mock`.
  - Valid prod BE: HSTS `max-age=31536000; includeSubDomains`, `/dev/*` `404`, `mock_action: "mark_paid"` diblokir (`PENDING_PAYMENT`), `0` stack/SQL leak.
  - Standalone FE (`/` & `/admin`): `X-Powered-By` **tidak ada**, `Content-Security-Policy` **aktif tanpa `'unsafe-eval'`**.
- **STRIDE Matrix (`SDD.md` Sec 6):** `Spoofing` **PASS**, `Tampering` **PASS**, `Repudiation` **PASS**, `Information Disclosure` **PASS**, `Denial of Service` **PASS**, `Elevation of Privilege` **PASS**.

---

## 6. Penutupan Defect (`04-qa/bug-log.md`)

- **Total Defect Ditemukan:** `10` (`0 P0`, `2 P1`, `4 P2`, `4 P3`).
- **Status Akhir:** **`10 CLOSED (VERIFIED)`**, **`0 OPEN`**.

---

## 7. Checklist Kesiapan Release (`v4.0-qa`)

- [x] `04-qa/test-plan.md` lengkap (`TC-001`–`TC-045`) & selaras dengan `openapi.yaml`.
- [x] RTM `01-spec/SDD.md` Bagian 10 terisi penuh `14/14 FR` (`FR-001`–`FR-014`).
- [x] Full Regression Q1A, Q1B, Q2A (JMeter 5.5), Q2B (`psql`), Q3A, Q3B, Q3C = **100% PASS**.
- [x] `04-qa/bug-log.md` = `0 OPEN` untuk P0, P1, P2, P3.
- [x] DB lokal di-reset bersih (`go run ./cmd/seed -reset`), seluruh server berhenti (`PORTS_LISTENING=0`).
- [x] Git privacy/secret check bersih (`_agent/`, `.env`, `.env.local`, `node_modules/`, `.next/` tidak ter-commit).
- [x] Ready untuk **Stage 5 / Phase R1 Cloud Provisioning & Live Smoke Test**.
