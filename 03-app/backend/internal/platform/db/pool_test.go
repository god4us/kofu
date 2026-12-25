package db_test

import (
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/config"
	"kofu-backend/internal/platform/db"
)

func TestIsPoolerURL(t *testing.T) {
	cases := []struct {
		url  string
		want bool
	}{
		{"postgres://postgres.abc:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require", true},
		{"postgres://postgres.abc:pass@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require", true},
		{"postgres://user:pass@localhost:6543/kofu", true},
		{"postgres://user:pass@localhost:5432/kofu?sslmode=disable", false},
	}
	for _, tc := range cases {
		if got := db.IsPoolerURL(tc.url); got != tc.want {
			t.Errorf("IsPoolerURL(%q) = %v, want %v", tc.url, got, tc.want)
		}
	}
}

func TestConfigurePoolUsesCacheDescribeForPooler(t *testing.T) {
	cfg := &config.Config{
		DatabaseURL: "postgres://postgres.abc:pass@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require",
		DBMaxConns:  10,
		DBMinConns:  1,
	}
	poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		t.Fatalf("ParseConfig: %v", err)
	}
	db.ConfigurePool(poolCfg, cfg)

	if poolCfg.ConnConfig.DefaultQueryExecMode != pgx.QueryExecModeCacheDescribe {
		t.Fatalf("expected QueryExecModeCacheDescribe for pooler URL, got %v", poolCfg.ConnConfig.DefaultQueryExecMode)
	}
	if poolCfg.AfterConnect == nil {
		t.Fatal("expected AfterConnect hook to register uuid types")
	}
}
