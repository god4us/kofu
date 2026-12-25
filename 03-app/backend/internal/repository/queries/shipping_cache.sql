-- name: GetShippingRateCache :one
SELECT cache_key, provider, rates_json, expires_at, created_at
FROM shipping_rate_cache
WHERE cache_key = $1 AND expires_at > NOW();

-- name: UpsertShippingRateCache :exec
INSERT INTO shipping_rate_cache (cache_key, provider, rates_json, expires_at, created_at)
VALUES ($1, $2, $3, $4, NOW())
ON CONFLICT (cache_key) DO UPDATE
SET provider = EXCLUDED.provider,
    rates_json = EXCLUDED.rates_json,
    expires_at = EXCLUDED.expires_at,
    created_at = NOW();

-- name: DeleteExpiredShippingRateCache :exec
DELETE FROM shipping_rate_cache
WHERE expires_at <= NOW();
