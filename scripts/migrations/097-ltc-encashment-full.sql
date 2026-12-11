-- HR Leave: LTC & Leave Encashment (Parts A, B, C, D)
-- Stores encashment period, scanned LTC form, Accounts Section A & B decisions/orders,
-- generated Order 2 metadata, and idempotent processing lock.

ALTER TABLE gapmc.leave_requests
  ADD COLUMN IF NOT EXISTS encashment_from_date TEXT,
  ADD COLUMN IF NOT EXISTS encashment_to_date TEXT,
  ADD COLUMN IF NOT EXISTS encashment_days INTEGER,
  ADD COLUMN IF NOT EXISTS ltc_form_file_url TEXT,
  ADD COLUMN IF NOT EXISTS ltc_form_file_name TEXT,
  ADD COLUMN IF NOT EXISTS ltc_status TEXT,
  ADD COLUMN IF NOT EXISTS ltc_order_no TEXT,
  ADD COLUMN IF NOT EXISTS ltc_order_date TEXT,
  ADD COLUMN IF NOT EXISTS ltc_order_file_url TEXT,
  ADD COLUMN IF NOT EXISTS ltc_order_file_name TEXT,
  ADD COLUMN IF NOT EXISTS encashment_status TEXT,
  ADD COLUMN IF NOT EXISTS encashment_order_no TEXT,
  ADD COLUMN IF NOT EXISTS encashment_order_date TEXT,
  ADD COLUMN IF NOT EXISTS encashment_order_file_url TEXT,
  ADD COLUMN IF NOT EXISTS encashment_order_file_name TEXT,
  ADD COLUMN IF NOT EXISTS generated_encashment_order_no TEXT,
  ADD COLUMN IF NOT EXISTS generated_encashment_order_date TEXT,
  ADD COLUMN IF NOT EXISTS generated_encashment_order_file_url TEXT,
  ADD COLUMN IF NOT EXISTS generated_encashment_order_doc_id TEXT,
  ADD COLUMN IF NOT EXISTS encashment_processed BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS encashment_processed_at TEXT,
  ADD COLUMN IF NOT EXISTS encashment_processed_by TEXT,
  ADD COLUMN IF NOT EXISTS encashment_service_book_entry_id TEXT;
