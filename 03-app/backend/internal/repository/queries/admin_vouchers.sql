-- name: ListAdminVouchers :many
SELECT id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at
FROM vouchers
ORDER BY created_at DESC, code ASC;

-- name: GetVoucherByID :one
SELECT id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at
FROM vouchers
WHERE id = $1;

-- name: CreateVoucher :one
INSERT INTO vouchers (
    code, title, description, discount_type, discount_value,
    max_discount, min_order_amount, target_role, starts_at, ends_at, is_active
) VALUES (
    $1, $2, $3, $4, $5,
    $6, $7, $8, $9, $10, $11
)
RETURNING id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at;

-- name: UpdateVoucher :one
UPDATE vouchers
SET code = $2,
    title = $3,
    description = $4,
    discount_type = $5,
    discount_value = $6,
    max_discount = $7,
    min_order_amount = $8,
    target_role = $9,
    starts_at = $10,
    ends_at = $11,
    is_active = $12
WHERE id = $1
RETURNING id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at;

-- name: DeleteVoucher :execrows
DELETE FROM vouchers
WHERE id = $1;
