import {
  type AccountStatus,
  type Address,
  type AppSettings,
  type AuditEntityType,
  type AuditLogItem,
  type Banner,
  type Category,
  type FaqItem,
  type OrderDetail,
  type Product,
  type SessionUser,
  type ShippingDestination,
  type SizeGuide,
  type UserRole,
  type Voucher,
  AppSettingsSchema,
  AuditLogItemSchema,
  BannerSchema,
  CategorySchema,
  FaqItemSchema,
  ProductSchema,
  SizeGuideSchema,
  VoucherSchema,
  resolveReleasePhase,
} from "./schemas";
import { z } from "zod";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export const MOCK_SETTINGS: AppSettings = {
  cs_wa_number: "6281200000999",
  vip_threshold_amount: 2_500_000,
  order_expire_minutes: 60,
  default_estimated_delivery_days: 3,
  auto_complete_grace_hours: 48,
  failed_order_retention_days: 30,
  warehouse_origin_label: "Gudang Kofu — Kebayoran Baru, Jakarta Selatan",
  topbar_announcement:
    "Akses Awal Member VIP dibuka 12 jam lebih cepat untuk setiap koleksi rilis baru",
};

export const MOCK_HERO_BANNERS: Banner[] = [
  {
    id: "bnr-editorial-2026",
    badge_text: "Akses Awal Member VIP · Koleksi Terbaru",
    title: "Lembut di kulit, rapi untuk setiap momen si kecil.",
    subtitle:
      "Potongan katun muslin, rajut halus, dan celana harian anak usia 2–14 tahun dengan harga istimewa serta akses awal 12 jam khusus Member VIP.",
    cta_label: "Jelajahi Koleksi",
    cta_href: "/catalog?sort=release_soon",
    image_url_desktop: "/images/banner-hero-desktop.png",
    image_url_mobile: "/images/banner-hero-mobile.png",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "bnr-bestseller-2026",
    badge_text: "Pilihan Terfavorit Harian Anak",
    title: "Nyaman bergerak bebas dari pagi hingga sore.",
    subtitle:
      "Padu padan celana baggy, legging rib flare, dan atasan adem yang menjadi andalan bunda untuk aktivitas harian si kecil.",
    cta_label: "Lihat Terfavorit",
    cta_href: "/catalog?tag=bestseller",
    image_url_desktop: "/images/hero-editorial.png",
    image_url_mobile: "/images/hero-editorial.png",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "bnr-clearance-2026",
    badge_text: "Cuci Gudang · Diskon Spesial",
    title: "Kesempatan terakhir koleksi pilihan stok terbatas.",
    subtitle:
      "Temukan tunik ruffle dan bawahan favorit dengan harga spesial sebelum seluruh ukuran habis terjual.",
    cta_label: "Belanja Promo",
    cta_href: "/catalog?tag=clearance",
    image_url_desktop: "/images/prod-03-tunik-ruffle.png",
    image_url_mobile: "/images/prod-03-tunik-ruffle.png",
    sort_order: 3,
    is_active: true,
  },
];

export const MOCK_HERO_BANNER: Banner = MOCK_HERO_BANNERS[0]!;

export const MOCK_CATEGORIES: Category[] = [
  {
    id: "cat-atasan",
    name: "Atasan & Tunik",
    slug: "atasan-tunik",
    image_url: "/images/cat-tunik.png",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "cat-bawahan",
    name: "Celana Anak",
    slug: "celana-anak",
    image_url: "/images/cat-pants-girls.png",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "cat-luaran",
    name: "Cardigan & Jaket",
    slug: "cardigan-jaket",
    image_url: "/images/prod-04-cardigan.png",
    sort_order: 3,
    is_active: true,
  },
];

export const MOCK_SIZE_GUIDES: SizeGuide[] = [
  {
    id: "sg-tops-kids",
    name: "Panduan Ukuran Atasan & Tunik (2T–12T)",
    columns: ["Ukuran", "Estimasi Usia", "Lingkar Dada", "Panjang Baju"],
    rows: [
      { size: "2T", age_range: "1–2 th", chest_cm: "60 cm", length_cm: "38 cm" },
      { size: "4T", age_range: "3–4 th", chest_cm: "66 cm", length_cm: "43 cm" },
      { size: "6T", age_range: "5–6 th", chest_cm: "72 cm", length_cm: "48 cm" },
      { size: "8T", age_range: "7–8 th", chest_cm: "78 cm", length_cm: "53 cm" },
      { size: "10T", age_range: "9–10 th", chest_cm: "84 cm", length_cm: "58 cm" },
      { size: "12T", age_range: "11–12 th", chest_cm: "88 cm", length_cm: "62 cm" },
    ],
    notes: "Toleransi jahit 1–2 cm. Bila anak di antara dua ukuran, pilih satu tingkat lebih besar agar nyaman dipakai lebih lama.",
  },
  {
    id: "sg-bottoms-kids",
    name: "Panduan Ukuran Celana Anak (2T–12T)",
    columns: ["Ukuran", "Estimasi Usia", "Lingkar Pinggang", "Panjang Celana"],
    rows: [
      { size: "2T", age_range: "1–2 th", chest_cm: "-", length_cm: "48 cm", waist_cm: "42–52 cm" },
      { size: "4T", age_range: "3–4 th", chest_cm: "-", length_cm: "56 cm", waist_cm: "46–56 cm" },
      { size: "6T", age_range: "5–6 th", chest_cm: "-", length_cm: "64 cm", waist_cm: "50–62 cm" },
      { size: "8T", age_range: "7–8 th", chest_cm: "-", length_cm: "72 cm", waist_cm: "54–66 cm" },
      { size: "10T", age_range: "9–10 th", chest_cm: "-", length_cm: "80 cm", waist_cm: "58–70 cm" },
      { size: "12T", age_range: "11–12 th", chest_cm: "-", length_cm: "86 cm", waist_cm: "62–74 cm" },
    ],
    notes: "Pinggang menggunakan karet elastis lembut yang tidak menekan perut anak.",
  },
];

export const MOCK_FAQS: FaqItem[] = [
  {
    id: "faq-1",
    category: "Member VIP",
    question: "Bagaimana cara menjadi Member VIP Kofu?",
    answer:
      "Cukup belanja dengan akun terdaftar Anda. Total belanja produk dari pesanan yang telah selesai akan terkumpul otomatis. Begitu mencapai Rp 2.500.000, akun langsung naik menjadi Member VIP dengan harga khusus dan akses rilis lebih awal.",
    sort_order: 1,
    is_active: true,
  },
  {
    id: "faq-2",
    category: "Rilis Baru",
    question: "Apa bedanya label Akses Awal VIP dan Segera Hadir?",
    answer:
      "Produk berlabel Segera Hadir belum dibuka untuk siapa pun hingga jadwal rilis dimulai. Saat masuk waktu Akses Awal VIP, hanya Member VIP yang bisa memasukkan ke keranjang dan checkout sebelum dibuka untuk umum.",
    sort_order: 2,
    is_active: true,
  },
  {
    id: "faq-3",
    category: "Ukuran & Perawatan",
    question: "Di mana saya bisa melihat panduan ukuran baju anak?",
    answer:
      "Setiap produk memiliki tabel ukuran tersendiri sesuai potongannya. Buka halaman detail produk lalu tekan tombol Panduan Ukuran untuk melihat ukuran dada, pinggang, dan panjang baju.",
    sort_order: 3,
    is_active: true,
  },
  {
    id: "faq-4",
    category: "Pesanan & Pengiriman",
    question: "Bagaimana jika saya butuh bantuan terkait pesanan?",
    answer:
      "Tekan tombol ikon WhatsApp Admin di sudut kanan bawah halaman atau dari detail pesanan Anda agar pesan otomatis menyertakan nomor pesanan.",
    sort_order: 4,
    is_active: true,
  },
];

export const MOCK_ROLE_USERS: Record<UserRole, SessionUser | null> = {
  GUEST: null,
  MEMBER: {
    id: "usr-member-01",
    full_name: "Ibu Sari Wulandari",
    username: "ibu_sari",
    wa_number: "6281298765432",
    role: "MEMBER",
    lifetime_spend: 1_450_000,
    avatar_url: null,
    wa_promo_opt_in: true,
  },
  MEMBER_VIP: {
    id: "usr-vip-01",
    full_name: "Bunda Rina Wijaya",
    username: "bunda_rina",
    wa_number: "6281234567890",
    role: "MEMBER_VIP",
    lifetime_spend: 3_250_000,
    avatar_url: "/images/avatar-bunda-rina.png",
    wa_promo_opt_in: true,
  },
  ADMIN: {
    id: "usr-admin-01",
    full_name: "Admin Kofu",
    username: "admin_kofu",
    wa_number: "6281200000999",
    role: "ADMIN",
    lifetime_spend: 0,
    avatar_url: "/images/logo-kofu-rose-badge.png",
    wa_promo_opt_in: false,
  },
};

export interface MockAuthUserRecord extends SessionUser {
  status: AccountStatus;
  demo_secret: string;
}

export const MOCK_DEMO_PASSWORD_HINT = "Kofu1234";
export const MOCK_OTP_DEMO_CODE = "123456";

