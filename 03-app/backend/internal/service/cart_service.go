package service

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/repository/sqlc"
)

type CartItemDTO struct {
	CartItemID          uuid.UUID  `json:"cart_item_id"`
	VariantID           uuid.UUID  `json:"variant_id"`
	ProductID           uuid.UUID  `json:"product_id"`
	ProductName         string     `json:"product_name"`
	ProductSlug         string     `json:"product_slug"`
	SKU                 string     `json:"sku"`
	ColorName           string     `json:"color_name"`
	ColorHex            string     `json:"color_hex"`
	SizeLabel           string     `json:"size_label"`
	ImageURL            string     `json:"image_url"`
	Qty                 int32      `json:"qty"`
	StockQty            int32      `json:"stock_qty"`
	WeightGrams         int32      `json:"weight_grams"`
	LineWeightGrams     int64      `json:"line_weight_grams"`
	PriceRegular        int64      `json:"price_regular"`
	PriceVIP            int64      `json:"price_vip"`
	UnitPrice           int64      `json:"unit_price"`
	LineTotal           int64      `json:"line_total"`
	VipReleaseAt        *time.Time `json:"vip_release_at"`
	PublicReleaseAt     *time.Time `json:"public_release_at"`
	ReleasePhase        string     `json:"release_phase"`
	CanPurchase         bool       `json:"can_purchase"`
	PurchaseBlockReason string     `json:"purchase_block_reason,omitempty"`
	IsActive            bool       `json:"is_active"`
}

type CartDTO struct {
	Items            []CartItemDTO `json:"items"`
	TotalItems       int32         `json:"total_items"`
	TotalWeightGrams int64         `json:"total_weight_grams"`
	Subtotal         int64         `json:"subtotal"`
	AppliedTier      string        `json:"applied_tier"`
	ClampedMessages  []string      `json:"clamped_messages,omitempty"`
	Warnings         []string      `json:"warnings,omitempty"`
	ServerTime       time.Time     `json:"server_time"`
}

type CartMergeItemInput struct {
	VariantID uuid.UUID `json:"variant_id"`
	Qty       int32     `json:"qty"`
}

type CartService struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
}

func NewCartService(pool *pgxpool.Pool) *CartService {
	return &CartService{
		pool:    pool,
		queries: sqlc.New(pool),
	}
}

func (s *CartService) ensureCart(ctx context.Context, q *sqlc.Queries, userID uuid.UUID) (sqlc.Cart, error) {
	cart, err := q.GetCartByUserID(ctx, userID)
	if err == nil {
		return cart, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return sqlc.Cart{}, fmt.Errorf("get cart: %w", err)
	}
	cart, err = q.CreateCart(ctx, userID)
	if err != nil {
		return sqlc.Cart{}, fmt.Errorf("create cart: %w", err)
	}
	return cart, nil
}

func buildCartDTO(rows []sqlc.ListCartItemsDetailedRow, role string, now time.Time) *CartDTO {
	items := make([]CartItemDTO, 0, len(rows))
	var totalItems int32
	var totalWeight int64
	var subtotal int64

	for _, r := range rows {
		vipAt := derefTime(r.VipReleaseAt)
		pubAt := derefTime(r.PublicReleaseAt)
		phase := computeReleasePhase(now, vipAt, pubAt)
		canBuy, blockReason := evaluatePurchaseAccess(role, phase)
		unit := tierPrice(role, r.PriceRegular, r.PriceVip)
		lineTotal := unit * int64(r.Qty)
		lineWeight := int64(r.WeightGrams) * int64(r.Qty)
		isActive := r.VariantIsActive && r.ProductIsActive

		if !isActive {
			canBuy = false
			blockReason = "PRODUCT_INACTIVE"
		} else if r.StockQty <= 0 {
			canBuy = false
			blockReason = "OUT_OF_STOCK"
		}

		items = append(items, CartItemDTO{
			CartItemID:          r.CartItemID,
			VariantID:           r.VariantID,
			ProductID:           r.ProductID,
			ProductName:         r.ProductName,
			ProductSlug:         r.ProductSlug,
			SKU:                 r.Sku,
			ColorName:           r.ColorName,
			ColorHex:            r.ColorHex,
			SizeLabel:           r.SizeLabel,
			ImageURL:            r.ImageUrl,
			Qty:                 r.Qty,
			StockQty:            r.StockQty,
			WeightGrams:         r.WeightGrams,
			LineWeightGrams:     lineWeight,
			PriceRegular:        r.PriceRegular,
			PriceVIP:            r.PriceVip,
			UnitPrice:           unit,
			LineTotal:           lineTotal,
			VipReleaseAt:        vipAt,
			PublicReleaseAt:     pubAt,
			ReleasePhase:        phase,
			CanPurchase:         canBuy,
			PurchaseBlockReason: blockReason,
			IsActive:            isActive,
		})

		totalItems += r.Qty
		totalWeight += lineWeight
		subtotal += lineTotal
	}

	return &CartDTO{
		Items:            items,
		TotalItems:       totalItems,
		TotalWeightGrams: totalWeight,
		Subtotal:         subtotal,
		AppliedTier:      role,
		ServerTime:       now,
	}
}

