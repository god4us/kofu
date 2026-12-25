package logger

import (
	"log/slog"
	"os"
	"strings"
)

var sensitiveKeys = map[string]struct{}{
	"authorization":        {},
	"database_url":         {},
	"dsn":                  {},
	"jwt_access_secret":    {},
	"jwt_refresh_secret":   {},
	"password":             {},
	"password_hash":        {},
	"otp":                  {},
	"otp_code":             {},
	"token":                {},
	"refresh_token":        {},
	"access_token":         {},
	"secret":               {},
	"api_key":              {},
	"server_key":           {},
	"signature_key":        {},
	"midtrans_server_key":  {},
	"rajaongkir_api_key":   {},
	"webhook_secret":       {},
	"s3_secret_access_key": {},
	"s3_access_key_id":     {},
}

func New(appEnv string) *slog.Logger {
	level := slog.LevelInfo
	if !strings.EqualFold(appEnv, "production") {
		level = slog.LevelDebug
	}

	handler := slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: level,
		ReplaceAttr: func(_ []string, a slog.Attr) slog.Attr {
			if _, ok := sensitiveKeys[strings.ToLower(a.Key)]; ok {
				return slog.String(a.Key, "[REDACTED]")
			}
			return a
		},
	})
	return slog.New(handler)
}
