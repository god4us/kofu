-- name: ListActiveBanners :many
SELECT id, badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active, updated_at
FROM cms_banners
WHERE is_active = TRUE
ORDER BY sort_order ASC, updated_at DESC;

-- name: ListActiveCategories :many
SELECT id, name, slug, image_url, sort_order, is_active, created_at
FROM categories
WHERE is_active = TRUE
ORDER BY sort_order ASC, name ASC;

-- name: ListActiveFAQs :many
SELECT id, category, question, answer, sort_order, is_active, updated_at
FROM cms_faqs
WHERE is_active = TRUE
ORDER BY sort_order ASC, updated_at DESC;

-- name: GetSizeGuideByID :one
SELECT id, name, columns_json, rows_json, notes, updated_at
FROM size_guides
WHERE id = $1;

-- name: ListActiveProductsWithCategory :many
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
WHERE p.is_active = TRUE AND c.is_active = TRUE
ORDER BY p.created_at DESC, p.id ASC;

-- name: GetActiveProductBySlug :one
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
WHERE p.slug = $1 AND p.is_active = TRUE;

-- name: ListProductImagesByProductIDs :many
SELECT id, product_id, image_url, alt_text, sort_order, is_primary
FROM product_images
WHERE product_id = ANY($1::uuid[])
ORDER BY sort_order ASC, is_primary DESC, id ASC;

-- name: ListProductVariantsByProductIDs :many
SELECT id, product_id, sku, color_name, color_hex, size_label, weight_grams, price_regular, price_vip, stock_qty, is_active, updated_at
FROM product_variants
WHERE product_id = ANY($1::uuid[]) AND is_active = TRUE
ORDER BY price_regular ASC, size_label ASC, id ASC;

-- name: ListCatalogProducts :many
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
    p.updated_at,
    COALESCE(MIN(v.price_regular), 0)::bigint AS min_price_regular,
    COALESCE(MIN(v.price_vip), 0)::bigint AS min_price_vip,
    COALESCE(SUM(v.stock_qty), 0)::bigint AS total_stock
FROM products p
INNER JOIN categories c ON c.id = p.category_id
LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
WHERE p.is_active = TRUE
  AND c.is_active = TRUE
  AND (sqlc.narg('q')::text IS NULL OR p.name ILIKE '%' || sqlc.narg('q') || '%' OR p.description ILIKE '%' || sqlc.narg('q') || '%')
  AND (sqlc.narg('category_slug')::text IS NULL OR c.slug = sqlc.narg('category_slug'))
  AND (sqlc.narg('tag')::text IS NULL OR UPPER(p.tag) = UPPER(sqlc.narg('tag')))
  AND (sqlc.narg('size_label')::text IS NULL OR EXISTS (
      SELECT 1 FROM product_variants sv
      WHERE sv.product_id = p.id AND sv.is_active = TRUE AND UPPER(sv.size_label) = UPPER(sqlc.narg('size_label'))
  ))
  AND (sqlc.narg('release_phase')::text IS NULL OR (
      CASE
          WHEN p.vip_release_at IS NOT NULL AND sqlc.arg('now_time')::timestamptz < p.vip_release_at THEN 'COMING_SOON'
          WHEN p.public_release_at IS NOT NULL AND sqlc.arg('now_time')::timestamptz < p.public_release_at THEN 'VIP_EARLY_ACCESS'
          ELSE 'OPEN'
      END
  ) = UPPER(sqlc.narg('release_phase')))
GROUP BY p.id, c.name, c.slug
HAVING (sqlc.narg('in_stock_only')::boolean IS NULL OR sqlc.narg('in_stock_only') = FALSE OR COALESCE(SUM(v.stock_qty), 0) > 0)
ORDER BY
    CASE WHEN sqlc.arg('sort_by')::text = 'price_asc' THEN
        CASE WHEN sqlc.arg('is_vip')::boolean THEN COALESCE(MIN(v.price_vip), 0) ELSE COALESCE(MIN(v.price_regular), 0) END
    END ASC,
    CASE WHEN sqlc.arg('sort_by')::text = 'price_desc' THEN
        CASE WHEN sqlc.arg('is_vip')::boolean THEN COALESCE(MIN(v.price_vip), 0) ELSE COALESCE(MIN(v.price_regular), 0) END
    END DESC,
    CASE WHEN sqlc.arg('sort_by')::text = 'upcoming' THEN COALESCE(p.vip_release_at, p.public_release_at, '9999-12-31'::timestamptz) END ASC,
    p.created_at DESC,
    p.id ASC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountCatalogProducts :one
SELECT COUNT(*)::bigint FROM (
    SELECT p.id
    FROM products p
    INNER JOIN categories c ON c.id = p.category_id
    LEFT JOIN product_variants v ON v.product_id = p.id AND v.is_active = TRUE
    WHERE p.is_active = TRUE
      AND c.is_active = TRUE
      AND (sqlc.narg('q')::text IS NULL OR p.name ILIKE '%' || sqlc.narg('q') || '%' OR p.description ILIKE '%' || sqlc.narg('q') || '%')
      AND (sqlc.narg('category_slug')::text IS NULL OR c.slug = sqlc.narg('category_slug'))
      AND (sqlc.narg('tag')::text IS NULL OR UPPER(p.tag) = UPPER(sqlc.narg('tag')))
      AND (sqlc.narg('size_label')::text IS NULL OR EXISTS (
          SELECT 1 FROM product_variants sv
          WHERE sv.product_id = p.id AND sv.is_active = TRUE AND UPPER(sv.size_label) = UPPER(sqlc.narg('size_label'))
      ))
      AND (sqlc.narg('release_phase')::text IS NULL OR (
          CASE
              WHEN p.vip_release_at IS NOT NULL AND sqlc.arg('now_time')::timestamptz < p.vip_release_at THEN 'COMING_SOON'
              WHEN p.public_release_at IS NOT NULL AND sqlc.arg('now_time')::timestamptz < p.public_release_at THEN 'VIP_EARLY_ACCESS'
              ELSE 'OPEN'
          END
      ) = UPPER(sqlc.narg('release_phase')))
    GROUP BY p.id
    HAVING (sqlc.narg('in_stock_only')::boolean IS NULL OR sqlc.narg('in_stock_only') = FALSE OR COALESCE(SUM(v.stock_qty), 0) > 0)
) filtered;
