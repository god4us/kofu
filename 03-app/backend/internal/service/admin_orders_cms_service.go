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
	"kofu-backend/internal/platform/security"
	"kofu-backend/internal/repository/sqlc"
)

// ==================== ADMIN ORDERS (OPTIMISTIC LOCKING) ====================

type AdminOrderRowDTO struct {
	OrderDTO
	CustomerName     string  `json:"customer_name"`
	CustomerUsername string  `json:"customer_username"`
	CustomerWa       string  `json:"customer_wa"`
	HoldReason       *string `json:"hold_reason,omitempty"`
}

type AdminOrderListResult struct {
	Items      []AdminOrderRowDTO `json:"items"`
	Page       int                `json:"page"`
	Limit      int                `json:"limit"`
	TotalItems int64              `json:"total_items"`
	TotalPages int                `json:"total_pages"`
}

type AdminShipOrderInput struct {
	Version               int32  `json:"version"`
	CourierCode           string `json:"courier_code"`
	CourierName           string `json:"courier_name"`
	CourierService        string `json:"courier_service"`
	TrackingNumber        string `json:"tracking_number"`
	EstimatedDeliveryDays *int32 `json:"estimated_delivery_days,omitempty"`
}

func (s *AdminService) ListAdminOrders(ctx context.Context, statusFilter, q string, page, limit int) (*AdminOrderListResult, error) {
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

	total, err := s.queries.CountAdminOrders(ctx, sqlc.CountAdminOrdersParams{
		StatusFilter: pgText(statusFilter), Q: pgText(q), QWa: pgText(qWa),
	})
	if err != nil {
		return nil, fmt.Errorf("admin count orders: %w", err)
	}
	rows, err := s.queries.ListAdminOrders(ctx, sqlc.ListAdminOrdersParams{
		StatusFilter: pgText(statusFilter), Q: pgText(q), QWa: pgText(qWa),
		LimitVal: int32(limit), OffsetVal: int32(offset),
	})
	if err != nil {
		return nil, fmt.Errorf("admin list orders: %w", err)
	}

	orderIDs := make([]uuid.UUID, 0, len(rows))
	for _, r := range rows {
		orderIDs = append(orderIDs, r.ID)
	}
	itemsByOrder := make(map[uuid.UUID][]OrderItemDTO, len(orderIDs))
	if len(orderIDs) > 0 {
		allItems, iErr := s.queries.ListOrderItemsByOrderIDs(ctx, orderIDs)
		if iErr != nil {
			return nil, fmt.Errorf("admin batch order items: %w", iErr)
		}
		for _, it := range allItems {
			itemsByOrder[it.OrderID] = append(itemsByOrder[it.OrderID], OrderItemDTO{
				ID: it.ID, ProductID: it.ProductID, ProductSlug: it.ProductSlug, VariantID: it.VariantID,
				ProductName: it.ProductNameSnapshot, SKU: it.SkuSnapshot, Color: it.ColorSnapshot,
				ColorHex: it.ColorHexSnapshot, Size: it.SizeSnapshot, ImageURL: it.ImageUrlSnapshot,
				UnitPrice: it.UnitPrice, Qty: it.Qty, WeightGrams: it.WeightGrams, LineTotal: it.LineTotal,
			})
		}
	}

	items := make([]AdminOrderRowDTO, 0, len(rows))
	for _, r := range rows {
		o := sqlc.Order{
			ID: r.ID, OrderNumber: r.OrderNumber, UserID: r.UserID, Status: r.Status, AppliedTier: r.AppliedTier,
			Subtotal: r.Subtotal, DiscountAmount: r.DiscountAmount, ShippingCost: r.ShippingCost,
			GrandTotal: r.GrandTotal, ExpEligibleAmount: r.ExpEligibleAmount, VoucherID: r.VoucherID,
			VoucherCodeSnapshot: r.VoucherCodeSnapshot, Notes: r.Notes, ShippingAddressJson: r.ShippingAddressJson,
			CourierCode: r.CourierCode, CourierName: r.CourierName, CourierService: r.CourierService,
			TrackingNumber: r.TrackingNumber, EstimatedDeliveryDays: r.EstimatedDeliveryDays,
			ExpiresAt: r.ExpiresAt, PaidAt: r.PaidAt, ShippedAt: r.ShippedAt, AutoCompleteAt: r.AutoCompleteAt,
			IsAutoCompleteHeld: r.IsAutoCompleteHeld, HoldReason: r.HoldReason, CompletedAt: r.CompletedAt,
			CancelledAt: r.CancelledAt, CancelReason: r.CancelReason, Version: r.Version,
			CreatedAt: r.CreatedAt, UpdatedAt: r.UpdatedAt,
		}
		var holdReason *string
		if r.HoldReason.Valid {
			s := r.HoldReason.String
			holdReason = &s
		}
		items = append(items, AdminOrderRowDTO{
			OrderDTO:         *toOrderDTO(o, itemsByOrder[r.ID], nil),
			CustomerName:     r.CustomerName,
			CustomerUsername: r.CustomerUsername,
			CustomerWa:       r.CustomerWa,
			HoldReason:       holdReason,
		})
	}
	totalPages := 0
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(limit)))
	}
	return &AdminOrderListResult{Items: items, Page: page, Limit: limit, TotalItems: total, TotalPages: totalPages}, nil
}

