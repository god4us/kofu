package whatsapp

import (
	"context"
	"log/slog"

	"kofu-backend/internal/platform/security"
)

type MockAdapter struct {
	log    *slog.Logger
	isProd bool
}

func NewMockAdapter(log *slog.Logger, isProd bool) *MockAdapter {
	return &MockAdapter{log: log, isProd: isProd}
}

func (m *MockAdapter) IsMockMode() bool {
	return true
}

func (m *MockAdapter) SendOTP(_ context.Context, waNumber, purpose, code string) error {
	loggedCode := "[REDACTED]"
	if !m.isProd {
		loggedCode = code
	}
	m.log.Info("wa_otp_mock_sent",
		slog.String("wa_masked", security.MaskWaNumber(waNumber)),
		slog.String("purpose", purpose),
		slog.String("demo_code", loggedCode),
	)
	return nil
}
