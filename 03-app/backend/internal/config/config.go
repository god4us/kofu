package config

import (
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	AppEnv              string
	Port                string
	CORSAllowedOrigins  []string
	TrustedProxies      []string
	DatabaseURL         string
	DBMaxConns          int32
	DBMinConns          int32
	DBMaxConnLifetime   time.Duration
	DBMaxConnIdleTime   time.Duration
	DBQueryTimeout      time.Duration
	JWTAccessSecret     string
	JWTRefreshSecret    string
	JWTAccessTTL        time.Duration
	JWTRefreshTTL       time.Duration
	CookieSecure        bool
	CookieSameSite      http.SameSite
	CookieDomain        string
	WAProvider           string
	WAAPIURL             string
	WAAPIKey             string
	PaymentProvider      string
	MidtransIsProduction bool
	MidtransServerKey    string
	MidtransClientKey    string
	ShippingProvider     string
	RajaOngkirBaseURL    string
	RajaOngkirAPIKey     string
	StorageMode          string
	StorageLocalDir      string
	StoragePublicBaseURL string
	S3Endpoint           string
	S3Region             string
	S3Bucket             string
	S3AccessKeyID        string
	S3SecretAccessKey    string
	S3PublicBaseURL      string
	WorkerPollInterval   time.Duration
	EnableEmbeddedWorker bool
	MaxBodyBytes         int64
	HTTPReadHeaderLimit time.Duration
	HTTPReadTimeout     time.Duration
	HTTPWriteTimeout    time.Duration
	HTTPIdleTimeout     time.Duration
}