func checkOptimisticLockErr(current sqlc.Order, reqVersion int32, allowedStatus ...string) error {
	if current.Version != reqVersion {
		return NewAppError(409, "version", "OPTIMISTIC_LOCK_CONFLICT", "Data pesanan telah berubah oleh sesi lain. Muat ulang halaman dan coba lagi.")
	}
	for _, st := range allowedStatus {
		if current.Status == st {
			return nil
		}
	}
	return NewAppError(409, "status", "INVALID_STATE_TRANSITION", fmt.Sprintf("Transisi status tidak diizinkan dari %s.", current.Status))
}

func (s *AdminService) ProcessOrder(ctx context.Context, actor AdminActor, orderID uuid.UUID, version int32) (*OrderDTO, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin process order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin process order lock: %w", err)
	}
	if err := checkOptimisticLockErr(order, version, "PAID"); err != nil {
		return nil, err
	}

	updated, err := qtx.AdminProcessOrder(ctx, sqlc.AdminProcessOrderParams{ID: orderID, Version: version})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "version", "OPTIMISTIC_LOCK_CONFLICT", "Konflik versi pesanan.")
		}
		return nil, fmt.Errorf("admin process order update: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "PROCESS_ORDER", "ORDER", updated.OrderNumber,
		fmt.Sprintf("Memproses pesanan %s (PAID -> PROCESSED).", updated.OrderNumber),
		map[string]any{"status": order.Status, "version": order.Version},
		map[string]any{"status": updated.Status, "version": updated.Version}, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin process order commit: %w", err)
	}
	return toOrderDTO(updated, nil, nil), nil
}

func (s *AdminService) ShipOrder(ctx context.Context, actor AdminActor, orderID uuid.UUID, in AdminShipOrderInput) (*OrderDTO, error) {
	in.CourierCode = strings.ToLower(strings.TrimSpace(in.CourierCode))
	in.CourierName = strings.TrimSpace(in.CourierName)
	in.CourierService = strings.ToUpper(strings.TrimSpace(in.CourierService))
	in.TrackingNumber = strings.TrimSpace(in.TrackingNumber)
	if in.CourierCode == "" || in.CourierService == "" {
		return nil, NewAppError(422, "courier_code", "VALIDATION_ERROR", "Kurir dan layanan wajib diisi.")
	}
	if in.TrackingNumber == "" {
		return nil, NewAppError(422, "tracking_number", "VALIDATION_ERROR", "Nomor resi wajib diisi saat mengirim pesanan.")
	}
	if in.CourierName == "" {
		in.CourierName = strings.ToUpper(in.CourierCode)
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin ship order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin ship order lock: %w", err)
	}
	if err := checkOptimisticLockErr(order, in.Version, "PROCESSED"); err != nil {
		return nil, err
	}

	defaultETD := readSettingInt64(ctx, qtx, "default_shipping_etd_days", defaultShippingETDDays)
	graceHours := readSettingInt64(ctx, qtx, "auto_complete_grace_hours", defaultAutoCompGraceHours)
	etdDays := int32(defaultETD)
	if in.EstimatedDeliveryDays != nil && *in.EstimatedDeliveryDays > 0 {
		etdDays = *in.EstimatedDeliveryDays
	}

	shippedAt := time.Now().UTC()
	autoCompleteAt := shippedAt.Add(time.Duration(etdDays)*24*time.Hour + time.Duration(graceHours)*time.Hour)

	updated, err := qtx.AdminShipOrder(ctx, sqlc.AdminShipOrderParams{
		ID:                    orderID,
		Version:               in.Version,
		CourierCode:           in.CourierCode,
		CourierName:           in.CourierName,
		CourierService:        in.CourierService,
		TrackingNumber:        pgTextRaw(in.TrackingNumber),
		EstimatedDeliveryDays: etdDays,
		ShippedAt:             &shippedAt,
		AutoCompleteAt:        &autoCompleteAt,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "version", "OPTIMISTIC_LOCK_CONFLICT", "Konflik versi pesanan.")
		}
		return nil, fmt.Errorf("admin ship order update: %w", err)
	}

	_, _ = qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
		UserID:      updated.UserID,
		Type:        "ORDER_SHIPPED",
		Title:       fmt.Sprintf("Pesanan %s Sedang Dikirim", updated.OrderNumber),
		Body:        fmt.Sprintf("Paket telah diserahkan ke %s %s (Resi: %s).", in.CourierName, in.CourierService, in.TrackingNumber),
		Href:        "/orders/" + updated.ID.String(),
		ReferenceID: uuidPtr(updated.ID),
	})

	if err := s.writeAuditLog(ctx, qtx, actor, "SHIP_ORDER", "ORDER", updated.OrderNumber,
		fmt.Sprintf("Mengirim pesanan %s (%s %s · %s).", updated.OrderNumber, in.CourierName, in.CourierService, in.TrackingNumber),
		map[string]any{"status": order.Status, "version": order.Version},
		map[string]any{"status": updated.Status, "tracking_number": in.TrackingNumber, "auto_complete_at": autoCompleteAt, "version": updated.Version}, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin ship order commit: %w", err)
	}
	return toOrderDTO(updated, nil, nil), nil
}

