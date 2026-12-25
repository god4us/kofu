package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/repository/sqlc"
)

type BannerDTO struct {
	ID              uuid.UUID `json:"id"`
	BadgeText       string    `json:"badge_text"`
	Title           string    `json:"title"`
	Subtitle        string    `json:"subtitle"`
	CtaLabel        string    `json:"cta_label"`
	CtaHref         string    `json:"cta_href"`
	ImageURLDesktop string    `json:"image_url_desktop"`
	ImageURLMobile  string    `json:"image_url_mobile"`
	SortOrder       int32     `json:"sort_order"`
}

type CategoryDTO struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Slug      string    `json:"slug"`
	ImageURL  string    `json:"image_url"`
	SortOrder int32     `json:"sort_order"`
}

type ProductImageDTO struct {
	ID        uuid.UUID `json:"id"`
	ImageURL  string    `json:"image_url"`
	AltText   string    `json:"alt_text"`
	SortOrder int32     `json:"sort_order"`
	IsPrimary bool      `json:"is_primary"`
}

type ProductVariantDTO struct {
	ID           uuid.UUID `json:"id"`
	SKU          string    `json:"sku"`
	ColorName    string    `json:"color_name"`
	ColorHex     string    `json:"color_hex"`
	SizeLabel    string    `json:"size_label"`
	WeightGrams  int32     `json:"weight_grams"`
	PriceRegular int64     `json:"price_regular"`
	PriceVIP     int64     `json:"price_vip"`
	DisplayPrice int64     `json:"display_price"`
	StockQty     int32     `json:"stock_qty"`
}

type SizeGuideDTO struct {
	ID      uuid.UUID       `json:"id"`
	Name    string          `json:"name"`
	Columns json.RawMessage `json:"columns"`
	Rows    json.RawMessage `json:"rows"`
	Notes   string          `json:"notes"`
}

type ColorSwatchDTO struct {
	Name string `json:"name"`
	Hex  string `json:"hex"`
}

type ProductCardDTO struct {
	ID                  uuid.UUID           `json:"id"`
	CategoryID          uuid.UUID           `json:"category_id"`
	CategoryName        string              `json:"category_name"`
	CategorySlug        string              `json:"category_slug"`
	Name                string              `json:"name"`
	Slug                string              `json:"slug"`
	Tag                 string              `json:"tag"`
	PrimaryImageURL     string              `json:"primary_image_url"`
	MinPriceRegular     int64               `json:"min_price_regular"`
	MinPriceVIP         int64               `json:"min_price_vip"`
	DisplayPrice        int64               `json:"display_price"`
	TotalStock          int64               `json:"total_stock"`
	VipReleaseAt        *time.Time          `json:"vip_release_at"`
	PublicReleaseAt     *time.Time          `json:"public_release_at"`
	ReleasePhase        string              `json:"release_phase"`
	CanPurchase         bool                `json:"can_purchase"`
	PurchaseBlockReason string              `json:"purchase_block_reason,omitempty"`
	IsFeatured          bool                `json:"is_featured"`
	IsBestseller        bool                `json:"is_bestseller"`
	IsClearance         bool                `json:"is_clearance"`
	AvailableSizes      []string            `json:"available_sizes"`
	Colors              []ColorSwatchDTO    `json:"colors"`
	Images              []ProductImageDTO   `json:"images"`
	Variants            []ProductVariantDTO `json:"variants"`
}

