package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/integration/whatsapp"
	"kofu-backend/internal/platform/security"
	"kofu-backend/internal/repository/sqlc"
)

const (
	OtpTTL              = 5 * time.Minute
	OtpResendCooldown   = 60 * time.Second
	OtpMaxAttempts      = 5
	MockOtpFixedCode    = "123456"
	OtpPurposeRegister  = "REGISTER"
	OtpPurposeResetPass = "RESET_PASSWORD"
)

type AppError struct {
	Status  int
	Field   string
	Code    string
	Message string
}

func (e *AppError) Error() string {
	return e.Message
}

func NewAppError(status int, field, code, message string) *AppError {
	return &AppError{Status: status, Field: field, Code: code, Message: message}
}

type SessionUserDTO struct {
	ID            uuid.UUID `json:"id"`
	FullName      string    `json:"full_name"`
	Username      string    `json:"username"`
	WaNumber      string    `json:"wa_number"`
	Role          string    `json:"role"`
	Status        string    `json:"status"`
	WaPromoOptIn  bool      `json:"wa_promo_opt_in"`
	LifetimeSpend int64     `json:"lifetime_spend"`
	AvatarURL     *string   `json:"avatar_url"`
}

type AuthTokensResult struct {
	AccessToken      string         `json:"access_token"`
	AccessExpiresAt  time.Time      `json:"access_expires_at"`
	RefreshToken     string         `json:"-"`
	RefreshExpiresAt time.Time      `json:"-"`
	User             SessionUserDTO `json:"user"`
}

type RegisterInput struct {
	FullName     string `json:"full_name"`
	Username     string `json:"username"`
	WaNumber     string `json:"wa_number"`
	Password     string `json:"password"`
	WaPromoOptIn *bool  `json:"wa_promo_opt_in"`
}

type RegisterResult struct {
	UserID         uuid.UUID `json:"user_id"`
	WaNumber       string    `json:"wa_number"`
	WaNumberMasked string    `json:"wa_number_masked"`
	ExpiresInSec   int       `json:"expires_in_seconds"`
	CooldownSec    int       `json:"resend_cooldown_seconds"`
}

type VerifyWaOtpInput struct {
	WaNumber   string `json:"wa_number"`
	OtpCode    string `json:"otp_code"`
	DeviceInfo string `json:"-"`
}

type ResendOtpInput struct {
	WaNumber string `json:"wa_number"`
	Purpose  string `json:"purpose"`
}

type LoginInput struct {
	Identifier string `json:"identifier"`
	Password   string `json:"password"`
	DeviceInfo string `json:"-"`
}

type ForgotPasswordInput struct {
	Identifier string `json:"identifier"`
}

type ResetPasswordInput struct {
	WaNumber    string `json:"wa_number"`
	OtpCode     string `json:"otp_code"`
	NewPassword string `json:"new_password"`
}

type AuthService struct {
	pool       *pgxpool.Pool
	queries    *sqlc.Queries
	jwtMgr     *security.JWTManager
	waAdapter  whatsapp.WhatsAppAdapter
	refreshTTL time.Duration
	isProd     bool
}

func NewAuthService(
	pool *pgxpool.Pool,
	jwtMgr *security.JWTManager,
	waAdapter whatsapp.WhatsAppAdapter,
	refreshTTL time.Duration,
	isProd bool,
) *AuthService {
	return &AuthService{
		pool:       pool,
		queries:    sqlc.New(pool),
		jwtMgr:     jwtMgr,
		waAdapter:  waAdapter,
		refreshTTL: refreshTTL,
		isProd:     isProd,
	}
}

func mapUserDTO(u sqlc.User) SessionUserDTO {
	var avatar *string
	if u.AvatarUrl.Valid {
		val := u.AvatarUrl.String
		avatar = &val
	}
	return SessionUserDTO{
		ID:            u.ID,
		FullName:      u.FullName,
		Username:      u.Username,
		WaNumber:      u.WaNumber,
		Role:          u.Role,
		Status:        u.Status,
		WaPromoOptIn:  u.WaPromoOptIn,
		LifetimeSpend: u.LifetimeSpend,
		AvatarURL:     avatar,
	}
}

func (s *AuthService) pickOtpCode() (string, error) {
	if s.waAdapter.IsMockMode() && !s.isProd {
		return MockOtpFixedCode, nil
	}
	return security.GenerateSixDigitOtp()
}

