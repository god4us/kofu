package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"kofu-backend/internal/integration/shipping"
	"kofu-backend/internal/repository/sqlc"
)

const shippingCacheTTL = 60 * time.Minute

type ShippingRatesResult struct {
	Provider         string                  `json:"provider"`
	OriginDistrictID string                  `json:"origin_district_id"`
	DestDistrictID   string                  `json:"dest_district_id"`
	WeightGrams      int                     `json:"weight_grams"`
	WeightBucket     int                     `json:"weight_bucket_500g"`
	CacheHit         bool                    `json:"cache_hit"`
	Cached           bool                    `json:"cached"`
	Rates            []shipping.ShippingRate `json:"rates"`
}

type ShippingService struct {
	pool    *pgxpool.Pool
	queries *sqlc.Queries
	adapter shipping.ShippingAdapter
	log     *slog.Logger
}

func NewShippingService(pool *pgxpool.Pool, adapter shipping.ShippingAdapter, log *slog.Logger) *ShippingService {
	return &ShippingService{
		pool:    pool,
		queries: sqlc.New(pool),
		adapter: adapter,
		log:     log,
	}
}

func (s *ShippingService) SearchDestinations(ctx context.Context, query string) ([]shipping.Destination, error) {
	trimmed := strings.TrimSpace(query)
	if len(trimmed) < 3 {
		return nil, NewAppError(422, "q", "VALIDATION_ERROR", "Kata kunci lokasi minimal 3 karakter.")
	}
	dests, err := s.adapter.SearchDestinations(ctx, trimmed)
	if err != nil {
		if s.log != nil {
			s.log.Warn("shipping_search_failed", slog.String("provider", s.adapter.Provider()), slog.String("error", err.Error()))
		}
		return nil, NewAppError(502, "", "SHIPPING_PROVIDER_UNAVAILABLE", "Layanan pencarian lokasi pengiriman sedang tidak tersedia. Silakan coba lagi.")
	}
	if dests == nil {
		dests = []shipping.Destination{}
	}
	return dests, nil
}

func weightBucket500g(weightGrams int) int {
	if weightGrams <= 0 {
		return 500
	}
	return ((weightGrams + 499) / 500) * 500
}

func (s *ShippingService) CalculateRatesDirect(ctx context.Context, destDistrictID string, weightGrams int) (*ShippingRatesResult, error) {
	originDistrictID := readSettingString(ctx, s.queries, "warehouse_origin_district_id", defaultOriginDistrictID)
	if weightGrams <= 0 {
		weightGrams = 500
	}
	bucket := weightBucket500g(weightGrams)
	provider := s.adapter.Provider()
	cacheKey := fmt.Sprintf("%s:%s:%s:%d", provider, originDistrictID, destDistrictID, bucket)

	// 1. Check DB cache (TTL 60 min)
	cached, err := s.queries.GetShippingRateCache(ctx, cacheKey)
	if err == nil {
		var rates []shipping.ShippingRate
		if unmarshalErr := json.Unmarshal(cached.RatesJson, &rates); unmarshalErr == nil {
			return &ShippingRatesResult{
				Provider:         provider,
				OriginDistrictID: originDistrictID,
				DestDistrictID:   destDistrictID,
				WeightGrams:      weightGrams,
				WeightBucket:     bucket,
				CacheHit:         true,
				Cached:           true,
				Rates:            rates,
			}, nil
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		if s.log != nil {
			s.log.Warn("shipping_cache_read_failed", slog.String("error", err.Error()))
		}
	}

	// 2. Call pluggable ShippingAdapter
	rates, err := s.adapter.CalculateRates(ctx, shipping.RateQuery{
		OriginDistrictID: originDistrictID,
		DestDistrictID:   destDistrictID,
		WeightGrams:      bucket,
	})
	if err != nil {
		if s.log != nil {
			s.log.Warn("shipping_rate_failed", slog.String("provider", provider), slog.String("error", err.Error()))
		}
		return nil, NewAppError(502, "", "SHIPPING_PROVIDER_UNAVAILABLE", "Gagal memuat tarif ongkir dari ekspedisi. Silakan coba beberapa saat lagi.")
	}
	if rates == nil {
		rates = []shipping.ShippingRate{}
	}

	// 3. Best-effort store in DB cache
	if raw, mErr := json.Marshal(rates); mErr == nil {
		if cErr := s.queries.UpsertShippingRateCache(ctx, sqlc.UpsertShippingRateCacheParams{
			CacheKey:  cacheKey,
			Provider:  provider,
			RatesJson: raw,
			ExpiresAt: time.Now().UTC().Add(shippingCacheTTL),
		}); cErr != nil && s.log != nil {
			s.log.Warn("shipping_cache_write_failed", slog.String("error", cErr.Error()))
		}
	}

	return &ShippingRatesResult{
		Provider:         provider,
		OriginDistrictID: originDistrictID,
		DestDistrictID:   destDistrictID,
		WeightGrams:      weightGrams,
		WeightBucket:     bucket,
		CacheHit:         false,
		Cached:           false,
		Rates:            rates,
	}, nil
}

func (s *ShippingService) GetRatesForAddress(ctx context.Context, userID uuid.UUID, addressID uuid.UUID) (*ShippingRatesResult, error) {
	addr, err := s.queries.GetUserAddressByID(ctx, sqlc.GetUserAddressByIDParams{
		ID:     addressID,
		UserID: userID,
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, NewAppError(404, "address_id", "ADDRESS_NOT_FOUND", "Alamat pengiriman tidak ditemukan.")
		}
		return nil, fmt.Errorf("get address for shipping: %w", err)
	}

	totalWeight := 0
	cart, err := s.queries.GetCartByUserID(ctx, userID)
	if err == nil {
		items, lErr := s.queries.ListCartItemsDetailed(ctx, cart.ID)
		if lErr == nil {
			for _, it := range items {
				totalWeight += int(it.WeightGrams) * int(it.Qty)
			}
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("get cart weight for shipping: %w", err)
	}

	return s.CalculateRatesDirect(ctx, addr.DistrictID, totalWeight)
}
