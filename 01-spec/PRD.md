# `01-spec/PRD.md` — Kofu (`PRJ-02`) v1.0

> **Standar Acuan:** ISO/IEC/IEEE 29148  
> **Status:** Spec Locked v1.0 (Stage 1)  
> **Project ID:** `PRJ-02` — Kofu (Kids Clothing D2C)

---

## 1. Executive Summary & Problem Framing

* **Nama Proyek & ID:** Kofu (`PRJ-02`)
* **Target Tier & Platform:** **Tier 3 (Full-Stack Production)** — Mobile-First Responsive Web App (dioptimalkan untuk iOS Safari 390×844 & Desktop 1440×900)
* **Target Stack (Acuan SDD):** Next.js (App Router, TypeScript, Tailwind CSS) + Go (REST API) + PostgreSQL + Object Storage
* **Konteks & Masalah Bisnis:** Sebagai brand pakaian anak (*Kids Clothing*) D2C, penjualan melalui *marketplace* menggerus margin dengan potongan komisi dan memutus kepemilikan data pelanggan (terutama nomor WhatsApp) serta kendali jadwal rilis koleksi eksklusif. Pemilik usaha membutuhkan toko web mandiri yang ramah bagi pembeli awam di HP, terhubung erat dengan kanal WhatsApp, dan mudah dikontrol sepenuhnya lewat Web Admin tanpa perlu mengubah kode program.
* **Tujuan Terukur v1:**
  1. Menyediakan toko D2C pakaian anak *mobile-first* yang cepat, mudah dipahami pembeli awam (dilengkapi FAQ sederhana), dengan sinkronisasi keranjang lintas perangkat.
  2. Membangun database pelanggan berbasis **Nomor WhatsApp terverifikasi** untuk kemudahan autentikasi, pengecekan CS, dan kesiapan *broadcast* promo/rilis produk.
  3. Mendorong belanja berulang melalui program **Member VIP** (harga khusus + akses checkout lebih awal pada produk rilis terjadwal + voucher khusus VIP) berbasis akumulasi EXP belanja seumur hidup (*auto-upgrade*).
  4. Mengotomatisasi cek ongkir, pembayaran QRIS/VA (via arsitektur *pluggable adapter*), auto-expire, pembersihan order gagal lama, dan *auto-complete* pesanan.
  5. Menyediakan **Web Admin Full-Control** untuk mengelola tampilan web, FAQ, produk, jadwal rilis, voucher, pesanan, pelanggan, dan parameter aturan bisnis secara dinamis.

---

## 2. User Personas & Roles

| Role ID | Nama Peran | Deskripsi & Hak Akses Ringkas |
| :--- | :--- | :--- |
| `GUEST` | Pengunjung Umum | Pengguna belum login. Dapat melihat beranda, katalog, produk rilis mendatang (*countdown*), detail produk, panduan ukuran, halaman FAQ, serta menambah produk berstatus `OPEN` ke keranjang lokal (*localStorage*), namun wajib login untuk checkout. |
| `MEMBER` | Pelanggan Terdaftar (Reguler) | Pengguna yang telah mendaftar dengan Username + Nomor WA terverifikasi OTP + Password. Membayar harga reguler, dapat checkout produk berstatus `OPEN`, keranjang tersinkron lintas perangkat, dan EXP belanja (`lifetime_spend`) tercatat otomatis saat pesanan selesai (`COMPLETED`). |
| `MEMBER_VIP` | Pelanggan Member VIP | Pelanggan yang EXP belanja seumur hidupnya telah mencapai target ambang VIP (atau di-upgrade manual oleh Admin). Mendapatkan **harga khusus VIP**, **akses checkout lebih awal** pada fase `VIP_EARLY_ACCESS`, dan hak memakai voucher `VIP_ONLY`. |
| `ADMIN` | Pemilik Usaha / Operasional | Pengelola penuh melalui portal `/admin`. Mengatur CMS storefront & FAQ, katalog/stok/jadwal drop, voucher, pesanan (resi & *hold auto-complete*), data pelanggan (cari by WA, override VIP, export WA opt-in), pengaturan dinamis, dan audit log. **Dilarang** bertransaksi belanja memakai akun `ADMIN`. |

---

## 3. Business Rules Catalog (`BR`)