func (s *AuthService) Register(ctx context.Context, in RegisterInput) (*RegisterResult, error) {
	fullName := strings.TrimSpace(in.FullName)
	username := strings.ToLower(strings.TrimSpace(in.Username))
	waNorm := security.NormalizeWaNumber(in.WaNumber)

	if len(fullName) < 2 || len(fullName) > 120 {
		return nil, NewAppError(422, "full_name", "VALIDATION_ERROR", "Nama lengkap harus 2–120 karakter.")
	}
	if !security.IsValidUsername(username) {
		return nil, NewAppError(422, "username", "VALIDATION_ERROR", "Username harus 4–30 karakter huruf kecil, angka, atau garis bawah.")
	}
	if !security.IsValidWaNumber(waNorm) {
		return nil, NewAppError(422, "wa_number", "VALIDATION_ERROR", "Nomor WhatsApp Indonesia tidak valid.")
	}
	if !security.IsStrongPassword(in.Password) {
		return nil, NewAppError(422, "password", "VALIDATION_ERROR", "Password minimal 8 karakter dengan kombinasi huruf dan angka.")
	}

	optIn := true
	if in.WaPromoOptIn != nil {
		optIn = *in.WaPromoOptIn
	}

	pwdHash, err := security.HashPassword(in.Password)
	if err != nil {
		return nil, fmt.Errorf("register hash password: %w", err)
	}

	otpCode, err := s.pickOtpCode()
	if err != nil {
		return nil, fmt.Errorf("register pick otp: %w", err)
	}
	otpHash := security.HashSHA256(otpCode)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("register begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	user, err := qtx.CreateUser(ctx, sqlc.CreateUserParams{
		FullName:      fullName,
		Username:      username,
		WaNumber:      waNorm,
		PasswordHash:  pwdHash,
		Role:          "MEMBER",
		Status:        "PENDING_WA_VERIFICATION",
		WaPromoOptIn:  optIn,
		LifetimeSpend: 0,
	})
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			if strings.Contains(pgErr.ConstraintName, "username") {
				return nil, NewAppError(409, "username", "USERNAME_TAKEN", "Username sudah digunakan akun lain.")
			}
			return nil, NewAppError(409, "wa_number", "WA_NUMBER_TAKEN", "Nomor WhatsApp sudah terdaftar.")
		}
		return nil, fmt.Errorf("register create user: %w", err)
	}

	_, err = qtx.CreateWaOtp(ctx, sqlc.CreateWaOtpParams{
		UserID:    user.ID,
		WaNumber:  waNorm,
		Purpose:   OtpPurposeRegister,
		OtpHash:   otpHash,
		ExpiresAt: time.Now().UTC().Add(OtpTTL),
	})
	if err != nil {
		return nil, fmt.Errorf("register create otp: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("register commit tx: %w", err)
	}

	if err := s.waAdapter.SendOTP(ctx, waNorm, OtpPurposeRegister, otpCode); err != nil {
		return nil, NewAppError(502, "", "WA_GATEWAY_UNAVAILABLE", "Gagal mengirim OTP ke WhatsApp. Silakan coba kirim ulang.")
	}

	return &RegisterResult{
		UserID:         user.ID,
		WaNumber:       waNorm,
		WaNumberMasked: security.MaskWaNumber(waNorm),
		ExpiresInSec:   int(OtpTTL.Seconds()),
		CooldownSec:    int(OtpResendCooldown.Seconds()),
	}, nil
}

func (s *AuthService) issueTokens(ctx context.Context, user sqlc.User, deviceInfo string) (*AuthTokensResult, error) {
	accessToken, accessExp, err := s.jwtMgr.SignAccessToken(user.ID, user.Role, user.Username)
	if err != nil {
		return nil, fmt.Errorf("issue access token: %w", err)
	}
	refreshRaw, err := security.GenerateOpaqueToken()
	if err != nil {
		return nil, fmt.Errorf("issue refresh token: %w", err)
	}
	refreshExp := time.Now().UTC().Add(s.refreshTTL)

	_, err = s.queries.CreateRefreshToken(ctx, sqlc.CreateRefreshTokenParams{
		UserID:     user.ID,
		TokenHash:  security.HashSHA256(refreshRaw),
		DeviceInfo: deviceInfo,
		ExpiresAt:  refreshExp,
	})
	if err != nil {
		return nil, fmt.Errorf("store refresh token: %w", err)
	}

	return &AuthTokensResult{
		AccessToken:      accessToken,
		AccessExpiresAt:  accessExp,
		RefreshToken:     refreshRaw,
		RefreshExpiresAt: refreshExp,
		User:             mapUserDTO(user),
	}, nil
}

