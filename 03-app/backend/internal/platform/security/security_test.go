package security

import (
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestNormalizeAndValidateWa(t *testing.T) {
	cases := []struct {
		raw      string
		expected string
		valid    bool
	}{
		{"081234567890", "6281234567890", true},
		{"+62 812-3456-7890", "6281234567890", true},
		{"6281234567890", "6281234567890", true},
		{"81234567890", "6281234567890", true},
		{"0211234567", "62211234567", false},
		{"0812", "62812", false},
	}

	for _, tc := range cases {
		got := NormalizeWaNumber(tc.raw)
		if got != tc.expected {
			t.Errorf("NormalizeWaNumber(%q) = %q, want %q", tc.raw, got, tc.expected)
		}
		if IsValidWaNumber(got) != tc.valid {
			t.Errorf("IsValidWaNumber(%q) = %v, want %v", got, !tc.valid, tc.valid)
		}
	}

	masked := MaskWaNumber("6281234567890")
	if masked != "62812****90" {
		t.Errorf("MaskWaNumber got %q, want 62812****90", masked)
	}
}

func TestUsernameAndPasswordRules(t *testing.T) {
	if !IsValidUsername("bunda_rina") {
		t.Fatal("expected valid username")
	}
	if IsValidUsername("ab") || IsValidUsername("bad space") || IsValidUsername("bad-dash") {
		t.Fatal("expected invalid usernames to fail")
	}
	if !IsStrongPassword("Kofu1234") {
		t.Fatal("expected strong password")
	}
	if IsStrongPassword("short1") || IsStrongPassword("onlyletters") || IsStrongPassword("12345678") {
		t.Fatal("expected weak passwords to fail")
	}

	hash, err := HashPassword("Kofu1234")
	if err != nil {
		t.Fatalf("HashPassword error: %v", err)
	}
	if !VerifyPassword(hash, "Kofu1234") {
		t.Fatal("VerifyPassword failed for correct password")
	}
	if VerifyPassword(hash, "Wrong123") {
		t.Fatal("VerifyPassword succeeded for wrong password")
	}
}

func TestJWTSignAndParse(t *testing.T) {
	mgr := NewJWTManager("test-secret-key-minimum-32-characters-long", 5*time.Minute)
	uid := uuid.New()
	tok, _, err := mgr.SignAccessToken(uid, "MEMBER_VIP", "bunda_rina")
	if err != nil {
		t.Fatalf("SignAccessToken error: %v", err)
	}
	claims, err := mgr.ParseAccessToken(tok)
	if err != nil {
		t.Fatalf("ParseAccessToken error: %v", err)
	}
	if claims.UserID != uid.String() || claims.Role != "MEMBER_VIP" || claims.Username != "bunda_rina" {
		t.Fatalf("unexpected claims: %+v", claims)
	}
}
