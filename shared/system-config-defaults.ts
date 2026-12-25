import { SMTP_EMAIL_CONFIG_DEFAULTS, SMTP_EMAIL_CONFIG_LABELS } from "./smtp-email-config";

/**
 * Canonical keys and defaults for gapmc.system_config (M-10 Admin → Config).
 * Keep in sync with seed-ioms-m10 and Admin Config UI.
 */
export const SYSTEM_CONFIG_DEFAULTS = {
  market_fee_percent: "1.00",
  /** M-04 / FR-AST-014 (phase-1): transaction window end date (ISO). After this date, transactions are hard-blocked when licence is expired. */
  market_transaction_window_end_iso: "2026-04-30",
  /** M-04: statutory deadline day of month for filing prior month return (default 7). */
  market_return_deadline_day: "7",
  /** M-04: penal interest rate % p.a. for late filing (simple daily; default 18% p.a.). */
  market_return_interest_percent_per_annum: "18",
  /** M-04 Returns PDF: Director name printed on last page. */
  market_return_director_name: "Ulhas Umarye",
  /** US-M04-004: warn when advance balance drops below this INR. */
  market_fee_advance_min_threshold_inr: "2000",
  msp_rate: "10.00",
  admin_charges: "0.00",
  /** Case E Check Post: refund validity hours from entry receipt generation (default 6). */
  case_e_sd_refund_validity_hours: "6",
  /** Case E Check Post: additional minutes (0–59) on top of hours. */
  case_e_sd_refund_validity_minutes: "0",
  /** Case E: upper cut-off (INR) for refundable Security Deposit (Market Fee). */
  case_e_sd_ceiling: "1000",
  /** Case E: non-refundable administrative charges (INR). */
  case_e_admin_charges: "100",
  licence_fee: "300.00",
  /** Legacy rent deposit opening balance migration: records on/before this date (ISO) are treated as migrated baseline (client: 31-Mar-2026). */
  rent_deposit_migration_cutoff: "2026-03-31",
  /** M-09: `per_yard` (default) or `central` (single HO-wide diary sequence). */
  dak_diary_sequence_scope: "per_yard",
  /** M-03: delayed rent interest % p.a. (simple; 10th-day grace every month, then 50%/100% slabs; default 15%). */
  rent_arrears_interest_percent_per_annum: "15",
  /** M-03: annual rent (monthly × 12) above this INR threshold triggers TDS when PAN is valid on licence (194-I style). */
  rent_tds_annual_threshold_inr: "240000",
  /** M-03: TDS % applied to monthly rent (pre-GST) when threshold exceeded and PAN valid. */
  rent_tds_rate_percent: "10",
  /** M-03: CGST % on taxable monthly rent (pre-GST); default half of 18% GST. */
  rent_invoice_cgst_percent: "9",
  /** M-03: SGST % on taxable monthly rent (pre-GST); default half of 18% GST. */
  rent_invoice_sgst_percent: "9",
  /** M-03 Sr.17: optional default % for “Adjust vs baseline” on rent revisions UI (0 = leave field empty). */
  rent_revision_suggested_percent: "0",
  /** M-08: when `true`, cron / HTTP AMC monthly bill job may create rows; Excel default is manual (`false`). */
  amc_monthly_auto_generate: "false",
  /** M-07: maintenance cost threshold (INR) above which a Work (M-08) link is required. */
  fleet_maintenance_work_order_threshold_inr: "20000",
  /** M-07: single-trip fuel filled (litres) above this triggers an alert flag in reports. */
  fleet_trip_fuel_alert_litres: "100",
  /** M-05 §8.4: working days before undeposited cash/cheque triggers overdue alert (default 2). */
  receipt_deposit_carry_forward_days: "2",
  /** M-05: allow unauthenticated receipt verify + public QR (`true` / `false`). Overridden if env `PUBLIC_RECEIPT_VERIFY_ENABLED=false`. */
  public_receipt_verify_enabled: "true",
  /** M-06: optional URL to GFR/treasury authority for expenditure heads (shown on voucher forms). */
  expenditure_head_authority_url: "",
  /** M-10 / reports: allow `format=xml` on `/api/ioms/reports/tally-export` (interchange v1). */
  tally_xml_export_enabled: "true",
  /** M-10 UI: JSON array of sidebar link paths (`href`) to hide app-wide (still enforced after RBAC). Default [] shows all links user may access. */
  ui_sidebar_hidden_hrefs_json: "[]",
  /** M-10 UI: show summary KPI cards on Dashboard (Total Traders, Active Invoices, Pending Receipts, Today's Collection). */
  ui_dashboard_show_kpi_cards: "true",
  /**
   * US-M10-003: MFA enforcement (TOTP) for privileged roles.
   * Default false for easier rollout; enable only when MFA setup process is ready for users.
   */
  mfa_privileged_enforced: "false",
  /** Cross-cutting (Q50): policy age in years for read-only retention counts — IOMS receipts (M-05). */
  data_retention_ioms_receipts_years: "10",
  /** Policy age in years for payment vouchers (M-06). */
  data_retention_payment_vouchers_years: "7",
  /** Policy age in years for Dak inward (M-09). */
  data_retention_dak_inward_years: "7",
  /** Policy age in years for Dak outward (M-09). */
  data_retention_dak_outward_years: "7",
  /** Policy age in years for `audit_log` rows (created_at). */
  data_retention_audit_log_years: "7",
  /** Policy age in years for HR `employees` rows (created_at date when present). */
  data_retention_employees_years: "10",
  /** Policy age in years for M-03 rent invoices (by period_month YYYY-MM vs cutoff month). */
  data_retention_rent_invoices_years: "8",
  /** Policy age in years for M-10 `land_records` (created_at). */
  data_retention_land_records_years: "15",
  /** Policy age in years for bug tickets (created_at). */
  data_retention_bug_tickets_years: "3",
  /** Policy age in years for M-04 purchase_transactions (transaction_date). */
  data_retention_purchase_transactions_years: "7",
  /** Policy age in years for M-04 check_post_inward (entry_date). */
  data_retention_check_post_inward_years: "7",
  /** Optional text appended to rent dishonour / reversal audit hints (e.g. typical bank charge note). */
  rent_dishonour_bank_charge_hint: "",
  /** Optional numeric reference for typical bank charge on dishonour (INR; shown in hints only, not posted). */
  rent_dishonour_bank_charge_inr: "0",
  /** Retention policy (years) for M-10 `users` rows (created_at date when present). */
  data_retention_users_years: "7",
  /**
   * Policy age in years for `public.session` (connect-pg-simple): rows with expire ≤ cutoff unix.
   * Count is 0 when the table does not exist (dev / memory session store).
   */
  data_retention_login_session_rows_years: "2",
  /** M-02 trader_licences.created_at (when present). */
  data_retention_trader_licences_years: "10",
  /** M-02 pre_receipts: coalesce(issued_at, updated_at) date. */
  data_retention_pre_receipts_years: "7",
  /** M-03 rent_deposit_ledger.entry_date. */
  data_retention_rent_deposit_ledger_years: "10",
  /** M-01 leave_requests.from_date (application window start). */
  data_retention_leave_requests_years: "10",
  /** M-02 trader_blocking_log.actioned_at. */
  data_retention_trader_blocking_log_years: "7",
  /**
   * M-01 TA/DA: JSON array of entitlement rows (pay level band, train class, DA A/B city INR/day, hotel ceilings).
   * Default matches workbook "TADA Entitlement Matrix" (rates admin-editable).
   */
  ta_da_entitlement_json:
    '[{"payLevel":"1-5","trainClass":"Sleeper / 3AC","daA":500,"daB":300,"hotelA":1000,"hotelB":800},{"payLevel":"6-8","trainClass":"AC 3 Tier","daA":800,"daB":500,"hotelA":2250,"hotelB":1500},{"payLevel":"9-11","trainClass":"AC 2 Tier","daA":1200,"daB":800,"hotelA":4500,"hotelB":3000},{"payLevel":"12-13","trainClass":"AC 1st Class","daA":1500,"daB":1000,"hotelA":7500,"hotelB":4500},{"payLevel":"14+","trainClass":"AC 1st / Air (Economy)","daA":2000,"daB":1200,"hotelA":10000,"hotelB":6000}]',
  /** M-01 Leave: EL credit per half-year (days) — credited on 1 Jan and 1 Jul. */
  leave_el_credit_half_year_days: "15",
  /** M-01 Leave: CL credit per calendar year (days) for non-PwD — credited on 1 Jan; unused lapses on 31 Dec. */
  leave_cl_credit_year_days: "8",
  /** M-01 Leave: CL credit per calendar year (days) for Persons with Disabilities (PwD / PwBD). */
  leave_cl_credit_year_days_pwd: "12",
  /** M-01 Leave: HPL credit per half-year (days) — credited on 1 Jan and 1 Jul (10 × 2 = 20 / year). */
  leave_hpl_credit_half_year_days: "10",
  /** M-01 Leave: EL balance cap (days) for warning. */
  leave_el_cap_days: "300",
  /** M-01 Leave: JSON array of holiday ISO dates (YYYY-MM-DD). @deprecated Use hr_holidays table instead. */
  leave_holidays_json: "[]",
  /** M-01 Leave: weekly offs JSON — location-type → day numbers (0=Sun..6=Sat). Default: Yard/HO = Sat+Sun; Checkpost = none. */
  leave_weekly_offs_json: '{"default":[0,6],"Checkpost":[]}',
  /** M-01 Leave: RH credit / entitlement per calendar year (days) — credited on 1 Jan; unused lapses on 31 Dec. */
  leave_rh_entitlement_per_year: "2",
  /** M-01 Leave: Special Holiday credit per calendar year (days) — credited on 1 Jan; unused lapses on 31 Dec. */
  leave_spl_h_credit_year_days: "0",
  /** M-01 Leave: ML default days. */
  leave_ml_default_days: "180",
  /** M-01 Leave: PL default days. */
  leave_pl_default_days: "15",
  /** M-01 Leave: CCL lifetime cap (days). */
  leave_ccl_lifetime_cap_days: "730",
  /** M-01 Leave: Sanction Order signatory name. */
  leave_order_signatory_name: "",
  /** M-01 Leave: Sanction Order signatory designation. */
  leave_order_signatory_designation: "Secretary",
  /** M-01 Leave: upload max size bytes for supporting documents. */
  leave_doc_max_size_bytes: "5242880",
  /**
   * HO section → email map for sanction-order copies when employee is posted at HO.
   * JSON object: { "Accounts": "accounts@example.gov.in", "Admin": "admin@example.gov.in" }
   */
  leave_ho_section_emails_json: "{}",
  /** EL set-off threshold: when balance > this and < cap, half-year credit is kept separately. */
  leave_el_setoff_threshold_days: "285",
  /**
   * M-01 HR: SHA256-HMAC key for Aadhaar fingerprint (BR-EMP-09). Stored in DB; never exposed on GET /api/system/config.
   * Env AADHAAR_HMAC_SECRET is used only when this value is empty (legacy / bootstrap).
   */
  aadhaar_hmac_secret: "",
  ...SMTP_EMAIL_CONFIG_DEFAULTS,
} as const;

