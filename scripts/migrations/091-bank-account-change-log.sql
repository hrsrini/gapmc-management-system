-- FR-RCP-010: append-only bank account master field change audit (Edit with reason).
CREATE TABLE IF NOT EXISTS gapmc.gaplmb_bank_account_change_log (
  id text PRIMARY KEY,
  bank_account_id text NOT NULL REFERENCES gapmc.gaplmb_bank_accounts(id) ON DELETE CASCADE,
  change_reason text NOT NULL,
  change_remarks text,
  previous_json text NOT NULL,
  new_json text NOT NULL,
  changed_by text,
  changed_at text NOT NULL
);

CREATE INDEX IF NOT EXISTS gaplmb_bank_account_change_log_account_idx
  ON gapmc.gaplmb_bank_account_change_log (bank_account_id, changed_at DESC);

COMMENT ON TABLE gapmc.gaplmb_bank_account_change_log IS
  'FR-RCP-010 append-only audit of Account No. / Bank / Branch / IFSC edits with mandatory reason.';
