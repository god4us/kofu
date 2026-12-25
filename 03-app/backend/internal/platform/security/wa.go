package security

import (
	"regexp"
	"strings"
)

var (
	nonDigitsRe = regexp.MustCompile(`\D`)
	validWaRe   = regexp.MustCompile(`^628\d{7,12}$`)
	usernameRe  = regexp.MustCompile(`^[a-z0-9_]{4,30}$`)
	otpCodeRe   = regexp.MustCompile(`^[0-9]{6}$`)
)

// NormalizeWaNumber mengubah format 08xxx / +628xxx / 8xxx menjadi 628xxxxxxxxx.
func NormalizeWaNumber(raw string) string {
	digits := nonDigitsRe.ReplaceAllString(strings.TrimSpace(raw), "")
	if strings.HasPrefix(digits, "62") {
		return digits
	}
	if strings.HasPrefix(digits, "0") {
		return "62" + digits[1:]
	}
	if strings.HasPrefix(digits, "8") {
		return "62" + digits
	}
	return digits
}

func IsValidWaNumber(normalized string) bool {
	return len(normalized) >= 10 && len(normalized) <= 15 && validWaRe.MatchString(normalized)
}

func MaskWaNumber(normalized string) string {
	if len(normalized) < 7 {
		return "****"
	}
	return normalized[:5] + "****" + normalized[len(normalized)-2:]
}

func IsValidUsername(username string) bool {
	return usernameRe.MatchString(strings.ToLower(strings.TrimSpace(username)))
}

func IsValidOtpCode(code string) bool {
	return otpCodeRe.MatchString(strings.TrimSpace(code))
}
