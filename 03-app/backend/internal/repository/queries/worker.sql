-- name: LockExpiredPendingOrders :many
SELECT id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at
FROM orders
WHERE status = 'PENDING_PAYMENT' AND expires_at <= NOW()
ORDER BY expires_at ASC
LIMIT $1
FOR UPDATE SKIP LOCKED;

-- name: MarkOrderExpired :exec
UPDATE orders
SET status = 'EXPIRED',
    cancelled_at = NOW(),
    cancel_reason = 'Melewati batas waktu pembayaran',
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND status = 'PENDING_PAYMENT';

-- name: LockDueAutoCompleteOrders :many
SELECT id, order_number, user_id, status, applied_tier, subtotal, discount_amount, shipping_cost, grand_total, exp_eligible_amount, voucher_id, voucher_code_snapshot, notes, shipping_address_json, courier_code, courier_name, courier_service, tracking_number, estimated_delivery_days, expires_at, paid_at, shipped_at, auto_complete_at, is_auto_complete_held, hold_reason, completed_at, cancelled_at, cancel_reason, version, created_at, updated_at
FROM orders
WHERE status = 'SHIPPED'
  AND is_auto_complete_held = FALSE
  AND auto_complete_at IS NOT NULL
  AND auto_complete_at <= NOW()
ORDER BY auto_complete_at ASC
LIMIT $1
FOR UPDATE SKIP LOCKED;

-- name: MarkOrderAutoCompleted :exec
UPDATE orders
SET status = 'COMPLETED',
    completed_at = NOW(),
    version = version + 1,
    updated_at = NOW()
WHERE id = $1 AND status = 'SHIPPED' AND is_auto_complete_held = FALSE;

-- name: LockOldFailedOrdersForCleanup :many
SELECT id
FROM orders
WHERE status IN ('CANCELLED', 'EXPIRED')
  AND updated_at < $1
ORDER BY updated_at ASC
LIMIT $2
FOR UPDATE SKIP LOCKED;

-- name: DeleteOrdersByIDs :execrows
DELETE FROM orders
WHERE id = ANY($1::uuid[]);

-- name: DeleteExpiredIdempotencyKeys :execrows
DELETE FROM idempotency_keys
WHERE expires_at <= NOW();