export const MOCK_AUTH_USER_SEEDS: MockAuthUserRecord[] = [
  {
    id: "usr-vip-01",
    full_name: "Bunda Rina Wijaya",
    username: "bunda_rina",
    wa_number: "6281234567890",
    role: "MEMBER_VIP",
    lifetime_spend: 3_250_000,
    avatar_url: "/images/avatar-bunda-rina.png",
    wa_promo_opt_in: true,
    status: "ACTIVE",
    demo_secret: MOCK_DEMO_PASSWORD_HINT,
  },
  {
    id: "usr-member-01",
    full_name: "Ibu Sari Wulandari",
    username: "ibu_sari",
    wa_number: "6281298765432",
    role: "MEMBER",
    lifetime_spend: 1_450_000,
    avatar_url: null,
    wa_promo_opt_in: true,
    status: "ACTIVE",
    demo_secret: MOCK_DEMO_PASSWORD_HINT,
  },
  {
    id: "usr-admin-01",
    full_name: "Admin Kofu",
    username: "admin_kofu",
    wa_number: "6281200000999",
    role: "ADMIN",
    lifetime_spend: 0,
    avatar_url: "/images/logo-kofu-rose-badge.png",
    wa_promo_opt_in: false,
    status: "ACTIVE",
    demo_secret: MOCK_DEMO_PASSWORD_HINT,
  },
];

export const MOCK_ADDRESS_SEEDS: Address[] = [
  {
    id: "addr-vip-home",
    user_id: "usr-vip-01",
    label: "Rumah Utama",
    recipient_name: "Rina Wijaya",
    phone: "6281234567890",
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3174",
    city_name: "Jakarta Selatan",
    district_id: "3174010",
    district_name: "Kebayoran Baru",
    postal_code: "12110",
    address_detail: "Jl. Senopati Raya No. 24, RT 04 / RW 02, Kel. Selong",
    is_default: true,
    created_at: "2026-08-12T08:00:00.000Z",
    updated_at: "2026-08-12T08:00:00.000Z",
  },
  {
    id: "addr-vip-nenek",
    user_id: "usr-vip-01",
    label: "Rumah Nenek",
    recipient_name: "Hj. Kartini Wijaya",
    phone: "6281211223344",
    province_id: "32",
    province_name: "Jawa Barat",
    city_id: "3273",
    city_name: "Kota Bandung",
    district_id: "3273140",
    district_name: "Coblong",
    postal_code: "40132",
    address_detail: "Jl. Ir. H. Juanda No. 112, Dekat Taman Dago",
    is_default: false,
    created_at: "2026-09-02T10:30:00.000Z",
    updated_at: "2026-09-02T10:30:00.000Z",
  },
  {
    id: "addr-mem-home",
    user_id: "usr-member-01",
    label: "Rumah Utama",
    recipient_name: "Sari Wulandari",
    phone: "6281298765432",
    province_id: "36",
    province_name: "Banten",
    city_id: "3674",
    city_name: "Tangerang Selatan",
    district_id: "3674060",
    district_name: "Pondok Aren",
    postal_code: "15224",
    address_detail: "Cluster Bintaro Jaya Sektor 9 Blok B3 No. 14",
    is_default: true,
    created_at: "2026-10-05T07:15:00.000Z",
    updated_at: "2026-10-05T07:15:00.000Z",
  },
  {
    id: "addr-mem-nenek",
    user_id: "usr-member-01",
    label: "Rumah Nenek",
    recipient_name: "Ibu Ratna Dewi",
    phone: "6281377889900",
    province_id: "34",
    province_name: "DI Yogyakarta",
    city_id: "3404",
    city_name: "Kab. Sleman",
    district_id: "3404120",
    district_name: "Depok",
    postal_code: "55281",
    address_detail: "Jl. Kaliurang Km 6,5 Perumahan Pogung Baru No. 8",
    is_default: false,
    created_at: "2026-10-20T09:00:00.000Z",
    updated_at: "2026-10-20T09:00:00.000Z",
  },
];

export const MOCK_SHIPPING_DESTINATIONS: ShippingDestination[] = [
  {
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3174",
    city_name: "Jakarta Selatan",
    district_id: "3174010",
    district_name: "Kebayoran Baru",
    postal_code: "12110",
    label: "Kebayoran Baru, Jakarta Selatan, DKI Jakarta (12110)",
  },
  {
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3174",
    city_name: "Jakarta Selatan",
    district_id: "3174060",
    district_name: "Cilandak",
    postal_code: "12430",
    label: "Cilandak, Jakarta Selatan, DKI Jakarta (12430)",
  },
  {
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3171",
    city_name: "Jakarta Pusat",
    district_id: "3171020",
    district_name: "Menteng",
    postal_code: "10310",
    label: "Menteng, Jakarta Pusat, DKI Jakarta (10310)",
  },
  {
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3173",
    city_name: "Jakarta Barat",
    district_id: "3173040",
    district_name: "Kebon Jeruk",
    postal_code: "11530",
    label: "Kebon Jeruk, Jakarta Barat, DKI Jakarta (11530)",
  },
  {
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3172",
    city_name: "Jakarta Timur",
    district_id: "3172050",
    district_name: "Duren Sawit",
    postal_code: "13440",
    label: "Duren Sawit, Jakarta Timur, DKI Jakarta (13440)",
  },
  {
    province_id: "31",
    province_name: "DKI Jakarta",
    city_id: "3175",
    city_name: "Jakarta Utara",
    district_id: "3175020",
    district_name: "Kelapa Gading",
    postal_code: "14240",
    label: "Kelapa Gading, Jakarta Utara, DKI Jakarta (14240)",
  },
  {
    province_id: "36",
    province_name: "Banten",
    city_id: "3674",
    city_name: "Tangerang Selatan",
    district_id: "3674060",
    district_name: "Pondok Aren",
    postal_code: "15224",
    label: "Pondok Aren, Tangerang Selatan, Banten (15224)",
  },
  {
    province_id: "36",
    province_name: "Banten",
    city_id: "3674",
    city_name: "Tangerang Selatan",
    district_id: "3674030",
    district_name: "Serpong",
    postal_code: "15310",
    label: "Serpong, Tangerang Selatan, Banten (15310)",
  },
  {
    province_id: "32",
    province_name: "Jawa Barat",
    city_id: "3276",
    city_name: "Kota Depok",
    district_id: "3276030",
    district_name: "Beji",
    postal_code: "16421",
    label: "Beji, Kota Depok, Jawa Barat (16421)",
  },
  {
    province_id: "32",
    province_name: "Jawa Barat",
    city_id: "3275",
    city_name: "Kota Bekasi",
    district_id: "3275040",
    district_name: "Bekasi Selatan",
    postal_code: "17148",
    label: "Bekasi Selatan, Kota Bekasi, Jawa Barat (17148)",
  },
  {
    province_id: "32",
    province_name: "Jawa Barat",
    city_id: "3271",
    city_name: "Kota Bogor",
    district_id: "3271020",
    district_name: "Bogor Tengah",
    postal_code: "16121",
    label: "Bogor Tengah, Kota Bogor, Jawa Barat (16121)",
  },
  {
    province_id: "32",
    province_name: "Jawa Barat",
    city_id: "3273",
    city_name: "Kota Bandung",
    district_id: "3273140",
    district_name: "Coblong",
    postal_code: "40132",
    label: "Coblong, Kota Bandung, Jawa Barat (40132)",
  },
  {
    province_id: "32",
    province_name: "Jawa Barat",
    city_id: "3273",
    city_name: "Kota Bandung",
    district_id: "3273120",
    district_name: "Bandung Wetan",
    postal_code: "40115",
    label: "Bandung Wetan, Kota Bandung, Jawa Barat (40115)",
  },
  {
    province_id: "33",
    province_name: "Jawa Tengah",
    city_id: "3374",
    city_name: "Kota Semarang",
    district_id: "3374070",
    district_name: "Banyumanik",
    postal_code: "50263",
    label: "Banyumanik, Kota Semarang, Jawa Tengah (50263)",
  },
  {
    province_id: "34",
    province_name: "DI Yogyakarta",
    city_id: "3404",
    city_name: "Kab. Sleman",
    district_id: "3404120",
    district_name: "Depok",
    postal_code: "55281",
    label: "Depok, Kab. Sleman, DI Yogyakarta (55281)",
  },
  {
    province_id: "35",
    province_name: "Jawa Timur",
    city_id: "3578",
    city_name: "Kota Surabaya",
    district_id: "3578080",
    district_name: "Gubeng",
    postal_code: "60281",
    label: "Gubeng, Kota Surabaya, Jawa Timur (60281)",
  },
  {
    province_id: "35",
    province_name: "Jawa Timur",
    city_id: "3573",
    city_name: "Kota Malang",
    district_id: "3573050",
    district_name: "Lowokwaru",
    postal_code: "65141",
    label: "Lowokwaru, Kota Malang, Jawa Timur (65141)",
  },
  {
    province_id: "51",
    province_name: "Bali",
    city_id: "5171",
    city_name: "Kota Denpasar",
    district_id: "5171020",
    district_name: "Denpasar Selatan",
    postal_code: "80227",
    label: "Denpasar Selatan, Kota Denpasar, Bali (80227)",
  },
];