func validateVariantForPurchase(role string, productActive, variantActive bool, stockQty int32, vipAt, pubAt *time.Time, now time.Time) error {
	if !productActive || !variantActive {
		return NewAppError(404, "variant_id", "VARIANT_NOT_FOUND", "Varian produk tidak ditemukan atau sudah tidak aktif.")
	}
	phase := computeReleasePhase(now, vipAt, pubAt)
	canBuy, reason := evaluatePurchaseAccess(role, phase)
	if !canBuy {
		switch reason {
		case "PRODUCT_NOT_RELEASED":
			return NewAppError(403, "variant_id", "PRODUCT_NOT_RELEASED", "Produk ini belum dirilis dan belum dapat ditambahkan ke keranjang.")
		case "VIP_ACCESS_REQUIRED":
			return NewAppError(403, "variant_id", "VIP_ACCESS_REQUIRED", "Produk sedang dalam fase Akses Awal VIP. Khusus Member VIP yang dapat membeli sekarang.")
		case "ADMIN_CANNOT_TRANSACT":
			return NewAppError(403, "", "ADMIN_CANNOT_TRANSACT", "Akun Admin tidak dapat melakukan transaksi belanja.")
		}
	}
	if stockQty <= 0 {
		return NewAppError(409, "qty", "INSUFFICIENT_STOCK", "Stok varian ini sedang habis.")
	}
	return nil
}

func (s *CartService) GetCart(ctx context.Context, userID uuid.UUID, role string) (*CartDTO, error) {
	now := time.Now().UTC()
	cart, err := s.queries.GetCartByUserID(ctx, userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return &CartDTO{
				Items:            []CartItemDTO{},
				TotalItems:       0,
				TotalWeightGrams: 0,
				Subtotal:         0,
				AppliedTier:      role,
				ServerTime:       now,
			}, nil
		}
		return nil, fmt.Errorf("get cart: %w", err)
	}
	rows, err := s.queries.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("list cart items: %w", err)
	}
	return buildCartDTO(rows, role, now), nil
}

func (s *CartService) AddItem(ctx context.Context, userID uuid.UUID, role string, variantID uuid.UUID, qty int32) (*CartDTO, error) {
	if qty <= 0 {
		return nil, NewAppError(422, "qty", "VALIDATION_ERROR", "Jumlah barang minimal 1.")
	}
	if qty > 99 {
		return nil, NewAppError(422, "qty", "VALIDATION_ERROR", "Jumlah barang maksimal 99 per varian.")
	}

	now := time.Now().UTC()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("add cart item begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	v, err := qtx.GetVariantWithProductByID(ctx, variantID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "variant_id", "VARIANT_NOT_FOUND", "Varian produk tidak ditemukan.")
		}
		return nil, fmt.Errorf("get variant for cart: %w", err)
	}

	if err := validateVariantForPurchase(role, v.ProductIsActive, v.VariantIsActive, v.StockQty, derefTime(v.VipReleaseAt), derefTime(v.PublicReleaseAt), now); err != nil {
		return nil, err
	}

	cart, err := s.ensureCart(ctx, qtx, userID)
	if err != nil {
		return nil, err
	}

	newQty := qty
	existing, err := qtx.GetCartItemByVariant(ctx, sqlc.GetCartItemByVariantParams{
		CartID:    cart.ID,
		VariantID: variantID,
	})
	if err == nil {
		newQty = existing.Qty + qty
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("get existing cart item: %w", err)
	}

	if newQty > v.StockQty {
		return nil, NewAppError(409, "qty", "INSUFFICIENT_STOCK", fmt.Sprintf("Stok tidak mencukupi. Tersisa %d pcs untuk varian ini.", v.StockQty))
	}

	if _, err := qtx.UpsertCartItem(ctx, sqlc.UpsertCartItemParams{
		CartID:    cart.ID,
		VariantID: variantID,
		Qty:       newQty,
	}); err != nil {
		return nil, fmt.Errorf("upsert cart item: %w", err)
	}
	_ = qtx.TouchCart(ctx, cart.ID)

	rows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("list cart items after add: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit add cart item: %w", err)
	}

	return buildCartDTO(rows, role, now), nil
}

