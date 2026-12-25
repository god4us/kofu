package shipping

import (
	"context"
	"math"
	"strings"
)

type MockAdapter struct{}

func NewMockAdapter() *MockAdapter {
	return &MockAdapter{}
}

func (m *MockAdapter) Provider() string {
	return "mock"
}

var mockDestinations = []Destination{
	{ProvinceID: "31", ProvinceName: "DKI Jakarta", CityID: "3174", CityName: "Jakarta Selatan", DistrictID: "3174010", DistrictName: "Kebayoran Baru", PostalCode: "12110", Label: "Kebayoran Baru, Jakarta Selatan, DKI Jakarta 12110"},
	{ProvinceID: "31", ProvinceName: "DKI Jakarta", CityID: "3171", CityName: "Jakarta Pusat", DistrictID: "3171020", DistrictName: "Menteng", PostalCode: "10310", Label: "Menteng, Jakarta Pusat, DKI Jakarta 10310"},
	{ProvinceID: "31", ProvinceName: "DKI Jakarta", CityID: "3173", CityName: "Jakarta Barat", DistrictID: "3173040", DistrictName: "Kebon Jeruk", PostalCode: "11530", Label: "Kebon Jeruk, Jakarta Barat, DKI Jakarta 11530"},
	{ProvinceID: "36", ProvinceName: "Banten", CityID: "3674", CityName: "Tangerang Selatan", DistrictID: "3674060", DistrictName: "Pondok Aren", PostalCode: "15224", Label: "Pondok Aren, Tangerang Selatan, Banten 15224"},
	{ProvinceID: "36", ProvinceName: "Banten", CityID: "3674", CityName: "Tangerang Selatan", DistrictID: "3674030", DistrictName: "Serpong", PostalCode: "15310", Label: "Serpong, Tangerang Selatan, Banten 15310"},
	{ProvinceID: "32", ProvinceName: "Jawa Barat", CityID: "3273", CityName: "Kota Bandung", DistrictID: "327301", DistrictName: "Bandung Wetan", PostalCode: "40115", Label: "Bandung Wetan, Kota Bandung, Jawa Barat 40115"},
	{ProvinceID: "32", ProvinceName: "Jawa Barat", CityID: "3273", CityName: "Kota Bandung", DistrictID: "3273140", DistrictName: "Coblong", PostalCode: "40132", Label: "Coblong, Kota Bandung, Jawa Barat 40132"},
	{ProvinceID: "32", ProvinceName: "Jawa Barat", CityID: "3275", CityName: "Kota Bekasi", DistrictID: "3275010", DistrictName: "Bekasi Selatan", PostalCode: "17141", Label: "Bekasi Selatan, Kota Bekasi, Jawa Barat 17141"},
	{ProvinceID: "32", ProvinceName: "Jawa Barat", CityID: "3276", CityName: "Kota Depok", DistrictID: "3276030", DistrictName: "Beji", PostalCode: "16421", Label: "Beji, Kota Depok, Jawa Barat 16421"},
	{ProvinceID: "32", ProvinceName: "Jawa Barat", CityID: "3271", CityName: "Kota Bogor", DistrictID: "3271020", DistrictName: "Bogor Tengah", PostalCode: "16121", Label: "Bogor Tengah, Kota Bogor, Jawa Barat 16121"},
	{ProvinceID: "33", ProvinceName: "Jawa Tengah", CityID: "3374", CityName: "Kota Semarang", DistrictID: "3374060", DistrictName: "Tembalang", PostalCode: "50275", Label: "Tembalang, Kota Semarang, Jawa Tengah 50275"},
	{ProvinceID: "34", ProvinceName: "DI Yogyakarta", CityID: "3471", CityName: "Kota Yogyakarta", DistrictID: "3471070", DistrictName: "Gondokusuman", PostalCode: "55224", Label: "Gondokusuman, Kota Yogyakarta, DI Yogyakarta 55224"},
	{ProvinceID: "35", ProvinceName: "Jawa Timur", CityID: "3578", CityName: "Kota Surabaya", DistrictID: "3578080", DistrictName: "Gubeng", PostalCode: "60281", Label: "Gubeng, Kota Surabaya, Jawa Timur 60281"},
	{ProvinceID: "51", ProvinceName: "Bali", CityID: "5171", CityName: "Kota Denpasar", DistrictID: "5171020", DistrictName: "Denpasar Selatan", PostalCode: "80227", Label: "Denpasar Selatan, Kota Denpasar, Bali 80227"},
	{ProvinceID: "12", ProvinceName: "Sumatera Utara", CityID: "1275", CityName: "Kota Medan", DistrictID: "1275010", DistrictName: "Medan Baru", PostalCode: "20153", Label: "Medan Baru, Kota Medan, Sumatera Utara 20153"},
	{ProvinceID: "73", ProvinceName: "Sulawesi Selatan", CityID: "7371", CityName: "Kota Makassar", DistrictID: "7371020", DistrictName: "Panakkukang", PostalCode: "90231", Label: "Panakkukang, Kota Makassar, Sulawesi Selatan 90231"},
}