interface RawProductSeed {
  id: string;
  category_id: string;
  category_name: string;
  size_guide_id: string;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  gallery_urls: string[];
  vipOffsetHours: number | null;
  publicOffsetHours: number | null;
  tag: Product["tag"];
  is_featured_drop: boolean;
  is_bestseller: boolean;
  is_clearance: boolean;
  priceRegular: number;
  priceVip: number;
  weightGrams: number;
  colors: Array<{ name: string; hex: string }>;
  sizes: Array<{ label: string; stock: number }>;
}

const RAW_PRODUCT_SEEDS: RawProductSeed[] = [
  {
    id: "prd-01",
    category_id: "cat-atasan",
    category_name: "Atasan & Tunik",
    size_guide_id: "sg-tops-kids",
    name: "Kemeja Ruffle Muslin Nara",
    slug: "kemeja-ruffle-muslin-nara",
    description:
      "Kemeja katun muslin dua lapis yang sejuk dan ringan dengan aksen kerah ruffle halus. Nyaman dipakai seharian untuk acara keluarga maupun jalan santai.",
    image_url: "/images/prod-01-ruffle.png",
    gallery_urls: [
      "/images/prod-01-ruffle.png",
      "/images/prod-03-tunik-ruffle.png",
      "/images/prod-03-tunic.png",
    ],
    vipOffsetHours: -2,
    publicOffsetHours: 10,
    tag: "NEW_DROP",
    is_featured_drop: true,
    is_bestseller: false,
    is_clearance: false,
    priceRegular: 149_000,
    priceVip: 129_000,
    weightGrams: 180,
    colors: [
      { name: "Dusty Rose", hex: "#D595A2" },
      { name: "Oat Cream", hex: "#EAE0D5" },
    ],
    sizes: [
      { label: "2T", stock: 6 },
      { label: "4T", stock: 12 },
      { label: "6T", stock: 8 },
      { label: "8T", stock: 4 },
    ],
  },
  {
    id: "prd-02",
    category_id: "cat-luaran",
    category_name: "Cardigan & Jaket",
    size_guide_id: "sg-tops-kids",
    name: "Cardigan Rajut Rosewood Hana",
    slug: "cardigan-rajut-rosewood-hana",
    description:
      "Cardigan rajut lembut anti gatal dengan kancing senada. Hangat ringan untuk ruangan ber-AC dan tampilan rapi bergaya editorial.",
    image_url: "/images/prod-04-cardigan.png",
    gallery_urls: [
      "/images/prod-04-cardigan.png",
      "/images/prod-04-jacket-fleece.png",
      "/images/prod-01-ruffle.png",
    ],
    vipOffsetHours: -1,
    publicOffsetHours: 11,
    tag: "NEW_DROP",
    is_featured_drop: true,
    is_bestseller: true,
    is_clearance: false,
    priceRegular: 179_000,
    priceVip: 155_000,
    weightGrams: 240,
    colors: [
      { name: "Rosewood", hex: "#9E475C" },
      { name: "Soft Blush", hex: "#EBCED2" },
    ],
    sizes: [
      { label: "4T", stock: 9 },
      { label: "6T", stock: 7 },
      { label: "8T", stock: 5 },
      { label: "10T", stock: 0 },
    ],
  },
  {
    id: "prd-03",
    category_id: "cat-luaran",
    category_name: "Cardigan & Jaket",
    size_guide_id: "sg-tops-kids",
    name: "Jaket Fleece Cozy Sage",
    slug: "jaket-fleece-cozy-sage",
    description:
      "Jaket fleece bulu halus dengan trim blush lembut dan bordir minimalis Kofu di dada. Rilis eksklusif musim liburan yang segera hadir.",
    image_url: "/images/prod-04-jacket-fleece.png",
    gallery_urls: [
      "/images/prod-04-jacket-fleece.png",
      "/images/prod-04-cardigan.png",
      "/images/prod-02-baggy-yuka.png",
    ],
    vipOffsetHours: 14,
    publicOffsetHours: 26,
    tag: "NEW_DROP",
    is_featured_drop: true,
    is_bestseller: false,
    is_clearance: false,
    priceRegular: 215_000,
    priceVip: 189_000,
    weightGrams: 340,
    colors: [
      { name: "Sage Mist", hex: "#BFD0C4" },
      { name: "Warm Sand", hex: "#DDD2C4" },
    ],
    sizes: [
      { label: "4T", stock: 10 },
      { label: "6T", stock: 10 },
      { label: "8T", stock: 8 },
    ],
  },
  {
    id: "prd-04",
    category_id: "cat-atasan",
    category_name: "Atasan & Tunik",
    size_guide_id: "sg-tops-kids",
    name: "Tunik Ruffle Petal Blush",
    slug: "tunik-ruffle-petal-blush",
    description:
      "Tunik lengan panjang dengan potongan bertingkat manis di bagian bawah dan bahu ruffle. Bahan katun double gauze yang menyerap keringat.",
    image_url: "/images/prod-03-tunik-ruffle.png",
    gallery_urls: [
      "/images/prod-03-tunik-ruffle.png",
      "/images/prod-03-tunic.png",
      "/images/prod-01-ruffle.png",
    ],
    vipOffsetHours: 22,
    publicOffsetHours: 34,
    tag: "NEW_DROP",
    is_featured_drop: true,
    is_bestseller: false,
    is_clearance: false,
    priceRegular: 159_000,
    priceVip: 139_000,
    weightGrams: 200,
    colors: [
      { name: "Petal Blush", hex: "#F2D1D4" },
      { name: "Ivory", hex: "#F5F1EC" },
    ],
    sizes: [
      { label: "2T", stock: 8 },
      { label: "4T", stock: 14 },
      { label: "6T", stock: 10 },
    ],
  },
  {
    id: "prd-05",
    category_id: "cat-bawahan",
    category_name: "Celana Anak",
    size_guide_id: "sg-bottoms-kids",
    name: "Celana Baggy Yuka Sand",
    slug: "celana-baggy-yuka-sand",
    description:
      "Celana katun twill longgar dengan tali serut aktif dan dua saku depan lebar. Bebas bergerak untuk si kecil yang aktif bermain.",
    image_url: "/images/prod-02-baggy-yuka.png",
    gallery_urls: [
      "/images/prod-02-baggy-yuka.png",
      "/images/prod-02-flare.png",
      "/images/cat-pants-girls.png",
    ],
    vipOffsetHours: null,
    publicOffsetHours: null,
    tag: "BESTSELLER",
    is_featured_drop: false,
    is_bestseller: true,
    is_clearance: false,
    priceRegular: 135_000,
    priceVip: 115_000,
    weightGrams: 220,
    colors: [
      { name: "Warm Khaki", hex: "#CEB599" },
      { name: "Stone Grey", hex: "#B5AFA8" },
    ],
    sizes: [
      { label: "2T", stock: 15 },
      { label: "4T", stock: 18 },
      { label: "6T", stock: 11 },
      { label: "8T", stock: 7 },
    ],
  },
  {
    id: "prd-06",
    category_id: "cat-bawahan",
    category_name: "Celana Anak",
    size_guide_id: "sg-bottoms-kids",
    name: "Legging Flare Rib Rose",
    slug: "legging-flare-rib-rose",
    description:
      "Legging rajut rib berpotongan flare yang manis dipadukan dengan tunik maupun kaos harian. Lentur dan lembut di kulit sensitif.",
    image_url: "/images/prod-01-legging-flare.png",
    gallery_urls: [
      "/images/prod-01-legging-flare.png",
      "/images/cat-pants-girls.png",
      "/images/prod-02-flare.png",
    ],
    vipOffsetHours: null,
    publicOffsetHours: null,
    tag: "BESTSELLER",
    is_featured_drop: false,
    is_bestseller: true,
    is_clearance: false,
    priceRegular: 109_000,
    priceVip: 92_000,
    weightGrams: 160,
    colors: [
      { name: "Dusty Rose", hex: "#D6A8AF" },
      { name: "Oatmeal", hex: "#E5DDD0" },
    ],
    sizes: [
      { label: "2T", stock: 10 },
      { label: "4T", stock: 14 },
      { label: "6T", stock: 9 },
      { label: "8T", stock: 6 },
    ],
  },
  {
    id: "prd-07",
    category_id: "cat-bawahan",
    category_name: "Celana Anak",
    size_guide_id: "sg-bottoms-kids",
    name: "Legging Flare Rib Oat",
    slug: "legging-flare-rib-oat",
    description:
      "Warna netral oatmeal yang paling mudah dipadupadankan dengan semua atasan warna pastel Kofu. Karet pinggang lebar nyaman seharian.",
    image_url: "/images/prod-02-flare.png",
    gallery_urls: [
      "/images/prod-02-flare.png",
      "/images/prod-01-legging-flare.png",
      "/images/cat-pants-girls.png",
    ],
    vipOffsetHours: null,
    publicOffsetHours: null,
    tag: "BESTSELLER",
    is_featured_drop: false,
    is_bestseller: true,
    is_clearance: false,
    priceRegular: 109_000,
    priceVip: 92_000,
    weightGrams: 160,
    colors: [
      { name: "Oatmeal", hex: "#E5DDD0" },
      { name: "Warm Clay", hex: "#C8ABA2" },
    ],
    sizes: [
      { label: "2T", stock: 7 },
      { label: "4T", stock: 12 },
      { label: "6T", stock: 10 },
      { label: "8T", stock: 5 },
    ],
  },
  {
    id: "prd-08",
    category_id: "cat-atasan",
    category_name: "Atasan & Tunik",
    size_guide_id: "sg-tops-kids",
    name: "Dress Tunik Floral Sage",
    slug: "dress-tunik-floral-sage",
    description:
      "Dress tunik lengan pendek bermotif bunga lembut bernuansa sage dan krem. Bahan katun ringan yang adem untuk aktivitas sepanjang hari.",
    image_url: "/images/prod-03-tunic.png",
    gallery_urls: ["/images/prod-03-tunic.png"],
    vipOffsetHours: null,
    publicOffsetHours: null,
    tag: "CLEARANCE",
    is_featured_drop: false,
    is_bestseller: false,
    is_clearance: true,
    priceRegular: 99_000,
    priceVip: 85_000,
    weightGrams: 175,
    colors: [
      { name: "Blush Cream", hex: "#EAD4D1" },
      { name: "Warm White", hex: "#F7F3EE" },
    ],
    sizes: [
      { label: "2T", stock: 3 },
      { label: "4T", stock: 5 },
      { label: "6T", stock: 2 },
    ],
  },
  {
    id: "prd-09",
    category_id: "cat-bawahan",
    category_name: "Celana Anak",
    size_guide_id: "sg-bottoms-kids",
    name: "Legging Flare Rib Blush",
    slug: "legging-flare-rib-blush",
    description:
      "Sisa stok batch awal legging rajut rib flare bernuansa dusty blush yang manis dan lentur untuk aktivitas harian si kecil.",
    image_url: "/images/cat-pants-girls.png",
    gallery_urls: ["/images/cat-pants-girls.png"],
    vipOffsetHours: null,
    publicOffsetHours: null,
    tag: "CLEARANCE",
    is_featured_drop: false,
    is_bestseller: false,
    is_clearance: true,
    priceRegular: 89_000,
    priceVip: 75_000,
    weightGrams: 190,
    colors: [
      { name: "Soft Rose", hex: "#DAB4BA" },
      { name: "Sand", hex: "#DFD3C3" },
    ],
    sizes: [
      { label: "4T", stock: 4 },
      { label: "6T", stock: 3 },
      { label: "8T", stock: 0 },
    ],
  },
  {
    id: "prd-10",
    category_id: "cat-atasan",
    category_name: "Atasan & Tunik",
    size_guide_id: "sg-tops-kids",
    name: "Tunik Smock Ruffle Blush",
    slug: "tunik-smock-ruffle-blush",
    description:
      "Edisi terbatas tunik smock dengan aksen ruffle bahu lebar. Saat ini seluruh ukuran sudah terjual habis — pantau rilis ulang berikutnya.",
    image_url: "/images/cat-tunik.png",
    gallery_urls: ["/images/cat-tunik.png", "/images/hero-editorial.png"],
    vipOffsetHours: null,
    publicOffsetHours: null,
    tag: "CLEARANCE",
    is_featured_drop: false,
    is_bestseller: false,
    is_clearance: true,
    priceRegular: 199_000,
    priceVip: 175_000,
    weightGrams: 290,
    colors: [
      { name: "Dusty Pink", hex: "#DCABB1" },
    ],
    sizes: [
      { label: "2T", stock: 0 },
      { label: "4T", stock: 0 },
      { label: "6T", stock: 0 },
    ],
  },
];

