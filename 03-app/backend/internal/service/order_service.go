package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/integration/payment"
	"kofu-backend/internal/repository/sqlc"
)

const (
	orderSyncCooldown   = 15 * time.Second
	maxPendingPerUser   = 3
	idempotencyKeyTTL   = 24 * time.Hour
)

type CreateOrderInput struct {
	AddressID      uuid.UUID
	CourierCode    string
	CourierService string
	VoucherCode    string
	PaymentMethod  string
	Notes          string
	IdempotencyKey string
}

type OrderItemDTO struct {
	ID          uuid.UUID `json:"id"`
	ProductID   uuid.UUID `json:"product_id"`
	ProductSlug string    `json:"product_slug"`
	VariantID   uuid.UUID `json:"variant_id"`
	ProductName string    `json:"product_name"`
	SKU         string    `json:"sku"`
	Color       string    `json:"color"`
	ColorHex    string    `json:"color_hex"`
	Size        string    `json:"size"`
	ImageURL    string    `json:"image_url"`
	UnitPrice   int64     `json:"unit_price"`
	Qty         int32     `json:"qty"`
	WeightGrams int32     `json:"weight_grams"`
	LineTotal   int64     `json:"line_total"`
}

type PaymentDTO struct {
	ID          uuid.UUID       `json:"id"`
	Provider    string          `json:"provider"`
	Method      string          `json:"method"`
	ExternalID  string          `json:"external_id"`
	Amount      int64           `json:"amount"`
	Status      string          `json:"status"`
	Instruction json.RawMessage `json:"instruction"`
	ExpiresAt   time.Time       `json:"expires_at"`
	PaidAt      *time.Time      `json:"paid_at"`
}

type OrderDTO struct {
	ID                    uuid.UUID       `json:"id"`
	OrderNumber           string          `json:"order_number"`
	Status                string          `json:"status"`
	AppliedTier           string          `json:"applied_tier"`
	Subtotal              int64           `json:"subtotal"`
	DiscountAmount        int64           `json:"discount_amount"`
	ShippingCost          int64           `json:"shipping_cost"`
	GrandTotal            int64           `json:"grand_total"`
	ExpEligibleAmount     int64           `json:"exp_eligible_amount"`
	VoucherCode           *string         `json:"voucher_code"`
	Notes                 *string         `json:"notes"`
	ShippingAddress       json.RawMessage `json:"shipping_address"`
	CourierCode           string          `json:"courier_code"`
	CourierName           string          `json:"courier_name"`
	CourierService        string          `json:"courier_service"`
	TrackingNumber        *string         `json:"tracking_number"`
	EstimatedDeliveryDays int32           `json:"estimated_delivery_days"`
	ExpiresAt             time.Time       `json:"expires_at"`
	PaidAt                *time.Time      `json:"paid_at"`
	ShippedAt             *time.Time      `json:"shipped_at"`
	AutoCompleteAt        *time.Time      `json:"auto_complete_at"`
	IsAutoCompleteHeld    bool            `json:"is_auto_complete_held"`
	CompletedAt           *time.Time      `json:"completed_at"`
	CancelledAt           *time.Time      `json:"cancelled_at"`
	CancelReason          *string         `json:"cancel_reason"`
	Version               int32           `json:"version"`
	CreatedAt             time.Time       `json:"created_at"`
	Items                 []OrderItemDTO  `json:"items"`
	Payment               *PaymentDTO     `json:"payment,omitempty"`
}

type OrderListResult struct {
	Items      []OrderDTO `json:"items"`
	Page       int        `json:"page"`
	Limit      int        `json:"limit"`
	TotalItems int64      `json:"total_items"`
	TotalPages int        `json:"total_pages"`
}

type CompleteOrderResult struct {
	Order         *OrderDTO `json:"order"`
	LifetimeSpend int64     `json:"lifetime_spend"`
	CurrentRole   string    `json:"current_role"`
	UpgradedToVIP bool      `json:"upgraded_to_vip"`
}

type ReorderItemDTO struct {
	VariantID   uuid.UUID `json:"variant_id"`
	ProductName string    `json:"product_name"`
	SKU         string    `json:"sku"`
	Size        string    `json:"size"`
	RequestedQty int32    `json:"requested_qty"`
	AddedQty    int32     `json:"added_qty,omitempty"`
	Reason      string    `json:"reason,omitempty"`
}

type ReorderResult struct {
	AddedItems       []ReorderItemDTO `json:"added_items"`
	UnavailableItems []ReorderItemDTO `json:"unavailable_items"`
	Cart             *CartDTO         `json:"cart"`
}

type orderSyncLimiter struct {
	mu          sync.Mutex
	lastSync    map[uuid.UUID]time.Time
	lastCleanup time.Time
}

func newOrderSyncLimiter() *orderSyncLimiter {
	return &orderSyncLimiter{
		lastSync:    make(map[uuid.UUID]time.Time),
		lastCleanup: time.Now(),
	}
}

func (l *orderSyncLimiter) allow(orderID uuid.UUID) bool {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()

	if now.Sub(l.lastCleanup) > 5*time.Minute {
		for id, ts := range l.lastSync {
			if now.Sub(ts) > orderSyncCooldown*2 {
				delete(l.lastSync, id)
			}
		}
		l.lastCleanup = now
	}
	if prev, ok := l.lastSync[orderID]; ok && now.Sub(prev) < orderSyncCooldown {
		return false
	}
	l.lastSync[orderID] = now
	return true
}

type OrderService struct {
	pool           *pgxpool.Pool
	queries        *sqlc.Queries
	shippingSvc    *ShippingService
	paymentAdapter payment.PaymentAdapter
	isProduction   bool
	log            *slog.Logger
	syncLimiter    *orderSyncLimiter
}

func NewOrderService(
	pool *pgxpool.Pool,
	shippingSvc *ShippingService,
	paymentAdapter payment.PaymentAdapter,
	isProduction bool,
	log *slog.Logger,
) *OrderService {
	return &OrderService{
		pool:           pool,
		queries:        sqlc.New(pool),
		shippingSvc:    shippingSvc,
		paymentAdapter: paymentAdapter,
		isProduction:   isProduction,
		log:            log,
		syncLimiter:    newOrderSyncLimiter(),
	}
}