| ID | Kategori | Aturan Bisnis Mutlak |
| :--- | :--- | :--- |
| **`BR-001`** | Registrasi, Identitas WA & Login | Pendaftaran akun mewajibkan: Nama Lengkap, `username` (unik, 4–30 karakter huruf kecil/angka/garis bawah), Nomor WhatsApp (unik, dinormalisasi ke `628xxxxxxxxx`, panjang 10–15 digit), dan Password. Akun baru berstatus `PENDING_WA_VERIFICATION` dan **wajib** menyelesaikan verifikasi OTP WA sebelum menjadi `ACTIVE`. Login menggunakan **Username atau Nomor WA** + Password. |
| **`BR-002`** | Password, WA OTP & Lupa Akun | Password minimal 8 karakter (kombinasi huruf & angka). OTP WA terdiri dari 6 digit angka, masa berlaku 5 menit, jeda kirim ulang (*cooldown*) 60 detik, maksimal 5 percobaan salah per kode (lalu hangus). Pemulihan **Lupa Password** dilakukan sepenuhnya via OTP ke Nomor WA terdaftar. |
| **`BR-003`** | Harga Normal vs Harga VIP | Setiap produk/varian memiliki `price_regular` dan `price_vip` (`0 < price_vip <= price_regular`). `GUEST` dan `MEMBER` melihat `price_regular`; `MEMBER_VIP` otomatis melihat dan ditagih dengan `price_vip`. Harga transaksi selalu dihitung ulang di backend. |
| **`BR-004`** | Rilis Produk Terjadwal (*Tiered Drop*) | Setiap produk dapat memiliki jadwal opsional `vip_release_at` dan `public_release_at` (syarat jika keduanya diisi: `vip_release_at <= public_release_at`). Produk tetap tampil di beranda & katalog dengan *countdown* berbasis waktu server:<br>• Sebelum `vip_release_at`: `COMING_SOON` (semua role hanya bisa melihat, tidak bisa tambah keranjang/checkout).<br>• Antara `vip_release_at` s.d. sebelum `public_release_at`: `VIP_EARLY_ACCESS` (hanya `MEMBER_VIP` yang bisa tambah keranjang & checkout; `GUEST` & `MEMBER` melihat hitung mundur ke `public_release_at`).<br>• Setelah `public_release_at` (atau jadwal kosong): `OPEN` untuk semua pengguna. |
| **`BR-005`** | EXP Belanja & Auto-Upgrade Member VIP | EXP belanja (`lifetime_spend`) adalah akumulasi seumur hidup dari total subtotal produk (setelah diskon voucher, tidak termasuk ongkir) atas seluruh pesanan berstatus `COMPLETED`. Segera setelah `lifetime_spend >= vip_threshold_amount` (default Rp 2.500.000, dapat diubah Admin), role akun otomatis naik ke `MEMBER_VIP` dan tercatat di riwayat tier. |
| **`BR-006`** | Perubahan Ambang VIP oleh Admin | Jika Admin menaikkan `vip_threshold_amount`, akun yang **sudah** berstatus `MEMBER_VIP` tetap mempertahankan statusnya (*grandfathered*) kecuali Admin melakukan *demote* manual. Ambang baru berlaku bagi `MEMBER` yang belum VIP. |
| **`BR-007`** | Cross-Device Persistent Cart | Keranjang `MEMBER`/`MEMBER_VIP` tersimpan di database agar sinkron antar HP & Desktop. Saat `GUEST` login, item di keranjang lokal otomatis digabung (*merge*) ke database; jika kuantitas melebihi sisa stok atau produk belum masuk fase rilis user, sistem menyesuaikan (*clamp*/lewati) dengan pesan jelas. |
| **`BR-008`** | Voucher Berbasis Waktu & Tier | Voucher hanya dibuat oleh `ADMIN`. Memiliki kode unik (*case-insensitive*, disimpan kapital), rentang waktu aktif (`starts_at` s.d. `ends_at`), tipe diskon (`FIXED` / `PERCENTAGE` + opsional `max_discount`), opsional `min_order_amount`, dan target peran (`ALL_MEMBERS` atau `VIP_ONLY`). Maksimal 1 voucher per pesanan. |
| **`BR-009`** | Stok Locking & Idempotency | Stok varian dikurangi secara atomik (*reserved*) saat pesanan dibuat (`PENDING_PAYMENT`) memakai penguncian baris per SKU dan wajib menyertakan `Idempotency-Key` guna mencegah duplikasi order akibat klik ganda atau koneksi lambat. |
| **`BR-010`** | Auto-Expire, Self-Cancel, Ulangi Transaksi & Retensi | Pesanan `PENDING_PAYMENT` yang tidak dibayar hingga melewati `order_expire_minutes` (default 60 menit, dapat diubah Admin) otomatis berubah menjadi `EXPIRED` dan stok langsung kembali. Pelanggan dapat *Self-Cancel* hanya pada status `PENDING_PAYMENT` (berubah ke `CANCELLED`, stok kembali). Pesanan `CANCELLED`/`EXPIRED` tidak dapat dibuka ulang tagihannya, tetapi menyediakan aksi **Ulangi Transaksi** (menyalin item tersedia ke keranjang baru). Data order `CANCELLED`/`EXPIRED` yang lebih tua dari `failed_order_retention_days` (default 30 hari, dapat diatur Admin) dibersihkan otomatis oleh *worker*. |
| **`BR-011`** | Auto-Complete Pesanan & Hold Admin | Karena v1 memakai input resi manual (belum Tracking API berbayar), saat Admin mengirim order (`SHIPPED`), sistem menetapkan `auto_complete_at = shipped_at + estimated_delivery_days (default 3 hari) + auto_complete_grace_hours (default 48 jam)`. Jika melewati `auto_complete_at` tanpa konfirmasi pelanggan dan tidak sedang berstatus `is_auto_complete_held = true` oleh Admin, *worker* otomatis mengubah status ke `COMPLETED` (memicu penambahan EXP & cek auto-upgrade VIP). Kedua durasi dapat diubah Admin. |
| **`BR-012`** | Pemisahan Peran & Integrasi Pluggable | Akun `ADMIN` dilarang mengakses transaksi belanja pelanggan. Integrasi Payment Gateway (default v1: Midtrans QRIS & VA), Shipping (default v1: RajaOngkir/Komerce Starter), dan WhatsApp OTP wajib memakai lapisan *Adapter* internal agar mudah diganti penyedianya. |

