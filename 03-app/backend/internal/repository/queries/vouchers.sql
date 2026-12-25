-- name: ListActiveVouchers :many
SELECT id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at
FROM vouchers
WHERE is_active = TRUE AND starts_at <= $1 AND ends_at >= $1
ORDER BY ends_at ASC, code ASC;

-- name: GetVoucherByCode :one
SELECT id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at
FROM vouchers
WHERE UPPER(code) = UPPER($1);

-- name: GetVoucherByCodeForUpdate :one
SELECT id, code, title, description, discount_type, discount_value, max_discount, min_order_amount, target_role, starts_at, ends_at, is_active, created_at
FROM vouchers
WHERE UPPER(code) = UPPER($1)
FOR UPDATE;
