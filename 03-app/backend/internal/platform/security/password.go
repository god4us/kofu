package security

import (
	"fmt"
	"unicode"

	"golang.org/x/crypto/bcrypt"
)

func IsStrongPassword(pwd string) bool {
	if len(pwd) < 8 || len(pwd) > 72 {
		return false
	}
	hasLetter := false
	hasDigit := false
	for _, r := range pwd {
		if unicode.IsLetter(r) {
			hasLetter = true
		} else if unicode.IsDigit(r) {
			hasDigit = true
		}
	}
	return hasLetter && hasDigit
}

func HashPassword(pwd string) (string, error) {
	hashed, err := bcrypt.GenerateFromPassword([]byte(pwd), bcrypt.DefaultCost)
	if err != nil {
		return "", fmt.Errorf("hash password: %w", err)
	}
	return string(hashed), nil
}

func VerifyPassword(hash, pwd string) bool {
	return bcrypt.CompareHashAndPassword([]byte(hash), []byte(pwd)) == nil
}