---

## 4. Matriks RBAC 2 Arah (`Role × Aksi`)

| Aksi / Route | `GUEST` | `MEMBER` (Aktif) | `MEMBER_VIP` (Aktif) | `ADMIN` | Respons Jika Melanggar |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Lihat Beranda, Katalog, Detail Produk, Countdown & Halaman `/faq` | Izinkan (Harga Reguler) | Izinkan (Harga Reguler) | Izinkan (Harga VIP) | Izinkan (Read-Only Preview) | — |
| Daftar Akun, Verifikasi WA OTP, Login & Lupa Password via WA OTP | Izinkan | Tolak (Sudah Login) | Tolak (Sudah Login) | Tolak (Sudah Login) | `403` / Redirect Beranda |
| Tambah ke Keranjang (Produk `COMING_SOON`) | Tolak | Tolak | Tolak | Tolak | `403` (`PRODUCT_NOT_RELEASED`) |
| Tambah ke Keranjang / Checkout (Produk `VIP_EARLY_ACCESS`) | Tolak | Tolak | **Izinkan** | Tolak | `401` (Guest) / `403` (`VIP_ACCESS_REQUIRED`) |
| Tambah ke Keranjang / Checkout (Produk `OPEN`) | Keranjang Lokal Saja (Checkout Tolak) | **Izinkan** | **Izinkan** | **Tolak** (`BR-012`) | `401` (Guest Checkout) / `403` (`ADMIN_CANNOT_TRANSACT`) |
| Pakai Voucher `ALL_MEMBERS` | Tolak | **Izinkan** | **Izinkan** | Tolak | `401` (Guest) / `403` (Admin) |
| Pakai Voucher `VIP_ONLY` | Tolak | **Tolak** | **Izinkan** | Tolak | `401` (Guest) / `403` (`VOUCHER_VIP_ONLY`) |
| Kelola Profil, Ganti Password & Buku Alamat Sendiri | Tolak | **Izinkan** | **Izinkan** | Tolak | `401` (Guest) / `403` (Admin) |
| Riwayat Pesanan, Cek Status Bayar, Self-Cancel (`PENDING_PAYMENT`), Ulangi Transaksi & Konfirmasi Diterima (`SHIPPED`) | Tolak | **Izinkan** (Milik Sendiri) | **Izinkan** (Milik Sendiri) | Tolak (Gunakan `/admin/orders`) | `401` (Guest) / `403` (Bukan Milik / Admin) |
| Akses Portal `/admin/*` (Dashboard, CMS, FAQ, Produk, Voucher, Order & Hold, Pelanggan & Export WA, Pengaturan, Audit Log) | Tolak | Tolak | Tolak | **Izinkan** | `401` (Guest) / `403` (`ADMIN_ROLE_REQUIRED`) |

---

## 5. Functional Requirements (`FR`)

### `FR-001` — Autentikasi Berbasis Username/WA + Password & Verifikasi WA OTP
* **Deskripsi:** Daftar akun dengan Username, Nomor WA, dan Password + verifikasi wajib WA OTP; login via Username atau Nomor WA; lupa password via WA OTP; ganti password; dan logout.
* **Tautan BR:** `BR-001`, `BR-002`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `GUEST` mengisi nama lengkap, username unik, nomor WA unik (`08xxx`/`628xxx`), password valid, dan opsional centang info promo WA, **When** form disubmit, **Then** nomor WA dinormalisasi ke `628xxx`, akun dibuat berstatus `PENDING_WA_VERIFICATION`, OTP 6 digit dikirim ke WhatsApp, dan user diarahkan ke layar verifikasi OTP.
  2. **Given** user memasukkan OTP valid sebelum 5 menit, **When** verifikasi dikirim, **Then** akun berubah menjadi `ACTIVE`, token sesi login diterbitkan, dan keranjang lokal (jika ada) di-merge ke database.
  3. **Given** `MEMBER` aktif lupa password dan memasukkan nomor WA atau username terdaftar di halaman Lupa Password, **When** OTP WA terverifikasi dan password baru valid dikirim, **Then** password terbarui dan seluruh sesi login lama dicabut (*revoked*).
  4. **Given** `GUEST` login memakai Nomor WA maupun Username beserta password yang benar, **When** disubmit, **Then** sistem menerima keduanya dan menerbitkan sesi login.

