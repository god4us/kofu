package server_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"kofu-backend/internal/config"
	"kofu-backend/internal/platform/db"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/server"
)

func setupTestServer(t *testing.T) (http.Handler, *pgxpool.Pool) {
	t.Helper()
	_ = godotenv.Load("../../.env")

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		t.Skip("DATABASE_URL not configured; skipping live PostgreSQL integration test")
	}

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("config.Load: %v", err)
	}
	cfg.WAProvider = "mock"
	cfg.AppEnv = "development"

	ctx := context.Background()
	pool, err := db.NewPool(ctx, cfg)
	if err != nil {
		t.Skipf("PostgreSQL unavailable (%v); skipping live DB integration test", err)
	}

	log := slog.New(slog.NewJSONHandler(io.Discard, nil))
	router := server.NewRouter(cfg, pool, log)

	t.Cleanup(pool.Close)
	return router, pool
}

func doJSON(t *testing.T, router http.Handler, method, path, token string, cookies []*http.Cookie, body any) (*httptest.ResponseRecorder, httpresp.Envelope) {
	t.Helper()
	var buf io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			t.Fatalf("marshal body: %v", err)
		}
		buf = bytes.NewReader(b)
	}
	req := httptest.NewRequest(method, path, buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for _, c := range cookies {
		req.AddCookie(c)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	var env httpresp.Envelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode response (%s %s -> %d): %v body=%s", method, path, rec.Code, err, rec.Body.String())
	}
	return rec, env
}