func (m *MockAdapter) SearchDestinations(_ context.Context, query string) ([]Destination, error) {
	q := strings.ToLower(strings.TrimSpace(query))
	out := make([]Destination, 0)
	for _, d := range mockDestinations {
		if strings.Contains(strings.ToLower(d.Label), q) ||
			strings.Contains(strings.ToLower(d.DistrictName), q) ||
			strings.Contains(strings.ToLower(d.CityName), q) ||
			strings.Contains(strings.ToLower(d.ProvinceName), q) ||
			strings.Contains(d.PostalCode, q) {
			out = append(out, d)
		}
	}
	return out, nil
}

func (m *MockAdapter) CalculateRates(_ context.Context, req RateQuery) ([]ShippingRate, error) {
	weight := req.WeightGrams
	if weight <= 0 {
		weight = 500
	}
	kg := int64(math.Ceil(float64(weight) / 1000.0))
	if kg < 1 {
		kg = 1
	}
	billedGrams := int(kg * 1000)

	// Deterministic zone modifier based on destination province prefix (origin default Bandung = 32)
	baseJNE := int64(12_000)
	etdJNE := 2
	switch {
	case strings.HasPrefix(req.DestDistrictID, "3273"):
		baseJNE = 9_000
		etdJNE = 1
	case strings.HasPrefix(req.DestDistrictID, "31"),
		strings.HasPrefix(req.DestDistrictID, "32"),
		strings.HasPrefix(req.DestDistrictID, "36"):
		baseJNE = 12_000
		etdJNE = 2
	case strings.HasPrefix(req.DestDistrictID, "33"),
		strings.HasPrefix(req.DestDistrictID, "34"),
		strings.HasPrefix(req.DestDistrictID, "35"):
		baseJNE = 18_000
		etdJNE = 3
	case strings.HasPrefix(req.DestDistrictID, "51"):
		baseJNE = 24_000
		etdJNE = 4
	default:
		baseJNE = 32_000
		etdJNE = 5
	}

	return []ShippingRate{
		{
			CourierCode: "jne",
			CourierName: "JNE",
			Service:     "REG",
			Description: "Layanan Reguler",
			Cost:        baseJNE * kg,
			ETDDays:     etdJNE,
			ETDLabel:    etdLabel(etdJNE, etdJNE+1),
			WeightGrams: weight,
			BilledGrams: billedGrams,
		},
		{
			CourierCode: "jnt",
			CourierName: "J&T",
			Service:     "EZ",
			Description: "Ekonomi Express",
			Cost:        (baseJNE + 1_000) * kg,
			ETDDays:     etdJNE,
			ETDLabel:    etdLabel(etdJNE, etdJNE+1),
			WeightGrams: weight,
			BilledGrams: billedGrams,
		},
		{
			CourierCode: "sicepat",
			CourierName: "SiCepat",
			Service:     "REG",
			Description: "Layanan Reguler",
			Cost:        (baseJNE - 1_000) * kg,
			ETDDays:     etdJNE + 1,
			ETDLabel:    etdLabel(etdJNE, etdJNE+2),
			WeightGrams: weight,
			BilledGrams: billedGrams,
		},
	}, nil
}

func etdLabel(minDay, maxDay int) string {
	return intToStr(minDay) + "–" + intToStr(maxDay) + " hari"
}

func intToStr(n int) string {
	if n == 0 {
		return "0"
	}
	var digits []byte
	for n > 0 {
		digits = append([]byte{byte('0' + n%10)}, digits...)
		n /= 10
	}
	return string(digits)
}