### `FR-002` — Profil Akun, Buku Alamat & Tracker EXP Member VIP
* **Deskripsi:** Pelanggan mengelola data profil, preferensi terima info promo WA (`wa_promo_opt_in`), buku alamat pengiriman (termasuk kecamatan/kode pos untuk ongkir), dan memantau progres EXP belanja (`lifetime_spend`) menuju `MEMBER_VIP`.
* **Tautan BR:** `BR-001`, `BR-005`, `BR-006`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `MEMBER` membuka halaman Akun, **When** dimuat, **Then** tampil bar progres EXP (`lifetime_spend` vs `vip_threshold_amount` aktif dari pengaturan Admin) beserta penjelasan singkat manfaat Member VIP.
  2. **Given** `MEMBER` menyimpan alamat baru sebagai alamat utama, **When** tersimpan, **Then** alamat lama tidak lagi berstatus utama dan alamat baru otomatis terpilih saat checkout.

### `FR-003` — Etalase Depan, Katalog, Filter & Detail Produk Multi-Varian
* **Deskripsi:** Beranda dengan banner CMS & koleksi rilis mendatang, katalog dengan pencarian/filter (kategori, ukuran, stok tersedia, urutkan), kartu produk editorial (*hover image swap*, *mini color swatch dots* maks. 4 warna + `+N`, dan teaser harga VIP tersensor parsial `Rp •5.000` / `Rp 1•9.000` untuk `GUEST`/`MEMBER`), detail produk multi-varian (Warna × Ukuran) dengan **galeri smooth slide multi-foto + info bar caption aktif**, modal Panduan Ukuran anak, serta seksi rekomendasi **3 produk selaras** (`related_products`).
* **Tautan BR:** `BR-003`, `BR-004`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `MEMBER_VIP` membuka katalog atau detail produk, **When** data dimuat, **Then** harga utama yang ditampilkan adalah `price_vip` terbuka penuh dengan `price_regular` dicoret; sedangkan `GUEST`/`MEMBER` melihat `price_regular` disertai teaser harga VIP tersensor parsial (`Rp •5.000` / `Rp 1•9.000`).
  2. **Given** pembeli membuka detail produk multi-foto, **When** menggeser carousel atau menekan thumbnail, **Then** info bar memperbarui counter (`01 / 03`) & `alt_text` foto aktif secara sinkron, dan bagian bawah menampilkan hingga 3 produk selaras (`related_products`).
  3. **Given** pembeli memilih kombinasi warna & ukuran dengan stok `0`, **When** dipilih, **Then** label *Stok Habis* tampil dan tombol *Tambah ke Keranjang* dinonaktifkan.

### `FR-004` — Scheduled Drop / Rilis Produk Bertingkat (VIP Early Access vs Publik)
* **Deskripsi:** Produk rilis terjadwal tampil di halaman depan & katalog bersama *countdown timer* real-time dengan waktu buka checkout berbeda antara `MEMBER_VIP` dan `MEMBER`.
* **Tautan BR:** `BR-004`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** produk dijadwalkan `vip_release_at = T+12 jam` dan `public_release_at = T+24 jam`, **When** `GUEST`, `MEMBER`, atau `MEMBER_VIP` melihat beranda pada waktu `T`, **Then** produk tampil dengan badge *Segera Hadir* dan timer hitung mundur; aksi tambah ke keranjang terkunci.
  2. **Given** waktu server berada di antara `vip_release_at` dan `public_release_at`, **When** `MEMBER_VIP` membuka detail produk, **Then** tombol tambah ke keranjang & checkout aktif.
  3. **Given** rentang waktu yang sama, **When** `MEMBER` mencoba mengirim request `POST /cart/items` ke API, **Then** backend menolak dengan `403 VIP_ACCESS_REQUIRED` dan UI menampilkan sisa waktu hingga rilis umum.

### `FR-005` — Cross-Device Persistent Cart
* **Deskripsi:** Keranjang belanja tersimpan di database server sehingga otomatis sinkron saat berpindah perangkat (HP ↔ Desktop), serta *auto-merge* dari keranjang lokal saat `GUEST` login.
* **Tautan BR:** `BR-003`, `BR-007`, `BR-012`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `MEMBER` menambahkan 2 potong baju lewat iOS Safari, **When** `MEMBER` login di browser Desktop dengan akun yang sama, **Then** keranjang menampilkan 2 item tersebut secara otomatis dari server.
  2. **Given** saat *auto-merge* total kuantitas varian melebihi sisa stok di DB, **When** login selesai, **Then** kuantitas disesuaikan ke batas stok tersedia dan tampil notifikasi penyesuaian.

### `FR-006` — Checkout, Ongkir Otomatis (Pluggable) & Voucher Berbasis Waktu/Tier
* **Deskripsi:** Pemilihan alamat pengiriman, kalkulasi ongkir otomatis melalui *ShippingAdapter* (RajaOngkir/Komerce Starter dengan *server-side caching*), dan validasi voucher aktif sesuai rentang waktu & tier user.
* **Tautan BR:** `BR-004`, `BR-008`, `BR-009`, `BR-012`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `MEMBER` memilih alamat tujuan di checkout, **When** alamat dipilih, **Then** backend menghitung berat total keranjang dan mengembalikan daftar layanan & tarif kurir via *ShippingAdapter*.
  2. **Given** `MEMBER` memasukkan kode voucher bertarget `VIP_ONLY`, **When** diklik *Terapkan*, **Then** backend menolak dengan `403` (*Voucher ini khusus Member VIP*).
  3. **Given** `MEMBER_VIP` memasukkan voucher aktif dalam rentang `starts_at`–`ends_at` yang memenuhi `min_order_amount`, **When** diterapkan, **Then** potongan diskon langsung mengurangi total tagihan.