func (s *AdminService) HoldOrder(ctx context.Context, actor AdminActor, orderID uuid.UUID, version int32, hold bool, reason string) (*OrderDTO, error) {
	reason = strings.TrimSpace(reason)
	if hold && len(reason) < 3 {
		return nil, NewAppError(422, "reason", "VALIDATION_ERROR", "Alasan wajib diisi saat menahan auto-complete.")
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin hold order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin hold order lock: %w", err)
	}
	if err := checkOptimisticLockErr(order, version, "SHIPPED"); err != nil {
		return nil, err
	}

	updated, err := qtx.AdminHoldOrder(ctx, sqlc.AdminHoldOrderParams{
		ID: orderID, Version: version, IsAutoCompleteHeld: hold, HoldReason: pgText(reason),
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "version", "OPTIMISTIC_LOCK_CONFLICT", "Konflik versi pesanan.")
		}
		return nil, fmt.Errorf("admin hold order update: %w", err)
	}
	action := "RELEASE_ORDER_HOLD"
	summary := fmt.Sprintf("Melepas penahanan auto-complete pada %s.", updated.OrderNumber)
	if hold {
		action = "HOLD_ORDER"
		summary = fmt.Sprintf("Menahan auto-complete pada %s.", updated.OrderNumber)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, action, "ORDER", updated.OrderNumber, summary,
		map[string]any{"is_auto_complete_held": order.IsAutoCompleteHeld},
		map[string]any{"is_auto_complete_held": hold, "version": updated.Version}, reason); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin hold order commit: %w", err)
	}
	return toOrderDTO(updated, nil, nil), nil
}