// Anchored lazily once per module load so timestamps remain stable during session
const MOCK_BASE_TIME_MS = Date.now();
const MOCK_STOCK_OVERRIDES_KEY = "kofu.mock.stock.v1";
const MOCK_SETTINGS_KEY = "kofu.mock.settings.v1";
const MOCK_BANNERS_KEY = "kofu.mock.banners.v1";
const MOCK_CATEGORIES_KEY = "kofu.mock.categories.v1";
const MOCK_SIZE_GUIDES_KEY = "kofu.mock.sizeGuides.v1";
const MOCK_FAQS_KEY = "kofu.mock.faqs.v1";
const MOCK_VOUCHERS_KEY = "kofu.mock.vouchers.v1";
const MOCK_CUSTOM_PRODUCTS_KEY = "kofu.mock.products.v1";
const MOCK_AUDIT_LOGS_KEY = "kofu.mock.auditLogs.v1";
export const STOREFRONT_CHANGE_EVENT = "kofu:storefront-change";

export function emitStorefrontChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STOREFRONT_CHANGE_EVENT));
  }
}

export function subscribeStorefrontChange(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const onStorage = (event: StorageEvent) => {
    if (
      event.key === MOCK_SETTINGS_KEY ||
      event.key === MOCK_BANNERS_KEY ||
      event.key === MOCK_CATEGORIES_KEY ||
      event.key === MOCK_SIZE_GUIDES_KEY ||
      event.key === MOCK_FAQS_KEY ||
      event.key === MOCK_VOUCHERS_KEY ||
      event.key === MOCK_CUSTOM_PRODUCTS_KEY ||
      event.key === MOCK_STOCK_OVERRIDES_KEY
    ) {
      callback();
    }
  };
  window.addEventListener(STOREFRONT_CHANGE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(STOREFRONT_CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

function readJsonArray<S extends z.ZodTypeAny>(
  key: string,
  schema: S,
  fallback: z.output<S>[],
): z.output<S>[] {
  if (typeof window === "undefined") return [...fallback];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [...fallback];
    const parsed = z.array(schema).safeParse(JSON.parse(raw));
    return parsed.success ? (parsed.data as z.output<S>[]) : [...fallback];
  } catch {
    return [...fallback];
  }
}

function writeJsonValue(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues
  }
}

export function readMockSettings(): AppSettings {
  if (typeof window === "undefined") return { ...MOCK_SETTINGS };
  try {
    const raw = window.localStorage.getItem(MOCK_SETTINGS_KEY);
    if (!raw) return { ...MOCK_SETTINGS };
    const parsed = AppSettingsSchema.safeParse({
      ...MOCK_SETTINGS,
      ...(JSON.parse(raw) as object),
    });
    return parsed.success ? parsed.data : { ...MOCK_SETTINGS };
  } catch {
    return { ...MOCK_SETTINGS };
  }
}

export function writeMockSettings(settings: AppSettings): void {
  writeJsonValue(MOCK_SETTINGS_KEY, settings);
  emitStorefrontChange();
}

export function readMockBanners(): Banner[] {
  return readJsonArray(MOCK_BANNERS_KEY, BannerSchema, MOCK_HERO_BANNERS).sort(
    (a, b) => a.sort_order - b.sort_order,
  );
}

export function writeMockBanners(banners: Banner[]): void {
  writeJsonValue(MOCK_BANNERS_KEY, banners);
  emitStorefrontChange();
}

export function readMockCategories(): Category[] {
  return readJsonArray(
    MOCK_CATEGORIES_KEY,
    CategorySchema,
    MOCK_CATEGORIES,
  ).sort((a, b) => a.sort_order - b.sort_order);
}

export function writeMockCategories(categories: Category[]): void {
  writeJsonValue(MOCK_CATEGORIES_KEY, categories);
  emitStorefrontChange();
}

export function readMockSizeGuides(): SizeGuide[] {
  return readJsonArray(MOCK_SIZE_GUIDES_KEY, SizeGuideSchema, MOCK_SIZE_GUIDES);
}

export function writeMockSizeGuides(guides: SizeGuide[]): void {
  writeJsonValue(MOCK_SIZE_GUIDES_KEY, guides);
  emitStorefrontChange();
}

export function readMockFaqs(): FaqItem[] {
  return readJsonArray(MOCK_FAQS_KEY, FaqItemSchema, MOCK_FAQS).sort(
    (a, b) => a.sort_order - b.sort_order,
  );
}

export function writeMockFaqs(faqs: FaqItem[]): void {
  writeJsonValue(MOCK_FAQS_KEY, faqs);
  emitStorefrontChange();
}

export function readMockAuditLogs(): AuditLogItem[] {
  const seeds: AuditLogItem[] = [
    {
      id: "aud-seed-1",
      actor_name: "Admin Kofu",
      actor_username: "admin_kofu",
      action: "SHIP_ORDER",
      entity_type: "ORDER",
      entity_id: "#KFU-2026-0046",
      summary: "Mengubah status menjadi Dikirim (JNE REG · JP202604681920).",
      reason: null,
      created_at: new Date(MOCK_BASE_TIME_MS - DAY_MS).toISOString(),
    },
    {
      id: "aud-seed-2",
      actor_name: "Admin Kofu",
      actor_username: "admin_kofu",
      action: "CREATE_VOUCHER",
      entity_type: "VOUCHER",
      entity_id: "VIP25",
      summary: "Membuat voucher khusus Member VIP potongan Rp 25.000.",
      reason: "Promo awal bulan koleksi musim baru",
      created_at: new Date(MOCK_BASE_TIME_MS - 2 * DAY_MS).toISOString(),
    },
    {
      id: "aud-seed-3",
      actor_name: "Admin Kofu",
      actor_username: "admin_kofu",
      action: "UPDATE_SETTINGS",
      entity_type: "SETTINGS",
      entity_id: "vip_threshold_amount",
      summary: "Menetapkan ambang EXP Member VIP sebesar Rp 2.500.000.",
      reason: "Kalibrasi target program loyalitas tahunan",
      created_at: new Date(MOCK_BASE_TIME_MS - 5 * DAY_MS).toISOString(),
    },
    {
      id: "aud-seed-4",
      actor_name: "Admin Kofu",
      actor_username: "admin_kofu",
      action: "UPDATE_FAQ",
      entity_type: "CMS",
      entity_id: "faq-1",
      summary: "Memperbarui penjelasan cara naik tingkat Member VIP di halaman FAQ.",
      reason: null,
      created_at: new Date(MOCK_BASE_TIME_MS - 7 * DAY_MS).toISOString(),
    },
  ];
  return readJsonArray(MOCK_AUDIT_LOGS_KEY, AuditLogItemSchema, seeds).sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
}

export function appendMockAuditLog(entry: {
  actor_name: string;
  actor_username: string;
  action: string;
  entity_type: AuditEntityType;
  entity_id: string;
  summary: string;
  reason?: string | null;
}): AuditLogItem {
  const existing = readMockAuditLogs();
  const created: AuditLogItem = {
    id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    actor_name: entry.actor_name,
    actor_username: entry.actor_username,
    action: entry.action,
    entity_type: entry.entity_type,
    entity_id: entry.entity_id,
    summary: entry.summary,
    reason: entry.reason?.trim() || null,
    created_at: new Date().toISOString(),
  };
  writeJsonValue(MOCK_AUDIT_LOGS_KEY, [created, ...existing].slice(0, 200));
  return created;
}

export function readMockStockOverrides(): Record<string, number> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(MOCK_STOCK_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== "object" || parsed === null) return {};
    const map: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === "number" && Number.isFinite(val) && val >= 0) {
        map[key] = Math.floor(val);
      }
    }
    return map;
  } catch {
    return {};
  }
}