func generateOrderNumber(now time.Time) string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	return fmt.Sprintf("KFU-%d-%s", now.UTC().Year(), strings.ToUpper(hex.EncodeToString(b)))
}

func hashCheckoutRequest(in CreateOrderInput) string {
	canonical := fmt.Sprintf("%s|%s|%s|%s|%s|%s",
		in.AddressID.String(),
		strings.ToLower(strings.TrimSpace(in.CourierCode)),
		strings.ToUpper(strings.TrimSpace(in.CourierService)),
		strings.ToUpper(strings.TrimSpace(in.VoucherCode)),
		strings.ToLower(strings.TrimSpace(in.PaymentMethod)),
		strings.TrimSpace(in.Notes),
	)
	sum := sha256.Sum256([]byte(canonical))
	return hex.EncodeToString(sum[:])
}

func isValidPaymentMethod(method string) bool {
	switch method {
	case "qris", "bca_va", "bni_va", "bri_va", "mandiri_bill":
		return true
	default:
		return false
	}
}

func toOrderItemDTOs(rows []sqlc.OrderItem) []OrderItemDTO {
	out := make([]OrderItemDTO, 0, len(rows))
	for _, r := range rows {
		out = append(out, OrderItemDTO{
			ID:          r.ID,
			ProductID:   r.ProductID,
			ProductSlug: r.ProductSlug,
			VariantID:   r.VariantID,
			ProductName: r.ProductNameSnapshot,
			SKU:         r.SkuSnapshot,
			Color:       r.ColorSnapshot,
			ColorHex:    r.ColorHexSnapshot,
			Size:        r.SizeSnapshot,
			ImageURL:    r.ImageUrlSnapshot,
			UnitPrice:   r.UnitPrice,
			Qty:         r.Qty,
			WeightGrams: r.WeightGrams,
			LineTotal:   r.LineTotal,
		})
	}
	return out
}

func toPaymentDTO(p sqlc.Payment) *PaymentDTO {
	return &PaymentDTO{
		ID:          p.ID,
		Provider:    p.Provider,
		Method:      p.Method,
		ExternalID:  p.ExternalID,
		Amount:      p.Amount,
		Status:      p.Status,
		Instruction: json.RawMessage(p.InstructionJson),
		ExpiresAt:   p.ExpiresAt.UTC(),
		PaidAt:      derefTime(p.PaidAt),
	}
}

func toOrderDTO(o sqlc.Order, items []OrderItemDTO, pay *PaymentDTO) *OrderDTO {
	if items == nil {
		items = []OrderItemDTO{}
	}
	var voucherCode, notes, tracking, cancelReason *string
	if o.VoucherCodeSnapshot.Valid {
		s := o.VoucherCodeSnapshot.String
		voucherCode = &s
	}
	if o.Notes.Valid {
		s := o.Notes.String
		notes = &s
	}
	if o.TrackingNumber.Valid {
		s := o.TrackingNumber.String
		tracking = &s
	}
	if o.CancelReason.Valid {
		s := o.CancelReason.String
		cancelReason = &s
	}
	return &OrderDTO{
		ID:                    o.ID,
		OrderNumber:           o.OrderNumber,
		Status:                o.Status,
		AppliedTier:           o.AppliedTier,
		Subtotal:              o.Subtotal,
		DiscountAmount:        o.DiscountAmount,
		ShippingCost:          o.ShippingCost,
		GrandTotal:            o.GrandTotal,
		ExpEligibleAmount:     o.ExpEligibleAmount,
		VoucherCode:           voucherCode,
		Notes:                 notes,
		ShippingAddress:       json.RawMessage(o.ShippingAddressJson),
		CourierCode:           o.CourierCode,
		CourierName:           o.CourierName,
		CourierService:        o.CourierService,
		TrackingNumber:        tracking,
		EstimatedDeliveryDays: o.EstimatedDeliveryDays,
		ExpiresAt:             o.ExpiresAt.UTC(),
		PaidAt:                derefTime(o.PaidAt),
		ShippedAt:             derefTime(o.ShippedAt),
		AutoCompleteAt:        derefTime(o.AutoCompleteAt),
		IsAutoCompleteHeld:    o.IsAutoCompleteHeld,
		CompletedAt:           derefTime(o.CompletedAt),
		CancelledAt:           derefTime(o.CancelledAt),
		CancelReason:          cancelReason,
		Version:               o.Version,
		CreatedAt:             o.CreatedAt.UTC(),
		Items:                 items,
		Payment:               pay,
	}
}

