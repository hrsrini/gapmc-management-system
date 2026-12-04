-- 092: Four location dimensions on IOMS receipts (Active Login / Collection / Accounting / Original).
-- Backfill: all four = existing yard_id.

ALTER TABLE gapmc.ioms_receipts
  ADD COLUMN IF NOT EXISTS active_login_location_id text,
  ADD COLUMN IF NOT EXISTS collection_location_id text,
  ADD COLUMN IF NOT EXISTS accounting_location_id text,
  ADD COLUMN IF NOT EXISTS original_transaction_location_id text,
  ADD COLUMN IF NOT EXISTS collection_account_id text,
  ADD COLUMN IF NOT EXISTS parent_transaction_id text;

UPDATE gapmc.ioms_receipts
SET
  active_login_location_id = COALESCE(active_login_location_id, yard_id),
  collection_location_id = COALESCE(collection_location_id, yard_id),
  accounting_location_id = COALESCE(accounting_location_id, yard_id),
  original_transaction_location_id = COALESCE(original_transaction_location_id, yard_id)
WHERE
  active_login_location_id IS NULL
  OR collection_location_id IS NULL
  OR accounting_location_id IS NULL
  OR original_transaction_location_id IS NULL;

CREATE INDEX IF NOT EXISTS ioms_receipts_collection_location_idx
  ON gapmc.ioms_receipts (collection_location_id);

CREATE INDEX IF NOT EXISTS ioms_receipts_accounting_location_idx
  ON gapmc.ioms_receipts (accounting_location_id);

CREATE INDEX IF NOT EXISTS ioms_receipts_active_login_location_idx
  ON gapmc.ioms_receipts (active_login_location_id);

CREATE INDEX IF NOT EXISTS ioms_receipts_original_transaction_location_idx
  ON gapmc.ioms_receipts (original_transaction_location_id);
