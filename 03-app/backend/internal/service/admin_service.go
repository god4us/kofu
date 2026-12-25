package service

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/integration/storage"
	"kofu-backend/internal/platform/security"
	"kofu-backend/internal/repository/sqlc"
)

type AdminActor struct {
	UserID    uuid.UUID
	Username  string
	FullName  string
	IPAddress string
	RequestID string
}

type IntegrationStatusDTO struct {
	PaymentProvider  string `json:"payment_provider"`
	ShippingProvider string `json:"shipping_provider"`
	WAProvider       string `json:"wa_provider"`
	StorageMode      string `json:"storage_mode"`
}

type AdminService struct {
	pool              *pgxpool.Pool
	queries           *sqlc.Queries
	storageAdapter    storage.StorageAdapter
	integrationStatus IntegrationStatusDTO
}

func NewAdminService(pool *pgxpool.Pool, storageAdapter storage.StorageAdapter, status IntegrationStatusDTO) *AdminService {
	return &AdminService{
		pool:              pool,
		queries:           sqlc.New(pool),
		storageAdapter:    storageAdapter,
		integrationStatus: status,
	}
}

func (s *AdminService) resolveActorName(ctx context.Context, q *sqlc.Queries, actor AdminActor) AdminActor {
	if actor.FullName != "" {
		return actor
	}
	u, err := q.GetUserByID(ctx, actor.UserID)
	if err == nil {
		actor.FullName = u.FullName
		if actor.Username == "" {
			actor.Username = u.Username
		}
	}
	return actor
}

func (s *AdminService) writeAuditLog(
	ctx context.Context,
	q *sqlc.Queries,
	actor AdminActor,
	action, entityType, entityID, summary string,
	before, after any,
	reason string,
) error {
	actor = s.resolveActorName(ctx, q, actor)

	var beforeBytes []byte
	if before != nil {
		beforeBytes, _ = json.Marshal(before)
	}
	afterMap := map[string]any{}
	if after != nil {
		raw, err := json.Marshal(after)
		if err == nil {
			if uErr := json.Unmarshal(raw, &afterMap); uErr != nil {
				afterMap["value"] = json.RawMessage(raw)
			}
		}
	}
	if actor.RequestID != "" {
		afterMap["request_id"] = actor.RequestID
	}
	var afterBytes []byte
	if len(afterMap) > 0 {
		afterBytes, _ = json.Marshal(afterMap)
	}

	_, err := q.CreateAuditLog(ctx, sqlc.CreateAuditLogParams{
		ActorID:       uuidPtr(actor.UserID),
		ActorName:     actor.FullName,
		ActorUsername: actor.Username,
		Action:        action,
		EntityType:    entityType,
		EntityID:      entityID,
		Summary:       summary,
		BeforeJson:    beforeBytes,
		AfterJson:     afterBytes,
		Reason:        pgText(reason),
		IpAddress:     actor.IPAddress,
	})
	if err != nil {
		return fmt.Errorf("write audit log: %w", err)
	}
	return nil
}

// ==================== DASHBOARD ====================

type AdminLowStockDTO struct {
	VariantID   uuid.UUID `json:"variant_id"`
	ProductID   uuid.UUID `json:"product_id"`
	ProductName string    `json:"product_name"`
	ProductSlug string    `json:"product_slug"`
	SKU         string    `json:"sku"`
	ColorName   string    `json:"color_name"`
	SizeLabel   string    `json:"size_label"`
	StockQty    int32     `json:"stock_qty"`
}

type AdminRecentOrderDTO struct {
	ID                 uuid.UUID `json:"id"`
	OrderNumber        string    `json:"order_number"`
	Status             string    `json:"status"`
	GrandTotal         int64     `json:"grand_total"`
	IsAutoCompleteHeld bool      `json:"is_auto_complete_held"`
	CustomerName       string    `json:"customer_name"`
	CustomerWa         string    `json:"customer_wa"`
	CreatedAt          time.Time `json:"created_at"`
}

type AdminDashboardDTO struct {
	RevenueToday     int64                 `json:"revenue_today"`
	OrdersToProcess  int64                 `json:"orders_to_process"`
	HeldOrdersCount  int64                 `json:"held_orders_count"`
	TotalVipMembers  int64                 `json:"total_vip_members"`
	WaOptInCount     int64                 `json:"wa_opt_in_count"`
	LowStockSkuCount int64                 `json:"low_stock_sku_count"`
	LowStockItems    []AdminLowStockDTO    `json:"low_stock_items"`
	RecentOrders     []AdminRecentOrderDTO `json:"recent_orders"`
}

func (s *AdminService) GetDashboard(ctx context.Context) (*AdminDashboardDTO, error) {
	now := time.Now().UTC()
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)

	kpis, err := s.queries.GetAdminDashboardKPIs(ctx, todayStart)
	if err != nil {
		return nil, fmt.Errorf("admin dashboard kpis: %w", err)
	}
	lowRows, err := s.queries.ListAdminLowStockVariants(ctx, 10)
	if err != nil {
		return nil, fmt.Errorf("admin dashboard low stock: %w", err)
	}
	lowItems := make([]AdminLowStockDTO, 0, len(lowRows))
	for _, r := range lowRows {
		lowItems = append(lowItems, AdminLowStockDTO{
			VariantID:   r.VariantID,
			ProductID:   r.ProductID,
			ProductName: r.ProductName,
			ProductSlug: r.ProductSlug,
			SKU:         r.Sku,
			ColorName:   r.ColorName,
			SizeLabel:   r.SizeLabel,
			StockQty:    r.StockQty,
		})
	}
	recentRows, err := s.queries.ListAdminRecentOrders(ctx, 8)
	if err != nil {
		return nil, fmt.Errorf("admin dashboard recent orders: %w", err)
	}
	recent := make([]AdminRecentOrderDTO, 0, len(recentRows))
	for _, r := range recentRows {
		recent = append(recent, AdminRecentOrderDTO{
			ID:                 r.ID,
			OrderNumber:        r.OrderNumber,
			Status:             r.Status,
			GrandTotal:         r.GrandTotal,
			IsAutoCompleteHeld: r.IsAutoCompleteHeld,
			CustomerName:       r.CustomerName,
			CustomerWa:         r.CustomerWa,
			CreatedAt:          r.CreatedAt.UTC(),
		})
	}
	return &AdminDashboardDTO{
		RevenueToday:     kpis.RevenueToday,
		OrdersToProcess:  kpis.OrdersToProcess,
		HeldOrdersCount:  kpis.HeldOrdersCount,
		TotalVipMembers:  kpis.TotalVipMembers,
		WaOptInCount:     kpis.WaOptInCount,
		LowStockSkuCount: kpis.LowStockSkuCount,
		LowStockItems:    lowItems,
		RecentOrders:     recent,
	}, nil
}