export function writeMockStockOverrides(overrides: Record<string, number>): void {
  writeJsonValue(MOCK_STOCK_OVERRIDES_KEY, overrides);
  emitStorefrontChange();
}

export function adjustMockVariantStock(
  deltas: Array<{ variant_id: string; delta: number }>,
): void {
  if (typeof window === "undefined") return;
  const currentProducts = buildMockProducts(Date.now(), { includeInactive: true });
  const overrides = readMockStockOverrides();

  for (const { variant_id, delta } of deltas) {
    let baseStock: number | null = null;
    for (const product of currentProducts) {
      const found = product.variants.find((v) => v.id === variant_id);
      if (found) {
        baseStock = found.stock_qty;
        break;
      }
    }
    if (baseStock === null) continue;
    overrides[variant_id] = Math.max(0, baseStock + delta);
  }

  writeMockStockOverrides(overrides);
}

export function readMockStoredProducts(): Product[] {
  return readJsonArray(MOCK_CUSTOM_PRODUCTS_KEY, ProductSchema, []);
}

export function writeMockStoredProducts(products: Product[]): void {
  writeJsonValue(MOCK_CUSTOM_PRODUCTS_KEY, products);
  emitStorefrontChange();
}

export function getMockServerTimeIso(): string {
  return new Date().toISOString();
}

function buildSeededProducts(referenceNowMs: number): Product[] {
  return RAW_PRODUCT_SEEDS.map((seed) => {
    const vipReleaseAt =
      seed.vipOffsetHours !== null
        ? new Date(MOCK_BASE_TIME_MS + seed.vipOffsetHours * HOUR_MS).toISOString()
        : null;
    const publicReleaseAt =
      seed.publicOffsetHours !== null
        ? new Date(MOCK_BASE_TIME_MS + seed.publicOffsetHours * HOUR_MS).toISOString()
        : null;

    const releasePhase = resolveReleasePhase(
      vipReleaseAt,
      publicReleaseAt,
      referenceNowMs,
    );

    const variants = seed.colors.flatMap((color, cIdx) =>
      seed.sizes.map((size, sIdx) => ({
        id: `${seed.id}-v-${cIdx}-${sIdx}`,
        sku: `KFU-${seed.id.replace("prd-", "")}-${color.name
          .slice(0, 3)
          .toUpperCase()}-${size.label}`,
        color_name: color.name,
        color_hex: color.hex,
        size_label: size.label,
        weight_grams: seed.weightGrams,
        price_regular: seed.priceRegular,
        price_vip: seed.priceVip,
        stock_qty: size.stock,
        is_active: true,
      })),
    );

    const defaultAlts = [
      "Tampak Depan — Siluet & Potongan",
      "Detail Bahan & Tekstur Kain",
      "Inspirasi Padu Padan Koleksi",
    ];
    return {
      id: seed.id,
      category_id: seed.category_id,
      category_name: seed.category_name,
      size_guide_id: seed.size_guide_id,
      name: seed.name,
      slug: seed.slug,
      description: seed.description,
      image_url: seed.image_url,
      gallery_urls: seed.gallery_urls,
      images: seed.gallery_urls.map((url, idx) => ({
        id: `${seed.id}-img-${idx}`,
        image_url: url,
        alt_text: defaultAlts[idx] ?? `Detail Foto ${idx + 1}`,
        sort_order: idx,
        is_primary: idx === 0,
      })),
      colors: seed.colors,
      vip_release_at: vipReleaseAt,
      public_release_at: publicReleaseAt,
      release_phase: releasePhase,
      tag: seed.tag,
      is_featured_drop: seed.is_featured_drop,
      is_bestseller: seed.is_bestseller,
      is_clearance: seed.is_clearance,
      is_active: true,
      variants,
    };
  });
}

export function buildMockProducts(
  referenceNowMs = Date.now(),
  options: { includeInactive?: boolean } = {},
): Product[] {
  const stored = readMockStoredProducts();
  const baseList =
    stored.length > 0 ? stored : buildSeededProducts(referenceNowMs);
  const stockOverrides = readMockStockOverrides();

  const merged = baseList.map((product) => {
    const releasePhase = resolveReleasePhase(
      product.vip_release_at,
      product.public_release_at,
      referenceNowMs,
    );
    const variants = product.variants.map((variant) => {
      const override = stockOverrides[variant.id];
      return {
        ...variant,
        stock_qty: typeof override === "number" ? override : variant.stock_qty,
      };
    });
    return {
      ...product,
      release_phase: releasePhase,
      variants,
    };
  });

  if (options.includeInactive) {
    return merged;
  }
  return merged.filter((product) => product.is_active);
}

function buildSeededVouchers(): Voucher[] {
  const startIso = new Date(MOCK_BASE_TIME_MS - DAY_MS).toISOString();
  const endIso = new Date(MOCK_BASE_TIME_MS + 14 * DAY_MS).toISOString();
  const expiredStartIso = new Date(MOCK_BASE_TIME_MS - 30 * DAY_MS).toISOString();
  const expiredEndIso = new Date(MOCK_BASE_TIME_MS - 2 * DAY_MS).toISOString();
  return [
    {
      id: "vch-kofu10",
      code: "KOFU10",
      title: "Diskon 10% Semua Member",
      description: "Berlaku untuk minimum belanja Rp 200.000 (maks. Rp 30.000).",
      discount_type: "PERCENTAGE",
      discount_value: 10,
      max_discount: 30_000,
      min_order_amount: 200_000,
      target_tier: "ALL_MEMBERS",
      starts_at: startIso,
      ends_at: endIso,
      is_active: true,
    },
    {
      id: "vch-vip25",
      code: "VIP25",
      title: "Potongan Rp 25.000 Khusus VIP",
      description: "Khusus Member VIP untuk minimum belanja Rp 180.000.",
      discount_type: "FIXED",
      discount_value: 25_000,
      max_discount: null,
      min_order_amount: 180_000,
      target_tier: "VIP_ONLY",
      starts_at: startIso,
      ends_at: endIso,
      is_active: true,
    },
    {
      id: "vch-desember5",
      code: "DESEMBER5",
      title: "Promo Desember Rp 15.000",
      description: "Masa berlaku voucher telah berakhir.",
      discount_type: "FIXED",
      discount_value: 15_000,
      max_discount: null,
      min_order_amount: 100_000,
      target_tier: "ALL_MEMBERS",
      starts_at: expiredStartIso,
      ends_at: expiredEndIso,
      is_active: true,
    },
  ];
}

export function buildMockVouchers(): Voucher[] {
  return readJsonArray(MOCK_VOUCHERS_KEY, VoucherSchema, buildSeededVouchers());
}

export function writeMockVouchersStore(vouchers: Voucher[]): void {
  writeJsonValue(MOCK_VOUCHERS_KEY, vouchers);
  emitStorefrontChange();
}

export function getTotalProductStock(product: Product): number {
  const total = product.variants.reduce((sum, variant) => sum + variant.stock_qty, 0);
  return total;
}

export interface MockNotificationSeed {
  id: string;
  role: UserRole;
  type: "ORDER" | "VIP_UPGRADE" | "DROP";
  title: string;
  body: string;
  href: string;
  is_read: boolean;
  offsetHours: number;
}

