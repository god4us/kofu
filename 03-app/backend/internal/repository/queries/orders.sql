-- name: LockProductVariantsByIDs :many
SELECT
    pv.id,
    pv.product_id,
    pv.sku,
    pv.color_name,
    pv.color_hex,
    pv.size_label,
    pv.weight_grams,
    pv.price_regular,
    pv.price_vip,
    pv.stock_qty,
    pv.is_active AS variant_is_active,
    p.name AS product_name,
    p.slug AS product_slug,
    p.vip_release_at,
    p.public_release_at,
    p.is_active AS product_is_active
FROM product_variants pv
INNER JOIN products p ON p.id = pv.product_id
WHERE pv.id = ANY($1::uuid[])
ORDER BY pv.id ASC
FOR UPDATE OF pv;

-- name: DecrementVariantStock :execrows
UPDATE product_variants
SET stock_qty = stock_qty - $2,
    updated_at = NOW()
WHERE id = $1 AND stock_qty >= $2;

-- name: IncrementVariantStock :exec
UPDATE product_variants
SET stock_qty = stock_qty + $2,
    updated_at = NOW()
WHERE id = $1;

-- name: ClaimIdempotencyKey :execrows
INSERT INTO idempotency_keys (user_id, key, request_hash, expires_at)
VALUES ($1, $2, $3, $4)
ON CONFLICT (user_id, key) DO NOTHING;

-- name: GetIdempotencyKeyForUpdate :one
SELECT user_id, key, request_hash, response_status, response_body, expires_at, created_at
FROM idempotency_keys
WHERE user_id = $1 AND key = $2
FOR UPDATE;

-- name: CompleteIdempotencyKey :exec
UPDATE idempotency_keys
SET response_status = $3,
    response_body = $4
WHERE user_id = $1 AND key = $2;

-- name: DeleteIdempotencyKey :exec
DELETE FROM idempotency_keys
WHERE user_id = $1 AND key = $2;

-- name: CountActivePendingOrdersByUser :one
SELECT COUNT(*)::bigint
FROM orders
WHERE user_id = $1 AND status = 'PENDING_PAYMENT' AND expires_at > NOW();

-- name: CreateOrder :one
INSERT INTO orders (
    order_number,
    user_id,
    status,
    applied_tier,
    subtotal,
    discount_amount,
    shipping_cost,
    grand_total,
    exp_eligible_amount,
    voucher_id,
    voucher_code_snapshot,
    notes,
    shipping_address_json,
    courier_code,
    courier_name,
    courier_service,
    estimated_delivery_days,
    expires_at
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18
)
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: CreateOrderItem :one
INSERT INTO order_items (
    order_id,
    product_id,
    product_slug,
    variant_id,
    product_name_snapshot,
    sku_snapshot,
    color_snapshot,
    color_hex_snapshot,
    size_snapshot,
    image_url_snapshot,
    unit_price,
    qty,
    weight_grams,
    line_total
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14
)
RETURNING id, order_id, product_id, product_slug, variant_id, product_name_snapshot, sku_snapshot, color_snapshot, color_hex_snapshot, size_snapshot, image_url_snapshot, unit_price, qty, weight_grams, line_total;

-- name: CreatePayment :one
INSERT INTO payments (
    order_id,
    provider,
    method,
    external_id,
    amount,
    status,
    instruction_json,
    expires_at
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8
)
RETURNING id, order_id, provider, method, external_id, amount, status, instruction_json, raw_webhook_json, expires_at, paid_at, created_at, updated_at;

-- name: GetLatestPaymentByOrderID :one
SELECT id, order_id, provider, method, external_id, amount, status, instruction_json, raw_webhook_json, expires_at, paid_at, created_at, updated_at
FROM payments
WHERE order_id = $1
ORDER BY created_at DESC
LIMIT 1;

-- name: ListPaymentsByOrderIDs :many
SELECT id, order_id, provider, method, external_id, amount, status, instruction_json, raw_webhook_json, expires_at, paid_at, created_at, updated_at
FROM payments
WHERE order_id = ANY($1::uuid[])
ORDER BY created_at DESC;

-- name: UpdatePaymentSettled :exec
UPDATE payments
SET status = 'SETTLED',
    raw_webhook_json = COALESCE($2, raw_webhook_json),
    paid_at = COALESCE(paid_at, NOW()),
    updated_at = NOW()
WHERE order_id = $1;

-- name: UpdatePaymentStatus :exec
UPDATE payments
SET status = $2,
    raw_webhook_json = COALESCE($3, raw_webhook_json),
    updated_at = NOW()
WHERE order_id = $1;

-- name: GetOrderByID :one
SELECT id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at
FROM orders
WHERE id = $1;

-- name: GetOrderByIDForUpdate :one
SELECT id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at
FROM orders
WHERE id = $1
FOR UPDATE;

-- name: GetOrderByOrderNumberForUpdate :one
SELECT id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at
FROM orders
WHERE order_number = $1
FOR UPDATE;

-- name: ListOrdersByUser :many
SELECT id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at
FROM orders
WHERE user_id = $1
  AND status = ANY($2::text[])
ORDER BY created_at DESC
LIMIT $3 OFFSET $4;

-- name: CountOrdersByUser :one
SELECT COUNT(*)::bigint
FROM orders
WHERE user_id = $1
  AND status = ANY($2::text[]);

-- name: ListOrderItemsByOrderID :many
SELECT id, order_id, product_id, product_slug, variant_id, product_name_snapshot, sku_snapshot, color_snapshot, color_hex_snapshot, size_snapshot, image_url_snapshot, unit_price, qty, weight_grams, line_total
FROM order_items
WHERE order_id = $1
ORDER BY id ASC;

-- name: ListOrderItemsByOrderIDs :many
SELECT id, order_id, product_id, product_slug, variant_id, product_name_snapshot, sku_snapshot, color_snapshot, color_hex_snapshot, size_snapshot, image_url_snapshot, unit_price, qty, weight_grams, line_total
FROM order_items
WHERE order_id = ANY($1::uuid[])
ORDER BY id ASC;

-- name: UpdateOrderToPaid :one
UPDATE orders
SET status = 'PAID',
    paid_at = COALESCE(paid_at, NOW()),
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND status = 'PENDING_PAYMENT'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: UpdateOrderToCancelled :one
UPDATE orders
SET status = 'CANCELLED',
    cancelled_at = NOW(),
    cancel_reason = $2,
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND status = 'PENDING_PAYMENT'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: UpdateOrderToCompleted :one
UPDATE orders
SET status = 'COMPLETED',
    completed_at = NOW(),
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND status = 'SHIPPED'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;
