package payment

import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type MidtransAdapter struct {
	serverKey string
	baseURL   string
	client    *http.Client
}

func NewMidtransAdapter(serverKey string, isProduction bool) *MidtransAdapter {
	baseURL := "https://api.sandbox.midtrans.com"
	if isProduction {
		baseURL = "https://api.midtrans.com"
	}
	return &MidtransAdapter{
		serverKey: serverKey,
		baseURL:   baseURL,
		client:    &http.Client{Timeout: 10 * time.Second},
	}
}

func (m *MidtransAdapter) Provider() string {
	return "midtrans"
}

func (m *MidtransAdapter) authHeader() string {
	return "Basic " + base64.StdEncoding.EncodeToString([]byte(m.serverKey+":"))
}

func (m *MidtransAdapter) CreateCharge(ctx context.Context, req ChargeRequest) (*ChargeResult, error) {
	bodyMap := map[string]any{
		"transaction_details": map[string]any{
			"order_id":     req.OrderNumber,
			"gross_amount": req.Amount,
		},
		"customer_details": map[string]any{
			"first_name": req.CustomerName,
		},
	}

	switch req.Method {
	case "qris":
		bodyMap["payment_type"] = "qris"
		bodyMap["qris"] = map[string]any{"acquirer": "gopay"}
	case "bca_va", "bni_va", "bri_va":
		bank := strings.TrimSuffix(req.Method, "_va")
		bodyMap["payment_type"] = "bank_transfer"
		bodyMap["bank_transfer"] = map[string]any{"bank": bank}
	case "mandiri_bill":
		bodyMap["payment_type"] = "echannel"
		bodyMap["echannel"] = map[string]any{
			"bill_info1": "Pembayaran Kofu:",
			"bill_info2": req.OrderNumber,
		}
	default:
		return nil, fmt.Errorf("metode pembayaran tidak didukung: %s", req.Method)
	}

	payload, err := json.Marshal(bodyMap)
	if err != nil {
		return nil, fmt.Errorf("marshal midtrans charge: %w", err)
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, m.baseURL+"/v2/charge", bytes.NewReader(payload))
	if err != nil {
		return nil, fmt.Errorf("build midtrans charge request: %w", err)
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "application/json")
	httpReq.Header.Set("Authorization", m.authHeader())

	resp, err := m.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("midtrans charge failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, fmt.Errorf("read midtrans response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("midtrans returned status %d", resp.StatusCode)
	}

	var parsed struct {
		StatusCode    string `json:"status_code"`
		TransactionID string `json:"transaction_id"`
		OrderID       string `json:"order_id"`
		QRString      string `json:"qr_string"`
		BillerCode    string `json:"biller_code"`
		BillKey       string `json:"bill_key"`
		VANumbers     []struct {
			Bank     string `json:"bank"`
			VANumber string `json:"va_number"`
		} `json:"va_numbers"`
		Actions []struct {
			Name string `json:"name"`
			URL  string `json:"url"`
		} `json:"actions"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return nil, fmt.Errorf("decode midtrans charge response: %w", err)
	}
	if parsed.StatusCode != "200" && parsed.StatusCode != "201" {
		return nil, fmt.Errorf("midtrans charge rejected with status_code %s", parsed.StatusCode)
	}

	inst := map[string]any{
		"method":     req.Method,
		"expires_at": req.ExpiresAt.UTC().Format("2006-01-02T15:04:05Z"),
	}
	if parsed.QRString != "" {
		inst["type"] = "QRIS"
		inst["qr_string"] = parsed.QRString
	}
	for _, a := range parsed.Actions {
		if a.Name == "generate-qr-code" {
			inst["qr_url"] = a.URL
		}
	}
	if len(parsed.VANumbers) > 0 {
		inst["type"] = "VIRTUAL_ACCOUNT"
		inst["bank"] = strings.ToUpper(parsed.VANumbers[0].Bank)
		inst["va_number"] = parsed.VANumbers[0].VANumber
	}
	if parsed.BillerCode != "" {
		inst["type"] = "ECHANNEL"
		inst["bank"] = "MANDIRI"
		inst["biller_code"] = parsed.BillerCode
		inst["bill_key"] = parsed.BillKey
	}

	extID := parsed.TransactionID
	if extID == "" {
		extID = parsed.OrderID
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

func (m *MidtransAdapter) CheckStatus(ctx context.Context, externalID string) (*PaymentStatusResult, error) {
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodGet, m.baseURL+"/v2/"+externalID+"/status", nil)
	if err != nil {
		return nil, fmt.Errorf("build midtrans status request: %w", err)
	}
	httpReq.Header.Set("Accept", "application/json")
	httpReq.Header.Set("Authorization", m.authHeader())

	resp, err := m.client.Do(httpReq)
	if err != nil {
		return nil, fmt.Errorf("midtrans status failed: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	respBytes, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil, fmt.Errorf("read midtrans status response: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("midtrans status returned %d", resp.StatusCode)
	}

	var parsed struct {
		TransactionStatus string `json:"transaction_status"`
		FraudStatus       string `json:"fraud_status"`
	}
	if err := json.Unmarshal(respBytes, &parsed); err != nil {
		return nil, fmt.Errorf("decode midtrans status: %w", err)
	}

	status := MapMidtransStatus(parsed.TransactionStatus, parsed.FraudStatus)
	return &PaymentStatusResult{
		ExternalID: externalID,
		Status:     status,
		RawJSON:    respBytes,
	}, nil
}

func (m *MidtransAdapter) VerifyWebhookSignature(payload WebhookPayload) bool {
	if m.serverKey == "" {
		return false
	}
	expected := computeMidtransSHA512(payload.OrderID, payload.StatusCode, payload.GrossAmount, m.serverKey)
	return subtle.ConstantTimeCompare([]byte(strings.ToLower(expected)), []byte(strings.ToLower(strings.TrimSpace(payload.SignatureKey)))) == 1
}

func MapMidtransStatus(txStatus, fraudStatus string) string {
	switch strings.ToLower(strings.TrimSpace(txStatus)) {
	case "settlement":
		return "SETTLED"
	case "capture":
		if strings.EqualFold(fraudStatus, "challenge") {
			return "PENDING"
		}
		return "SETTLED"
	case "expire":
		return "EXPIRED"
	case "cancel", "deny", "failure":
		return "CANCELLED"
	default:
		return "PENDING"
	}
}
