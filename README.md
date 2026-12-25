# KOFU — Official D2C Kids Clothing & VIP Drop Platform

<p align="left">
  <a href="https://kofukids.vercel.app"><img src="https://img.shields.io/badge/LIVE%20STOREFRONT-VERCEL-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="LIVE STOREFRONT | VERCEL" /></a>
  <a href="https://kofu.up.railway.app/readyz"><img src="https://img.shields.io/badge/REST%20API-RAILWAY-0B0D0E?style=for-the-badge&logo=railway&logoColor=white" alt="REST API | RAILWAY" /></a>
  <img src="https://img.shields.io/badge/Next.js%2015-App%20Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15 | App Router" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript | 5" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-v4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS | v4" />
</p>

<p align="left">
  <img src="https://img.shields.io/badge/Go-REST%20API-00ADD8?style=for-the-badge&logo=go&logoColor=white" alt="Go | REST API" />
  <img src="https://img.shields.io/badge/PostgreSQL%2016-Supabase%20Pooler-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 16 | Supabase Pooler" />
  <img src="https://img.shields.io/badge/Storage-Supabase%20S3-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Storage | Supabase S3" />
  <img src="https://img.shields.io/badge/Payment-Midtrans%20QRIS%20%26%20VA-002855?style=for-the-badge&logo=creditcard&logoColor=white" alt="Payment | Midtrans QRIS & VA" />
  <img src="https://img.shields.io/badge/Auth-WA%20OTP%20%2B%20JWT-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Auth | WA OTP + JWT" />
</p>

**Kofu** is a production-grade, full-stack D2C kids clothing platform uniting an editorial storefront, a **Lifetime EXP Member VIP** loyalty system, **Tiered Early-Access Drops** (12-hour VIP head start), WhatsApp OTP authentication, and a **Full-Control Web Admin** portal. Engineered end-to-end across the complete product lifecycle—from PRD/SDD & OpenAPI 3.1 specifications, through an iOS-first *Editorial Fashion* design system (`69` screens & overlays, `579` verified prototype links), to JMeter/OWASP QA sign-off and zero-defect cloud deployment.

---

## Live Environment