// ==================== UPLOADS ====================

func (s *AdminService) UploadImage(ctx context.Context, actor AdminActor, filename, contentType string, data []byte) (string, error) {
	url, err := s.storageAdapter.UploadImage(ctx, filename, contentType, data)
	if err != nil {
		if errors.Is(err, storage.ErrUnsupportedImageType) {
			return "", NewAppError(422, "file", "INVALID_IMAGE_TYPE", err.Error())
		}
		if errors.Is(err, storage.ErrImageTooLarge) {
			return "", NewAppError(422, "file", "IMAGE_TOO_LARGE", err.Error())
		}
		return "", NewAppError(502, "", "STORAGE_UPLOAD_FAILED", "Gagal mengunggah gambar ke penyimpanan.")
	}
	_ = s.writeAuditLog(ctx, s.queries, actor, "UPLOAD_IMAGE", "MEDIA", filename, "Mengunggah gambar baru.", nil, map[string]string{"url": url, "mode": s.storageAdapter.Mode()}, "")
	return url, nil
}

// ==================== PRODUCTS ====================

type AdminVariantInput struct {
	ID           *uuid.UUID `json:"id,omitempty"`
	SKU          string     `json:"sku"`
	ColorName    string     `json:"color_name"`
	ColorHex     string     `json:"color_hex"`
	SizeLabel    string     `json:"size_label"`
	WeightGrams  int32      `json:"weight_grams"`
	PriceRegular int64      `json:"price_regular"`
	PriceVIP     int64      `json:"price_vip"`
	StockQty     int32      `json:"stock_qty"`
	IsActive     *bool      `json:"is_active,omitempty"`
}

type AdminImageInput struct {
	URL       string `json:"url,omitempty"`
	ImageURL  string `json:"image_url"`
	AltText   string `json:"alt_text"`
	SortOrder int32  `json:"sort_order"`
	IsPrimary bool   `json:"is_primary"`
}

func (img *AdminImageInput) UnmarshalJSON(data []byte) error {
	var rawStr string
	if err := json.Unmarshal(data, &rawStr); err == nil {
		img.ImageURL = strings.TrimSpace(rawStr)
		img.URL = img.ImageURL
		return nil
	}
	type rawObj struct {
		URL       string `json:"url"`
		ImageURL  string `json:"image_url"`
		AltText   string `json:"alt_text"`
		SortOrder int32  `json:"sort_order"`
		IsPrimary bool   `json:"is_primary"`
	}
	var obj rawObj
	if err := json.Unmarshal(data, &obj); err != nil {
		return err
	}
	chosen := strings.TrimSpace(obj.ImageURL)
	if chosen == "" {
		chosen = strings.TrimSpace(obj.URL)
	}
	img.URL = chosen
	img.ImageURL = chosen
	img.AltText = strings.TrimSpace(obj.AltText)
	img.SortOrder = obj.SortOrder
	img.IsPrimary = obj.IsPrimary
	return nil
}

type AdminProductInput struct {
	CategoryID      uuid.UUID           `json:"category_id"`
	SizeGuideID     *uuid.UUID          `json:"size_guide_id"`
	Name            string              `json:"name"`
	Slug            string              `json:"slug"`
	Description     string              `json:"description"`
	Tag             string              `json:"tag"`
	VipReleaseAt    *time.Time          `json:"vip_release_at"`
	PublicReleaseAt *time.Time          `json:"public_release_at"`
	IsFeatured      bool                `json:"is_featured"`
	IsBestseller    bool                `json:"is_bestseller"`
	IsClearance     bool                `json:"is_clearance"`
	IsActive        *bool               `json:"is_active,omitempty"`
	Images          []AdminImageInput   `json:"images"`
	Variants        []AdminVariantInput `json:"variants"`
}

type AdminProductDTO struct {
	ID              uuid.UUID           `json:"id"`
	CategoryID      uuid.UUID           `json:"category_id"`
	CategoryName    string              `json:"category_name"`
	CategorySlug    string              `json:"category_slug"`
	SizeGuideID     *uuid.UUID          `json:"size_guide_id"`
	Name            string              `json:"name"`
	Slug            string              `json:"slug"`
	Description     string              `json:"description"`
	Tag             string              `json:"tag"`
	VipReleaseAt    *time.Time          `json:"vip_release_at"`
	PublicReleaseAt *time.Time          `json:"public_release_at"`
	ReleasePhase    string              `json:"release_phase"`
	IsFeatured      bool                `json:"is_featured"`
	IsBestseller    bool                `json:"is_bestseller"`
	IsClearance     bool                `json:"is_clearance"`
	IsActive        bool                `json:"is_active"`
	TotalStock      int64               `json:"total_stock"`
	Images          []ProductImageDTO   `json:"images"`
	Variants        []ProductVariantDTO `json:"variants"`
	CreatedAt       time.Time           `json:"created_at"`
	UpdatedAt       time.Time           `json:"updated_at"`
}

type AdminProductListResult struct {
	Items      []AdminProductDTO `json:"items"`
	Page       int               `json:"page"`
	Limit      int               `json:"limit"`
	TotalItems int64             `json:"total_items"`
	TotalPages int               `json:"total_pages"`
}