### `FR-007` — Pembayaran Otomatis (Midtrans via Adapter), Webhook, Auto-Expire & Self-Cancel
* **Deskripsi:** Pembuatan order dengan `Idempotency-Key` & penguncian stok atomik, pembuatan instruksi bayar QRIS/VA melalui *PaymentAdapter*, pembaruan otomatis via webhook + tombol cek status manual, *auto-expire* saat batas waktu habis, dan *self-cancel*.
* **Tautan BR:** `BR-009`, `BR-010`, `BR-012`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** user menekan tombol *Bayar* dua kali cepat dengan `Idempotency-Key` sama, **When** request kedua masuk, **Then** sistem mengembalikan order yang sudah dibuat tanpa memotong stok dua kali.
  2. **Given** webhook Midtrans dengan signature valid mengonfirmasi pembayaran sukses, **When** diproses backend, **Then** status pesanan berubah menjadi `PAID` dan notifikasi dikirim ke pelanggan.
  3. **Given** order `PENDING_PAYMENT` melewati `expires_at` atau dibatalkan sendiri oleh pelanggan (*Self-Cancel*), **When** diproses, **Then** status menjadi `EXPIRED` atau `CANCELLED` dan stok semua SKU varian otomatis kembali ke katalog.

### `FR-008` — Riwayat Pesanan, Ulangi Transaksi, Lacak Resi, Auto-Complete & Auto-Upgrade VIP
* **Deskripsi:** Pelanggan melihat daftar & detail pesanan (dipisah tab aktif, selesai, dan dibatalkan/gagal), menggunakan tombol **Ulangi Transaksi** pada order batal/expired, melihat & menyalin nomor resi + link lacak kurir, konfirmasi pesanan diterima, serta sistem menjalankan *auto-complete* (estimasi tiba + 48 jam) yang otomatis menambah EXP & menaikkan tier ke `MEMBER_VIP`.
* **Tautan BR:** `BR-005`, `BR-006`, `BR-010`, `BR-011`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** pelanggan membuka order berstatus `CANCELLED` atau `EXPIRED` dan menekan **"Ulangi Transaksi"**, **When** dijalankan, **Then** item yang masih tersedia dan sudah terbuka akses rilisnya dimasukkan ke keranjang aktif dan user diarahkan ke halaman Keranjang.
  2. **Given** order berstatus `SHIPPED` telah melewati `auto_complete_at` (`shipped_at + 3 hari + 48 jam` default) tanpa konfirmasi pelanggan dan tidak sedang di-*hold* Admin, **When** background worker berjalan, **Then** status otomatis berubah menjadi `COMPLETED`.
  3. **Given** status order berubah menjadi `COMPLETED` dan total `lifetime_spend` baru `>= vip_threshold_amount`, **When** transaksi dicatat, **Then** akun `MEMBER` otomatis naik menjadi `MEMBER_VIP` dan menerima notifikasi selamat.

### `FR-009` — Halaman FAQ Sederhana, Notifikasi Transaksi & Redirect WhatsApp Admin
* **Deskripsi:** Halaman publik `/faq` berisi panduan tanya-jawab singkat dalam bahasa ramah orang awam, pusat notifikasi In-App untuk status order & VIP, serta tombol bantuan menuju WhatsApp Admin dengan pesan pre-filled.
* **Tautan BR:** `BR-012`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `GUEST` atau `MEMBER` membuka `/faq`, **When** halaman dimuat, **Then** daftar pertanyaan tampil sebagai *accordion* sederhana dari data CMS Admin, lengkap dengan tombol *Masih Bingung? Chat WA Admin*.
  2. **Given** pelanggan menekan *Hubungi Admin* dari halaman detail pesanan `#KFU-2026-0015`, **When** diklik, **Then** terbuka tautan `https://wa.me/<nomor_wa_admin>?text=...` yang sudah berisi nomor pesanan tersebut.