type ProductDetailDTO struct {
	ID                  uuid.UUID           `json:"id"`
	CategoryID          uuid.UUID           `json:"category_id"`
	CategoryName        string              `json:"category_name"`
	CategorySlug        string              `json:"category_slug"`
	SizeGuideID         *uuid.UUID          `json:"size_guide_id"`
	SizeGuide           *SizeGuideDTO       `json:"size_guide"`
	Name                string              `json:"name"`
	Slug                string              `json:"slug"`
	Description         string              `json:"description"`
	Tag                 string              `json:"tag"`
	PrimaryImageURL     string              `json:"primary_image_url"`
	MinPriceRegular     int64               `json:"min_price_regular"`
	MinPriceVIP         int64               `json:"min_price_vip"`
	DisplayPrice        int64               `json:"display_price"`
	TotalStock          int64               `json:"total_stock"`
	VipReleaseAt        *time.Time          `json:"vip_release_at"`
	PublicReleaseAt     *time.Time          `json:"public_release_at"`
	ReleasePhase        string              `json:"release_phase"`
	CanPurchase         bool                `json:"can_purchase"`
	PurchaseBlockReason string              `json:"purchase_block_reason,omitempty"`
	IsFeatured          bool                `json:"is_featured"`
	IsBestseller        bool                `json:"is_bestseller"`
	IsClearance         bool                `json:"is_clearance"`
	Colors              []ColorSwatchDTO    `json:"colors"`
	Images              []ProductImageDTO   `json:"images"`
	Variants            []ProductVariantDTO `json:"variants"`
	RelatedProducts     []ProductCardDTO    `json:"related_products"`
	ServerTime          time.Time           `json:"server_time"`
}

type StorefrontDTO struct {
	Banners            []BannerDTO      `json:"banners"`
	Categories         []CategoryDTO    `json:"categories"`
	NewVipReleases     []ProductCardDTO `json:"new_vip_releases"`
	FeaturedProducts   []ProductCardDTO `json:"featured_products"`
	ClearanceProducts  []ProductCardDTO `json:"clearance_products"`
	TopbarAnnouncement string           `json:"topbar_announcement"`
	CsWaNumber         string           `json:"cs_wa_number"`
	VipThresholdAmount int64            `json:"vip_threshold_amount"`
	ServerTime         time.Time        `json:"server_time"`
}

type CatalogFilter struct {
	Query        string
	CategorySlug string
	Size         string
	ReleasePhase string
	Tag          string
	InStockOnly  *bool
	Sort         string
	Page         int
	Limit        int
}

type CatalogListResult struct {
	Items      []ProductCardDTO `json:"items"`
	Page       int              `json:"page"`
	Limit      int              `json:"limit"`
	TotalItems int64            `json:"total_items"`
	TotalPages int              `json:"total_pages"`
	ServerTime time.Time        `json:"server_time"`
}

type FAQItemDTO struct {
	ID        uuid.UUID `json:"id"`
	Category  string    `json:"category"`
	Question  string    `json:"question"`
	Answer    string    `json:"answer"`
	SortOrder int32     `json:"sort_order"`
}

type FAQListDTO struct {
	Items      []FAQItemDTO `json:"items"`
	CsWaNumber string       `json:"cs_wa_number"`
}

type CatalogService struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
}

func NewCatalogService(pool *pgxpool.Pool) *CatalogService {
	return &CatalogService{
		pool:    pool,
		queries: sqlc.New(pool),
	}
}

func (s *CatalogService) loadImagesAndVariants(ctx context.Context, productIDs []uuid.UUID, role string) (map[uuid.UUID][]ProductImageDTO, map[uuid.UUID][]ProductVariantDTO, error) {
	imgMap := make(map[uuid.UUID][]ProductImageDTO, len(productIDs))
	varMap := make(map[uuid.UUID][]ProductVariantDTO, len(productIDs))
	if len(productIDs) == 0 {
		return imgMap, varMap, nil
	}

	imgs, err := s.queries.ListProductImagesByProductIDs(ctx, productIDs)
	if err != nil {
		return nil, nil, fmt.Errorf("batch load product images: %w", err)
	}
	for _, img := range imgs {
		imgMap[img.ProductID] = append(imgMap[img.ProductID], ProductImageDTO{
			ID:        img.ID,
			ImageURL:  img.ImageUrl,
			AltText:   img.AltText,
			SortOrder: img.SortOrder,
			IsPrimary: img.IsPrimary,
		})
	}

	vars, err := s.queries.ListProductVariantsByProductIDs(ctx, productIDs)
	if err != nil {
		return nil, nil, fmt.Errorf("batch load product variants: %w", err)
	}
	for _, v := range vars {
		varMap[v.ProductID] = append(varMap[v.ProductID], ProductVariantDTO{
			ID:           v.ID,
			SKU:          v.Sku,
			ColorName:    v.ColorName,
			ColorHex:     v.ColorHex,
			SizeLabel:    v.SizeLabel,
			WeightGrams:  v.WeightGrams,
			PriceRegular: v.PriceRegular,
			PriceVIP:     v.PriceVip,
			DisplayPrice: tierPrice(role, v.PriceRegular, v.PriceVip),
			StockQty:     v.StockQty,
		})
	}
	return imgMap, varMap, nil
}