func (s *AdminService) AdminCompleteOrder(ctx context.Context, actor AdminActor, orderID uuid.UUID, version int32) (*CompleteOrderResult, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin complete order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin complete order lock: %w", err)
	}
	if err := checkOptimisticLockErr(order, version, "SHIPPED"); err != nil {
		return nil, err
	}

	completed, err := qtx.AdminCompleteOrder(ctx, sqlc.AdminCompleteOrderParams{ID: orderID, Version: version})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "version", "OPTIMISTIC_LOCK_CONFLICT", "Konflik versi pesanan.")
		}
		return nil, fmt.Errorf("admin complete order update: %w", err)
	}

	user, err := qtx.GetUserByIDForUpdate(ctx, completed.UserID)
	if err != nil {
		return nil, fmt.Errorf("admin complete order lock user: %w", err)
	}
	updatedUser, err := qtx.AddUserLifetimeSpend(ctx, sqlc.AddUserLifetimeSpendParams{
		ID: completed.UserID, LifetimeSpend: completed.ExpEligibleAmount,
	})
	if err != nil {
		return nil, fmt.Errorf("admin complete order add exp: %w", err)
	}
	threshold := readSettingInt64(ctx, qtx, "vip_threshold_amount", defaultVipThreshold)
	upgraded := false
	currentRole := updatedUser.Role
	if user.Role == RoleMember && updatedUser.LifetimeSpend >= threshold {
		vipUser, uErr := qtx.UpgradeUserRole(ctx, sqlc.UpgradeUserRoleParams{ID: completed.UserID, Role: RoleMemberVIP})
		if uErr != nil {
			return nil, fmt.Errorf("admin complete order upgrade vip: %w", uErr)
		}
		currentRole = vipUser.Role
		upgraded = true
		_, _ = qtx.CreateTierHistory(ctx, sqlc.CreateTierHistoryParams{
			UserID: completed.UserID, OldRole: RoleMember, NewRole: RoleMemberVIP,
			TriggerType: "AUTO_UPGRADE", OrderID: uuidPtr(completed.ID), ChangedBy: uuidPtr(actor.UserID),
			Reason: fmt.Sprintf("Auto-upgrade saat Admin menyelesaikan pesanan %s.", completed.OrderNumber),
		})
		_, _ = qtx.CreateNotification(ctx, sqlc.CreateNotificationParams{
			UserID: completed.UserID, Type: "VIP_UPGRADED",
			Title: "Selamat, Anda Menjadi Member VIP!",
			Body:  "EXP belanja Anda telah mencapai target. Nikmati harga khusus VIP dan akses awal produk baru.",
			Href:  "/catalog?release_phase=VIP_EARLY_ACCESS", ReferenceID: uuidPtr(completed.ID),
		})
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "COMPLETE_ORDER", "ORDER", completed.OrderNumber,
		fmt.Sprintf("Menyelesaikan pesanan %s (EXP +Rp %d).", completed.OrderNumber, completed.ExpEligibleAmount),
		map[string]any{"status": order.Status}, map[string]any{"status": completed.Status, "upgraded_to_vip": upgraded, "version": completed.Version}, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin complete order commit: %w", err)
	}
	return &CompleteOrderResult{
		Order: toOrderDTO(completed, nil, nil), LifetimeSpend: updatedUser.LifetimeSpend,
		CurrentRole: currentRole, UpgradedToVIP: upgraded,
	}, nil
}

func (s *AdminService) AdminCancelOrder(ctx context.Context, actor AdminActor, orderID uuid.UUID, version int32, reason string) (*OrderDTO, error) {
	reason = strings.TrimSpace(reason)
	if len(reason) < 3 {
		return nil, NewAppError(422, "reason", "VALIDATION_ERROR", "Alasan pembatalan wajib diisi.")
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin cancel order begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	order, err := qtx.GetOrderByIDForUpdate(ctx, orderID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ORDER_NOT_FOUND", "Pesanan tidak ditemukan.")
		}
		return nil, fmt.Errorf("admin cancel order lock: %w", err)
	}
	if err := checkOptimisticLockErr(order, version, "PENDING_PAYMENT", "PAID", "PROCESSED", "SHIPPED"); err != nil {
		return nil, err
	}

	updated, err := qtx.AdminCancelOrder(ctx, sqlc.AdminCancelOrderParams{
		ID: orderID, Version: version, CancelReason: pgTextRaw(reason),
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(409, "version", "OPTIMISTIC_LOCK_CONFLICT", "Konflik versi pesanan.")
		}
		return nil, fmt.Errorf("admin cancel order update: %w", err)
	}
	_ = qtx.UpdatePaymentStatus(ctx, sqlc.UpdatePaymentStatusParams{OrderID: orderID, Status: "CANCELLED"})

	items, err := qtx.ListOrderItemsByOrderID(ctx, orderID)
	if err != nil {
		return nil, fmt.Errorf("admin cancel order list items: %w", err)
	}
	if len(items) > 0 {
		qtyByVar := make(map[uuid.UUID]int32, len(items))
		varIDs := make([]uuid.UUID, 0, len(items))
		for _, it := range items {
			if _, ok := qtyByVar[it.VariantID]; !ok {
				varIDs = append(varIDs, it.VariantID)
			}
			qtyByVar[it.VariantID] += it.Qty
		}
		sort.Slice(varIDs, func(i, j int) bool { return varIDs[i].String() < varIDs[j].String() })
		if _, err := qtx.LockProductVariantsByIDs(ctx, varIDs); err != nil {
			return nil, fmt.Errorf("admin cancel order lock variants: %w", err)
		}
		for _, vid := range varIDs {
			if err := qtx.IncrementVariantStock(ctx, sqlc.IncrementVariantStockParams{ID: vid, StockQty: qtyByVar[vid]}); err != nil {
				return nil, fmt.Errorf("admin cancel order restore stock: %w", err)
			}
		}
	}

	if err := s.writeAuditLog(ctx, qtx, actor, "CANCEL_ORDER", "ORDER", updated.OrderNumber,
		fmt.Sprintf("Membatalkan pesanan %s dan mengembalikan stok.", updated.OrderNumber),
		map[string]any{"status": order.Status}, map[string]any{"status": updated.Status, "version": updated.Version}, reason); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("admin cancel order commit: %w", err)
	}
	return toOrderDTO(updated, toOrderItemDTOs(items), nil), nil
}

