package payment

import (
	"context"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
)

type MockAdapter struct {
	serverKey string
}

func NewMockAdapter(serverKey string) *MockAdapter {
	return &MockAdapter{serverKey: serverKey}
}

func (m *MockAdapter) Provider() string {
	return "mock"
}

func (m *MockAdapter) CreateCharge(_ context.Context, req ChargeRequest) (*ChargeResult, error) {
	extID := "MOCK-" + req.OrderNumber
	inst := map[string]any{
		"method":     req.Method,
		"expires_at": req.ExpiresAt.UTC().Format("2006-01-02T15:04:05Z"),
	}

	switch req.Method {
	case "qris":
		inst["type"] = "QRIS"
		inst["qr_string"] = fmt.Sprintf("00020101021226590014ID.KOFU.MOCK01189360091800000000010215%s5303360540%d5802ID5904KOFU6007BANDUNG6304MOCK", req.OrderNumber, req.Amount)
		inst["qr_url"] = fmt.Sprintf("https://mock-pay.kofu.local/qris/%s.png", req.OrderNumber)
		inst["steps"] = []string{
			"Buka aplikasi m-Banking atau e-Wallet yang mendukung QRIS.",
			"Pilih menu Scan QRIS dan pindai kode yang tampil di layar.",
			"Pastikan nama merchant Kofu dan nominal sudah sesuai, lalu konfirmasi bayar.",
		}
	case "bca_va", "bni_va", "bri_va":
		bank := strings.ToUpper(strings.TrimSuffix(req.Method, "_va"))
		prefix := map[string]string{"BCA": "39012", "BNI": "98812", "BRI": "12345"}[bank]
		digits := digitsFromString(req.OrderNumber, 10)
		inst["type"] = "VIRTUAL_ACCOUNT"
		inst["bank"] = bank
		inst["va_number"] = prefix + digits
		inst["steps"] = []string{
			fmt.Sprintf("Buka aplikasi m-Banking %s atau ATM terdekat.", bank),
			"Pilih menu Transfer > Virtual Account.",
			"Masukkan nomor VA di atas dan pastikan nominal tagihan sesuai.",
		}
	case "mandiri_bill":
		digits := digitsFromString(req.OrderNumber, 10)
		inst["type"] = "ECHANNEL"
		inst["bank"] = "MANDIRI"
		inst["biller_code"] = "70012"
		inst["bill_key"] = "88" + digits
		inst["steps"] = []string{
			"Buka Livin' by Mandiri > Bayar > Multipayment.",
			"Masukkan kode perusahaan 70012 dan bill key yang tertera.",
			"Konfirmasi nominal pembayaran dan selesaikan transaksi.",
		}
	default:
		return nil, fmt.Errorf("metode pembayaran tidak didukung: %s", req.Method)
	}

	return &ChargeResult{
		Provider:    m.Provider(),
		ExternalID:  extID,
		Method:      req.Method,
		Amount:      req.Amount,
		Status:      "PENDING",
		Instruction: inst,
		ExpiresAt:   req.ExpiresAt,
	}, nil
}

func (m *MockAdapter) CheckStatus(_ context.Context, externalID string) (*PaymentStatusResult, error) {
	raw, _ := json.Marshal(map[string]string{
		"provider":           "mock",
		"external_id":        externalID,
		"transaction_status": "pending",
	})
	return &PaymentStatusResult{
		ExternalID: externalID,
		Status:     "PENDING",
		RawJSON:    raw,
	}, nil
}

func (m *MockAdapter) VerifyWebhookSignature(payload WebhookPayload) bool {
	if m.serverKey == "" {
		return false
	}
	expected := computeMidtransSHA512(payload.OrderID, payload.StatusCode, payload.GrossAmount, m.serverKey)
	return subtle.ConstantTimeCompare([]byte(strings.ToLower(expected)), []byte(strings.ToLower(strings.TrimSpace(payload.SignatureKey)))) == 1
}

func computeMidtransSHA512(orderID, statusCode, grossAmount, serverKey string) string {
	sum := sha512.Sum512([]byte(orderID + statusCode + grossAmount + serverKey))
	return hex.EncodeToString(sum[:])
}

func digitsFromString(s string, maxLen int) string {
	var b strings.Builder
	for _, ch := range s {
		if ch >= '0' && ch <= '9' {
			b.WriteRune(ch)
		} else if ch >= 'A' && ch <= 'Z' {
			b.WriteByte(byte('0' + (int(ch-'A') % 10)))
		} else if ch >= 'a' && ch <= 'z' {
			b.WriteByte(byte('0' + (int(ch-'a') % 10)))
		}
	}
	out := b.String()
	if len(out) > maxLen {
		return out[len(out)-maxLen:]
	}
	for len(out) < maxLen {
		out = "0" + out
	}
	return out
}
