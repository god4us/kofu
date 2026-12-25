-- name: ListAllBanners :many
SELECT id, badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active, updated_at
FROM cms_banners
ORDER BY sort_order ASC, updated_at DESC;

-- name: GetBannerByID :one
SELECT id, badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active, updated_at
FROM cms_banners
WHERE id = $1;

-- name: CreateBanner :one
INSERT INTO cms_banners (badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
RETURNING id, badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active, updated_at;

-- name: UpdateBanner :one
UPDATE cms_banners
SET badge_text = $2,
    title = $3,
    subtitle = $4,
    cta_label = $5,
    cta_href = $6,
    image_url_desktop = $7,
    image_url_mobile = $8,
    sort_order = $9,
    is_active = $10,
    updated_at = NOW()
WHERE id = $1
RETURNING id, badge_text, title, subtitle, cta_label, cta_href, image_url_desktop, image_url_mobile, sort_order, is_active, updated_at;

-- name: DeleteBanner :execrows
DELETE FROM cms_banners WHERE id = $1;

-- name: ListAllFAQs :many
SELECT id, category, question, answer, sort_order, is_active, updated_at
FROM cms_faqs
ORDER BY sort_order ASC, updated_at DESC;

-- name: GetFAQByID :one
SELECT id, category, question, answer, sort_order, is_active, updated_at
FROM cms_faqs
WHERE id = $1;

-- name: CreateFAQ :one
INSERT INTO cms_faqs (category, question, answer, sort_order, is_active)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, category, question, answer, sort_order, is_active, updated_at;

-- name: UpdateFAQ :one
UPDATE cms_faqs
SET category = $2,
    question = $3,
    answer = $4,
    sort_order = $5,
    is_active = $6,
    updated_at = NOW()
WHERE id = $1
RETURNING id, category, question, answer, sort_order, is_active, updated_at;

-- name: DeleteFAQ :execrows
DELETE FROM cms_faqs WHERE id = $1;

-- name: ListAllCategories :many
SELECT id, name, slug, image_url, sort_order, is_active, created_at
FROM categories
ORDER BY sort_order ASC, name ASC;

-- name: GetCategoryByID :one
SELECT id, name, slug, image_url, sort_order, is_active, created_at
FROM categories
WHERE id = $1;

-- name: CreateCategory :one
INSERT INTO categories (name, slug, image_url, sort_order, is_active)
VALUES ($1, $2, $3, $4, $5)
RETURNING id, name, slug, image_url, sort_order, is_active, created_at;

-- name: UpdateCategory :one
UPDATE categories
SET name = $2,
    slug = $3,
    image_url = $4,
    sort_order = $5,
    is_active = $6
WHERE id = $1
RETURNING id, name, slug, image_url, sort_order, is_active, created_at;

-- name: DeleteCategory :execrows
DELETE FROM categories WHERE id = $1;

-- name: ListAllSizeGuides :many
SELECT id, name, columns_json, rows_json, notes, updated_at
FROM size_guides
ORDER BY name ASC;

-- name: CreateSizeGuide :one
INSERT INTO size_guides (name, columns_json, rows_json, notes)
VALUES ($1, $2, $3, $4)
RETURNING id, name, columns_json, rows_json, notes, updated_at;

-- name: UpdateSizeGuide :one
UPDATE size_guides
SET name = $2,
    columns_json = $3,
    rows_json = $4,
    notes = $5,
    updated_at = NOW()
WHERE id = $1
RETURNING id, name, columns_json, rows_json, notes, updated_at;

-- name: DeleteSizeGuide :execrows
DELETE FROM size_guides WHERE id = $1;
