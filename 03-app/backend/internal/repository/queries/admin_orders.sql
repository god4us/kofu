-- name: ListAdminOrders :many
SELECT
    o.id, o.order_number, o.user_id, o.status, o.applied_tier,
    o.subtotal, o.discount_amount, o.shipping_cost, o.grand_total, o.exp_eligible_amount,
    o.voucher_id, o.voucher_code_snapshot, o.notes, o.shipping_address_json,
    o.courier_code, o.courier_name, o.courier_service, o.tracking_number,
    o.estimated_delivery_days, o.expires_at, o.paid_at, o.shipped_at, o.auto_complete_at,
    o.is_auto_complete_held, o.hold_reason, o.completed_at, o.cancelled_at, o.cancel_reason,
    o.version, o.created_at, o.updated_at,
    u.full_name AS customer_name,
    u.username AS customer_username,
    u.wa_number AS customer_wa
FROM orders o
INNER JOIN users u ON u.id = o.user_id
WHERE (
    sqlc.narg('status_filter')::text IS NULL
    OR (UPPER(sqlc.narg('status_filter')) = 'HELD' AND o.status = 'SHIPPED' AND o.is_auto_complete_held = TRUE)
    OR (UPPER(sqlc.narg('status_filter')) <> 'HELD' AND o.status = UPPER(sqlc.narg('status_filter')))
)
  AND (
    sqlc.narg('q')::text IS NULL
    OR o.order_number ILIKE '%' || sqlc.narg('q') || '%'
    OR u.full_name ILIKE '%' || sqlc.narg('q') || '%'
    OR u.username ILIKE '%' || sqlc.narg('q') || '%'
    OR u.wa_number LIKE '%' || sqlc.narg('q') || '%'
    OR (sqlc.narg('q_wa')::text IS NOT NULL AND u.wa_number LIKE '%' || sqlc.narg('q_wa') || '%')
)
ORDER BY o.created_at DESC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountAdminOrders :one
SELECT COUNT(*)::bigint
FROM orders o
INNER JOIN users u ON u.id = o.user_id
WHERE (
    sqlc.narg('status_filter')::text IS NULL
    OR (UPPER(sqlc.narg('status_filter')) = 'HELD' AND o.status = 'SHIPPED' AND o.is_auto_complete_held = TRUE)
    OR (UPPER(sqlc.narg('status_filter')) <> 'HELD' AND o.status = UPPER(sqlc.narg('status_filter')))
)
  AND (
    sqlc.narg('q')::text IS NULL
    OR o.order_number ILIKE '%' || sqlc.narg('q') || '%'
    OR u.full_name ILIKE '%' || sqlc.narg('q') || '%'
    OR u.username ILIKE '%' || sqlc.narg('q') || '%'
    OR u.wa_number LIKE '%' || sqlc.narg('q') || '%'
    OR (sqlc.narg('q_wa')::text IS NOT NULL AND u.wa_number LIKE '%' || sqlc.narg('q_wa') || '%')
);

-- name: AdminProcessOrder :one
UPDATE orders
SET status = 'PROCESSED',
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND version = $2 AND status = 'PAID'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: AdminShipOrder :one
UPDATE orders
SET status = 'SHIPPED',
    courier_code = $3,
    courier_name = $4,
    courier_service = $5,
    tracking_number = $6,
    estimated_delivery_days = $7,
    shipped_at = $8,
    auto_complete_at = $9,
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND version = $2 AND status = 'PROCESSED'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: AdminHoldOrder :one
UPDATE orders
SET is_auto_complete_held = $3,
    hold_reason = $4,
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND version = $2 AND status = 'SHIPPED'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: AdminCompleteOrder :one
UPDATE orders
SET status = 'COMPLETED',
    is_auto_complete_held = FALSE,
    completed_at = NOW(),
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND version = $2 AND status = 'SHIPPED'
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;

-- name: AdminCancelOrder :one
UPDATE orders
SET status = 'CANCELLED',
    is_auto_complete_held = FALSE,
    cancelled_at = NOW(),
    cancel_reason = $3,
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND version = $2 AND status IN ('PENDING_PAYMENT', 'PAID', 'PROCESSED', 'SHIPPED')
RETURNING id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at;
