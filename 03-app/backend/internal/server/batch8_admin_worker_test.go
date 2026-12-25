package server_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"kofu-backend/internal/config"
	"kofu-backend/internal/platform/db"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/server"
	"kofu-backend/internal/worker"
)

func setupBatch8Env(t *testing.T) (http.Handler, *pgxpool.Pool, string, func()) {
	t.Helper()
	_ = godotenv.Load("../../.env")

	if os.Getenv("DATABASE_URL") == "" {
		t.Fatal("DATABASE_URL must be configured for Batch 8 integration tests")
	}

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("config.Load: %v", err)
	}
	cfg.AppEnv = "development"
	cfg.WAProvider = "mock"
	cfg.ShippingProvider = "mock"
	cfg.PaymentProvider = "mock"
	cfg.StorageMode = "local"
	tmpDir := t.TempDir()
	cfg.StorageLocalDir = tmpDir
	cfg.StoragePublicBaseURL = "http://localhost:8080/uploads"

	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		t.Fatalf("PostgreSQL unavailable: %v", err)
	}
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	router := server.NewRouter(cfg, pool, log)
	t.Cleanup(pool.Close)

	return router, pool, tmpDir, func() {}
}

func uploadMultipart(t *testing.T, router http.Handler, token, filename string, payload []byte) (*httptest.ResponseRecorder, httpresp.Envelope) {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	fw, err := mw.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("create form file: %v", err)
	}
	if _, err := fw.Write(payload); err != nil {
		t.Fatalf("write form file: %v", err)
	}
	_ = mw.Close()

	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/uploads/image", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	var env httpresp.Envelope
	_ = json.Unmarshal(rec.Body.Bytes(), &env)
	return rec, env
}