### `FR-010` — Web Admin: Dashboard, Dynamic Web CMS (4 Tab Terpisah & FAQ) & Pengaturan Dinamis
* **Deskripsi:** Dashboard ringkasan omzet/order/stok menipis, pengelolaan konten web terbagi dalam **4 tab terpisah** (`Banner & Top-Bar`, `Kategori`, `Panduan Ukuran`, dan `FAQ Publik`): multi-slide Hero Banner (default **3 banner aktif** dengan rotasi otomatis tiap **8 detik** + upload foto banner langsung), CRUD Kategori tanpa input URL/slug manual (`slug` unik dibuat otomatis dari `Nama Kategori`), tabel panduan ukuran, CRUD item FAQ murni, nomor WA CS, serta pengaturan parameter bisnis dinamis (`vip_threshold_amount`, `order_expire_minutes`, `default_estimated_delivery_days`, `auto_complete_grace_hours`, `failed_order_retention_days`, alamat asal gudang).
* **Tautan BR:** `BR-005`, `BR-006`, `BR-010`, `BR-011`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `ADMIN` menambah/mengedit item FAQ, kategori (cukup nama, urutan tampil & status aktif), atau mengunggah banner hero di `/admin/cms`, **When** disimpan, **Then** slug kategori dibuat otomatis unik, perubahan langsung tampil di halaman publik `/faq` atau carousel beranda (rotasi otomatis 8 detik bila > 1 banner aktif) tanpa *deploy* ulang.
  2. **Given** `ADMIN` mengubah `vip_threshold_amount` atau durasi `auto_complete_grace_hours`, **When** disimpan, **Then** nilai baru berlaku sesuai `BR-006`/`BR-011` dan tercatat di Audit Log.

### `FR-011` — Web Admin: Manajemen Produk, Galeri Multi-Foto (1–5), Varian/SKU, Harga & Jadwal Rilis
* **Deskripsi:** CRUD produk pakaian anak, galeri **minimal 1 dan maksimal 5 foto produk** terurut (indeks 0 otomatis menjadi cover utama, mendukung unggah banyak foto sekaligus & aksi *Jadikan Utama*), varian Warna × Ukuran + berat (gram) + stok + `price_regular` + `price_vip`, status aktif/arsip, serta jadwal rilis bertingkat (`vip_release_at`, `public_release_at`).
* **Tautan BR:** `BR-003`, `BR-004`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `ADMIN` mengirim produk dengan `0` atau `> 5` foto, `price_vip > price_regular`, atau `vip_release_at > public_release_at`, **When** disubmit, **Then** API menolak dengan `422` beserta pesan error per kolom.
  2. **Given** `ADMIN` menyimpan produk baru dengan 1–5 foto terurut dan jadwal `vip_release_at` / `public_release_at` valid, **When** dipublikasikan, **Then** seluruh foto tampil terurut di galeri PDP (thumbnail, panah, dan swipe sentuh) dan produk muncul pada seksi produk mendatang di halaman depan.

### `FR-012` — Web Admin: Manajemen Voucher Berbasis Waktu & Target Tier
* **Deskripsi:** Admin dapat membuat/generate kode voucher, menentukan rentang tanggal & jam aktif (`starts_at`–`ends_at`), tipe/besaran diskon, minimal belanja, target (`ALL_MEMBERS` / `VIP_ONLY`), serta menonaktifkan voucher sewaktu-waktu.
* **Tautan BR:** `BR-008`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `ADMIN` membuat voucher baru dengan kode unik dan target `VIP_ONLY`, **When** disimpan, **Then** voucher langsung aktif selama rentang waktu yang ditetapkan dan tercatat di Audit Log.

### `FR-013` — Web Admin: Manajemen Pesanan (Resi, Hold Auto-Complete, Selesai/Batal)
* **Deskripsi:** Admin memantau pesanan masuk, memproses (`PAID` → `PROCESSED`), mengirim (`SHIPPED` + input kurir & nomor resi + opsional ubah estimasi hari tiba), menahan/melepas *auto-complete* (`Hold`) jika ada komplain WA, menandai selesai (`COMPLETED`), atau membatalkan order beserta pengembalian stok.
* **Tautan BR:** `BR-010`, `BR-011`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `ADMIN` mengubah status `PROCESSED` ke `SHIPPED` tanpa mengisi nomor resi, **When** disubmit, **Then** API menolak dengan `422` (*Nomor resi wajib diisi*).
  2. **Given** pelanggan melapor via WA bahwa paket terlambat, **When** `ADMIN` mengaktifkan toggle **Tahan Auto-Complete** disertai catatan singkat, **Then** *background worker* melewati pesanan tersebut hingga Admin melepas *hold* atau menyelesaikan manual.

### `FR-014` — Web Admin: Manajemen Pelanggan (Cek WA, Override VIP, Export WA Opt-In) & Audit Log
* **Deskripsi:** Daftar pelanggan dengan pencarian cepat berdasarkan **Nomor WA**, Username, atau Nama; detail EXP & riwayat order; aksi *promote/demote* VIP manual (wajib alasan); ekspor CSV nomor WA pelanggan yang *opt-in* promo; serta tampilan Audit Log *read-only*.
* **Tautan BR:** `BR-001`, `BR-005`, `BR-006`
* **Acceptance Criteria (Given–When–Then):**
  1. **Given** `ADMIN` mengetik nomor WA `0812xxxx` di kotak pencarian `/admin/customers`, **When** dicari, **Then** sistem menormalisasi ke `62812xxxx` dan menampilkan status registrasi, tier (`MEMBER`/`MEMBER_VIP`), EXP, dan riwayat order pelanggan tersebut.
  2. **Given** `ADMIN` menekan tombol *Export WA Opt-In (CSV)*, **When** diunduh, **Then** sistem menghasilkan file CSV hanya berisi pelanggan berstatus `ACTIVE` dengan `wa_promo_opt_in = true` dan mencatat aktivitas ekspor ke Audit Log.