// ==================== CMS, FAQ, CATEGORIES & SIZE GUIDES ====================

type AdminCMSSummaryDTO struct {
	Banners            []sqlc.CmsBanner `json:"banners"`
	FAQs               []sqlc.CmsFaq    `json:"faqs"`
	Categories         []sqlc.Category  `json:"categories"`
	SizeGuides         []SizeGuideDTO   `json:"size_guides"`
	TopbarAnnouncement string           `json:"topbar_announcement"`
	CsWaNumber         string           `json:"cs_wa_number"`
}

func (s *AdminService) GetCMS(ctx context.Context) (*AdminCMSSummaryDTO, error) {
	banners, err := s.queries.ListAllBanners(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin cms banners: %w", err)
	}
	faqs, err := s.queries.ListAllFAQs(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin cms faqs: %w", err)
	}
	cats, err := s.queries.ListAllCategories(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin cms categories: %w", err)
	}
	sgs, err := s.queries.ListAllSizeGuides(ctx)
	if err != nil {
		return nil, fmt.Errorf("admin cms size guides: %w", err)
	}
	sgDTOs := make([]SizeGuideDTO, 0, len(sgs))
	for _, sg := range sgs {
		sgDTOs = append(sgDTOs, SizeGuideDTO{
			ID: sg.ID, Name: sg.Name, Columns: json.RawMessage(sg.ColumnsJson), Rows: json.RawMessage(sg.RowsJson), Notes: sg.Notes,
		})
	}
	settings := readSettingsMap(ctx, s.queries)
	return &AdminCMSSummaryDTO{
		Banners:            banners,
		FAQs:               faqs,
		Categories:         cats,
		SizeGuides:         sgDTOs,
		TopbarAnnouncement: settingStringFromMap(settings, "topbar_announcement", defaultTopbarAnnouncement),
		CsWaNumber:         settingStringFromMap(settings, "cs_wa_number", defaultCsWaNumber),
	}, nil
}

type BannerInput struct {
	BadgeText       string `json:"badge_text"`
	Title           string `json:"title"`
	Subtitle        string `json:"subtitle"`
	CtaLabel        string `json:"cta_label"`
	CtaHref         string `json:"cta_href"`
	ImageURLDesktop string `json:"image_url_desktop"`
	ImageURLMobile  string `json:"image_url_mobile"`
	SortOrder       int32  `json:"sort_order"`
	IsActive        *bool  `json:"is_active,omitempty"`
}