export const MOCK_NOTIFICATION_SEEDS: MockNotificationSeed[] = [
  {
    id: "ntf-vip-1",
    role: "MEMBER_VIP",
    type: "VIP_UPGRADE",
    title: "Selamat, Akun Anda Resmi Menjadi Member VIP",
    body: "Total belanja selesai Anda telah mencapai Rp 2.500.000. Nikmati harga khusus VIP dan akses awal 12 jam lebih cepat di setiap rilis baru.",
    href: "/catalog?release_phase=VIP_EARLY_ACCESS",
    is_read: false,
    offsetHours: -1,
  },
  {
    id: "ntf-vip-2",
    role: "MEMBER_VIP",
    type: "DROP",
    title: "Akses Awal VIP Telah Dibuka",
    body: "Kemeja Ruffle Muslin Nara dan Cardigan Rajut Rosewood Hana sudah bisa Anda checkout lebih dulu sebelum rilis umum.",
    href: "/products/kemeja-ruffle-muslin-nara",
    is_read: false,
    offsetHours: -2,
  },
  {
    id: "ntf-vip-3",
    role: "MEMBER_VIP",
    type: "ORDER",
    title: "Pesanan #KFU-2026-0041 Selesai",
    body: "Terima kasih telah berbelanja di Kofu. Akumulasi belanja dari pesanan ini sudah tercatat pada akun Anda.",
    href: "/orders/ord-vip-completed",
    is_read: true,
    offsetHours: -28,
  },
  {
    id: "ntf-mem-1",
    role: "MEMBER",
    type: "ORDER",
    title: "Pesanan #KFU-2026-0048 Sedang Dikirim",
    body: "Paket Anda telah diserahkan ke kurir. Pantau status pengiriman secara berkala dari halaman Pesanan.",
    href: "/orders/ord-mem-shipped",
    is_read: false,
    offsetHours: -3,
  },
  {
    id: "ntf-mem-2",
    role: "MEMBER",
    type: "DROP",
    title: "Akses Awal VIP Sedang Berlangsung",
    body: "Rilis umum Kemeja Ruffle Muslin Nara akan segera dibuka dalam beberapa jam. Kumpulkan belanja untuk membuka akses awal Member VIP.",
    href: "/products/kemeja-ruffle-muslin-nara",
    is_read: false,
    offsetHours: -5,
  },
  {
    id: "ntf-mem-3",
    role: "MEMBER",
    type: "ORDER",
    title: "Pembayaran Pesanan #KFU-2026-0048 Diterima",
    body: "Pembayaran berhasil diverifikasi dan pesanan Anda langsung kami siapkan.",
    href: "/orders/ord-mem-shipped",
    is_read: true,
    offsetHours: -18,
  },
];

export function buildMockNotifications(role: UserRole) {
  return MOCK_NOTIFICATION_SEEDS.filter((item) => item.role === role).map(
    (item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      body: item.body,
      href: item.href,
      is_read: item.is_read,
      created_at: new Date(
        MOCK_BASE_TIME_MS + item.offsetHours * HOUR_MS,
      ).toISOString(),
    }),
  );
}

export function isProductPurchasableForRole(
  product: Product,
  role: UserRole,
): { allowed: boolean; reason?: "OUT_OF_STOCK" | "COMING_SOON" | "VIP_ONLY" | "ADMIN_BLOCKED" } {
  if (role === "ADMIN") {
    return { allowed: false, reason: "ADMIN_BLOCKED" };
  }
  if (getTotalProductStock(product) <= 0) {
    return { allowed: false, reason: "OUT_OF_STOCK" };
  }
  if (product.release_phase === "COMING_SOON") {
    return { allowed: false, reason: "COMING_SOON" };
  }
  if (product.release_phase === "VIP_EARLY_ACCESS" && role !== "MEMBER_VIP") {
    return { allowed: false, reason: "VIP_ONLY" };
  }
  return { allowed: true };
}

