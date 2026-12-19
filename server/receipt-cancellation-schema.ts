import { sql } from "drizzle-orm";
import { db } from "./db";

let ensurePromise: Promise<void> | null = null;

/** Additive IRCAR tables and receipt columns. Safe to run on every startup. */
export function ensureReceiptCancellationSchema(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = applySchema().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

async function applySchema(): Promise<void> {
  await db.execute(sql`ALTER TABLE gapmc.ioms_receipts ADD COLUMN IF NOT EXISTS cancellation_status text`);
  await db.execute(sql`ALTER TABLE gapmc.ioms_receipts ADD COLUMN IF NOT EXISTS cancellation_ref text`);
  await db.execute(sql`ALTER TABLE gapmc.ioms_receipts ADD COLUMN IF NOT EXISTS cancellation_request_id text`);
  await db.execute(sql`ALTER TABLE gapmc.ioms_receipts ADD COLUMN IF NOT EXISTS reversal_ref text`);
  await db.execute(sql`ALTER TABLE gapmc.ioms_receipts ADD COLUMN IF NOT EXISTS cancelled_at text`);
  await db.execute(sql`ALTER TABLE gapmc.ioms_receipts ADD COLUMN IF NOT EXISTS cancelled_approved_by_name text`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gapmc.receipt_cancellation_sequence (
      series text NOT NULL,
      financial_year text NOT NULL,
      last_seq integer NOT NULL DEFAULT 0,
      PRIMARY KEY (series, financial_year)
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gapmc.receipt_cancellation_request (
      id text PRIMARY KEY,
      request_no text UNIQUE,
      receipt_id text NOT NULL,
      receipt_no text NOT NULL,
      generated_by_user_id text,
      generated_by_employee_id text,
      office text,
      location_id text,
      case_type text,
      reason_category text,
      reason text,
      employee_explanation text,
      email_date text,
      application_date text,
      declaration_no_money boolean DEFAULT false,
      declaration_not_deposited boolean DEFAULT false,
      declaration_cheque boolean DEFAULT false,
      declaration_online boolean DEFAULT false,
      status text NOT NULL,
      initiated_by text,
      initiated_at text,
      verified_by text,
      verified_at text,
      verifier_remark text,
      verifier_checklist_json text,
      decided_by text,
      decided_at text,
      decision_reason text,
      cancellation_ref text,
      reversal_ref text,
      cancelled_at text,
      created_by text NOT NULL,
      created_at text NOT NULL,
      updated_at text NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS receipt_cancellation_one_open_per_receipt
    ON gapmc.receipt_cancellation_request (receipt_id)
    WHERE status IN ('Draft', 'PendingVerification', 'Returned', 'VerifiedPendingApproval')
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gapmc.receipt_cancellation_document (
      id text PRIMARY KEY,
      request_id text NOT NULL,
      document_type text NOT NULL,
      file_name text NOT NULL,
      file_path text NOT NULL,
      file_hash text NOT NULL,
      file_size integer NOT NULL,
      content_type text,
      uploaded_by text NOT NULL,
      uploaded_at text NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gapmc.receipt_cancellation_log (
      id text PRIMARY KEY,
      request_id text,
      receipt_id text,
      request_no text,
      action text NOT NULL,
      old_status text,
      new_status text,
      user_id text,
      login_id text,
      designation text,
      remark text,
      ip text,
      created_at text NOT NULL
    )
  `);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS gapmc.accounting_reversal (
      id text PRIMARY KEY,
      reversal_ref text NOT NULL UNIQUE,
      original_entry_id text NOT NULL,
      request_id text NOT NULL,
      receipt_id text NOT NULL,
      amount double precision NOT NULL,
      posted_at text NOT NULL,
      posted_by text NOT NULL
    )
  `);

  await db.execute(sql`
    INSERT INTO gapmc.role_menu_permissions (
      role_id, menu_key, can_menu_access, can_read, can_create, can_update, can_delete, can_approve, updated_at
    )
    SELECT role_id, 'm05_receipt_cancellation', can_menu_access, can_read, can_create, can_update, false, can_approve, NOW()::text
    FROM gapmc.role_menu_permissions
    WHERE menu_key IN ('m05_deposit_register', 'm05_ioms_receipts')
    ON CONFLICT (role_id, menu_key) DO NOTHING
  `);
  await db.execute(sql`
    INSERT INTO gapmc.role_menu_permissions (
      role_id, menu_key, can_menu_access, can_read, can_create, can_update, can_delete, can_approve, updated_at
    )
    SELECT role_id, 'm05_cancellation_register', can_menu_access, can_read, false, false, false, false, NOW()::text
    FROM gapmc.role_menu_permissions
    WHERE menu_key IN ('m05_deposit_register', 'm05_ioms_receipts')
    ON CONFLICT (role_id, menu_key) DO NOTHING
  `);
}
