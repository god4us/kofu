package middleware

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"kofu-backend/internal/platform/httpresp"
)

type rateBucket struct {
	count   int
	resetAt time.Time
}

type RateLimiter struct {
	mu             sync.Mutex
	buckets        map[string]*rateBucket
	limit          int
	window         time.Duration
	trustedProxies map[string]struct{}
	lastCleanup    time.Time
}

func NewRateLimiter(limit int, window time.Duration, trustedProxies []string) *RateLimiter {
	trusted := make(map[string]struct{}, len(trustedProxies))
	for _, ip := range trustedProxies {
		trusted[strings.TrimSpace(ip)] = struct{}{}
	}
	return &RateLimiter{
		buckets:        make(map[string]*rateBucket),
		limit:          limit,
		window:         window,
		trustedProxies: trusted,
		lastCleanup:    time.Now(),
	}
}

func (rl *RateLimiter) clientIP(r *http.Request) string {
	remoteHost, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		remoteHost = r.RemoteAddr
	}
	if _, trusted := rl.trustedProxies[remoteHost]; trusted {
		if flyIP := strings.TrimSpace(r.Header.Get("Fly-Client-IP")); flyIP != "" {
			return flyIP
		}
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			parts := strings.Split(xff, ",")
			if len(parts) > 0 && strings.TrimSpace(parts[0]) != "" {
				return strings.TrimSpace(parts[0])
			}
		}
		if realIP := strings.TrimSpace(r.Header.Get("X-Real-IP")); realIP != "" {
			return realIP
		}
	}
	return remoteHost
}

func (rl *RateLimiter) allow(key string) bool {
	now := time.Now()
	rl.mu.Lock()
	defer rl.mu.Unlock()

	// Evict expired buckets periodically to prevent memory leaks.
	if now.Sub(rl.lastCleanup) > rl.window*2 {
		for k, b := range rl.buckets {
			if now.After(b.resetAt) {
				delete(rl.buckets, k)
			}
		}
		rl.lastCleanup = now
	}

	b, exists := rl.buckets[key]
	if !exists || now.After(b.resetAt) {
		rl.buckets[key] = &rateBucket{count: 1, resetAt: now.Add(rl.window)}
		return true
	}
	if b.count >= rl.limit {
		return false
	}
	b.count++
	return true
}

func (rl *RateLimiter) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := rl.clientIP(r) + ":" + r.URL.Path
		if !rl.allow(key) {
			httpresp.TooManyRequests(w, "RATE_LIMITED", "Terlalu banyak permintaan. Coba beberapa saat lagi.")
			return
		}
		next.ServeHTTP(w, r)
	})
}
