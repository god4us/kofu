package handler

import (
	"context"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/platform/httpresp"
)

type HealthHandler struct {
	pool *pgxpool.Pool
}

func NewHealthHandler(pool *pgxpool.Pool) *HealthHandler {
	return &HealthHandler{pool: pool}
}

func (h *HealthHandler) Healthz(w http.ResponseWriter, _ *http.Request) {
	httpresp.OK(w, "OK", map[string]string{
		"status": "alive",
		"time":   time.Now().UTC().Format(time.RFC3339),
	})
}

func (h *HealthHandler) Readyz(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()

	if err := h.pool.Ping(ctx); err != nil {
		httpresp.Error(w, http.StatusServiceUnavailable, "Database belum siap.", httpresp.CodeErr("DB_UNAVAILABLE", "Ping database gagal."))
		return
	}
	httpresp.OK(w, "OK", map[string]string{
		"status": "ready",
		"db":     "ok",
	})
}
