-- name: ListAdminProducts :many
SELECT
    p.id,
    p.category_id,
    c.name AS category_name,
    c.slug AS category_slug,
    p.size_guide_id,
    p.name,
    p.slug,
    p.description,
    p.tag,
    p.vip_release_at,
    p.public_release_at,
    p.is_featured,
    p.is_bestseller,
    p.is_clearance,
    p.is_active,
    p.created_at,
    p.updated_at
FROM products p
INNER JOIN categories c ON c.id = p.category_id
WHERE (sqlc.narg('q')::text IS NULL OR p.name ILIKE '%' || sqlc.narg('q') || '%' OR p.slug ILIKE '%' || sqlc.narg('q') || '%')
  AND (sqlc.narg('category_id')::uuid IS NULL OR p.category_id = sqlc.narg('category_id'))
  AND (sqlc.narg('is_active')::boolean IS NULL OR p.is_active = sqlc.narg('is_active'))
ORDER BY p.updated_at DESC, p.id ASC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountAdminProducts :one
SELECT COUNT(*)::bigint
FROM products p
WHERE (sqlc.narg('q')::text IS NULL OR p.name ILIKE '%' || sqlc.narg('q') || '%' OR p.slug ILIKE '%' || sqlc.narg('q') || '%')
  AND (sqlc.narg('category_id')::uuid IS NULL OR p.category_id = sqlc.narg('category_id'))
  AND (sqlc.narg('is_active')::boolean IS NULL OR p.is_active = sqlc.narg('is_active'));

-- name: GetAdminProductByID :one
SELECT
    p.id,
    p.category_id,
    c.name AS category_name,
    c.slug AS category_slug,
    p.size_guide_id,
    p.name,
    p.slug,
    p.description,
    p.tag,
    p.vip_release_at,
    p.public_release_at,
    p.is_featured,
    p.is_bestseller,
    p.is_clearance,
    p.is_active,
    p.created_at,
    p.updated_at
FROM products p
INNER JOIN categories c ON c.id = p.category_id
WHERE p.id = $1;

-- name: ListAllProductVariantsByProductIDs :many
SELECT id, product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active, updated_at
FROM product_variants
WHERE product_id = ANY($1::uuid[])
ORDER BY price_regular ASC, size_label ASC, id ASC;

-- name: CreateAdminProduct :one
INSERT INTO products (
    category_id, size_guide_id, name, slug, description, tag,
    vip_release_at, public_release_at, is_featured, is_bestseller, is_clearance, is_active
) VALUES (
    $1, $2, $3, $4, $5, $6,
    $7, $8, $9, $10, $11, $12
)
RETURNING id, category_id, size_guide_id, name, slug, description, tag, vip_release_at, public_release_at, is_featured, is_bestseller, is_clearance, is_active, created_at, updated_at;

-- name: UpdateAdminProduct :one
UPDATE products
SET category_id = $2,
    size_guide_id = $3,
    name = $4,
    slug = $5,
    description = $6,
    tag = $7,
    vip_release_at = $8,
    public_release_at = $9,
    is_featured = $10,
    is_bestseller = $11,
    is_clearance = $12,
    is_active = $13,
    updated_at = NOW()
WHERE id = $1
RETURNING id, category_id, size_guide_id, name, slug, description, tag, vip_release_at, public_release_at, is_featured, is_bestseller, is_clearance, is_active, created_at, updated_at;

-- name: SetAdminProductActive :one
UPDATE products
SET is_active = $2,
    updated_at = NOW()
WHERE id = $1
RETURNING id, category_id, size_guide_id, name, slug, description, tag, vip_release_at, public_release_at, is_featured, is_bestseller, is_clearance, is_active, created_at, updated_at;

-- name: DeleteProductImagesByProductID :exec
DELETE FROM product_images
WHERE product_id = $1;

-- name: CreateProductImage :one
INSERT INTO product_images (product_id, image_url, alt_text, sort_order, is_primary)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, product_id, image_url, alt_text, sort_order, is_primary;

-- name: CreateProductVariant :one
INSERT INTO product_variants (
    product_id, sku, color_name, color_hex, size_label, weight_grams,
    price_regular, price_vip, stock_qty, is_active
) VALUES (
    $1, $2, $3, $4, $5, $6,
    $7, $8, $9, $10
)
RETURNING id, product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active, updated_at;

-- name: UpdateProductVariant :one
UPDATE product_variants
SET sku = $2,
    color_name = $3,
    color_hex = $4,
    size_label = $5,
    weight_grams = $6,
    price_regular = $7,
    price_vip = $8,
    stock_qty = $9,
    is_active = $10,
    updated_at = NOW()
WHERE id = $1 AND product_id = $11
RETURNING id, product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active, updated_at;