func Load() (*Config, error) {
	appEnv := getEnv("APP_ENV", "development")
	port := getEnv("PORT", "8080")

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		return nil, fmt.Errorf("DATABASE_URL wajib dikonfigurasi")
	}

	accessSecret := getEnv("JWT_ACCESS_SECRET", "dev-only-access-secret-minimum-32-characters-kofu")
	refreshSecret := getEnv("JWT_REFRESH_SECRET", "dev-only-refresh-secret-minimum-32-characters-kofu")
	corsOrigins := splitCSV(getEnv("CORS_ALLOWED_ORIGINS", "http://localhost:3000"))
	paymentProvider := strings.ToLower(getEnv("PAYMENT_PROVIDER", "mock"))
	if appEnv == "production" {
		if len(accessSecret) < 32 || strings.Contains(accessSecret, "CHANGE_ME") {
			return nil, fmt.Errorf("JWT_ACCESS_SECRET produksi minimal 32 karakter dan tidak boleh memakai placeholder")
		}
		if len(refreshSecret) < 32 || strings.Contains(refreshSecret, "CHANGE_ME") {
			return nil, fmt.Errorf("JWT_REFRESH_SECRET produksi minimal 32 karakter dan tidak boleh memakai placeholder")
		}
		if len(corsOrigins) == 0 {
			return nil, fmt.Errorf("CORS_ALLOWED_ORIGINS produksi wajib diisi secara eksplisit")
		}
		for _, origin := range corsOrigins {
			if origin == "*" || strings.Contains(origin, "*") {
				return nil, fmt.Errorf("CORS_ALLOWED_ORIGINS produksi dilarang menggunakan wildcard '*'")
			}
		}
		if paymentProvider == "mock" {
			return nil, fmt.Errorf("PAYMENT_PROVIDER produksi tidak boleh menggunakan mode 'mock'")
		}
	}

	maxConns := int32(getEnvInt("DB_MAX_CONNS", 25))
	minConns := int32(getEnvInt("DB_MIN_CONNS", 5))
	if minConns > maxConns {
		minConns = maxConns
	}

	return &Config{
		AppEnv:              appEnv,
		Port:                port,
		CORSAllowedOrigins:  corsOrigins,
		TrustedProxies:      splitCSV(getEnv("TRUSTED_PROXIES", "127.0.0.1,::1")),
		DatabaseURL:         dbURL,
		DBMaxConns:          maxConns,
		DBMinConns:          minConns,
		DBMaxConnLifetime:   getEnvDuration("DB_MAX_CONN_LIFETIME", 30*time.Minute),
		DBMaxConnIdleTime:   getEnvDuration("DB_MAX_CONN_IDLE_TIME", 5*time.Minute),
		DBQueryTimeout:      getEnvDuration("DB_QUERY_TIMEOUT", 5*time.Second),
		JWTAccessSecret:     accessSecret,
		JWTRefreshSecret:    refreshSecret,
		JWTAccessTTL:        getEnvDuration("JWT_ACCESS_TTL", 15*time.Minute),
		JWTRefreshTTL:       getEnvDuration("JWT_REFRESH_TTL", 168*time.Hour),
		CookieSecure:        getEnvBool("COOKIE_SECURE", appEnv == "production"),
		CookieSameSite:      parseSameSite(getEnv("COOKIE_SAME_SITE", "lax")),
		CookieDomain:        strings.TrimSpace(os.Getenv("COOKIE_DOMAIN")),
		WAProvider:           strings.ToLower(getEnv("WA_PROVIDER", "mock")),
		WAAPIURL:             strings.TrimSpace(os.Getenv("WA_API_URL")),
		WAAPIKey:             strings.TrimSpace(os.Getenv("WA_API_KEY")),
		PaymentProvider:      paymentProvider,
		MidtransIsProduction: getEnvBool("MIDTRANS_IS_PRODUCTION", false),
		MidtransServerKey:    strings.TrimSpace(os.Getenv("MIDTRANS_SERVER_KEY")),
		MidtransClientKey:    strings.TrimSpace(os.Getenv("MIDTRANS_CLIENT_KEY")),
		ShippingProvider:     strings.ToLower(getEnv("SHIPPING_PROVIDER", "mock")),
		RajaOngkirBaseURL:    strings.TrimRight(getEnv("RAJAONGKIR_BASE_URL", "https://rajaongkir.komerce.id/api/v1"), "/"),
		RajaOngkirAPIKey:     strings.TrimSpace(os.Getenv("RAJAONGKIR_API_KEY")),
		StorageMode:          strings.ToLower(getEnv("STORAGE_MODE", "local")),
		StorageLocalDir:      getEnv("STORAGE_LOCAL_DIR", "./uploads"),
		StoragePublicBaseURL: strings.TrimRight(getEnv("STORAGE_PUBLIC_BASE_URL", "http://localhost:"+port+"/uploads"), "/"),
		S3Endpoint:           strings.TrimRight(strings.TrimSpace(os.Getenv("S3_ENDPOINT")), "/"),
		S3Region:             getEnv("S3_REGION", "auto"),
		S3Bucket:             strings.TrimSpace(os.Getenv("S3_BUCKET")),
		S3AccessKeyID:        strings.TrimSpace(os.Getenv("S3_ACCESS_KEY_ID")),
		S3SecretAccessKey:    strings.TrimSpace(os.Getenv("S3_SECRET_ACCESS_KEY")),
		S3PublicBaseURL:      strings.TrimRight(strings.TrimSpace(os.Getenv("S3_PUBLIC_BASE_URL")), "/"),
		WorkerPollInterval:   getEnvDuration("WORKER_POLL_INTERVAL", 60*time.Second),
		EnableEmbeddedWorker: getEnvBool("ENABLE_EMBEDDED_WORKER", true),
		MaxBodyBytes:         int64(getEnvInt("MAX_BODY_BYTES", 1<<20)), // 1 MB
		HTTPReadHeaderLimit: 5 * time.Second,
		HTTPReadTimeout:     15 * time.Second,
		HTTPWriteTimeout:    30 * time.Second,
		HTTPIdleTimeout:     60 * time.Second,
	}, nil
}

func (c *Config) IsProduction() bool {
	return strings.EqualFold(c.AppEnv, "production")
}

func getEnv(key, fallback string) string {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	return val
}

func getEnvInt(key string, fallback int) int {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	n, err := strconv.Atoi(val)
	if err != nil {
		return fallback
	}
	return n
}

func getEnvBool(key string, fallback bool) bool {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	b, err := strconv.ParseBool(val)
	if err != nil {
		return fallback
	}
	return b
}

func getEnvDuration(key string, fallback time.Duration) time.Duration {
	val := strings.TrimSpace(os.Getenv(key))
	if val == "" {
		return fallback
	}
	d, err := time.ParseDuration(val)
	if err != nil {
		return fallback
	}
	return d
}

func splitCSV(raw string) []string {
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func parseSameSite(raw string) http.SameSite {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "strict":
		return http.SameSiteStrictMode
	case "none":
		return http.SameSiteNoneMode
	default:
		return http.SameSiteLaxMode
	}
}
