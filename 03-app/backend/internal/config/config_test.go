package config

import (
	"strings"
	"testing"
)

func setBaseProdEnv(t *testing.T) {
	t.Helper()
	t.Setenv("APP_ENV", "production")
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/kofu_db?sslmode=disable")
	t.Setenv("JWT_ACCESS_SECRET", "prod-access-secret-very-strong-minimum-32-chars")
	t.Setenv("JWT_REFRESH_SECRET", "prod-refresh-secret-very-strong-minimum-32-chars")
	t.Setenv("CORS_ALLOWED_ORIGINS", "https://kofu.id")
	t.Setenv("PAYMENT_PROVIDER", "midtrans")
}

func TestLoadProductionGuards(t *testing.T) {
	t.Run("rejects weak jwt access secret", func(t *testing.T) {
		setBaseProdEnv(t)
		t.Setenv("JWT_ACCESS_SECRET", "short")
		_, err := Load()
		if err == nil || !strings.Contains(err.Error(), "JWT_ACCESS_SECRET") {
			t.Fatalf("expected JWT_ACCESS_SECRET error, got %v", err)
		}
	})

	t.Run("rejects placeholder jwt refresh secret", func(t *testing.T) {
		setBaseProdEnv(t)
		t.Setenv("JWT_REFRESH_SECRET", "CHANGE_ME_123456789012345678901234567890")
		_, err := Load()
		if err == nil || !strings.Contains(err.Error(), "JWT_REFRESH_SECRET") {
			t.Fatalf("expected JWT_REFRESH_SECRET error, got %v", err)
		}
	})

	t.Run("rejects wildcard cors origin", func(t *testing.T) {
		setBaseProdEnv(t)
		t.Setenv("CORS_ALLOWED_ORIGINS", "*")
		_, err := Load()
		if err == nil || !strings.Contains(err.Error(), "CORS_ALLOWED_ORIGINS") {
			t.Fatalf("expected CORS_ALLOWED_ORIGINS wildcard error, got %v", err)
		}
	})

	t.Run("rejects mixed wildcard cors origin", func(t *testing.T) {
		setBaseProdEnv(t)
		t.Setenv("CORS_ALLOWED_ORIGINS", "https://kofu.id,https://*.kofu.id")
		_, err := Load()
		if err == nil || !strings.Contains(err.Error(), "CORS_ALLOWED_ORIGINS") {
			t.Fatalf("expected CORS_ALLOWED_ORIGINS wildcard error, got %v", err)
		}
	})

	t.Run("rejects mock payment provider", func(t *testing.T) {
		setBaseProdEnv(t)
		t.Setenv("PAYMENT_PROVIDER", "mock")
		_, err := Load()
		if err == nil || !strings.Contains(err.Error(), "PAYMENT_PROVIDER") {
			t.Fatalf("expected PAYMENT_PROVIDER mock error, got %v", err)
		}
	})

	t.Run("accepts valid production config", func(t *testing.T) {
		setBaseProdEnv(t)
		cfg, err := Load()
		if err != nil {
			t.Fatalf("expected valid prod config, got error: %v", err)
		}
		if !cfg.IsProduction() {
			t.Fatalf("expected IsProduction() true")
		}
		if cfg.PaymentProvider != "midtrans" {
			t.Fatalf("expected PaymentProvider=midtrans, got %s", cfg.PaymentProvider)
		}
	})
}
