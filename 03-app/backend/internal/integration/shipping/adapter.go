package shipping

import "context"

type Destination struct {
	ProvinceID   string `json:"province_id"`
	ProvinceName string `json:"province_name"`
	CityID       string `json:"city_id"`
	CityName     string `json:"city_name"`
	DistrictID   string `json:"district_id"`
	DistrictName string `json:"district_name"`
	PostalCode   string `json:"postal_code"`
	Label        string `json:"label"`
}

type RateQuery struct {
	OriginDistrictID string
	DestDistrictID   string
	WeightGrams      int
}

type ShippingRate struct {
	CourierCode  string `json:"courier_code"`
	CourierName  string `json:"courier_name"`
	Service      string `json:"service"`
	Description  string `json:"description"`
	Cost         int64  `json:"cost"`
	ETDDays      int    `json:"etd_days"`
	ETDLabel     string `json:"etd_label"`
	WeightGrams  int    `json:"weight_grams"`
	BilledGrams  int    `json:"billed_grams"`
}

type ShippingAdapter interface {
	Provider() string
	SearchDestinations(ctx context.Context, query string) ([]Destination, error)
	CalculateRates(ctx context.Context, req RateQuery) ([]ShippingRate, error)
}
