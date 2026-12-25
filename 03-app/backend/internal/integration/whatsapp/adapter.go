package whatsapp

import "context"

// WhatsAppAdapter memisahkan pengiriman OTP WhatsApp dari logika bisnis
// agar penyedia gateway mudah diganti tanpa mengubah service.
type WhatsAppAdapter interface {
	SendOTP(ctx context.Context, waNumber, purpose, code string) error
	IsMockMode() bool
}