func (s *CartService) UpdateItemQty(ctx context.Context, userID uuid.UUID, role string, variantID uuid.UUID, qty int32) (*CartDTO, error) {
	if qty <= 0 {
		return nil, NewAppError(422, "qty", "VALIDATION_ERROR", "Jumlah barang minimal 1.")
	}
	if qty > 99 {
		return nil, NewAppError(422, "qty", "VALIDATION_ERROR", "Jumlah barang maksimal 99 per varian.")
	}

	now := time.Now().UTC()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("update cart item begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	cart, err := qtx.GetCartByUserIDForUpdate(ctx, userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "CART_ITEM_NOT_FOUND", "Item tidak ditemukan di keranjang.")
		}
		return nil, fmt.Errorf("get cart for update: %w", err)
	}

	if _, err := qtx.GetCartItemByVariant(ctx, sqlc.GetCartItemByVariantParams{
		CartID:    cart.ID,
		VariantID: variantID,
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "CART_ITEM_NOT_FOUND", "Item tidak ditemukan di keranjang.")
		}
		return nil, fmt.Errorf("get cart item for update: %w", err)
	}

	v, err := qtx.GetVariantWithProductByID(ctx, variantID)
	if err != nil {
		return nil, NewAppError(404, "variant_id", "VARIANT_NOT_FOUND", "Varian produk tidak ditemukan.")
	}
	if err := validateVariantForPurchase(role, v.ProductIsActive, v.VariantIsActive, v.StockQty, derefTime(v.VipReleaseAt), derefTime(v.PublicReleaseAt), now); err != nil {
		return nil, err
	}
	if qty > v.StockQty {
		return nil, NewAppError(409, "qty", "INSUFFICIENT_STOCK", fmt.Sprintf("Stok tidak mencukupi. Tersisa %d pcs untuk varian ini.", v.StockQty))
	}

	if _, err := qtx.UpdateCartItemQty(ctx, sqlc.UpdateCartItemQtyParams{
		CartID:    cart.ID,
		VariantID: variantID,
		Qty:       qty,
	}); err != nil {
		return nil, fmt.Errorf("update cart item qty: %w", err)
	}
	_ = qtx.TouchCart(ctx, cart.ID)

	rows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("list cart items after update: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit update cart item: %w", err)
	}

	return buildCartDTO(rows, role, now), nil
}

func (s *CartService) DeleteItem(ctx context.Context, userID uuid.UUID, role string, variantID uuid.UUID) (*CartDTO, error) {
	now := time.Now().UTC()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("delete cart item begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	cart, err := qtx.GetCartByUserIDForUpdate(ctx, userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return &CartDTO{
				Items:       []CartItemDTO{},
				AppliedTier: role,
				ServerTime:  now,
			}, nil
		}
		return nil, fmt.Errorf("get cart for delete: %w", err)
	}

	affected, err := qtx.DeleteCartItemByVariant(ctx, sqlc.DeleteCartItemByVariantParams{
		CartID:    cart.ID,
		VariantID: variantID,
	})
	if err != nil {
		return nil, fmt.Errorf("delete cart item: %w", err)
	}
	if affected == 0 {
		return nil, NewAppError(404, "", "CART_ITEM_NOT_FOUND", "Item tidak ditemukan di keranjang.")
	}
	_ = qtx.TouchCart(ctx, cart.ID)

	rows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("list cart items after delete: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit delete cart item: %w", err)
	}

	return buildCartDTO(rows, role, now), nil
}

