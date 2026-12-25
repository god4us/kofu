-- name: GetAdminDashboardKPIs :one
SELECT
    COALESCE((
        SELECT SUM(grand_total)::bigint
        FROM orders
        WHERE status IN ('PAID', 'PROCESSED', 'SHIPPED', 'COMPLETED')
          AND COALESCE(paid_at, created_at) >= sqlc.arg('today_start')::timestamptz
    ), 0)::bigint AS revenue_today,
    (
        SELECT COUNT(*)::bigint
        FROM orders
        WHERE status IN ('PAID', 'PROCESSED')
    ) AS orders_to_process,
    (
        SELECT COUNT(*)::bigint
        FROM orders
        WHERE status = 'SHIPPED' AND is_auto_complete_held = TRUE
    ) AS held_orders_count,
    (
        SELECT COUNT(*)::bigint
        FROM users
        WHERE role = 'MEMBER_VIP' AND status = 'ACTIVE'
    ) AS total_vip_members,
    (
        SELECT COUNT(*)::bigint
        FROM users
        WHERE role IN ('MEMBER', 'MEMBER_VIP')
          AND status = 'ACTIVE'
          AND wa_promo_opt_in = TRUE
    ) AS wa_opt_in_count,
    (
        SELECT COUNT(*)::bigint
        FROM product_variants pv
        INNER JOIN products p ON p.id = pv.product_id
        WHERE pv.is_active = TRUE AND p.is_active = TRUE AND pv.stock_qty <= 3
    ) AS low_stock_sku_count;

-- name: ListAdminLowStockVariants :many
SELECT
    pv.id AS variant_id,
    pv.product_id,
    p.name AS product_name,
    p.slug AS product_slug,
    pv.sku,
    pv.color_name,
    pv.size_label,
    pv.stock_qty
FROM product_variants pv
INNER JOIN products p ON p.id = pv.product_id
WHERE pv.is_active = TRUE AND p.is_active = TRUE AND pv.stock_qty <= 3
ORDER BY pv.stock_qty ASC, p.name ASC, pv.size_label ASC
LIMIT $1;

-- name: ListAdminRecentOrders :many
SELECT
    o.id,
    o.order_number,
    o.status,
    o.grand_total,
    o.is_auto_complete_held,
    o.created_at,
    u.full_name AS customer_name,
    u.wa_number AS customer_wa
FROM orders o
INNER JOIN users u ON u.id = o.user_id
ORDER BY o.created_at DESC
LIMIT $1;