export type SystemConfigKey = keyof typeof SYSTEM_CONFIG_DEFAULTS;

/** Omitted from GET /api/system/config so non-admin sessions never receive secrets. */
export const SYSTEM_CONFIG_KEYS_SENSITIVE: readonly SystemConfigKey[] = ["aadhaar_hmac_secret", "smtp_pass"];

/** Stable field order for Admin Config UI and server validation. */
export const SYSTEM_CONFIG_KEYS: SystemConfigKey[] = [
  "market_fee_percent",
  "market_transaction_window_end_iso",
  "market_return_deadline_day",
  "market_return_interest_percent_per_annum",
  "market_return_director_name",
  "market_fee_advance_min_threshold_inr",
  "msp_rate",
  "admin_charges",
  "case_e_sd_refund_validity_hours",
  "case_e_sd_refund_validity_minutes",
  "case_e_sd_ceiling",
  "case_e_admin_charges",
  "licence_fee",
  "rent_deposit_migration_cutoff",
  "dak_diary_sequence_scope",
  "rent_arrears_interest_percent_per_annum",
  "rent_tds_annual_threshold_inr",
  "rent_tds_rate_percent",
  "rent_invoice_cgst_percent",
  "rent_invoice_sgst_percent",
  "rent_revision_suggested_percent",
  "amc_monthly_auto_generate",
  "fleet_maintenance_work_order_threshold_inr",
  "fleet_trip_fuel_alert_litres",
  "receipt_deposit_carry_forward_days",
  "public_receipt_verify_enabled",
  "expenditure_head_authority_url",
  "tally_xml_export_enabled",
  "ui_sidebar_hidden_hrefs_json",
  "ui_dashboard_show_kpi_cards",
  "mfa_privileged_enforced",
  "data_retention_ioms_receipts_years",
  "data_retention_payment_vouchers_years",
  "data_retention_dak_inward_years",
  "data_retention_dak_outward_years",
  "data_retention_audit_log_years",
  "data_retention_employees_years",
  "data_retention_rent_invoices_years",
  "data_retention_land_records_years",
  "data_retention_bug_tickets_years",
  "data_retention_purchase_transactions_years",
  "data_retention_check_post_inward_years",
  "rent_dishonour_bank_charge_hint",
  "rent_dishonour_bank_charge_inr",
  "data_retention_users_years",
  "data_retention_login_session_rows_years",
  "data_retention_trader_licences_years",
  "data_retention_pre_receipts_years",
  "data_retention_rent_deposit_ledger_years",
  "data_retention_leave_requests_years",
  "data_retention_trader_blocking_log_years",
  "ta_da_entitlement_json",
  "leave_el_credit_half_year_days",
  "leave_cl_credit_year_days",
  "leave_cl_credit_year_days_pwd",
  "leave_hpl_credit_half_year_days",
  "leave_el_cap_days",
  "leave_holidays_json",
  "leave_weekly_offs_json",
  "leave_rh_entitlement_per_year",
  "leave_spl_h_credit_year_days",
  "leave_ml_default_days",
  "leave_pl_default_days",
  "leave_ccl_lifetime_cap_days",
  "leave_order_signatory_name",
  "leave_order_signatory_designation",
  "leave_doc_max_size_bytes",
  "leave_ho_section_emails_json",
  "leave_el_setoff_threshold_days",
  "aadhaar_hmac_secret",
];

