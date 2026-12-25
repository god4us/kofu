package server_test

import (
	"bytes"
	"context"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"kofu-backend/internal/config"
	"kofu-backend/internal/platform/db"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/platform/security"
	"kofu-backend/internal/server"
)

func setupBatch7Env(t *testing.T) (http.Handler, *pgxpool.Pool, string, func()) {
	t.Helper()
	_ = godotenv.Load("../../.env")

	if os.Getenv("DATABASE_URL") == "" {
		t.Fatal("DATABASE_URL must be configured for Batch 7 integration tests")
	}

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("config.Load: %v", err)
	}
	cfg.AppEnv = "development"
	cfg.WAProvider = "mock"
	cfg.ShippingProvider = "mock"
	cfg.PaymentProvider = "mock"
	testWebhookKey := "unit-test-webhook-key-kofu-batch7"
	cfg.MidtransServerKey = testWebhookKey

	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		t.Fatalf("PostgreSQL unavailable: %v", err)
	}

	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	router := server.NewRouter(cfg, pool, log)
	t.Cleanup(pool.Close)

	return router, pool, testWebhookKey, func() {}
}

func loginUser(t *testing.T, router http.Handler, identifier, password string) string {
	t.Helper()
	rec, env := doJSON(t, router, http.MethodPost, "/api/v1/auth/login", "", nil, map[string]any{
		"identifier": identifier,
		"password":   password,
	})
	if rec.Code != 200 {
		t.Fatalf("login failed for %s: %d %s", identifier, rec.Code, rec.Body.String())
	}
	dm, ok := env.Data.(map[string]any)
	if !ok {
		t.Fatalf("login data invalid for %s", identifier)
	}
	token, _ := dm["access_token"].(string)
	if token == "" {
		t.Fatalf("empty access_token for %s", identifier)
	}
	return token
}

