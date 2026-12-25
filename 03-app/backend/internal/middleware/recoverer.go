package middleware

import (
	"log/slog"
	"net/http"

	"kofu-backend/internal/platform/httpresp"
)

func Recoverer(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			defer func() {
				if rec := recover(); rec != nil {
					log.Error("panic_recovered",
						slog.String("request_id", GetRequestID(r.Context())),
						slog.String("path", r.URL.Path),
						slog.Any("panic", rec),
					)
					httpresp.InternalError(w, "Terjadi kendala internal. Silakan coba beberapa saat lagi.")
				}
			}()
			next.ServeHTTP(w, r)
		})
	}
}