func (s *AdminService) CreateBanner(ctx context.Context, actor AdminActor, in BannerInput) (*sqlc.CmsBanner, error) {
	if strings.TrimSpace(in.Title) == "" || strings.TrimSpace(in.ImageURLDesktop) == "" {
		return nil, NewAppError(422, "title", "VALIDATION_ERROR", "Judul dan gambar banner desktop wajib diisi.")
	}
	imgMob := strings.TrimSpace(in.ImageURLMobile)
	if imgMob == "" {
		imgMob = strings.TrimSpace(in.ImageURLDesktop)
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	b, err := qtx.CreateBanner(ctx, sqlc.CreateBannerParams{
		BadgeText: strings.TrimSpace(in.BadgeText), Title: strings.TrimSpace(in.Title), Subtitle: strings.TrimSpace(in.Subtitle),
		CtaLabel: strings.TrimSpace(in.CtaLabel), CtaHref: strings.TrimSpace(in.CtaHref),
		ImageUrlDesktop: strings.TrimSpace(in.ImageURLDesktop), ImageUrlMobile: imgMob, SortOrder: in.SortOrder, IsActive: isActive,
	})
	if err != nil {
		return nil, fmt.Errorf("create banner: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "CREATE_BANNER", "CMS", b.ID.String(), "Menambah banner "+b.Title, nil, b, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &b, nil
}

func (s *AdminService) UpdateBanner(ctx context.Context, actor AdminActor, id uuid.UUID, in BannerInput) (*sqlc.CmsBanner, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	existing, err := qtx.GetBannerByID(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "BANNER_NOT_FOUND", "Banner tidak ditemukan.")
		}
		return nil, err
	}
	isActive := existing.IsActive
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	imgMob := strings.TrimSpace(in.ImageURLMobile)
	if imgMob == "" {
		imgMob = strings.TrimSpace(in.ImageURLDesktop)
	}
	b, err := qtx.UpdateBanner(ctx, sqlc.UpdateBannerParams{
		ID: id, BadgeText: strings.TrimSpace(in.BadgeText), Title: strings.TrimSpace(in.Title), Subtitle: strings.TrimSpace(in.Subtitle),
		CtaLabel: strings.TrimSpace(in.CtaLabel), CtaHref: strings.TrimSpace(in.CtaHref),
		ImageUrlDesktop: strings.TrimSpace(in.ImageURLDesktop), ImageUrlMobile: imgMob, SortOrder: in.SortOrder, IsActive: isActive,
	})
	if err != nil {
		return nil, fmt.Errorf("update banner: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "UPDATE_BANNER", "CMS", b.ID.String(), "Memperbarui banner "+b.Title, existing, b, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &b, nil
}

func (s *AdminService) DeleteBanner(ctx context.Context, actor AdminActor, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	affected, err := qtx.DeleteBanner(ctx, id)
	if err != nil {
		return err
	}
	if affected == 0 {
		return NewAppError(404, "", "BANNER_NOT_FOUND", "Banner tidak ditemukan.")
	}
	_ = s.writeAuditLog(ctx, qtx, actor, "DELETE_BANNER", "CMS", id.String(), "Menghapus banner.", nil, nil, "")
	return tx.Commit(ctx)
}

type FAQInput struct {
	Category  string `json:"category"`
	Question  string `json:"question"`
	Answer    string `json:"answer"`
	SortOrder int32  `json:"sort_order"`
	IsActive  *bool  `json:"is_active,omitempty"`
}

func (s *AdminService) CreateFAQ(ctx context.Context, actor AdminActor, in FAQInput) (*sqlc.CmsFaq, error) {
	if strings.TrimSpace(in.Question) == "" || strings.TrimSpace(in.Answer) == "" {
		return nil, NewAppError(422, "question", "VALIDATION_ERROR", "Pertanyaan dan jawaban FAQ wajib diisi.")
	}
	cat := strings.TrimSpace(in.Category)
	if cat == "" {
		cat = "Umum"
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	f, err := qtx.CreateFAQ(ctx, sqlc.CreateFAQParams{
		Category: cat, Question: strings.TrimSpace(in.Question), Answer: strings.TrimSpace(in.Answer),
		SortOrder: in.SortOrder, IsActive: isActive,
	})
	if err != nil {
		return nil, fmt.Errorf("create faq: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "CREATE_FAQ", "CMS", f.ID.String(), "Menambah FAQ: "+f.Question, nil, f, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &f, nil
}

func (s *AdminService) UpdateFAQ(ctx context.Context, actor AdminActor, id uuid.UUID, in FAQInput) (*sqlc.CmsFaq, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	existing, err := qtx.GetFAQByID(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "FAQ_NOT_FOUND", "FAQ tidak ditemukan.")
		}
		return nil, err
	}
	isActive := existing.IsActive
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	cat := strings.TrimSpace(in.Category)
	if cat == "" {
		cat = existing.Category
	}
	f, err := qtx.UpdateFAQ(ctx, sqlc.UpdateFAQParams{
		ID: id, Category: cat, Question: strings.TrimSpace(in.Question), Answer: strings.TrimSpace(in.Answer),
		SortOrder: in.SortOrder, IsActive: isActive,
	})
	if err != nil {
		return nil, fmt.Errorf("update faq: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "UPDATE_FAQ", "CMS", f.ID.String(), "Memperbarui FAQ: "+f.Question, existing, f, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &f, nil
}

func (s *AdminService) DeleteFAQ(ctx context.Context, actor AdminActor, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	affected, err := qtx.DeleteFAQ(ctx, id)
	if err != nil {
		return err
	}
	if affected == 0 {
		return NewAppError(404, "", "FAQ_NOT_FOUND", "FAQ tidak ditemukan.")
	}
	_ = s.writeAuditLog(ctx, qtx, actor, "DELETE_FAQ", "CMS", id.String(), "Menghapus FAQ.", nil, nil, "")
	return tx.Commit(ctx)
}

type CategoryInput struct {
	Name      string `json:"name"`
	Slug      string `json:"slug"`
	ImageURL  string `json:"image_url"`
	SortOrder int32  `json:"sort_order"`
	IsActive  *bool  `json:"is_active,omitempty"`
}

func slugifyCategory(input string) string {
	lower := strings.ToLower(strings.TrimSpace(input))
	var b strings.Builder
	prevDash := false
	for _, r := range lower {
		switch {
		case (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9'):
			b.WriteRune(r)
			prevDash = false
		case r == ' ' || r == '-' || r == '_' || r == '/' || r == '&':
			if !prevDash && b.Len() > 0 {
				b.WriteRune('-')
				prevDash = true
			}
		}
	}
	res := strings.Trim(b.String(), "-")
	if len(res) > 90 {
		res = strings.Trim(res[:90], "-")
	}
	if res == "" {
		res = "kategori"
	}
	return res
}

func ensureUniqueCategorySlug(ctx context.Context, qtx *sqlc.Queries, base string, excludeID *uuid.UUID) (string, error) {
	all, err := qtx.ListAllCategories(ctx)
	if err != nil {
		return "", err
	}
	used := make(map[string]bool, len(all))
	for _, c := range all {
		if excludeID != nil && c.ID == *excludeID {
			continue
		}
		used[strings.ToLower(c.Slug)] = true
	}
	if !used[base] {
		return base, nil
	}
	for n := 2; n < 1000; n++ {
		candidate := fmt.Sprintf("%s-%d", base, n)
		if !used[candidate] {
			return candidate, nil
		}
	}
	return fmt.Sprintf("%s-%s", base, uuid.NewString()[:6]), nil
}

func (s *AdminService) CreateCategory(ctx context.Context, actor AdminActor, in CategoryInput) (*sqlc.Category, error) {
	in.Name = strings.TrimSpace(in.Name)
	if len(in.Name) < 2 {
		return nil, NewAppError(422, "name", "VALIDATION_ERROR", "Nama kategori minimal 2 karakter.")
	}
	isActive := true
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)

	baseSlug := strings.TrimSpace(in.Slug)
	if baseSlug == "" {
		baseSlug = slugifyCategory(in.Name)
	} else {
		baseSlug = slugifyCategory(baseSlug)
	}
	uniqueSlug, err := ensureUniqueCategorySlug(ctx, qtx, baseSlug, nil)
	if err != nil {
		return nil, fmt.Errorf("ensure unique category slug: %w", err)
	}

	c, err := qtx.CreateCategory(ctx, sqlc.CreateCategoryParams{
		Name: in.Name, Slug: uniqueSlug, ImageUrl: strings.TrimSpace(in.ImageURL), SortOrder: in.SortOrder, IsActive: isActive,
	})
	if err != nil {
		if uErr := mapPgUniqueErr(err, "slug", "DUPLICATE_SLUG", "Slug kategori sudah digunakan."); uErr != nil {
			return nil, uErr
		}
		return nil, fmt.Errorf("create category: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "CREATE_CATEGORY", "CMS", c.ID.String(), "Menambah kategori "+c.Name, nil, c, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *AdminService) UpdateCategory(ctx context.Context, actor AdminActor, id uuid.UUID, in CategoryInput) (*sqlc.Category, error) {
	in.Name = strings.TrimSpace(in.Name)
	if len(in.Name) < 2 {
		return nil, NewAppError(422, "name", "VALIDATION_ERROR", "Nama kategori minimal 2 karakter.")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	existing, err := qtx.GetCategoryByID(ctx, id)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "CATEGORY_NOT_FOUND", "Kategori tidak ditemukan.")
		}
		return nil, err
	}
	isActive := existing.IsActive
	if in.IsActive != nil {
		isActive = *in.IsActive
	}
	slugVal := strings.TrimSpace(in.Slug)
	if slugVal == "" {
		if strings.TrimSpace(existing.Slug) != "" {
			slugVal = existing.Slug
		} else {
			slugVal = slugifyCategory(in.Name)
		}
	} else {
		slugVal = slugifyCategory(slugVal)
	}
	uniqueSlug, err := ensureUniqueCategorySlug(ctx, qtx, slugVal, &id)
	if err != nil {
		return nil, fmt.Errorf("ensure unique category slug on update: %w", err)
	}
	imageURL := strings.TrimSpace(in.ImageURL)
	if imageURL == "" {
		imageURL = existing.ImageUrl
	}
	c, err := qtx.UpdateCategory(ctx, sqlc.UpdateCategoryParams{
		ID: id, Name: in.Name, Slug: uniqueSlug,
		ImageUrl: imageURL, SortOrder: in.SortOrder, IsActive: isActive,
	})
	if err != nil {
		if uErr := mapPgUniqueErr(err, "slug", "DUPLICATE_SLUG", "Slug kategori sudah digunakan."); uErr != nil {
			return nil, uErr
		}
		return nil, fmt.Errorf("update category: %w", err)
	}
	if err := s.writeAuditLog(ctx, qtx, actor, "UPDATE_CATEGORY", "CMS", c.ID.String(), "Memperbarui kategori "+c.Name, existing, c, ""); err != nil {
		return nil, err
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &c, nil
}

func (s *AdminService) DeleteCategory(ctx context.Context, actor AdminActor, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	affected, err := qtx.DeleteCategory(ctx, id)
	if err != nil {
		return NewAppError(409, "", "CATEGORY_IN_USE", "Kategori masih digunakan oleh produk dan tidak dapat dihapus.")
	}
	if affected == 0 {
		return NewAppError(404, "", "CATEGORY_NOT_FOUND", "Kategori tidak ditemukan.")
	}
	_ = s.writeAuditLog(ctx, qtx, actor, "DELETE_CATEGORY", "CMS", id.String(), "Menghapus kategori.", nil, nil, "")
	return tx.Commit(ctx)
}

type SizeGuideInput struct {
	Name    string          `json:"name"`
	Columns json.RawMessage `json:"columns"`
	Rows    json.RawMessage `json:"rows"`
	Notes   string          `json:"notes"`
}

func (s *AdminService) CreateSizeGuide(ctx context.Context, actor AdminActor, in SizeGuideInput) (*SizeGuideDTO, error) {
	if strings.TrimSpace(in.Name) == "" {
		return nil, NewAppError(422, "name", "VALIDATION_ERROR", "Nama panduan ukuran wajib diisi.")
	}
	cols := in.Columns
	if len(cols) == 0 {
		cols = json.RawMessage(`[]`)
	}
	rows := in.Rows
	if len(rows) == 0 {
		rows = json.RawMessage(`[]`)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	sg, err := qtx.CreateSizeGuide(ctx, sqlc.CreateSizeGuideParams{
		Name: strings.TrimSpace(in.Name), ColumnsJson: cols, RowsJson: rows, Notes: strings.TrimSpace(in.Notes),
	})
	if err != nil {
		return nil, fmt.Errorf("create size guide: %w", err)
	}
	_ = s.writeAuditLog(ctx, qtx, actor, "CREATE_SIZE_GUIDE", "CMS", sg.ID.String(), "Menambah panduan ukuran "+sg.Name, nil, nil, "")
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &SizeGuideDTO{ID: sg.ID, Name: sg.Name, Columns: json.RawMessage(sg.ColumnsJson), Rows: json.RawMessage(sg.RowsJson), Notes: sg.Notes}, nil
}

func (s *AdminService) UpdateSizeGuide(ctx context.Context, actor AdminActor, id uuid.UUID, in SizeGuideInput) (*SizeGuideDTO, error) {
	cols := in.Columns
	if len(cols) == 0 {
		cols = json.RawMessage(`[]`)
	}
	rows := in.Rows
	if len(rows) == 0 {
		rows = json.RawMessage(`[]`)
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	sg, err := qtx.UpdateSizeGuide(ctx, sqlc.UpdateSizeGuideParams{
		ID: id, Name: strings.TrimSpace(in.Name), ColumnsJson: cols, RowsJson: rows, Notes: strings.TrimSpace(in.Notes),
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "SIZE_GUIDE_NOT_FOUND", "Panduan ukuran tidak ditemukan.")
		}
		return nil, fmt.Errorf("update size guide: %w", err)
	}
	_ = s.writeAuditLog(ctx, qtx, actor, "UPDATE_SIZE_GUIDE", "CMS", sg.ID.String(), "Memperbarui panduan ukuran "+sg.Name, nil, nil, "")
	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &SizeGuideDTO{ID: sg.ID, Name: sg.Name, Columns: json.RawMessage(sg.ColumnsJson), Rows: json.RawMessage(sg.RowsJson), Notes: sg.Notes}, nil
}

func (s *AdminService) DeleteSizeGuide(ctx context.Context, actor AdminActor, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	qtx := s.queries.WithTx(tx)
	affected, err := qtx.DeleteSizeGuide(ctx, id)
	if err != nil {
		return NewAppError(409, "", "SIZE_GUIDE_IN_USE", "Panduan ukuran masih dipakai oleh produk.")
	}
	if affected == 0 {
		return NewAppError(404, "", "SIZE_GUIDE_NOT_FOUND", "Panduan ukuran tidak ditemukan.")
	}
	_ = s.writeAuditLog(ctx, qtx, actor, "DELETE_SIZE_GUIDE", "CMS", id.String(), "Menghapus panduan ukuran.", nil, nil, "")
	return tx.Commit(ctx)
}