export function buildMockOrders(): OrderDetail[] {
  const iso = (offsetMs: number) =>
    new Date(MOCK_BASE_TIME_MS + offsetMs).toISOString();

  const vipHome = {
    label: "Rumah Utama",
    recipient_name: "Rina Wijaya",
    phone: "6281234567890",
    province_name: "DKI Jakarta",
    city_name: "Jakarta Selatan",
    district_name: "Kebayoran Baru",
    postal_code: "12110",
    address_detail: "Jl. Senopati Raya No. 24, RT 04 / RW 02, Kel. Selong",
  };

  const memHome = {
    label: "Rumah Utama",
    recipient_name: "Sari Wulandari",
    phone: "6281298765432",
    province_name: "Banten",
    city_name: "Tangerang Selatan",
    district_name: "Pondok Aren",
    postal_code: "15224",
    address_detail: "Cluster Bintaro Jaya Sektor 9 Blok B3 No. 14",
  };

  const autoCompleteOffset =
    (MOCK_SETTINGS.default_estimated_delivery_days * DAY_MS) +
    (MOCK_SETTINGS.auto_complete_grace_hours * HOUR_MS);

  return [
    // ==================== BUNDA RINA (MEMBER_VIP) ====================
    {
      id: "ord-vip-pending",
      order_number: "#KFU-2026-0052",
      user_id: "usr-vip-01",
      status: "PENDING_PAYMENT",
      applied_tier: "MEMBER_VIP",
      subtotal: 284_000,
      discount_amount: 25_000,
      shipping_cost: 12_000,
      grand_total: 271_000,
      exp_eligible_amount: 259_000,
      voucher_code_snapshot: "VIP25",
      notes: "Mohon dibungkus rapi ya kak, untuk kado ulang tahun.",
      shipping_address: vipHome,
      courier_code: "jne",
      courier_name: "JNE",
      courier_service: "REG",
      tracking_number: null,
      estimated_delivery_days: 3,
      expires_at: iso(45 * 60_000),
      paid_at: null,
      shipped_at: null,
      auto_complete_at: null,
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      version: 1,
      created_at: iso(-15 * 60_000),
      updated_at: iso(-15 * 60_000),
      items: [
        {
          id: "oi-vip-52-1",
          product_id: "prd-01",
          product_slug: "kemeja-ruffle-muslin-nara",
          variant_id: "prd-01-v-0-1",
          product_name_snapshot: "Kemeja Ruffle Muslin Nara",
          sku_snapshot: "KFU-01-DUS-4T",
          color_snapshot: "Dusty Rose",
          color_hex_snapshot: "#D595A2",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-01-ruffle.png",
          unit_price: 129_000,
          qty: 1,
          weight_grams: 180,
          line_total: 129_000,
        },
        {
          id: "oi-vip-52-2",
          product_id: "prd-02",
          product_slug: "cardigan-rajut-rosewood-hana",
          variant_id: "prd-02-v-0-0",
          product_name_snapshot: "Cardigan Rajut Rosewood Hana",
          sku_snapshot: "KFU-02-ROS-4T",
          color_snapshot: "Rosewood",
          color_hex_snapshot: "#9E475C",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-04-cardigan.png",
          unit_price: 155_000,
          qty: 1,
          weight_grams: 240,
          line_total: 155_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "qris",
        method_label: "QRIS",
        bank_name: null,
        va_number: null,
        bill_code: null,
        qris_payload: "00020101021226620014ID.CO.KOFU.WWW011893600918000000520208KFU005252045691530336054062710005802ID5909KOFU KIDS6007JAKARTA6304A1B2",
        amount: 271_000,
        expires_at: iso(45 * 60_000),
        paid_at: null,
      },
    },
    {
      id: "ord-vip-processed",
      order_number: "#KFU-2026-0049",
      user_id: "usr-vip-01",
      status: "PROCESSED",
      applied_tier: "MEMBER_VIP",
      subtotal: 230_000,
      discount_amount: 0,
      shipping_cost: 14_000,
      grand_total: 244_000,
      exp_eligible_amount: 230_000,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: vipHome,
      courier_code: "sicepat",
      courier_name: "SiCepat",
      courier_service: "REG",
      tracking_number: null,
      estimated_delivery_days: 3,
      expires_at: iso(-20 * HOUR_MS),
      paid_at: iso(-20 * HOUR_MS - 15 * 60_000),
      shipped_at: null,
      auto_complete_at: null,
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      version: 2,
      created_at: iso(-21 * HOUR_MS),
      updated_at: iso(-12 * HOUR_MS),
      items: [
        {
          id: "oi-vip-49-1",
          product_id: "prd-05",
          product_slug: "celana-baggy-yuka-sand",
          variant_id: "prd-05-v-0-1",
          product_name_snapshot: "Celana Baggy Yuka Sand",
          sku_snapshot: "KFU-05-WAR-4T",
          color_snapshot: "Warm Khaki",
          color_hex_snapshot: "#CEB599",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-baggy-yuka.png",
          unit_price: 115_000,
          qty: 2,
          weight_grams: 220,
          line_total: 230_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "bca_va",
        method_label: "BCA Virtual Account",
        bank_name: "BCA",
        va_number: "3901081234560049",
        bill_code: null,
        qris_payload: null,
        amount: 244_000,
        expires_at: iso(-20 * HOUR_MS),
        paid_at: iso(-20 * HOUR_MS - 15 * 60_000),
      },
    },
    {
      id: "ord-vip-shipped",
      order_number: "#KFU-2026-0046",
      user_id: "usr-vip-01",
      status: "SHIPPED",
      applied_tier: "MEMBER_VIP",
      subtotal: 184_000,
      discount_amount: 0,
      shipping_cost: 12_000,
      grand_total: 196_000,
      exp_eligible_amount: 184_000,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: vipHome,
      courier_code: "jne",
      courier_name: "JNE",
      courier_service: "REG",
      tracking_number: "JP202604681920",
      estimated_delivery_days: 3,
      expires_at: iso(-40 * HOUR_MS),
      paid_at: iso(-40 * HOUR_MS - 30 * 60_000),
      shipped_at: iso(-1 * DAY_MS),
      auto_complete_at: iso(-1 * DAY_MS + autoCompleteOffset),
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      version: 3,
      created_at: iso(-41 * HOUR_MS),
      updated_at: iso(-1 * DAY_MS),
      items: [
        {
          id: "oi-vip-46-1",
          product_id: "prd-06",
          product_slug: "legging-flare-rib-rose",
          variant_id: "prd-06-v-0-1",
          product_name_snapshot: "Legging Flare Rib Rose",
          sku_snapshot: "KFU-06-DUS-4T",
          color_snapshot: "Dusty Rose",
          color_hex_snapshot: "#D6A8AF",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-01-legging-flare.png",
          unit_price: 92_000,
          qty: 1,
          weight_grams: 160,
          line_total: 92_000,
        },
        {
          id: "oi-vip-46-2",
          product_id: "prd-07",
          product_slug: "legging-flare-rib-oat",
          variant_id: "prd-07-v-0-1",
          product_name_snapshot: "Legging Flare Rib Oat",
          sku_snapshot: "KFU-07-OAT-4T",
          color_snapshot: "Oatmeal",
          color_hex_snapshot: "#E5DDD0",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-flare.png",
          unit_price: 92_000,
          qty: 1,
          weight_grams: 160,
          line_total: 92_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "bni_va",
        method_label: "BNI Virtual Account",
        bank_name: "BNI",
        va_number: "9881081234560046",
        bill_code: null,
        qris_payload: null,
        amount: 196_000,
        expires_at: iso(-40 * HOUR_MS),
        paid_at: iso(-40 * HOUR_MS - 30 * 60_000),
      },
    },
    {
      id: "ord-vip-completed",
      order_number: "#KFU-2026-0041",
      user_id: "usr-vip-01",
      status: "COMPLETED",
      applied_tier: "MEMBER_VIP",
      subtotal: 240_000,
      discount_amount: 24_000,
      shipping_cost: 12_000,
      grand_total: 228_000,
      exp_eligible_amount: 216_000,
      voucher_code_snapshot: "KOFU10",
      notes: null,
      shipping_address: vipHome,
      courier_code: "jnt",
      courier_name: "J&T",
      courier_service: "EZ",
      tracking_number: "JT0084102218",
      estimated_delivery_days: 3,
      expires_at: iso(-6 * DAY_MS),
      paid_at: iso(-6 * DAY_MS - 40 * 60_000),
      shipped_at: iso(-5 * DAY_MS),
      auto_complete_at: iso(-5 * DAY_MS + autoCompleteOffset),
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: iso(-28 * HOUR_MS),
      cancelled_at: null,
      cancel_reason: null,
      version: 4,
      created_at: iso(-6 * DAY_MS - HOUR_MS),
      updated_at: iso(-28 * HOUR_MS),
      items: [
        {
          id: "oi-vip-41-1",
          product_id: "prd-08",
          product_slug: "dress-tunik-floral-sage",
          variant_id: "prd-08-v-0-1",
          product_name_snapshot: "Dress Tunik Floral Sage",
          sku_snapshot: "KFU-08-BLU-4T",
          color_snapshot: "Blush Cream",
          color_hex_snapshot: "#EAD4D1",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-03-tunic.png",
          unit_price: 85_000,
          qty: 1,
          weight_grams: 175,
          line_total: 85_000,
        },
        {
          id: "oi-vip-41-2",
          product_id: "prd-02",
          product_slug: "cardigan-rajut-rosewood-hana",
          variant_id: "prd-02-v-0-1",
          product_name_snapshot: "Cardigan Rajut Rosewood Hana",
          sku_snapshot: "KFU-02-ROS-6T",
          color_snapshot: "Rosewood",
          color_hex_snapshot: "#9E475C",
          size_snapshot: "6T",
          image_url_snapshot: "/images/prod-04-cardigan.png",
          unit_price: 155_000,
          qty: 1,
          weight_grams: 240,
          line_total: 155_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "qris",
        method_label: "QRIS",
        bank_name: null,
        va_number: null,
        bill_code: null,
        qris_payload: "00020101021226620014ID.CO.KOFU.WWW011893600918000000410208KFU00416304C9D1",
        amount: 228_000,
        expires_at: iso(-6 * DAY_MS),
        paid_at: iso(-6 * DAY_MS - 40 * 60_000),
      },
    },
    {
      id: "ord-vip-expired",
      order_number: "#KFU-2026-0034",
      user_id: "usr-vip-01",
      status: "EXPIRED",
      applied_tier: "MEMBER_VIP",
      subtotal: 290_000,
      discount_amount: 0,
      shipping_cost: 12_000,
      grand_total: 302_000,
      exp_eligible_amount: 0,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: vipHome,
      courier_code: "jne",
      courier_name: "JNE",
      courier_service: "REG",
      tracking_number: null,
      estimated_delivery_days: 3,
      expires_at: iso(-8 * DAY_MS),
      paid_at: null,
      shipped_at: null,
      auto_complete_at: null,
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: "Batas waktu pembayaran berakhir otomatis.",
      version: 2,
      created_at: iso(-8 * DAY_MS - HOUR_MS),
      updated_at: iso(-8 * DAY_MS),
      items: [
        {
          id: "oi-vip-34-1",
          product_id: "prd-05",
          product_slug: "celana-baggy-yuka-sand",
          variant_id: "prd-05-v-0-1",
          product_name_snapshot: "Celana Baggy Yuka Sand",
          sku_snapshot: "KFU-05-WAR-4T",
          color_snapshot: "Warm Khaki",
          color_hex_snapshot: "#CEB599",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-baggy-yuka.png",
          unit_price: 115_000,
          qty: 1,
          weight_grams: 220,
          line_total: 115_000,
        },
        {
          id: "oi-vip-34-2",
          product_id: "prd-10",
          product_slug: "tunik-smock-ruffle-blush",
          variant_id: "prd-10-v-0-0",
          product_name_snapshot: "Tunik Smock Ruffle Blush",
          sku_snapshot: "KFU-10-DUS-2T",
          color_snapshot: "Dusty Pink",
          color_hex_snapshot: "#DCABB1",
          size_snapshot: "2T",
          image_url_snapshot: "/images/cat-tunik.png",
          unit_price: 175_000,
          qty: 1,
          weight_grams: 290,
          line_total: 175_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "bri_va",
        method_label: "BRI Virtual Account",
        bank_name: "BRI",
        va_number: "2621581234560034",
        bill_code: null,
        qris_payload: null,
        amount: 302_000,
        expires_at: iso(-8 * DAY_MS),
        paid_at: null,
      },
    },

    // ==================== IBU SARI (MEMBER — EXP 1.450.000 / 2.500.000) ====================
    {
      id: "ord-mem-pending",
      order_number: "#KFU-2026-0051",
      user_id: "usr-member-01",
      status: "PENDING_PAYMENT",
      applied_tier: "MEMBER",
      subtotal: 244_000,
      discount_amount: 24_400,
      shipping_cost: 12_000,
      grand_total: 231_600,
      exp_eligible_amount: 219_600,
      voucher_code_snapshot: "KOFU10",
      notes: "Tolong titip di satpam jika belum ada orang di rumah.",
      shipping_address: memHome,
      courier_code: "jnt",
      courier_name: "J&T",
      courier_service: "EZ",
      tracking_number: null,
      estimated_delivery_days: 3,
      expires_at: iso(52 * 60_000),
      paid_at: null,
      shipped_at: null,
      auto_complete_at: null,
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      version: 1,
      created_at: iso(-8 * 60_000),
      updated_at: iso(-8 * 60_000),
      items: [
        {
          id: "oi-mem-51-1",
          product_id: "prd-05",
          product_slug: "celana-baggy-yuka-sand",
          variant_id: "prd-05-v-0-1",
          product_name_snapshot: "Celana Baggy Yuka Sand",
          sku_snapshot: "KFU-05-WAR-4T",
          color_snapshot: "Warm Khaki",
          color_hex_snapshot: "#CEB599",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-baggy-yuka.png",
          unit_price: 135_000,
          qty: 1,
          weight_grams: 220,
          line_total: 135_000,
        },
        {
          id: "oi-mem-51-2",
          product_id: "prd-06",
          product_slug: "legging-flare-rib-rose",
          variant_id: "prd-06-v-0-1",
          product_name_snapshot: "Legging Flare Rib Rose",
          sku_snapshot: "KFU-06-DUS-4T",
          color_snapshot: "Dusty Rose",
          color_hex_snapshot: "#D6A8AF",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-01-legging-flare.png",
          unit_price: 109_000,
          qty: 1,
          weight_grams: 160,
          line_total: 109_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "bca_va",
        method_label: "BCA Virtual Account",
        bank_name: "BCA",
        va_number: "3901081298760051",
        bill_code: null,
        qris_payload: null,
        amount: 231_600,
        expires_at: iso(52 * 60_000),
        paid_at: null,
      },
    },
    {
      id: "ord-mem-shipped",
      order_number: "#KFU-2026-0048",
      user_id: "usr-member-01",
      status: "SHIPPED",
      applied_tier: "MEMBER",
      // 1.450.000 + 1.085.000 = 2.535.000 -> auto-upgrade MEMBER -> MEMBER_VIP saat diterima
      subtotal: 1_085_000,
      discount_amount: 0,
      shipping_cost: 16_000,
      grand_total: 1_101_000,
      exp_eligible_amount: 1_085_000,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: memHome,
      courier_code: "jnt",
      courier_name: "J&T",
      courier_service: "EZ",
      tracking_number: "JT0084921734",
      estimated_delivery_days: 3,
      expires_at: iso(-3 * DAY_MS),
      paid_at: iso(-3 * DAY_MS - 35 * 60_000),
      shipped_at: iso(-2 * DAY_MS),
      auto_complete_at: iso(-2 * DAY_MS + autoCompleteOffset),
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      version: 3,
      created_at: iso(-3 * DAY_MS - HOUR_MS),
      updated_at: iso(-2 * DAY_MS),
      items: [
        {
          id: "oi-mem-48-1",
          product_id: "prd-05",
          product_slug: "celana-baggy-yuka-sand",
          variant_id: "prd-05-v-0-1",
          product_name_snapshot: "Celana Baggy Yuka Sand",
          sku_snapshot: "KFU-05-WAR-4T",
          color_snapshot: "Warm Khaki",
          color_hex_snapshot: "#CEB599",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-baggy-yuka.png",
          unit_price: 135_000,
          qty: 4,
          weight_grams: 220,
          line_total: 540_000,
        },
        {
          id: "oi-mem-48-2",
          product_id: "prd-07",
          product_slug: "legging-flare-rib-oat",
          variant_id: "prd-07-v-0-1",
          product_name_snapshot: "Legging Flare Rib Oat",
          sku_snapshot: "KFU-07-OAT-4T",
          color_snapshot: "Oatmeal",
          color_hex_snapshot: "#E5DDD0",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-flare.png",
          unit_price: 109_000,
          qty: 5,
          weight_grams: 160,
          line_total: 545_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "qris",
        method_label: "QRIS",
        bank_name: null,
        va_number: null,
        bill_code: null,
        qris_payload: "00020101021226620014ID.CO.KOFU.WWW011893600918000000480208KFU00486304F2A8",
        amount: 1_101_000,
        expires_at: iso(-3 * DAY_MS),
        paid_at: iso(-3 * DAY_MS - 35 * 60_000),
      },
    },
    {
      id: "ord-mem-processed",
      order_number: "#KFU-2026-0044",
      user_id: "usr-member-01",
      status: "PROCESSED",
      applied_tier: "MEMBER",
      subtotal: 198_000,
      discount_amount: 0,
      shipping_cost: 11_000,
      grand_total: 209_000,
      exp_eligible_amount: 198_000,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: memHome,
      courier_code: "sicepat",
      courier_name: "SiCepat",
      courier_service: "REG",
      tracking_number: null,
      estimated_delivery_days: 3,
      expires_at: iso(-16 * HOUR_MS),
      paid_at: iso(-16 * HOUR_MS - 20 * 60_000),
      shipped_at: null,
      auto_complete_at: null,
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: null,
      cancel_reason: null,
      version: 2,
      created_at: iso(-17 * HOUR_MS),
      updated_at: iso(-9 * HOUR_MS),
      items: [
        {
          id: "oi-mem-44-1",
          product_id: "prd-08",
          product_slug: "dress-tunik-floral-sage",
          variant_id: "prd-08-v-0-1",
          product_name_snapshot: "Dress Tunik Floral Sage",
          sku_snapshot: "KFU-08-BLU-4T",
          color_snapshot: "Blush Cream",
          color_hex_snapshot: "#EAD4D1",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-03-tunic.png",
          unit_price: 99_000,
          qty: 2,
          weight_grams: 175,
          line_total: 198_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "mandiri_bill",
        method_label: "Mandiri Bill",
        bank_name: "Mandiri",
        va_number: "889081298760044",
        bill_code: "70012",
        qris_payload: null,
        amount: 209_000,
        expires_at: iso(-16 * HOUR_MS),
        paid_at: iso(-16 * HOUR_MS - 20 * 60_000),
      },
    },
    {
      id: "ord-mem-completed",
      order_number: "#KFU-2026-0039",
      user_id: "usr-member-01",
      status: "COMPLETED",
      applied_tier: "MEMBER",
      subtotal: 218_000,
      discount_amount: 0,
      shipping_cost: 12_000,
      grand_total: 230_000,
      exp_eligible_amount: 218_000,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: memHome,
      courier_code: "jne",
      courier_name: "JNE",
      courier_service: "REG",
      tracking_number: "JP202603911244",
      estimated_delivery_days: 3,
      expires_at: iso(-10 * DAY_MS),
      paid_at: iso(-10 * DAY_MS - 40 * 60_000),
      shipped_at: iso(-9 * DAY_MS),
      auto_complete_at: iso(-9 * DAY_MS + autoCompleteOffset),
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: iso(-5 * DAY_MS),
      cancelled_at: null,
      cancel_reason: null,
      version: 4,
      created_at: iso(-10 * DAY_MS - HOUR_MS),
      updated_at: iso(-5 * DAY_MS),
      items: [
        {
          id: "oi-mem-39-1",
          product_id: "prd-06",
          product_slug: "legging-flare-rib-rose",
          variant_id: "prd-06-v-0-2",
          product_name_snapshot: "Legging Flare Rib Rose",
          sku_snapshot: "KFU-06-DUS-6T",
          color_snapshot: "Dusty Rose",
          color_hex_snapshot: "#D6A8AF",
          size_snapshot: "6T",
          image_url_snapshot: "/images/prod-01-legging-flare.png",
          unit_price: 109_000,
          qty: 2,
          weight_grams: 160,
          line_total: 218_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "qris",
        method_label: "QRIS",
        bank_name: null,
        va_number: null,
        bill_code: null,
        qris_payload: "00020101021226620014ID.CO.KOFU.WWW011893600918000000390208KFU00396304B7C2",
        amount: 230_000,
        expires_at: iso(-10 * DAY_MS),
        paid_at: iso(-10 * DAY_MS - 40 * 60_000),
      },
    },
    {
      id: "ord-mem-cancelled",
      order_number: "#KFU-2026-0035",
      user_id: "usr-member-01",
      status: "CANCELLED",
      applied_tier: "MEMBER",
      subtotal: 483_000,
      discount_amount: 0,
      shipping_cost: 12_000,
      grand_total: 495_000,
      exp_eligible_amount: 0,
      voucher_code_snapshot: null,
      notes: null,
      shipping_address: memHome,
      courier_code: "jnt",
      courier_name: "J&T",
      courier_service: "EZ",
      tracking_number: null,
      estimated_delivery_days: 3,
      expires_at: iso(-12 * DAY_MS),
      paid_at: null,
      shipped_at: null,
      auto_complete_at: null,
      is_auto_complete_held: false,
      hold_reason: null,
      completed_at: null,
      cancelled_at: iso(-12 * DAY_MS - 20 * 60_000),
      cancel_reason: "Ingin mengganti ukuran dan alamat pengiriman.",
      version: 2,
      created_at: iso(-12 * DAY_MS - HOUR_MS),
      updated_at: iso(-12 * DAY_MS - 20 * 60_000),
      items: [
        {
          id: "oi-mem-35-1",
          product_id: "prd-05",
          product_slug: "celana-baggy-yuka-sand",
          variant_id: "prd-05-v-0-1",
          product_name_snapshot: "Celana Baggy Yuka Sand",
          sku_snapshot: "KFU-05-WAR-4T",
          color_snapshot: "Warm Khaki",
          color_hex_snapshot: "#CEB599",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-02-baggy-yuka.png",
          unit_price: 135_000,
          qty: 1,
          weight_grams: 220,
          line_total: 135_000,
        },
        {
          id: "oi-mem-35-2",
          product_id: "prd-01",
          product_slug: "kemeja-ruffle-muslin-nara",
          variant_id: "prd-01-v-0-1",
          product_name_snapshot: "Kemeja Ruffle Muslin Nara",
          sku_snapshot: "KFU-01-DUS-4T",
          color_snapshot: "Dusty Rose",
          color_hex_snapshot: "#D595A2",
          size_snapshot: "4T",
          image_url_snapshot: "/images/prod-01-ruffle.png",
          unit_price: 149_000,
          qty: 1,
          weight_grams: 180,
          line_total: 149_000,
        },
        {
          id: "oi-mem-35-3",
          product_id: "prd-10",
          product_slug: "tunik-smock-ruffle-blush",
          variant_id: "prd-10-v-0-0",
          product_name_snapshot: "Tunik Smock Ruffle Blush",
          sku_snapshot: "KFU-10-DUS-2T",
          color_snapshot: "Dusty Pink",
          color_hex_snapshot: "#DCABB1",
          size_snapshot: "2T",
          image_url_snapshot: "/images/cat-tunik.png",
          unit_price: 199_000,
          qty: 1,
          weight_grams: 290,
          line_total: 199_000,
        },
      ],
      payment: {
        provider: "midtrans",
        method: "bni_va",
        method_label: "BNI Virtual Account",
        bank_name: "BNI",
        va_number: "9881081298760035",
        bill_code: null,
        qris_payload: null,
        amount: 495_000,
        expires_at: iso(-12 * DAY_MS),
        paid_at: null,
      },
    },
  ];
}