func buildProductCard(
	id, catID uuid.UUID,
	catName, catSlug, name, slug, tag string,
	vipAt, pubAt *time.Time,
	isFeatured, isBestseller, isClearance bool,
	imgs []ProductImageDTO,
	vars []ProductVariantDTO,
	role string,
	now time.Time,
) ProductCardDTO {
	if imgs == nil {
		imgs = []ProductImageDTO{}
	}
	if vars == nil {
		vars = []ProductVariantDTO{}
	}

	primaryURL := ""
	if len(imgs) > 0 {
		primaryURL = imgs[0].ImageURL
	}

	var minReg, minVip, totalStock int64
	seenSize := make(map[string]struct{}, len(vars))
	sizes := make([]string, 0, len(vars))
	seenColor := make(map[string]struct{}, len(vars))
	colors := make([]ColorSwatchDTO, 0, len(vars))
	for i, v := range vars {
		if i == 0 || v.PriceRegular < minReg {
			minReg = v.PriceRegular
		}
		if i == 0 || v.PriceVIP < minVip {
			minVip = v.PriceVIP
		}
		totalStock += int64(v.StockQty)
		if _, ok := seenSize[v.SizeLabel]; !ok {
			seenSize[v.SizeLabel] = struct{}{}
			sizes = append(sizes, v.SizeLabel)
		}
		colorKey := strings.ToLower(strings.TrimSpace(v.ColorName))
		if colorKey != "" {
			if _, ok := seenColor[colorKey]; !ok {
				seenColor[colorKey] = struct{}{}
				colors = append(colors, ColorSwatchDTO{
					Name: v.ColorName,
					Hex:  v.ColorHex,
				})
			}
		}
	}

	phase := computeReleasePhase(now, vipAt, pubAt)
	canBuy, blockReason := evaluatePurchaseAccess(role, phase)

	return ProductCardDTO{
		ID:                  id,
		CategoryID:          catID,
		CategoryName:        catName,
		CategorySlug:        catSlug,
		Name:                name,
		Slug:                slug,
		Tag:                 tag,
		PrimaryImageURL:     primaryURL,
		MinPriceRegular:     minReg,
		MinPriceVIP:         minVip,
		DisplayPrice:        tierPrice(role, minReg, minVip),
		TotalStock:          totalStock,
		VipReleaseAt:        vipAt,
		PublicReleaseAt:     pubAt,
		ReleasePhase:        phase,
		CanPurchase:         canBuy,
		PurchaseBlockReason: blockReason,
		IsFeatured:          isFeatured,
		IsBestseller:        isBestseller,
		IsClearance:         isClearance,
		AvailableSizes:      sizes,
		Colors:              colors,
		Images:              imgs,
		Variants:            vars,
	}
}

