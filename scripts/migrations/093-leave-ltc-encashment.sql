-- Leave Application Form-1: Avail Leave Encashment when LTC is proposed (default false).
ALTER TABLE gapmc.leave_requests
  ADD COLUMN IF NOT EXISTS ltc_leave_encashment BOOLEAN DEFAULT FALSE;
