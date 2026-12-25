# `04-qa/bug-log.md` — Kofu (`PRJ-02`) Defect Log (CLOSED — `v4.0-qa`)

> **Stage / Phase:** Stage 4 — Phase Q4B (Full Regression Q1 + Q2 + Q3 selesai)  
> **Tanggal Penutupan:** 2026-12-25  
> **Status Tiket:** **`0 OPEN`**, **`10 CLOSED (VERIFIED)`** (+ 1 temuan regresi kecil `/notifications` 401 di Q4B turut diperbaiki & diverifikasi ulang)

---

## 1. Ringkasan Penutupan Defect

| Severity | Total | `OPEN` | `CLOSED (VERIFIED)` |
| :--- | :---: | :---: | :---: |
| **`P0`** (Blocker / Data Corruption / Auth Bypass) | **0** | **0** | 0 |
| **`P1`** (Critical Functional / Route 404 / Rate-Limit Noise) | **2** | **0** | **2** |
| **`P2`** (Major UX / Touch Target / Console Noise / Lazy Image / Merge Warning) | **4** | **0** | **4** |
| **`P3`** (Minor / Spec Alignment & Security Hardening) | **4** | **0** | **4** |
| **TOTAL** | **10** | **0** | **10** |

---

## 2. Daftar Defect & Bukti Verifikasi Regresi (`BUG-001` s.d. `BUG-010`)

| Bug ID | Severity | Kategori | TC / Ref | Ringkasan Perbaikan | Bukti Verifikasi Regresi (Q4B) | Status |
| :--- | :---: | :--- | :--- | :--- | :--- | :---: |
| **`BUG-001`** | **`P1`** | `Functional` / `Routing` | `TC-045`, `FR-014` | Ekstrak `AdminAuditLogSection.tsx`, buat `AdminAuditLogsView.tsx`, pakai ulang di `AdminSettingsView.tsx`, dan tambah route `/admin/audit-logs/page.tsx`. | Q1B: **`/admin/audit-logs` HTTP `200 PASS`** pada `375x812`, `390x844`, `768x1024`, dan `1440x900` (`routes404: []`). | `CLOSED (VERIFIED)` |
| **`BUG-002`** | **`P1`** | `Console-CSP` / `Functional` | `TC-045`, `FR-001` | Pisahkan limiter `/auth/refresh` (`120/min`) dari brute-force `/auth/*` (`30/min`) di `router.go` + marker non-sensitif `kofu_has_session` di FE. | Q1B: **`0× 429`** lintas 80 cek; Q3A: brute-force `/auth/login` & `/auth/forgot-password` tetap **`429`**; Go test `TestQ4Bugfixes_...` **PASS**. | `CLOSED (VERIFIED)` |
| **`BUG-003`** | **`P2`** | `Console-CSP` / `RBAC` | `TC-045`, `FR-005`, `FR-009`, `BR-012` | Guard role/route di `AppShellProvider.tsx`, `CartView.tsx`, dan `NotificationsView.tsx` (Q4B fix untuk guard `role === "GUEST"` saat mount). | Q1B: **`consoleErrorIssues: 0`** (**`0× 401`, `0× 403`, `0× 404`, `0× 429`**) pada seluruh `80/80` cek (Guest, Member, Admin). | `CLOSED (VERIFIED)` |
| **`BUG-004`** | **`P2`** | `Touch-Target` | `TC-044`, NFR Mobile iOS | Perlebar bounding box kontrol `< 44x44px` di `HeroBanner.tsx`, `ProductCard.tsx`, `ProductDetailView.tsx`, `CartView.tsx`, `OrdersListView.tsx`, dan `AdminProductsView.tsx`. | Q1B: **`smallTargetIssues: 0`** (turun dari `58` → **`0`**) pada `375x812` & `390x844`. | `CLOSED (VERIFIED)` |
| **`BUG-005`** | **`P2`** | `iOS-UI` / `Media` | `TC-045`, `FR-003` | `ProductCard.tsx` render `hoverSrc` hanya di desktop `>= 768px`; `loading="eager"` pada banner & logo footer; step-scroll sebelum cek `img.complete` di `q1_ios_ui_audit.mjs`. | Q1B: **`brokenImageIssues: 0`** (turun dari `84` → **`0`**) dan **`0` HTTP `>= 400`** di seluruh 80 cek. | `CLOSED (VERIFIED)` |
| **`BUG-006`** | **`P2`** | `Functional` | `TC-019`, `FR-005`, `BR-007` | Mirror `warnings` dari `clamped_messages` di `cart_service.go` + pembacaan di `cartService.ts`. | Q1A `TC-019`: **PASS** (`mergedQty=12, warnings=1`); Go test `TestQ4Bugfixes_...` **PASS**. | `CLOSED (VERIFIED)` |
| **`BUG-007`** | **`P3`** | `Functional` | `TC-023`, `FR-006`, `BR-008` | Selaraskan `TC-023` di `test-plan.md` & `q1_e2e_functional.mjs` terhadap kontrak `openapi.yaml` (`404 VOUCHER_NOT_FOUND`, `422` untuk kode kosong). | Q1A `TC-023`: **PASS** (`empty=422, fake=404(VOUCHER_NOT_FOUND), expired=409(VOUCHER_EXPIRED)`). | `CLOSED (VERIFIED)` |
| **`BUG-008`** | **`P3`** | `Functional` | `TC-003`, `TC-016`, `TC-020` | Tambah field eksplisit `cached` (mirror `cache_hit`) di `shipping_service.go`; sinkronkan `openapi.yaml` & `test-plan.md`. | Q1A `TC-020`: **PASS** (`cached1=false, cached2=true`); Go test `TestQ4Bugfixes_...` **PASS**. | `CLOSED (VERIFIED)` |
| **`BUG-009`** | **`P3`** | `Security-Hardening` | `A05` (CSP / Info Disclosure) | `poweredByHeader: false` & hapus `'unsafe-eval'` pada `script-src` saat `NODE_ENV === "production"` di `next.config.ts`. | Next standalone `:3001` (`/` & `/admin`): **`X-Powered-By=''`**, **`hasUnsafeEval=False`**, **`hasCSP=True`**. | `CLOSED (VERIFIED)` |
| **`BUG-010`** | **`P3`** | `Security-Hardening` | `A05` / SDD Sec 7 (`APP_ENV=production`) | Tolak `CORS_ALLOWED_ORIGINS` kosong/`*` dan `PAYMENT_PROVIDER=mock` saat startup `APP_ENV=production` di `config.go`. | `TestLoadProductionGuards`: **`6/6 PASS`**; Q3C live: ketiga penolakan startup **PASS**, HSTS aktif, `/dev/*` `404`, `mock_action` diblokir. | `CLOSED (VERIFIED)` |
