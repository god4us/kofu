package server_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
)

func TestQ4Bugfixes_CartMergeWarningsAndShippingCachedAndRefreshBucket(t *testing.T) {
	router, pool, _, _ := setupBatch7Env(t)
	ctx := context.Background()

	// Helper to login seed member ibu_sari
	loginReq := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewBufferString(`{"identifier":"ibu_sari","password":"Kofu1234"}`))
	loginReq.Header.Set("Content-Type", "application/json")
	loginRec := httptest.NewRecorder()
	router.ServeHTTP(loginRec, loginReq)
	if loginRec.Code != http.StatusOK {
		t.Fatalf("login ibu_sari gagal: %d %s", loginRec.Code, loginRec.Body.String())
	}
	var loginEnv struct {
		Data struct {
			AccessToken string `json:"access_token"`
		} `json:"data"`
	}
	_ = json.Unmarshal(loginRec.Body.Bytes(), &loginEnv)
	token := loginEnv.Data.AccessToken

	// 1. BUG-006: POST /api/v1/cart/merge clamps qty > stock and returns non-empty warnings & clamped_messages
	var varID uuid.UUID
	var stockQty int32
	err := pool.QueryRow(ctx, `
		SELECT pv.id, pv.stock_qty
		FROM product_variants pv
		JOIN products p ON p.id = pv.product_id
		WHERE p.slug = 'legging-flare-rib-oat' AND pv.stock_qty > 0
		ORDER BY pv.stock_qty ASC
		LIMIT 1
	`).Scan(&varID, &stockQty)
	if err != nil {
		t.Fatalf("query open variant: %v", err)
	}

	mergeBody, _ := json.Marshal(map[string]any{
		"items": []map[string]any{
			{"variant_id": varID.String(), "qty": stockQty + 50},
		},
	})
	mergeReq := httptest.NewRequest(http.MethodPost, "/api/v1/cart/merge", bytes.NewReader(mergeBody))
	mergeReq.Header.Set("Content-Type", "application/json")
	mergeReq.Header.Set("Authorization", "Bearer "+token)
	mergeRec := httptest.NewRecorder()
	router.ServeHTTP(mergeRec, mergeReq)
	if mergeRec.Code != http.StatusOK {
		t.Fatalf("cart merge expected 200, got %d %s", mergeRec.Code, mergeRec.Body.String())
	}
	var mergeEnv struct {
		Data struct {
			ClampedMessages []string `json:"clamped_messages"`
			Warnings        []string `json:"warnings"`
		} `json:"data"`
	}
	if err := json.Unmarshal(mergeRec.Body.Bytes(), &mergeEnv); err != nil {
		t.Fatalf("unmarshal merge response: %v", err)
	}
	if len(mergeEnv.Data.Warnings) == 0 || len(mergeEnv.Data.ClampedMessages) == 0 {
		t.Fatalf("expected non-empty warnings & clamped_messages on clamp, got warnings=%v clamped=%v", mergeEnv.Data.Warnings, mergeEnv.Data.ClampedMessages)
	}

	// Clean up cart item after merge test
	delReq := httptest.NewRequest(http.MethodDelete, "/api/v1/cart/items/"+varID.String(), nil)
	delReq.Header.Set("Authorization", "Bearer "+token)
	delRec := httptest.NewRecorder()
	router.ServeHTTP(delRec, delReq)

	// 2. BUG-008: POST /api/v1/shipping/rates exposes explicit boolean "cached" (false then true)
	var addrID uuid.UUID
	if err := pool.QueryRow(ctx, `
		SELECT ua.id FROM user_addresses ua
		JOIN users u ON u.id = ua.user_id
		WHERE u.username = 'ibu_sari' LIMIT 1
	`).Scan(&addrID); err != nil {
		t.Fatalf("query address: %v", err)
	}
	_, _ = pool.Exec(ctx, `DELETE FROM shipping_rate_cache`)

	shipBody, _ := json.Marshal(map[string]any{"address_id": addrID.String()})
	s1Req := httptest.NewRequest(http.MethodPost, "/api/v1/shipping/rates", bytes.NewReader(shipBody))
	s1Req.Header.Set("Content-Type", "application/json")
	s1Req.Header.Set("Authorization", "Bearer "+token)
	s1Rec := httptest.NewRecorder()
	router.ServeHTTP(s1Rec, s1Req)

	s2Req := httptest.NewRequest(http.MethodPost, "/api/v1/shipping/rates", bytes.NewReader(shipBody))
	s2Req.Header.Set("Content-Type", "application/json")
	s2Req.Header.Set("Authorization", "Bearer "+token)
	s2Rec := httptest.NewRecorder()
	router.ServeHTTP(s2Rec, s2Req)

	var s1Env, s2Env struct {
		Data struct {
			Cached   bool `json:"cached"`
			CacheHit bool `json:"cache_hit"`
		} `json:"data"`
	}
	_ = json.Unmarshal(s1Rec.Body.Bytes(), &s1Env)
	_ = json.Unmarshal(s2Rec.Body.Bytes(), &s2Env)
	if s1Rec.Code != http.StatusOK || s2Rec.Code != http.StatusOK {
		t.Fatalf("shipping rates expected 200/200, got %d/%d", s1Rec.Code, s2Rec.Code)
	}
	if s1Env.Data.Cached != false || s2Env.Data.Cached != true || s2Env.Data.CacheHit != true {
		t.Fatalf("expected cached false->true, got s1=%+v s2=%+v", s1Env.Data, s2Env.Data)
	}

	// 3. BUG-002: POST /api/v1/auth/refresh has higher separate limiter (allows >30 reqs/min without 429)
	for i := 0; i < 40; i++ {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/refresh", nil)
		r.RemoteAddr = "203.0.113.77:54321"
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, r)
		if rec.Code == http.StatusTooManyRequests {
			t.Fatalf("auth/refresh hit 429 too early at call %d (expected separate 120/min limiter)", i+1)
		}
	}
}