| Live Environment | Endpoint |
| :--- | :--- |
| **Live Storefront & Admin (Vercel)** | [https://kofukids.vercel.app](https://kofukids.vercel.app) |
| **Live REST API Health (Railway)** | [https://kofu.up.railway.app/readyz](https://kofu.up.railway.app/readyz) |
| **Database & Media Storage (Supabase)** | PostgreSQL 16 (Transaction Pooler `cache_describe`) · S3 Bucket `kofu-media` |
| **Payment Gateway** | Midtrans Sandbox (QRIS & Virtual Account · SHA-512 Webhook) |

![Kofu — Modern Kids D2C & Member VIP Showcase](./05-portfolio/01-behance-hero.png)

---

## Key Engineering Highlights

- **Tiered VIP Drop & Concurrency-Safe Checkout:** 3-phase release lifecycle (`COMING_SOON` → `VIP_EARLY_ACCESS` → `OPEN`), server-side pricing & voucher validation, `SELECT ... FOR UPDATE ORDER BY id ASC` anti-overselling locks, `Idempotency-Key` protection, and automatic `60m` expiration / self-cancel stock recovery.
- **Lifetime EXP VIP Engine & Order Recovery:** Automated `AUTO_COMPLETE` (`shipped_at + 3d + 48h` with Admin `Hold Auto-Complete` dispute lock), automatic `lifetime_spend` accumulation, grandfathered `MEMBER_VIP` promotion, and 1-click idempotent `Ulangi Transaksi` (reorder).
- **Production Cloud & Pooler Engineering:** Go (`chi`, `pgx/v5`, `sqlc`) containerized on Railway connected to Supabase PostgreSQL 16 Pooler (`QueryExecModeCacheDescribe` + UUID type registration for `[]uuid.UUID` & `JSONB` compatibility), Supabase S3 (`kofu-media`) media pipeline, and structured `slog` JSON logging with automatic credential redaction.
- **Full-Control Web Admin (`/admin`) & Design System:** Complete operational backoffice (KPI dashboard, SKU/drop scheduler, tier/time-scoped vouchers, order fulfillment & resi, dynamic CMS/FAQ/size guides, WA opt-in CSV export, audit logs) sharing Editorial Fashion v2.0 tokens with the iOS-first storefront.

```mermaid
flowchart LR
    User["Customers & Admin (iOS / Desktop)"] --> Vercel["Vercel (Next.js 15 App Router)"]
    Vercel --> Railway["Railway (Go chi / pgx/v5 / sqlc · Docker alpine:3.21)"]
    Railway --> SupabaseDB["Supabase PostgreSQL 16 (Pooler cache_describe)"]
    Railway --> SupabaseS3["Supabase S3 Storage (kofu-media)"]
    Railway --> Midtrans["Midtrans Sandbox (QRIS / VA + Webhook)"]
```

---

## Public Demo Accounts

Use the credentials below to explore storefront flows, VIP early-access pricing, checkout, and the `/admin` portal.

| Role | Username / WA | Password | Mock OTP |
| :--- | :--- | :--- | :--- |
| **Member VIP** | `bunda_rina` / `6281234567890` | `Kofu1234` | `123456` |
| **Member Reguler** | `ibu_sari` / `6281298765432` | `Kofu1234` | `123456` |
| **Web Admin** (`/admin`) | `admin_kofu` / `6281100000001` | `Kofu1234` | `123456` |

> **Security Note:** These are public sandbox demo accounts for reviewers and recruiters. Production secrets, server keys, and `DATABASE_URL` values are never stored in this repository.

---

## Full-Cycle Artifacts & QA Sign-Off

| Stage | Folder | Deliverables |
| :--- | :--- | :--- |
| **Stage 1 — Spec** | [`01-spec/`](./01-spec/) | `PRD.md`, `SDD.md` (ERD, RTM `FR-001`–`FR-014`, Debugging Runbook), `openapi.yaml`, `kofu_backlog_tasks_v1_0.md` |
| **Stage 2 — Design** | [`02-design/`](./02-design/) | `DESIGN.md`, `design-tokens.json`, `kofu.figcraft` (`69` frames, `91` variables, `47` master components, `579` verified prototype links) |
| **Stage 3 — App** | [`03-app/`](./03-app/) | `frontend/` (Next.js 15, `27/27` pages) & `backend/` (Go `chi`/`pgx/v5`/`sqlc`, `23` RLS-enabled PostgreSQL tables, 4 pluggable adapters) |
| **Stage 4 — QA** | [`04-qa/`](./04-qa/) | `test-plan.md`, `bug-log.md`, `qa-report.md`, automated E2E/iOS/OWASP scripts & Apache JMeter 5.5 plan (`kofu.jmx`) |
| **Stage 5 — Portfolio** | [`05-portfolio/`](./05-portfolio/) | [`PORTFOLIO_CARD.md`](./05-portfolio/PORTFOLIO_CARD.md) & `7` high-resolution `2x` showcase slides |

### QA Release Verdict (`04-qa/qa-report.md`)

> **Verdict:** **`GO — APPROVED FOR RELEASE`** · **Defects:** `10` found → **`10 CLOSED (VERIFIED)`**, **`0 OPEN`** (`0 P0`, `0 P1`, `0 P2`, `0 P3`)

| QA Pillar | Result | Status |
| :--- | :--- | :---: |
| **Q1A — Functional E2E Live** (`TC-001`–`TC-040`) | **`40/40 PASS`**, `0 FAIL`, `0 HTTP 500` | **PASS** |
| **Q1B — iOS Safari & Responsive Audit** (`20` routes × `4` viewports) | **`80/80 PASS`**, `0` overflow, `0` font `<12px`, `0` input `<16px`, `0` target `<44px`, `0` broken images, `0` console/CSP/hydration errors | **PASS** |
| **Q2A — Apache JMeter 5.5 Load Test** | **`2,505` samples**, **`0` HTTP `5xx`**, Read `p95 = 1–3ms`, `POST /orders p95 = 8.90ms`, **`234.6 req/s`** throughput | **PASS** |
| **Q2B — Concurrency & DB Invariants** | **`4/4 PASS`**, `negative_stock_rows=0`, `duplicate_idem=0`, `orphan_order_items=0` | **PASS** |
| **Q3A/B/C — OWASP Top 10, STRIDE & Prod Guards** | **`24/24 PASS`**, **`0` static sinks**, **`Q3C_OVERALL=PASS`**, FE prod strips `X-Powered-By` & omits `'unsafe-eval'` | **PASS** |
| **Build, Lint & Automated Tests** | Go `vet=0`, `build=0`, `test` PASS (`0` SKIP); FE `eslint=0`, `next build=0` (`27/27` pages) | **PASS** |

<details>
<summary><b>View Full Portfolio Showcase Gallery (6 Additional Slides)</b></summary>

<br />

| Behance Hero Cover (Desktop + Admin + Mobile) | Architecture & 4 Core Pillars |
| :---: | :---: |
| ![Behance Hero](./05-portfolio/00-dribbble-cover.png) | ![Architecture Pillars](./05-portfolio/02-architecture-pillars.png) |

| Design System v2.0 | Core Flow 01: Storefront, OTP & Checkout |
| :---: | :---: |
| ![Design System](./05-portfolio/03-design-system.png) | ![Storefront Checkout Flow](./05-portfolio/04-flow-storefront-checkout.png) |

| Core Flow 02: VIP & Full-Control Admin | Complete Screen & Overlay Gallery |
| :---: | :---: |
| ![VIP Admin Flow](./05-portfolio/05-flow-vip-admin.png) | ![Complete Gallery](./05-portfolio/06-complete-gallery.png) |

</details>

---

## Local Development

Start PostgreSQL locally and launch both the Go API (`:8080`) and Next.js frontend (`:3000`) with a single command from the repository root:

```powershell
.\03-app\start-dev.ps1
```
