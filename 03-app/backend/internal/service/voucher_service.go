package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/repository/sqlc"
)

type VoucherDTO struct {
	ID              uuid.UUID `json:"id"`
	Code            string    `json:"code"`
	Title           string    `json:"title"`
	Description     string    `json:"description"`
	DiscountType    string    `json:"discount_type"`
	DiscountValue   int64     `json:"discount_value"`
	MaxDiscount     *int64    `json:"max_discount"`
	MinOrderAmount  int64     `json:"min_order_amount"`
	TargetRole      string    `json:"target_role"`
	StartsAt        time.Time `json:"starts_at"`
	EndsAt          time.Time `json:"ends_at"`
	EligibleForRole bool      `json:"eligible_for_role"`
}

type VoucherValidationResult struct {
	Voucher        VoucherDTO `json:"voucher"`
	Subtotal       int64      `json:"subtotal"`
	DiscountAmount int64      `json:"discount_amount"`
}

type VoucherService struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
}

func NewVoucherService(pool *pgxpool.Pool) *VoucherService {
	return &VoucherService{
		pool:    pool,
		queries: sqlc.New(pool),
	}
}

func toVoucherDTO(v sqlc.Voucher, role string) VoucherDTO {
	var maxDisc *int64
	if v.MaxDiscount.Valid {
		val := v.MaxDiscount.Int64
		maxDisc = &val
	}
	eligible := v.TargetRole == "ALL_MEMBERS" || role == RoleMemberVIP
	return VoucherDTO{
		ID:              v.ID,
		Code:            strings.ToUpper(v.Code),
		Title:           v.Title,
		Description:     v.Description,
		DiscountType:    v.DiscountType,
		DiscountValue:   v.DiscountValue,
		MaxDiscount:     maxDisc,
		MinOrderAmount:  v.MinOrderAmount,
		TargetRole:      v.TargetRole,
		StartsAt:        v.StartsAt.UTC(),
		EndsAt:          v.EndsAt.UTC(),
		EligibleForRole: eligible,
	}
}

func computeVoucherDiscount(v sqlc.Voucher, subtotal int64) int64 {
	if subtotal <= 0 {
		return 0
	}
	var discount int64
	switch v.DiscountType {
	case "FIXED":
		discount = v.DiscountValue
	case "PERCENTAGE":
		discount = (subtotal * v.DiscountValue) / 100
		if v.MaxDiscount.Valid && v.MaxDiscount.Int64 > 0 && discount > v.MaxDiscount.Int64 {
			discount = v.MaxDiscount.Int64
		}
	}
	if discount > subtotal {
		discount = subtotal
	}
	if discount < 0 {
		discount = 0
	}
	return discount
}

func validateVoucherAgainstSubtotal(ctx context.Context, q *sqlc.Queries, code, role string, subtotal int64, now time.Time, forUpdate bool) (sqlc.Voucher, int64, error) {
	cleanCode := strings.ToUpper(strings.TrimSpace(code))
	if cleanCode == "" {
		return sqlc.Voucher{}, 0, NewAppError(422, "voucher_code", "VALIDATION_ERROR", "Kode voucher wajib diisi.")
	}

	var v sqlc.Voucher
	var err error
	if forUpdate {
		v, err = q.GetVoucherByCodeForUpdate(ctx, cleanCode)
	} else {
		v, err = q.GetVoucherByCode(ctx, cleanCode)
	}
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return sqlc.Voucher{}, 0, NewAppError(404, "voucher_code", "VOUCHER_NOT_FOUND", "Kode voucher tidak ditemukan.")
		}
		return sqlc.Voucher{}, 0, fmt.Errorf("get voucher: %w", err)
	}

	if !v.IsActive {
		return sqlc.Voucher{}, 0, NewAppError(409, "voucher_code", "VOUCHER_INACTIVE", "Voucher ini sudah tidak aktif.")
	}
	if now.Before(v.StartsAt.UTC()) {
		return sqlc.Voucher{}, 0, NewAppError(409, "voucher_code", "VOUCHER_NOT_STARTED", "Masa berlaku voucher belum dimulai.")
	}
	if now.After(v.EndsAt.UTC()) {
		return sqlc.Voucher{}, 0, NewAppError(409, "voucher_code", "VOUCHER_EXPIRED", "Masa berlaku voucher telah berakhir.")
	}
	if v.TargetRole == "VIP_ONLY" && role != RoleMemberVIP {
		return sqlc.Voucher{}, 0, NewAppError(403, "voucher_code", "VOUCHER_VIP_ONLY", "Voucher ini khusus untuk Member VIP.")
	}
	if subtotal < v.MinOrderAmount {
		return sqlc.Voucher{}, 0, NewAppError(409, "voucher_code", "VOUCHER_MIN_ORDER_NOT_MET", fmt.Sprintf("Minimal belanja Rp %d untuk memakai voucher %s.", v.MinOrderAmount, cleanCode))
	}

	return v, computeVoucherDiscount(v, subtotal), nil
}

func (s *VoucherService) ListActiveVouchers(ctx context.Context, role string) ([]VoucherDTO, error) {
	now := time.Now().UTC()
	rows, err := s.queries.ListActiveVouchers(ctx, now)
	if err != nil {
		return nil, fmt.Errorf("list active vouchers: %w", err)
	}
	eff := effectiveRole(role)
	out := make([]VoucherDTO, 0, len(rows))
	for _, v := range rows {
		out = append(out, toVoucherDTO(v, eff))
	}
	return out, nil
}

func (s *VoucherService) ValidateVoucher(ctx context.Context, userID uuid.UUID, role, code string, explicitSubtotal *int64) (*VoucherValidationResult, error) {
	now := time.Now().UTC()

	var subtotal int64
	if explicitSubtotal != nil && *explicitSubtotal > 0 {
		subtotal = *explicitSubtotal
	} else {
		cart, err := s.queries.GetCartByUserID(ctx, userID)
		if err == nil {
			items, lErr := s.queries.ListCartItemsDetailed(ctx, cart.ID)
			if lErr == nil {
				for _, it := range items {
					subtotal += tierPrice(role, it.PriceRegular, it.PriceVip) * int64(it.Qty)
				}
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return nil, fmt.Errorf("get cart for voucher validation: %w", err)
		}
	}

	v, discount, err := validateVoucherAgainstSubtotal(ctx, s.queries, code, role, subtotal, now, false)
	if err != nil {
		return nil, err
	}

	return &VoucherValidationResult{
		Voucher:        toVoucherDTO(v, role),
		Subtotal:       subtotal,
		DiscountAmount: discount,
	}, nil
}
