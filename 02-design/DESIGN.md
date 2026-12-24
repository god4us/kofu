# DESIGN.md — Kofu (`PRJ-02`) Editorial Fashion Refresh v2.0 (Locked)

## 1. Identitas Produk & Arah Visual v2.0
- **Proyek & ID:** Kofu (`PRJ-02`) — Platform D2C Pakaian Anak + Program Member VIP + Web Admin Full-Control
- **Arah Visual:** *Editorial Fashion D2C* — tenang, tajam, minim ornamentasi, bebas kesan *box-in-box* generik.
  - Kanvas utama **Pure Crisp White (`#FFFFFF`)** dengan pemisah **Warm Editorial Stone (`#F7F5F3`)** dan hairline tipis (`#ECE8E6`).
  - **Editorial Muted Rosewood (`#9E475C`)** digunakan **secara selektif**: 1 CTA primer per layar, indikator aktif, dan harga VIP.
  - **Kartu Produk Borderless (`CMP-10`):** Tanpa kotak border luar & tanpa tombol panjang di bawah kartu — foto `3:4` radius tegas `10–12px` langsung di atas `#F7F5F3`, badge fase drop minimalis di kiri atas, dan tombol lingkaran `+` (`40×40px`, touch area `44×44px`) di kanan bawah foto untuk *Quick Add* (`OV05`).
  - **Footer Hover-Expand (`CMP-05`):** Super ringkas (`76px` Desktop / `72px` Mobile) berisi `KOFU · © 2026 Kofu` di kiri dan **2 tombol ikon bulat (`44×44px`)** di kanan (`?` → *Pusat FAQ*, chat WA → *Chat Admin*). Tautan *Panduan Ukuran* tetap eksklusif di Detail Produk (`W003`/`M003`/`OV04`), dan *Status Pesanan* eksklusif di Akun/Pesanan.

---

## 2. Palet Warna v2.0 & Verifikasi WCAG AA
| Token | Nama | Hex | Peran Utama | Kontras |
| :--- | :--- | :--- | :--- | :--- |
| `color.canvas` | Pure Crisp White | `#FFFFFF` | Kanvas utama & permukaan kartu | Basis terang |
| `color.surfaceMuted` | Warm Editorial Stone | `#F7F5F3` | Latar foto produk `3:4`, input, area sekunder | Netral hangat |
| `color.roseBanner` | Ultra-Soft Blush Mist | `#F5EAEB` | Hero banner editorial (`#F5EAEB → #EFE0E2`) | `15.4:1` dgn `#171516` |
| `color.ink` | Crisp Editorial Ink | `#171516` | Judul, harga reguler, ikon primer | **`18.18:1`** di `#FFFFFF` |
| `color.inkMuted` | Slate Charcoal | `#5E585A` | Deskripsi, subjudul, ikon non-aktif | **`6.95:1`** di `#FFFFFF` |
| `color.inkSubtle` | Editorial Muted | `#6E686A` | Kategori uppercase, harga coret, copyright | **`5.45:1`** (`#FFFFFF`) / **`5.01:1`** (`#F7F5F3`) |
| `color.accent.primary` | Editorial Muted Rosewood | `#9E475C` | 1 CTA primer per layar, indikator aktif, harga VIP | **`5.55:1`** dgn `#FFFFFF` |
| `color.accent.primaryHover` | Deep Rosewood | `#84384B` | Hover/pressed CTA & teks di atas `roseSoft` | **`7.46:1`** dgn `#FFFFFF` |
| `color.roseSoft` / `roseSoftText` | Soft Blush Tint | `#F9EFF1` / `#84384B` | Badge ringan & pill aktif lembut | **`6.73:1`** |
| `color.vip.surface` / `text` | Minimalist Champagne | `#F8F3EA` / `#755223` | Badge & kartu Member VIP (`border: #E5D4B7`) | **`6.24:1`** |
| `color.whatsapp.softBg` / `softText` | Soft Sage WA | `#EEF5F0` / `#1F5E3E` | Tombol ikon & CTA Admin WA (`#1F5E3E` solid) | **`6.75:1`** |
| `color.border.default` / `controlBorder` | Hairline / Control | `#ECE8E6` / `#8F888B` | Pemisah tipis / border input WCAG 1.4.11 | **`3.46:1`** (`controlBorder`) |
| `color.semantic.*` | Status | Emerald/Amber/Crimson/Cobalt | `PAID`, `PENDING`, `EXPIRED/HOLD`, `SHIPPED` | `>= 5.6:1` |

---

## 3. Tipografi, Scroll & Responsivitas
- **Font Tunggal:** `Plus Jakarta Sans` (`400`, `500`, `600`, `700`), **`0 missing fonts`**, lantai ukuran absolut **`>= 12px`**, semua input mobile **`16px`**, `tabular-nums` untuk nominal/stok/resi/countdown/KPI.
- **Desktop (`02A`, `1440×900`):**
  - Seluruh layar `W001–W025` memiliki **`min-height: 900px`**, dan layar panjang (`> 900px`) mengaktifkan **`overflow: vertical`**.
  - `CMP-01/Navbar Desktop` `sizingH: fill` (responsif penuh), footer `CMP-05` menempel di tepi bawah.
- **Mobile (`02B`, `390×844` iPhone 15 Pro):**
  - Layar konten panjang (`M001–M004`, `M007–M018`) mengaktifkan **`overflow: vertical`** dengan tinggi frame penuh mengikuti konten (`>= 980px–1500px` untuk katalog/beranda/detail) sehingga benar-benar dapat di-scroll di Play Mode.
  - `CMP-02` Top App Bar terkunci di atas (`TOP`, `STRETCH`), `CMP-03` Frosted Glass Nav & `CMP-04` Sticky CTA terkunci di bawah (`BOTTOM`, `safeBottom: 34px`).
- **Kanvas FigCraft Bersih (4 Halaman):** `00 — Portfolio Showcase` (kosong hingga Gate G6 disetujui), `01 — Design System & Components`, `02A — Desktop Web App (1440px)`, `02B — Mobile Web App (390px)` — tanpa `SectionHeader` pita gelap dan tanpa halaman `99`.

---

## 4. Strict Non-Goals
Dilarang menampilkan: Google OAuth, ikon hati/wishlist, rating bintang/jumlah terjual, dropship, live chat in-app, broadcast WA in-app, API key/secret, *Lorem Ipsum*, maupun kode internal developer (`FR-xxx`, `BR-xxx`, `ADR-xxx`, `slug`).
