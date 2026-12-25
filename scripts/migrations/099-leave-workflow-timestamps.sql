-- Leave application workflow timestamps: entered, verified, and approved.
ALTER TABLE gapmc.leave_requests
  ADD COLUMN IF NOT EXISTS created_at TEXT,
  ADD COLUMN IF NOT EXISTS verified_at TEXT,
  ADD COLUMN IF NOT EXISTS approved_at TEXT;

UPDATE gapmc.leave_requests lr
SET created_at = src.created_at
FROM (
  SELECT DISTINCT ON (record_id) record_id, created_at
  FROM gapmc.audit_log
  WHERE module = 'HR' AND action = 'Create'
  ORDER BY record_id, created_at ASC
) src
WHERE lr.id = src.record_id
  AND (lr.created_at IS NULL OR btrim(lr.created_at) = '');

UPDATE gapmc.leave_requests lr
SET verified_at = src.created_at
FROM (
  SELECT DISTINCT ON (record_id) record_id, created_at
  FROM gapmc.audit_log
  WHERE module = 'HR'
    AND action = 'Update'
    AND COALESCE(after_value->>'status', '') = 'Verified'
  ORDER BY record_id, created_at ASC
) src
WHERE lr.id = src.record_id
  AND (lr.verified_at IS NULL OR btrim(lr.verified_at) = '');

UPDATE gapmc.leave_requests lr
SET approved_at = src.created_at
FROM (
  SELECT DISTINCT ON (record_id) record_id, created_at
  FROM gapmc.audit_log
  WHERE module = 'HR'
    AND action = 'Update'
    AND COALESCE(after_value->>'status', '') = 'Approved'
  ORDER BY record_id, created_at ASC
) src
WHERE lr.id = src.record_id
  AND (lr.approved_at IS NULL OR btrim(lr.approved_at) = '');
