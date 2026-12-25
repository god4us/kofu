-- name: ListUserAddresses :many
SELECT id, user_id, label, recipient_name, phone, province_id, province_name,
       city_id, city_name, district_id, district_name, postal_code, address_detail,
       is_default, created_at, updated_at
FROM user_addresses
WHERE user_id = $1
ORDER BY is_default DESC, updated_at DESC;

-- name: GetUserAddressByID :one
SELECT id, user_id, label, recipient_name, phone, province_id, province_name,
       city_id, city_name, district_id, district_name, postal_code, address_detail,
       is_default, created_at, updated_at
FROM user_addresses
WHERE id = $1 AND user_id = $2;

-- name: CountUserAddresses :one
SELECT COUNT(*)::bigint
FROM user_addresses
WHERE user_id = $1;

-- name: UnsetUserDefaultAddress :exec
UPDATE user_addresses
SET is_default = FALSE,
    updated_at = NOW()
WHERE user_id = $1 AND is_default = TRUE;

-- name: CreateUserAddress :one
INSERT INTO user_addresses (
    user_id, label, recipient_name, phone, province_id, province_name,
    city_id, city_name, district_id, district_name, postal_code, address_detail, is_default
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
)
RETURNING id, user_id, label, recipient_name, phone, province_id, province_name,
          city_id, city_name, district_id, district_name, postal_code, address_detail,
          is_default, created_at, updated_at;

-- name: UpdateUserAddress :one
UPDATE user_addresses
SET label = $3,
    recipient_name = $4,
    phone = $5,
    province_id = $6,
    province_name = $7,
    city_id = $8,
    city_name = $9,
    district_id = $10,
    district_name = $11,
    postal_code = $12,
    address_detail = $13,
    is_default = $14,
    updated_at = NOW()
WHERE id = $1 AND user_id = $2
RETURNING id, user_id, label, recipient_name, phone, province_id, province_name,
          city_id, city_name, district_id, district_name, postal_code, address_detail,
          is_default, created_at, updated_at;

-- name: DeleteUserAddress :execrows
DELETE FROM user_addresses
WHERE id = $1 AND user_id = $2;

-- name: PromoteFirstAddressToDefault :exec
UPDATE user_addresses
SET is_default = TRUE,
    updated_at = NOW()
WHERE id = (
    SELECT ua.id FROM user_addresses AS ua
    WHERE ua.user_id = $1
    ORDER BY ua.updated_at DESC
    LIMIT 1
);
