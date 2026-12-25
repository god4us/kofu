package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"kofu-backend/internal/platform/httpresp"
	"kofu-backend/internal/platform/security"
)

type AuthIdentity struct {
	UserID   uuid.UUID
	Role     string
	Username string
}

const authIdentityKey ctxKey = "auth_identity"

func GetAuthIdentity(ctx context.Context) (*AuthIdentity, bool) {
	id, ok := ctx.Value(authIdentityKey).(*AuthIdentity)
	return id, ok && id != nil
}

func WithAuthIdentity(ctx context.Context, identity *AuthIdentity) context.Context {
	return context.WithValue(ctx, authIdentityKey, identity)
}

func extractBearer(r *http.Request) string {
	header := strings.TrimSpace(r.Header.Get("Authorization"))
	if header == "" {
		return ""
	}
	parts := strings.SplitN(header, " ", 2)
	if len(parts) != 2 || !strings.EqualFold(parts[0], "Bearer") {
		return ""
	}
	return strings.TrimSpace(parts[1])
}

func OptionalAuth(jwtMgr *security.JWTManager) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			raw := extractBearer(r)
			if raw != "" {
				if claims, err := jwtMgr.ParseAccessToken(raw); err == nil {
					if uid, err := uuid.Parse(claims.UserID); err == nil {
						ctx := WithAuthIdentity(r.Context(), &AuthIdentity{
							UserID:   uid,
							Role:     claims.Role,
							Username: claims.Username,
						})
						r = r.WithContext(ctx)
					}
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}

func RequireAuth(jwtMgr *security.JWTManager) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			raw := extractBearer(r)
			if raw == "" {
				httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
				return
			}
			claims, err := jwtMgr.ParseAccessToken(raw)
			if err != nil {
				httpresp.Unauthorized(w, "INVALID_TOKEN", "Sesi login telah berakhir. Silakan masuk kembali.")
				return
			}
			uid, err := uuid.Parse(claims.UserID)
			if err != nil {
				httpresp.Unauthorized(w, "INVALID_TOKEN", "Sesi login tidak valid.")
				return
			}
			ctx := WithAuthIdentity(r.Context(), &AuthIdentity{
				UserID:   uid,
				Role:     claims.Role,
				Username: claims.Username,
			})
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireRoles(code, message string, allowedRoles ...string) func(http.Handler) http.Handler {
	allowed := make(map[string]struct{}, len(allowedRoles))
	for _, role := range allowedRoles {
		allowed[role] = struct{}{}
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id, ok := GetAuthIdentity(r.Context())
			if !ok {
				httpresp.Unauthorized(w, "UNAUTHORIZED", "Silakan masuk terlebih dahulu.")
				return
			}
			if _, permitted := allowed[id.Role]; !permitted {
				httpresp.Forbidden(w, code, message)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
