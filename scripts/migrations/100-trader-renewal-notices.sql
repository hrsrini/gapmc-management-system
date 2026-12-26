-- Trader licence Renewal Notice and Late Renewal Notice templates, batches, and history.
CREATE TABLE IF NOT EXISTS gapmc.trader_notice_templates (
  id TEXT PRIMARY KEY,
  notice_type TEXT NOT NULL,
  version INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  blob_key TEXT NOT NULL,
  placeholders_json TEXT NOT NULL,
  mapping_json TEXT NOT NULL,
  status TEXT NOT NULL,
  uploaded_by TEXT,
  uploaded_at TEXT NOT NULL,
  activated_by TEXT,
  activated_at TEXT
);

CREATE INDEX IF NOT EXISTS trader_notice_templates_type_idx
  ON gapmc.trader_notice_templates (notice_type, status);

CREATE TABLE IF NOT EXISTS gapmc.trader_notice_batches (
  id TEXT PRIMARY KEY,
  notice_type TEXT NOT NULL,
  current_market_year TEXT NOT NULL,
  renewal_market_year TEXT NOT NULL,
  notice_date TEXT NOT NULL,
  start_date TEXT,
  last_date TEXT,
  dues_upto TEXT,
  late_month TEXT,
  late_fee_date_1 TEXT,
  late_fee_date_2 TEXT,
  late_end_date TEXT,
  notice_year TEXT,
  location_id TEXT,
  status_filter TEXT NOT NULL,
  outside_schedule BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT,
  created_at TEXT NOT NULL,
  success_count INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS gapmc.trader_notices (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  licence_id TEXT NOT NULL,
  trader_name TEXT NOT NULL,
  firm_name TEXT,
  licence_no TEXT,
  location_name TEXT,
  notice_type TEXT NOT NULL,
  renewal_market_year TEXT NOT NULL,
  template_id TEXT,
  template_version INTEGER,
  status TEXT NOT NULL,
  failure_reason TEXT,
  warning_text TEXT,
  pdf_blob_key TEXT,
  file_name TEXT,
  generated_at TEXT NOT NULL,
  generated_by TEXT,
  regenerated_at TEXT,
  regenerated_by TEXT
);

CREATE INDEX IF NOT EXISTS trader_notices_batch_idx ON gapmc.trader_notices (batch_id);
CREATE INDEX IF NOT EXISTS trader_notices_history_idx
  ON gapmc.trader_notices (renewal_market_year, notice_type, licence_id);

INSERT INTO gapmc.role_menu_permissions (
  role_id, menu_key, can_menu_access, can_read, can_create, can_update, can_delete, can_approve, updated_at
)
SELECT role_id, 'm02_trader_notices', can_menu_access, can_read, can_create, can_update, false, false, NOW()::text
FROM gapmc.role_menu_permissions
WHERE menu_key = 'm02_licences'
ON CONFLICT (role_id, menu_key) DO NOTHING;

INSERT INTO gapmc.role_menu_permissions (
  role_id, menu_key, can_menu_access, can_read, can_create, can_update, can_delete, can_approve, updated_at
)
SELECT role_id, 'm02_trader_notice_templates', can_menu_access, can_read, can_update, can_update, false, false, NOW()::text
FROM gapmc.role_menu_permissions
WHERE menu_key = 'm02_licences'
  AND role_id IN (SELECT id FROM gapmc.roles WHERE tier = 'ADMIN')
ON CONFLICT (role_id, menu_key) DO NOTHING;
