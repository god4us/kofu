package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"
)

func detUUID(key string) uuid.UUID {
	return uuid.NewSHA1(uuid.NameSpaceOID, []byte("kofu-seed-v1:"+key))
}

func mustJSON(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return b
}

func main() {
	reset := flag.Bool("reset", false, "Hapus seluruh data transaksi/konten non-schema_migrations lalu isi ulang seed bersih")
	flag.Parse()

	_ = godotenv.Load()
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))

	dbURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if dbURL == "" {
		log.Error("DATABASE_URL wajib dikonfigurasi")
		os.Exit(1)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 3 * time.Minute)
	defer cancel()

	pool, err := pgxpool.New(ctx, dbURL)
	if err != nil {
		log.Error("seed_connect_failed", slog.String("error", err.Error()))
		os.Exit(1)
	}
	defer pool.Close()

	if err := runSeed(ctx, pool, *reset); err != nil {
		log.Error("seed_failed", slog.String("error", err.Error()))
		os.Exit(1)
	}
	log.Info("seed_completed_successfully", slog.Bool("reset", *reset))
}

func runSeed(ctx context.Context, pool *pgxpool.Pool, reset bool) error {
	now := time.Now().UTC()
	hour := time.Hour
	day := 24 * hour

	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if reset {
		// Bersihkan seluruh tabel aplikasi non-schema_migrations dalam 1 transaksi atomik.
		if _, err := tx.Exec(ctx, `
			TRUNCATE TABLE
				audit_logs,
				notifications,
				tier_histories,
				idempotency_keys,
				payments,
				order_items,
				orders,
				cart_items,
				carts,
				shipping_rate_cache,
				wa_otps,
				refresh_tokens,
				user_addresses,
				product_images,
				product_variants,
				products,
				size_guides,
				categories,
				vouchers,
				cms_faqs,
				cms_banners,
				app_settings,
				users
			RESTART IDENTITY CASCADE;
		`); err != nil {
			return fmt.Errorf("reset tables: %w", err)
		}
	}

	// 1. App Settings
	settings := map[string]any{
		"vip_threshold_amount":         2_500_000,
		"payment_expire_minutes":       60,
		"default_shipping_etd_days":    3,
		"auto_complete_grace_hours":    48,
		"failed_order_retention_days":  30,
		"warehouse_origin_label":       "Bandung, Jawa Barat (40115)",
		"warehouse_origin_district_id": "327301",
		"cs_wa_number":                 "6281200000000",
		"topbar_announcement":          "Akses Awal Member VIP dibuka 12 jam lebih cepat · Cek ongkir otomatis seluruh Indonesia",
	}
	for k, v := range settings {
		if _, err := tx.Exec(ctx, `
			INSERT INTO app_settings (key, value_json)
			VALUES ($1, $2)
			ON CONFLICT (key) DO NOTHING;
		`, k, mustJSON(v)); err != nil {
			return fmt.Errorf("seed setting %s: %w", k, err)
		}
	}

	// 2. Demo Users (password: Kofu1234)
	pwdHashBytes, err := bcrypt.GenerateFromPassword([]byte("Kofu1234"), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("hash demo password: %w", err)
	}
	pwdHash := string(pwdHashBytes)

	idVip := detUUID("user:bunda_rina")
	idMem := detUUID("user:ibu_sari")
	idAdmin := detUUID("user:admin_kofu")

	users := []struct {
		id       uuid.UUID
		name     string
		username string
		wa       string
		role     string
		spend    int64
		optIn    bool
		avatar   *string
	}{
		{idVip, "Bunda Rina Wijaya", "bunda_rina", "6281234567890", "MEMBER_VIP", 2_850_000, true, strPtr("/images/avatar-bunda-rina.png")},
		{idMem, "Ibu Sari Wulandari", "ibu_sari", "6281298765432", "MEMBER", 1_450_000, true, nil},
		{idAdmin, "Admin Kofu", "admin_kofu", "6281100000001", "ADMIN", 0, false, strPtr("/images/logo-kofu-rose-badge.png")},
	}
	for _, u := range users {
		if _, err := tx.Exec(ctx, `
			INSERT INTO users (id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url)
			VALUES ($1, $2, $3, $4, $5, $6, 'ACTIVE', $7, $8, $9)
			ON CONFLICT (username) DO NOTHING;
		`, u.id, u.name, u.username, u.wa, pwdHash, u.role, u.optIn, u.spend, u.avatar); err != nil {
			return fmt.Errorf("seed user %s: %w", u.username, err)
		}
	}

	// 3. Default Addresses
	addrs := []struct {
		id, userID uuid.UUID
		label, rec, phone, provID, prov, cityID, city, distID, dist, postal, detail string
		isDefault  bool
	}{
		{detUUID("addr:vip:home"), idVip, "Rumah Utama", "Rina Wijaya", "6281234567890", "31", "DKI Jakarta", "3174", "Jakarta Selatan", "3174010", "Kebayoran Baru", "12110", "Jl. Senopati Raya No. 24, RT 04 / RW 02, Kel. Selong", true},
		{detUUID("addr:mem:home"), idMem, "Rumah Utama", "Sari Wulandari", "6281298765432", "36", "Banten", "3674", "Tangerang Selatan", "3674060", "Pondok Aren", "15224", "Cluster Bintaro Jaya Sektor 9 Blok B3 No. 14", true},
	}
	for _, a := range addrs {
		if _, err := tx.Exec(ctx, `
			INSERT INTO user_addresses (id, user_id, label, recipient_name, phone, province_id, province_name, city_id, city_name, district_id, district_name, postal_code, address_detail, is_default)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
			ON CONFLICT (id) DO NOTHING;
		`, a.id, a.userID, a.label, a.rec, a.phone, a.provID, a.prov, a.cityID, a.city, a.distID, a.dist, a.postal, a.detail, a.isDefault); err != nil {
			return fmt.Errorf("seed address %s: %w", a.label, err)
		}
	}

	// 4. Categories
	catAtasan := detUUID("cat:atasan")
	catBawahan := detUUID("cat:bawahan")
	catLuaran := detUUID("cat:luaran")
	cats := []struct {
		id    uuid.UUID
		name  string
		slug  string
		img   string
		order int
	}{
		{catAtasan, "Atasan & Tunik", "atasan-tunik", "/images/cat-tunik.png", 1},
		{catBawahan, "Celana Anak", "celana-anak", "/images/cat-pants-girls.png", 2},
		{catLuaran, "Cardigan & Jaket", "cardigan-jaket", "/images/prod-04-cardigan.png", 3},
	}
	for _, c := range cats {
		if _, err := tx.Exec(ctx, `
			INSERT INTO categories (id, name, slug, image_url, sort_order, is_active)
			VALUES ($1, $2, $3, $4, $5, TRUE)
			ON CONFLICT (slug) DO NOTHING;
		`, c.id, c.name, c.slug, c.img, c.order); err != nil {
			return fmt.Errorf("seed category %s: %w", c.slug, err)
		}
	}

	// 5. Size Guides
	sgTops := detUUID("sg:tops")
	sgBottoms := detUUID("sg:bottoms")
	if _, err := tx.Exec(ctx, `
		INSERT INTO size_guides (id, name, columns_json, rows_json, notes)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (id) DO NOTHING;
	`, sgTops, "Panduan Ukuran Atasan & Tunik (2T–12T)",
		mustJSON([]string{"Ukuran", "Estimasi Usia", "Lingkar Dada", "Panjang Baju"}),
		mustJSON([]map[string]string{
			{"size": "2T", "age_range": "1–2 th", "chest_cm": "60 cm", "length_cm": "38 cm"},
			{"size": "4T", "age_range": "3–4 th", "chest_cm": "66 cm", "length_cm": "43 cm"},
			{"size": "6T", "age_range": "5–6 th", "chest_cm": "72 cm", "length_cm": "48 cm"},
			{"size": "8T", "age_range": "7–8 th", "chest_cm": "78 cm", "length_cm": "53 cm"},
		}),
		"Toleransi jahit 1–2 cm.",
	); err != nil {
		return fmt.Errorf("seed sg tops: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO size_guides (id, name, columns_json, rows_json, notes)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (id) DO NOTHING;
	`, sgBottoms, "Panduan Ukuran Celana Anak (2T–12T)",
		mustJSON([]string{"Ukuran", "Estimasi Usia", "Lingkar Pinggang", "Panjang Celana"}),
		mustJSON([]map[string]string{
			{"size": "2T", "age_range": "1–2 th", "waist_cm": "42–52 cm", "length_cm": "48 cm"},
			{"size": "4T", "age_range": "3–4 th", "waist_cm": "46–56 cm", "length_cm": "56 cm"},
			{"size": "6T", "age_range": "5–6 th", "waist_cm": "50–62 cm", "length_cm": "64 cm"},
			{"size": "8T", "age_range": "7–8 th", "waist_cm": "54–66 cm", "length_cm": "72 cm"},
		}),
		"Pinggang karet elastis lembut.",
	); err != nil {
		return fmt.Errorf("seed sg bottoms: %w", err)
	}

	// 6. 10 Products + Variants synced with Frontend assets
	type sizeSeed struct {
		label string
		stock int
	}
	type colorSeed struct {
		name string
		hex  string
	}
	type imgSeed struct {
		url string
		alt string
	}
	type prodSeed struct {
		key, name, slug, desc, img, tag string
		gallery                         []imgSeed
		catID, sgID                     uuid.UUID
		vipOff, pubOff                  *time.Duration
		featured, best, clear           bool
		priceReg, priceVip              int64
		weight                          int
		color, hex                      string
		extraColors                     []colorSeed
		sizes                           []sizeSeed
	}
	dur := func(d time.Duration) *time.Duration { return &d }
	products := []prodSeed{
		{
			"prd-01", "Kemeja Ruffle Muslin Nara", "kemeja-ruffle-muslin-nara",
			"Kemeja katun muslin dua lapis yang sejuk dan ringan.",
			"/images/prod-01-ruffle.png", "NEW_DROP",
			[]imgSeed{
				{"/images/prod-01-ruffle.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-03-tunik-ruffle.png", "Detail Bahan & Tekstur Kain"},
				{"/images/prod-03-tunic.png", "Inspirasi Padu Padan Koleksi"},
			},
			catAtasan, sgTops, dur(-2 * hour), dur(10 * hour), true, false, false,
			149_000, 129_000, 180, "Dusty Rose", "#D595A2",
			[]colorSeed{{"Oat Cream", "#EAE0D5"}},
			[]sizeSeed{{"2T", 6}, {"4T", 12}, {"6T", 8}},
		},
		{
			"prd-02", "Cardigan Rajut Rosewood Hana", "cardigan-rajut-rosewood-hana",
			"Cardigan rajut lembut anti gatal dengan kancing senada.",
			"/images/prod-04-cardigan.png", "NEW_DROP",
			[]imgSeed{
				{"/images/prod-04-cardigan.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-04-jacket-fleece.png", "Detail Bahan & Tekstur Kain"},
				{"/images/prod-01-ruffle.png", "Inspirasi Padu Padan Koleksi"},
			},
			catLuaran, sgTops, dur(-1 * hour), dur(11 * hour), true, true, false,
			179_000, 155_000, 240, "Rosewood", "#9E475C",
			[]colorSeed{{"Soft Blush", "#EBCED2"}},
			[]sizeSeed{{"4T", 9}, {"6T", 7}, {"10T", 0}},
		},
		{
			"prd-03", "Jaket Fleece Cozy Sage", "jaket-fleece-cozy-sage",
			"Jaket fleece bulu halus dengan trim blush lembut.",
			"/images/prod-04-jacket-fleece.png", "NEW_DROP",
			[]imgSeed{
				{"/images/prod-04-jacket-fleece.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-04-cardigan.png", "Detail Bahan & Tekstur Kain"},
				{"/images/prod-02-baggy-yuka.png", "Inspirasi Padu Padan Koleksi"},
			},
			catLuaran, sgTops, dur(14 * hour), dur(26 * hour), true, false, false,
			215_000, 189_000, 340, "Sage Mist", "#BFD0C4",
			[]colorSeed{{"Warm Sand", "#DDD2C4"}},
			[]sizeSeed{{"4T", 10}, {"6T", 10}},
		},
		{
			"prd-04", "Tunik Ruffle Petal Blush", "tunik-ruffle-petal-blush",
			"Tunik lengan panjang katun double gauze menyerap keringat.",
			"/images/prod-03-tunik-ruffle.png", "NEW_DROP",
			[]imgSeed{
				{"/images/prod-03-tunik-ruffle.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-03-tunic.png", "Detail Bahan & Tekstur Kain"},
				{"/images/prod-01-ruffle.png", "Inspirasi Padu Padan Koleksi"},
			},
			catAtasan, sgTops, dur(22 * hour), dur(34 * hour), true, false, false,
			159_000, 139_000, 200, "Petal Blush", "#F2D1D4",
			[]colorSeed{{"Ivory", "#F5F1EC"}},
			[]sizeSeed{{"2T", 8}, {"4T", 14}},
		},
		{
			"prd-05", "Celana Baggy Yuka Sand", "celana-baggy-yuka-sand",
			"Celana katun twill longgar dengan tali serut aktif.",
			"/images/prod-02-baggy-yuka.png", "BESTSELLER",
			[]imgSeed{
				{"/images/prod-02-baggy-yuka.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-02-flare.png", "Detail Bahan & Tekstur Kain"},
				{"/images/cat-pants-girls.png", "Inspirasi Padu Padan Koleksi"},
			},
			catBawahan, sgBottoms, nil, nil, false, true, false,
			135_000, 115_000, 220, "Warm Khaki", "#CEB599",
			[]colorSeed{{"Stone Grey", "#B5AFA8"}},
			[]sizeSeed{{"2T", 15}, {"4T", 18}, {"6T", 11}},
		},
		{
			"prd-06", "Legging Flare Rib Rose", "legging-flare-rib-rose",
			"Legging rajut rib berpotongan flare yang lentur.",
			"/images/prod-01-legging-flare.png", "BESTSELLER",
			[]imgSeed{
				{"/images/prod-01-legging-flare.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/cat-pants-girls.png", "Detail Bahan & Tekstur Kain"},
				{"/images/prod-02-flare.png", "Inspirasi Padu Padan Koleksi"},
			},
			catBawahan, sgBottoms, nil, nil, false, true, false,
			109_000, 92_000, 160, "Dusty Rose", "#D6A8AF",
			[]colorSeed{{"Oatmeal", "#E5DDD0"}},
			[]sizeSeed{{"4T", 14}, {"6T", 9}},
		},
		{
			"prd-07", "Legging Flare Rib Oat", "legging-flare-rib-oat",
			"Warna netral oatmeal mudah dipadukan dengan atasan pastel.",
			"/images/prod-02-flare.png", "BESTSELLER",
			[]imgSeed{
				{"/images/prod-02-flare.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-01-legging-flare.png", "Detail Bahan & Tekstur Kain"},
				{"/images/cat-pants-girls.png", "Inspirasi Padu Padan Koleksi"},
			},
			catBawahan, sgBottoms, nil, nil, false, true, false,
			109_000, 92_000, 160, "Oatmeal", "#E5DDD0",
			[]colorSeed{{"Warm Clay", "#C8ABA2"}},
			[]sizeSeed{{"4T", 12}, {"6T", 10}},
		},
		{
			"prd-08", "Dress Tunik Floral Sage", "dress-tunik-floral-sage",
			"Dress tunik katun ringan bermotif bunga lembut.",
			"/images/prod-03-tunic.png", "CLEARANCE",
			[]imgSeed{
				{"/images/prod-03-tunic.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-03-tunik-ruffle.png", "Detail Bahan & Tekstur Kain"},
			},
			catAtasan, sgTops, nil, nil, false, false, true,
			99_000, 85_000, 175, "Blush Cream", "#EAD4D1",
			[]colorSeed{{"Warm White", "#F7F3EE"}},
			[]sizeSeed{{"2T", 3}, {"4T", 5}},
		},
		{
			"prd-09", "Legging Flare Rib Blush", "legging-flare-rib-blush",
			"Sisa stok batch awal legging rajut rib flare dusty blush.",
			"/images/cat-pants-girls.png", "CLEARANCE",
			[]imgSeed{
				{"/images/cat-pants-girls.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-01-legging-flare.png", "Detail Bahan & Tekstur Kain"},
			},
			catBawahan, sgBottoms, nil, nil, false, false, true,
			89_000, 75_000, 190, "Soft Rose", "#DAB4BA",
			[]colorSeed{{"Sand", "#DFD3C3"}},
			[]sizeSeed{{"4T", 4}, {"8T", 0}},
		},
		{
			"prd-10", "Tunik Smock Ruffle Blush", "tunik-smock-ruffle-blush",
			"Edisi terbatas tunik smock dengan aksen ruffle bahu lebar.",
			"/images/cat-tunik.png", "CLEARANCE",
			[]imgSeed{
				{"/images/cat-tunik.png", "Tampak Depan — Siluet & Potongan"},
				{"/images/prod-03-tunik-ruffle.png", "Detail Bahan & Tekstur Kain"},
			},
			catAtasan, sgTops, nil, nil, false, false, true,
			199_000, 175_000, 290, "Dusty Pink", "#DCABB1",
			nil,
			[]sizeSeed{{"2T", 0}, {"4T", 0}},
		},
	}

	type seededVariant struct {
		prodID   uuid.UUID
		slug     string
		name     string
		varID    uuid.UUID
		sku      string
		color    string
		hex      string
		size     string
		img      string
		weight   int
		priceReg int64
		priceVip int64
	}
	variantByKey := make(map[string]seededVariant)

	for _, p := range products {
		pID := detUUID("product:" + p.key)
		var vipAt, pubAt *time.Time
		if p.vipOff != nil {
			t := now.Add(*p.vipOff)
			vipAt = &t
		}
		if p.pubOff != nil {
			t := now.Add(*p.pubOff)
			pubAt = &t
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO products (id, category_id, size_guide_id, name, slug, description, tag, vip_release_at, public_release_at, is_featured, is_bestseller, is_clearance, is_active)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, TRUE)
			ON CONFLICT (slug) DO NOTHING;
		`, pID, p.catID, p.sgID, p.name, p.slug, p.desc, p.tag, vipAt, pubAt, p.featured, p.best, p.clear); err != nil {
			return fmt.Errorf("seed product %s: %w", p.slug, err)
		}
		imgList := p.gallery
		if len(imgList) == 0 {
			imgList = []imgSeed{{p.img, "Tampak Depan — Siluet & Potongan"}}
		}
		for idx, im := range imgList {
			if _, err := tx.Exec(ctx, `
				INSERT INTO product_images (id, product_id, image_url, alt_text, sort_order, is_primary)
				VALUES ($1, $2, $3, $4, $5, $6)
				ON CONFLICT (id) DO NOTHING;
			`, detUUID(fmt.Sprintf("pimg:%s:%d", p.key, idx)), pID, im.url, im.alt, idx, idx == 0); err != nil {
				return fmt.Errorf("seed product image %s[%d]: %w", p.slug, idx, err)
			}
		}
		for _, sz := range p.sizes {
			sku := fmt.Sprintf("KFU-%s-%s-%s", strings.TrimPrefix(p.key, "prd-"), strings.ToUpper(p.color[:3]), sz.label)
			vID := detUUID("var:" + sku)
			if _, err := tx.Exec(ctx, `
				INSERT INTO product_variants (id, product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
				ON CONFLICT (sku) DO NOTHING;
			`, vID, pID, sku, p.color, p.hex, sz.label, p.weight, p.priceReg, p.priceVip, sz.stock); err != nil {
				return fmt.Errorf("seed variant %s: %w", sku, err)
			}
			variantByKey[p.key+":"+sz.label] = seededVariant{
				prodID: pID, slug: p.slug, name: p.name, varID: vID, sku: sku,
				color: p.color, hex: p.hex, size: sz.label, img: p.img,
				weight: p.weight, priceReg: p.priceReg, priceVip: p.priceVip,
			}
		}
		for cIdx, ec := range p.extraColors {
			if len(p.sizes) == 0 {
				continue
			}
			// Seed extra color variants using product's primary sizes so swatches reflect real DB variants
			for _, sz := range p.sizes {
				cleanCode := strings.ToUpper(strings.ReplaceAll(ec.name, " ", ""))
				if len(cleanCode) > 3 {
					cleanCode = cleanCode[:3]
				}
				sku := fmt.Sprintf("KFU-%s-%s%d-%s", strings.TrimPrefix(p.key, "prd-"), cleanCode, cIdx+2, sz.label)
				vID := detUUID("var:" + sku)
				stock := sz.stock
				if stock > 0 {
					stock = max(2, stock-2)
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO product_variants (id, product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active)
					VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
					ON CONFLICT (sku) DO NOTHING;
				`, vID, pID, sku, ec.name, ec.hex, sz.label, p.weight, p.priceReg, p.priceVip, stock); err != nil {
					return fmt.Errorf("seed extra variant %s: %w", sku, err)
				}
			}
		}
	}

	// 7. CMS Banners (3 Active Slides) & FAQs
	banners := []struct {
		key, badge, title, subtitle, ctaLabel, ctaHref, imgDesktop, imgMobile string
		sortOrder                                                             int
	}{
		{
			key:        "banner:hero",
			badge:      "Akses Awal Member VIP · Koleksi Terbaru",
			title:      "Lembut di kulit, rapi untuk setiap momen si kecil.",
			subtitle:   "Potongan katun muslin, rajut halus, dan celana harian anak usia 2–14 tahun dengan harga istimewa serta akses awal 12 jam khusus Member VIP.",
			ctaLabel:   "Jelajahi Koleksi",
			ctaHref:    "/catalog?sort=release_soon",
			imgDesktop: "/images/banner-hero-desktop.png",
			imgMobile:  "/images/banner-hero-mobile.png",
			sortOrder:  1,
		},
		{
			key:        "banner:bestseller",
			badge:      "Pilihan Terfavorit Harian Anak",
			title:      "Nyaman bergerak bebas dari pagi hingga sore.",
			subtitle:   "Padu padan celana baggy, legging rib flare, dan atasan adem yang menjadi andalan bunda untuk aktivitas harian si kecil.",
			ctaLabel:   "Lihat Terfavorit",
			ctaHref:    "/catalog?tag=bestseller",
			imgDesktop: "/images/hero-editorial.png",
			imgMobile:  "/images/hero-editorial.png",
			sortOrder:  2,
		},
		{
			key:        "banner:clearance",
			badge:      "Cuci Gudang · Diskon Spesial",
			title:      "Kesempatan terakhir koleksi pilihan stok terbatas.",
			subtitle:   "Temukan tunik ruffle dan bawahan favorit dengan harga spesial sebelum seluruh ukuran habis terjual.",
			ctaLabel:   "Belanja Promo",
			ctaHref:    "/catalog?tag=clearance",
			imgDesktop: "/images/prod-03-tunik-ruffle.png",
			imgMobile:  "/images/prod-03-tunik-ruffle.png",
			sortOrder:  3,
		},
	}
	for _, b := range banners {
		if _, err := tx.Exec(ctx, `
			INSERT INTO cms_banners (id, badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
			ON CONFLICT (id) DO NOTHING;
		`, detUUID(b.key), b.badge, b.title, b.subtitle, b.ctaLabel, b.ctaHref, b.imgDesktop, b.imgMobile, b.sortOrder); err != nil {
			return fmt.Errorf("seed banner %s: %w", b.key, err)
		}
	}

	faqs := []struct {
		key, cat, q, a string
		order          int
	}{
		{"faq-1", "Member VIP", "Bagaimana cara menjadi Member VIP Kofu?", "Total belanja produk dari pesanan selesai terkumpul otomatis. Saat mencapai Rp 2.500.000, akun langsung naik menjadi Member VIP.", 1},
		{"faq-2", "Rilis Baru", "Apa bedanya label Akses Awal VIP dan Segera Hadir?", "Segera Hadir belum dibuka untuk siapa pun. Saat masuk Akses Awal VIP, hanya Member VIP yang bisa checkout lebih awal.", 2},
		{"faq-3", "Ukuran & Perawatan", "Di mana saya bisa melihat panduan ukuran baju anak?", "Buka halaman detail produk lalu tekan tombol Panduan Ukuran untuk melihat ukuran dada, pinggang, dan panjang baju.", 3},
		{"faq-4", "Pesanan & Pengiriman", "Bagaimana jika saya butuh bantuan terkait pesanan?", "Tekan tombol ikon WhatsApp Admin di sudut kanan bawah halaman atau dari detail pesanan Anda.", 4},
	}
	for _, f := range faqs {
		if _, err := tx.Exec(ctx, `
			INSERT INTO cms_faqs (id, category, question, answer, sort_order, is_active)
			VALUES ($1, $2, $3, $4, $5, TRUE)
			ON CONFLICT (id) DO NOTHING;
		`, detUUID("faq:"+f.key), f.cat, f.q, f.a, f.order); err != nil {
			return fmt.Errorf("seed faq %s: %w", f.key, err)
		}
	}

	// 8. 3 Vouchers (KOFU10, VIP25, DESEMBER5)
	idVoucherVip := detUUID("voucher:VIP25")
	vouchers := []struct {
		code, title, desc, dType, target string
		val, minOrder                    int64
		maxDisc                          *int64
		start, end                       time.Time
	}{
		{"KOFU10", "Diskon 10% Semua Member", "Berlaku untuk minimum belanja Rp 200.000 (maks. Rp 30.000).", "PERCENTAGE", "ALL_MEMBERS", 10, 200_000, int64Ptr(30_000), now.Add(-day), now.Add(14 * day)},
		{"VIP25", "Potongan Rp 25.000 Khusus VIP", "Khusus Member VIP untuk minimum belanja Rp 180.000.", "FIXED", "VIP_ONLY", 25_000, 180_000, nil, now.Add(-day), now.Add(14 * day)},
		{"DESEMBER5", "Promo Desember Rp 15.000", "Masa berlaku voucher telah berakhir.", "FIXED", "ALL_MEMBERS", 15_000, 100_000, nil, now.Add(-30 * day), now.Add(-2 * day)},
	}
	for _, v := range vouchers {
		if _, err := tx.Exec(ctx, `
			INSERT INTO vouchers (id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, TRUE)
			ON CONFLICT ((UPPER(code))) DO NOTHING;
		`, detUUID("voucher:"+v.code), v.code, v.title, v.desc, v.dType, v.val, v.maxDisc, v.minOrder, v.target, v.start, v.end); err != nil {
			return fmt.Errorf("seed voucher %s: %w", v.code, err)
		}
	}

	// 9. Sample Orders + Order Items + Payments across Aktif, Selesai & Batal/Gagal
	addrJsonVip := mustJSON(map[string]string{
		"label": "Rumah Utama", "recipient_name": "Rina Wijaya", "phone": "6281234567890",
		"province_name": "DKI Jakarta", "city_name": "Jakarta Selatan", "district_name": "Kebayoran Baru",
		"postal_code": "12110", "address_detail": "Jl. Senopati Raya No. 24",
	})
	addrJsonMem := mustJSON(map[string]string{
		"label": "Rumah Utama", "recipient_name": "Sari Wulandari", "phone": "6281298765432",
		"province_name": "Banten", "city_name": "Tangerang Selatan", "district_name": "Pondok Aren",
		"postal_code": "15224", "address_detail": "Cluster Bintaro Jaya Sektor 9 Blok B3 No. 14",
	})

	type orderItemSeed struct {
		varKey    string
		qty       int32
		unitPrice int64
	}
	type orderSeed struct {
		key, num, status, tier, courier, cName, svc string
		resi                                        *string
		userID                                      uuid.UUID
		voucherID                                   *uuid.UUID
		voucherCode                                 *string
		sub, disc, ship, grand, expElig             int64
		addr                                        []byte
		createdAt, expAt                            time.Time
		paidAt, shippedAt, autoCompAt, compAt       *time.Time
		cancelledAt                                 *time.Time
		cancelReason                                *string
		payMethod, payStatus                        string
		payInstruction                              []byte
		items                                       []orderItemSeed
	}

	orders := []orderSeed{
		// Bunda Rina (MEMBER_VIP, spend 2.850.000): Aktif (PENDING_PAYMENT, SHIPPED), Selesai, Batal/Gagal (siap Ulangi Transaksi)
		{
			key: "ord-vip-pending", num: "#KFU-2026-0052", status: "PENDING_PAYMENT", tier: "MEMBER_VIP",
			courier: "jne", cName: "JNE", svc: "REG", userID: idVip,
			sub: 129_000, disc: 0, ship: 12_000, grand: 141_000, expElig: 129_000,
			addr: addrJsonVip, createdAt: now.Add(-15 * time.Minute), expAt: now.Add(45 * time.Minute),
			payMethod: "qris", payStatus: "PENDING",
			payInstruction: mustJSON(map[string]string{"qr_string": "00020101021226590014ID.LINKAJA.WWW01189360091100210000010215KFU2026005252045691530336054061410005802ID"}),
			items: []orderItemSeed{
				{varKey: "prd-01:4T", qty: 1, unitPrice: 129_000},
			},
		},
		{
			key: "ord-vip-shipped", num: "#KFU-2026-0046", status: "SHIPPED", tier: "MEMBER_VIP",
			courier: "jne", cName: "JNE", svc: "REG", resi: strPtr("JP202604681920"), userID: idVip,
			voucherID: &idVoucherVip, voucherCode: strPtr("VIP25"),
			sub: 247_000, disc: 25_000, ship: 12_000, grand: 234_000, expElig: 222_000,
			addr: addrJsonVip, createdAt: now.Add(-2 * day), expAt: now.Add(-47 * hour),
			paidAt: timePtr(now.Add(-47 * hour)), shippedAt: timePtr(now.Add(-day)), autoCompAt: timePtr(now.Add(4 * day)),
			payMethod: "bca_va", payStatus: "SETTLED",
			payInstruction: mustJSON(map[string]string{"bank": "BCA", "va_number": "3901081234567890"}),
			items: []orderItemSeed{
				{varKey: "prd-02:4T", qty: 1, unitPrice: 155_000},
				{varKey: "prd-06:4T", qty: 1, unitPrice: 92_000},
			},
		},
		{
			key: "ord-vip-completed", num: "#KFU-2026-0041", status: "COMPLETED", tier: "MEMBER_VIP",
			courier: "jnt", cName: "J&T", svc: "EZ", resi: strPtr("JT0084102218"), userID: idVip,
			sub: 230_000, disc: 0, ship: 12_000, grand: 242_000, expElig: 230_000,
			addr: addrJsonVip, createdAt: now.Add(-6 * day), expAt: now.Add(-143 * hour),
			paidAt: timePtr(now.Add(-143 * hour)), shippedAt: timePtr(now.Add(-5 * day)), autoCompAt: timePtr(now.Add(-day)), compAt: timePtr(now.Add(-28 * hour)),
			payMethod: "qris", payStatus: "SETTLED",
			payInstruction: mustJSON(map[string]string{"qr_string": "00020101021226590014ID.LINKAJA.WWW01189360091100210000010215KFU20260041"}),
			items: []orderItemSeed{
				{varKey: "prd-05:4T", qty: 2, unitPrice: 115_000},
			},
		},
		{
			key: "ord-vip-cancelled", num: "#KFU-2026-0034", status: "CANCELLED", tier: "MEMBER_VIP",
			courier: "jne", cName: "JNE", svc: "REG", userID: idVip,
			sub: 207_000, disc: 0, ship: 12_000, grand: 219_000, expElig: 0,
			addr: addrJsonVip, createdAt: now.Add(-8 * day), expAt: now.Add(-191 * hour),
			cancelledAt: timePtr(now.Add(-8 * day)), cancelReason: strPtr("Batas waktu pembayaran berakhir"),
			payMethod: "bni_va", payStatus: "EXPIRED",
			payInstruction: mustJSON(map[string]string{"bank": "BNI", "va_number": "9881081234560034"}),
			items: []orderItemSeed{
				{varKey: "prd-05:6T", qty: 1, unitPrice: 115_000},
				{varKey: "prd-07:6T", qty: 1, unitPrice: 92_000},
			},
		},
		// Ibu Sari (MEMBER, spend 1.450.000): Aktif (SHIPPED EXP 1.122.000 -> auto-upgrade VIP!), Selesai, Batal/Gagal
		{
			key: "ord-mem-shipped", num: "#KFU-2026-0048", status: "SHIPPED", tier: "MEMBER",
			courier: "jnt", cName: "J&T", svc: "EZ", resi: strPtr("JT0084921734"), userID: idMem,
			sub: 1_122_000, disc: 0, ship: 18_000, grand: 1_140_000, expElig: 1_122_000,
			addr: addrJsonMem, createdAt: now.Add(-3 * day), expAt: now.Add(-71 * hour),
			paidAt: timePtr(now.Add(-71 * hour)), shippedAt: timePtr(now.Add(-2 * day)), autoCompAt: timePtr(now.Add(3 * day)),
			payMethod: "bca_va", payStatus: "SETTLED",
			payInstruction: mustJSON(map[string]string{"bank": "BCA", "va_number": "3901081298765432"}),
			items: []orderItemSeed{
				{varKey: "prd-05:4T", qty: 5, unitPrice: 135_000},
				{varKey: "prd-01:4T", qty: 3, unitPrice: 149_000},
			},
		},
		{
			key: "ord-mem-completed", num: "#KFU-2026-0039", status: "COMPLETED", tier: "MEMBER",
			courier: "jne", cName: "JNE", svc: "REG", resi: strPtr("JP202603911240"), userID: idMem,
			sub: 218_000, disc: 0, ship: 12_000, grand: 230_000, expElig: 218_000,
			addr: addrJsonMem, createdAt: now.Add(-9 * day), expAt: now.Add(-215 * hour),
			paidAt: timePtr(now.Add(-215 * hour)), shippedAt: timePtr(now.Add(-8 * day)), autoCompAt: timePtr(now.Add(-4 * day)), compAt: timePtr(now.Add(-5 * day)),
			payMethod: "qris", payStatus: "SETTLED",
			payInstruction: mustJSON(map[string]string{"qr_string": "00020101021226590014ID.LINKAJA.WWW01189360091100210000010215KFU20260039"}),
			items: []orderItemSeed{
				{varKey: "prd-06:4T", qty: 1, unitPrice: 109_000},
				{varKey: "prd-07:4T", qty: 1, unitPrice: 109_000},
			},
		},
		{
			key: "ord-mem-cancelled", num: "#KFU-2026-0035", status: "CANCELLED", tier: "MEMBER",
			courier: "jnt", cName: "J&T", svc: "EZ", userID: idMem,
			sub: 99_000, disc: 0, ship: 12_000, grand: 111_000, expElig: 0,
			addr: addrJsonMem, createdAt: now.Add(-12 * day), expAt: now.Add(-287 * hour),
			cancelledAt: timePtr(now.Add(-12 * day)), cancelReason: strPtr("Dibatalkan oleh pelanggan"),
			payMethod: "qris", payStatus: "CANCELLED",
			payInstruction: mustJSON(map[string]string{"qr_string": "00020101021226590014ID.LINKAJA.WWW01189360091100210000010215KFU20260035"}),
			items: []orderItemSeed{
				{varKey: "prd-08:4T", qty: 1, unitPrice: 99_000},
			},
		},
	}

	for _, o := range orders {
		ordID := detUUID("order:" + o.key)
		if _, err := tx.Exec(ctx, `
			INSERT INTO orders (id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, completed_at, cancelled_at, cancel_reason, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,3,$18,$19,$20,$21,$22,$23,$24,$25,$25)
			ON CONFLICT (order_number) DO NOTHING;
		`, ordID, o.num, o.userID, o.status, o.tier, o.sub, o.disc, o.ship, o.grand, o.expElig, o.voucherID, o.voucherCode, o.addr, o.courier, o.cName, o.svc, o.resi, o.expAt, o.paidAt, o.shippedAt, o.autoCompAt, o.compAt, o.cancelledAt, o.cancelReason, o.createdAt); err != nil {
			return fmt.Errorf("seed order %s: %w", o.num, err)
		}
		for idx, it := range o.items {
			v, ok := variantByKey[it.varKey]
			if !ok {
				return fmt.Errorf("missing variant seed key %s for order %s", it.varKey, o.num)
			}
			lineTotal := it.unitPrice * int64(it.qty)
			if _, err := tx.Exec(ctx, `
				INSERT INTO order_items (id, order_id, product_id, product_slug, variant_id, product_name_snapshot, sku_snapshot, color_snapshot, color_hex_snapshot, size_snapshot, image_url_snapshot, unit_price, qty, weight_grams, line_total)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
				ON CONFLICT (id) DO NOTHING;
			`, detUUID(fmt.Sprintf("oitem:%s:%d", o.key, idx)), ordID, v.prodID, v.slug, v.varID, v.name, v.sku, v.color, v.hex, v.size, v.img, it.unitPrice, it.qty, int32(v.weight), lineTotal); err != nil {
				return fmt.Errorf("seed order item %s[%d]: %w", o.num, idx, err)
			}
		}
		extID := "seed-pay-" + o.key
		if _, err := tx.Exec(ctx, `
			INSERT INTO payments (id, order_id, provider, method, external_id, amount, status, instruction_json, expires_at, paid_at, created_at, updated_at)
			VALUES ($1,$2,'midtrans',$3,$4,$5,$6,$7,$8,$9,$10,$10)
			ON CONFLICT (provider, external_id) DO NOTHING;
		`, detUUID("pay:"+o.key), ordID, o.payMethod, extID, o.grand, o.payStatus, o.payInstruction, o.expAt, o.paidAt, o.createdAt); err != nil {
			return fmt.Errorf("seed payment %s: %w", o.num, err)
		}
	}

	// 10. Notifications
	notifs := []struct {
		key    string
		userID uuid.UUID
		nType  string
		title  string
		body   string
		href   string
	}{
		{"ntf-vip-1", idVip, "VIP_UPGRADE", "Selamat, Akun Anda Resmi Menjadi Member VIP", "Nikmati harga khusus VIP dan akses awal 12 jam lebih cepat.", "/catalog?release_phase=VIP_EARLY_ACCESS"},
		{"ntf-mem-1", idMem, "ORDER", "Pesanan #KFU-2026-0048 Sedang Dikirim", "Paket Anda telah diserahkan ke kurir J&T EZ.", "/orders"},
	}
	for _, n := range notifs {
		if _, err := tx.Exec(ctx, `
			INSERT INTO notifications (id, user_id, type, title, body, href, is_read)
			VALUES ($1, $2, $3, $4, $5, $6, FALSE)
			ON CONFLICT (id) DO NOTHING;
		`, detUUID("notif:"+n.key), n.userID, n.nType, n.title, n.body, n.href); err != nil {
			return fmt.Errorf("seed notif %s: %w", n.key, err)
		}
	}

	// 11. 4 Initial Audit Logs
	audits := []struct {
		key, action, entityType, entityID, summary string
		offset                                     time.Duration
	}{
		{"aud-1", "SHIP_ORDER", "ORDER", "#KFU-2026-0046", "Mengubah status menjadi Dikirim (JNE REG · JP202604681920).", -day},
		{"aud-2", "CREATE_VOUCHER", "VOUCHER", "VIP25", "Membuat voucher khusus Member VIP potongan Rp 25.000.", -2 * day},
		{"aud-3", "UPDATE_SETTINGS", "SETTINGS", "vip_threshold_amount", "Menetapkan ambang EXP Member VIP sebesar Rp 2.500.000.", -5 * day},
		{"aud-4", "UPDATE_FAQ", "CMS", "faq-1", "Memperbarui penjelasan cara naik tingkat Member VIP.", -7 * day},
	}
	for _, a := range audits {
		if _, err := tx.Exec(ctx, `
			INSERT INTO audit_logs (id, actor_id, actor_name, actor_username, action, entity_type, entity_id, summary, created_at)
			VALUES ($1, $2, 'Admin Kofu', 'admin_kofu', $3, $4, $5, $6, $7)
			ON CONFLICT (id) DO NOTHING;
		`, detUUID("audit:"+a.key), idAdmin, a.action, a.entityType, a.entityID, a.summary, now.Add(a.offset)); err != nil {
			return fmt.Errorf("seed audit %s: %w", a.key, err)
		}
	}

	return tx.Commit(ctx)
}

func strPtr(s string) *string        { return &s }
func int64Ptr(v int64) *int64        { return &v }
func timePtr(t time.Time) *time.Time { return &t }