export const SYSTEM_CONFIG_LABELS: Record<SystemConfigKey, string> = {
  market_fee_percent: "Market Fee %",
  market_transaction_window_end_iso: "M-04: licence expiry transaction window end date (ISO)",
  market_return_deadline_day: "M-04 Returns: deadline day of month (1–28; default 7)",
  market_return_interest_percent_per_annum: "M-04 Returns: late interest % p.a. (simple daily; default 18)",
  market_return_director_name: "M-04 Returns PDF: Director name on monthly return",
  market_fee_advance_min_threshold_inr: "M-04 Advance: low-balance threshold (INR; default 2000)",
  msp_rate: "MSP Rate",
  admin_charges: "Admin Charges",
  case_e_sd_refund_validity_hours: "Check Post SD (Market Fee): refund validity hours (default 6)",
  case_e_sd_refund_validity_minutes: "Check Post SD (Market Fee): refund validity minutes 0–59",
  case_e_sd_ceiling: "Check Post SD (Market Fee): max refundable deposit INR (default 1000)",
  case_e_admin_charges: "Check Post: Administrative charges INR (non-refundable; default 100)",
  licence_fee: "Licence Fee",
  rent_deposit_migration_cutoff: "Rent deposit migration cut-off (ISO date)",
  dak_diary_sequence_scope: "Dak diary numbering (per_yard only; central disabled per policy)",
  rent_arrears_interest_percent_per_annum:
    "Rent arrears interest % p.a. (simple; grace through 10th every month, then 50%/100% slabs; round total once to nearest ₹; default 15)",
  rent_tds_annual_threshold_inr: "Rent TDS: annual threshold (INR; monthly rent × 12 vs this)",
  rent_tds_rate_percent: "Rent TDS: % on monthly rent when above threshold + valid PAN",
  rent_invoice_cgst_percent: "M-03 Rent invoice: CGST % on taxable rent (pre-GST base; default 9)",
  rent_invoice_sgst_percent: "M-03 Rent invoice: SGST % on taxable rent (pre-GST base; default 9)",
  rent_revision_suggested_percent:
    "Rent revision UI: default % vs baseline (0 = empty; pre-fills Adjust field on /rent/ioms/revisions)",
  amc_monthly_auto_generate: "AMC: allow auto monthly bill cron (true|false)",
  fleet_maintenance_work_order_threshold_inr: "Fleet: maintenance work-order threshold (INR; require M-08 Work link above this)",
  fleet_trip_fuel_alert_litres: "Fleet: high fuel alert threshold per trip (litres; default 100)",
  receipt_deposit_carry_forward_days: "M-05: max working days before undeposited cash/cheque is overdue (default 2)",
  public_receipt_verify_enabled: "Public receipt verification (true|false)",
  expenditure_head_authority_url: "Expenditure head authority URL (optional)",
  tally_xml_export_enabled: "Tally export: allow XML interchange (true|false)",
  ui_sidebar_hidden_hrefs_json:
    "Sidebar: JSON array of menu paths to hide globally (e.g. [\"/fleet\"]) — use Admin → Sidebar menu visibility",
  ui_dashboard_show_kpi_cards:
    "Dashboard: show summary KPI cards (Total Traders, Active Invoices, Pending Receipts, Today's Collection) (true|false)",
  mfa_privileged_enforced: "Auth: enforce MFA for privileged roles (DA/ADMIN/ACCOUNTS) (true|false)",
  data_retention_ioms_receipts_years: "Retention policy (years) — IOMS receipts count snapshot",
  data_retention_payment_vouchers_years: "Retention policy (years) — payment vouchers count snapshot",
  data_retention_dak_inward_years: "Retention policy (years) — Dak inward count snapshot",
  data_retention_dak_outward_years: "Retention policy (years) — Dak outward count snapshot",
  data_retention_audit_log_years: "Retention policy (years) — audit_log count snapshot",
  data_retention_employees_years: "Retention policy (years) — employees count snapshot",
  data_retention_rent_invoices_years: "Retention policy (years) — rent invoices (by period_month) snapshot",
  data_retention_land_records_years: "Retention policy (years) — land_records count snapshot",
  data_retention_bug_tickets_years: "Retention policy (years) — bug_tickets count snapshot",
  data_retention_purchase_transactions_years: "Retention policy (years) — M-04 purchase_transactions snapshot",
  data_retention_check_post_inward_years: "Retention policy (years) — check_post_inward snapshot",
  rent_dishonour_bank_charge_hint: "Rent dishonour: optional bank charge / re-present note (shown in hints)",
  rent_dishonour_bank_charge_inr: "Rent dishonour: optional reference bank charge (INR; hints only)",
  data_retention_users_years: "Retention policy (years) — users (created_at) count snapshot",
  data_retention_login_session_rows_years:
    "Retention policy (years) — express-session public.session rows (expire ≤ cutoff; absent in dev/memory store)",
  data_retention_trader_licences_years: "Retention policy (years) — trader_licences.created_at snapshot",
  data_retention_pre_receipts_years: "Retention policy (years) — pre_receipts (issued_at, else updated_at) snapshot",
  data_retention_rent_deposit_ledger_years: "Retention policy (years) — rent_deposit_ledger.entry_date snapshot",
  data_retention_leave_requests_years: "Retention policy (years) — leave_requests.from_date snapshot",
  data_retention_trader_blocking_log_years: "Retention policy (years) — trader_blocking_log.actioned_at snapshot",
  ta_da_entitlement_json: "M-01 TA/DA: entitlement matrix JSON (payLevel, trainClass, daA, daB, hotelA, hotelB in INR)",
  leave_el_credit_half_year_days: "M-01 Leave: Earned Leave credit per half-year (days)",
  leave_cl_credit_year_days: "M-01 Leave: Casual Leave credit per year (days) — non-PwD",
  leave_cl_credit_year_days_pwd: "M-01 Leave: Casual Leave credit per year (days) — PwD / PwBD",
  leave_hpl_credit_half_year_days: "M-01 Leave: Half Pay Leave credit per half-year (days)",
  leave_el_cap_days: "M-01 Leave: Earned Leave cap (days) for warning",
  leave_holidays_json: "M-01 Leave: holidays JSON array (YYYY-MM-DD) [deprecated — use Holiday Master]",
  leave_weekly_offs_json: "M-01 Leave: weekly offs by location type (JSON)",
  leave_rh_entitlement_per_year: "M-01 Leave: Restricted Holiday credit per year (days)",
  leave_spl_h_credit_year_days: "M-01 Leave: Special Holiday credit per year (days)",
  leave_ml_default_days: "M-01 Leave: Maternity Leave default days",
  leave_pl_default_days: "M-01 Leave: Paternity Leave default days",
  leave_ccl_lifetime_cap_days: "M-01 Leave: Child Care Leave lifetime cap (days)",
  leave_order_signatory_name: "M-01 Leave: Sanction Order signatory name",
  leave_order_signatory_designation: "M-01 Leave: Sanction Order signatory designation",
  leave_doc_max_size_bytes: "M-01 Leave: max upload size for leave docs (bytes)",
  leave_ho_section_emails_json: "M-01 Leave: HO section emails JSON (section name → email)",
  leave_el_setoff_threshold_days: "M-01 Leave: EL set-off threshold days (default 285)",
  aadhaar_hmac_secret:
    "M-01 HR: Aadhaar HMAC secret (fingerprint for dedup; use a long random value; keep stable — rotating changes new fingerprints)",
  ...SMTP_EMAIL_CONFIG_LABELS,
};

/** Parse `true` / `false` system_config values; unknown strings fall back to `defaultValue`. */
export function parseSystemConfigBoolean(raw: string | null | undefined, defaultValue: boolean): boolean {
  const trimmed = String(raw ?? "").trim().toLowerCase();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  return defaultValue;
}
