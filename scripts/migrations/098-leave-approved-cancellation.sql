-- Leave cancellation of Approved leave: reason + cancellation order metadata.
ALTER TABLE gapmc.leave_requests
  ADD COLUMN IF NOT EXISTS cancel_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_order_no TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_order_date TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_order_pdf_url TEXT;
