package service

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"kofu-backend/internal/repository/sqlc"
)

const (
	PhaseComingSoon     = "COMING_SOON"
	PhaseVIPEarlyAccess = "VIP_EARLY_ACCESS"
	PhaseOpen           = "OPEN"

	RoleGuest     = "GUEST"
	RoleMember    = "MEMBER"
	RoleMemberVIP = "MEMBER_VIP"
	RoleAdmin     = "ADMIN"

	defaultPaymentExpireMinutes = 60
	defaultShippingETDDays      = 3
	defaultAutoCompGraceHours   = 48
	defaultOriginDistrictID     = "327301"
	defaultCsWaNumber           = "6281200000000"
	defaultTopbarAnnouncement   = "Akses Awal Member VIP dibuka 12 jam lebih cepat · Cek ongkir otomatis seluruh Indonesia"
)

func derefTime(p *time.Time) *time.Time {
	if p == nil {
		return nil
	}
	t := p.UTC()
	return &t
}

func pgText(s string) pgtype.Text {
	trimmed := strings.TrimSpace(s)
	if trimmed == "" {
		return pgtype.Text{Valid: false}
	}
	return pgtype.Text{String: trimmed, Valid: true}
}

func pgTextRaw(s string) pgtype.Text {
	return pgtype.Text{String: s, Valid: true}
}

func pgBool(b *bool) pgtype.Bool {
	if b == nil {
		return pgtype.Bool{Valid: false}
	}
	return pgtype.Bool{Bool: *b, Valid: true}
}

func pgInt4(n int32) pgtype.Int4 {
	return pgtype.Int4{Int32: n, Valid: true}
}

func uuidPtr(id uuid.UUID) *uuid.UUID {
	v := id
	return &v
}

func computeReleasePhase(now time.Time, vipAt, pubAt *time.Time) string {
	utcNow := now.UTC()
	if vipAt != nil && utcNow.Before(vipAt.UTC()) {
		return PhaseComingSoon
	}
	if pubAt != nil && utcNow.Before(pubAt.UTC()) {
		return PhaseVIPEarlyAccess
	}
	return PhaseOpen
}

func evaluatePurchaseAccess(role, phase string) (bool, string) {
	switch phase {
	case PhaseComingSoon:
		return false, "PRODUCT_NOT_RELEASED"
	case PhaseVIPEarlyAccess:
		if role == RoleMemberVIP {
			return true, ""
		}
		if role == RoleAdmin {
			return false, "ADMIN_CANNOT_TRANSACT"
		}
		return false, "VIP_ACCESS_REQUIRED"
	default:
		if role == RoleAdmin {
			return false, "ADMIN_CANNOT_TRANSACT"
		}
		return true, ""
	}
}

func tierPrice(role string, priceRegular, priceVip int64) int64 {
	if role == RoleMemberVIP {
		return priceVip
	}
	return priceRegular
}

func effectiveRole(role string) string {
	switch role {
	case RoleMember, RoleMemberVIP, RoleAdmin:
		return role
	default:
		return RoleGuest
	}
}

func readSettingInt64(ctx context.Context, q *sqlc.Queries, key string, fallback int64) int64 {
	setting, err := q.GetAppSetting(ctx, key)
	if err != nil {
		return fallback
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
	return fallback
}

func readSettingString(ctx context.Context, q *sqlc.Queries, key string, fallback string) string {
	setting, err := q.GetAppSetting(ctx, key)
	if err != nil {
		return fallback
	}
	var str string
	if err := json.Unmarshal(setting.ValueJson, &str); err == nil {
		trimmed := strings.TrimSpace(str)
		if trimmed != "" {
			return trimmed
		}
	}
	return fallback
}

func readSettingsMap(ctx context.Context, q *sqlc.Queries) map[string][]byte {
	rows, err := q.ListAppSettings(ctx)
	if err != nil {
		return map[string][]byte{}
	}
	m := make(map[string][]byte, len(rows))
	for _, r := range rows {
		m[r.Key] = r.ValueJson
	}
	return m
}

func settingStringFromMap(m map[string][]byte, key, fallback string) string {
	raw, ok := m[key]
	if !ok {
		return fallback
	}
	var s string
	if err := json.Unmarshal(raw, &s); err == nil && strings.TrimSpace(s) != "" {
		return strings.TrimSpace(s)
	}
	return fallback
}

func settingInt64FromMap(m map[string][]byte, key string, fallback int64) int64 {
	raw, ok := m[key]
	if !ok {
		return fallback
	}
	var n int64
	if err := json.Unmarshal(raw, &n); err == nil && n > 0 {
		return n
	}
	var s string
	if err := json.Unmarshal(raw, &s); err == nil {
		if parsed, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64); err == nil && parsed > 0 {
			return parsed
		}
	}
	return fallback
}
