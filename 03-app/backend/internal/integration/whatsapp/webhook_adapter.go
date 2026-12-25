package whatsapp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

type WebhookAdapter struct {
	apiURL string
	apiKey string
	client *http.Client
}

func NewWebhookAdapter(apiURL, apiKey string) *WebhookAdapter {
	return &WebhookAdapter{
		apiURL: apiURL,
		apiKey: apiKey,
		client: &http.Client{Timeout: 10 * time.Second},
	}
}

func (w *WebhookAdapter) IsMockMode() bool {
	return false
}

func (w *WebhookAdapter) SendOTP(ctx context.Context, waNumber, purpose, code string) error {
	payload, err := json.Marshal(map[string]string{
		"to":      waNumber,
		"purpose": purpose,
		"code":    code,
	})
	if err != nil {
		return fmt.Errorf("marshal wa otp payload: %w", err)
	}

	backoffs := []time.Duration{0, 300 * time.Millisecond, 900 * time.Millisecond}
	var lastErr error

	for _, wait := range backoffs {
		if wait > 0 {
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(wait):
			}
		}

		req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.apiURL, bytes.NewReader(payload))
		if err != nil {
			return fmt.Errorf("build wa request: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")
		if w.apiKey != "" {
			req.Header.Set("Authorization", "Bearer "+w.apiKey)
		}

		resp, err := w.client.Do(req)
		if err != nil {
			lastErr = fmt.Errorf("wa gateway request failed: %w", err)
			continue
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()

		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			return nil
		}
		lastErr = fmt.Errorf("wa gateway returned status %d", resp.StatusCode)
	}

	return lastErr
}
