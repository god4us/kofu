-- name: CreateAuditLog :one
INSERT INTO audit_logs (
    actor_id,
    actor_name,
    actor_username,
    action,
    entity_type,
    entity_id,
    summary,
    before_json,
    after_json,
    reason,
    ip_address
) VALUES (
    $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11
)
RETURNING id, actor_id, actor_name, actor_username, action, entity_type, entity_id, summary, before_json, after_json, reason, ip_address, created_at;

-- name: ListAuditLogs :many
SELECT id, actor_id, actor_name, actor_username, action, entity_type, entity_id, summary, before_json, after_json, reason, ip_address, created_at
FROM audit_logs
WHERE (sqlc.narg('entity_type')::text IS NULL OR UPPER(entity_type) = UPPER(sqlc.narg('entity_type')))
  AND (sqlc.narg('action')::text IS NULL OR UPPER(action) = UPPER(sqlc.narg('action')))
ORDER BY created_at DESC
LIMIT sqlc.arg('limit_val')::int OFFSET sqlc.arg('offset_val')::int;

-- name: CountAuditLogs :one
SELECT COUNT(*)::bigint
FROM audit_logs
WHERE (sqlc.narg('entity_type')::text IS NULL OR UPPER(entity_type) = UPPER(sqlc.narg('entity_type')))
  AND (sqlc.narg('action')::text IS NULL OR UPPER(action) = UPPER(sqlc.narg('action')));