func validateAdminProductInput(in AdminProductInput, isCreate bool) (AdminProductInput, error) {
	in.Name = strings.TrimSpace(in.Name)
	in.Slug = strings.ToLower(strings.TrimSpace(in.Slug))
	in.Description = strings.TrimSpace(in.Description)
	in.Tag = strings.ToUpper(strings.TrimSpace(in.Tag))
	if in.Tag == "" {
		in.Tag = "REGULAR"
	}

	if in.CategoryID == uuid.Nil {
		return in, NewAppError(422, "category_id", "VALIDATION_ERROR", "Kategori wajib dipilih.")
	}
	if len(in.Name) < 2 || len(in.Name) > 160 {
		return in, NewAppError(422, "name", "VALIDATION_ERROR", "Nama produk harus 2–160 karakter.")
	}
	if len(in.Slug) < 2 || len(in.Slug) > 180 {
		return in, NewAppError(422, "slug", "VALIDATION_ERROR", "Slug produk harus 2–180 karakter.")
	}
	switch in.Tag {
	case "NEW_DROP", "BESTSELLER", "CLEARANCE", "REGULAR":
	default:
		return in, NewAppError(422, "tag", "VALIDATION_ERROR", "Tag produk tidak valid.")
	}
	if in.VipReleaseAt != nil && in.PublicReleaseAt != nil && in.VipReleaseAt.After(*in.PublicReleaseAt) {
		return in, NewAppError(422, "vip_release_at", "INVALID_RELEASE_ORDER", "Jadwal rilis VIP tidak boleh lebih lambat dari jadwal rilis umum.")
	}
	if isCreate && len(in.Variants) == 0 {
		return in, NewAppError(422, "variants", "VALIDATION_ERROR", "Minimal 1 varian produk wajib diisi.")
	}
	cleanImages := make([]AdminImageInput, 0, len(in.Images))
	for _, img := range in.Images {
		u := strings.TrimSpace(img.ImageURL)
		if u == "" {
			u = strings.TrimSpace(img.URL)
		}
		if u == "" {
			continue
		}
		alt := strings.TrimSpace(img.AltText)
		if alt == "" {
			alt = in.Name
		}
		idx := len(cleanImages)
		cleanImages = append(cleanImages, AdminImageInput{
			URL:       u,
			ImageURL:  u,
			AltText:   alt,
			SortOrder: int32(idx),
			IsPrimary: idx == 0,
		})
	}
	if len(cleanImages) < 1 {
		return in, NewAppError(422, "images", "VALIDATION_ERROR", "Minimal 1 foto produk wajib diunggah.")
	}
	if len(cleanImages) > 5 {
		return in, NewAppError(422, "images", "VALIDATION_ERROR", "Maksimal 5 foto produk yang diperbolehkan.")
	}
	in.Images = cleanImages
	for i := range in.Variants {
		v := &in.Variants[i]
		v.SKU = strings.ToUpper(strings.TrimSpace(v.SKU))
		v.ColorName = strings.TrimSpace(v.ColorName)
		v.ColorHex = strings.TrimSpace(v.ColorHex)
		if v.ColorHex == "" {
			v.ColorHex = "#171516"
		}
		v.SizeLabel = strings.TrimSpace(v.SizeLabel)
		if v.SKU == "" {
			return in, NewAppError(422, "variants.sku", "VALIDATION_ERROR", "Kode SKU varian wajib diisi.")
		}
		if v.ColorName == "" || v.SizeLabel == "" {
			return in, NewAppError(422, "variants", "VALIDATION_ERROR", "Warna dan ukuran varian wajib diisi.")
		}
		if v.WeightGrams <= 0 {
			return in, NewAppError(422, "variants.weight_grams", "VALIDATION_ERROR", "Berat varian harus lebih dari 0 gram.")
		}
		if v.PriceRegular <= 0 || v.PriceVIP <= 0 {
			return in, NewAppError(422, "variants.price_regular", "VALIDATION_ERROR", "Harga reguler dan harga VIP harus lebih dari 0.")
		}
		if v.PriceVIP > v.PriceRegular {
			return in, NewAppError(422, "variants.price_vip", "INVALID_VIP_PRICE", "Harga VIP tidak boleh lebih tinggi dari harga reguler.")
		}
		if v.StockQty < 0 {
			return in, NewAppError(422, "variants.stock_qty", "VALIDATION_ERROR", "Stok varian tidak boleh negatif.")
		}
	}
	return in, nil
}

func mapPgUniqueErr(err error, field, code, message string) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return NewAppError(409, field, code, message)
	}
	return nil
}

func (s *AdminService) loadAdminProductDTOs(ctx context.Context, productIDs []uuid.UUID) (map[uuid.UUID][]ProductImageDTO, map[uuid.UUID][]ProductVariantDTO, error) {
	imgMap := make(map[uuid.UUID][]ProductImageDTO, len(productIDs))
	varMap := make(map[uuid.UUID][]ProductVariantDTO, len(productIDs))
	if len(productIDs) == 0 {
		return imgMap, varMap, nil
	}
	imgs, err := s.queries.ListProductImagesByProductIDs(ctx, productIDs)
	if err != nil {
		return nil, nil, fmt.Errorf("admin batch product images: %w", err)
	}
	for _, img := range imgs {
		imgMap[img.ProductID] = append(imgMap[img.ProductID], ProductImageDTO{
			ID: img.ID, ImageURL: img.ImageUrl, AltText: img.AltText, SortOrder: img.SortOrder, IsPrimary: img.IsPrimary,
		})
	}
	vars, err := s.queries.ListAllProductVariantsByProductIDs(ctx, productIDs)
	if err != nil {
		return nil, nil, fmt.Errorf("admin batch product variants: %w", err)
	}
	for _, v := range vars {
		varMap[v.ProductID] = append(varMap[v.ProductID], ProductVariantDTO{
			ID: v.ID, SKU: v.Sku, ColorName: v.ColorName, ColorHex: v.ColorHex,
			SizeLabel: v.SizeLabel, WeightGrams: v.WeightGrams,
			PriceRegular: v.PriceRegular, PriceVIP: v.PriceVip, DisplayPrice: v.PriceRegular, StockQty: v.StockQty,
		})
	}
	return imgMap, varMap, nil
}