func (s *CartService) MergeCart(ctx context.Context, userID uuid.UUID, role string, items []CartMergeItemInput) (*CartDTO, error) {
	now := time.Now().UTC()
	if len(items) == 0 {
		return s.GetCart(ctx, userID, role)
	}

	// Deduplicate incoming variant quantities
	incoming := make(map[uuid.UUID]int32, len(items))
	variantIDs := make([]uuid.UUID, 0, len(items))
	for _, it := range items {
		if it.VariantID == uuid.Nil || it.Qty <= 0 {
			continue
		}
		if _, exists := incoming[it.VariantID]; !exists {
			variantIDs = append(variantIDs, it.VariantID)
		}
		incoming[it.VariantID] += it.Qty
	}
	if len(variantIDs) == 0 {
		return s.GetCart(ctx, userID, role)
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("merge cart begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	cart, err := s.ensureCart(ctx, qtx, userID)
	if err != nil {
		return nil, err
	}

	existingRows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("list existing cart for merge: %w", err)
	}
	existingQty := make(map[uuid.UUID]int32, len(existingRows))
	for _, er := range existingRows {
		existingQty[er.VariantID] = er.Qty
	}

	variantRows, err := qtx.GetVariantsWithProductsByIDs(ctx, variantIDs)
	if err != nil {
		return nil, fmt.Errorf("batch load variants for merge: %w", err)
	}
	varByID := make(map[uuid.UUID]sqlc.GetVariantsWithProductsByIDsRow, len(variantRows))
	for _, vr := range variantRows {
		varByID[vr.VariantID] = vr
	}

	clampedMessages := make([]string, 0)
	for _, vid := range variantIDs {
		addQty := incoming[vid]
		vr, ok := varByID[vid]
		if !ok || !vr.ProductIsActive || !vr.VariantIsActive {
			clampedMessages = append(clampedMessages, "Satu varian produk sudah tidak tersedia dan dilewati.")
			continue
		}
		phase := computeReleasePhase(now, derefTime(vr.VipReleaseAt), derefTime(vr.PublicReleaseAt))
		canBuy, reason := evaluatePurchaseAccess(role, phase)
		if !canBuy {
			if reason == "VIP_ACCESS_REQUIRED" {
				clampedMessages = append(clampedMessages, fmt.Sprintf("%s (%s) masih dalam Akses Awal VIP dan dilewati.", vr.ProductName, vr.SizeLabel))
			} else {
				clampedMessages = append(clampedMessages, fmt.Sprintf("%s (%s) belum dirilis dan dilewati.", vr.ProductName, vr.SizeLabel))
			}
			continue
		}
		if vr.StockQty <= 0 {
			clampedMessages = append(clampedMessages, fmt.Sprintf("Stok %s (%s) sedang habis dan dilewati.", vr.ProductName, vr.SizeLabel))
			continue
		}

		desired := existingQty[vid] + addQty
		finalQty := desired
		if finalQty > vr.StockQty {
			finalQty = vr.StockQty
			clampedMessages = append(clampedMessages, fmt.Sprintf("Jumlah %s (%s) disesuaikan ke sisa stok tersedia (%d pcs).", vr.ProductName, vr.SizeLabel, vr.StockQty))
		}
		if _, err := qtx.UpsertCartItem(ctx, sqlc.UpsertCartItemParams{
			CartID:    cart.ID,
			VariantID: vid,
			Qty:       finalQty,
		}); err != nil {
			return nil, fmt.Errorf("upsert merged cart item: %w", err)
		}
	}
	_ = qtx.TouchCart(ctx, cart.ID)

	rows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("list cart after merge: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit merge cart: %w", err)
	}

	dto := buildCartDTO(rows, role, now)
	dto.ClampedMessages = clampedMessages
	dto.Warnings = clampedMessages
	return dto, nil
}
