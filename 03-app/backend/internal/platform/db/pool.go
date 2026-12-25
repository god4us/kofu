package db

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/config"
)

// RegisterTypes registers google/uuid scalar and array types so queries using
// QueryExecModeSimpleProtocol or QueryExecModeExec can encode []uuid.UUID values
// without needing a server-side Describe round trip.
func RegisterTypes(conn *pgx.Conn) {
	tm := conn.TypeMap()
	tm.RegisterDefaultPgType(uuid.UUID{}, "uuid")
	tm.RegisterDefaultPgType((*uuid.UUID)(nil), "uuid")
	tm.RegisterDefaultPgType([]uuid.UUID{}, "_uuid")
}

// IsPoolerURL reports whether dbURL targets a PgBouncer/Supabase transaction pooler.
func IsPoolerURL(dbURL string) bool {
	lower := strings.ToLower(dbURL)
	return strings.Contains(lower, "pooler") || strings.Contains(lower, ":6543")
}

// ConfigurePool applies Kofu's connection pool settings and pooler-safe query mode.
func ConfigurePool(poolCfg *pgxpool.Config, cfg *config.Config) {
	poolCfg.MaxConns = cfg.DBMaxConns
	poolCfg.MinConns = cfg.DBMinConns
	poolCfg.MaxConnLifetime = cfg.DBMaxConnLifetime
	poolCfg.MaxConnIdleTime = cfg.DBMaxConnIdleTime
	poolCfg.HealthCheckPeriod = 30 * time.Second

	// Supabase Pooler (Supavisor) / PgBouncer transaction mode does not support
	// named prepared statements across pooled transactions. Use CacheDescribe so
	// unnamed extended-protocol statements cache type descriptions client-side,
	// preserving proper encoding for []uuid.UUID and JSONB []byte parameters.
	if IsPoolerURL(cfg.DatabaseURL) {
		poolCfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeCacheDescribe
	}

	prevAfterConnect := poolCfg.AfterConnect
	poolCfg.AfterConnect = func(ctx context.Context, conn *pgx.Conn) error {
		RegisterTypes(conn)
		if prevAfterConnect != nil {
			return prevAfterConnect(ctx, conn)
		}
		return nil
	}
}

func NewPool(ctx context.Context, cfg *config.Config) (*pgxpool.Pool, error) {
	poolCfg, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		return nil, fmt.Errorf("parse database url: %w", err)
	}

	ConfigurePool(poolCfg, cfg)

	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		return nil, fmt.Errorf("create pgx pool: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}

	return pool, nil
}