---

## 6. Matriks 6 Kondisi & Penanganan Error per Modul Utama

| Modul | 1. Happy Path | 2. Empty State | 3. Validation Error (`422`) | 4. Auth / Permission (`401`/`403`) | 5. Conflict / Race / Duplicate (`409`) | 6. Third-Party / Server Failure (`500`/`502`/Timeout) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Auth & WA OTP** (`FR-001`) | Daftar → OTP WA terkirim → verifikasi lulus → login & merge keranjang; lupa password via WA OTP sukses. | Layar OTP baru: tampil nomor WA tersensor (`62812****89`) + petunjuk cek WhatsApp. | Username ada spasi/simbol ilegal, format nomor WA salah, password < 8 char, OTP bukan 6 digit. | Token kedaluwarsa (`401`) → redirect login; akun `PENDING_WA_VERIFICATION` akses checkout (`403`) → redirect OTP. | Username atau Nomor WA sudah dipakai akun lain (`409`); minta OTP ulang sebelum 60 detik (`429`). | Provider WA OTP down/timeout (`502`) → tampil pesan *"Gagal kirim OTP WA, coba sebentar lagi"* + izinkan kirim ulang. |
| **Katalog, Tiered Drop & FAQ** (`FR-003`, `FR-004`, `FR-009`) | Produk & countdown tampil cepat; harga sesuai tier; halaman FAQ terbuka rapi. | Filter kosong → tampil ilustrasi + tombol *Reset Filter*; FAQ kosong → tampil tombol langsung WA Admin. | Parameter filter tidak valid (`min_price > max_price`) (`422`). | `MEMBER` coba tambah produk fase `VIP_EARLY_ACCESS` (`403 VIP_ACCESS_REQUIRED`) → tampil info sisa waktu & cara jadi VIP. | Stok varian habis tepat saat tombol klik ditekan (`409 OUT_OF_STOCK`) → refresh stok otomatis. | API gagal/offline (`500`/timeout) → tampil *error state* + tombol *Muat Ulang*. |
| **Persistent Cart** (`FR-005`) | Item sinkron antar HP & Desktop; *auto-merge* mulus saat login. | Keranjang kosong → tampil pesan ramah + tombol *Lihat Koleksi*. | Qty ≤ 0 atau ID varian tak valid (`422`). | `ADMIN` panggil API cart (`403`); `GUEST` masuk `/checkout` (`401` → simpan tujuan & redirect login). | Qty hasil merge atau tambah melebihi stok (`409`) → *clamp* ke stok tersedia + *toast* penyesuaian. | Gagal simpan ke server (`500`/timeout) → pertahankan tampilan lama + tombol *Coba Lagi*. |
| **Checkout, Ongkir & Voucher** (`FR-006`) | Ongkir kurir muncul cepat (cached), voucher aktif memotong total dengan benar. | Belum punya alamat → tampil form/tombol *Tambah Alamat Pengiriman*. | Alamat kurang kecamatan/kode pos, kode voucher kosong, atau subtotal di bawah `min_order_amount` (`422`). | `MEMBER` memakai voucher `VIP_ONLY` (`403`); akun belum verif WA (`403`). | Voucher baru saja habis masa aktif / dimatikan Admin tepat saat checkout (`409 VOUCHER_EXPIRED`). | API RajaOngkir timeout/kuota habis (`502`) → tampil pesan gagal muat ongkir + *Coba Lagi* & tombol WA Admin. |
| **Pembayaran, Ulangi Transaksi & Auto-Complete** (`FR-007`, `FR-008`) | Order tercipta, QRIS/VA muncul, webhook tandai `PAID`, resi tampil, *auto-complete* menaikkan EXP & tier VIP. | Belum ada riwayat order / tab batal kosong → tampil *empty state* ramah + CTA belanja. | Metode bayar tak didukung (`422`). | User akses/batalkan/ulangi order milik user lain (`403`). | Klik bayar ganda (`Idempotency-Key` balas order sama); stok habis detik akhir (`409`); *Self-Cancel* saat webhook `PAID` baru masuk (`409`). | Midtrans gagal terbitkan QRIS/VA (`502`) → rollback transaksi & stok tidak terpotong; jika webhook telat, tersedia tombol *Cek Status Pembayaran*. |
| **Web Admin Full-Control** (`FR-010`–`FR-014`) | CRUD CMS/FAQ/Produk/Voucher, input resi, *Hold*, cari WA, export CSV & pengaturan tersimpan + Audit Log tercatat. | Belum ada order/voucher/log/pelanggan cocok pencarian WA → tampil tabel kosong + pesan jelas. | `price_vip > price_regular`, `vip_release_at > public_release_at`, resi kosong saat set `SHIPPED`, catatan kosong saat *override VIP* (`422`). | Non-`ADMIN` buka `/admin/*` (`401`/`403`). | Duplikat SKU atau kode voucher (`409`); dua tab Admin ubah status order yang sama bersamaan (*optimistic locking* / `409`). | Gagal upload foto ke Object Storage (`502`) → tampil pesan gagal upload tanpa menghapus isian form. |

