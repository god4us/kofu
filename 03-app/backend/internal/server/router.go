package server

import (
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/config"
	"kofu-backend/internal/handler"
	"kofu-backend/internal/integration/payment"
	"kofu-backend/internal/integration/shipping"
	"kofu-backend/internal/integration/storage"
	"kofu-backend/internal/integration/whatsapp"
	"kofu-backend/internal/middleware"
	"kofu-backend/internal/platform/security"
	"kofu-backend/internal/service"
)

func safeStaticFileHandler(baseDir string) http.HandlerFunc {
	absBase, _ := filepath.Abs(baseDir)
	return func(w http.ResponseWriter, r *http.Request) {
		rel := strings.TrimPrefix(r.URL.Path, "/uploads/")
		if rel == "" || strings.Contains(rel, "..") || strings.Contains(rel, "\\") {
			http.NotFound(w, r)
			return
		}
		target := filepath.Join(absBase, filepath.Base(rel))
		if !strings.HasPrefix(target, absBase+string(filepath.Separator)) {
			http.NotFound(w, r)
			return
		}
		info, err := os.Stat(target)
		if err != nil || info.IsDir() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		http.ServeFile(w, r, target)
	}
}

func NewRouter(cfg *config.Config, pool *pgxpool.Pool, log *slog.Logger) http.Handler {
	jwtMgr := security.NewJWTManager(cfg.JWTAccessSecret, cfg.JWTAccessTTL)

	var waAdapter whatsapp.WhatsAppAdapter
	if cfg.WAProvider == "webhook" && cfg.WAAPIURL != "" {
		waAdapter = whatsapp.NewWebhookAdapter(cfg.WAAPIURL, cfg.WAAPIKey)
	} else {
		waAdapter = whatsapp.NewMockAdapter(log, cfg.IsProduction())
	}

	var shipAdapter shipping.ShippingAdapter
	if cfg.ShippingProvider == "rajaongkir" && cfg.RajaOngkirAPIKey != "" {
		shipAdapter = shipping.NewRajaOngkirAdapter(cfg.RajaOngkirBaseURL, cfg.RajaOngkirAPIKey)
	} else {
		shipAdapter = shipping.NewMockAdapter()
	}

	var payAdapter payment.PaymentAdapter
	if cfg.PaymentProvider == "midtrans" && cfg.MidtransServerKey != "" {
		payAdapter = payment.NewMidtransAdapter(cfg.MidtransServerKey, cfg.MidtransIsProduction)
	} else {
		payAdapter = payment.NewMockAdapter(cfg.MidtransServerKey)
	}

	var storageAdapter storage.StorageAdapter
	if cfg.StorageMode == "s3" && cfg.S3Endpoint != "" && cfg.S3Bucket != "" {
		storageAdapter = storage.NewS3StorageAdapter(storage.S3Config{
			Endpoint:        cfg.S3Endpoint,
			Region:          cfg.S3Region,
			Bucket:          cfg.S3Bucket,
			AccessKeyID:     cfg.S3AccessKeyID,
			SecretAccessKey: cfg.S3SecretAccessKey,
			PublicBaseURL:   cfg.S3PublicBaseURL,
		})
	} else {
		storageAdapter = storage.NewLocalStorageAdapter(cfg.StorageLocalDir, cfg.StoragePublicBaseURL)
	}

	authSvc := service.NewAuthService(pool, jwtMgr, waAdapter, cfg.JWTRefreshTTL, cfg.IsProduction())
	accountSvc := service.NewAccountService(pool)
	catalogSvc := service.NewCatalogService(pool)
	cartSvc := service.NewCartService(pool)
	shippingSvc := service.NewShippingService(pool, shipAdapter, log)
	voucherSvc := service.NewVoucherService(pool)
	orderSvc := service.NewOrderService(pool, shippingSvc, payAdapter, cfg.IsProduction(), log)
	notifSvc := service.NewNotificationService(pool)
	adminSvc := service.NewAdminService(pool, storageAdapter, service.IntegrationStatusDTO{
		PaymentProvider:  payAdapter.Provider(),
		ShippingProvider: shipAdapter.Provider(),
		WAProvider:       cfg.WAProvider,
		StorageMode:      storageAdapter.Mode(),
	})

	healthH := handler.NewHealthHandler(pool)
	authH := handler.NewAuthHandler(authSvc, cfg)
	accountH := handler.NewAccountHandler(accountSvc)
	catalogH := handler.NewCatalogHandler(catalogSvc)
	cartH := handler.NewCartHandler(cartSvc)
	shippingH := handler.NewShippingHandler(shippingSvc)
	voucherH := handler.NewVoucherHandler(voucherSvc)
	orderH := handler.NewOrderHandler(orderSvc)
	notifH := handler.NewNotificationHandler(notifSvc)
	adminH := handler.NewAdminHandler(adminSvc)

	authRateLimiter := middleware.NewRateLimiter(30, time.Minute, cfg.TrustedProxies)
	authRefreshRateLimiter := middleware.NewRateLimiter(120, time.Minute, cfg.TrustedProxies)
	requireBuyer := middleware.RequireRoles(
		"ADMIN_CANNOT_TRANSACT",
		"Akun Admin tidak dapat melakukan transaksi belanja pelanggan.",
		"MEMBER", "MEMBER_VIP",
	)
	requireAdmin := middleware.RequireRoles(
		"ADMIN_ROLE_REQUIRED",
		"Akses ini hanya tersedia untuk Administrator Kofu.",
		"ADMIN",
	)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger(log))
	r.Use(middleware.Recoverer(log))
	r.Use(middleware.SecurityHeaders(cfg.IsProduction()))
	r.Use(middleware.CORS(cfg.CORSAllowedOrigins))

	r.Get("/healthz", healthH.Healthz)
	r.Get("/readyz", healthH.Readyz)
	if storageAdapter.Mode() == "local" {
		r.Get("/uploads/*", safeStaticFileHandler(cfg.StorageLocalDir))
	}

	// Apply default body size cap after multipart upload route is handled cleanly.
	r.Group(func(api chi.Router) {
		api.Use(middleware.MaxBodySize(cfg.MaxBodyBytes))

		api.Route("/api/v1", func(v1 chi.Router) {
			v1.Get("/healthz", healthH.Healthz)
			v1.Get("/readyz", healthH.Readyz)

			// Public Storefront, Catalog & FAQ (OptionalAuth detects role for tier pricing & release access)
			v1.Group(func(pub chi.Router) {
				pub.Use(middleware.OptionalAuth(jwtMgr))
				pub.Get("/storefront", catalogH.GetStorefront)
				pub.Get("/storefront/home", catalogH.GetStorefront)
				pub.Get("/products", catalogH.ListProducts)
				pub.Get("/products/{slug}", catalogH.GetProductBySlug)
				pub.Get("/faqs", catalogH.ListFAQs)
				pub.Get("/vouchers/active", voucherH.ListActive)
			})

			// Payment Webhook (verified via SHA-512 signature)
			v1.Post("/webhooks/payment/midtrans", orderH.MidtransWebhook)
			v1.Post("/webhooks/payments/{provider}", orderH.MidtransWebhook)

			v1.Route("/auth", func(ar chi.Router) {
				ar.With(authRateLimiter.Middleware).Post("/register", authH.Register)
				ar.With(authRateLimiter.Middleware).Post("/verify-wa-otp", authH.VerifyWaOtp)
				ar.With(authRateLimiter.Middleware).Post("/resend-otp", authH.ResendOtp)
				ar.With(authRateLimiter.Middleware).Post("/login", authH.Login)
				ar.With(authRateLimiter.Middleware).Post("/forgot-password", authH.ForgotPassword)
				ar.With(authRateLimiter.Middleware).Post("/reset-password", authH.ResetPassword)
				ar.With(authRefreshRateLimiter.Middleware).Post("/refresh", authH.Refresh)
				ar.With(middleware.OptionalAuth(jwtMgr)).Post("/logout", authH.Logout)
			})

			v1.Route("/me", func(mr chi.Router) {
				mr.Use(middleware.RequireAuth(jwtMgr))
				mr.Get("/", accountH.GetMe)
				mr.Patch("/", accountH.UpdateMe)
				mr.Patch("/password", accountH.ChangePassword)

				mr.Route("/addresses", func(adr chi.Router) {
					adr.Use(requireBuyer)
					adr.Get("/", accountH.ListAddresses)
					adr.Post("/", accountH.CreateAddress)
					adr.Patch("/{id}", accountH.UpdateAddress)
					adr.Delete("/{id}", accountH.DeleteAddress)
				})
			})

			// Persistent Cart (MEMBER & MEMBER_VIP only; ADMIN blocked 403)
			v1.Route("/cart", func(cr chi.Router) {
				cr.Use(middleware.RequireAuth(jwtMgr))
				cr.Use(requireBuyer)
				cr.Get("/", cartH.GetCart)
				cr.Post("/items", cartH.AddItem)
				cr.Patch("/items/{variantId}", cartH.UpdateItem)
				cr.Delete("/items/{variantId}", cartH.DeleteItem)
				cr.Post("/merge", cartH.MergeCart)
			})

			// Shipping Destinations & Cached Rates
			v1.Route("/shipping", func(sr chi.Router) {
				sr.Get("/destinations", shippingH.SearchDestinations)
				sr.With(middleware.RequireAuth(jwtMgr), requireBuyer).Post("/rates", shippingH.CalculateRates)
			})

			// Voucher Validation (MEMBER & MEMBER_VIP only)
			v1.With(middleware.RequireAuth(jwtMgr), requireBuyer).Post("/vouchers/validate", voucherH.Validate)

			// Orders Lifecycle (MEMBER & MEMBER_VIP only; ADMIN blocked 403)
			v1.Route("/orders", func(or chi.Router) {
				or.Use(middleware.RequireAuth(jwtMgr))
				or.Use(requireBuyer)
				or.Get("/", orderH.ListOrders)
				or.Post("/", orderH.CreateOrder)
				or.Get("/{id}", orderH.GetOrder)
				or.Post("/{id}/sync-payment", orderH.SyncPayment)
				or.Post("/{id}/cancel", orderH.CancelOrder)
				or.Post("/{id}/reorder", orderH.Reorder)
				or.Post("/{id}/complete", orderH.CompleteOrder)
			})

			// Notifications
			v1.Route("/notifications", func(nr chi.Router) {
				nr.Use(middleware.RequireAuth(jwtMgr))
				nr.Get("/", notifH.List)
				nr.Patch("/{id}/read", notifH.MarkRead)
				nr.Post("/read-all", notifH.MarkAllRead)
			})

			// Admin Full-Control (ADMIN only)
			v1.Route("/admin", func(ad chi.Router) {
				ad.Use(middleware.RequireAuth(jwtMgr))
				ad.Use(requireAdmin)

				ad.Get("/dashboard", adminH.Dashboard)

				ad.Get("/products", adminH.ListProducts)
				ad.Post("/products", adminH.CreateProduct)
				ad.Get("/products/{id}", adminH.GetProduct)
				ad.Patch("/products/{id}", adminH.UpdateProduct)
				ad.Delete("/products/{id}", adminH.ArchiveProduct)

				ad.Get("/orders", adminH.ListOrders)
				ad.Patch("/orders/{id}/process", adminH.ProcessOrder)
				ad.Patch("/orders/{id}/ship", adminH.ShipOrder)
				ad.Patch("/orders/{id}/hold", adminH.HoldOrder)
				ad.Patch("/orders/{id}/complete", adminH.CompleteOrder)
				ad.Patch("/orders/{id}/cancel", adminH.CancelOrder)

				ad.Get("/vouchers", adminH.ListVouchers)
				ad.Post("/vouchers", adminH.CreateVoucher)
				ad.Patch("/vouchers/{id}", adminH.UpdateVoucher)
				ad.Delete("/vouchers/{id}", adminH.DeleteVoucher)

				ad.Get("/customers", adminH.ListCustomers)
				ad.Get("/customers/export-wa", adminH.ExportWaCSV)
				ad.Patch("/customers/{id}/tier", adminH.OverrideCustomerTier)

				ad.Get("/cms", adminH.GetCMS)
				ad.Post("/cms/banners", adminH.CreateBanner)
				ad.Patch("/cms/banners/{id}", adminH.UpdateBanner)
				ad.Delete("/cms/banners/{id}", adminH.DeleteBanner)
				ad.Post("/cms/faqs", adminH.CreateFAQ)
				ad.Patch("/cms/faqs/{id}", adminH.UpdateFAQ)
				ad.Delete("/cms/faqs/{id}", adminH.DeleteFAQ)
				ad.Post("/cms/categories", adminH.CreateCategory)
				ad.Patch("/cms/categories/{id}", adminH.UpdateCategory)
				ad.Delete("/cms/categories/{id}", adminH.DeleteCategory)
				ad.Post("/cms/size-guides", adminH.CreateSizeGuide)
				ad.Patch("/cms/size-guides/{id}", adminH.UpdateSizeGuide)
				ad.Delete("/cms/size-guides/{id}", adminH.DeleteSizeGuide)

				ad.Get("/settings", adminH.GetSettings)
				ad.Patch("/settings", adminH.UpdateSettings)
				ad.Get("/audit-logs", adminH.ListAuditLogs)
			})
		})
	})

	// Multipart image upload route outside default 1 MB MaxBodySize (enforces 6 MB MaxBytesReader inside handler)
	r.With(middleware.RequireAuth(jwtMgr), requireAdmin).Post("/api/v1/admin/uploads/image", adminH.UploadImage)

	return r
}