func (s *CatalogService) GetStorefront(ctx context.Context, role string) (*StorefrontDTO, error) {
	effRole := effectiveRole(role)
	now := time.Now().UTC()

	bannersRows, err := s.queries.ListActiveBanners(ctx)
	if err != nil {
		return nil, fmt.Errorf("list active banners: %w", err)
	}
	banners := make([]BannerDTO, 0, len(bannersRows))
	for _, b := range bannersRows {
		banners = append(banners, BannerDTO{
			ID:              b.ID,
			BadgeText:       b.BadgeText,
			Title:           b.Title,
			Subtitle:        b.Subtitle,
			CtaLabel:        b.CtaLabel,
			CtaHref:         b.CtaHref,
			ImageURLDesktop: b.ImageUrlDesktop,
			ImageURLMobile:  b.ImageUrlMobile,
			SortOrder:       b.SortOrder,
		})
	}

	catRows, err := s.queries.ListActiveCategories(ctx)
	if err != nil {
		return nil, fmt.Errorf("list active categories: %w", err)
	}
	cats := make([]CategoryDTO, 0, len(catRows))
	for _, c := range catRows {
		cats = append(cats, CategoryDTO{
			ID:        c.ID,
			Name:      c.Name,
			Slug:      c.Slug,
			ImageURL:  c.ImageUrl,
			SortOrder: c.SortOrder,
		})
	}

	prodRows, err := s.queries.ListActiveProductsWithCategory(ctx)
	if err != nil {
		return nil, fmt.Errorf("list storefront products: %w", err)
	}

	productIDs := make([]uuid.UUID, 0, len(prodRows))
	for _, p := range prodRows {
		productIDs = append(productIDs, p.ID)
	}
	imgMap, varMap, err := s.loadImagesAndVariants(ctx, productIDs, effRole)
	if err != nil {
		return nil, err
	}

	newVIP := make([]ProductCardDTO, 0)
	featured := make([]ProductCardDTO, 0)
	clearance := make([]ProductCardDTO, 0)

	for _, p := range prodRows {
		card := buildProductCard(
			p.ID, p.CategoryID, p.CategoryName, p.CategorySlug,
			p.Name, p.Slug, p.Tag,
			derefTime(p.VipReleaseAt), derefTime(p.PublicReleaseAt),
			p.IsFeatured, p.IsBestseller, p.IsClearance,
			imgMap[p.ID], varMap[p.ID], effRole, now,
		)
		if card.Tag == "NEW_DROP" || card.ReleasePhase == PhaseComingSoon || card.ReleasePhase == PhaseVIPEarlyAccess {
			newVIP = append(newVIP, card)
		}
		if card.IsFeatured || card.IsBestseller {
			featured = append(featured, card)
		}
		if card.IsClearance || card.Tag == "CLEARANCE" {
			clearance = append(clearance, card)
		}
	}

	settings := readSettingsMap(ctx, s.queries)

	return &StorefrontDTO{
		Banners:            banners,
		Categories:         cats,
		NewVipReleases:     newVIP,
		FeaturedProducts:   featured,
		ClearanceProducts:  clearance,
		TopbarAnnouncement: settingStringFromMap(settings, "topbar_announcement", defaultTopbarAnnouncement),
		CsWaNumber:         settingStringFromMap(settings, "cs_wa_number", defaultCsWaNumber),
		VipThresholdAmount: settingInt64FromMap(settings, "vip_threshold_amount", defaultVipThreshold),
		ServerTime:         now,
	}, nil
}

