-- name: GetCartByUserID :one
SELECT id, user_id, updated_at
FROM carts
WHERE user_id = $1;

-- name: GetCartByUserIDForUpdate :one
SELECT id, user_id, updated_at
FROM carts
WHERE user_id = $1
FOR UPDATE;

-- name: CreateCart :one
INSERT INTO carts (user_id)
VALUES ($1)
ON CONFLICT (user_id) DO UPDATE SET updated_at = NOW()
RETURNING id, user_id, updated_at;

-- name: TouchCart :exec
UPDATE carts
SET updated_at = NOW()
WHERE id = $1;

-- name: ListCartItemsDetailed :many
SELECT
    ci.id AS cart_item_id,
    ci.cart_id,
    ci.variant_id,
    ci.qty,
    ci.updated_at,
    pv.sku,
    pv.color_name,
    pv.color_hex,
    pv.size_label,
    pv.weight_grams,
    pv.price_regular,
    pv.price_vip,
    pv.stock_qty,
    pv.is_active AS variant_is_active,
    p.id AS product_id,
    p.name AS product_name,
    p.slug AS product_slug,
    p.vip_release_at,
    p.public_release_at,
    p.is_active AS product_is_active,
    COALESCE((
        SELECT pi.image_url
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
        LIMIT 1
    ), '')::text AS image_url
FROM cart_items ci
INNER JOIN product_variants pv ON pv.id = ci.variant_id
INNER JOIN products p ON p.id = pv.product_id
WHERE ci.cart_id = $1
ORDER BY ci.updated_at DESC, ci.id ASC;

-- name: GetCartItemByVariant :one
SELECT id, cart_id, variant_id, qty, updated_at
FROM cart_items
WHERE cart_id = $1 AND variant_id = $2;

-- name: UpsertCartItem :one
INSERT INTO cart_items (cart_id, variant_id, qty)
VALUES ($1, $2, $3)
ON CONFLICT (cart_id, variant_id) DO UPDATE
SET qty = EXCLUDED.qty,
    updated_at = NOW()
RETURNING id, cart_id, variant_id, qty, updated_at;

-- name: UpdateCartItemQty :one
UPDATE cart_items
SET qty = $3,
    updated_at = NOW()
WHERE cart_id = $1 AND variant_id = $2
RETURNING id, cart_id, variant_id, qty, updated_at;

-- name: DeleteCartItemByVariant :execrows
DELETE FROM cart_items
WHERE cart_id = $1 AND variant_id = $2;

-- name: ClearCartItems :exec
DELETE FROM cart_items
WHERE cart_id = $1;

-- name: GetVariantWithProductByID :one
SELECT
    pv.id AS variant_id,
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
    p.is_active AS product_is_active,
    COALESCE((
        SELECT pi.image_url
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
        LIMIT 1
    ), '')::text AS image_url
FROM product_variants pv
INNER JOIN products p ON p.id = pv.product_id
WHERE pv.id = $1;

-- name: GetVariantsWithProductsByIDs :many
SELECT
    pv.id AS variant_id,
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
    p.is_active AS product_is_active,
    COALESCE((
        SELECT pi.image_url
        FROM product_images pi
        WHERE pi.product_id = p.id
        ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.id ASC
        LIMIT 1
    ), '')::text AS image_url
FROM product_variants pv
INNER JOIN products p ON p.id = pv.product_id
WHERE pv.id = ANY($1::uuid[]);