func (s *AdminService) ListAdminProducts(ctx context.Context, q string, catID *uuid.UUID, isActive *bool, page, limit int) (*AdminProductListResult, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}
	offset := (page - 1) * limit
	total, err := s.queries.CountAdminProducts(ctx, sqlc.CountAdminProductsParams{
		Q: pgText(q), CategoryID: catID, IsActive: pgBool(isActive),
	})
	if err != nil {
		return nil, fmt.Errorf("count admin products: %w", err)
	}
	rows, err := s.queries.ListAdminProducts(ctx, sqlc.ListAdminProductsParams{
		Q: pgText(q), CategoryID: catID, IsActive: pgBool(isActive), LimitVal: int32(limit), OffsetVal: int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("list admin products: %w", err)
	}
	ids := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		ids = append(ids, r.ID)
	}
	imgMap, varMap, err := s.loadAdminProductDTOs(ctx, ids)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	items := make([]AdminProductDTO, 0, len(rows))
	for _, r := range rows {
		imgs := imgMap[r.ID]
		if imgs == nil {
			imgs = []ProductImageDTO{}
		}
		vars := varMap[r.ID]
		if vars == nil {
			vars = []ProductVariantDTO{}
		}
		var stockSum int64
		for _, v := range vars {
			stockSum += int64(v.StockQty)
		}
		vipAt := derefTime(r.VipReleaseAt)
		pubAt := derefTime(r.PublicReleaseAt)
		items = append(items, AdminProductDTO{
			ID: r.ID, CategoryID: r.CategoryID, CategoryName: r.CategoryName, CategorySlug: r.CategorySlug,
			SizeGuideID: r.SizeGuideID, Name: r.Name, Slug: r.Slug, Description: r.Description, Tag: r.Tag,
			VipReleaseAt: vipAt, PublicReleaseAt: pubAt, ReleasePhase: computeReleasePhase(now, vipAt, pubAt),
			IsFeatured: r.IsFeatured, IsBestseller: r.IsBestseller, IsClearance: r.IsClearance, IsActive: r.IsActive,
			TotalStock: stockSum, Images: imgs, Variants: vars, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC(),
		})
	}
	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}
	return &AdminProductListResult{Items: items, Page: page, Limit: limit, TotalItems: total, TotalPages: totalPages}, nil
}

func (s *AdminService) GetAdminProduct(ctx context.Context, productID uuid.UUID) (*AdminProductDTO, error) {
	r, err := s.queries.GetAdminProductByID(ctx, productID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.")
		}
		return nil, fmt.Errorf("get admin product: %w", err)
	}
	imgMap, varMap, err := s.loadAdminProductDTOs(ctx, []uuid.UUID{r.ID})
	if err != nil {
		return nil, err
	}
	imgs := imgMap[r.ID]
	if imgs == nil {
		imgs = []ProductImageDTO{}
	}
	vars := varMap[r.ID]
	if vars == nil {
		vars = []ProductVariantDTO{}
	}
	var stockSum int64
	for _, v := range vars {
		stockSum += int64(v.StockQty)
	}
	vipAt := derefTime(r.VipReleaseAt)
	pubAt := derefTime(r.PublicReleaseAt)
	return &AdminProductDTO{
		ID: r.ID, CategoryID: r.CategoryID, CategoryName: r.CategoryName, CategorySlug: r.CategorySlug,
		SizeGuideID: r.SizeGuideID, Name: r.Name, Slug: r.Slug, Description: r.Description, Tag: r.Tag,
		VipReleaseAt: vipAt, PublicReleaseAt: pubAt, ReleasePhase: computeReleasePhase(time.Now().UTC(), vipAt, pubAt),
		IsFeatured: r.IsFeatured, IsBestseller: r.IsBestseller, IsClearance: r.IsClearance, IsActive: r.IsActive,
		TotalStock: stockSum, Images: imgs, Variants: vars, CreatedAt: r.CreatedAt.UTC(), UpdatedAt: r.UpdatedAt.UTC(),
	}, nil
}