func (s *CatalogService) ListProducts(ctx context.Context, role string, filter CatalogFilter) (*CatalogListResult, error) {
	effRole := effectiveRole(role)
	now := time.Now().UTC()

	sortBy := strings.ToLower(strings.TrimSpace(filter.Sort))
	if sortBy == "" {
		sortBy = "newest"
	}
	if sortBy == "release_soon" {
		sortBy = "upcoming"
	}
	switch sortBy {
	case "newest", "price_asc", "price_desc", "upcoming":
	default:
		return nil, NewAppError(422, "sort", "VALIDATION_ERROR", "Pilihan urutan tidak valid.")
	}

	phaseFilter := strings.ToUpper(strings.TrimSpace(filter.ReleasePhase))
	if phaseFilter != "" {
		switch phaseFilter {
		case PhaseComingSoon, PhaseVIPEarlyAccess, PhaseOpen:
		default:
			return nil, NewAppError(422, "release_phase", "VALIDATION_ERROR", "Filter fase rilis tidak valid.")
		}
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	limit := filter.Limit
	if limit < 1 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	offset := (page - 1) * limit

	total, err := s.queries.CountCatalogProducts(ctx, sqlc.CountCatalogProductsParams{
		Q:            pgText(filter.Query),
		CategorySlug: pgText(filter.CategorySlug),
		Tag:          pgText(filter.Tag),
		SizeLabel:    pgText(filter.Size),
		ReleasePhase: pgText(phaseFilter),
		NowTime:      now,
		InStockOnly:  pgBool(filter.InStockOnly),
	})
	if err != nil {
		return nil, fmt.Errorf("count catalog products: %w", err)
	}

	rows, err := s.queries.ListCatalogProducts(ctx, sqlc.ListCatalogProductsParams{
		Q:            pgText(filter.Query),
		CategorySlug: pgText(filter.CategorySlug),
		Tag:          pgText(filter.Tag),
		SizeLabel:    pgText(filter.Size),
		ReleasePhase: pgText(phaseFilter),
		NowTime:      now,
		InStockOnly:  pgBool(filter.InStockOnly),
		SortBy:       sortBy,
		IsVip:        effRole == RoleMemberVIP,
		LimitVal:     int32(limit),
		OffsetVal:    int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("list catalog products: %w", err)
	}

	productIDs := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		productIDs = append(productIDs, r.ID)
	}
	imgMap, varMap, err := s.loadImagesAndVariants(ctx, productIDs, effRole)
	if err != nil {
		return nil, err
	}

	items := make([]ProductCardDTO, 0, len(rows))
	for _, r := range rows {
		items = append(items, buildProductCard(
			r.ID, r.CategoryID, r.CategoryName, r.CategorySlug,
			r.Name, r.Slug, r.Tag,
			derefTime(r.VipReleaseAt), derefTime(r.PublicReleaseAt),
			r.IsFeatured, r.IsBestseller, r.IsClearance,
			imgMap[r.ID], varMap[r.ID], effRole, now,
		))
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}

	return &CatalogListResult{
		Items:      items,
		Page:       page,
		Limit:      limit,
		TotalItems: total,
		TotalPages: totalPages,
		ServerTime: now,
	}, nil
}

func (s *CatalogService) GetProductBySlug(ctx context.Context, role, slug string) (*ProductDetailDTO, error) {
	effRole := effectiveRole(role)
	now := time.Now().UTC()

	cleanSlug := strings.TrimSpace(slug)
	if cleanSlug == "" {
		return nil, NewAppError(404, "", "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.")
	}

	p, err := s.queries.GetActiveProductBySlug(ctx, cleanSlug)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "PRODUCT_NOT_FOUND", "Produk tidak ditemukan.")
		}
		return nil, fmt.Errorf("get product by slug: %w", err)
	}

	imgMap, varMap, err := s.loadImagesAndVariants(ctx, []uuid.UUID{p.ID}, effRole)
	if err != nil {
		return nil, err
	}

	var sizeGuide *SizeGuideDTO
	if p.SizeGuideID != nil {
		sg, err := s.queries.GetSizeGuideByID(ctx, *p.SizeGuideID)
		if err == nil {
			sizeGuide = &SizeGuideDTO{
				ID:      sg.ID,
				Name:    sg.Name,
				Columns: json.RawMessage(sg.ColumnsJson),
				Rows:    json.RawMessage(sg.RowsJson),
				Notes:   sg.Notes,
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("get size guide: %w", err)
		}
	}

	card := buildProductCard(
		p.ID, p.CategoryID, p.CategoryName, p.CategorySlug,
		p.Name, p.Slug, p.Tag,
		derefTime(p.VipReleaseAt), derefTime(p.PublicReleaseAt),
		p.IsFeatured, p.IsBestseller, p.IsClearance,
		imgMap[p.ID], varMap[p.ID], effRole, now,
	)

	// Load up to 3 related products with batch queries (0 N+1)
	related := make([]ProductCardDTO, 0, 3)
	candRows, err := s.queries.ListActiveProductsWithCategory(ctx)
	if err != nil {
		return nil, fmt.Errorf("list related products: %w", err)
	}
	candIDs := make([]uuid.UUID, 0, len(candRows))
	for _, c := range candRows {
		if c.ID != p.ID {
			candIDs = append(candIDs, c.ID)
		}
	}
	if len(candIDs) > 0 {
		relImgMap, relVarMap, err := s.loadImagesAndVariants(ctx, candIDs, effRole)
		if err != nil {
			return nil, err
		}
		targetSizes := make(map[string]struct{}, len(card.AvailableSizes))
		for _, sz := range card.AvailableSizes {
			targetSizes[strings.ToUpper(sz)] = struct{}{}
		}
		type scoredCard struct {
			card  ProductCardDTO
			score int
		}
		scored := make([]scoredCard, 0, len(candIDs))
		for _, c := range candRows {
			if c.ID == p.ID {
				continue
			}
			rc := buildProductCard(
				c.ID, c.CategoryID, c.CategoryName, c.CategorySlug,
				c.Name, c.Slug, c.Tag,
				derefTime(c.VipReleaseAt), derefTime(c.PublicReleaseAt),
				c.IsFeatured, c.IsBestseller, c.IsClearance,
				relImgMap[c.ID], relVarMap[c.ID], effRole, now,
			)
			sc := 0
			if rc.CategoryID == p.CategoryID {
				sc += 4
			}
			for _, sz := range rc.AvailableSizes {
				if _, ok := targetSizes[strings.ToUpper(sz)]; ok {
					sc += 2
					break
				}
			}
			if rc.TotalStock > 0 {
				sc += 1
			}
			scored = append(scored, scoredCard{card: rc, score: sc})
		}
		sort.SliceStable(scored, func(i, j int) bool {
			if scored[i].score != scored[j].score {
				return scored[i].score > scored[j].score
			}
			return scored[i].card.TotalStock > scored[j].card.TotalStock
		})
		limit := 3
		if len(scored) < limit {
			limit = len(scored)
		}
		for i := 0; i < limit; i++ {
			related = append(related, scored[i].card)
		}
	}

	return &ProductDetailDTO{
		ID:                  card.ID,
		CategoryID:          card.CategoryID,
		CategoryName:        card.CategoryName,
		CategorySlug:        card.CategorySlug,
		SizeGuideID:         p.SizeGuideID,
		SizeGuide:           sizeGuide,
		Name:                card.Name,
		Slug:                card.Slug,
		Description:         p.Description,
		Tag:                 card.Tag,
		PrimaryImageURL:     card.PrimaryImageURL,
		MinPriceRegular:     card.MinPriceRegular,
		MinPriceVIP:         card.MinPriceVIP,
		DisplayPrice:        card.DisplayPrice,
		TotalStock:          card.TotalStock,
		VipReleaseAt:        card.VipReleaseAt,
		PublicReleaseAt:     card.PublicReleaseAt,
		ReleasePhase:        card.ReleasePhase,
		CanPurchase:         card.CanPurchase,
		PurchaseBlockReason: card.PurchaseBlockReason,
		IsFeatured:          card.IsFeatured,
		IsBestseller:        card.IsBestseller,
		IsClearance:         card.IsClearance,
		Colors:              card.Colors,
		Images:              card.Images,
		Variants:            card.Variants,
		RelatedProducts:     related,
		ServerTime:          now,
	}, nil
}

func (s *CatalogService) ListFAQs(ctx context.Context) (*FAQListDTO, error) {
	rows, err := s.queries.ListActiveFAQs(ctx)
	if err != nil {
		return nil, fmt.Errorf("list active faqs: %w", err)
	}
	items := make([]FAQItemDTO, 0, len(rows))
	for _, f := range rows {
		items = append(items, FAQItemDTO{
			ID:        f.ID,
			Category:  f.Category,
			Question:  f.Question,
			Answer:    f.Answer,
			SortOrder: f.SortOrder,
		})
	}
	return &FAQListDTO{
		Items:      items,
		CsWaNumber: readSettingString(ctx, s.queries, "cs_wa_number", defaultCsWaNumber),
	}, nil
}