func TestBatch8AdminRBACProductsUploadsVouchersCMS(t *testing.T) {
	router, pool, tmpDir, cleanup := setupBatch8Env(t)
	defer cleanup()
	ctx := context.Background()
	testStart := time.Now().UTC().Add(-time.Second)
	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM audit_logs WHERE created_at >= $1 AND actor_username = 'admin_kofu'`, testStart); err != nil {
			t.Errorf("cleanup batch8 admin audit_logs: %v", err)
		}
	})

	_, _, memTok, _ := createTempBuyer(t, pool, router, "MEMBER", 0)
	_, _, vipTok, _ := createTempBuyer(t, pool, router, "MEMBER_VIP", 3_000_000)
	adminTok := loginUser(t, router, "admin_kofu", "Kofu1234")

	// 1. RBAC 2-way on Admin endpoints
	adminPaths := []string{
		"/api/v1/admin/dashboard",
		"/api/v1/admin/products",
		"/api/v1/admin/orders",
		"/api/v1/admin/vouchers",
		"/api/v1/admin/customers",
		"/api/v1/admin/customers/export-wa",
		"/api/v1/admin/cms",
		"/api/v1/admin/settings",
		"/api/v1/admin/audit-logs",
	}
	for _, p := range adminPaths {
		rec, _ := doJSON(t, router, http.MethodGet, p, "", nil, nil)
		if rec.Code != 401 {
			t.Fatalf("expected 401 GUEST on %s, got %d", p, rec.Code)
		}
		rec, _ = doJSON(t, router, http.MethodGet, p, memTok, nil, nil)
		if rec.Code != 403 {
			t.Fatalf("expected 403 MEMBER on %s, got %d", p, rec.Code)
		}
		rec, _ = doJSON(t, router, http.MethodGet, p, vipTok, nil, nil)
		if rec.Code != 403 {
			t.Fatalf("expected 403 MEMBER_VIP on %s, got %d", p, rec.Code)
		}
	}

	// Admin Dashboard 200
	rec, env := doJSON(t, router, http.MethodGet, "/api/v1/admin/dashboard", adminTok, nil, nil)
	if rec.Code != 200 || !env.Success {
		t.Fatalf("admin dashboard failed: %d %s", rec.Code, rec.Body.String())
	}

	// 2. Upload Image: reject non-image 422, accept valid 1x1 PNG 201
	rec, _ = uploadMultipart(t, router, adminTok, "evil.png", []byte("not-a-real-image-script"))
	if rec.Code != 422 {
		t.Fatalf("expected 422 spoofed non-image upload, got %d body=%s", rec.Code, rec.Body.String())
	}
	validPNG, _ := base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
	rec, env = uploadMultipart(t, router, adminTok, "test.png", validPNG)
	if rec.Code != 201 {
		t.Fatalf("expected 201 valid PNG upload, got %d body=%s", rec.Code, rec.Body.String())
	}
	upData, _ := env.Data.(map[string]any)
	upURL, _ := upData["url"].(string)
	if !strings.HasPrefix(upURL, "http://localhost:8080/uploads/") {
		t.Fatalf("unexpected upload URL: %s", upURL)
	}
	uploadedName := filepath.Base(upURL)
	if _, err := os.Stat(filepath.Join(tmpDir, uploadedName)); err != nil {
		t.Fatalf("expected uploaded file on disk: %v", err)
	}

	// 3. Product CRUD + validation (price_vip > price_regular -> 422, duplicate SKU -> 409)
	var catID uuid.UUID
	_ = pool.QueryRow(ctx, `SELECT id FROM categories WHERE is_active = TRUE LIMIT 1`).Scan(&catID)
	suffix := uuid.NewString()[:8]
	sku := "B8-SKU-" + suffix
	slug := "b8-prod-" + suffix

	// Invalid price_vip > price_regular
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/admin/products", adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Bad Price", "slug": slug + "-bad", "tag": "REGULAR",
		"variants": []map[string]any{{"sku": sku + "-BAD", "color_name": "Rose", "size_label": "4T", "weight_grams": 200, "price_regular": 100000, "price_vip": 120000, "stock_qty": 5}},
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 price_vip > price_regular, got %d", rec.Code)
	}

	// Invalid: 0 images on create -> 422
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/admin/products", adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "No Image", "slug": slug + "-noimg", "tag": "REGULAR",
		"images":   []string{},
		"variants": []map[string]any{{"sku": sku + "-NOI", "color_name": "Rose", "size_label": "4T", "weight_grams": 200, "price_regular": 150000, "price_vip": 130000, "stock_qty": 5}},
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 when 0 images provided on create, got %d body=%s", rec.Code, rec.Body.String())
	}

	// Invalid: 6 images on create -> 422
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/admin/products", adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Six Images", "slug": slug + "-6img", "tag": "REGULAR",
		"images": []string{
			"/images/prod-01-ruffle.png",
			"/images/prod-02-baggy-yuka.png",
			"/images/prod-03-tunic.png",
			"/images/prod-04-cardigan.png",
			"/images/prod-04-jacket-fleece.png",
			"/images/prod-02-flare.png",
		},
		"variants": []map[string]any{{"sku": sku + "-6I", "color_name": "Rose", "size_label": "4T", "weight_grams": 200, "price_regular": 150000, "price_vip": 130000, "stock_qty": 5}},
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 when 6 images provided on create, got %d body=%s", rec.Code, rec.Body.String())
	}

	// Valid product create with 3 images (object format)
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/admin/products", adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Produk Admin " + suffix, "slug": slug, "tag": "NEW_DROP",
		"images": []map[string]any{
			{"url": upURL, "alt_text": "Cover utama", "sort_order": 0},
			{"url": "/images/prod-03-tunik-ruffle.png", "alt_text": "Foto 2", "sort_order": 1},
			{"url": "/images/prod-03-tunic.png", "alt_text": "Foto 3", "sort_order": 2},
		},
		"variants": []map[string]any{{"sku": sku, "color_name": "Rose", "color_hex": "#D595A2", "size_label": "4T", "weight_grams": 200, "price_regular": 150000, "price_vip": 130000, "stock_qty": 5}},
	})
	if rec.Code != 201 {
		t.Fatalf("create admin product failed: %d %s", rec.Code, rec.Body.String())
	}
	pData, _ := env.Data.(map[string]any)
	prodIDStr, _ := pData["id"].(string)
	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM cart_items WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = $1)`, prodIDStr); err != nil {
			t.Errorf("cleanup admin product cart_items: %v", err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM order_items WHERE product_id = $1`, prodIDStr); err != nil {
			t.Errorf("cleanup admin product order_items: %v", err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM products WHERE id = $1`, prodIDStr); err != nil {
			t.Errorf("cleanup admin product: %v", err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM audit_logs WHERE entity_id = $1`, prodIDStr); err != nil {
			t.Errorf("cleanup admin product audit_logs: %v", err)
		}
	})

	// Verify 3 ordered images returned by admin GET, public slug GET, and catalog list GET
	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/admin/products/"+prodIDStr, adminTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("get admin product failed: %d", rec.Code)
	}
	adminProd, _ := env.Data.(map[string]any)
	adminImgs, _ := adminProd["images"].([]any)
	if len(adminImgs) != 3 {
		t.Fatalf("expected 3 images on GET /admin/products/{id}, got %d", len(adminImgs))
	}
	firstImg, _ := adminImgs[0].(map[string]any)
	if firstImg["image_url"] != upURL || firstImg["is_primary"] != true {
		t.Fatalf("expected first image to be primary cover %s, got %+v", upURL, firstImg)
	}

	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/products/"+slug, "", nil, nil)
	if rec.Code != 200 {
		t.Fatalf("get public product by slug failed: %d", rec.Code)
	}
	pubProd, _ := env.Data.(map[string]any)
	pubImgs, _ := pubProd["images"].([]any)
	if len(pubImgs) != 3 {
		t.Fatalf("expected 3 images on GET /products/{slug}, got %d", len(pubImgs))
	}

	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/products?q="+suffix, "", nil, nil)
	if rec.Code != 200 {
		t.Fatalf("list public products failed: %d", rec.Code)
	}
	catList, _ := env.Data.(map[string]any)
	catItems, _ := catList["items"].([]any)
	if len(catItems) != 1 {
		t.Fatalf("expected 1 product matching %s, got %d", suffix, len(catItems))
	}
	listProd, _ := catItems[0].(map[string]any)
	listImgs, _ := listProd["images"].([]any)
	if len(listImgs) != 3 {
		t.Fatalf("expected 3 images on GET /products, got %d", len(listImgs))
	}

	// Update validation: 0 images -> 422, 6 images -> 422, 2 string URLs -> 200
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/products/"+prodIDStr, adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Produk Admin " + suffix, "slug": slug, "tag": "NEW_DROP",
		"images":   []string{},
		"variants": []map[string]any{},
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 when updating with 0 images, got %d", rec.Code)
	}
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/products/"+prodIDStr, adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Produk Admin " + suffix, "slug": slug, "tag": "NEW_DROP",
		"images": []string{
			"/images/prod-01-ruffle.png", "/images/prod-02-baggy-yuka.png", "/images/prod-03-tunic.png",
			"/images/prod-04-cardigan.png", "/images/prod-04-jacket-fleece.png", "/images/prod-02-flare.png",
		},
		"variants": []map[string]any{},
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 when updating with 6 images, got %d", rec.Code)
	}
	rec, env = doJSON(t, router, http.MethodPatch, "/api/v1/admin/products/"+prodIDStr, adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Produk Admin " + suffix, "slug": slug, "tag": "NEW_DROP",
		"images":   []string{"/images/prod-02-flare.png", "/images/prod-01-ruffle.png"},
		"variants": []map[string]any{},
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 updating with 2 string image URLs, got %d body=%s", rec.Code, rec.Body.String())
	}
	updProd, _ := env.Data.(map[string]any)
	updImgs, _ := updProd["images"].([]any)
	if len(updImgs) != 2 {
		t.Fatalf("expected 2 images after update, got %d", len(updImgs))
	}
	if updImgs[0].(map[string]any)["image_url"] != "/images/prod-02-flare.png" {
		t.Fatalf("expected updated cover to be prod-02-flare.png, got %+v", updImgs[0])
	}

	// Duplicate SKU -> 409
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/admin/products", adminTok, nil, map[string]any{
		"category_id": catID.String(), "name": "Dup SKU", "slug": slug + "-dup", "tag": "REGULAR",
		"images":   []string{upURL},
		"variants": []map[string]any{{"sku": sku, "color_name": "Rose", "size_label": "4T", "weight_grams": 200, "price_regular": 150000, "price_vip": 130000, "stock_qty": 5}},
	})
	if rec.Code != 409 {
		t.Fatalf("expected 409 duplicate SKU, got %d body=%s", rec.Code, rec.Body.String())
	}

	// Archive product toggle
	rec, env = doJSON(t, router, http.MethodDelete, "/api/v1/admin/products/"+prodIDStr, adminTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("archive product failed: %d", rec.Code)
	}

	// 4. Voucher CRUD + duplicate UPPER(code) -> 409
	vCode := "B8VCH" + strings.ToUpper(suffix[:4])
	now := time.Now().UTC()
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/admin/vouchers", adminTok, nil, map[string]any{
		"code": vCode, "title": "Voucher Test B8", "description": "Testing",
		"discount_type": "FIXED", "discount_value": 15000, "min_order_amount": 100000,
		"target_role": "ALL_MEMBERS", "starts_at": now.Add(-time.Hour), "ends_at": now.Add(24 * time.Hour),
	})
	if rec.Code != 201 {
		t.Fatalf("create voucher failed: %d %s", rec.Code, rec.Body.String())
	}
	vData, _ := env.Data.(map[string]any)
	vIDStr, _ := vData["id"].(string)
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM vouchers WHERE id = $1`, vIDStr)
		_, _ = pool.Exec(context.Background(), `DELETE FROM audit_logs WHERE entity_id = $1`, vCode)
	})
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/admin/vouchers", adminTok, nil, map[string]any{
		"code": strings.ToLower(vCode), "title": "Dup", "discount_type": "FIXED", "discount_value": 10000,
		"target_role": "ALL_MEMBERS", "starts_at": now.Add(-time.Hour), "ends_at": now.Add(24 * time.Hour),
	})
	if rec.Code != 409 {
		t.Fatalf("expected 409 duplicate voucher code, got %d", rec.Code)
	}

	// 5. CMS FAQ create/update/delete
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/admin/cms/faqs", adminTok, nil, map[string]any{
		"category": "Test B8", "question": "FAQ Uji " + suffix, "answer": "Jawaban uji otomatis.", "sort_order": 99,
	})
	if rec.Code != 201 {
		t.Fatalf("create faq failed: %d %s", rec.Code, rec.Body.String())
	}
	fData, _ := env.Data.(map[string]any)
	fIDStr, _ := fData["id"].(string)
	rec, _ = doJSON(t, router, http.MethodDelete, "/api/v1/admin/cms/faqs/"+fIDStr, adminTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("delete faq failed: %d", rec.Code)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM audit_logs WHERE entity_id = $1`, fIDStr)
	})

	// 6. Category auto-slug without slug/image_url + unique collision handling + delete
	catName := "Setelan Pesta " + suffix
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/admin/cms/categories", adminTok, nil, map[string]any{
		"name": catName, "sort_order": 9, "is_active": true,
	})
	if rec.Code != 201 {
		t.Fatalf("create category without slug failed: %d %s", rec.Code, rec.Body.String())
	}
	cat1, _ := env.Data.(map[string]any)
	cat1ID, _ := cat1["id"].(string)
	cat1Slug, _ := cat1["slug"].(string)
	expectedSlugPrefix := "setelan-pesta-" + strings.ToLower(suffix)
	if cat1Slug != expectedSlugPrefix {
		t.Fatalf("expected auto-slug %q, got %q", expectedSlugPrefix, cat1Slug)
	}
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/admin/cms/categories", adminTok, nil, map[string]any{
		"name": catName, "sort_order": 10,
	})
	if rec.Code != 201 {
		t.Fatalf("create duplicate-name category failed: %d %s", rec.Code, rec.Body.String())
	}
	cat2, _ := env.Data.(map[string]any)
	cat2ID, _ := cat2["id"].(string)
	cat2Slug, _ := cat2["slug"].(string)
	if cat2Slug == cat1Slug || !strings.HasPrefix(cat2Slug, expectedSlugPrefix+"-") {
		t.Fatalf("expected unique suffixed slug for second category, got %q", cat2Slug)
	}
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/cms/categories/"+cat1ID, adminTok, nil, map[string]any{
		"name": catName + " Edit", "sort_order": 8, "is_active": false,
	})
	if rec.Code != 200 {
		t.Fatalf("update category without slug failed: %d %s", rec.Code, rec.Body.String())
	}
	rec, _ = doJSON(t, router, http.MethodDelete, "/api/v1/admin/cms/categories/"+cat1ID, adminTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("delete category 1 failed: %d", rec.Code)
	}
	rec, _ = doJSON(t, router, http.MethodDelete, "/api/v1/admin/cms/categories/"+cat2ID, adminTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("delete category 2 failed: %d", rec.Code)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(context.Background(), `DELETE FROM audit_logs WHERE entity_id IN ($1, $2)`, cat1ID, cat2ID)
	})

	// 7. Storefront returns 3+ active banners ordered by sort_order ASC
	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/storefront", "", nil, nil)
	if rec.Code != 200 {
		t.Fatalf("GET /api/v1/storefront failed: %d", rec.Code)
	}
	sfData, _ := env.Data.(map[string]any)
	sfBanners, _ := sfData["banners"].([]any)
	if len(sfBanners) < 3 {
		t.Fatalf("expected at least 3 active banners on /api/v1/storefront, got %d", len(sfBanners))
	}
	prevOrder := int32(-1)
	for i, rawB := range sfBanners {
		bm, _ := rawB.(map[string]any)
		ordF, _ := bm["sort_order"].(float64)
		ord := int32(ordF)
		if ord < prevOrder {
			t.Fatalf("banners not sorted ASC at index %d: %d < %d", i, ord, prevOrder)
		}
		prevOrder = ord
	}

	// 8. Verify legging-flare-rib-oat has 3 ordered images with descriptive alt_text, colors, & 3 related_products
	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/products/legging-flare-rib-oat", "", nil, nil)
	if rec.Code != 200 {
		t.Fatalf("GET /api/v1/products/legging-flare-rib-oat failed: %d", rec.Code)
	}
	oatData, _ := env.Data.(map[string]any)
	oatImgs, _ := oatData["images"].([]any)
	if len(oatImgs) != 3 {
		t.Fatalf("expected 3 images on legging-flare-rib-oat, got %d", len(oatImgs))
	}
	for i, rawIm := range oatImgs {
		im, _ := rawIm.(map[string]any)
		alt, _ := im["alt_text"].(string)
		if strings.TrimSpace(alt) == "" {
			t.Fatalf("expected non-empty alt_text on legging-flare-rib-oat image %d", i)
		}
	}
	oatColors, _ := oatData["colors"].([]any)
	if len(oatColors) < 2 {
		t.Fatalf("expected at least 2 colors on legging-flare-rib-oat, got %d", len(oatColors))
	}
	oatRel, _ := oatData["related_products"].([]any)
	if len(oatRel) != 3 {
		t.Fatalf("expected exactly 3 related_products on legging-flare-rib-oat, got %d", len(oatRel))
	}
}

func TestBatch8AdminOrdersLockingCustomersExportAndSettings(t *testing.T) {
	router, pool, _, cleanup := setupBatch8Env(t)
	defer cleanup()
	ctx := context.Background()
	testStart := time.Now().UTC().Add(-time.Second)
	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM audit_logs WHERE created_at >= $1 AND actor_username = 'admin_kofu'`, testStart); err != nil {
			t.Errorf("cleanup batch8 order/customer audit_logs: %v", err)
		}
	})

	adminTok := loginUser(t, router, "admin_kofu", "Kofu1234")
	_, varID, _ := createTempProductWithStock(t, pool, 10, 150_000, 130_000, nil, nil)
	custID, _, custTok, custAddr := createTempBuyer(t, pool, router, "MEMBER", 0)

	// Query cust WA and test search normalization 08xxx -> 628xxx
	var custWa string
	_ = pool.QueryRow(ctx, `SELECT wa_number FROM users WHERE id = $1`, custID).Scan(&custWa)
	waLocal := "0" + strings.TrimPrefix(custWa, "62")
	rec, env := doJSON(t, router, http.MethodGet, "/api/v1/admin/customers?q="+waLocal, adminTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("search customer by WA failed: %d", rec.Code)
	}
	cData, _ := env.Data.(map[string]any)
	cItems, _ := cData["items"].([]any)
	if len(cItems) == 0 {
		t.Fatalf("expected customer match for normalized WA %s", waLocal)
	}

	// Tier override requires reason
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/customers/"+custID.String()+"/tier", adminTok, nil, map[string]any{"role": "MEMBER_VIP", "reason": ""})
	if rec.Code != 422 {
		t.Fatalf("expected 422 override without reason, got %d", rec.Code)
	}
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/customers/"+custID.String()+"/tier", adminTok, nil, map[string]any{"role": "MEMBER_VIP", "reason": "Apresiasi loyalitas test"})
	if rec.Code != 200 {
		t.Fatalf("override tier failed: %d %s", rec.Code, rec.Body.String())
	}

	// Settings: raising vip_threshold_amount does NOT demote existing MEMBER_VIP (grandfathered!)
	origThreshold := int64(2_500_000)
	defer func() {
		_, _ = pool.Exec(context.Background(), `UPDATE app_settings SET value_json = to_jsonb($1::bigint) WHERE key = 'vip_threshold_amount'`, origThreshold)
	}()
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/settings", adminTok, nil, map[string]any{"vip_threshold_amount": 9_900_000})
	if rec.Code != 200 {
		t.Fatalf("update settings failed: %d %s", rec.Code, rec.Body.String())
	}
	var stillRole string
	_ = pool.QueryRow(ctx, `SELECT role FROM users WHERE id = $1`, custID).Scan(&stillRole)
	if stillRole != "MEMBER_VIP" {
		t.Fatalf("expected grandfathered MEMBER_VIP, got %s", stillRole)
	}

	// Export WA CSV + verify audit log recorded
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/customers/export-wa", nil)
	req.Header.Set("Authorization", "Bearer "+adminTok)
	wCSV := httptest.NewRecorder()
	router.ServeHTTP(wCSV, req)
	if wCSV.Code != 200 || !strings.Contains(wCSV.Header().Get("Content-Type"), "text/csv") {
		t.Fatalf("export CSV failed: %d %s", wCSV.Code, wCSV.Header().Get("Content-Type"))
	}
	if !strings.Contains(wCSV.Body.String(), "nama,username,wa_number,role,lifetime_spend") || !strings.Contains(wCSV.Body.String(), custWa) {
		t.Fatalf("unexpected CSV body: %s", wCSV.Body.String())
	}
	var exportAudCount int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE action = 'EXPORT_WA_CSV'`).Scan(&exportAudCount)
	if exportAudCount == 0 {
		t.Fatal("expected EXPORT_WA_CSV in audit_logs")
	}

	// Admin Order Lifecycle + Optimistic Lock
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/cart/items", custTok, nil, map[string]any{"variant_id": varID.String(), "qty": 2})
	if rec.Code != 200 {
		t.Fatalf("add cart failed: %d", rec.Code)
	}
	code, ordData, raw := postOrderWithIdem(t, router, custTok, uuid.NewString(), map[string]any{
		"address_id": custAddr.String(), "courier_code": "jne", "courier_service": "REG", "payment_method": "qris",
	})
	if code != 201 {
		t.Fatalf("create order failed: %d %s", code, raw)
	}
	ordID, _ := ordData["id"].(string)
	// Mark PAID via mock sync
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+ordID+"/sync-payment", custTok, nil, map[string]any{"mock_action": "mark_paid"})
	if rec.Code != 200 {
		t.Fatalf("mock mark_paid failed: %d", rec.Code)
	}
	paidData, _ := env.Data.(map[string]any)
	verF, _ := paidData["version"].(float64)
	ver := int32(verF)

	// Wrong version -> 409 OPTIMISTIC_LOCK_CONFLICT
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/process", adminTok, nil, map[string]any{"version": ver + 99})
	if rec.Code != 409 {
		t.Fatalf("expected 409 optimistic lock conflict, got %d", rec.Code)
	}

	// Process PAID -> PROCESSED
	rec, env = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/process", adminTok, nil, map[string]any{"version": ver})
	if rec.Code != 200 {
		t.Fatalf("process order failed: %d %s", rec.Code, rec.Body.String())
	}
	procData, _ := env.Data.(map[string]any)
	ver = int32(procData["version"].(float64))

	// Ship without resi -> 422
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/ship", adminTok, nil, map[string]any{
		"version": ver, "courier_code": "jne", "courier_service": "REG", "tracking_number": "",
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 empty tracking_number, got %d", rec.Code)
	}

	// Ship valid -> SHIPPED + auto_complete_at populated
	rec, env = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/ship", adminTok, nil, map[string]any{
		"version": ver, "courier_code": "jne", "courier_service": "REG", "tracking_number": "JP-B8-001",
	})
	if rec.Code != 200 {
		t.Fatalf("ship order failed: %d %s", rec.Code, rec.Body.String())
	}
	shipData, _ := env.Data.(map[string]any)
	if shipData["auto_complete_at"] == nil {
		t.Fatal("expected auto_complete_at set on ship")
	}
	ver = int32(shipData["version"].(float64))

	// Hold without reason -> 422
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/hold", adminTok, nil, map[string]any{
		"version": ver, "is_auto_complete_held": true, "reason": "",
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 hold without reason, got %d", rec.Code)
	}
	rec, env = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/hold", adminTok, nil, map[string]any{
		"version": ver, "is_auto_complete_held": true, "reason": "Komplain paket tertahan kurir",
	})
	if rec.Code != 200 {
		t.Fatalf("hold order failed: %d", rec.Code)
	}
	holdData, _ := env.Data.(map[string]any)
	ver = int32(holdData["version"].(float64))

	// Admin cancel restores stock
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/admin/orders/"+ordID+"/cancel", adminTok, nil, map[string]any{
		"version": ver, "reason": "Paket retur ekspedisi",
	})
	if rec.Code != 200 {
		t.Fatalf("admin cancel failed: %d %s", rec.Code, rec.Body.String())
	}
	var stockNow int32
	_ = pool.QueryRow(ctx, `SELECT stock_qty FROM product_variants WHERE id = $1`, varID).Scan(&stockNow)
	if stockNow != 10 {
		t.Fatalf("expected stock restored to 10 after admin cancel, got %d", stockNow)
	}
}

func TestBatch8BackgroundWorkerSkipLocked(t *testing.T) {
	router, pool, _, cleanup := setupBatch8Env(t)
	defer cleanup()
	ctx := context.Background()
	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	w := worker.New(pool, log)

	_, varID, _ := createTempProductWithStock(t, pool, 10, 200_000, 180_000, nil, nil)
	uID, _, tok, addr := createTempBuyer(t, pool, router, "MEMBER", 2_400_000)

	// 1. Auto-Expire test
	rec, _ := doJSON(t, router, http.MethodPost, "/api/v1/cart/items", tok, nil, map[string]any{"variant_id": varID.String(), "qty": 3})
	if rec.Code != 200 {
		t.Fatalf("add cart expire test failed: %d", rec.Code)
	}
	code, ordExp, _ := postOrderWithIdem(t, router, tok, uuid.NewString(), map[string]any{
		"address_id": addr.String(), "courier_code": "jne", "courier_service": "REG", "payment_method": "qris",
	})
	if code != 201 {
		t.Fatalf("create expire order failed: %d", code)
	}
	expOrderID, _ := ordExp["id"].(string)
	_, _ = pool.Exec(ctx, `UPDATE orders SET expires_at = NOW() - interval '5 minutes' WHERE id = $1`, expOrderID)

	if _, err := w.RunAutoExpire(ctx); err != nil {
		t.Fatalf("RunAutoExpire error: %v", err)
	}
	var expStatus string
	_ = pool.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1`, expOrderID).Scan(&expStatus)
	if expStatus != "EXPIRED" {
		t.Fatalf("expected EXPIRED after worker, got %s", expStatus)
	}
	var stockAfterExp int32
	_ = pool.QueryRow(ctx, `SELECT stock_qty FROM product_variants WHERE id = $1`, varID).Scan(&stockAfterExp)
	if stockAfterExp != 10 {
		t.Fatalf("expected stock restored to 10 after auto-expire, got %d", stockAfterExp)
	}

	// 2. Auto-Complete test (skips HELD, completes due non-held & upgrades VIP)
	heldID := uuid.New()
	dueID := uuid.New()
	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM orders WHERE id IN ($1, $2)`, heldID, dueID); err != nil {
			t.Errorf("cleanup batch8 worker orders: %v", err)
		}
	})
	addrJSON := []byte(`{"label":"Test","recipient_name":"T","phone":"6281200000000","province_name":"DKI","city_name":"Jaksel","district_name":"Kebayoran","postal_code":"12110","address_detail":"Jl Test"}`)
	_, err := pool.Exec(ctx, `
		INSERT INTO orders (id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, shipping_address_json, courier_code, courier_service, expires_at, shipped_at, auto_complete_at, is_auto_complete_held)
		VALUES
		($1, $3, $5, 'SHIPPED', 'MEMBER', 150000, 0, 12000, 162000, 150000, $6, 'jne', 'REG', NOW() - interval '5 days', NOW() - interval '6 days', NOW() - interval '1 hour', TRUE),
		($2, $4, $5, 'SHIPPED', 'MEMBER', 150000, 0, 12000, 162000, 150000, $6, 'jne', 'REG', NOW() - interval '5 days', NOW() - interval '6 days', NOW() - interval '1 hour', FALSE)
	`, heldID, dueID, "KFU-B8-H-"+heldID.String()[:6], "KFU-B8-D-"+dueID.String()[:6], uID, addrJSON)
	if err != nil {
		t.Fatalf("insert shipped test orders: %v", err)
	}
	if _, err := w.RunAutoComplete(ctx); err != nil {
		t.Fatalf("RunAutoComplete error: %v", err)
	}
	var heldStatus, dueStatus, userRole string
	_ = pool.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1`, heldID).Scan(&heldStatus)
	_ = pool.QueryRow(ctx, `SELECT status FROM orders WHERE id = $1`, dueID).Scan(&dueStatus)
	_ = pool.QueryRow(ctx, `SELECT role FROM users WHERE id = $1`, uID).Scan(&userRole)
	if heldStatus != "SHIPPED" {
		t.Fatalf("held order MUST stay SHIPPED, got %s", heldStatus)
	}
	if dueStatus != "COMPLETED" {
		t.Fatalf("due order must be COMPLETED, got %s", dueStatus)
	}
	if userRole != "MEMBER_VIP" {
		var sp int64
		var rawThresh []byte
		_ = pool.QueryRow(ctx, `SELECT lifetime_spend FROM users WHERE id = $1`, uID).Scan(&sp)
		_ = pool.QueryRow(ctx, `SELECT value_json FROM app_settings WHERE key = 'vip_threshold_amount'`).Scan(&rawThresh)
		t.Fatalf("expected auto-upgrade to MEMBER_VIP, got %s (spend=%d, thresh=%s)", userRole, sp, string(rawThresh))
	}

	// 3. Cleanup test (order > 30 days deleted)
	_, _ = pool.Exec(ctx, `UPDATE orders SET updated_at = NOW() - interval '40 days' WHERE id = $1`, expOrderID)
	if _, err := w.RunCleanup(ctx); err != nil {
		t.Fatalf("RunCleanup error: %v", err)
	}
	var cleanedCount int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM orders WHERE id = $1`, expOrderID).Scan(&cleanedCount)
	if cleanedCount != 0 {
		t.Fatalf("expected old EXPIRED order deleted by cleanup, found %d", cleanedCount)
	}
}
