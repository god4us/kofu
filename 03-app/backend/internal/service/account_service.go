package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/platform/security"
	"kofu-backend/internal/repository/sqlc"
)

const defaultVipThreshold int64 = 2_500_000

type ProfileDTO struct {
	ID                 uuid.UUID `json:"id"`
	FullName           string    `json:"full_name"`
	Username           string    `json:"username"`
	WaNumber           string    `json:"wa_number"`
	Role               string    `json:"role"`
	WaPromoOptIn       bool      `json:"wa_promo_opt_in"`
	LifetimeSpend      int64     `json:"lifetime_spend"`
	VipThresholdAmount int64     `json:"vip_threshold_amount"`
	VipProgressPercent int       `json:"vip_progress_percent"`
	AvatarURL          *string   `json:"avatar_url"`
}

type UpdateProfileInput struct {
	FullName     string `json:"full_name"`
	WaPromoOptIn *bool  `json:"wa_promo_opt_in"`
}

type ChangePasswordInput struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

type AddressInput struct {
	Label         string `json:"label"`
	RecipientName string `json:"recipient_name"`
	Phone         string `json:"phone"`
	ProvinceID    string `json:"province_id"`
	ProvinceName  string `json:"province_name"`
	CityID        string `json:"city_id"`
	CityName      string `json:"city_name"`
	DistrictID    string `json:"district_id"`
	DistrictName  string `json:"district_name"`
	PostalCode    string `json:"postal_code"`
	AddressDetail string `json:"address_detail"`
	IsDefault     bool   `json:"is_default"`
}