func (s *AdminService) CreateAdminProduct(ctx context.Context, actor AdminActor, raw AdminProductInput) (*AdminProductDTO, error) {
	in, err := validateAdminProductInput(raw, true)
	if err != nil {
		return nil, err
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin create product begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	created, err := qtx.CreateAdminProduct(ctx, sqlc.CreateAdminProductParams{
		CategoryID: in.CategoryID, SizeGuideID: in.SizeGuideID, Name: in.Name, Slug: in.Slug,
		Description: in.Description, Tag: in.Tag, VipReleaseAt: in.VipReleaseAt, PublicReleaseAt: in.PublicReleaseAt,
		IsFeatured: in.IsFeatured, IsBestseller: in.IsBestseller, IsClearance: in.IsClearance, IsActive: isActive,
	})
	if err != nil {
		if uErr := mapPgUniqueErr(err, "slug", "DUPLICATE_SLUG", "Slug produk sudah digunakan."); uErr != nil {
			return nil, uErr
		}
		return nil, fmt.Errorf("admin create product insert: %w", err)
	}

	for idx, img := range in.Images {
		if _, err := qtx.CreateProductImage(ctx, sqlc.CreateProductImageParams{
			ProductID: created.ID, ImageUrl: strings.TrimSpace(img.ImageURL), AltText: strings.TrimSpace(img.AltText),
			SortOrder: int32(idx), IsPrimary: idx == 0,
		}); err != nil {
			return nil, fmt.Errorf("admin create product image: %w", err)
		}
	}

	for _, v := range in.Variants {
		vActive := true
		if v.IsActive != nil {
			vActive = *v.IsActive
		}
		if _, err := qtx.CreateProductVariant(ctx, sqlc.CreateProductVariantParams{
			ProductID: created.ID, Sku: v.SKU, ColorName: v.ColorName, ColorHex: v.ColorHex,
			SizeLabel: v.SizeLabel, WeightGrams: v.WeightGrams, PriceRegular: v.PriceRegular,
			PriceVip: v.PriceVIP, StockQty: v.StockQty, IsActive: vActive,
		}); err != nil {
			if uErr := mapPgUniqueErr(err, "variants.sku", "DUPLICATE_SKU", fmt.Sprintf("SKU %s sudah terdaftar.", v.SKU)); uErr != nil {
				return nil, uErr
			}
			return nil, fmt.Errorf("admin create variant: %w", err)
		}
	}

	if err := s.writeAuditLog(ctx, qtx, actor, "CREATE_PRODUCT", "PRODUCT", created.ID.String(),
		fmt.Sprintf("Membuat produk %s.", created.Name), nil, map[string]any{"slug": created.Slug, "variant_count": len(in.Variants)}, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin create product commit: %w", err)
	}
	return s.GetAdminProduct(ctx, created.ID)
}

func (s *AdminService) UpdateAdminProduct(ctx context.Context, actor AdminActor, productID uuid.UUID, raw AdminProductInput) (*AdminProductDTO, error) {
	in, err := validateAdminProductInput(raw, false)
	if err != nil {
		return nil, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin update product begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	existing, err := qtx.GetAdminProductByID(ctx, productID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin update product get: %w", err)
	}
	isActive := existing.IsActive
	if in.IsActive != nil {
		isActive = *in.IsActive
	}

	if _, err := qtx.UpdateAdminProduct(ctx, sqlc.UpdateAdminProductParams{
		ID: productID, CategoryID: in.CategoryID, SizeGuideID: in.SizeGuideID, Name: in.Name, Slug: in.Slug,
		Description: in.Description, Tag: in.Tag, VipReleaseAt: in.VipReleaseAt, PublicReleaseAt: in.PublicReleaseAt,
		IsFeatured: in.IsFeatured, IsBestseller: in.IsBestseller, IsClearance: in.IsClearance, IsActive: isActive,
	}); err != nil {
		if uErr := mapPgUniqueErr(err, "slug", "DUPLICATE_SLUG", "Slug produk sudah digunakan."); uErr != nil {
			return nil, uErr
		}
		return nil, fmt.Errorf("admin update product exec: %w", err)
	}

	if err := qtx.DeleteProductImagesByProductID(ctx, productID); err != nil {
		return nil, fmt.Errorf("admin update product clear images: %w", err)
	}
	for idx, img := range in.Images {
		if _, err := qtx.CreateProductImage(ctx, sqlc.CreateProductImageParams{
			ProductID: productID, ImageUrl: strings.TrimSpace(img.ImageURL), AltText: strings.TrimSpace(img.AltText),
			SortOrder: int32(idx), IsPrimary: idx == 0,
		}); err != nil {
			return nil, fmt.Errorf("admin update product insert image: %w", err)
		}
	}

	for _, v := range in.Variants {
		vActive := true
		if v.IsActive != nil {
			vActive = *v.IsActive
		}
		if v.ID != nil && *v.ID != uuid.Nil {
			if _, err := qtx.UpdateProductVariant(ctx, sqlc.UpdateProductVariantParams{
				ID: *v.ID, Sku: v.SKU, ColorName: v.ColorName, ColorHex: v.ColorHex,
				SizeLabel: v.SizeLabel, WeightGrams: v.WeightGrams, PriceRegular: v.PriceRegular,
				PriceVip: v.PriceVIP, StockQty: v.StockQty, IsActive: vActive, ProductID: productID,
			}); err != nil {
				if uErr := mapPgUniqueErr(err, "variants.sku", "DUPLICATE_SKU", fmt.Sprintf("SKU %s sudah terdaftar.", v.SKU)); uErr != nil {
					return nil, uErr
				}
				return nil, fmt.Errorf("admin update variant: %w", err)
			}
		} else {
			if _, err := qtx.CreateProductVariant(ctx, sqlc.CreateProductVariantParams{
				ProductID: productID, Sku: v.SKU, ColorName: v.ColorName, ColorHex: v.ColorHex,
				SizeLabel: v.SizeLabel, WeightGrams: v.WeightGrams, PriceRegular: v.PriceRegular,
				PriceVip: v.PriceVIP, StockQty: v.StockQty, IsActive: vActive,
			}); err != nil {
				if uErr := mapPgUniqueErr(err, "variants.sku", "DUPLICATE_SKU", fmt.Sprintf("SKU %s sudah terdaftar.", v.SKU)); uErr != nil {
					return nil, uErr
				}
				return nil, fmt.Errorf("admin create variant on update: %w", err)
			}
		}
	}

	if err := s.writeAuditLog(ctx, qtx, actor, "UPDATE_PRODUCT", "PRODUCT", productID.String(),
		fmt.Sprintf("Memperbarui produk %s.", in.Name),
		map[string]any{"name": existing.Name, "is_active": existing.IsActive},
		map[string]any{"name": in.Name, "is_active": isActive}, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin update product commit: %w", err)
	}
	return s.GetAdminProduct(ctx, productID)
}

func (s *AdminService) ArchiveAdminProduct(ctx context.Context, actor AdminActor, productID uuid.UUID) (*AdminProductDTO, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin archive product begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	existing, err := qtx.GetAdminProductByID(ctx, productID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin archive product get: %w", err)
	}
	nextState := !existing.IsActive
	if _, err := qtx.SetAdminProductActive(ctx, sqlc.SetAdminProductActiveParams{ID: productID, IsActive: nextState}); err != nil {
		return nil, fmt.Errorf("admin archive product toggle: %w", err)
	}
	action := "ARCHIVE_PRODUCT"
	summary := fmt.Sprintf("Mengarsipkan produk %s.", existing.Name)
	if nextState {
		action = "ACTIVATE_PRODUCT"
		summary = fmt.Sprintf("Mengaktifkan kembali produk %s.", existing.Name)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, action, "PRODUCT", productID.String(), summary,
		map[string]any{"is_active": existing.IsActive}, map[string]any{"is_active": nextState}, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin archive product commit: %w", err)
	}
	return s.GetAdminProduct(ctx, productID)
}

// ==================== VOUCHERS ====================

type AdminVoucherInput struct {
	Code           string    `json:"code"`
	Title          string    `json:"title"`
	Description    string    `json:"description"`
	DiscountType   string    `json:"discount_type"`
	DiscountValue  int64     `json:"discount_value"`
	MaxDiscount    *int64    `json:"max_discount"`
	MinOrderAmount int64     `json:"min_order_amount"`
	TargetRole     string    `json:"target_role"`
	StartsAt       time.Time `json:"starts_at"`
	EndsAt         time.Time `json:"ends_at"`
	IsActive       *bool     `json:"is_active,omitempty"`
}

func validateAdminVoucherInput(in AdminVoucherInput) (AdminVoucherInput, error) {
	in.Code = strings.ToUpper(strings.TrimSpace(in.Code))
	in.Title = strings.TrimSpace(in.Title)
	in.Description = strings.TrimSpace(in.Description)
	in.DiscountType = strings.ToUpper(strings.TrimSpace(in.DiscountType))
	in.TargetRole = strings.ToUpper(strings.TrimSpace(in.TargetRole))

	if len(in.Code) < 3 || len(in.Code) > 40 {
		return in, NewAppError(422, "code", "VALIDATION_ERROR", "Kode voucher harus 3–40 karakter.")
	}
	if in.DiscountType != "FIXED" && in.DiscountType != "PERCENTAGE" {
		return in, NewAppError(422, "discount_type", "VALIDATION_ERROR", "Tipe diskon harus FIXED atau PERCENTAGE.")
	}
	if in.DiscountValue <= 0 {
		return in, NewAppError(422, "discount_value", "VALIDATION_ERROR", "Nilai diskon harus lebih dari 0.")
	}
	if in.DiscountType == "PERCENTAGE" && in.DiscountValue > 100 {
		return in, NewAppError(422, "discount_value", "VALIDATION_ERROR", "Diskon persentase maksimal 100%.")
	}
	if in.TargetRole != "ALL_MEMBERS" && in.TargetRole != "VIP_ONLY" {
		return in, NewAppError(422, "target_role", "VALIDATION_ERROR", "Target voucher harus ALL_MEMBERS atau VIP_ONLY.")
	}
	if in.MinOrderAmount < 0 {
		return in, NewAppError(422, "min_order_amount", "VALIDATION_ERROR", "Minimal belanja tidak boleh negatif.")
	}
	if !in.StartsAt.Before(in.EndsAt) {
		return in, NewAppError(422, "ends_at", "VALIDATION_ERROR", "Waktu berakhir harus setelah waktu mulai.")
	}
	return in, nil
}

func (s *AdminService) ListAdminVouchers(ctx context.Context) ([]VoucherDTO, error) {
	rows, err := s.queries.ListAdminVouchers(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin list vouchers: %w", err)
	}
	out := make([]VoucherDTO, 0, len(rows))
	for _, v := range rows {
		out = append(out, toVoucherDTO(v, RoleMemberVIP))
	}
	return out, nil
}

func (s *AdminService) CreateAdminVoucher(ctx context.Context, actor AdminActor, raw AdminVoucherInput) (*VoucherDTO, error) {
	in, err := validateAdminVoucherInput(raw)
	if err != nil {
		return nil, err
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	var maxDisc pgtype.Int8
	if in.MaxDiscount != nil && *in.MaxDiscount > 0 {
		maxDisc = pgtype.Int8{Int64: *in.MaxDiscount, Valid: true}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin create voucher begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	created, err := qtx.CreateVoucher(ctx, sqlc.CreateVoucherParams{
		Code: in.Code, Title: in.Title, Description: in.Description,
		DiscountType: in.DiscountType, DiscountValue: in.DiscountValue,
		MaxDiscount: maxDisc, MinOrderAmount: in.MinOrderAmount,
		TargetRole: in.TargetRole, StartsAt: in.StartsAt.UTC(), EndsAt: in.EndsAt.UTC(), IsActive: isActive,
	})
	if err != nil {
		if uErr := mapPgUniqueErr(err, "code", "DUPLICATE_VOUCHER_CODE", "Kode voucher sudah ada."); uErr != nil {
			return nil, uErr
		}
		return nil, fmt.Errorf("admin create voucher insert: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "CREATE_VOUCHER", "VOUCHER", created.Code,
		fmt.Sprintf("Membuat voucher %s.", created.Code), nil, created, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin create voucher commit: %w", err)
	}
	dto := toVoucherDTO(created, RoleMemberVIP)
	return &dto, nil
}

func (s *AdminService) UpdateAdminVoucher(ctx context.Context, actor AdminActor, voucherID uuid.UUID, raw AdminVoucherInput) (*VoucherDTO, error) {
	in, err := validateAdminVoucherInput(raw)
	if err != nil {
		return nil, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin update voucher begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	existing, err := qtx.GetVoucherByID(ctx, voucherID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "VOUCHER_NOT_FOUND", "Voucher tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin update voucher get: %w", err)
	}
	isActive := existing.IsActive
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	var maxDisc pgtype.Int8
	if in.MaxDiscount != nil && *in.MaxDiscount > 0 {
		maxDisc = pgtype.Int8{Int64: *in.MaxDiscount, Valid: true}
	}

	updated, err := qtx.UpdateVoucher(ctx, sqlc.UpdateVoucherParams{
		ID: voucherID, Code: in.Code, Title: in.Title, Description: in.Description,
		DiscountType: in.DiscountType, DiscountValue: in.DiscountValue,
		MaxDiscount: maxDisc, MinOrderAmount: in.MinOrderAmount,
		TargetRole: in.TargetRole, StartsAt: in.StartsAt.UTC(), EndsAt: in.EndsAt.UTC(), IsActive: isActive,
	})
	if err != nil {
		if uErr := mapPgUniqueErr(err, "code", "DUPLICATE_VOUCHER_CODE", "Kode voucher sudah ada."); uErr != nil {
			return nil, uErr
		}
		return nil, fmt.Errorf("admin update voucher exec: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "UPDATE_VOUCHER", "VOUCHER", updated.Code,
		fmt.Sprintf("Memperbarui voucher %s.", updated.Code), existing, updated, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin update voucher commit: %w", err)
	}
	dto := toVoucherDTO(updated, RoleMemberVIP)
	return &dto, nil
}

func (s *AdminService) DeleteAdminVoucher(ctx context.Context, actor AdminActor, voucherID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("admin delete voucher begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	existing, err := qtx.GetVoucherByID(ctx, voucherID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return NewAppError(404, "", "VOUCHER_NOT_FOUND", "Voucher tidak ditemukan.")
		}
		return fmt.Errorf("admin delete voucher get: %w", err)
	}
	if _, err := qtx.DeleteVoucher(ctx, voucherID); err != nil {
		return fmt.Errorf("admin delete voucher exec: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "DELETE_VOUCHER", "VOUCHER", existing.Code,
		fmt.Sprintf("Menghapus voucher %s.", existing.Code), existing, nil, ""); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// ==================== CUSTOMERS & WA CSV EXPORT ====================

type AdminCustomerDTO struct {
	ID            uuid.UUID `json:"id"`
	FullName      string    `json:"full_name"`
	Username      string    `json:"username"`
	WaNumber      string    `json:"wa_number"`
	Role          string    `json:"role"`
	Status        string    `json:"status"`
	WaPromoOptIn  bool      `json:"wa_promo_opt_in"`
	LifetimeSpend int64     `json:"lifetime_spend"`
	TotalOrders   int64     `json:"total_orders"`
	CreatedAt     time.Time `json:"created_at"`
}

type AdminCustomersResult struct {
	Items       []AdminCustomerDTO `json:"items"`
	TotalActive int64              `json:"total_active"`
	TotalVip    int64              `json:"total_vip"`
	TotalOptIn  int64              `json:"total_opt_in"`
	Page        int                `json:"page"`
	Limit       int                `json:"limit"`
	TotalItems  int64              `json:"total_items"`
	TotalPages  int                `json:"total_pages"`
}

func (s *AdminService) ListAdminCustomers(ctx context.Context, q, roleFilter string, optIn *bool, page, limit int) (*AdminCustomersResult, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}
	offset := (page - 1) * limit

	var qWa string
	if strings.TrimSpace(q) != "" {
		norm := security.NormalizeWaNumber(q)
		if strings.HasPrefix(norm, "628") {
			qWa = norm
		}
	}

	summary, err := s.queries.GetAdminCustomerSummary(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin customer summary: %w", err)
	}
	total, err := s.queries.CountAdminCustomers(ctx, sqlc.CountAdminCustomersParams{
		RoleFilter: pgText(roleFilter), OptIn: pgBool(optIn), Q: pgText(q), QWa: pgText(qWa),
	})
	if err != nil {
		return nil, fmt.Errorf("admin count customers: %w", err)
	}
	rows, err := s.queries.ListAdminCustomers(ctx, sqlc.ListAdminCustomersParams{
		RoleFilter: pgText(roleFilter), OptIn: pgBool(optIn), Q: pgText(q), QWa: pgText(qWa),
		LimitVal: int32(limit), OffsetVal: int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("admin list customers: %w", err)
	}

	items := make([]AdminCustomerDTO, 0, len(rows))
	for _, r := range rows {
		items = append(items, AdminCustomerDTO{
			ID: r.ID, FullName: r.FullName, Username: r.Username, WaNumber: r.WaNumber,
			Role: r.Role, Status: r.Status, WaPromoOptIn: r.WaPromoOptIn,
			LifetimeSpend: r.LifetimeSpend, TotalOrders: r.TotalOrders, CreatedAt: r.CreatedAt.UTC(),
		})
	}
	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}
	return &AdminCustomersResult{
		Items: items, TotalActive: summary.TotalActive, TotalVip: summary.TotalVip, TotalOptIn: summary.TotalOptIn,
		Page: page, Limit: limit, TotalItems: total, TotalPages: totalPages,
	}, nil
}

func (s *AdminService) OverrideCustomerTier(ctx context.Context, actor AdminActor, customerID uuid.UUID, newRole, reason string) (*AdminCustomerDTO, error) {
	newRole = strings.ToUpper(strings.TrimSpace(newRole))
	reason = strings.TrimSpace(reason)
	if newRole != RoleMember && newRole != RoleMemberVIP {
		return nil, NewAppError(422, "role", "VALIDATION_ERROR", "Role tujuan harus MEMBER atau MEMBER_VIP.")
	}
	if len(reason) < 4 {
		return nil, NewAppError(422, "reason", "VALIDATION_ERROR", "Alasan perubahan tier wajib diisi (minimal 4 karakter).")
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin tier override begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	user, err := qtx.GetUserByIDForUpdate(ctx, customerID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "USER_NOT_FOUND", "Pelanggan tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin tier override lock user: %w", err)
	}
	if user.Role == RoleAdmin {
		return nil, NewAppError(403, "", "CANNOT_MODIFY_ADMIN", "Tidak dapat mengubah tier akun Admin.")
	}

	updated, err := qtx.UpgradeUserRole(ctx, sqlc.UpgradeUserRoleParams{ID: customerID, Role: newRole})
	if err != nil {
		return nil, fmt.Errorf("admin tier override update: %w", err)
	}
	if _, err := qtx.CreateTierHistory(ctx, sqlc.CreateTierHistoryParams{
		UserID: customerID, OldRole: user.Role, NewRole: newRole,
		TriggerType: "ADMIN_OVERRIDE", OrderID: nil, ChangedBy: uuidPtr(actor.UserID), Reason: reason,
	}); err != nil {
		return nil, fmt.Errorf("admin tier override history: %w", err)
	}

	notifTitle := "Status Akun Anda Diperbarui"
	notifBody := "Tier keanggotaan Kofu Anda kini telah disesuaikan menjadi Member Reguler."
	if newRole == RoleMemberVIP {
		notifTitle = "Selamat, Anda Ditetapkan Sebagai Member VIP!"
		notifBody = "Nikmati harga khusus VIP dan akses awal produk rilis baru."
	}
	_, _ = qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
		UserID: customerID, Type: "VIP_OVERRIDE", Title: notifTitle, Body: notifBody, Href: "/account",
	})

	if err := s.writeAuditLog(ctx, qtx, actor, "OVERRIDE_CUSTOMER_TIER", "USER", customerID.String(),
		fmt.Sprintf("Mengubah tier %s dari %s ke %s.", user.Username, user.Role, newRole),
		map[string]any{"role": user.Role}, map[string]any{"role": newRole}, reason); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin tier override commit: %w", err)
	}

	return &AdminCustomerDTO{
		ID: updated.ID, FullName: updated.FullName, Username: updated.Username, WaNumber: updated.WaNumber,
		Role: updated.Role, Status: updated.Status, WaPromoOptIn: updated.WaPromoOptIn,
		LifetimeSpend: updated.LifetimeSpend, CreatedAt: updated.CreatedAt.UTC(),
	}, nil
}

func (s *AdminService) ExportWaOptInCSV(ctx context.Context, actor AdminActor) ([]byte, int, error) {
	rows, err := s.queries.ListCustomersForWaExport(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("export wa list: %w", err)
	}

	var buf bytes.Buffer
	w := csv.NewWriter(&buf)
	if err := w.Write([]string{"nama", "username", "wa_number", "role", "lifetime_spend"}); err != nil {
		return nil, 0, fmt.Errorf("export wa header: %w", err)
	}
	for _, r := range rows {
		if err := w.Write([]string{
			r.FullName, r.Username, r.WaNumber, r.Role, strconv.FormatInt(r.LifetimeSpend, 10),
		}); err != nil {
			return nil, 0, fmt.Errorf("export wa row: %w", err)
		}
	}
	w.Flush()
	if err := w.Error(); err != nil {
		return nil, 0, fmt.Errorf("export wa flush: %w", err)
	}

	if err := s.writeAuditLog(ctx, s.queries, actor, "EXPORT_WA_CSV", "CUSTOMER", "wa_opt_in",
		fmt.Sprintf("Mengekspor %d nomor WA pelanggan opt-in promo ke CSV.", len(rows)),
		nil, map[string]any{"row_count": len(rows)}, ""); err != nil {
		return nil, 0, err
	}
	return buf.Bytes(), len(rows), nil
}

// ==================== SETTINGS & AUDIT LOGS ====================

type AdminSettingsDTO struct {
	Settings    map[string]any       `json:"settings"`
	Integration IntegrationStatusDTO `json:"integration"`
}

func (s *AdminService) GetSettings(ctx context.Context) (*AdminSettingsDTO, error) {
	rows, err := s.queries.ListAppSettings(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin get settings: %w", err)
	}
	m := make(map[string]any, len(rows))
	for _, r := range rows {
		var val any
		if err := json.Unmarshal(r.ValueJson, &val); err == nil {
			m[r.Key] = val
		} else {
			m[r.Key] = string(r.ValueJson)
		}
	}
	return &AdminSettingsDTO{
		Settings:    m,
		Integration: s.integrationStatus,
	}, nil
}

var allowedSettingKeys = map[string]bool{
	"vip_threshold_amount":         true,
	"payment_expire_minutes":       true,
	"default_shipping_etd_days":    true,
	"auto_complete_grace_hours":    true,
	"failed_order_retention_days":  true,
	"warehouse_origin_label":       true,
	"warehouse_origin_district_id": true,
	"cs_wa_number":                 true,
	"topbar_announcement":          true,
}

func (s *AdminService) UpdateSettings(ctx context.Context, actor AdminActor, updates map[string]any) (*AdminSettingsDTO, error) {
	if len(updates) == 0 {
		return nil, NewAppError(422, "settings", "VALIDATION_ERROR", "Tidak ada pengaturan yang diubah.")
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin update settings begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	beforeMap := readSettingsMap(ctx, qtx)
	beforeOut := make(map[string]any)
	afterOut := make(map[string]any)

	for k, v := range updates {
		if !allowedSettingKeys[k] {
			return nil, NewAppError(422, k, "UNKNOWN_SETTING_KEY", fmt.Sprintf("Kunci pengaturan %s tidak dikenal.", k))
		}
		if k == "cs_wa_number" {
			if str, ok := v.(string); ok {
				v = security.NormalizeWaNumber(str)
			}
		}
		if prevRaw, ok := beforeMap[k]; ok {
			var prevVal any
			if json.Unmarshal(prevRaw, &prevVal) == nil {
				beforeOut[k] = prevVal
			}
		}
		valBytes, mErr := json.Marshal(v)
		if mErr != nil {
			return nil, fmt.Errorf("marshal setting %s: %w", k, mErr)
		}
		if err := qtx.UpsertAppSetting(ctx, sqlc.UpsertAppSettingParams{
			Key: k, ValueJson: valBytes, UpdatedBy: uuidPtr(actor.UserID),
		}); err != nil {
			return nil, fmt.Errorf("upsert setting %s: %w", k, err)
		}
		afterOut[k] = v
	}

	// Note: Increasing vip_threshold_amount does NOT demote existing MEMBER_VIP users (BR-006 grandfathered).
	if err := s.writeAuditLog(ctx, qtx, actor, "UPDATE_SETTINGS", "SETTINGS", "app_settings",
		"Memperbarui parameter pengaturan dinamis sistem.", beforeOut, afterOut, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin update settings commit: %w", err)
	}
	return s.GetSettings(ctx)
}

type AuditLogDTO struct {
	ID            uuid.UUID       `json:"id"`
	ActorID       *uuid.UUID      `json:"actor_id"`
	ActorName     string          `json:"actor_name"`
	ActorUsername string          `json:"actor_username"`
	Action        string          `json:"action"`
	EntityType    string          `json:"entity_type"`
	EntityID      string          `json:"entity_id"`
	Summary       string          `json:"summary"`
	BeforeJSON    json.RawMessage `json:"before_json,omitempty"`
	AfterJSON     json.RawMessage `json:"after_json,omitempty"`
	Reason        *string         `json:"reason,omitempty"`
	IPAddress     string          `json:"ip_address"`
	CreatedAt     time.Time       `json:"created_at"`
}

type AuditLogListResult struct {
	Items      []AuditLogDTO `json:"items"`
	Page       int           `json:"page"`
	Limit      int           `json:"limit"`
	TotalItems int64         `json:"total_items"`
	TotalPages int           `json:"total_pages"`
}

func (s *AdminService) ListAuditLogs(ctx context.Context, entityType, action string, page, limit int) (*AuditLogListResult, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}
	offset := (page - 1) * limit

	total, err := s.queries.CountAuditLogs(ctx, sqlc.CountAuditLogsParams{
		EntityType: pgText(entityType), Action: pgText(action),
	})
	if err != nil {
		return nil, fmt.Errorf("count audit logs: %w", err)
	}
	rows, err := s.queries.ListAuditLogs(ctx, sqlc.ListAuditLogsParams{
		EntityType: pgText(entityType), Action: pgText(action),
		LimitVal: int32(limit), OffsetVal: int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("list audit logs: %w", err)
	}

	items := make([]AuditLogDTO, 0, len(rows))
	for _, r := range rows {
		var reason *string
		if r.Reason.Valid {
			s := r.Reason.String
			reason = &s
		}
		items = append(items, AuditLogDTO{
			ID: r.ID, ActorID: r.ActorID, ActorName: r.ActorName, ActorUsername: r.ActorUsername,
			Action: r.Action, EntityType: r.EntityType, EntityID: r.EntityID, Summary: r.Summary,
			BeforeJSON: json.RawMessage(r.BeforeJson), AfterJSON: json.RawMessage(r.AfterJson),
			Reason: reason, IPAddress: r.IpAddress, CreatedAt: r.CreatedAt.UTC(),
		})
	}
	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}
	return &AuditLogListResult{Items: items, Page: page, Limit: limit, TotalItems: total, TotalPages: totalPages}, nil
}