---

## 7. Swimlane / Business Process Flow (Mermaid)

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin Kofu
    actor User as Member / Member VIP
    participant Web as Web App (Next.js)
    participant API as Backend API (Go + PostgreSQL)
    participant Worker as Background Worker
    participant Ext as External (WA OTP / Shipping / Midtrans)

    User->>Web: Daftar (Username + No. WA + Password)
    Web->>API: POST /auth/register
    API->>Ext: Kirim WA OTP 6 Digit (via WhatsAppAdapter)
    User->>Web: Input OTP WA
    Web->>API: POST /auth/verify-wa-otp
    API-->>Web: Akun ACTIVE + Merge Keranjang Lintas Device

    User->>Web: Pilih Produk (Cek Fase VIP/Publik), Alamat & Voucher
    Web->>API: POST /shipping/rates & POST /orders (Idempotency-Key)
    API->>API: Lock SKU (FOR UPDATE) → Potong Stok → PENDING_PAYMENT
    API->>Ext: Buat Transaksi QRIS / VA (via PaymentAdapter)
    Ext-->>API: Instruksi QRIS / VA
    API-->>Web: Tampilkan Instruksi Bayar + Countdown Expire

    alt User Bayar Sukses
        User->>Ext: Bayar QRIS / Transfer VA
        Ext->>API: Webhook Paid (Verifikasi Signature)
        API->>API: Status → PAID + Notifikasi User
    else Self-Cancel atau Lewat Batas Waktu (EXPIRED)
        Worker->>API: Scan Order Lewat expires_at
        API->>API: Status → CANCELLED / EXPIRED + Kembalikan Stok
        User->>Web: Klik "Ulangi Transaksi" (Opsional)
        Web->>API: POST /orders/:id/reorder (Salin Item Tersedia ke Cart Baru)
    end

    Admin->>Web: Proses Order & Input Nomor Resi (Estimasi 3 Hari)
    Web->>API: PATCH /admin/orders/:id/ship
    API->>API: Status → SHIPPED, Set auto_complete_at = shipped_at + 3h + 48j
    API-->>User: Info Resi + Link Lacak + Tombol "Pesanan Diterima"

    alt User Klik Diterima / Admin Selesaikan / Lewat auto_complete_at (Tidak Di-Hold)
        Worker->>API: Auto-Complete Order Lewat auto_complete_at
        API->>API: Status → COMPLETED + Tambah EXP (lifetime_spend)
        opt lifetime_spend >= vip_threshold_amount & Role == MEMBER
            API->>API: Auto-Upgrade Role → MEMBER_VIP + Catat Riwayat Tier
            API-->>User: Notifikasi "Selamat, Anda Menjadi Member VIP!"
        end
    end
```

---

## 8. Strict Non-Goals v1 & Privacy Guardrails

### Strict Non-Goals v1 (Dilarang Dibangun di v1)
1. **Login / Registrasi Google OAuth** (disimpan untuk v2 bila diperlukan; v1 fokus 100% Username/No. WA + Password + Verifikasi WA OTP).
2. **Fitur Broadcast WhatsApp Otomatis In-App** (v1 menyediakan database WA terverifikasi + flag `wa_promo_opt_in` + Export CSV di Web Admin).
3. **Fitur Dropship** (ubah nama/nomor pengirim, buku alamat dropship, label dropship).
4. **Live Chat In-App** (diganti tombol *Redirect WhatsApp Admin* + halaman `/faq`).
5. **Tracking API Kurir Otomatis Berbayar** (v1 memakai input resi manual + link lacak resmi ekspedisi + *Auto-Complete* 3 hari + 48 jam; *ShippingAdapter* tetap disiapkan agar mudah upgrade).
6. **Ulasan & Rating Produk**, **Wishlist / Daftar Favorit**, dan **Halaman Materi Katalog HD / Reseller Hub**.
7. **Multi-Gudang**, **Multi-Level Role Admin Granular**, serta **COD & PayLater/Cicilan**.

### Privacy & Security Guardrails (Larangan Kebocoran Data)
1. **Dilarang Bocor ke UI Publik & Respons API Publik:** Nomor WA, daftar pelanggan, `password_hash`, kode OTP, alamat pengiriman, dan `lifetime_spend` pelanggan lain dilarang muncul di endpoint publik mana pun. Harga & diskon voucher wajib dihitung ulang di server berdasarkan role DB.
2. **Dilarang Bocor ke Repositori Git & `.env.example`:** Midtrans Server Key, API Key WhatsApp OTP, API Key RajaOngkir/Biteship, JWT Secret, dan kredensial DB/Storage dilarang berada di frontend (`NEXT_PUBLIC_*`) maupun di-commit ke Git.
3. **Sanitasi Log & Ekspor:** Log aplikasi wajib menyensor (*redact*) `Authorization`, password, kode OTP WA, dan secret webhook. Ekspor CSV nomor WA wajib dilindungi sesi `ADMIN` dan tercatat di Audit Log.