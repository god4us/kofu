-- name: CreateTierHistory :one
INSERT INTO tier_histories (
    user_id,
    old_role,
    new_role,
    trigger_type,
    order_id,
    changed_by,
    reason
) VALUES (
    $1, $2, $3, $4, $5, $6, $7
)
RETURNING id, user_id, old_role, new_role, trigger_type, order_id, changed_by, reason, created_at;

-- name: ListTierHistoriesByUser :many
SELECT id, user_id, old_role, new_role, trigger_type, order_id, changed_by, reason, created_at
FROM tier_histories
WHERE user_id = $1
ORDER BY created_at DESC;
