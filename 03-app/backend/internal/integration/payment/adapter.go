package payment

import (
	"context"
	"time"
)

type ChargeRequest struct {
	OrderNumber  string
	Amount       int64
	Method       string // qris, bca_va, bni_va, bri_va, mandiri_bill
	CustomerName string
	ExpiresAt    time.Time
}

type ChargeResult struct {
	Provider    string         `json:"provider"`
	ExternalID  string         `json:"external_id"`
	Method      string         `json:"method"`
	Amount      int64          `json:"amount"`
	Status      string         `json:"status"` // PENDING, SETTLED, EXPIRED, CANCELLED
	Instruction map[string]any `json:"instruction"`
	ExpiresAt   time.Time      `json:"expires_at"`
}

type PaymentStatusResult struct {
	ExternalID string
	Status     string // PENDING, SETTLED, EXPIRED, CANCELLED
	RawJSON    []byte
}

type WebhookPayload struct {
	OrderID           string `json:"order_id"`
	StatusCode        string `json:"status_code"`
	GrossAmount       string `json:"gross_amount"`
	SignatureKey      string `json:"signature_key"`
	TransactionID     string `json:"transaction_id"`
	TransactionStatus string `json:"transaction_status"`
	FraudStatus       string `json:"fraud_status"`
}

type PaymentAdapter interface {
	Provider() string
	CreateCharge(ctx context.Context, req ChargeRequest) (*ChargeResult, error)
	CheckStatus(ctx context.Context, externalID string) (*PaymentStatusResult, error)
	VerifyWebhookSignature(payload WebhookPayload) bool
}