func (s *AuthService) VerifyWaOtp(ctx context.Context, in VerifyWaOtpInput) (*AuthTokensResult, error) {
	waNorm := security.NormalizeWaNumber(in.WaNumber)
	code := strings.TrimSpace(in.OtpCode)
	if !security.IsValidWaNumber(waNorm) {
		return nil, NewAppError(422, "wa_number", "VALIDATION_ERROR", "Nomor WhatsApp tidak valid.")
	}
	if !security.IsValidOtpCode(code) {
		return nil, NewAppError(422, "otp_code", "VALIDATION_ERROR", "Kode OTP harus terdiri dari 6 digit angka.")
	}

	otp, err := s.queries.GetLatestWaOtp(ctx, sqlc.GetLatestWaOtpParams{
		WaNumber: waNorm,
		Purpose:  OtpPurposeRegister,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(422, "otp_code", "OTP_NOT_FOUND", "Kode OTP tidak ditemukan. Silakan kirim ulang kode.")
		}
		return nil, fmt.Errorf("verify otp lookup: %w", err)
	}

	if otp.ConsumedAt != nil {
		return nil, NewAppError(422, "otp_code", "OTP_ALREADY_USED", "Kode OTP sudah digunakan. Silakan kirim ulang kode baru.")
	}
	if time.Now().UTC().After(otp.ExpiresAt) {
		return nil, NewAppError(422, "otp_code", "OTP_EXPIRED", "Kode OTP sudah kedaluwarsa. Silakan kirim ulang kode baru.")
	}
	if otp.Attempts >= OtpMaxAttempts {
		return nil, NewAppError(429, "otp_code", "OTP_MAX_ATTEMPTS", "Terlalu banyak percobaan salah. Silakan minta kode OTP baru.")
	}

	if !security.ConstantTimeEqual(otp.OtpHash, security.HashSHA256(code)) {
		_, _ = s.queries.IncrementWaOtpAttempts(ctx, otp.ID)
		return nil, NewAppError(422, "otp_code", "OTP_INVALID", "Kode OTP tidak sesuai.")
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("verify otp begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	if err := qtx.ConsumeWaOtp(ctx, otp.ID); err != nil {
		return nil, fmt.Errorf("verify otp consume: %w", err)
	}
	activated, err := qtx.ActivateUser(ctx, otp.UserID)
	if err != nil {
		return nil, fmt.Errorf("verify otp activate user: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("verify otp commit: %w", err)
	}

	return s.issueTokens(ctx, activated, in.DeviceInfo)
}

func (s *AuthService) ResendOtp(ctx context.Context, in ResendOtpInput) (*RegisterResult, error) {
	waNorm := security.NormalizeWaNumber(in.WaNumber)
	purpose := strings.ToUpper(strings.TrimSpace(in.Purpose))
	if purpose == "REGISTER_VERIFY" {
		purpose = OtpPurposeRegister
	}
	if !security.IsValidWaNumber(waNorm) {
		return nil, NewAppError(422, "wa_number", "VALIDATION_ERROR", "Nomor WhatsApp tidak valid.")
	}
	if purpose != OtpPurposeRegister && purpose != OtpPurposeResetPass {
		return nil, NewAppError(422, "purpose", "VALIDATION_ERROR", "Tujuan OTP tidak valid.")
	}

	user, err := s.queries.GetUserByWaNumber(ctx, waNorm)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "wa_number", "USER_NOT_FOUND", "Akun dengan nomor WhatsApp tersebut tidak ditemukan.")
		}
		return nil, fmt.Errorf("resend otp user lookup: %w", err)
	}

	latest, err := s.queries.GetLatestWaOtp(ctx, sqlc.GetLatestWaOtpParams{
		WaNumber: waNorm,
		Purpose:  purpose,
	})
	if err == nil {
		elapsed := time.Since(latest.CreatedAt)
		if elapsed < OtpResendCooldown {
			waitSec := int((OtpResendCooldown - elapsed).Seconds()) + 1
			return nil, NewAppError(429, "", "OTP_COOLDOWN", fmt.Sprintf("Tunggu %d detik sebelum meminta kode OTP baru.", waitSec))
		}
	}

	otpCode, err := s.pickOtpCode()
	if err != nil {
		return nil, fmt.Errorf("resend otp generate: %w", err)
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, fmt.Errorf("resend otp begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	_ = qtx.InvalidateOpenWaOtps(ctx, sqlc.InvalidateOpenWaOtpsParams{
		WaNumber: waNorm,
		Purpose:  purpose,
	})
	_, err = qtx.CreateWaOtp(ctx, sqlc.CreateWaOtpParams{
		UserID:    user.ID,
		WaNumber:  waNorm,
		Purpose:   purpose,
		OtpHash:   security.HashSHA256(otpCode),
		ExpiresAt: time.Now().UTC().Add(OtpTTL),
	})
	if err != nil {
		return nil, fmt.Errorf("resend otp create: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("resend otp commit: %w", err)
	}

	if err := s.waAdapter.SendOTP(ctx, waNorm, purpose, otpCode); err != nil {
		return nil, NewAppError(502, "", "WA_GATEWAY_UNAVAILABLE", "Gagal mengirim OTP ke WhatsApp. Silakan coba beberapa saat lagi.")
	}

	return &RegisterResult{
		UserID:         user.ID,
		WaNumber:       waNorm,
		WaNumberMasked: security.MaskWaNumber(waNorm),
		ExpiresInSec:   int(OtpTTL.Seconds()),
		CooldownSec:    int(OtpResendCooldown.Seconds()),
	}, nil
}

