package server_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"kofu-backend/internal/config"
	"kofu-backend/internal/platform/db"
	"kofu-backend/internal/repository/sqlc"
	"kofu-backend/internal/server"
)

func TestPoolerAndSimpleProtocolCatalogPaths(t *testing.T) {
	_ = godotenv.Load("../../.env")
	if os.Getenv("DATABASE_URL") == "" {
		t.Skip("DATABASE_URL not configured; skipping live PostgreSQL pooler protocol test")
	}

	modes := []struct {
		name           string
		mode           pgx.QueryExecMode
		checkJSONBByte bool
	}{
		{name: "CacheDescribe_SupabasePoolerMode", mode: pgx.QueryExecModeCacheDescribe, checkJSONBByte: true},
		{name: "SimpleProtocol_WithRegisteredUUIDs", mode: pgx.QueryExecModeSimpleProtocol, checkJSONBByte: false},
	}

	for _, tc := range modes {
		t.Run(tc.name, func(t *testing.T) {
			cfg, err := config.Load()
			if err != nil {
				t.Fatalf("config.Load: %v", err)
			}
			cfg.AppEnv = "development"
			cfg.WAProvider = "mock"
			cfg.ShippingProvider = "mock"
			cfg.PaymentProvider = "mock"
			cfg.MidtransServerKey = "test-webhook-key"

			poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
			if err != nil {
				t.Fatalf("ParseConfig: %v", err)
			}
			db.ConfigurePool(poolCfg, cfg)
			poolCfg.ConnConfig.DefaultQueryExecMode = tc.mode

			pool, err := pgxpool.NewWithConfig(context.Background(), poolCfg)
			if err != nil {
				t.Fatalf("NewWithConfig: %v", err)
			}
			defer pool.Close()

			ctx := context.Background()
			q := sqlc.New(pool)

			prods, err := q.ListActiveProductsWithCategory(ctx)
			if err != nil {
				t.Fatalf("ListActiveProductsWithCategory: %v", err)
			}
			if len(prods) == 0 {
				t.Fatal("expected seeded active products")
			}

			ids := make([]uuid.UUID, 0, len(prods))
			for _, p := range prods {
				ids = append(ids, p.ID)
			}
			if _, err := q.ListProductImagesByProductIDs(ctx, ids); err != nil {
				t.Fatalf("ListProductImagesByProductIDs: %v", err)
			}
			if _, err := q.ListProductVariantsByProductIDs(ctx, ids); err != nil {
				t.Fatalf("ListProductVariantsByProductIDs: %v", err)
			}
			if _, err := q.CountOrdersByUser(ctx, sqlc.CountOrdersByUserParams{
				UserID:  uuid.New(),
				Column2: []string{"PAID", "PROCESSED"},
			}); err != nil {
				t.Fatalf("CountOrdersByUser ([]string): %v", err)
			}
			if tc.checkJSONBByte {
				valBytes, _ := json.Marshal("pooler-mode-check")
				key := "__pooler_mode_test__"
				if err := q.UpsertAppSetting(ctx, sqlc.UpsertAppSettingParams{
					Key:       key,
					ValueJson: valBytes,
					UpdatedBy: nil,
				}); err != nil {
					t.Fatalf("UpsertAppSetting ([]byte jsonb): %v", err)
				}
				t.Cleanup(func() {
					_, _ = pool.Exec(context.Background(), `DELETE FROM app_settings WHERE key = $1`, key)
				})
			}

			log := slog.New(slog.NewJSONHandler(io.Discard, nil))
			router := server.NewRouter(cfg, pool, log)

			paths := []string{
				"/readyz",
				"/api/v1/faqs",
				"/api/v1/storefront",
				"/api/v1/storefront/home",
				"/api/v1/products",
				"/api/v1/products?q=legging",
				"/api/v1/products?in_stock_only=true&sort=price_asc&page=1&limit=5",
				"/api/v1/products?sort=upcoming&release_phase=OPEN",
				"/api/v1/products/" + prods[0].Slug,
			}
			for _, p := range paths {
				req := httptest.NewRequest(http.MethodGet, p, nil)
				rec := httptest.NewRecorder()
				router.ServeHTTP(rec, req)
				if rec.Code != http.StatusOK {
					t.Fatalf("GET %s returned %d: %s", p, rec.Code, rec.Body.String())
				}
			}
		})
	}
}

func TestInternalErrorLogsStructuredDetails(t *testing.T) {
	_ = godotenv.Load("../../.env")
	if os.Getenv("DATABASE_URL") == "" {
		t.Skip("DATABASE_URL not configured")
	}

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("config.Load: %v", err)
	}
	cfg.AppEnv = "development"
	cfg.WAProvider = "mock"
	cfg.ShippingProvider = "mock"
	cfg.PaymentProvider = "mock"
	cfg.MidtransServerKey = "test-webhook-key"

	pool, err := db.NewPool(context.Background(), cfg)
	if err != nil {
		t.Skipf("PostgreSQL unavailable (%v)", err)
	}
	// Close pool so catalog query triggers an unhandled 500 error.
	pool.Close()

	var logBuf bytes.Buffer
	testLog := slog.New(slog.NewJSONHandler(&logBuf, nil))
	prevDefault := slog.Default()
	slog.SetDefault(testLog)
	t.Cleanup(func() { slog.SetDefault(prevDefault) })

	router := server.NewRouter(cfg, pool, testLog)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/storefront", nil)
	req.Header.Set("X-Request-ID", "req-test-500-log")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500, got %d body=%s", rec.Code, rec.Body.String())
	}

	lines := strings.Split(strings.TrimSpace(logBuf.String()), "\n")
	var found bool
	for _, line := range lines {
		var entry map[string]any
		if err := json.Unmarshal([]byte(line), &entry); err != nil {
			continue
		}
		if entry["msg"] == "internal_error" {
			found = true
			if entry["request_id"] != "req-test-500-log" {
				t.Errorf("unexpected request_id: %v", entry["request_id"])
			}
			if entry["method"] != http.MethodGet {
				t.Errorf("unexpected method: %v", entry["method"])
			}
			if entry["path"] != "/api/v1/storefront" {
				t.Errorf("unexpected path: %v", entry["path"])
			}
			if errStr, _ := entry["error"].(string); errStr == "" {
				t.Errorf("expected non-empty error field, got: %v", entry["error"])
			}
		}
	}
	if !found {
		t.Fatalf("expected internal_error log entry, got logs:\n%s", logBuf.String())
	}
}
