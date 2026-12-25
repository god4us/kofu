-- name: CreateUser :one
INSERT INTO users (
    full_name,
    username,
    wa_number,
    password_hash,
    role,
    status,
    wa_promo_opt_in,
    lifetime_spend
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8
)
RETURNING id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at;

-- name: GetUserByID :one
SELECT id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at
FROM users
WHERE id = $1;

-- name: GetUserByUsername :one
SELECT id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at
FROM users
WHERE LOWER(username) = LOWER($1);

-- name: GetUserByWaNumber :one
SELECT id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at
FROM users
WHERE wa_number = $1;

-- name: ActivateUser :one
UPDATE users
SET status = 'ACTIVE',
    updated_at = NOW()
WHERE id = $1
RETURNING id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at;

-- name: UpdateUserProfile :one
UPDATE users
SET full_name = $2,
    wa_promo_opt_in = $3,
    updated_at = NOW()
WHERE id = $1
RETURNING id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at;

-- name: UpdateUserPassword :exec
UPDATE users
SET password_hash = $2,
    updated_at = NOW()
WHERE id = $1;

-- name: GetUserByIDForUpdate :one
SELECT id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at
FROM users
WHERE id = $1
FOR UPDATE;

-- name: AddUserLifetimeSpend :one
UPDATE users
SET lifetime_spend = lifetime_spend + $2,
    updated_at = NOW()
WHERE id = $1
RETURNING id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at;

-- name: UpgradeUserRole :one
UPDATE users
SET role = $2,
    updated_at = NOW()
WHERE id = $1
RETURNING id, full_name, username, wa_number, password_hash, role, status, wa_promo_opt_in, lifetime_spend, avatar_url, created_at, updated_at;