func (s *OrderService) CreateOrder(ctx context.Context, userID uuid.UUID, role string, in CreateOrderInput) (*OrderDTO, int, error) {
	in.IdempotencyKey = strings.TrimSpace(in.IdempotencyKey)
	in.CourierCode = strings.ToLower(strings.TrimSpace(in.CourierCode))
	in.CourierService = strings.ToUpper(strings.TrimSpace(in.CourierService))
	in.PaymentMethod = strings.ToLower(strings.TrimSpace(in.PaymentMethod))
	in.VoucherCode = strings.ToUpper(strings.TrimSpace(in.VoucherCode))
	in.Notes = strings.TrimSpace(in.Notes)

	if in.IdempotencyKey == "" || len(in.IdempotencyKey) > 100 {
		return nil, 0, NewAppError(422, "Idempotency-Key", "VALIDATION_ERROR", "Header Idempotency-Key wajib diisi (maks 100 karakter).")
	}
	if in.AddressID == uuid.Nil {
		return nil, 0, NewAppError(422, "address_id", "VALIDATION_ERROR", "Alamat pengiriman wajib dipilih.")
	}
	if in.CourierCode == "" || in.CourierService == "" {
		return nil, 0, NewAppError(422, "courier_code", "VALIDATION_ERROR", "Kurir dan layanan pengiriman wajib dipilih.")
	}
	if !isValidPaymentMethod(in.PaymentMethod) {
		return nil, 0, NewAppError(422, "payment_method", "VALIDATION_ERROR", "Metode pembayaran tidak didukung.")
	}
	if len(in.Notes) > 300 {
		return nil, 0, NewAppError(422, "notes", "VALIDATION_ERROR", "Catatan pesanan maksimal 300 karakter.")
	}

	reqHash := hashCheckoutRequest(in)
	now := time.Now().UTC()

	// Pre-fetch address ownership & customer name outside lock transaction
	addr, err := s.queries.GetUserAddressByID(ctx, sqlc.GetUserAddressByIDParams{
		ID:     in.AddressID,
		UserID: userID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, 0, NewAppError(404, "address_id", "ADDRESS_NOT_FOUND", "Alamat pengiriman tidak ditemukan.")
		}
		return nil, 0, fmt.Errorf("checkout get address: %w", err)
	}

	user, err := s.queries.GetUserByID(ctx, userID)
	if err != nil {
		return nil, 0, NewAppError(404, "", "USER_NOT_FOUND", "Akun tidak ditemukan.")
	}

	// Ensure cart exists so SELECT ... FOR UPDATE on carts always acquires a row lock.
	if _, err := s.queries.CreateCart(ctx, userID); err != nil {
		return nil, 0, fmt.Errorf("checkout ensure cart: %w", err)
	}

	// Pre-calculate shipping rate OUTSIDE DB transaction so external HTTP never holds row locks.
	var estimatedWeight int
	if cart, cErr := s.queries.GetCartByUserID(ctx, userID); cErr == nil {
		if cItems, lErr := s.queries.ListCartItemsDetailed(ctx, cart.ID); lErr == nil {
			for _, it := range cItems {
				estimatedWeight += int(it.WeightGrams) * int(it.Qty)
			}
		}
	}
	var preShippingCost int64
	var preCourierName string
	var preETDDays int32 = defaultShippingETDDays
	if estimatedWeight > 0 {
		rateRes, rErr := s.shippingSvc.CalculateRatesDirect(ctx, addr.DistrictID, estimatedWeight)
		if rErr != nil {
			return nil, 0, rErr
		}
		matched := false
		for _, rt := range rateRes.Rates {
			if strings.EqualFold(rt.CourierCode, in.CourierCode) && strings.EqualFold(rt.Service, in.CourierService) {
				preShippingCost = rt.Cost
				preCourierName = rt.CourierName
				if rt.ETDDays > 0 {
					preETDDays = int32(rt.ETDDays)
				}
				matched = true
				break
			}
		}
		if !matched {
			return nil, 0, NewAppError(422, "courier_service", "INVALID_COURIER_SERVICE", "Layanan kurir yang dipilih tidak tersedia untuk alamat tujuan.")
		}
	}

	// ============================================================
	// Transaction 1: Lock Cart -> Idempotency -> Lock Variants ORDER BY id ASC
	// ============================================================
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("checkout begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)

	// 1) Lock parent cart row
	cart, err := qtx.GetCartByUserIDForUpdate(ctx, userID)
	if err != nil {
		return nil, 0, fmt.Errorf("checkout lock cart: %w", err)
	}

	// 2) Claim / check idempotency key
	claimed, err := qtx.ClaimIdempotencyKey(ctx, sqlc.ClaimIdempotencyKeyParams{
		UserID:      userID,
		Key:         in.IdempotencyKey,
		RequestHash: reqHash,
		ExpiresAt:   now.Add(idempotencyKeyTTL),
	})
	if err != nil {
		return nil, 0, fmt.Errorf("checkout claim idempotency: %w", err)
	}
	if claimed == 0 {
		existingKey, gErr := qtx.GetIdempotencyKeyForUpdate(ctx, sqlc.GetIdempotencyKeyForUpdateParams{
			UserID: userID,
			Key:    in.IdempotencyKey,
		})
		if gErr != nil {
			return nil, 0, fmt.Errorf("checkout get idempotency: %w", gErr)
		}
		if existingKey.RequestHash != reqHash {
			return nil, 0, NewAppError(409, "Idempotency-Key", "IDEMPOTENCY_CONFLICT", "Idempotency-Key sudah digunakan untuk detail pesanan yang berbeda.")
		}
		if existingKey.ResponseStatus.Valid && len(existingKey.ResponseBody) > 0 {
			var cached OrderDTO
			if uErr := json.Unmarshal(existingKey.ResponseBody, &cached); uErr == nil {
				return &cached, int(existingKey.ResponseStatus.Int32), nil
			}
		}
		return nil, 0, NewAppError(409, "Idempotency-Key", "IDEMPOTENCY_IN_PROGRESS", "Permintaan checkout sebelumnya masih sedang diproses.")
	}

	// Guard max pending orders per user
	pendingCount, err := qtx.CountActivePendingOrdersByUser(ctx, userID)
	if err != nil {
		return nil, 0, fmt.Errorf("checkout count pending orders: %w", err)
	}
	if pendingCount >= maxPendingPerUser {
		return nil, 0, NewAppError(429, "", "TOO_MANY_PENDING_ORDERS", "Anda memiliki 3 pesanan menunggu pembayaran. Selesaikan atau batalkan salah satu terlebih dahulu.")
	}

	cartRows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, 0, fmt.Errorf("checkout list cart items: %w", err)
	}
	if len(cartRows) == 0 {
		return nil, 0, NewAppError(422, "", "EMPTY_CART", "Keranjang belanja masih kosong.")
	}

	// Build sorted unique variant IDs for deadlock-free lock acquisition
	qtyByVariant := make(map[uuid.UUID]int32, len(cartRows))
	imgByVariant := make(map[uuid.UUID]string, len(cartRows))
	variantIDs := make([]uuid.UUID, 0, len(cartRows))
	for _, cr := range cartRows {
		qtyByVariant[cr.VariantID] = cr.Qty
		imgByVariant[cr.VariantID] = cr.ImageUrl
		variantIDs = append(variantIDs, cr.VariantID)
	}
	sort.Slice(variantIDs, func(i, j int) bool {
		return variantIDs[i].String() < variantIDs[j].String()
	})

	// 3) Lock all product_variants ORDER BY id ASC FOR UPDATE
	lockedVars, err := qtx.LockProductVariantsByIDs(ctx, variantIDs)
	if err != nil {
		return nil, 0, fmt.Errorf("checkout lock variants: %w", err)
	}
	if len(lockedVars) != len(variantIDs) {
		return nil, 0, NewAppError(409, "", "VARIANT_UNAVAILABLE", "Sebagian varian di keranjang sudah tidak tersedia.")
	}

	var subtotal int64
	var totalWeight int
	for _, lv := range lockedVars {
		reqQty := qtyByVariant[lv.ID]
		if err := validateVariantForPurchase(
			role, lv.ProductIsActive, lv.VariantIsActive, lv.StockQty,
			derefTime(lv.VipReleaseAt), derefTime(lv.PublicReleaseAt), now,
		); err != nil {
			return nil, 0, err
		}
		if lv.StockQty < reqQty {
			return nil, 0, NewAppError(409, "qty", "INSUFFICIENT_STOCK", fmt.Sprintf("Stok %s (%s) tidak mencukupi. Tersisa %d pcs.", lv.ProductName, lv.SizeLabel, lv.StockQty))
		}
		unitPrice := tierPrice(role, lv.PriceRegular, lv.PriceVip)
		subtotal += unitPrice * int64(reqQty)
		totalWeight += int(lv.WeightGrams) * int(reqQty)
	}

	// Ensure pre-calculated shipping bucket matches current locked cart weight
	if estimatedWeight == 0 || weightBucket500g(totalWeight) != weightBucket500g(estimatedWeight) {
		return nil, 0, NewAppError(409, "", "CART_CHANGED", "Isi keranjang berubah saat checkout. Silakan periksa ulang ongkir.")
	}

	// Re-validate voucher inside transaction
	var voucherID *uuid.UUID
	var voucherCodeSnap pgtype.Text
	var discountAmount int64
	if in.VoucherCode != "" {
		v, disc, vErr := validateVoucherAgainstSubtotal(ctx, qtx, in.VoucherCode, role, subtotal, now, true)
		if vErr != nil {
			return nil, 0, vErr
		}
		voucherID = uuidPtr(v.ID)
		voucherCodeSnap = pgTextRaw(strings.ToUpper(v.Code))
		discountAmount = disc
	}

	expEligible := subtotal - discountAmount
	if expEligible < 0 {
		expEligible = 0
	}
	grandTotal := expEligible + preShippingCost

	// Decrement stock atomically
	for _, lv := range lockedVars {
		reqQty := qtyByVariant[lv.ID]
		affected, dErr := qtx.DecrementVariantStock(ctx, sqlc.DecrementVariantStockParams{
			ID:       lv.ID,
			StockQty: reqQty,
		})
		if dErr != nil {
			return nil, 0, fmt.Errorf("checkout decrement stock: %w", dErr)
		}
		if affected == 0 {
			return nil, 0, NewAppError(409, "", "INSUFFICIENT_STOCK", fmt.Sprintf("Stok %s (%s) tidak mencukupi.", lv.ProductName, lv.SizeLabel))
		}
	}

	expireMinutes := readSettingInt64(ctx, qtx, "payment_expire_minutes", defaultPaymentExpireMinutes)
	expiresAt := now.Add(time.Duration(expireMinutes) * time.Minute)
	addrJSON, err := json.Marshal(map[string]string{
		"label":          addr.Label,
		"recipient_name": addr.RecipientName,
		"phone":          addr.Phone,
		"province_id":    addr.ProvinceID,
		"province_name":  addr.ProvinceName,
		"city_id":        addr.CityID,
		"city_name":      addr.CityName,
		"district_id":    addr.DistrictID,
		"district_name":  addr.DistrictName,
		"postal_code":    addr.PostalCode,
		"address_detail": addr.AddressDetail,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("checkout marshal address: %w", err)
	}

	orderNumber := generateOrderNumber(now)
	createdOrder, err := qtx.CreateOrder(ctx, sqlc.CreateOrderParams{
		OrderNumber:           orderNumber,
		UserID:                userID,
		Status:                "PENDING_PAYMENT",
		AppliedTier:           role,
		Subtotal:              subtotal,
		DiscountAmount:        discountAmount,
		ShippingCost:          preShippingCost,
		GrandTotal:            grandTotal,
		ExpEligibleAmount:     expEligible,
		VoucherID:             voucherID,
		VoucherCodeSnapshot:   voucherCodeSnap,
		Notes:                 pgText(in.Notes),
		ShippingAddressJson:   addrJSON,
		CourierCode:           in.CourierCode,
		CourierName:           preCourierName,
		CourierService:        in.CourierService,
		EstimatedDeliveryDays: preETDDays,
		ExpiresAt:             expiresAt,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("checkout create order: %w", err)
	}

	createdItems := make([]sqlc.OrderItem, 0, len(lockedVars))
	for _, lv := range lockedVars {
		reqQty := qtyByVariant[lv.ID]
		unitPrice := tierPrice(role, lv.PriceRegular, lv.PriceVip)
		oi, oErr := qtx.CreateOrderItem(ctx, sqlc.CreateOrderItemParams{
			OrderID:             createdOrder.ID,
			ProductID:           lv.ProductID,
			ProductSlug:         lv.ProductSlug,
			VariantID:           lv.ID,
			ProductNameSnapshot: lv.ProductName,
			SkuSnapshot:         lv.Sku,
			ColorSnapshot:       lv.ColorName,
			ColorHexSnapshot:    lv.ColorHex,
			SizeSnapshot:        lv.SizeLabel,
			ImageUrlSnapshot:    imgByVariant[lv.ID],
			UnitPrice:           unitPrice,
			Qty:                 reqQty,
			WeightGrams:         lv.WeightGrams,
			LineTotal:           unitPrice * int64(reqQty),
		})
		if oErr != nil {
			return nil, 0, fmt.Errorf("checkout create order item: %w", oErr)
		}
		createdItems = append(createdItems, oi)
	}

	if err := qtx.ClearCartItems(ctx, cart.ID); err != nil {
		return nil, 0, fmt.Errorf("checkout clear cart: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("checkout commit tx1: %w", err)
	}

	// ============================================================
	// External Payment Gateway Call (OUTSIDE DB Transaction!)
	// ============================================================
	charge, chargeErr := s.paymentAdapter.CreateCharge(ctx, payment.ChargeRequest{
		OrderNumber:  createdOrder.OrderNumber,
		Amount:       createdOrder.GrandTotal,
		Method:       in.PaymentMethod,
		CustomerName: user.FullName,
		ExpiresAt:    expiresAt,
	})
	if chargeErr != nil {
		if s.log != nil {
			s.log.Error("payment_create_charge_failed",
				slog.String("order_number", createdOrder.OrderNumber),
				slog.String("provider", s.paymentAdapter.Provider()),
				slog.String("error", chargeErr.Error()),
			)
		}
		s.compensateFailedCharge(ctx, createdOrder.ID, userID, in.IdempotencyKey, variantIDs, qtyByVariant)
		return nil, 0, NewAppError(502, "", "PAYMENT_GATEWAY_UNAVAILABLE", "Gagal membuat tagihan pembayaran. Stok Anda tidak terpotong, silakan coba lagi.")
	}

	instJSON, _ := json.Marshal(charge.Instruction)

	// ============================================================
	// Transaction 2: Persist Payment & Complete Idempotency Key
	// ============================================================
	tx2, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("checkout begin tx2: %w", err)
	}
	defer func() { _ = tx2.Rollback(ctx) }()

	qtx2 := s.queries.WithTx(tx2)
	payRow, err := qtx2.CreatePayment(ctx, sqlc.CreatePaymentParams{
		OrderID:         createdOrder.ID,
		Provider:        charge.Provider,
		Method:          charge.Method,
		ExternalID:      charge.ExternalID,
		Amount:          charge.Amount,
		Status:          charge.Status,
		InstructionJson: instJSON,
		ExpiresAt:       charge.ExpiresAt,
	})
	if err != nil {
		return nil, 0, fmt.Errorf("checkout save payment: %w", err)
	}

	dto := toOrderDTO(createdOrder, toOrderItemDTOs(createdItems), toPaymentDTO(payRow))
	respBytes, _ := json.Marshal(dto)
	if err := qtx2.CompleteIdempotencyKey(ctx, sqlc.CompleteIdempotencyKeyParams{
		UserID:         userID,
		Key:            in.IdempotencyKey,
		ResponseStatus: pgInt4(201),
		ResponseBody:   respBytes,
	}); err != nil {
		return nil, 0, fmt.Errorf("checkout complete idempotency: %w", err)
	}

	if err := tx2.Commit(ctx); err != nil {
		return nil, 0, fmt.Errorf("checkout commit tx2: %w", err)
	}

	return dto, 201, nil
}

func (s *OrderService) compensateFailedCharge(ctx context.Context, orderID, userID uuid.UUID, idemKey string, sortedVariantIDs []uuid.UUID, qtyByVariant map[uuid.UUID]int32) {
	compCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()

	tx, err := s.pool.Begin(compCtx)
	if err != nil {
		return
	}
	defer func() { _ = tx.Rollback(compCtx) }()

	qtx := s.queries.WithTx(tx)
	if _, err := qtx.UpdateOrderToCancelled(compCtx, sqlc.UpdateOrderToCancelledParams{
		ID:           orderID,
		CancelReason: pgTextRaw("PAYMENT_GATEWAY_ERROR"),
	}); err == nil {
		if _, lErr := qtx.LockProductVariantsByIDs(compCtx, sortedVariantIDs); lErr == nil {
			for _, vid := range sortedVariantIDs {
				_ = qtx.IncrementVariantStock(compCtx, sqlc.IncrementVariantStockParams{
					ID:       vid,
					StockQty: qtyByVariant[vid],
				})
			}
		}
	}
	_ = qtx.DeleteIdempotencyKey(compCtx, sqlc.DeleteIdempotencyKeyParams{
		UserID: userID,
		Key:    idemKey,
	})
	_ = tx.Commit(compCtx)
}

func (s *OrderService) transitionOrderToPaid(ctx context.Context, qtx *sqlc.Queries, order sqlc.Order, rawWebhook []byte) (sqlc.Order, error) {
	if order.Status != "PENDING_PAYMENT" {
		return order, nil
	}
	updated, err := qtx.UpdateOrderToPaid(ctx, order.ID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return order, nil
		}
		return order, fmt.Errorf("update order to paid: %w", err)
	}
	if err := qtx.UpdatePaymentSettled(ctx, sqlc.UpdatePaymentSettledParams{
		OrderID:        order.ID,
		RawWebhookJson: rawWebhook,
	}); err != nil {
		return order, fmt.Errorf("update payment settled: %w", err)
	}
	if _, err := qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
		UserID:      order.UserID,
		Type:        "ORDER_PAID",
		Title:       fmt.Sprintf("Pembayaran %s Diterima", order.OrderNumber),
		Body:        "Terima kasih! Pesanan Anda telah lunas dan segera kami proses.",
		Href:        "/orders/" + order.ID.String(),
		ReferenceID: uuidPtr(order.ID),
	}); err != nil {
		return order, fmt.Errorf("create order paid notification: %w", err)
	}
	return updated, nil
}

