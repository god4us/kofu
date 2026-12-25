package middleware

import (
	"fmt"
	"log/slog"
	"net/http"

	"kofu-backend/internal/platform/httpresp"
)

func Recoverer(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if rec := recover(); rec != nil {
					log.Error("internal_error",
						slog.String("request_id", GetRequestID(r.Context())),
						slog.String("method", r.Method),
						slog.String("path", r.URL.Path),
						slog.String("error", fmt.Sprintf("panic recovered: %v", rec)),
					)
					httpresp.InternalError(w, "Terjadi kendala internal. Silakan coba beberapa saat lagi.")
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}
