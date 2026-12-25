-- name: GetAppSetting :one
SELECT key, value_json, updated_by, updated_at
FROM app_settings
WHERE key = $1;

-- name: ListAppSettings :many
SELECT key, value_json, updated_by, updated_at
FROM app_settings
ORDER BY key ASC;

-- name: UpsertAppSetting :exec
INSERT INTO app_settings (key, value_json, updated_by, updated_at)
VALUES ($1, $2, $3, NOW())
ON CONFLICT (key) DO UPDATE
SET value_json = EXCLUDED.value_json,
    updated_by = EXCLUDED.updated_by,
    updated_at = NOW();