func (s *AuthService) findUserByIdentifier(ctx context.Context, identifier string) (sqlc.User, error) {
	trimmed := strings.TrimSpace(identifier)
	if strings.HasPrefix(trimmed, "0") || strings.HasPrefix(trimmed, "62") || strings.HasPrefix(trimmed, "+62") || strings.HasPrefix(trimmed, "8") {
		waNorm := security.NormalizeWaNumber(trimmed)
		if security.IsValidWaNumber(waNorm) {
			if u, err := s.queries.GetUserByWaNumber(ctx, waNorm); err == nil {
				return u, nil
			}
		}
	}
	return s.queries.GetUserByUsername(ctx, trimmed)
}

func (s *AuthService) Login(ctx context.Context, in LoginInput) (*AuthTokensResult, error) {
	identifier := strings.TrimSpace(in.Identifier)
	if len(identifier) < 3 {
		return nil, NewAppError(422, "identifier", "VALIDATION_ERROR", "Masukkan username atau nomor WhatsApp Anda.")
	}
	if in.Password == "" {
		return nil, NewAppError(422, "password", "VALIDATION_ERROR", "Password wajib diisi.")
	}

	user, err := s.findUserByIdentifier(ctx, identifier)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(401, "", "INVALID_CREDENTIALS", "Username/nomor WhatsApp atau password tidak sesuai.")
		}
		return nil, fmt.Errorf("login lookup user: %w", err)
	}

	if !security.VerifyPassword(user.PasswordHash, in.Password) {
		return nil, NewAppError(401, "", "INVALID_CREDENTIALS", "Username/nomor WhatsApp atau password tidak sesuai.")
	}

	if user.Status == "PENDING_WA_VERIFICATION" {
		return nil, NewAppError(403, "", "WA_VERIFICATION_REQUIRED", "Akun Anda belum diverifikasi WhatsApp. Masukkan kode OTP terlebih dahulu.")
	}
	if user.Status == "SUSPENDED" {
		return nil, NewAppError(403, "", "ACCOUNT_SUSPENDED", "Akun Anda sedang ditangguhkan. Hubungi Admin Kofu.")
	}

	return s.issueTokens(ctx, user, in.DeviceInfo)
}

func (s *AuthService) ForgotPassword(ctx context.Context, in ForgotPasswordInput) (*RegisterResult, error) {
	identifier := strings.TrimSpace(in.Identifier)
	if len(identifier) < 3 {
		return nil, NewAppError(422, "identifier", "VALIDATION_ERROR", "Masukkan username atau nomor WhatsApp terdaftar.")
	}

	user, err := s.findUserByIdentifier(ctx, identifier)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "identifier", "USER_NOT_FOUND", "Akun tidak ditemukan. Periksa kembali username atau nomor WhatsApp Anda.")
		}
		return nil, fmt.Errorf("forgot password lookup: %w", err)
	}

	return s.ResendOtp(ctx, ResendOtpInput{
		WaNumber: user.WaNumber,
		Purpose:  OtpPurposeResetPass,
	})
}

