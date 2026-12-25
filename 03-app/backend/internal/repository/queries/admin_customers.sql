-- name: ListAdminCustomers :many
SELECT
    u.id,
    u.full_name,
    u.username,
    u.wa_number,
    u.role,
    u.status,
    u.wa_promo_opt_in,
    u.lifetime_spend,
    u.avatar_url,
    u.created_at,
    u.updated_at,
    (SELECT COUNT(*)::bigint FROM orders o WHERE o.user_id = u.id) AS total_orders
FROM users u
WHERE u.role IN ('MEMBER', 'MEMBER_VIP')
  AND (sqlc.narg('role_filter')::text IS NULL OR u.role = UPPER(sqlc.narg('role_filter')))
  AND (sqlc.narg('opt_in')::boolean IS NULL OR u.wa_promo_opt_in = sqlc.narg('opt_in'))
  AND (
    sqlc.narg('q')::text IS NULL
    OR u.full_name ILIKE '%' || sqlc.narg('q') || '%'
    OR u.username ILIKE '%' || sqlc.narg('q') || '%'
    OR u.wa_number LIKE '%' || sqlc.narg('q') || '%'
    OR (sqlc.narg('q_wa')::text IS NOT NULL AND u.wa_number LIKE '%' || sqlc.narg('q_wa') || '%')
  )
ORDER BY u.created_at DESC, u.id ASC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountAdminCustomers :one
SELECT COUNT(*)::bigint
FROM users u
WHERE u.role IN ('MEMBER', 'MEMBER_VIP')
  AND (sqlc.narg('role_filter')::text IS NULL OR u.role = UPPER(sqlc.narg('role_filter')))
  AND (sqlc.narg('opt_in')::boolean IS NULL OR u.wa_promo_opt_in = sqlc.narg('opt_in'))
  AND (
    sqlc.narg('q')::text IS NULL
    OR u.full_name ILIKE '%' || sqlc.narg('q') || '%'
    OR u.username ILIKE '%' || sqlc.narg('q') || '%'
    OR u.wa_number LIKE '%' || sqlc.narg('q') || '%'
    OR (sqlc.narg('q_wa')::text IS NOT NULL AND u.wa_number LIKE '%' || sqlc.narg('q_wa') || '%')
  );

-- name: GetAdminCustomerSummary :one
SELECT
    COUNT(*) FILTER (WHERE status = 'ACTIVE')::bigint AS total_active,
    COUNT(*) FILTER (WHERE status = 'ACTIVE' AND role = 'MEMBER_VIP')::bigint AS total_vip,
    COUNT(*) FILTER (WHERE status = 'ACTIVE' AND wa_promo_opt_in = TRUE)::bigint AS total_opt_in
FROM users
WHERE role IN ('MEMBER', 'MEMBER_VIP');

-- name: ListCustomersForWaExport :many
SELECT full_name, username, wa_number, role, lifetime_spend
FROM users
WHERE role IN ('MEMBER', 'MEMBER_VIP')
  AND status = 'ACTIVE'
  AND wa_promo_opt_in = TRUE
ORDER BY created_at DESC, username ASC;
