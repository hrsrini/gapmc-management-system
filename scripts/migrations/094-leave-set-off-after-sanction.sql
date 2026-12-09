-- Freeze remaining EL set-off days after DA sanction for Sanction Order balance certificate (`300 (+1) days`).
ALTER TABLE gapmc.leave_requests
  ADD COLUMN IF NOT EXISTS set_off_days_after_sanction double precision;