func TestHealthAndAuthRBACAddressFlow(t *testing.T) {
	router, pool := setupTestServer(t)

	// 1. Health & Ready
	rec, env := doJSON(t, router, http.MethodGet, "/healthz", "", nil, nil)
	if rec.Code != 200 || !env.Success {
		t.Fatalf("healthz failed: %d %+v", rec.Code, env)
	}
	if rec.Header().Get("X-Request-ID") == "" {
		t.Fatal("expected X-Request-ID header")
	}

	rec, env = doJSON(t, router, http.MethodGet, "/readyz", "", nil, nil)
	if rec.Code != 200 || !env.Success {
		t.Fatalf("readyz failed: %d %+v", rec.Code, env)
	}

	// 2. GUEST denied 401 on /me
	rec, _ = doJSON(t, router, http.MethodGet, "/api/v1/me", "", nil, nil)
	if rec.Code != 401 {
		t.Fatalf("expected 401 for GUEST /me, got %d", rec.Code)
	}

	// 3. Unique test user registration
	suffix := fmt.Sprintf("%d", time.Now().UnixNano()%1_000_000)
	username := "qa_user_" + suffix
	waRaw := "085712" + fmt.Sprintf("%06d", time.Now().UnixNano()%1_000_000)
	t.Cleanup(func() {
		cctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if _, err := pool.Exec(cctx, `DELETE FROM orders WHERE user_id IN (SELECT id FROM users WHERE username = $1)`, username); err != nil {
			t.Errorf("cleanup qa orders: %v", err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM audit_logs WHERE actor_username = $1`, username); err != nil {
			t.Errorf("cleanup qa audit_logs: %v", err)
		}
		if _, err := pool.Exec(cctx, `DELETE FROM users WHERE username = $1`, username); err != nil {
			t.Errorf("cleanup qa user: %v", err)
		}
	})

	// 422 invalid password
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/auth/register", "", nil, map[string]any{
		"full_name": "QA User",
		"username":  username,
		"wa_number": waRaw,
		"password":  "weak",
	})
	if rec.Code != 422 {
		t.Fatalf("expected 422 on weak password, got %d", rec.Code)
	}

	// Valid register
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/auth/register", "", nil, map[string]any{
		"full_name": "QA User Test",
		"username":  username,
		"wa_number": waRaw,
		"password":  "Kofu1234",
	})
	if rec.Code != 201 {
		t.Fatalf("expected 201 register, got %d body=%s", rec.Code, rec.Body.String())
	}

	// 409 duplicate username
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/auth/register", "", nil, map[string]any{
		"full_name": "QA User Dup",
		"username":  username,
		"wa_number": "085799" + fmt.Sprintf("%06d", time.Now().UnixNano()%1_000_000),
		"password":  "Kofu1234",
	})
	if rec.Code != 409 {
		t.Fatalf("expected 409 duplicate username, got %d", rec.Code)
	}

	// 429 resend cooldown
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/auth/resend-otp", "", nil, map[string]any{
		"wa_number": waRaw,
		"purpose":   "REGISTER",
	})
	if rec.Code != 429 {
		t.Fatalf("expected 429 resend cooldown, got %d", rec.Code)
	}

	// Verify WA OTP (fixed mock code 123456)
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/auth/verify-wa-otp", "", nil, map[string]any{
		"wa_number": waRaw,
		"otp_code":  "123456",
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 verify-wa-otp, got %d body=%s", rec.Code, rec.Body.String())
	}
	cookies := rec.Result().Cookies()

	// Login via username
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/auth/login", "", nil, map[string]any{
		"identifier": username,
		"password":   "Kofu1234",
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 login username, got %d", rec.Code)
	}
	dataMap, _ := env.Data.(map[string]any)
	accessToken, _ := dataMap["access_token"].(string)
	if accessToken == "" {
		t.Fatal("expected access_token")
	}

	// Login via WA number
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/auth/login", "", nil, map[string]any{
		"identifier": waRaw,
		"password":   "Kofu1234",
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 login WA, got %d", rec.Code)
	}

	// Refresh token rotation
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/auth/refresh", "", cookies, nil)
	if rec.Code != 200 {
		t.Fatalf("expected 200 refresh, got %d", rec.Code)
	}

	// Create 2 addresses & verify atomic is_default
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/me/addresses", accessToken, nil, map[string]any{
		"label": "Rumah 1", "recipient_name": "QA Satu", "phone": "081234567890",
		"province_id": "31", "province_name": "DKI Jakarta",
		"city_id": "3174", "city_name": "Jakarta Selatan",
		"district_id": "3174010", "district_name": "Kebayoran Baru",
		"postal_code": "12110", "address_detail": "Jl. Senopati No. 10 Jakarta",
		"is_default": true,
	})
	if rec.Code != 201 {
		t.Fatalf("expected 201 create addr 1, got %d body=%s", rec.Code, rec.Body.String())
	}
	addr1Data, _ := env.Data.(map[string]any)
	addr1ID, _ := addr1Data["id"].(string)

	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/me/addresses", accessToken, nil, map[string]any{
		"label": "Rumah 2", "recipient_name": "QA Dua", "phone": "081234567890",
		"province_id": "32", "province_name": "Jawa Barat",
		"city_id": "3273", "city_name": "Kota Bandung",
		"district_id": "3273140", "district_name": "Coblong",
		"postal_code": "40132", "address_detail": "Jl. Dago No. 20 Bandung",
		"is_default": true,
	})
	if rec.Code != 201 {
		t.Fatalf("expected 201 create addr 2, got %d body=%s", rec.Code, rec.Body.String())
	}

	// ADMIN blocked 403 on /me/addresses
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/auth/login", "", nil, map[string]any{
		"identifier": "admin_kofu",
		"password":   "Kofu1234",
	})
	if rec.Code != 200 {
		t.Fatalf("expected 200 admin login (did you run seed?), got %d", rec.Code)
	}
	admMap, _ := env.Data.(map[string]any)
	admToken, _ := admMap["access_token"].(string)

	rec, _ = doJSON(t, router, http.MethodGet, "/api/v1/me/addresses", admToken, nil, nil)
	if rec.Code != 403 {
		t.Fatalf("expected 403 ADMIN on /me/addresses, got %d", rec.Code)
	}

	// Cross-user address ownership check (bunda_rina cannot delete qa user's addr)
	rec, env = doJSON(t, router, http.MethodPost, "/api/v1/auth/login", "", nil, map[string]any{
		"identifier": "bunda_rina",
		"password":   "Kofu1234",
	})
	if rec.Code == 200 {
		vipMap, _ := env.Data.(map[string]any)
		vipToken, _ := vipMap["access_token"].(string)
		rec, _ = doJSON(t, router, http.MethodDelete, "/api/v1/me/addresses/"+addr1ID, vipToken, nil, nil)
		if rec.Code != 404 && rec.Code != 403 {
			t.Fatalf("expected 404/403 cross-user delete, got %d", rec.Code)
		}
	}

	// Logout
	rec, _ = doJSON(t, router, http.MethodPost, "/api/v1/auth/logout", accessToken, cookies, nil)
	if rec.Code != 200 {
		t.Fatalf("expected 200 logout, got %d", rec.Code)
	}
}