type AddressDTO struct {
	ID            uuid.UUID `json:"id"`
	UserID        uuid.UUID `json:"user_id"`
	Label         string    `json:"label"`
	RecipientName string    `json:"recipient_name"`
	Phone         string    `json:"phone"`
	ProvinceID    string    `json:"province_id"`
	ProvinceName  string    `json:"province_name"`
	CityID        string    `json:"city_id"`
	CityName      string    `json:"city_name"`
	DistrictID    string    `json:"district_id"`
	DistrictName  string    `json:"district_name"`
	PostalCode    string    `json:"postal_code"`
	AddressDetail string    `json:"address_detail"`
	IsDefault     bool      `json:"is_default"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type AccountService struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
}

func NewAccountService(pool *pgxpool.Pool) *AccountService {
	return &AccountService{
		pool:    pool,
		queries: sqlc.New(pool),
	}
}

func (s *AccountService) getVipThreshold(ctx context.Context) int64 {
	setting, err := s.queries.GetAppSetting(ctx, "vip_threshold_amount")
	if err != nil {
		return defaultVipThreshold
	}
	var num int64
	if err := json.Unmarshal(setting.ValueJson, &num); err == nil && num > 0 {
		return num
	}
	var str string
	if err := json.Unmarshal(setting.ValueJson, &str); err == nil {
		if parsed, err := strconv.ParseInt(strings.TrimSpace(str), 10, 64); err == nil && parsed > 0 {
			return parsed
		}
	}
	return defaultVipThreshold
}

func toProfileDTO(u sqlc.User, threshold int64) ProfileDTO {
	var avatar *string
	if u.AvatarUrl.Valid {
		val := u.AvatarUrl.String
		avatar = &val
	}
	pct := 0
	if threshold > 0 {
		pct = int((u.LifetimeSpend * 100) / threshold)
		if pct > 100 {
			pct = 100
		}
	}
	if u.Role == "MEMBER_VIP" {
		pct = 100
	}
	return ProfileDTO{
		ID:                 u.ID,
		FullName:           u.FullName,
		Username:           u.Username,
		WaNumber:           u.WaNumber,
		Role:               u.Role,
		WaPromoOptIn:       u.WaPromoOptIn,
		LifetimeSpend:      u.LifetimeSpend,
		VipThresholdAmount: threshold,
		VipProgressPercent: pct,
		AvatarURL:          avatar,
	}
}

func toAddressDTO(a sqlc.UserAddress) AddressDTO {
	return AddressDTO{
		ID:            a.ID,
		UserID:        a.UserID,
		Label:         a.Label,
		RecipientName: a.RecipientName,
		Phone:         a.Phone,
		ProvinceID:    a.ProvinceID,
		ProvinceName:  a.ProvinceName,
		CityID:        a.CityID,
		CityName:      a.CityName,
		DistrictID:    a.DistrictID,
		DistrictName:  a.DistrictName,
		PostalCode:    a.PostalCode,
		AddressDetail: a.AddressDetail,
		IsDefault:     a.IsDefault,
		CreatedAt:     a.CreatedAt,
		UpdatedAt:     a.UpdatedAt,
	}
}

func (s *AccountService) GetProfile(ctx context.Context, userID uuid.UUID) (*ProfileDTO, error) {
	user, err := s.queries.GetUserByID(ctx, userID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "USER_NOT_FOUND", "Akun tidak ditemukan.")
		}
		return nil, fmt.Errorf("get profile: %w", err)
	}
	threshold := s.getVipThreshold(ctx)
	dto := toProfileDTO(user, threshold)
	return &dto, nil
}

func (s *AccountService) UpdateProfile(ctx context.Context, userID uuid.UUID, in UpdateProfileInput) (*ProfileDTO, error) {
	fullName := strings.TrimSpace(in.FullName)
	if len(fullName) < 2 || len(fullName) > 120 {
		return nil, NewAppError(422, "full_name", "VALIDATION_ERROR", "Nama lengkap harus 2–120 karakter.")
	}

	existing, err := s.queries.GetUserByID(ctx, userID)
	if err != nil {
		return nil, NewAppError(404, "", "USER_NOT_FOUND", "Akun tidak ditemukan.")
	}
	optIn := existing.WaPromoOptIn
	if in.WaPromoOptIn != nil {
		optIn = *in.WaPromoOptIn
	}

	updated, err := s.queries.UpdateUserProfile(ctx, sqlc.UpdateUserProfileParams{
		ID:           userID,
		FullName:     fullName,
		WaPromoOptIn: optIn,
	})
	if err != nil {
		return nil, fmt.Errorf("update profile: %w", err)
	}
	dto := toProfileDTO(updated, s.getVipThreshold(ctx))
	return &dto, nil
}

func (s *AccountService) ChangePassword(ctx context.Context, userID uuid.UUID, in ChangePasswordInput) error {
	if in.CurrentPassword == "" {
		return NewAppError(422, "current_password", "VALIDATION_ERROR", "Password saat ini wajib diisi.")
	}
	if !security.IsStrongPassword(in.NewPassword) {
		return NewAppError(422, "new_password", "VALIDATION_ERROR", "Password baru minimal 8 karakter dengan kombinasi huruf dan angka.")
	}
	if in.CurrentPassword == in.NewPassword {
		return NewAppError(422, "new_password", "PASSWORD_UNCHANGED", "Password baru tidak boleh sama dengan password saat ini.")
	}

	user, err := s.queries.GetUserByID(ctx, userID)
	if err != nil {
		return NewAppError(404, "", "USER_NOT_FOUND", "Akun tidak ditemukan.")
	}
	if !security.VerifyPassword(user.PasswordHash, in.CurrentPassword) {
		return NewAppError(422, "current_password", "INVALID_CURRENT_PASSWORD", "Password saat ini tidak sesuai.")
	}

	newHash, err := security.HashPassword(in.NewPassword)
	if err != nil {
		return fmt.Errorf("change password hash: %w", err)
	}
	if err := s.queries.UpdateUserPassword(ctx, sqlc.UpdateUserPasswordParams{
		ID:           userID,
		PasswordHash: newHash,
	}); err != nil {
		return fmt.Errorf("change password update: %w", err)
	}
	return nil
}

func validateAddressInput(in AddressInput) (AddressInput, error) {
	in.Label = strings.TrimSpace(in.Label)
	in.RecipientName = strings.TrimSpace(in.RecipientName)
	in.Phone = security.NormalizeWaNumber(in.Phone)
	in.ProvinceID = strings.TrimSpace(in.ProvinceID)
	in.ProvinceName = strings.TrimSpace(in.ProvinceName)
	in.CityID = strings.TrimSpace(in.CityID)
	in.CityName = strings.TrimSpace(in.CityName)
	in.DistrictID = strings.TrimSpace(in.DistrictID)
	in.DistrictName = strings.TrimSpace(in.DistrictName)
	in.PostalCode = strings.TrimSpace(in.PostalCode)
	in.AddressDetail = strings.TrimSpace(in.AddressDetail)

	if len(in.Label) < 2 || len(in.Label) > 50 {
		return in, NewAppError(422, "label", "VALIDATION_ERROR", "Label alamat harus 2–50 karakter.")
	}
	if len(in.RecipientName) < 2 || len(in.RecipientName) > 120 {
		return in, NewAppError(422, "recipient_name", "VALIDATION_ERROR", "Nama penerima harus 2–120 karakter.")
	}
	if !security.IsValidWaNumber(in.Phone) {
		return in, NewAppError(422, "phone", "VALIDATION_ERROR", "Nomor HP penerima tidak valid.")
	}
	if in.DistrictID == "" || in.CityName == "" || in.ProvinceName == "" || len(in.PostalCode) < 5 {
		return in, NewAppError(422, "district_id", "VALIDATION_ERROR", "Kecamatan, kota, provinsi, dan kode pos wajib diisi.")
	}
	if len(in.AddressDetail) < 8 || len(in.AddressDetail) > 300 {
		return in, NewAppError(422, "address_detail", "VALIDATION_ERROR", "Detail alamat harus 8–300 karakter.")
	}
	return in, nil
}

func (s *AccountService) ListAddresses(ctx context.Context, userID uuid.UUID) ([]AddressDTO, error) {
	rows, err := s.queries.ListUserAddresses(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("list addresses: %w", err)
	}
	out := make([]AddressDTO, 0, len(rows))
	for _, r := range rows {
		out = append(out, toAddressDTO(r))
	}
	return out, nil
}

func (s *AccountService) CreateAddress(ctx context.Context, userID uuid.UUID, raw AddressInput) (*AddressDTO, error) {
	in, err := validateAddressInput(raw)
	if err != nil {
		return nil, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("create address begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	count, err := qtx.CountUserAddresses(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("create address count: %w", err)
	}

	makeDefault := in.IsDefault || count == 0
	if makeDefault {
		if err := qtx.UnsetUserDefaultAddress(ctx, userID); err != nil {
			return nil, fmt.Errorf("create address unset default: %w", err)
		}
	}

	created, err := qtx.CreateUserAddress(ctx, sqlc.CreateUserAddressParams{
		UserID:        userID,
		Label:         in.Label,
		RecipientName: in.RecipientName,
		Phone:         in.Phone,
		ProvinceID:    in.ProvinceID,
		ProvinceName:  in.ProvinceName,
		CityID:        in.CityID,
		CityName:      in.CityName,
		DistrictID:    in.DistrictID,
		DistrictName:  in.DistrictName,
		PostalCode:    in.PostalCode,
		AddressDetail: in.AddressDetail,
		IsDefault:     makeDefault,
	})
	if err != nil {
		return nil, fmt.Errorf("create address insert: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("create address commit: %w", err)
	}

	dto := toAddressDTO(created)
	return &dto, nil
}

func (s *AccountService) UpdateAddress(ctx context.Context, userID, addressID uuid.UUID, raw AddressInput) (*AddressDTO, error) {
	in, err := validateAddressInput(raw)
	if err != nil {
		return nil, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("update address begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	if _, err := qtx.GetUserAddressByID(ctx, sqlc.GetUserAddressByIDParams{
		ID:     addressID,
		UserID: userID,
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "", "ADDRESS_NOT_FOUND", "Alamat tidak ditemukan.")
		}
		return nil, fmt.Errorf("update address get: %w", err)
	}

	if in.IsDefault {
		if err := qtx.UnsetUserDefaultAddress(ctx, userID); err != nil {
			return nil, fmt.Errorf("update address unset default: %w", err)
		}
	}

	updated, err := qtx.UpdateUserAddress(ctx, sqlc.UpdateUserAddressParams{
		ID:            addressID,
		UserID:        userID,
		Label:         in.Label,
		RecipientName: in.RecipientName,
		Phone:         in.Phone,
		ProvinceID:    in.ProvinceID,
		ProvinceName:  in.ProvinceName,
		CityID:        in.CityID,
		CityName:      in.CityName,
		DistrictID:    in.DistrictID,
		DistrictName:  in.DistrictName,
		PostalCode:    in.PostalCode,
		AddressDetail: in.AddressDetail,
		IsDefault:     in.IsDefault,
	})
	if err != nil {
		return nil, fmt.Errorf("update address exec: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("update address commit: %w", err)
	}

	dto := toAddressDTO(updated)
	return &dto, nil
}

func (s *AccountService) DeleteAddress(ctx context.Context, userID, addressID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("delete address begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	existing, err := qtx.GetUserAddressByID(ctx, sqlc.GetUserAddressByIDParams{
		ID:     addressID,
		UserID: userID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return NewAppError(404, "", "ADDRESS_NOT_FOUND", "Alamat tidak ditemukan.")
		}
		return fmt.Errorf("delete address get: %w", err)
	}

	rows, err := qtx.DeleteUserAddress(ctx, sqlc.DeleteUserAddressParams{
		ID:     addressID,
		UserID: userID,
	})
	if err != nil {
		return fmt.Errorf("delete address exec: %w", err)
	}
	if rows == 0 {
		return NewAppError(404, "", "ADDRESS_NOT_FOUND", "Alamat tidak ditemukan.")
	}

	if existing.IsDefault {
		if err := qtx.PromoteFirstAddressToDefault(ctx, userID); err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("delete address promote default: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("delete address commit: %w", err)
	}
	return nil
}