func (s *OrderService) HandleMidtransWebhook(ctx context.Context, payload payment.WebhookPayload, rawBody []byte) error {
	if !s.paymentAdapter.VerifyWebhookSignature(payload) {
		return NewAppError(401, "", "INVALID_WEBHOOK_SIGNATURE", "Signature webhook tidak valid.")
	}
	if strings.TrimSpace(payload.OrderID) == "" {
		return NewAppError(422, "order_id", "VALIDATION_ERROR", "order_id wajib diisi.")
	}

	mapped := payment.MapMidtransStatus(payload.TransactionStatus, payload.FraudStatus)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("webhook begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	order, err := qtx.GetOrderByOrderNumberForUpdate(ctx, payload.OrderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return fmt.Errorf("webhook get order: %w", err)
	}

	switch mapped {
	case "SETTLED":
		if order.Status == "PENDING_PAYMENT" {
			if _, err := s.transitionOrderToPaid(ctx, qtx, order, rawBody); err != nil {
				return err
			}
		}
	case "EXPIRED", "CANCELLED":
		_ = qtx.UpdatePaymentStatus(ctx, sqlc.UpdatePaymentStatusParams{
			OrderID:        order.ID,
			Status:         mapped,
			RawWebhookJson: rawBody,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("webhook commit: %w", err)
	}
	return nil
}

func (s *OrderService) ListOrders(ctx context.Context, userID uuid.UUID, group string, page, limit int) (*OrderListResult, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 10
	}
	if limit > 100 {
		limit = 100
	}
	offset := (page - 1) * limit

	var statuses []string
	switch strings.ToLower(strings.TrimSpace(group)) {
	case "", "active":
		statuses = []string{"PENDING_PAYMENT", "PAID", "PROCESSED", "SHIPPED"}
	case "completed":
		statuses = []string{"COMPLETED"}
	case "failed":
		statuses = []string{"CANCELLED", "EXPIRED"}
	case "all":
		statuses = []string{"PENDING_PAYMENT", "PAID", "PROCESSED", "SHIPPED", "COMPLETED", "CANCELLED", "EXPIRED"}
	default:
		return nil, NewAppError(422, "group", "VALIDATION_ERROR", "Filter group tidak valid (active, completed, failed).")
	}

	total, err := s.queries.CountOrdersByUser(ctx, sqlc.CountOrdersByUserParams{
		UserID:  userID,
		Column2: statuses,
	})
	if err != nil {
		return nil, fmt.Errorf("count orders: %w", err)
	}

	orders, err := s.queries.ListOrdersByUser(ctx, sqlc.ListOrdersByUserParams{
		UserID:  userID,
		Column2: statuses,
		Limit:   int32(limit),
		Offset:  int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("list orders: %w", err)
	}

	orderIDs := make([]uuid.UUID, 0, len(orders))
	for _, o := range orders {
		orderIDs = append(orderIDs, o.ID)
	}

	itemsByOrder := make(map[uuid.UUID][]OrderItemDTO, len(orderIDs))
	payByOrder := make(map[uuid.UUID]*PaymentDTO, len(orderIDs))
	if len(orderIDs) > 0 {
		allItems, iErr := s.queries.ListOrderItemsByOrderIDs(ctx, orderIDs)
		if iErr != nil {
			return nil, fmt.Errorf("batch load order items: %w", iErr)
		}
		for _, it := range allItems {
			itemsByOrder[it.OrderID] = append(itemsByOrder[it.OrderID], OrderItemDTO{
				ID:          it.ID,
				ProductID:   it.ProductID,
				ProductSlug: it.ProductSlug,
				VariantID:   it.VariantID,
				ProductName: it.ProductNameSnapshot,
				SKU:         it.SkuSnapshot,
				Color:       it.ColorSnapshot,
				ColorHex:    it.ColorHexSnapshot,
				Size:        it.SizeSnapshot,
				ImageURL:    it.ImageUrlSnapshot,
				UnitPrice:   it.UnitPrice,
				Qty:         it.Qty,
				WeightGrams: it.WeightGrams,
				LineTotal:   it.LineTotal,
			})
		}

		allPays, pErr := s.queries.ListPaymentsByOrderIDs(ctx, orderIDs)
		if pErr != nil {
			return nil, fmt.Errorf("batch load payments: %w", pErr)
		}
		for _, p := range allPays {
			if _, exists := payByOrder[p.OrderID]; !exists {
				payByOrder[p.OrderID] = toPaymentDTO(p)
			}
		}
	}

	dtos := make([]OrderDTO, 0, len(orders))
	for _, o := range orders {
		dtos = append(dtos, *toOrderDTO(o, itemsByOrder[o.ID], payByOrder[o.ID]))
	}

	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}
	return &OrderListResult{
		Items:      dtos,
		Page:       page,
		Limit:      limit,
		TotalItems: total,
		TotalPages: totalPages,
	}, nil
}

func (s *OrderService) GetOrderDetail(ctx context.Context, userID, orderID uuid.UUID) (*OrderDTO, error) {
	order, err := s.queries.GetOrderByID(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("get order detail: %w", err)
	}
	if order.UserID != userID {
		return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
	}
	items, err := s.queries.ListOrderItemsByOrderID(ctx, order.ID)
	if err != nil {
		return nil, fmt.Errorf("get order items: %w", err)
	}
	var payDTO *PaymentDTO
	payRow, pErr := s.queries.GetLatestPaymentByOrderID(ctx, order.ID)
	if pErr == nil {
		payDTO = toPaymentDTO(payRow)
	} else if !errors.Is(pErr, pgx.ErrNoRows) {
		return nil, fmt.Errorf("get order payment: %w", pErr)
	}
	return toOrderDTO(order, toOrderItemDTOs(items), payDTO), nil
}

func (s *OrderService) SyncPayment(ctx context.Context, userID, orderID uuid.UUID, mockAction string) (*OrderDTO, error) {
	order, err := s.queries.GetOrderByID(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("sync payment get order: %w", err)
	}
	if order.UserID != userID {
		return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
	}

	if !s.syncLimiter.allow(orderID) {
		return nil, NewAppError(429, "", "SYNC_RATE_LIMITED", "Pengecekan status pembayaran dibatasi setiap 15 detik per pesanan.")
	}

	if order.Status != "PENDING_PAYMENT" {
		return s.GetOrderDetail(ctx, userID, orderID)
	}

	// Dev mock shortcut (strictly disabled in production or non-mock provider)
	if !s.isProduction && s.paymentAdapter.Provider() == "mock" && strings.EqualFold(strings.TrimSpace(mockAction), "mark_paid") {
		tx, tErr := s.pool.Begin(ctx)
		if tErr != nil {
			return nil, fmt.Errorf("sync mock paid begin tx: %w", tErr)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		qtx := s.queries.WithTx(tx)
		locked, lErr := qtx.GetOrderByIDForUpdate(ctx, orderID)
		if lErr != nil {
			return nil, fmt.Errorf("sync mock paid lock order: %w", lErr)
		}
		rawMock, _ := json.Marshal(map[string]string{"provider": "mock", "mock_action": "mark_paid"})
		if _, err := s.transitionOrderToPaid(ctx, qtx, locked, rawMock); err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("sync mock paid commit: %w", err)
		}
		return s.GetOrderDetail(ctx, userID, orderID)
	}

	payRow, err := s.queries.GetLatestPaymentByOrderID(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return s.GetOrderDetail(ctx, userID, orderID)
		}
		return nil, fmt.Errorf("sync get latest payment: %w", err)
	}

	statusRes, err := s.paymentAdapter.CheckStatus(ctx, payRow.ExternalID)
	if err != nil {
		if s.log != nil {
			s.log.Warn("payment_sync_failed", slog.String("order_id", orderID.String()), slog.String("error", err.Error()))
		}
		return nil, NewAppError(502, "", "PAYMENT_GATEWAY_UNAVAILABLE", "Gagal mengecek status pembayaran. Silakan coba lagi sebentar.")
	}

	if statusRes.Status == "SETTLED" {
		tx, tErr := s.pool.Begin(ctx)
		if tErr != nil {
			return nil, fmt.Errorf("sync settle begin tx: %w", tErr)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		qtx := s.queries.WithTx(tx)
		locked, lErr := qtx.GetOrderByIDForUpdate(ctx, orderID)
		if lErr != nil {
			return nil, fmt.Errorf("sync settle lock order: %w", lErr)
		}
		if _, err := s.transitionOrderToPaid(ctx, qtx, locked, statusRes.RawJSON); err != nil {
			return nil, err
		}
		if err := tx.Commit(ctx); err != nil {
			return nil, fmt.Errorf("sync settle commit: %w", err)
		}
	}

	return s.GetOrderDetail(ctx, userID, orderID)
}

func (s *OrderService) CancelOrder(ctx context.Context, userID, orderID uuid.UUID, reason string) (*OrderDTO, error) {
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "Dibatalkan oleh pelanggan"
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("cancel order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("cancel order lock: %w", err)
	}
	if order.UserID != userID {
		return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
	}
	if order.Status != "PENDING_PAYMENT" {
		return nil, NewAppError(409, "", "INVALID_STATE_TRANSITION", "Hanya pesanan menunggu pembayaran yang dapat dibatalkan sendiri.")
	}

	updated, err := qtx.UpdateOrderToCancelled(ctx, sqlc.UpdateOrderToCancelledParams{
		ID:           order.ID,
		CancelReason: pgTextRaw(cleanReason),
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "", "INVALID_STATE_TRANSITION", "Pesanan tidak lagi dapat dibatalkan.")
		}
		return nil, fmt.Errorf("cancel order update: %w", err)
	}
	_ = qtx.UpdatePaymentStatus(ctx, sqlc.UpdatePaymentStatusParams{
		OrderID: order.ID,
		Status:  "CANCELLED",
	})

	items, err := qtx.ListOrderItemsByOrderID(ctx, order.ID)
	if err != nil {
		return nil, fmt.Errorf("cancel order list items: %w", err)
	}
	if len(items) > 0 {
		qtyByVar := make(map[uuid.UUID]int32, len(items))
		varIDs := make([]uuid.UUID, 0, len(items))
		for _, it := range items {
			if _, exists := qtyByVar[it.VariantID]; !exists {
				varIDs = append(varIDs, it.VariantID)
			}
			qtyByVar[it.VariantID] += it.Qty
		}
		sort.Slice(varIDs, func(i, j int) bool {
			return varIDs[i].String() < varIDs[j].String()
		})
		if _, err := qtx.LockProductVariantsByIDs(ctx, varIDs); err != nil {
			return nil, fmt.Errorf("cancel order lock variants: %w", err)
		}
		for _, vid := range varIDs {
			if err := qtx.IncrementVariantStock(ctx, sqlc.IncrementVariantStockParams{
				ID:       vid,
				StockQty: qtyByVar[vid],
			}); err != nil {
				return nil, fmt.Errorf("cancel order restore stock: %w", err)
			}
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("cancel order commit: %w", err)
	}

	return toOrderDTO(updated, toOrderItemDTOs(items), nil), nil
}

func (s *OrderService) Reorder(ctx context.Context, userID uuid.UUID, role string, orderID uuid.UUID) (*ReorderResult, error) {
	now := time.Now().UTC()
	order, err := s.queries.GetOrderByID(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("reorder get order: %w", err)
	}
	if order.UserID != userID {
		return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
	}
	if order.Status != "CANCELLED" && order.Status != "EXPIRED" {
		return nil, NewAppError(409, "", "INVALID_STATE_TRANSITION", "Ulangi Transaksi hanya tersedia untuk pesanan Dibatalkan atau Kedaluwarsa.")
	}

	items, err := s.queries.ListOrderItemsByOrderID(ctx, order.ID)
	if err != nil {
		return nil, fmt.Errorf("reorder list items: %w", err)
	}

	varIDs := make([]uuid.UUID, 0, len(items))
	for _, it := range items {
		varIDs = append(varIDs, it.VariantID)
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("reorder begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	cart, err := qtx.CreateCart(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("reorder ensure cart: %w", err)
	}

	varRows, err := qtx.GetVariantsWithProductsByIDs(ctx, varIDs)
	if err != nil {
		return nil, fmt.Errorf("reorder batch variants: %w", err)
	}
	varByID := make(map[uuid.UUID]sqlc.GetVariantsWithProductsByIDsRow, len(varRows))
	for _, vr := range varRows {
		varByID[vr.VariantID] = vr
	}

	existingCart, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("reorder list cart: %w", err)
	}
	existingQty := make(map[uuid.UUID]int32, len(existingCart))
	for _, ec := range existingCart {
		existingQty[ec.VariantID] = ec.Qty
	}

	added := make([]ReorderItemDTO, 0)
	unavailable := make([]ReorderItemDTO, 0)
	for _, it := range items {
		vr, ok := varByID[it.VariantID]
		if !ok || !vr.ProductIsActive || !vr.VariantIsActive {
			unavailable = append(unavailable, ReorderItemDTO{
				VariantID: it.VariantID, ProductName: it.ProductNameSnapshot,
				SKU: it.SkuSnapshot, Size: it.SizeSnapshot, RequestedQty: it.Qty,
				Reason: "Produk atau varian sudah tidak aktif.",
			})
			continue
		}
		phase := computeReleasePhase(now, derefTime(vr.VipReleaseAt), derefTime(vr.PublicReleaseAt))
		canBuy, reason := evaluatePurchaseAccess(role, phase)
		if !canBuy {
			msg := "Produk belum dibuka untuk akun Anda."
			if reason == "VIP_ACCESS_REQUIRED" {
				msg = "Produk sedang dalam Akses Awal VIP."
			}
			unavailable = append(unavailable, ReorderItemDTO{
				VariantID: it.VariantID, ProductName: it.ProductNameSnapshot,
				SKU: it.SkuSnapshot, Size: it.SizeSnapshot, RequestedQty: it.Qty,
				Reason: msg,
			})
			continue
		}
		if vr.StockQty <= 0 {
			unavailable = append(unavailable, ReorderItemDTO{
				VariantID: it.VariantID, ProductName: it.ProductNameSnapshot,
				SKU: it.SkuSnapshot, Size: it.SizeSnapshot, RequestedQty: it.Qty,
				Reason: "Stok varian sedang habis.",
			})
			continue
		}

		desired := existingQty[it.VariantID] + it.Qty
		if desired > vr.StockQty {
			desired = vr.StockQty
		}
		addedQty := desired - existingQty[it.VariantID]
		if addedQty <= 0 {
			unavailable = append(unavailable, ReorderItemDTO{
				VariantID: it.VariantID, ProductName: it.ProductNameSnapshot,
				SKU: it.SkuSnapshot, Size: it.SizeSnapshot, RequestedQty: it.Qty,
				Reason: "Jumlah di keranjang sudah mencapai batas stok tersedia.",
			})
			continue
		}

		if _, err := qtx.UpsertCartItem(ctx, sqlc.UpsertCartItemParams{
			CartID:    cart.ID,
			VariantID: it.VariantID,
			Qty:       desired,
		}); err != nil {
			return nil, fmt.Errorf("reorder upsert cart item: %w", err)
		}
		existingQty[it.VariantID] = desired
		added = append(added, ReorderItemDTO{
			VariantID: it.VariantID, ProductName: it.ProductNameSnapshot,
			SKU: it.SkuSnapshot, Size: it.SizeSnapshot, RequestedQty: it.Qty,
			AddedQty: addedQty,
		})
	}
	_ = qtx.TouchCart(ctx, cart.ID)

	updatedCartRows, err := qtx.ListCartItemsDetailed(ctx, cart.ID)
	if err != nil {
		return nil, fmt.Errorf("reorder reload cart: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("reorder commit: %w", err)
	}

	return &ReorderResult{
		AddedItems:       added,
		UnavailableItems: unavailable,
		Cart:             buildCartDTO(updatedCartRows, role, now),
	}, nil
}

func (s *OrderService) CompleteOrder(ctx context.Context, userID, orderID uuid.UUID) (*CompleteOrderResult, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("complete order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("complete order lock: %w", err)
	}
	if order.UserID != userID {
		return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
	}
	if order.Status != "SHIPPED" {
		return nil, NewAppError(409, "", "INVALID_STATE_TRANSITION", "Hanya pesanan berstatus Dikirim yang dapat dikonfirmasi diterima.")
	}

	completed, err := qtx.UpdateOrderToCompleted(ctx, order.ID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "", "INVALID_STATE_TRANSITION", "Pesanan tidak lagi dapat diselesaikan.")
		}
		return nil, fmt.Errorf("complete order update: %w", err)
	}

	user, err := qtx.GetUserByIDForUpdate(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("complete order lock user: %w", err)
	}

	updatedUser, err := qtx.AddUserLifetimeSpend(ctx, sqlc.AddUserLifetimeSpendParams{
		ID:            userID,
		LifetimeSpend: order.ExpEligibleAmount, // STRICT: excludes shipping!
	})
	if err != nil {
		return nil, fmt.Errorf("complete order add exp: %w", err)
	}

	threshold := readSettingInt64(ctx, qtx, "vip_threshold_amount", defaultVipThreshold)
	upgraded := false
	currentRole := updatedUser.Role

	if user.Role == RoleMember && updatedUser.LifetimeSpend >= threshold {
		vipUser, uErr := qtx.UpgradeUserRole(ctx, sqlc.UpgradeUserRoleParams{
			ID:   userID,
			Role: RoleMemberVIP,
		})
		if uErr != nil {
			return nil, fmt.Errorf("complete order upgrade vip: %w", uErr)
		}
		currentRole = vipUser.Role
		upgraded = true

		if _, err := qtx.CreateTierHistory(ctx, sqlc.CreateTierHistoryParams{
			UserID:      userID,
			OldRole:     RoleMember,
			NewRole:     RoleMemberVIP,
			TriggerType: "AUTO_UPGRADE",
			OrderID:     uuidPtr(order.ID),
			ChangedBy:   nil,
			Reason:      fmt.Sprintf("Auto-upgrade setelah pesanan %s selesai (EXP Rp %d >= ambang Rp %d).", order.OrderNumber, updatedUser.LifetimeSpend, threshold),
		}); err != nil {
			return nil, fmt.Errorf("complete order create tier history: %w", err)
		}

		if _, err := qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
			UserID:      userID,
			Type:        "VIP_UPGRADED",
			Title:       "Selamat, Anda Menjadi Member VIP!",
			Body:        "EXP belanja Anda telah mencapai target. Nikmati harga khusus VIP dan akses awal produk baru.",
			Href:        "/catalog?release_phase=VIP_EARLY_ACCESS",
			ReferenceID: uuidPtr(order.ID),
		}); err != nil {
			return nil, fmt.Errorf("complete order create vip notif: %w", err)
		}
	}

	items, err := qtx.ListOrderItemsByOrderID(ctx, order.ID)
	if err != nil {
		return nil, fmt.Errorf("complete order list items: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("complete order commit: %w", err)
	}

	return &CompleteOrderResult{
		Order:         toOrderDTO(completed, toOrderItemDTOs(items), nil),
		LifetimeSpend: updatedUser.LifetimeSpend,
		CurrentRole:   currentRole,
		UpgradedToVIP: upgraded,
	}, nil
}