func (s *AuthService) ResetPassword(ctx context.Context, in ResetPasswordInput) error {
	waNorm := security.NormalizeWaNumber(in.WaNumber)
	code := strings.TrimSpace(in.OtpCode)
	if !security.IsValidWaNumber(waNorm) {
		return NewAppError(422, "wa_number", "VALIDATION_ERROR", "Nomor WhatsApp tidak valid.")
	}
	if !security.IsValidOtpCode(code) {
		return NewAppError(422, "otp_code", "VALIDATION_ERROR", "Kode OTP harus 6 digit angka.")
	}
	if !security.IsStrongPassword(in.NewPassword) {
		return NewAppError(422, "new_password", "VALIDATION_ERROR", "Password baru minimal 8 karakter dengan kombinasi huruf dan angka.")
	}

	otp, err := s.queries.GetLatestWaOtp(ctx, sqlc.GetLatestWaOtpParams{
		WaNumber: waNorm,
		Purpose:  OtpPurposeResetPass,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return NewAppError(422, "otp_code", "OTP_NOT_FOUND", "Kode OTP tidak ditemukan. Minta kode baru terlebih dahulu.")
		}
		return fmt.Errorf("reset password lookup otp: %w", err)
	}
	if otp.ConsumedAt != nil || time.Now().UTC().After(otp.ExpiresAt) {
		return NewAppError(422, "otp_code", "OTP_EXPIRED", "Kode OTP sudah tidak berlaku. Silakan minta kode baru.")
	}
	if otp.Attempts >= OtpMaxAttempts {
		return NewAppError(429, "otp_code", "OTP_MAX_ATTEMPTS", "Terlalu banyak percobaan salah. Minta kode OTP baru.")
	}
	if !security.ConstantTimeEqual(otp.OtpHash, security.HashSHA256(code)) {
		_, _ = s.queries.IncrementWaOtpAttempts(ctx, otp.ID)
		return NewAppError(422, "otp_code", "OTP_INVALID", "Kode OTP tidak sesuai.")
	}

	newHash, err := security.HashPassword(in.NewPassword)
	if err != nil {
		return fmt.Errorf("reset password hash: %w", err)
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("reset password begin tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	qtx := s.queries.WithTx(tx)
	if err := qtx.ConsumeWaOtp(ctx, otp.ID); err != nil {
		return fmt.Errorf("reset password consume otp: %w", err)
	}
	if err := qtx.UpdateUserPassword(ctx, sqlc.UpdateUserPasswordParams{
		ID:           otp.UserID,
		PasswordHash: newHash,
	}); err != nil {
		return fmt.Errorf("reset password update user: %w", err)
	}
	if err := qtx.RevokeAllUserRefreshTokens(ctx, otp.UserID); err != nil {
		return fmt.Errorf("reset password revoke sessions: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("reset password commit: %w", err)
	}
	return nil
}

func (s *AuthService) Refresh(ctx context.Context, rawRefreshToken, deviceInfo string) (*AuthTokensResult, error) {
	if strings.TrimSpace(rawRefreshToken) == "" {
		return nil, NewAppError(401, "", "REFRESH_TOKEN_MISSING", "Sesi login tidak ditemukan.")
	}
	tokenHash := security.HashSHA256(rawRefreshToken)

	rec, err := s.queries.GetRefreshTokenByHash(ctx, tokenHash)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(401, "", "REFRESH_TOKEN_INVALID", "Sesi login tidak valid.")
		}
		return nil, fmt.Errorf("refresh token lookup: %w", err)
	}
	if rec.RevokedAt != nil || time.Now().UTC().After(rec.ExpiresAt) {
		return nil, NewAppError(401, "", "REFRESH_TOKEN_EXPIRED", "Sesi login telah berakhir. Silakan masuk kembali.")
	}

	user, err := s.queries.GetUserByID(ctx, rec.UserID)
	if err != nil || user.Status != "ACTIVE" {
		return nil, NewAppError(401, "", "USER_INACTIVE", "Akun tidak aktif.")
	}

	_ = s.queries.RevokeRefreshTokenByHash(ctx, tokenHash)
	return s.issueTokens(ctx, user, deviceInfo)
}

func (s *AuthService) Logout(ctx context.Context, rawRefreshToken string) error {
	if strings.TrimSpace(rawRefreshToken) == "" {
		return nil
	}
	return s.queries.RevokeRefreshTokenByHash(ctx, security.HashSHA256(rawRefreshToken))
}
