package shipping

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

type RajaOngkirAdapter struct {
	baseURL string
	apiKey  string
	client  *http.Client
}

func NewRajaOngkirAdapter(baseURL, apiKey string) *RajaOngkirAdapter {
	return &RajaOngkirAdapter{
		baseURL: strings.TrimRight(baseURL, "/"),
		apiKey:  apiKey,
		client:  &http.Client{Timeout: 8 * time.Second},
	}
}

func (r *RajaOngkirAdapter) Provider() string {
	return "rajaongkir"
}

func (r *RajaOngkirAdapter) doWithRetry(ctx context.Context, buildReq func() (*http.Request, error)) ([]byte, error) {
	backoffs := []time.Duration{0, 300 * time.Millisecond, 900 * time.Millisecond}
	var lastErr error

	for _, wait := range backoffs {
		if wait > 0 {
			select {
			case <-ctx.Done():
				return nil, fmt.Errorf("rajaongkir context cancelled: %w", ctx.Err())
			case <-time.After(wait):
			}
		}

		req, err := buildReq()
		if err != nil {
			return nil, fmt.Errorf("build rajaongkir request: %w", err)
		}
		if r.apiKey != "" {
			req.Header.Set("key", r.apiKey)
		}

		resp, err := r.client.Do(req)
		if err != nil {
			lastErr = fmt.Errorf("rajaongkir request failed: %w", err)
			continue
		}

		body, readErr := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
		_ = resp.Body.Close()
		if readErr != nil {
			lastErr = fmt.Errorf("read rajaongkir body: %w", readErr)
			continue
		}
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			return body, nil
		}
		if resp.StatusCode >= 500 || resp.StatusCode == http.StatusTooManyRequests {
			lastErr = fmt.Errorf("rajaongkir returned status %d", resp.StatusCode)
			continue
		}
		return nil, fmt.Errorf("rajaongkir rejected request with status %d", resp.StatusCode)
	}

	return nil, lastErr
}

func (r *RajaOngkirAdapter) SearchDestinations(ctx context.Context, query string) ([]Destination, error) {
	endpoint := fmt.Sprintf("%s/destination/domestic-destination?search=%s&limit=10", r.baseURL, url.QueryEscape(query))
	body, err := r.doWithRetry(ctx, func() (*http.Request, error) {
		return http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	})
	if err != nil {
		return nil, err
	}

	var parsed struct {
		Data []struct {
			ID           any    `json:"id"`
			Label        string `json:"label"`
			ProvinceName string `json:"province_name"`
			CityName     string `json:"city_name"`
			DistrictName string `json:"district_name"`
			ZipCode      string `json:"zip_code"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("decode rajaongkir destinations: %w", err)
	}

	out := make([]Destination, 0, len(parsed.Data))
	for _, item := range parsed.Data {
		idStr := fmt.Sprintf("%v", item.ID)
		out = append(out, Destination{
			ProvinceID:   "",
			ProvinceName: item.ProvinceName,
			CityID:       "",
			CityName:     item.CityName,
			DistrictID:   idStr,
			DistrictName: item.DistrictName,
			PostalCode:   item.ZipCode,
			Label:        item.Label,
		})
	}
	return out, nil
}

func (r *RajaOngkirAdapter) CalculateRates(ctx context.Context, req RateQuery) ([]ShippingRate, error) {
	weight := req.WeightGrams
	if weight <= 0 {
		weight = 500
	}
	form := url.Values{}
	form.Set("origin", req.OriginDistrictID)
	form.Set("destination", req.DestDistrictID)
	form.Set("weight", strconv.Itoa(weight))
	form.Set("courier", "jne:jnt:sicepat")
	formBytes := []byte(form.Encode())

	endpoint := fmt.Sprintf("%s/calculate/domestic-cost", r.baseURL)
	body, err := r.doWithRetry(ctx, func() (*http.Request, error) {
		httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(formBytes))
		if err != nil {
			return nil, err
		}
		httpReq.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		return httpReq, nil
	})
	if err != nil {
		return nil, err
	}

	var parsed struct {
		Data []struct {
			Name        string `json:"name"`
			Code        string `json:"code"`
			Service     string `json:"service"`
			Description string `json:"description"`
			Cost        int64  `json:"cost"`
			ETD         string `json:"etd"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("decode rajaongkir rates: %w", err)
	}

	out := make([]ShippingRate, 0, len(parsed.Data))
	for _, item := range parsed.Data {
		out = append(out, ShippingRate{
			CourierCode: strings.ToLower(item.Code),
			CourierName: item.Name,
			Service:     strings.ToUpper(item.Service),
			Description: item.Description,
			Cost:        item.Cost,
			ETDDays:     parseETDDays(item.ETD),
			ETDLabel:    item.ETD,
			WeightGrams: weight,
			BilledGrams: weight,
		})
	}
	return out, nil
}

func parseETDDays(raw string) int {
	raw = strings.ToLower(strings.TrimSpace(raw))
	raw = strings.ReplaceAll(raw, "day", "")
	raw = strings.ReplaceAll(raw, "hari", "")
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return 3
	}
	parts := strings.Split(raw, "-")
	first := strings.TrimSpace(parts[0])
	if n, err := strconv.Atoi(first); err == nil && n > 0 {
		return n
	}
	return 3
}
