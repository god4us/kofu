-- name: CreateWaOtp :one
INSERT INTO wa_otps (
    user_id,
    wa_number,
    purpose,
    otp_hash,
    expires_at
) VALUES (
    $1, $2, $3, $4, $5
)
RETURNING id, user_id, wa_number, purpose, otp_hash, attempts, expires_at, consumed_at, created_at;

-- name: GetLatestWaOtp :one
SELECT id, user_id, wa_number, purpose, otp_hash, attempts, expires_at, consumed_at, created_at
FROM wa_otps
WHERE wa_number = $1
  AND purpose = $2
ORDER BY created_at DESC
LIMIT 1;

-- name: IncrementWaOtpAttempts :one
UPDATE wa_otps
SET attempts = attempts + 1
WHERE id = $1
  AND attempts < 5
RETURNING id, user_id, wa_number, purpose, otp_hash, attempts, expires_at, consumed_at, created_at;

-- name: ConsumeWaOtp :exec
UPDATE wa_otps
SET consumed_at = NOW()
WHERE id = $1;

-- name: InvalidateOpenWaOtps :exec
UPDATE wa_otps
SET consumed_at = NOW()
WHERE wa_number = $1
  AND purpose = $2
  AND consumed_at IS NULL;