func createTempBuyer(t *testing.T, pool *pgxpool.Pool, router http.Handler, role string, spend int64) (uuid.UUID, string, string, uuid.UUID) {
	t.Helper()
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	username := "b7_" + suffix
	wa := "62858" + fmt.Sprintf("%08d", time.Now().UnixNano()%100_000_000)

	hash, err := security.HashPassword("Kofu1234")
	if err != nil {
		t.Fatalf("hash pwd: %v", err)
	}

	var userID uuid.UUID
	err = pool.QueryRow(ctx, `
		INSERT INTO users (full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend)
		VALUES ($1, $2, $3, $4, $5, 'ACTIVE', TRUE, $6)
		RETURNING id
	`, "Buyer "+suffix, username, wa, hash, role, spend).Scan(&userID)
	if err != nil {
		t.Fatalf("insert temp buyer: %v", err)
	}

	var addrID uuid.UUID
	err = pool.QueryRow(ctx, `
		INSERT INTO user_addresses (user_id, label, recipient_name, phone, province_id, province_name, city_id, city_name, district_id, district_name, postal_code, address_detail, is_default)
		VALUES ($1, 'Rumah Test', 'Tester', $2, '31', 'DKI Jakarta', '3174', 'Jakarta Selatan', '3174010', 'Kebayoran Baru', '12110', 'Jl. Testing No. 123 Jakarta', TRUE)
		RETURNING id
	`, userID, wa).Scan(&addrID)
	if err != nil {
		t.Fatalf("insert temp addr: %v", err)
	}

	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM orders WHERE user_id = $1`, userID); err != nil {
			t.Errorf("cleanup temp buyer orders (%s): %v", username, err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM audit_logs WHERE actor_id = $1 OR entity_id = $2`, userID, userID.String()); err != nil {
			t.Errorf("cleanup temp buyer audit_logs (%s): %v", username, err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM users WHERE id = $1`, userID); err != nil {
			t.Errorf("cleanup temp buyer user (%s): %v", username, err)
		}
	})

	token := loginUser(t, router, username, "Kofu1234")
	return userID, username, token, addrID
}

func createTempProductWithStock(t *testing.T, pool *pgxpool.Pool, stock int32, priceReg, priceVip int64, vipAt, pubAt *time.Time) (uuid.UUID, uuid.UUID, string) {
	t.Helper()
	ctx := context.Background()
	suffix := uuid.NewString()[:8]

	var catID uuid.UUID
	if err := pool.QueryRow(ctx, `SELECT id FROM categories WHERE is_active = TRUE ORDER BY sort_order ASC LIMIT 1`).Scan(&catID); err != nil {
		t.Fatalf("get category: %v", err)
	}

	slug := "b7-prod-" + suffix
	sku := "B7-SKU-" + suffix
	var prodID, varID uuid.UUID
	err := pool.QueryRow(ctx, `
		INSERT INTO products (category_id, name, slug, description, tag, vip_release_at, public_release_at, is_active)
		VALUES ($1, $2, $3, 'Produk pengujian Batch 7', 'NEW_DROP', $4, $5, TRUE)
		RETURNING id
	`, catID, "Produk Test "+suffix, slug, vipAt, pubAt).Scan(&prodID)
	if err != nil {
		t.Fatalf("insert temp product: %v", err)
	}

	err = pool.QueryRow(ctx, `
		INSERT INTO product_variants (product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active)
		VALUES ($1, $2, 'Rose', '#D595A2', '4T', 200, $3, $4, $5, TRUE)
		RETURNING id
	`, prodID, sku, priceReg, priceVip, stock).Scan(&varID)
	if err != nil {
		t.Fatalf("insert temp variant: %v", err)
	}

	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM cart_items WHERE variant_id IN (SELECT id FROM product_variants WHERE product_id = $1)`, prodID); err != nil {
			t.Errorf("cleanup temp product cart_items (%s): %v", slug, err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM order_items WHERE product_id = $1`, prodID); err != nil {
			t.Errorf("cleanup temp product order_items (%s): %v", slug, err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM audit_logs WHERE entity_id = $1`, prodID.String()); err != nil {
			t.Errorf("cleanup temp product audit_logs (%s): %v", slug, err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM products WHERE id = $1`, prodID); err != nil {
			t.Errorf("cleanup temp product (%s): %v", slug, err)
		}
	})

	return prodID, varID, slug
}

func postOrderWithIdem(t *testing.T, router http.Handler, token, idemKey string, body any) (int, map[string]any, string) {
	t.Helper()
	b, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal order body: %v", err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/orders", bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	if idemKey != "" {
		req.Header.Set("Idempotency-Key", idemKey)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	var env httpresp.Envelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode order response (%d): %v body=%s", rec.Code, err, rec.Body.String())
	}
	data, _ := env.Data.(map[string]any)
	return rec.Code, data, rec.Body.String()
}

func TestBatch7StorefrontCatalogFAQShippingVoucher(t *testing.T) {
	router, pool, _, cleanup := setupBatch7Env(t)
	defer cleanup()

	// 1. Storefront (GUEST & alias /storefront/home)
	for _, path := range []string{"/api/v1/storefront", "/api/v1/storefront/home"} {
		rec, env := doJSON(t, router, http.MethodGet, path, "", nil, nil)
		if rec.Code != 200 || !env.Success {
			t.Fatalf("GET %s failed: %d %s", path, rec.Code, rec.Body.String())
		}
		dm, _ := env.Data.(map[string]any)
		if dm["server_time"] == nil || dm["cs_wa_number"] == nil || dm["vip_threshold_amount"] == nil {
			t.Fatalf("missing storefront metadata fields: %+v", dm)
		}
	}

	// 2. Catalog filters & sort
	rec, env := doJSON(t, router, http.MethodGet, "/api/v1/products?in_stock_only=true&sort=price_asc&page=1&limit=5", "", nil, nil)
	if rec.Code != 200 || !env.Success {
		t.Fatalf("GET /products failed: %d %s", rec.Code, rec.Body.String())
	}
	catData, _ := env.Data.(map[string]any)
	items, _ := catData["items"].([]any)
	if len(items) == 0 {
		t.Fatal("expected seeded products in catalog")
	}

	// Invalid sort -> 422
	rec, _ = doJSON(t, router, http.MethodGet, "/api/v1/products?sort=invalid", "", nil, nil)
	if rec.Code != 422 {
		t.Fatalf("expected 422 on invalid sort, got %d", rec.Code)
	}

	// 3. FAQs
	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/faqs", "", nil, nil)
	if rec.Code != 200 || !env.Success {
		t.Fatalf("GET /faqs failed: %d %s", rec.Code, rec.Body.String())
	}

	// 4. Shipping destinations validation & rates caching
	rec, _ = doJSON(t, router, http.MethodGet, "/api/v1/shipping/destinations?q=ab", "", nil, nil)
	if rec.Code != 422 {
		t.Fatalf("expected 422 for short destination query, got %d", rec.Code)
	}
	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/shipping/destinations?q=bandung", "", nil, nil)
	if rec.Code != 200 || !env.Success {
		t.Fatalf("expected 200 destinations, got %d %s", rec.Code, rec.Body.String())
	}

	_, _, memTok, memAddr := createTempBuyer(t, pool, router, "MEMBER", 0)
	_, _, vipTok, _ := createTempBuyer(t, pool, router, "MEMBER_VIP", 3_000_000)

	// Clear cache for deterministic miss -> hit check
	_, _ = pool.Exec(context.Background(), `DELETE FROM shipping_rate_cache`)
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/shipping/rates", memTok, nil, map[string]any{"address_id": memAddr.String()})
	if rec.Code != 200 {
		t.Fatalf("shipping rates 1st call failed: %d %s", rec.Code, rec.Body.String())
	}
	s1, _ := env.Data.(map[string]any)
	if hit, _ := s1["cache_hit"].(bool); hit {
		t.Fatal("expected first shipping rate call to be cache miss")
	}
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/shipping/rates", memTok, nil, map[string]any{"address_id": memAddr.String()})
	if rec.Code != 200 {
		t.Fatalf("shipping rates 2nd call failed: %d %s", rec.Code, rec.Body.String())
	}
	s2, _ := env.Data.(map[string]any)
	if hit, _ := s2["cache_hit"].(bool); !hit {
		t.Fatal("expected second shipping rate call to be cache hit")
	}

	// 5. Vouchers active & validation matrix
	rec, _ = doJSON(t, router, http.MethodGet, "/api/v1/vouchers/active", memTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("GET /vouchers/active failed: %d", rec.Code)
	}
	// Not found -> 404
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/vouchers/validate", memTok, nil, map[string]any{"code": "TIDAKADA99", "subtotal": 300000})
	if rec.Code != 404 {
		t.Fatalf("expected 404 unknown voucher, got %d", rec.Code)
	}
	// Expired -> 409
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/vouchers/validate", memTok, nil, map[string]any{"code": "DESEMBER5", "subtotal": 300000})
	if rec.Code != 409 {
		t.Fatalf("expected 409 expired voucher, got %d", rec.Code)
	}
	// VIP_ONLY -> 403 for MEMBER, 200 for MEMBER_VIP
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/vouchers/validate", memTok, nil, map[string]any{"code": "VIP25", "subtotal": 300000})
	if rec.Code != 403 {
		t.Fatalf("expected 403 VIP_ONLY voucher for MEMBER, got %d body=%s", rec.Code, rec.Body.String())
	}
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/vouchers/validate", vipTok, nil, map[string]any{"code": "VIP25", "subtotal": 300000})
	if rec.Code != 200 {
		t.Fatalf("expected 200 VIP_ONLY voucher for MEMBER_VIP, got %d body=%s", rec.Code, rec.Body.String())
	}
	// Min order not met -> 409
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/vouchers/validate", memTok, nil, map[string]any{"code": "KOFU10", "subtotal": 50000})
	if rec.Code != 409 {
		t.Fatalf("expected 409 min order not met, got %d", rec.Code)
	}
}

func TestBatch7TieredDropAndRBAC(t *testing.T) {
	router, pool, _, cleanup := setupBatch7Env(t)
	defer cleanup()

	now := time.Now().UTC()
	vipPast := now.Add(-1 * time.Hour)
	pubFuture := now.Add(5 * time.Hour)
	vipFuture := now.Add(5 * time.Hour)
	pubLater := now.Add(10 * time.Hour)

	_, vipVarID, vipSlug := createTempProductWithStock(t, pool, 5, 150_000, 125_000, &vipPast, &pubFuture)
	_, soonVarID, _ := createTempProductWithStock(t, pool, 5, 150_000, 125_000, &vipFuture, &pubLater)

	_, _, memTok, memAddr := createTempBuyer(t, pool, router, "MEMBER", 0)
	_, _, vipTok, _ := createTempBuyer(t, pool, router, "MEMBER_VIP", 3_000_000)
	adminTok := loginUser(t, router, "admin_kofu", "Kofu1234")

	// Product detail flags per role
	rec, env := doJSON(t, router, http.MethodGet, "/api/v1/products/"+vipSlug, memTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("get vip product as MEMBER failed: %d", rec.Code)
	}
	pd, _ := env.Data.(map[string]any)
	if canBuy, _ := pd["can_purchase"].(bool); canBuy {
		t.Fatal("MEMBER must not be able to purchase VIP_EARLY_ACCESS product")
	}
	if pd["purchase_block_reason"] != "VIP_ACCESS_REQUIRED" {
		t.Fatalf("expected VIP_ACCESS_REQUIRED, got %v", pd["purchase_block_reason"])
	}

	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/products/"+vipSlug, vipTok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("get vip product as MEMBER_VIP failed: %d", rec.Code)
	}
	pdVIP, _ := env.Data.(map[string]any)
	if canBuy, _ := pdVIP["can_purchase"].(bool); !canBuy {
		t.Fatal("MEMBER_VIP must be able to purchase VIP_EARLY_ACCESS product")
	}
	if dp, _ := pdVIP["display_price"].(float64); int64(dp) != 125_000 {
		t.Fatalf("expected VIP display_price 125000, got %v", pdVIP["display_price"])
	}

	// Cart restrictions
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/cart/items", memTok, nil, map[string]any{"variant_id": vipVarID.String(), "qty": 1})
	if rec.Code != 403 {
		t.Fatalf("expected 403 MEMBER add VIP_EARLY_ACCESS, got %d", rec.Code)
	}
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/cart/items", vipTok, nil, map[string]any{"variant_id": soonVarID.String(), "qty": 1})
	if rec.Code != 403 {
		t.Fatalf("expected 403 VIP add COMING_SOON, got %d", rec.Code)
	}
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/cart/items", vipTok, nil, map[string]any{"variant_id": vipVarID.String(), "qty": 1})
	if rec.Code != 200 {
		t.Fatalf("expected 200 VIP add VIP_EARLY_ACCESS, got %d body=%s", rec.Code, rec.Body.String())
	}

	// Cart merge clamping & skipping
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/cart/merge", memTok, nil, map[string]any{
		"items": []map[string]any{
			{"variant_id": vipVarID.String(), "qty": 1},
			{"variant_id": soonVarID.String(), "qty": 2},
		},
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 cart merge, got %d body=%s", rec.Code, rec.Body.String())
	}
	mData, _ := env.Data.(map[string]any)
	msgs, _ := mData["clamped_messages"].([]any)
	if len(msgs) < 2 {
		t.Fatalf("expected clamped_messages for locked items, got %+v", mData)
	}

	// ADMIN blocked 403 on cart, shipping rates, and orders
	for _, tc := range []struct {
		method string
		path   string
		body   any
	}{
		{http.MethodGet, "/api/v1/cart", nil},
		{http.MethodPost, "/api/v1/cart/items", map[string]any{"variant_id": vipVarID.String(), "qty": 1}},
		{http.MethodPost, "/api/v1/shipping/rates", map[string]any{"address_id": memAddr.String()}},
		{http.MethodGet, "/api/v1/orders", nil},
		{http.MethodPost, "/api/v1/orders", map[string]any{"address_id": memAddr.String(), "courier_code": "jne", "courier_service": "REG", "payment_method": "qris"}},
	} {
		rec, _ = doJSON(t, router, tc.method, tc.path, adminTok, nil, tc.body)
		if rec.Code != 403 {
			t.Fatalf("expected 403 for ADMIN %s %s, got %d", tc.method, tc.path, rec.Code)
		}
	}
}

func TestBatch7ConcurrencyAntiOversellAndIdempotency(t *testing.T) {
	router, pool, _, cleanup := setupBatch7Env(t)
	defer cleanup()

	// Create 1-stock OPEN product
	_, varID, _ := createTempProductWithStock(t, pool, 1, 100_000, 90_000, nil, nil)

	const contenders = 5
	type buyer struct {
		token  string
		addrID uuid.UUID
	}
	buyers := make([]buyer, contenders)
	for i := 0; i < contenders; i++ {
		_, _, tok, addr := createTempBuyer(t, pool, router, "MEMBER", 0)
		rec, _ := doJSON(t, router, http.MethodPost, "/api/v1/cart/items", tok, nil, map[string]any{
			"variant_id": varID.String(),
			"qty":        1,
		})
		if rec.Code != 200 {
			t.Fatalf("contender %d add cart failed: %d %s", i, rec.Code, rec.Body.String())
		}
		buyers[i] = buyer{token: tok, addrID: addr}
	}

	var okCount, conflictCount int32
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := 0; i < contenders; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			<-start
			code, _, _ := postOrderWithIdem(t, router, buyers[idx].token, uuid.NewString(), map[string]any{
				"address_id":      buyers[idx].addrID.String(),
				"courier_code":    "jne",
				"courier_service": "REG",
				"payment_method":  "qris",
			})
			switch code {
			case 201:
				atomic.AddInt32(&okCount, 1)
			case 409:
				atomic.AddInt32(&conflictCount, 1)
			default:
				t.Errorf("unexpected status from contender %d: %d", idx, code)
			}
		}(i)
	}
	close(start)
	wg.Wait()

	if okCount != 1 || conflictCount != 4 {
		t.Fatalf("anti-oversell failed: expected 1x201 and 4x409, got ok=%d conflict=%d", okCount, conflictCount)
	}

	var finalStock int32
	if err := pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id = $1`, varID).Scan(&finalStock); err != nil {
		t.Fatalf("query final stock: %v", err)
	}
	if finalStock != 0 {
		t.Fatalf("expected final stock 0, got %d", finalStock)
	}

	// Idempotency-Key test on a fresh 5-stock product
	_, varID2, _ := createTempProductWithStock(t, pool, 5, 120_000, 100_000, nil, nil)
	_, _, tok, addr := createTempBuyer(t, pool, router, "MEMBER", 0)
	rec, _ := doJSON(t, router, http.MethodPost, "/api/v1/cart/items", tok, nil, map[string]any{
		"variant_id": varID2.String(),
		"qty":        2,
	})
	if rec.Code != 200 {
		t.Fatalf("add cart for idempotency failed: %d", rec.Code)
	}
	idemKey := uuid.NewString()
	orderPayload := map[string]any{
		"address_id":      addr.String(),
		"courier_code":    "jne",
		"courier_service": "REG",
		"payment_method":  "bca_va",
	}
	code1, data1, raw1 := postOrderWithIdem(t, router, tok, idemKey, orderPayload)
	if code1 != 201 {
		t.Fatalf("expected 201 first checkout, got %d %s", code1, raw1)
	}
	code2, data2, raw2 := postOrderWithIdem(t, router, tok, idemKey, orderPayload)
	if code2 != 201 {
		t.Fatalf("expected 201 replay checkout, got %d %s", code2, raw2)
	}
	if data1["id"] != data2["id"] || data1["order_number"] != data2["order_number"] {
		t.Fatalf("idempotency mismatch: %v vs %v", data1["id"], data2["id"])
	}
	var stockAfterIdem int32
	_ = pool.QueryRow(context.Background(), `SELECT stock_qty FROM product_variants WHERE id = $1`, varID2).Scan(&stockAfterIdem)
	if stockAfterIdem != 3 {
		t.Fatalf("expected stock decremented once (5->3), got %d", stockAfterIdem)
	}

	// Same Idempotency-Key with different payload -> 409 IDEMPOTENCY_CONFLICT
	codeDiff, _, _ := postOrderWithIdem(t, router, tok, idemKey, map[string]any{
		"address_id":      addr.String(),
		"courier_code":    "jnt",
		"courier_service": "EZ",
		"payment_method":  "qris",
	})
	if codeDiff != 409 {
		t.Fatalf("expected 409 IDEMPOTENCY_CONFLICT, got %d", codeDiff)
	}
}

func TestBatch7OrderLifecycleWebhookCancelReorderAndVIPUpgrade(t *testing.T) {
	router, pool, webhookKey, cleanup := setupBatch7Env(t)
	defer cleanup()

	ctx := context.Background()
	_, varID, _ := createTempProductWithStock(t, pool, 10, 200_000, 180_000, nil, nil)
	// Start user at lifetime_spend = 2,350,000 (threshold default 2,500,000)
	userID, _, tok, addr := createTempBuyer(t, pool, router, "MEMBER", 2_350_000)

	// 1. Create Order A -> Self-Cancel -> stock restored -> Reorder
	rec, _ := doJSON(t, router, http.MethodPost, "/api/v1/cart/items", tok, nil, map[string]any{"variant_id": varID.String(), "qty": 2})
	if rec.Code != 200 {
		t.Fatalf("add cart order A failed: %d", rec.Code)
	}
	codeA, dataA, rawA := postOrderWithIdem(t, router, tok, uuid.NewString(), map[string]any{
		"address_id": addr.String(), "courier_code": "jne", "courier_service": "REG", "payment_method": "qris",
	})
	if codeA != 201 {
		t.Fatalf("create order A failed: %d %s", codeA, rawA)
	}
	orderAID, _ := dataA["id"].(string)

	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderAID+"/cancel", tok, nil, map[string]any{"reason": "Berubah pikiran"})
	if rec.Code != 200 {
		t.Fatalf("cancel order A failed: %d %s", rec.Code, rec.Body.String())
	}
	var stockAfterCancel int32
	_ = pool.QueryRow(ctx, `SELECT stock_qty FROM product_variants WHERE id = $1`, varID).Scan(&stockAfterCancel)
	if stockAfterCancel != 10 {
		t.Fatalf("expected stock restored to 10 after self-cancel, got %d", stockAfterCancel)
	}

	// Reorder cancelled order -> copies item back to cart
	rec, env := doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderAID+"/reorder", tok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("reorder failed: %d %s", rec.Code, rec.Body.String())
	}
	roData, _ := env.Data.(map[string]any)
	added, _ := roData["added_items"].([]any)
	if len(added) != 1 {
		t.Fatalf("expected 1 added item from reorder, got %+v", roData)
	}

	// 2. Create Order B -> Webhook (bad sig 401, good sig 200, dup 200) -> Self-Cancel rejected 409
	codeB, dataB, rawB := postOrderWithIdem(t, router, tok, uuid.NewString(), map[string]any{
		"address_id": addr.String(), "courier_code": "jne", "courier_service": "REG", "payment_method": "qris",
	})
	if codeB != 201 {
		t.Fatalf("create order B failed: %d %s", codeB, rawB)
	}
	orderBID, _ := dataB["id"].(string)
	orderBNum, _ := dataB["order_number"].(string)
	grandB, _ := dataB["grand_total"].(float64)
	grossB := fmt.Sprintf("%d.00", int64(grandB))

	// Invalid webhook signature -> 401
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/webhooks/payment/midtrans", "", nil, map[string]any{
		"order_id": orderBNum, "status_code": "200", "gross_amount": grossB,
		"transaction_status": "settlement", "signature_key": "invalid-sig",
	})
	if rec.Code != 401 {
		t.Fatalf("expected 401 bad webhook sig, got %d", rec.Code)
	}

	// Valid webhook signature -> 200 PAID
	sum := sha512.Sum512([]byte(orderBNum + "200" + grossB + webhookKey))
	validSig := hex.EncodeToString(sum[:])
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/webhooks/payment/midtrans", "", nil, map[string]any{
		"order_id": orderBNum, "status_code": "200", "gross_amount": grossB,
		"transaction_status": "settlement", "signature_key": validSig,
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 valid webhook, got %d %s", rec.Code, rec.Body.String())
	}
	// Duplicate webhook -> 200 idempotent
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/webhooks/payment/midtrans", "", nil, map[string]any{
		"order_id": orderBNum, "status_code": "200", "gross_amount": grossB,
		"transaction_status": "settlement", "signature_key": validSig,
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 duplicate webhook, got %d", rec.Code)
	}

	// Cancel PAID order -> 409 INVALID_STATE_TRANSITION
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderBID+"/cancel", tok, nil, nil)
	if rec.Code != 409 {
		t.Fatalf("expected 409 cancelling PAID order, got %d", rec.Code)
	}
	// Reorder PAID order -> 409
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderBID+"/reorder", tok, nil, nil)
	if rec.Code != 409 {
		t.Fatalf("expected 409 reordering PAID order, got %d", rec.Code)
	}

	// 3. Test sync-payment rate limit 15s (429) & dev mark_paid
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/cart/items", tok, nil, map[string]any{"variant_id": varID.String(), "qty": 1})
	if rec.Code != 200 {
		t.Fatalf("add cart order C failed: %d", rec.Code)
	}
	codeC, dataC, rawC := postOrderWithIdem(t, router, tok, uuid.NewString(), map[string]any{
		"address_id": addr.String(), "courier_code": "jne", "courier_service": "REG", "payment_method": "qris",
	})
	if codeC != 201 {
		t.Fatalf("create order C failed: %d %s", codeC, rawC)
	}
	orderCID, _ := dataC["id"].(string)

	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderCID+"/sync-payment", tok, nil, map[string]any{"mock_action": "mark_paid"})
	if rec.Code != 200 {
		t.Fatalf("sync-payment mark_paid failed: %d %s", rec.Code, rec.Body.String())
	}
	cSync, _ := env.Data.(map[string]any)
	if cSync["status"] != "PAID" {
		t.Fatalf("expected order C PAID after mock sync, got %v", cSync["status"])
	}
	// Immediate second call -> 429
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderCID+"/sync-payment", tok, nil, nil)
	if rec.Code != 429 {
		t.Fatalf("expected 429 sync-payment cooldown, got %d", rec.Code)
	}

	// 4. Mark Order B SHIPPED (simulate Admin shipping) -> Complete Order B -> verify EXP excludes shipping + VIP auto-upgrade
	_, err := pool.Exec(ctx, `UPDATE orders SET status = 'SHIPPED', shipped_at = NOW(), auto_complete_at = NOW() + interval '5 days' WHERE id = $1`, orderBID)
	if err != nil {
		t.Fatalf("simulate SHIPPED: %v", err)
	}
	expectedExpEligF, _ := dataB["exp_eligible_amount"].(float64)
	expectedExpElig := int64(expectedExpEligF)
	shipCostF, _ := dataB["shipping_cost"].(float64)
	shipCost := int64(shipCostF)
	if shipCost <= 0 {
		t.Fatalf("expected positive shipping cost for test verification, got %d", shipCost)
	}

	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/orders/"+orderBID+"/complete", tok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("complete order B failed: %d %s", rec.Code, rec.Body.String())
	}
	compRes, _ := env.Data.(map[string]any)
	if upgraded, _ := compRes["upgraded_to_vip"].(bool); !upgraded {
		t.Fatalf("expected upgraded_to_vip=true, got %+v", compRes)
	}
	gotSpendF, _ := compRes["lifetime_spend"].(float64)
	gotSpend := int64(gotSpendF)
	if gotSpend != 2_350_000+expectedExpElig {
		t.Fatalf("EXP mismatch (must exclude shipping!): want %d got %d", 2_350_000+expectedExpElig, gotSpend)
	}

	// Verify tier_histories & notifications recorded
	var tierHistCount int
	_ = pool.QueryRow(ctx, `SELECT COUNT(*) FROM tier_histories WHERE user_id = $1 AND trigger_type = 'AUTO_UPGRADE' AND new_role = 'MEMBER_VIP'`, userID).Scan(&tierHistCount)
	if tierHistCount != 1 {
		t.Fatalf("expected 1 AUTO_UPGRADE tier_histories row, got %d", tierHistCount)
	}

	rec, env = doJSON(t, router, http.MethodGet, "/api/v1/notifications", tok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("GET /notifications failed: %d", rec.Code)
	}
	nData, _ := env.Data.(map[string]any)
	nItems, _ := nData["items"].([]any)
	if len(nItems) < 2 {
		t.Fatalf("expected ORDER_PAID and VIP_UPGRADED notifications, got %d", len(nItems))
	}
	firstNotif, _ := nItems[0].(map[string]any)
	firstNotifID, _ := firstNotif["id"].(string)
	rec, _ = doJSON(t, router, http.MethodPatch, "/api/v1/notifications/"+firstNotifID+"/read", tok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("PATCH notification read failed: %d", rec.Code)
	}
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/notifications/read-all", tok, nil, nil)
	if rec.Code != 200 {
		t.Fatalf("POST notifications read-all failed: %d", rec.Code)
	}
}
