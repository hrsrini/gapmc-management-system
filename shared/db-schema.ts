/**
 * Drizzle schema for GAPMC app. All tables live in the "gapmc" PostgreSQL schema
 * so existing database tables (e.g. in public) are never touched.
 *
 * --- NO DATA LOSS POLICY ---
 * - Do NOT remove any table or column from this file. Additive changes only.
 * - Protected (live) tables: traders, invoices, receipts, market_fees, agreements,
 *   stock_returns, activity_logs. Never drop these or remove their columns.
 * - New IOMS tables can be added; never drop existing ones.
 * - When adding columns to existing tables: use nullable or DEFAULT so existing rows are unchanged.
 */
import {
  pgSchema,
  text,
  integer,
  uniqueIndex,
  doublePrecision,
  boolean,
  jsonb,
  primaryKey,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";

export const gapmc = pgSchema("gapmc");

// Enums as text columns with app-defined values (no PG enum to avoid touching DB types)
// Traders
export const traders = gapmc.table("traders", {
  id: text("id").primaryKey(),
  assetId: text("asset_id").notNull(),
  name: text("name").notNull(),
  firmName: text("firm_name"),
  type: text("type").notNull(), // Individual | Firm | Pvt Ltd | Public Ltd
  mobile: text("mobile").notNull(),
  phone: text("phone"),
  email: text("email").notNull(),
  residentialAddress: text("residential_address"),
  businessAddress: text("business_address"),
  aadhaar: text("aadhaar").notNull(),
  pan: text("pan").notNull(),
  gst: text("gst"),
  epicVoterId: text("epic_voter_id"),
  bankName: text("bank_name"),
  accountNumber: text("account_number"),
  ifscCode: text("ifsc_code"),
  branchName: text("branch_name"),
  yardId: integer("yard_id").notNull(),
  yardName: text("yard_name").notNull(),
  premises: text("premises").notNull(),
  premisesType: text("premises_type").notNull(), // Stall | Godown | Shop
  registrationType: text("registration_type").notNull(), // Temporary | Permanent
  commodities: jsonb("commodities").$type<string[]>().notNull(),
  status: text("status").notNull(), // Active | Inactive | Pending
  agreementStart: text("agreement_start"),
  agreementEnd: text("agreement_end"),
  rentAmount: doublePrecision("rent_amount").notNull(),
  securityDeposit: doublePrecision("security_deposit").notNull(),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Invoices
export const invoices = gapmc.table("invoices", {
  id: text("id").primaryKey(),
  traderId: text("trader_id").notNull(),
  traderName: text("trader_name").notNull(),
  premises: text("premises").notNull(),
  yard: text("yard").notNull(),
  yardId: integer("yard_id").notNull(),
  month: text("month").notNull(),
  invoiceDate: text("invoice_date").notNull(),
  baseRent: doublePrecision("base_rent").notNull(),
  cgst: doublePrecision("cgst").notNull(),
  sgst: doublePrecision("sgst").notNull(),
  interest: doublePrecision("interest").notNull(),
  total: doublePrecision("total").notNull(),
  tdsApplicable: boolean("tds_applicable").notNull(),
  tdsAmount: doublePrecision("tds_amount").notNull(),
  status: text("status").notNull(), // Paid | Pending | Overdue | Draft
  notes: text("notes"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Receipts
export const receipts = gapmc.table("receipts", {
  id: text("id").primaryKey(),
  receiptNo: text("receipt_no").notNull(),
  receiptDate: text("receipt_date").notNull(),
  type: text("type").notNull(), // Rent | Market Fee | License Fee | Other
  traderId: text("trader_id").notNull(),
  traderName: text("trader_name").notNull(),
  head: text("head").notNull(),
  amount: doublePrecision("amount").notNull(),
  cgst: doublePrecision("cgst"),
  sgst: doublePrecision("sgst"),
  interest: doublePrecision("interest"),
  securityDeposit: doublePrecision("security_deposit"),
  tdsAmount: doublePrecision("tds_amount"),
  total: doublePrecision("total").notNull(),
  paymentMode: text("payment_mode").notNull(), // Cash | Cheque | Online | Adjustment
  chequeNo: text("cheque_no"),
  chequeBank: text("cheque_bank"),
  chequeDate: text("cheque_date"),
  transactionRef: text("transaction_ref"),
  narration: text("narration"),
  yardId: integer("yard_id").notNull(),
  yardName: text("yard_name").notNull(),
  issuedBy: text("issued_by").notNull(),
  status: text("status").notNull(), // Active | Voided
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Market fees
export const marketFees = gapmc.table("market_fees", {
  id: text("id").primaryKey(),
  receiptNo: text("receipt_no").notNull(),
  entryDate: text("entry_date").notNull(),
  entryType: text("entry_type").notNull(), // Import | Export
  traderId: text("trader_id").notNull(),
  traderName: text("trader_name").notNull(),
  licenseNo: text("license_no").notNull(),
  address: text("address"),
  gstPan: text("gst_pan"),
  commodity: text("commodity").notNull(),
  commodityType: text("commodity_type").notNull(), // Horticultural | Non-Horticultural
  quantity: doublePrecision("quantity").notNull(),
  unit: text("unit").notNull(), // Kg | Quintal | Ton | Pieces | Crates
  ratePerUnit: doublePrecision("rate_per_unit").notNull(),
  totalValue: doublePrecision("total_value").notNull(),
  marketFee: doublePrecision("market_fee").notNull(),
  vehicleType: text("vehicle_type").notNull(),
  vehicleNumber: text("vehicle_number").notNull(),
  locationId: integer("location_id").notNull(),
  locationName: text("location_name").notNull(),
  paymentMode: text("payment_mode").notNull(), // Cash | Cheque | Online
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Agreements
export const agreements = gapmc.table("agreements", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  traderId: text("trader_id").notNull(),
  traderName: text("trader_name").notNull(),
  premises: text("premises").notNull(),
  yardId: integer("yard_id").notNull(),
  yardName: text("yard_name").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  rentAmount: doublePrecision("rent_amount").notNull(),
  securityDeposit: doublePrecision("security_deposit").notNull(),
  status: text("status").notNull(), // Active | Expiring Soon | Expired | Terminated
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Agreement documents (US-M02-013): versioned uploads per agreement
export const agreementDocuments = gapmc.table("agreement_documents", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  version: integer("version").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  blobKey: text("blob_key").notNull(),
  uploadedBy: text("uploaded_by"),
  createdAt: text("created_at"),
});

// Stock returns
export const stockReturns = gapmc.table("stock_returns", {
  id: text("id").primaryKey(),
  traderId: text("trader_id").notNull(),
  traderName: text("trader_name").notNull(),
  period: text("period").notNull(),
  commodity: text("commodity").notNull(),
  openingBalance: doublePrecision("opening_balance").notNull(),
  locallyProcured: doublePrecision("locally_procured").notNull(),
  purchasedFromTrader: doublePrecision("purchased_from_trader").notNull(),
  sales: doublePrecision("sales").notNull(),
  closingBalance: doublePrecision("closing_balance").notNull(),
  status: text("status").notNull(), // Draft | Submitted
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// Activity logs
export const activityLogs = gapmc.table("activity_logs", {
  id: text("id").primaryKey(),
  action: text("action").notNull(),
  module: text("module").notNull(),
  user: text("user").notNull(),
  timestamp: text("timestamp").notNull(),
  details: text("details"),
});

// ============== IOMS (GAPLMB) — All 10 Modules ==============
// Build order: M-10 → M-05 → M-01/M-02 → M-03/M-04 → M-06 → M-07/M-08/M-09

// ----- M-10: RBAC & System Administration -----
export const yards = gapmc.table("yards", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code").notNull().unique(),
  type: text("type").notNull(), // Yard | CheckPost | HO
  phone: text("phone"),
  mobile: text("mobile"),
  address: text("address"),
  /**
   * Sender designation/name for Tapal Inward/Outward when this location is selected
   * (e.g. "The Secretary", "Market Supervisor / Yard In-charge").
   */
  partyName: text("party_name"),
  /** Notification email for this location (sanction order copy). */
  email: text("email"),
  isActive: boolean("is_active").default(true),
});

export const users = gapmc.table("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  /** Optional login alias (unique when set); sign in with email or username. */
  username: text("username").unique(),
  name: text("name").notNull(),
  phone: text("phone"),
  /** Required for all sessions: must reference employees.id (enforced in loadAuthUser + HR login APIs). */
  employeeId: text("employee_id"),
  passwordHash: text("password_hash"),
  /**
   * When true, user must change password before accessing the app
   * (first login / admin reset / existing-user migration).
   */
  forcePasswordChange: boolean("force_password_change").notNull().default(true),
  isActive: boolean("is_active").default(true),
  /** Set when account is disabled (employment ended or admin); cleared when re-enabled. US-M10-001 / §1.4. */
  disabledAt: text("disabled_at"),
  /** US-M10-003: per-user MFA (TOTP). */
  mfaEnabled: boolean("mfa_enabled").default(false),
  /** Base32 TOTP secret. Store access is restricted by M-10 and never returned after enrollment. */
  mfaSecret: text("mfa_secret"),
  mfaVerifiedAt: text("mfa_verified_at"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** US-M10-005: external entity (Trader/TrackB) portal access (separate from employee-linked users). */
export const portalUsers = gapmc.table("portal_users", {
  id: text("id").primaryKey(),
  /** Unified entity id: TA:<trader_licence_id> | TB:<entity_id> | AH:<ad_hoc_entity_id>. */
  unifiedEntityId: text("unified_entity_id").notNull().unique(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  isActive: boolean("is_active").default(true),
  disabledAt: text("disabled_at"),
  /** Force change password on first login (temporary password provisioning). */
  forcePasswordChange: boolean("force_password_change").default(true),
  lastLoginAt: text("last_login_at"),
  provisionedAt: text("provisioned_at").notNull(),
  provisionedBy: text("provisioned_by"),
});

export const roles = gapmc.table("roles", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  tier: text("tier").notNull(), // DO | DV | DA | READ_ONLY | ADMIN
  description: text("description"),
});

export const userRoles = gapmc.table(
  "user_roles",
  {
    userId: text("user_id").notNull(),
    roleId: text("role_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })]
);

export const permissions = gapmc.table("permissions", {
  id: text("id").primaryKey(),
  module: text("module").notNull(),
  action: text("action").notNull(), // Create | Read | Update | Delete | Approve
});

export const rolePermissions = gapmc.table(
  "role_permissions",
  {
    roleId: text("role_id").notNull(),
    permissionId: text("permission_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })]
);

export const roleMenuPermissions = gapmc.table(
  "role_menu_permissions",
  {
    roleId: text("role_id").notNull(),
    menuKey: text("menu_key").notNull(),
    canMenuAccess: boolean("can_menu_access").notNull().default(false),
    canRead: boolean("can_read").notNull().default(false),
    canCreate: boolean("can_create").notNull().default(false),
    canUpdate: boolean("can_update").notNull().default(false),
    canDelete: boolean("can_delete").notNull().default(false),
    canApprove: boolean("can_approve").notNull().default(false),
    updatedAt: text("updated_at"),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.menuKey] })]
);

export const userYards = gapmc.table(
  "user_yards",
  {
    userId: text("user_id").notNull(),
    yardId: text("yard_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.yardId] })]
);

export const systemConfig = gapmc.table("system_config", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: text("updated_at"),
});

export const slaConfig = gapmc.table("sla_config", {
  id: text("id").primaryKey(),
  workflow: text("workflow").notNull(),
  hours: integer("hours").notNull(),
  alertRole: text("alert_role"),
});

export const auditLog = gapmc.table("audit_log", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  module: text("module").notNull(),
  action: text("action").notNull(),
  recordId: text("record_id"),
  beforeValue: jsonb("before_value"),
  afterValue: jsonb("after_value"),
  ip: text("ip"),
  createdAt: text("created_at").notNull(),
});

/** Govt. office/godown holders exempt from GST (GAPLMB list). */
export const govtGstExemptCategories = gapmc.table("govt_gst_exempt_categories", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

/**
 * Tally chart of accounts (from tally_ledgers.pdf).
 * statementClass: PL_Income | PL_Expense | BS_Liability | BS_Asset
 */
export const tallyLedgers = gapmc.table("tally_ledgers", {
  id: text("id").primaryKey(),
  ledgerName: text("ledger_name").notNull(),
  primaryGroup: text("primary_group").notNull(),
  statementClass: text("statement_class").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").default(true),
});

/** Maps IOMS revenue_head string → Tally ledger for export (M-05). */
export const iomsRevenueHeadLedgerMap = gapmc.table("ioms_revenue_head_ledger_map", {
  revenueHead: text("revenue_head").primaryKey(),
  tallyLedgerId: text("tally_ledger_id").notNull(),
});

/** Atomic sequence for Market monthly return acknowledgement refs (per yard + year). */
/** M-04 monthly return ack/serial: GAPLMB/{LOC}/{FY}/{NNNNN}. `year` = FY start (e.g. 2026 for 2026-27). */
export const marketReturnAckSequence = gapmc.table(
  "market_return_ack_sequence",
  {
    yardId: text("yard_id").notNull(),
    year: integer("year").notNull(),
    lastSeq: integer("last_seq").default(0).notNull(),
  },
  (t) => [primaryKey({ columns: [t.yardId, t.year] })],
);

/** M-04: atomic sequence for purchase_transactions.transaction_no (per yard + Indian FY). */
export const purchaseTransactionSequence = gapmc.table(
  "purchase_transaction_sequence",
  {
    yardId: text("yard_id").notNull(),
    financialYear: text("financial_year").notNull(),
    lastSeq: integer("last_seq").default(0).notNull(),
  },
  (t) => [primaryKey({ columns: [t.yardId, t.financialYear] })],
);

// ----- M-05: Receipts Online (central engine) -----
export const receiptSequence = gapmc.table(
  "receipt_sequence",
  {
    yardId: text("yard_id").notNull(),
    revenueHead: text("revenue_head").notNull(),
    financialYear: text("financial_year").notNull(),
    lastSeq: integer("last_seq").default(0).notNull(),
  },
  (t) => [primaryKey({ columns: [t.yardId, t.revenueHead, t.financialYear] })]
);

export const paymentGatewayLog = gapmc.table("payment_gateway_log", {
  id: text("id").primaryKey(),
  receiptId: text("receipt_id").notNull(),
  gateway: text("gateway").notNull(),
  gatewayTxnId: text("gateway_txn_id"),
  status: text("status").notNull(),
  amount: doublePrecision("amount").notNull(),
  gatewayResponse: jsonb("gateway_response"),
  createdAt: text("created_at").notNull(),
});

// IOMS receipts (M-05) — structured receipt_no GAPLMB/[LOC]/[FY]/[HEAD]/[NNN]
export const iomsReceipts = gapmc.table("ioms_receipts", {
  id: text("id").primaryKey(),
  receiptNo: text("receipt_no").notNull().unique(),
  /**
   * Legacy primary location column. New writes set this to accounting_location_id
   * (settlement / yard-wise reporting). Receipt series uses collection_location_id.
   */
  yardId: text("yard_id").notNull(),
  /** Session Active Login Location at time of collection. */
  activeLoginLocationId: text("active_login_location_id"),
  /** Where money was collected (HO receipt series when HO collects for a yard). */
  collectionLocationId: text("collection_location_id"),
  /** Accounting / liability yard (trader or premises home yard). */
  accountingLocationId: text("accounting_location_id"),
  /** Original transaction / draft location (may differ after location switch). */
  originalTransactionLocationId: text("original_transaction_location_id"),
  /** Optional bank / collection account id used for this receipt. */
  collectionAccountId: text("collection_account_id"),
  /** Optional parent transaction id (refunds / adjustments). */
  parentTransactionId: text("parent_transaction_id"),
  revenueHead: text("revenue_head").notNull(), // Rent | GSTInvoice | RentArrearsInterest | MarketFee | LicenceFee | SecurityDeposit | Miscellaneous
  payerName: text("payer_name"),
  payerType: text("payer_type"),
  payerRefId: text("payer_ref_id"),
  /** FR-AST-014 phase-1: grace period transaction flag (e.g., licence expired but within window). */
  isGracePeriod: boolean("is_grace_period").default(false),
  amount: doublePrecision("amount").notNull(),
  cgst: doublePrecision("cgst").default(0),
  sgst: doublePrecision("sgst").default(0),
  totalAmount: doublePrecision("total_amount").notNull(),
  /** Rent TDS u/s 194-I (INR) when receipt is linked to M-03 rent invoice; shown on PDF. */
  tdsAmount: doublePrecision("tds_amount").default(0),
  paymentMode: text("payment_mode").notNull(), // Online | Cash | Cheque | DD
  gatewayRef: text("gateway_ref"),
  chequeNo: text("cheque_no"),
  bankName: text("bank_name"),
  chequeDate: text("cheque_date"),
  sourceModule: text("source_module"), // M-02 | M-03 | M-04 | M-06 | M-08
  sourceRecordId: text("source_record_id"),
  /** M-03: JSON (rent vs interest split, interest ledger ids) for combined rent + arrears interest receipts. */
  m03BreakdownJson: text("m03_breakdown_json"),
  /** M-02 unified entity id: TA:|TB:|AH: (optional; populated when known). */
  unifiedEntityId: text("unified_entity_id"),
  /** M-05 manual receipt: FK to manual_receipt_types when sourceModule is M-05-MANUAL. */
  manualReceiptTypeId: text("manual_receipt_type_id"),
  /** Trader | Entity | Assistant | NewParty */
  payerPartyType: text("payer_party_type"),
  payerAddress: text("payer_address"),
  payerContact: text("payer_contact"),
  /** Premises (asset) id when scenario requires Premises ID link. */
  premisesAssetId: text("premises_asset_id"),
  /** Licence / application reference when scenario requires it. */
  applicationRef: text("application_ref"),
  /** Manual receipt narration (max 500 chars in UI). */
  narration: text("narration"),
  qrCodeUrl: text("qr_code_url"),
  pdfUrl: text("pdf_url"),
  status: text("status").notNull(), // Pending | Paid | Failed | Reconciled | Reversed (cheque/DD dishonour)
  /** M-05 §8.4: Undeposited | DepositedPendingVerification | DepositVerified | DepositSettled | AutoSettled | NotCleared */
  depositStatus: text("deposit_status"),
  depositId: text("deposit_id"),
  depositDeferredUntil: text("deposit_deferred_until"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  /** IRCAR: CancellationInProgress | Cancelled. Null when no cancellation is open or approved. */
  cancellationStatus: text("cancellation_status"),
  cancellationRef: text("cancellation_ref"),
  cancellationRequestId: text("cancellation_request_id"),
  reversalRef: text("reversal_ref"),
  cancelledAt: text("cancelled_at"),
  cancelledApprovedByName: text("cancelled_approved_by_name"),
});

/** GAPLMB bank accounts for receipt deposits (FR-RCP-010). */
export const gaplmbBankAccounts = gapmc.table("gaplmb_bank_accounts", {
  id: text("id").primaryKey(),
  bankName: text("bank_name").notNull(),
  accountNumber: text("account_number").notNull(),
  ifscCode: text("ifsc_code"),
  branch: text("branch"),
  isActive: boolean("is_active").default(true).notNull(),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const gaplmbBankAccountYards = gapmc.table(
  "gaplmb_bank_account_yards",
  {
    bankAccountId: text("bank_account_id").notNull(),
    yardId: text("yard_id").notNull(),
  },
  (t) => ({ pk: { columns: [t.bankAccountId, t.yardId] } }),
);

export const gaplmbBankAccountRoles = gapmc.table(
  "gaplmb_bank_account_roles",
  {
    bankAccountId: text("bank_account_id").notNull(),
    roleTier: text("role_tier").notNull(),
  },
  (t) => ({ pk: { columns: [t.bankAccountId, t.roleTier] } }),
);

export const receiptDepositSequence = gapmc.table(
  "receipt_deposit_sequence",
  {
    yardId: text("yard_id").notNull(),
    depositDateYmd: text("deposit_date_ymd").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
  },
  (t) => ({ pk: { columns: [t.yardId, t.depositDateYmd] } }),
);

export const receiptDeposits = gapmc.table("receipt_deposits", {
  id: text("id").primaryKey(),
  depositRefNo: text("deposit_ref_no").notNull().unique(),
  yardId: text("yard_id").notNull(),
  bankAccountId: text("bank_account_id").notNull(),
  depositDate: text("deposit_date").notNull(),
  totalAmount: doublePrecision("total_amount").notNull().default(0),
  status: text("status").notNull(),
  passbookReference: text("passbook_reference"),
  passbookDate: text("passbook_date"),
  verifiedBy: text("verified_by"),
  verifiedAt: text("verified_at"),
  approvedBy: text("approved_by"),
  approvedAt: text("approved_at"),
  rejectionReason: text("rejection_reason"),
  reversalReason: text("reversal_reason"),
  reversedBy: text("reversed_by"),
  reversedAt: text("reversed_at"),
  hasDishonouredCheque: boolean("has_dishonoured_cheque").default(false).notNull(),
  dishonourDate: text("dishonour_date"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const receiptDepositLines = gapmc.table("receipt_deposit_lines", {
  id: text("id").primaryKey(),
  depositId: text("deposit_id").notNull(),
  receiptId: text("receipt_id").notNull(),
  amount: doublePrecision("amount").notNull(),
});

export const gaplmbBankAccountVersions = gapmc.table("gaplmb_bank_account_versions", {
  id: text("id").primaryKey(),
  bankAccountId: text("bank_account_id").notNull(),
  snapshotJson: text("snapshot_json").notNull(),
  changedBy: text("changed_by"),
  changedAt: text("changed_at").notNull(),
});

/** FR-RCP-010: append-only yard ↔ bank account mapping audit (Link / DeLink / AddYard / RemoveYard / Modify). */
export const gaplmbBankAccountYardMappingLog = gapmc.table("gaplmb_bank_account_yard_mapping_log", {
  id: text("id").primaryKey(),
  bankAccountId: text("bank_account_id").notNull(),
  actionType: text("action_type").notNull(),
  yardId: text("yard_id"),
  previousMappingJson: text("previous_mapping_json").notNull().default("[]"),
  newMappingJson: text("new_mapping_json").notNull().default("[]"),
  remarks: text("remarks"),
  changedBy: text("changed_by"),
  changedAt: text("changed_at").notNull(),
});

/** FR-RCP-010: append-only Account No. / Bank / Branch / IFSC edit audit with mandatory reason. */
export const gaplmbBankAccountChangeLog = gapmc.table("gaplmb_bank_account_change_log", {
  id: text("id").primaryKey(),
  bankAccountId: text("bank_account_id").notNull(),
  changeReason: text("change_reason").notNull(),
  changeRemarks: text("change_remarks"),
  previousJson: text("previous_json").notNull(),
  newJson: text("new_json").notNull(),
  changedBy: text("changed_by"),
  changedAt: text("changed_at").notNull(),
});

/** M-05 manual receipt type master (from Tally / business scenario workbook). */
export const manualReceiptTypes = gapmc.table("manual_receipt_types", {
  id: text("id").primaryKey(),
  /** Excel Sr. No. when present. */
  sortOrder: integer("sort_order").notNull().default(0),
  /** Authoritative label — matches Tally ledger name in workbook. */
  ledgerName: text("ledger_name").notNull().unique(),
  tallyLedgerId: text("tally_ledger_id"),
  primaryGroup: text("primary_group"),
  statementClass: text("statement_class"),
  /** IOMS revenue head bucket for receipt numbering / reports. */
  revenueHead: text("revenue_head").notNull(),
  /** tenant_premises | party_trader_entity_new | party_with_assistant | trader_market_fee | trader_registration | trader_renewal | trader_upgradation | deposit */
  payeeRule: text("payee_rule").notNull(),
  requiresPremises: boolean("requires_premises").default(false).notNull(),
  /** Show on New Receipt Form dropdown (workbook Dropdown_Reciets_Form). */
  showInDropdown: boolean("show_in_dropdown").default(true).notNull(),
  linkingNotes: text("linking_notes"),
  isActive: boolean("is_active").default(true).notNull(),
});

// ----- M-01: Designation master (centralized titles / hierarchy) -----
export const designationMaster = gapmc.table("designation_master", {
  id: text("id").primaryKey(),
  /** Short stable code (e.g. ADMIN) for integrations and reporting. */
  code: text("code").notNull().unique(),
  /** Official designation title shown on employee records and reports. */
  name: text("name").notNull(),
  /** GAPMC: lower number = higher authority (1 = top). Legacy seeds may use larger values (e.g. ADMIN). */
  hierarchyLevel: integer("hierarchy_level").notNull().default(0),
  status: text("status").notNull().default("Active"), // Active | Inactive
  remarks: text("remarks"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

// ----- M-01: HRMS & Service Record -----
export const employees = gapmc.table("employees", {
  id: text("id").primaryKey(),
  empId: text("emp_id").unique(), // BR-EMP-01 / BR-EMP-06: EMP-NNN assigned only at DA approval
  firstName: text("first_name").notNull(),
  middleName: text("middle_name"),
  surname: text("surname").notNull(),
  photoUrl: text("photo_url"),
  designation: text("designation").notNull(),
  /** When set, must reference designation_master; `designation` remains denormalized display text. */
  designationId: text("designation_id"),
  yardId: text("yard_id").notNull(),
  employeeType: text("employee_type").notNull(),
  aadhaarToken: text("aadhaar_token"),
  /** BR-EMP-09: SHA256-HMAC fingerprint of raw Aadhaar (for uniqueness); raw value never persisted. */
  aadhaarFingerprint: text("aadhaar_fingerprint"),
  /** US-M01-005: basic pay (INR) for leave encashment at retirement. */
  basicPayInr: doublePrecision("basic_pay_inr"),
  /** US-M01-005: dearness allowance amount (INR) for leave encashment at retirement. */
  daAmountInr: doublePrecision("da_amount_inr"),
  pan: text("pan"),
  dob: text("dob"),
  joiningDate: text("joining_date").notNull(),
  retirementDate: text("retirement_date"),
  mobile: text("mobile"),
  workEmail: text("work_email"),
  /** BR-EMP-03: personal email; unique among Active | Draft | Submitted (see server rules). */
  personalEmail: text("personal_email"),
  /** SRS §4.1.1 — demographic / contact extensions (SCR-EMP-02). */
  gender: text("gender"),
  maritalStatus: text("marital_status"),
  bloodGroup: text("blood_group"),
  permanentAddress: text("permanent_address"),
  correspondenceAddress: text("correspondence_address"),
  emergencyContactName: text("emergency_contact_name"),
  emergencyContactMobile: text("emergency_contact_mobile"),
  /** Optional link to another employee record (reporting officer). */
  reportingOfficerEmployeeId: text("reporting_officer_employee_id"),
  /** Service Book Number (used in Sanction Order file numbering). */
  serviceBookNo: text("service_book_no"),
  /** Section for HO-posted employees (Accounts / Admin / Inspection). */
  section: text("section"),
  /** JSON array of Additional Charge Location yard IDs (excludes Primary Location Posted / yardId). */
  locationPosted: text("location_posted"),
  /** §4.1.1: pay level 1–18. */
  payLevel: integer("pay_level"),
  /** §4.1.1: bank account (9–18 digits, stored digits-only). */
  bankAccountNumber: text("bank_account_number"),
  ifscCode: text("ifsc_code"),
  /** §4.1.1: reservation / employee category (e.g. General, SC, ST, OBC, EWS). */
  category: text("category"),
  /** §4.1.1: father or spouse name. */
  fatherOrSpouseName: text("father_or_spouse_name"),
  /** Draft | Submitted | Recommended | Active | INA | RET | VRS | SUS | RES | DEC | TER (see shared/employee-lifecycle-status). */
  status: text("status").notNull(),
  /** YYYY-MM-DD date of occurrence for the current lifecycle status (suspension, VRS, retirement, etc.). */
  statusEffectiveDate: text("status_effective_date"),
  userId: text("user_id"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const employeeContracts = gapmc.table("employee_contracts", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  contractType: text("contract_type").notNull(),
  payScale: text("pay_scale"),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
});

export const recruitment = gapmc.table("recruitment", {
  id: text("id").primaryKey(),
  position: text("position").notNull(),
  applicantName: text("applicant_name").notNull(),
  qualification: text("qualification"),
  appliedDate: text("applied_date").notNull(),
  status: text("status").notNull(),
  interviewOutcomes: jsonb("interview_outcomes"),
  decision: text("decision"),
});

export const attendances = gapmc.table("attendances", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  date: text("date").notNull(),
  action: text("action").notNull(), // CheckIn | CheckOut
  reason: text("reason"),
});

export const timesheets = gapmc.table("timesheets", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  periodStart: text("period_start").notNull(),
  periodEnd: text("period_end").notNull(),
  totalAttendance: doublePrecision("total_attendance"),
  totalTimesheet: doublePrecision("total_timesheet"),
  status: text("status").notNull(),
  validatedBy: text("validated_by"),
});

export const serviceBookEntries = gapmc.table("service_book_entries", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  section: text("section").notNull(), // Appendix | AuditComments | Verification | History | CertMutable | CertImmutable
  content: jsonb("content").notNull(),
  isImmutable: boolean("is_immutable").default(false),
  status: text("status").notNull(),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  approvedBy: text("approved_by"),
  approvedAt: text("approved_at"),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionRemarks: text("rejection_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
});

/** US-M01-009: employee master document storage (file metadata; content in uploads blob store). */
export const employeeDocuments = gapmc.table("employee_documents", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  /** Free text like "Aadhaar", "PAN", "AppointmentLetter", etc. */
  docType: text("doc_type").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  /** Relative upload key inside blob store, e.g. employees/{employeeId}/{storedFileName} */
  blobKey: text("blob_key").notNull(),
  /** Draft/Submitted/Approved: optional alignment with HR workflows. */
  status: text("status").notNull(),
  uploadedBy: text("uploaded_by"),
  createdAt: text("created_at").notNull(),
});

export const leaveRequests = gapmc.table("leave_requests", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  leaveType: text("leave_type").notNull(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  status: text("status").notNull(), // Pending | Verified | Approved | Rejected | Cancelled
  reason: text("reason"),
  supportingDocumentUrl: text("supporting_document_url"),
  /** US-M01-014: retrospective entry indicator (e.g. entered after the fact by HR/Admin). */
  isRetrospective: boolean("is_retrospective").default(false),
  cancelledAt: text("cancelled_at"),
  cancelledBy: text("cancelled_by"),
  /** Reason for cancelling a Pending / Verified / Approved leave (audit). */
  cancelReason: text("cancel_reason"),
  /** System-generated cancellation order number (same ADM series when cancelling Approved leave). */
  cancellationOrderNo: text("cancellation_order_no"),
  cancellationOrderDate: text("cancellation_order_date"),
  cancellationOrderPdfUrl: text("cancellation_order_pdf_url"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  approvedBy: text("approved_by"),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionRemarks: text("rejection_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  /** Prefix days (weekends/public holidays before fromDate). */
  prefixDays: integer("prefix_days").default(0),
  /** Suffix days (weekends/public holidays after toDate). */
  suffixDays: integer("suffix_days").default(0),
  /** Prefix start date (YYYY-MM-DD) — first day of prefix. */
  prefixFromDate: text("prefix_from_date"),
  /** Suffix end date (YYYY-MM-DD) — last day of suffix. */
  suffixToDate: text("suffix_to_date"),
  /** Actual days debited from balance (may differ from calendar span for half-day, commuted 2×, etc.). */
  debitDays: doublePrecision("debit_days"),
  /** Portion of debitDays taken from EL set-off bucket (revision reverse). */
  debitFromSetOffDays: doublePrecision("debit_from_set_off_days"),
  /** Portion of debitDays taken from main balanceDays (revision reverse). */
  debitFromBalanceDays: doublePrecision("debit_from_balance_days"),
  /** Substitute employee ID (optional). */
  substituteEmployeeId: text("substitute_employee_id"),
  /** Address during leave (Form-1 field). */
  addressDuringLeave: text("address_during_leave"),
  /** LTC proposed flag (Form-1 field). */
  ltcProposed: boolean("ltc_proposed").default(false),
  /** Form-1 item 10: LTC block year (user-entered, e.g. 2024-2027). */
  ltcBlockYear: text("ltc_block_year"),
  /** Form-1 item 10: Avail Leave Encashment along with LTC (default false). */
  ltcLeaveEncashment: boolean("ltc_leave_encashment").default(false),
  encashmentFromDate: text("encashment_from_date"),
  encashmentToDate: text("encashment_to_date"),
  encashmentDays: integer("encashment_days"),
  ltcFormFileUrl: text("ltc_form_file_url"),
  ltcFormFileName: text("ltc_form_file_name"),
  ltcStatus: text("ltc_status"),
  ltcOrderNo: text("ltc_order_no"),
  ltcOrderDate: text("ltc_order_date"),
  ltcOrderFileUrl: text("ltc_order_file_url"),
  ltcOrderFileName: text("ltc_order_file_name"),
  encashmentStatus: text("encashment_status"),
  encashmentOrderNo: text("encashment_order_no"),
  encashmentOrderDate: text("encashment_order_date"),
  encashmentOrderFileUrl: text("encashment_order_file_url"),
  encashmentOrderFileName: text("encashment_order_file_name"),
  generatedEncashmentOrderNo: text("generated_encashment_order_no"),
  generatedEncashmentOrderDate: text("generated_encashment_order_date"),
  generatedEncashmentOrderFileUrl: text("generated_encashment_order_file_url"),
  generatedEncashmentOrderDocId: text("generated_encashment_order_doc_id"),
  encashmentProcessed: boolean("encashment_processed").default(false),
  encashmentProcessedAt: text("encashment_processed_at"),
  encashmentProcessedBy: text("encashment_processed_by"),
  encashmentServiceBookEntryId: text("encashment_service_book_entry_id"),
  /** Form-1 item 12(i): refund undertaking text (default "Not Applicable"). */
  refundUndertakingI: text("refund_undertaking_i"),
  /** Form-1 item 12(ii): refund undertaking text (default "Not Applicable"). */
  refundUndertakingIi: text("refund_undertaking_ii"),
  /** Leave headquarters / destination. */
  leaveHq: text("leave_hq"),
  /** Sanction Order file number (GAPLMB/{SBNo}/ADM-{YYYY}/{seq}). */
  fileNo: text("file_no"),
  /** URL/path of generated Sanction Order PDF. */
  orderPdfUrl: text("order_pdf_url"),
  /** Ex-post facto flag (emergency / applied after return). */
  isExPostFacto: boolean("is_ex_post_facto").default(false),
  /** JSON array of copy-to recipients (free text rows). */
  copyToJson: text("copy_to_json"),
  /** Half-day indicator: null = full day(s); "first_half" | "second_half" for CL. */
  halfDay: text("half_day"),
  /** Duty date for compensatory Special Holiday ("in lieu of duty on..."). */
  dutyDateForSplH: text("duty_date_for_spl_h"),
  /** Controlling officer remarks (filled at DV step). */
  controllingOfficerRemarks: text("controlling_officer_remarks"),
  /** DA may override prefix/suffix to Nil (true = disallowed). */
  prefixSuffixDisallowed: boolean("prefix_suffix_disallowed").default(false),
  /** Employee rejoining / duty resumption date (YYYY-MM-DD). */
  rejoiningDate: text("rejoining_date"),
  rejoiningReportedAt: text("rejoining_reported_at"),
  rejoiningReportedBy: text("rejoining_reported_by"),
  /** Generated Joining Report PDF URL. */
  joiningReportPdfUrl: text("joining_report_pdf_url"),
  /** Optional scanned signed Joining Report upload URL. */
  joiningReportScanUrl: text("joining_report_scan_url"),
  /** Optional fitness certificate upload (not mandatory). */
  fitnessCertUrl: text("fitness_cert_url"),
  /** When office acknowledges hard-copy / scanned Joining Report received. */
  joiningReportAckAt: text("joining_report_ack_at"),
  joiningReportAckBy: text("joining_report_ack_by"),
  joiningReportAckRemarks: text("joining_report_ack_remarks"),
  /** When this leave revises an already-sanctioned leave (fresh application). */
  revisedFromLeaveId: text("revised_from_leave_id"),
  /** Set on original leave when a revised leave is approved (points to revision id). */
  supersededByLeaveId: text("superseded_by_leave_id"),
  /** YYYY-MM-DD leave application date (user-entered; used on Form-1 and sanction READ). */
  appliedAt: text("applied_at"),
  /** ISO timestamp when the employee saved the leave application. */
  createdAt: text("created_at"),
  /** ISO timestamp when the leave was verified. */
  verifiedAt: text("verified_at"),
  /** ISO timestamp when the leave was approved. */
  approvedAt: text("approved_at"),
  /** YYYY-MM-DD sanction order date fixed at DA approval (stable on re-download). */
  orderDate: text("order_date"),
  /**
   * Leave balance (days) after debit at DA approval — frozen into the Sanction Order certificate.
   * View/download must not recompute from live employee_leave_balances.
   */
  balanceAfterSanctionDays: doublePrecision("balance_after_sanction_days"),
  /** Remaining EL set-off days after debit at DA approval — shown as `(+N)` in Sanction Order when > 0. */
  setOffDaysAfterSanction: doublePrecision("set_off_days_after_sanction"),
});

/** M-01: per-employee leave-type balance (opening set at go-live; debited on DA approval when row exists). */
export const employeeLeaveBalances = gapmc.table("employee_leave_balances", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  leaveType: text("leave_type").notNull(),
  balanceDays: doublePrecision("balance_days").notNull().default(0),
  /** EL set-off bucket: max +15 days that must be used before next credit date or lapse. */
  setOffDays: doublePrecision("set_off_days").default(0),
  /** Date by which set-off days must be consumed (YYYY-MM-DD), else lapsed. */
  setOffExpiryDate: text("set_off_expiry_date"),
  updatedAt: text("updated_at"),
});

/** M-01: Holiday calendar master (Public / Special / Restricted / AdHoc). */
export const hrHolidays = gapmc.table("hr_holidays", {
  id: text("id").primaryKey(),
  year: integer("year").notNull(),
  date: text("date").notNull(),
  name: text("name").notNull(),
  /** Public | Special | Restricted | AdHoc */
  category: text("category").notNull(),
  /** Moon-dependent / tentative dates flagged for admin update. */
  isTentative: boolean("is_tentative").default(false),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** M-01: Sanction Order file number running sequence (reset yearly). */
export const leaveOrderSequence = gapmc.table("leave_order_sequence", {
  id: text("id").primaryKey(),
  year: integer("year").notNull(),
  lastSeq: integer("last_seq").notNull().default(0),
});

/**
 * M-01: Posting & Reporting Officer Update requests (DO → DV → DA).
 * Employee yard / additional charge / reporting officer change only on DA approval.
 */
export const hrPostingUpdateRequests = gapmc.table("hr_posting_update_requests", {
  id: text("id").primaryKey(),
  requestNo: text("request_no").notNull().unique(),
  employeeId: text("employee_id").notNull(),
  /** Transfer | AssignAdditionalCharge | WithdrawAdditionalCharge | ChangeReportingOfficer */
  changeType: text("change_type").notNull(),
  /** Snapshot before the change. */
  oldYardId: text("old_yard_id"),
  oldLocationPosted: text("old_location_posted"),
  oldSection: text("old_section"),
  oldReportingOfficerEmployeeId: text("old_reporting_officer_employee_id"),
  /** Proposed values (interpreted by changeType). */
  newYardId: text("new_yard_id"),
  newSection: text("new_section"),
  newReportingOfficerEmployeeId: text("new_reporting_officer_employee_id"),
  /** JSON array of yard IDs to assign as additional charges. */
  additionalYardIds: text("additional_yard_ids"),
  /** JSON map yardId → HO section (information only for assign/transfer). */
  hoSectionByYardId: text("ho_section_by_yard_id"),
  /** JSON array of yard IDs to withdraw from additional charges. */
  withdrawYardIds: text("withdraw_yard_ids"),
  effectiveFrom: text("effective_from").notNull(),
  orderNo: text("order_no"),
  orderDate: text("order_date"),
  remarks: text("remarks"),
  orderCopyBlobKey: text("order_copy_blob_key"),
  orderCopyFileName: text("order_copy_file_name"),
  orderCopyMimeType: text("order_copy_mime_type"),
  orderCopySizeBytes: integer("order_copy_size_bytes"),
  /** PendingVerification | PendingApproval | Approved | ReturnedToDO | Rejected */
  status: text("status").notNull(),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  approvedBy: text("approved_by"),
  submittedAt: text("submitted_at"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  returnedAt: text("returned_at"),
  rejectedAt: text("rejected_at"),
  returnOrRejectRemarks: text("return_or_reject_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  serviceBookEntryId: text("service_book_entry_id"),
  documentId: text("document_id"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** Request number sequence for posting updates (reset yearly). */
export const hrPostingUpdateSequence = gapmc.table("hr_posting_update_sequence", {
  id: text("id").primaryKey(),
  year: integer("year").notNull(),
  lastSeq: integer("last_seq").notNull().default(0),
});

/** US-M01-006: pre-travel tour programme (must be approved before TA/DA bill submission). */
export const tourProgrammes = gapmc.table("tour_programmes", {
  id: text("id").primaryKey(),
  tourNo: text("tour_no").notNull().unique(), // e.g. TOUR-2026-0001
  employeeId: text("employee_id").notNull(),
  destination: text("destination").notNull(),
  purpose: text("purpose").notNull(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  status: text("status").notNull(), // Pending | Verified | Approved | Rejected
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  approvedBy: text("approved_by"),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionRemarks: text("rejection_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const ltcClaims = gapmc.table("ltc_claims", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  claimDate: text("claim_date").notNull(),
  amount: doublePrecision("amount").notNull(),
  period: text("period"),
  blockPeriod: text("block_period"), // e.g. 2024-2028
  ltcType: text("ltc_type"), // HomeTown | AllIndia
  estimatedEntitlement: doublePrecision("estimated_entitlement"),
  advanceAmount: doublePrecision("advance_amount"),
  actualClaimAmount: doublePrecision("actual_claim_amount"),
  netPayable: doublePrecision("net_payable"),
  status: text("status").notNull(), // Pending | Verified | Approved | Rejected | Settled
  settledAt: text("settled_at"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  approvedBy: text("approved_by"),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionRemarks: text("rejection_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
});

export const taDaClaims = gapmc.table("ta_da_claims", {
  id: text("id").primaryKey(),
  employeeId: text("employee_id").notNull(),
  tourProgrammeId: text("tour_programme_id"),
  travelDate: text("travel_date").notNull(),
  returnDate: text("return_date"),
  purpose: text("purpose").notNull(),
  /** Claimed total amount in INR. */
  amount: doublePrecision("amount").notNull(),
  /** Pay level snapshot used for entitlement calc. */
  payLevelSnapshot: integer("pay_level_snapshot"),
  /** City category for daily allowance/hotel ceiling. */
  cityCategory: text("city_category"), // A | B
  /** Number of tour days for DA/hotel computation. */
  days: integer("days"),
  /** Claimed hotel amount in INR (optional). */
  hotelAmount: doublePrecision("hotel_amount"),
  /** Entitlement row snapshot (admin-configurable via system_config). */
  entitledTrainClass: text("entitled_train_class"),
  entitledDaPerDay: doublePrecision("entitled_da_per_day"),
  entitledHotelPerDay: doublePrecision("entitled_hotel_per_day"),
  entitledTotal: doublePrecision("entitled_total"),
  /** Set true only when DA explicitly overrides 61+ day block. */
  daOverrideLateSubmission: boolean("da_override_late_submission").default(false),
  status: text("status").notNull(), // Pending | Verified | Approved | Rejected
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  approvedBy: text("approved_by"),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionRemarks: text("rejection_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
});

// ----- M-02: Trader & Asset ID Management -----
export const traderLicences = gapmc.table("trader_licences", {
  id: text("id").primaryKey(),
  licenceNo: text("licence_no").unique(),
  parentLicenceId: text("parent_licence_id"),
  /**
   * Old/New License Number Management: on the **new** licence, FK to the superseded old
   * trader_licences.id (shown as Linked Old License No.).
   */
  linkedOldLicenceId: text("linked_old_licence_id"),
  /**
   * On the **old** licence once replaced: FK to the new trader_licences.id.
   * When set, the old licence is hidden from operational lists/wizard and blocked for new txns.
   */
  supersededByLicenceId: text("superseded_by_licence_id"),
  applicationKind: text("application_kind"), // New | Renewal
  firmName: text("firm_name").notNull(),
  firmType: text("firm_type"),
  yardId: text("yard_id").notNull(),
  contactName: text("contact_name"),
  mobile: text("mobile").notNull(),
  email: text("email"),
  address: text("address"),
  aadhaarToken: text("aadhaar_token"),
  pan: text("pan"),
  gstin: text("gstin"),
  licenceType: text("licence_type").notNull(), // Associated | Functionary | Hamali | Weighman | AssistantTrader
  feeAmount: doublePrecision("fee_amount"),
  receiptId: text("receipt_id"),
  validFrom: text("valid_from"),
  validTo: text("valid_to"),
  status: text("status").notNull(), // Draft | Pending | Query | Active | Expired | Blocked | Rejected
  isBlocked: boolean("is_blocked").default(false),
  blockReason: text("block_reason"),
  /** Reviewer remarks when the application is returned for correction (query mode). */
  dvReturnRemarks: text("dv_return_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  /** When set, tenant is a listed govt. office/godown holder — GST not charged (M-03/M-05). */
  govtGstExemptCategoryId: text("govt_gst_exempt_category_id"),
  /** Declared non-GST trader (commercial / unregistered); treat like zero GST on linked receipts where applicable (client M-03). */
  isNonGstEntity: boolean("is_non_gst_entity").default(false),
  /** Form BM: father / husband name (functionary types). */
  fatherSpouseName: text("father_spouse_name"),
  /** Form BM: date of birth (YYYY-MM-DD). */
  dateOfBirth: text("date_of_birth"),
  /** Form BM: emergency contact mobile (10 digits, normalized). */
  emergencyContactMobile: text("emergency_contact_mobile"),
  /** Form BM: character certificate issuing authority. */
  characterCertIssuer: text("character_cert_issuer"),
  characterCertDate: text("character_cert_date"),
  /** Form BM: optional supporting document URL (https; scan hosted or object-store public URL). */
  bmFormDocUrl: text("bm_form_doc_url"),
  /** Form BM: optional uploaded file (stored name under trader-licences/…/bm-form/ in blob store). */
  bmFormDocFile: text("bm_form_doc_file"),
  /** Form BK: parent licence fee at renewal application creation (audit). */
  parentLicenceFeeSnapshot: doublePrecision("parent_licence_fee_snapshot"),
  /** Form BK: applicant declares no outstanding market / licence arrears on previous licence. */
  renewalNoArrearsDeclared: boolean("renewal_no_arrears_declared").default(false).notNull(),
  /** US-M02-001: provisional ref before final numeric licence (BR-AST-60). */
  provisionalLicenceNo: text("provisional_licence_no"),
  /** US-M02-001: APP-YYYY-NNNN assigned on first submission to Pending. */
  applicationSerial: text("application_serial"),
  /** US-M02-001: ENT-YYYY-NNNNN public entity code on activation (BR-AST-01). */
  entityPublicCode: text("entity_public_code"),
  /** US-M02-001: Form BM undertaking accepted (required when submitting Pending for BM types). */
  bmUndertakingAccepted: boolean("bm_undertaking_accepted").default(false).notNull(),
  /** License Manager sync: commodities allowed on the LM licence (jsonb string array). */
  commodities: jsonb("commodities").$type<string[] | null>(),
  /** License Manager raw status (e.g. License Issued / License Expired). */
  lmStatus: text("lm_status"),
  /** Derived from LM: issued, not superseded, not past expiry (IST date). */
  lmIsActive: boolean("lm_is_active"),
  /** LM Class A/B/C — not the same as App 2 licence_type. */
  lmLicenseClass: text("lm_license_class"),
  /** Last sync timestamp from public.applications trigger. */
  lmSyncedAt: timestamp("lm_synced_at", { withTimezone: true, mode: "string" }),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** M-02 legacy opening stock per trader + commodity, effective-dated (client clarification). */
export const traderStockOpenings = gapmc.table("trader_stock_openings", {
  id: text("id").primaryKey(),
  traderLicenceId: text("trader_licence_id").notNull(),
  yardId: text("yard_id").notNull(),
  commodityId: text("commodity_id").notNull(),
  quantity: doublePrecision("quantity").notNull(),
  unit: text("unit").notNull(),
  effectiveDate: text("effective_date").notNull(),
  remarks: text("remarks"),
  createdAt: text("created_at"),
  createdBy: text("created_by"),
});

export const assistantTraders = gapmc.table("assistant_traders", {
  id: text("id").primaryKey(),
  primaryLicenceId: text("primary_licence_id").notNull(),
  personName: text("person_name").notNull(),
  characterCertIssuer: text("character_cert_issuer"),
  certDate: text("cert_date"),
  manualLicenceNo: text("manual_licence_no"),
  status: text("status").notNull(),
  yardId: text("yard_id").notNull(),
});

export const assets = gapmc.table(
  "assets",
  {
    id: text("id").primaryKey(),
    assetId: text("asset_id").notNull(),
    yardId: text("yard_id").notNull(),
    assetType: text("asset_type").notNull(), // Premises type catalogue (Shop, Godown, Auction Shed, … or custom)
    complexName: text("complex_name"),
    premisesLocation: text("premises_location"),
    propertyTaxAuthority: text("property_tax_authority"),
    houseNo: text("house_no"),
    electricityConnectionType: text("electricity_connection_type"),
    contractAccountNo: text("contract_account_no"),
    waterConnectionType: text("water_connection_type"),
    consumerId: text("consumer_id"),
    area: text("area"),
    plinthAreaSqft: doublePrecision("plinth_area_sqft"),
    value: doublePrecision("value"),
    fileNumber: text("file_number"),
    orderNumber: text("order_number"),
    isActive: boolean("is_active").default(true),
    /** M-02 lifecycle: Vacant | Vacating | Allocated | UnsafeForOccupation | Demolished */
    premisesStatus: text("premises_status").default("Vacant").notNull(),
  },
  (table) => [uniqueIndex("assets_yard_id_asset_id_unique").on(table.yardId, table.assetId)],
);

export const assetAllotments = gapmc.table("asset_allotments", {
  id: text("id").primaryKey(),
  assetId: text("asset_id").notNull(),
  traderLicenceId: text("trader_licence_id").notNull(),
  allotteeName: text("allottee_name").notNull(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  /** Pending | Active | Vacated (tenancy lifecycle; workflow runs on approvalStatus). */
  status: text("status").notNull(),
  securityDeposit: doublePrecision("security_deposit"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  approvalStatus: text("approval_status").notNull().default("Draft"),
  /** Date the allocation was recorded (distinct from agreement from). */
  allotmentDate: text("allotment_date"),
  premisesRefNo: text("premises_ref_no"),
  monthlyRent: doublePrecision("monthly_rent").notNull().default(0),
  gstApplicable: boolean("gst_applicable").notNull().default(true),
  gstLocked: boolean("gst_locked").notNull().default(false),
  agreementType: text("agreement_type").notNull().default("RentalAgreement"),
  agreementDocFile: text("agreement_doc_file"),
  agreementDocUploadedAt: text("agreement_doc_uploaded_at"),
  rentRevisionMode: text("rent_revision_mode").notNull().default("StandardConsecutiveRenewal"),
  consecutiveRenewalCount: integer("consecutive_renewal_count").notNull().default(0),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  workflowRevisionCount: integer("workflow_revision_count").notNull().default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  rejectionRemarks: text("rejection_remarks"),
  agreementGapDaOverride: boolean("agreement_gap_da_override").notNull().default(false),
  daGstOverride: boolean("da_gst_override").notNull().default(false),
});

/** M-02 Track B entity master (non-trader / govt / ad-hoc). */
export const entities = gapmc.table("entities", {
  id: text("id").primaryKey(),
  entityCode: text("entity_code").unique(),
  track: text("track").notNull(), // TrackA | TrackB
  subType: text("sub_type"),
  name: text("name").notNull(),
  /** Home/primary yard (first Active mapping); kept for legacy filters/reports. */
  yardId: text("yard_id").notNull(),
  pan: text("pan"),
  gstin: text("gstin"),
  mobile: text("mobile"),
  email: text("email"),
  address: text("address"),
  status: text("status").notNull(), // Draft | Active | Inactive | Blocked
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/**
 * M-02 Entity ↔ location (yard) mapping — one Entity Master may map to many locations.
 * Unique (entity_id, yard_id); reactivate Inactive rows instead of inserting duplicates.
 */
export const entityLocationMappings = gapmc.table(
  "entity_location_mappings",
  {
    id: text("id").primaryKey(),
    entityId: text("entity_id").notNull(),
    yardId: text("yard_id").notNull(),
    /** Active | Inactive */
    status: text("status").notNull().default("Active"),
    effectiveFrom: text("effective_from"),
    effectiveTo: text("effective_to"),
    unmappedAt: text("unmapped_at"),
    unmappedReason: text("unmapped_reason"),
    createdBy: text("created_by"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
  },
  (t) => [unique("entity_location_mappings_entity_yard").on(t.entityId, t.yardId)],
);

/**
 * M-02 Trader licence (Track A) ↔ location mapping — Home is trader_licences.yard_id;
 * additional Active mappings enable premises allotment at other yards.
 */
export const traderLicenceLocationMappings = gapmc.table(
  "trader_licence_location_mappings",
  {
    id: text("id").primaryKey(),
    traderLicenceId: text("trader_licence_id").notNull(),
    yardId: text("yard_id").notNull(),
    /** Active | Inactive */
    status: text("status").notNull().default("Active"),
    effectiveFrom: text("effective_from"),
    effectiveTo: text("effective_to"),
    unmappedAt: text("unmapped_at"),
    unmappedReason: text("unmapped_reason"),
    createdBy: text("created_by"),
    createdAt: text("created_at"),
    updatedAt: text("updated_at"),
  },
  (t) => [unique("trader_licence_location_mappings_licence_yard").on(t.traderLicenceId, t.yardId)],
);

/** M-02 Ad-hoc occupants / entities (for unified entity master). */
export const adHocEntities = gapmc.table("ad_hoc_entities", {
  id: text("id").primaryKey(),
  entityCode: text("entity_code").unique(),
  name: text("name").notNull(),
  yardId: text("yard_id").notNull(),
  pan: text("pan"),
  gstin: text("gstin"),
  mobile: text("mobile"),
  email: text("email"),
  address: text("address"),
  status: text("status").notNull(),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** M-02 Track B premises allocation per entity (separate from trader licence allotments). */
export const entityAllotments = gapmc.table("entity_allotments", {
  id: text("id").primaryKey(),
  assetId: text("asset_id").notNull(),
  entityId: text("entity_id").notNull(),
  allotteeName: text("allottee_name").notNull(),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  /** Pending | Active | Vacating | Vacated (tenancy lifecycle after workflow). */
  status: text("status").notNull(),
  securityDeposit: doublePrecision("security_deposit"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  approvalStatus: text("approval_status").notNull().default("Draft"),
  /** Date the allocation was recorded (distinct from agreement from). */
  allotmentDate: text("allotment_date"),
  premisesRefNo: text("premises_ref_no"),
  monthlyRent: doublePrecision("monthly_rent").notNull().default(0),
  gstApplicable: boolean("gst_applicable").notNull().default(true),
  gstLocked: boolean("gst_locked").notNull().default(false),
  agreementType: text("agreement_type").notNull().default("RentalAgreement"),
  agreementDocFile: text("agreement_doc_file"),
  agreementDocUploadedAt: text("agreement_doc_uploaded_at"),
  rentRevisionMode: text("rent_revision_mode").notNull().default("StandardConsecutiveRenewal"),
  consecutiveRenewalCount: integer("consecutive_renewal_count").notNull().default(0),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  workflowRevisionCount: integer("workflow_revision_count").notNull().default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  rejectionRemarks: text("rejection_remarks"),
  agreementGapDaOverride: boolean("agreement_gap_da_override").notNull().default(false),
  daGstOverride: boolean("da_gst_override").notNull().default(false),
});

/** US-M02-003: sequence for `[PREMISES-ID]-[YARD]-[NN]` premises ref nos. */
export const premisesRefCounters = gapmc.table("premises_ref_counters", {
  premisesKey: text("premises_key").primaryKey(),
  lastNn: integer("last_nn").notNull().default(0),
});

/** M-02 Track B: Pre-receipts for govt entities (issued/dispatched/acknowledged/settled). */
export const preReceipts = gapmc.table("pre_receipts", {
  id: text("id").primaryKey(),
  preReceiptNo: text("pre_receipt_no").unique(),
  entityId: text("entity_id").notNull(),
  yardId: text("yard_id").notNull(),
  /** Premises type label for printed pre-receipt (e.g. Godown, Shop). */
  rentPremisesType: text("rent_premises_type"),
  /** Premises / unit reference for printed pre-receipt (e.g. G-12). */
  rentPremisesRef: text("rent_premises_ref"),
  /** Billing month for printed wording, YYYY-MM. */
  rentBillingMonth: text("rent_billing_month"),
  purpose: text("purpose"),
  amount: doublePrecision("amount").notNull().default(0),
  status: text("status").notNull(), // Issued | Dispatched | Acknowledged | Settled | Cancelled
  issuedAt: text("issued_at"),
  dispatchedAt: text("dispatched_at"),
  acknowledgedAt: text("acknowledged_at"),
  settledAt: text("settled_at"),
  settledReceiptId: text("settled_receipt_id"),
  remarks: text("remarks"),
  createdBy: text("created_by"),
  updatedAt: text("updated_at"),
});

export const traderBlockingLog = gapmc.table("trader_blocking_log", {
  id: text("id").primaryKey(),
  traderLicenceId: text("trader_licence_id").notNull(),
  action: text("action").notNull(), // Blocked | Unblocked
  reason: text("reason").notNull(),
  actionedBy: text("actioned_by").notNull(),
  actionedAt: text("actioned_at").notNull(),
});

export const mspSettings = gapmc.table("msp_settings", {
  id: text("id").primaryKey(),
  commodity: text("commodity").notNull(),
  mspRate: doublePrecision("msp_rate").notNull(),
  validFrom: text("valid_from").notNull(),
  validTo: text("valid_to").notNull(),
  updatedBy: text("updated_by"),
});

// ----- M-03: Rent / GST Tax Invoice -----
export const rentInvoices = gapmc.table("rent_invoices", {
  id: text("id").primaryKey(),
  invoiceNo: text("invoice_no").unique(),
  allotmentId: text("allotment_id").notNull(),
  /** Track A: trader licence id; Track B entity rent: unified `TB:<entity_id>` (US-M02-003). */
  tenantLicenceId: text("tenant_licence_id").notNull(),
  /** TB entity id when allotment_kind is Entity (cron / M-03 for Track B allocations). */
  entityId: text("entity_id"),
  /** TraderLicence | Entity */
  allotmentKind: text("allotment_kind").notNull().default("TraderLicence"),
  assetId: text("asset_id").notNull(),
  yardId: text("yard_id").notNull(),
  periodMonth: text("period_month").notNull(),
  /** FullMonth | Prorated | Overstay */
  billingType: text("billing_type").notNull().default("FullMonth"),
  occupancyFrom: text("occupancy_from"),
  occupancyTo: text("occupancy_to"),
  daysInMonth: integer("days_in_month"),
  billableDays: integer("billable_days"),
  billingFactor: doublePrecision("billing_factor"),
  baseMonthlyRent: doublePrecision("base_monthly_rent"),
  /** Snapshot of rent_billing_config at invoice creation. */
  billingConfigJson: text("billing_config_json"),
  rentAmount: doublePrecision("rent_amount").notNull(),
  /** US-M03-007: JSON text array of non-GST charge lines (e.g. garbage/verandah/open-space). */
  nonGstChargesJson: text("non_gst_charges_json"),
  cgst: doublePrecision("cgst").notNull(),
  sgst: doublePrecision("sgst").notNull(),
  totalAmount: doublePrecision("total_amount").notNull(),
  /** Section 194-I style: when annualized rent exceeds threshold and PAN is valid on the tenant licence. */
  tdsApplicable: boolean("tds_applicable").default(false),
  /** TDS on rent component for this period (INR); excludes GST components. */
  tdsAmount: doublePrecision("tds_amount").default(0),
  isGovtEntity: boolean("is_govt_entity").default(false),
  status: text("status").notNull(), // Draft | Verified | Approved | Overdue | Paid | Reversed (cheque/DD dishonour) | Cancelled
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  generatedAt: text("generated_at"),
  approvedAt: text("approved_at"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  /** When set, only the combined bundle PDF is issued (not individual premises PDF). */
  combinedBundleId: text("combined_bundle_id"),
});

export const rentCombinedInvoices = gapmc.table("rent_combined_invoices", {
  id: text("id").primaryKey(),
  bundleInvoiceNo: text("bundle_invoice_no").notNull().unique(),
  yardId: text("yard_id").notNull(),
  tenantLicenceId: text("tenant_licence_id").notNull(),
  unifiedEntityId: text("unified_entity_id"),
  periodMonth: text("period_month").notNull(),
  invoiceDate: text("invoice_date").notNull(),
  totalRentAmount: doublePrecision("total_rent_amount").notNull().default(0),
  totalCgst: doublePrecision("total_cgst").notNull().default(0),
  totalSgst: doublePrecision("total_sgst").notNull().default(0),
  totalTdsAmount: doublePrecision("total_tds_amount").notNull().default(0),
  totalAmount: doublePrecision("total_amount").notNull().default(0),
  status: text("status").notNull().default("Approved"),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
});

export const rentInvoicePaymentAllocations = gapmc.table("rent_invoice_payment_allocations", {
  id: text("id").primaryKey(),
  receiptId: text("receipt_id").notNull(),
  invoiceId: text("invoice_id").notNull(),
  amountInr: doublePrecision("amount_inr").notNull(),
  createdAt: text("created_at"),
});

/**
 * Advance rent deposits (prepaid against future rent invoices for a premises).
 * Distinct from rent_deposit_ledger (liability / collection ledger).
 */
export const advanceRentDeposits = gapmc.table("advance_rent_deposits", {
  id: text("id").primaryKey(),
  depositReceiptNo: text("deposit_receipt_no").notNull().unique(),
  yardId: text("yard_id").notNull(),
  traderLicenceId: text("trader_licence_id").notNull(),
  unifiedEntityId: text("unified_entity_id"),
  assetId: text("asset_id").notNull(),
  allotmentId: text("allotment_id"),
  depositDate: text("deposit_date").notNull(),
  periodFrom: text("period_from"),
  periodTo: text("period_to"),
  depositAmount: doublePrecision("deposit_amount").notNull(),
  adjustedAmount: doublePrecision("adjusted_amount").notNull().default(0),
  balanceAmount: doublePrecision("balance_amount").notNull(),
  /** Active | FullyAdjusted | Refunded | Forfeited */
  status: text("status").notNull().default("Active"),
  receiptId: text("receipt_id"),
  paymentMode: text("payment_mode"),
  paymentRef: text("payment_ref"),
  receivedBy: text("received_by"),
  remarks: text("remarks"),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** Running statement against each advance rent deposit receipt. */
export const advanceRentDepositEntries = gapmc.table("advance_rent_deposit_entries", {
  id: text("id").primaryKey(),
  depositId: text("deposit_id").notNull(),
  entryDate: text("entry_date").notNull(),
  /** Deposit | Adjustment | Refund | Forfeiture */
  entryType: text("entry_type").notNull(),
  /** +ve credit (deposit), -ve (adjustment / refund / forfeiture). */
  amountInr: doublePrecision("amount_inr").notNull(),
  balanceAfter: doublePrecision("balance_after").notNull(),
  invoiceId: text("invoice_id"),
  invoiceNo: text("invoice_no"),
  adjustmentRef: text("adjustment_ref"),
  rentReceiptId: text("rent_receipt_id"),
  rentReceiptNo: text("rent_receipt_no"),
  remarks: text("remarks"),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
});

/**
 * Payment adjustments (interest waiver, GST rate revision, deposit refund/forfeiture, etc.).
 * Separate from the counter Pay panel (mockup Screen 14).
 */
export const paymentAdjustments = gapmc.table("payment_adjustments", {
  id: text("id").primaryKey(),
  adjustmentNo: text("adjustment_no").notNull().unique(),
  yardId: text("yard_id").notNull(),
  traderLicenceId: text("trader_licence_id"),
  unifiedEntityId: text("unified_entity_id"),
  againstInvoiceId: text("against_invoice_id"),
  againstReceiptId: text("against_receipt_id"),
  advanceDepositId: text("advance_deposit_id"),
  /**
   * AdvanceDepositAutomatic | AdvanceDepositRefund | AdvanceDepositForfeiture |
   * ExcessPaymentCarryForward | InterestWaiver | GstRateRevision | Correction
   */
  adjustmentType: text("adjustment_type").notNull(),
  amountInr: doublePrecision("amount_inr").notNull(),
  reason: text("reason"),
  /** Draft | PendingApproval | Applied | Rejected */
  status: text("status").notNull().default("Draft"),
  dueBefore: doublePrecision("due_before"),
  dueAfter: doublePrecision("due_after"),
  createdBy: text("created_by"),
  approvedBy: text("approved_by"),
  createdAt: text("created_at"),
  approvedAt: text("approved_at"),
  updatedAt: text("updated_at"),
});

export const paymentAdjustmentSeq = gapmc.table("payment_adjustment_seq", {
  yearMonthKey: text("year_month_key").primaryKey(),
  lastSeq: integer("last_seq").notNull().default(0),
});

/**
 * Invoice final-total rounding audit (nearest whole rupee).
 * One Active row per invoice; do not merge into rent/CGST/SGST.
 */
export const invoiceRoundingDetails = gapmc.table("invoice_rounding_details", {
  id: text("id").primaryKey(),
  /** rent_invoices.id or rent_combined_invoices.id */
  invoiceId: text("invoice_id").notNull(),
  /** M-03-Rent | M-03-Combined */
  invoiceModule: text("invoice_module").notNull(),
  invoiceNo: text("invoice_no"),
  originalInvoiceAmount: doublePrecision("original_invoice_amount").notNull(),
  roundingAmount: doublePrecision("rounding_amount").notNull(),
  /** Addition | Discount | NoRounding */
  roundingType: text("rounding_type").notNull(),
  finalInvoiceAmount: doublePrecision("final_invoice_amount").notNull(),
  roundingDate: text("rounding_date").notNull(),
  createdBy: text("created_by"),
  createdOn: text("created_on").notNull(),
  /** Active | Superseded | Cancelled */
  recordStatus: text("record_status").notNull().default("Active"),
});

/** M-03: Effective-dated prorata / overstay billing configuration. */
export const rentBillingConfig = gapmc.table("rent_billing_config", {
  id: text("id").primaryKey(),
  effectiveFrom: text("effective_from").notNull(),
  prorataFactor: doublePrecision("prorata_factor").notNull().default(1),
  prorataDaysBasis: text("prorata_days_basis").notNull().default("Calendar"),
  prorataFixedDays: integer("prorata_fixed_days"),
  overstayFactor: doublePrecision("overstay_factor").notNull().default(2),
  overstayDaysBasis: text("overstay_days_basis").notNull().default("Calendar"),
  overstayFixedDays: integer("overstay_fixed_days"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const rentDepositLedger = gapmc.table("rent_deposit_ledger", {
  id: text("id").primaryKey(),
  tenantLicenceId: text("tenant_licence_id"),
  /** Denormalized Track A unified id (`TA:<tenant_licence_id>`); rent ledger is tenant-licence scoped. */
  unifiedEntityId: text("unified_entity_id"),
  assetId: text("asset_id").notNull(),
  entryDate: text("entry_date").notNull(),
  entryType: text("entry_type").notNull(), // OpeningBalance | Rent | Interest | InterestCollection | CGST | SGST | Collection | ChequeDishonour
  debit: doublePrecision("debit").default(0),
  credit: doublePrecision("credit").default(0),
  balance: doublePrecision("balance").notNull(),
  invoiceId: text("invoice_id"),
  receiptId: text("receipt_id"),
  /** For entry_type Interest: Unpaid | Paid (legacy null treated as Unpaid). */
  interestPaymentStatus: text("interest_payment_status"),
  /** For entry_type Interest: IOMS receipt that settled this accrual line. */
  settledReceiptId: text("settled_receipt_id"),
});

/** M-03 Rent revision overrides: effective-dated rent amount per allotment. */
export const rentRevisionOverrides = gapmc.table("rent_revision_overrides", {
  id: text("id").primaryKey(),
  allotmentId: text("allotment_id").notNull(),
  effectiveMonth: text("effective_month").notNull(), // YYYY-MM
  rentAmount: doublePrecision("rent_amount").notNull().default(0),
  /** FixedMonthlyRent | OtherDocumented — metadata; Approved rent_amount still drives invoices until rule engine lands. */
  revisionBasis: text("revision_basis").default("FixedMonthlyRent").notNull(),
  remarks: text("remarks"),
  /** Draft | Verified | Approved — only Approved affects monthly invoice generation. */
  status: text("status").notNull().default("Draft"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  workflowRevisionCount: integer("workflow_revision_count").notNull().default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  createdAt: text("created_at"),
  createdBy: text("created_by"),
});

export const creditNotes = gapmc.table("credit_notes", {
  id: text("id").primaryKey(),
  creditNoteNo: text("credit_note_no").notNull().unique(),
  invoiceId: text("invoice_id").notNull(),
  reason: text("reason").notNull(),
  amount: doublePrecision("amount").notNull(),
  status: text("status").notNull(), // Draft | Approved
  daUser: text("da_user"),
  approvedAt: text("approved_at"),
});

// ----- M-04: Market Fee & Commodities -----
/** Master list of quantity units (Kilogram, Nos, Liter, …). Managed under Admin → Units. */
export const measurementUnits = gapmc.table("measurement_units", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").default(true).notNull(),
  createdAt: text("created_at"),
});

export const commodities = gapmc.table("commodities", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  variety: text("variety"),
  /** @deprecated Prefer unitId + measurement_units; kept for legacy rows until backfilled. */
  unit: text("unit"),
  /** FK to gapmc.measurement_units.id when set; API resolves display `unit` label from master. */
  unitId: text("unit_id"),
  gradeType: text("grade_type"),
  isActive: boolean("is_active").default(true),
});

export const marketFeeRates = gapmc.table("market_fee_rates", {
  id: text("id").primaryKey(),
  commodityId: text("commodity_id").notNull(),
  feePercent: doublePrecision("fee_percent").default(1),
  validFrom: text("valid_from").notNull(),
  validTo: text("valid_to").notNull(),
  yardId: text("yard_id"),
});

/** US-M04-003: daily official prices per commodity per yard (derived from arrivals). */
export const marketDailyPrices = gapmc.table("market_daily_prices", {
  id: text("id").primaryKey(),
  yardId: text("yard_id").notNull(),
  date: text("date").notNull(), // YYYY-MM-DD
  commodityId: text("commodity_id").notNull(),
  minPriceInrPerUnit: doublePrecision("min_price_inr_per_unit").notNull(),
  maxPriceInrPerUnit: doublePrecision("max_price_inr_per_unit").notNull(),
  modalPriceInrPerUnit: doublePrecision("modal_price_inr_per_unit").notNull(),
  sampleCount: integer("sample_count").default(0).notNull(),
  totalQty: doublePrecision("total_qty").default(0).notNull(),
  generatedAt: text("generated_at"),
  generatedBy: text("generated_by"),
});

/** US-M04-004: market fee advance deposit / adjustment ledger. */
export const marketFeeLedger = gapmc.table("market_fee_ledger", {
  id: text("id").primaryKey(),
  traderLicenceId: text("trader_licence_id").notNull(),
  yardId: text("yard_id").notNull(),
  entryDate: text("entry_date").notNull(), // YYYY-MM-DD
  entryType: text("entry_type").notNull(), // Deposit | Adjustment | Refund
  /** +ve credit (deposit), -ve debit (adjustment/refund outflow). */
  amountInr: doublePrecision("amount_inr").notNull(),
  /** Optional linked receipt (M-05). */
  receiptId: text("receipt_id"),
  /** Optional: link back to source record (purchase transaction id etc). */
  sourceModule: text("source_module"),
  sourceRecordId: text("source_record_id"),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
});

/** US-M04-007: stored report snapshots (for HO + export + audit). */
export const marketCommodityReportSnapshots = gapmc.table("market_commodity_report_snapshots", {
  id: text("id").primaryKey(),
  reportKind: text("report_kind").notNull(), // Weekly | Fortnight | Monthly | Custom
  yardId: text("yard_id"), // null = all scoped/HO
  from: text("from").notNull(), // YYYY-MM-DD
  to: text("to").notNull(), // YYYY-MM-DD
  rowsJson: jsonb("rows_json").$type<unknown[]>().notNull(),
  generatedAt: text("generated_at").notNull(),
  generatedBy: text("generated_by"),
});

export const farmers = gapmc.table("farmers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** Business Farmer ID (M-04 Farmer Master). */
  farmerCode: text("farmer_code"),
  /** Farmer Krishi Card number (M-04 registry; client clarification). */
  krishiCardNo: text("krishi_card_no"),
  /** Full postal / street address (separate from village/taluka/district/state). */
  address: text("address"),
  village: text("village"),
  taluk: text("taluk"),
  district: text("district"),
  state: text("state"),
  mobile: text("mobile"),
  aadhaarToken: text("aadhaar_token"),
  yardId: text("yard_id").notNull(),
});

export const purchaseTransactions = gapmc.table("purchase_transactions", {
  id: text("id").primaryKey(),
  transactionNo: text("transaction_no").unique(),
  yardId: text("yard_id").notNull(),
  commodityId: text("commodity_id").notNull(),
  farmerId: text("farmer_id"),
  traderLicenceId: text("trader_licence_id").notNull(),
  /** Denormalized at insert/update for list/receipts when FK value was non-id legacy. */
  traderFirmNameSnapshot: text("trader_firm_name_snapshot"),
  traderLicenceNoSnapshot: text("trader_licence_no_snapshot"),
  quantity: doublePrecision("quantity").notNull(),
  unit: text("unit").notNull(),
  weight: doublePrecision("weight"),
  declaredValue: doublePrecision("declared_value").notNull(),
  marketFeePercent: doublePrecision("market_fee_percent").notNull(),
  marketFeeAmount: doublePrecision("market_fee_amount").notNull(),
  purchaseType: text("purchase_type").notNull(),
  grade: text("grade"),
  transactionDate: text("transaction_date").notNull(),
  /** FR-AST-014 phase-1: grace period transaction flag. */
  isGracePeriod: boolean("is_grace_period").default(false),
  /** Optional capture fields (voice / counter) for report display. */
  placeOfPurchase: text("place_of_purchase"),
  ratePerUnit: doublePrecision("rate_per_unit"),
  farmerNameSnapshot: text("farmer_name_snapshot"),
  status: text("status").notNull(),
  receiptId: text("receipt_id"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
  /** M-04 adjusted return: links to an Approved original purchase row. */
  parentTransactionId: text("parent_transaction_id"),
  entryKind: text("entry_kind").notNull().default("Original"), // Original | Adjustment
});

export type TraderVoiceSessionLine = {
  seq: number;
  commodityId: string | null;
  commodityName: string;
  quantity: number;
  unit: string;
  ratePerUnit: number;
  farmerName: string;
  placeOfPurchase: string;
  totalValue: number;
  confirmed: boolean;
};

/** AI / IVR trader transaction recording session (draft lines → submit to purchase_transactions). */
export const traderVoiceSessions = gapmc.table("trader_voice_sessions", {
  id: text("id").primaryKey(),
  traderLicenceId: text("trader_licence_id").notNull(),
  yardId: text("yard_id").notNull(),
  /** Open | Submitted | Abandoned */
  status: text("status").notNull().default("Open"),
  mobileVerified: boolean("mobile_verified").notNull().default(false),
  licenceClass: text("licence_class"),
  linesJson: jsonb("lines_json").$type<TraderVoiceSessionLine[]>().notNull().default([]),
  totalPurchaseValue: doublePrecision("total_purchase_value").notNull().default(0),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
  submittedAt: text("submitted_at"),
});

/** M-04 unified transaction wizard (cases A–G); multi-commodity counter entry + receipt. */
export const marketTransactions = gapmc.table("market_transactions", {
  id: text("id").primaryKey(),
  transactionNo: text("transaction_no").unique(),
  caseType: text("case_type").notNull(),
  entryLocationId: text("entry_location_id").notNull(),
  transactionDate: text("transaction_date").notNull(),
  transactionTime: text("transaction_time"),
  captureMode: text("capture_mode").notNull().default("Normal"),
  captureLocationText: text("capture_location_text"),
  vehicleNumber: text("vehicle_number"),
  vehicleMake: text("vehicle_make"),
  vehicleCapacityKg: doublePrecision("vehicle_capacity_kg"),
  traderLicenceId: text("trader_licence_id"),
  traderManualName: text("trader_manual_name"),
  traderManualContact: text("trader_manual_contact"),
  traderManualAddress: text("trader_manual_address"),
  receiverTraderLicenceId: text("receiver_trader_licence_id"),
  feePayer: text("fee_payer"),
  sellerType: text("seller_type"),
  farmerType: text("farmer_type"),
  farmerName: text("farmer_name"),
  farmerKrishiCard: text("farmer_krishi_card"),
  farmerContact: text("farmer_contact"),
  farmerAddress: text("farmer_address"),
  commoditySource: text("commodity_source"),
  placeOfOrigin: text("place_of_origin"),
  originatingState: text("originating_state"),
  destinationState: text("destination_state"),
  exitCheckpostsJson: text("exit_checkposts_json"),
  anyExitCheckpost: boolean("any_exit_checkpost").default(false),
  totalCommodityValue: doublePrecision("total_commodity_value").notNull().default(0),
  totalMarketFee: doublePrecision("total_market_fee").notNull().default(0),
  fineAmount: doublePrecision("fine_amount").notNull().default(0),
  securityDepositAmount: doublePrecision("security_deposit_amount").notNull().default(0),
  adminChargesAmount: doublePrecision("admin_charges_amount").notNull().default(0),
  totalPayable: doublePrecision("total_payable").notNull().default(0),
  paymentMode: text("payment_mode"),
  paymentDetailJson: text("payment_detail_json"),
  status: text("status").notNull().default("Draft"),
  receiptId: text("receipt_id"),
  /** Case E: check post (yard) where security deposit was refunded. */
  sdRefundCheckPostId: text("sd_refund_check_post_id"),
  /** Case E: refund transaction / exit permit reference linked to the original transit txn. */
  sdRefundTxnRef: text("sd_refund_txn_ref"),
  /** Case E: IOMS refund receipt id (PAYMENT-REFUND MKT FEE / SD outflow). */
  sdRefundReceiptId: text("sd_refund_receipt_id"),
  sdRefundDate: text("sd_refund_date"),
  sdRefundAmount: doublePrecision("sd_refund_amount"),
  sdRefundRecordedAt: text("sd_refund_recorded_at"),
  sdRefundRecordedBy: text("sd_refund_recorded_by"),
  /**
   * Case E: set when validity window ends without refund.
   * Unrefunded amount is retained / classified under accounting head "Security Deposit (Market Fee)".
   */
  sdExpiredAt: text("sd_expired_at"),
  /** Case E: when forfeiture was booked for accounting, reconciliation, and audit. */
  sdExpiredBookedAt: text("sd_expired_booked_at"),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
  finalizedAt: text("finalized_at"),
});

export const marketTransactionCommodities = gapmc.table("market_transaction_commodities", {
  id: text("id").primaryKey(),
  transactionId: text("transaction_id").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  commodityId: text("commodity_id").notNull(),
  quantity: doublePrecision("quantity").notNull(),
  unit: text("unit").notNull(),
  ratePerUnit: doublePrecision("rate_per_unit").notNull(),
  commodityValue: doublePrecision("commodity_value").notNull(),
  marketFeePercent: doublePrecision("market_fee_percent").notNull(),
  marketFeeAmount: doublePrecision("market_fee_amount").notNull(),
});

export const checkPostInward = gapmc.table("check_post_inward", {
  id: text("id").primaryKey(),
  entryNo: text("entry_no").unique(),
  checkPostId: text("check_post_id").notNull(),
  traderLicenceId: text("trader_licence_id"),
  invoiceNumber: text("invoice_number"),
  vehicleNumber: text("vehicle_number"),
  transactionType: text("transaction_type").notNull(), // Permanent | Passway/Transit | Temporary | Prepaid | Advance
  fromFirm: text("from_firm"),
  toFirm: text("to_firm"),
  fromState: text("from_state"),
  toState: text("to_state"),
  totalCharges: doublePrecision("total_charges"),
  /** Phase-1 linkage: MarketFee receipt (M-05) for this inward entry. */
  receiptId: text("receipt_id"),
  encodedData: text("encoded_data"),
  entryDate: text("entry_date").notNull(),
  /** FR-AST-014 phase-1: grace period transaction flag. */
  isGracePeriod: boolean("is_grace_period").default(false),
  officerId: text("officer_id"),
  status: text("status").notNull(), // Draft | Verified
});

export const checkPostInwardCommodities = gapmc.table("check_post_inward_commodities", {
  id: text("id").primaryKey(),
  inwardId: text("inward_id").notNull(),
  commodityId: text("commodity_id").notNull(),
  unit: text("unit").notNull(),
  quantity: doublePrecision("quantity").notNull(),
  value: doublePrecision("value").notNull(),
  marketFeePercent: doublePrecision("market_fee_percent"),
  marketFeeAmount: doublePrecision("market_fee_amount"),
});

export const checkPostOutward = gapmc.table("check_post_outward", {
  id: text("id").primaryKey(),
  entryNo: text("entry_no").unique(),
  checkPostId: text("check_post_id").notNull(),
  inwardRefId: text("inward_ref_id").notNull(),
  vehicleNumber: text("vehicle_number"),
  receiptNumber: text("receipt_number"),
  entryDate: text("entry_date").notNull(),
});

export const exitPermits = gapmc.table("exit_permits", {
  id: text("id").primaryKey(),
  permitNo: text("permit_no").notNull().unique(),
  inwardId: text("inward_id").notNull(),
  issuedDate: text("issued_date").notNull(),
  officerId: text("officer_id").notNull(),
});

export const checkPostBankDeposits = gapmc.table("check_post_bank_deposits", {
  id: text("id").primaryKey(),
  checkPostId: text("check_post_id").notNull(),
  depositDate: text("deposit_date").notNull(),
  bankName: text("bank_name").notNull(),
  accountNumber: text("account_number"),
  amount: doublePrecision("amount").notNull(),
  voucherDetails: text("voucher_details"),
  narration: text("narration"),
  status: text("status").notNull(), // Recorded | Verified
  verifiedBy: text("verified_by"),
});

/** M-04 Monthly market returns (FR-MKT-013/014/015): one per trader per period. */
export const marketMonthlyReturns = gapmc.table("market_monthly_returns", {
  id: text("id").primaryKey(),
  /** Track A linkage: trader licence id (entity scope for returns). */
  traderLicenceId: text("trader_licence_id").notNull(),
  /** YYYY-MM (month), or YYYY-Qn (quarter) if quarterly is enabled later. */
  period: text("period").notNull(),
  /** Draft | Submitted | Verified | Approved */
  status: text("status").notNull().default("Draft"),
  /** Acknowledgement reference number generated on submit. */
  acknowledgementRef: text("ack_ref").unique(),
  /** Self | Official (filed by authorised official on behalf). */
  filingMode: text("filing_mode").default("Self"),
  filedByUserId: text("filed_by_user_id"),
  /** Step-2 computed totals for convenience (derived from line rows but stored for display). */
  totalPurchaseValueInr: doublePrecision("total_purchase_value_inr").default(0),
  totalMarketFeeInr: doublePrecision("total_market_fee_inr").default(0),
  lateSubmissionFlag: boolean("late_submission_flag").default(false),
  /** ISO date of statutory deadline for this period (defaults to 7th of next month). */
  deadlineDate: text("deadline_date"),
  /** Days late at time of submission (0 when on/before deadline). */
  daysLate: integer("days_late").default(0),
  /** Computed simple daily interest for late filing (INR). */
  interestAmountInr: doublePrecision("interest_amount_inr").default(0),
  submittedAt: text("submitted_at"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** Line items per commodity for a monthly return. */
export const marketMonthlyReturnLines = gapmc.table("market_monthly_return_lines", {
  id: text("id").primaryKey(),
  returnId: text("return_id").notNull(),
  commodityId: text("commodity_id").notNull(),
  openingQty: doublePrecision("opening_qty").default(0),
  /** Total purchase qty/value auto-filled from yard + checkpost transactions for the period. */
  purchaseQty: doublePrecision("purchase_qty").default(0),
  purchaseValueInr: doublePrecision("purchase_value_inr").default(0),
  /** User-entered sales qty; closing auto-computed as opening + purchase - sales. */
  salesQty: doublePrecision("sales_qty").default(0),
  closingQty: doublePrecision("closing_qty").default(0),
});

// ----- M-06: Payment Voucher Management -----
export const expenditureHeads = gapmc.table("expenditure_heads", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  description: text("description").notNull(),
  category: text("category"),
  tallyLedgerId: text("tally_ledger_id"),
  isActive: boolean("is_active").default(true),
});

export const paymentVouchers = gapmc.table("payment_vouchers", {
  id: text("id").primaryKey(),
  voucherNo: text("voucher_no").unique(),
  voucherType: text("voucher_type").notNull(), // Salary | ContractorBill | OperationalExpense | AdvanceRequest | Refund
  yardId: text("yard_id").notNull(),
  expenditureHeadId: text("expenditure_head_id").notNull(),
  payeeName: text("payee_name").notNull(),
  payeeAccount: text("payee_account"),
  payeeBank: text("payee_bank"),
  amount: doublePrecision("amount").notNull(),
  description: text("description"),
  sourceModule: text("source_module"), // M-07 | M-08 | M-01
  sourceRecordId: text("source_record_id"),
  supportingDocs: jsonb("supporting_docs").$type<string[]>(),
  /** Works A18: TDS on payment voucher */
  tdsApplicable: boolean("tds_applicable").default(false),
  tdsSection: text("tds_section"),
  tdsRatePercent: doublePrecision("tds_rate_percent"),
  tdsApplicableAmount: doublePrecision("tds_applicable_amount"),
  tdsAmount: doublePrecision("tds_amount").default(0),
  netPayable: doublePrecision("net_payable"),
  status: text("status").notNull(), // Draft | Submitted | Verified | Approved | Paid | Rejected
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  paidAt: text("paid_at"),
  paymentRef: text("payment_ref"),
  /** Cash | Cheque | DD | Online (required when marking Paid — A15) */
  paymentMode: text("payment_mode"),
  createdAt: text("created_at"),
  rejectionReasonCode: text("rejection_reason_code"),
  rejectionRemarks: text("rejection_remarks"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  dvReturnRemarks: text("dv_return_remarks"),
});

export const advanceRequests = gapmc.table("advance_requests", {
  id: text("id").primaryKey(),
  voucherId: text("voucher_id").notNull(),
  employeeId: text("employee_id").notNull(),
  purpose: text("purpose").notNull(),
  amount: doublePrecision("amount").notNull(),
  recoverySchedule: text("recovery_schedule"),
  recoveredAmount: doublePrecision("recovered_amount").default(0),
});

// ----- M-07: Vehicle Fleet Management -----

/** Make/Model master for fleet + market transaction vehicle dropdown. */
export const vehicleCategories = gapmc.table("vehicle_categories", {
  id: text("id").primaryKey(),
  /** Display value in Make/Model dropdowns. */
  name: text("name").notNull(),
  capacityKg: doublePrecision("capacity_kg"),
  manufacturerCompany: text("manufacturer_company"),
  /** Active | Inactive */
  status: text("status").notNull().default("Active"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const vehicles = gapmc.table("vehicles", {
  id: text("id").primaryKey(),
  registrationNo: text("registration_no").notNull().unique(),
  vehicleType: text("vehicle_type").notNull(),
  capacity: text("capacity"),
  yardId: text("yard_id").notNull(),
  make: text("make"),
  model: text("model"),
  /** Optional FK to vehicle_categories (Make/Model master). */
  vehicleCategoryId: text("vehicle_category_id"),
  yearOfManufacture: integer("year_of_manufacture"),
  fuelType: text("fuel_type"), // Petrol | Diesel | CNG | Electric | Other
  ownershipType: text("ownership_type"), // Owned | Hired
  ownershipVendorName: text("ownership_vendor_name"),
  purchaseDate: text("purchase_date"),
  purchaseValue: doublePrecision("purchase_value"),
  insuranceExpiry: text("insurance_expiry"),
  fitnessExpiry: text("fitness_expiry"),
  pucExpiry: text("puc_expiry"),
  /** RC/insurance/fitness/PUC scans (uploads under uploads/fleet/vehicles/{id}/). */
  documents: jsonb("documents").$type<string[]>(),
  status: text("status").notNull(), // Active | UnderRepair | Decommissioned
  doUser: text("do_user"),
  daUser: text("da_user"),
});

export const vehicleTripLog = gapmc.table("vehicle_trip_log", {
  id: text("id").primaryKey(),
  vehicleId: text("vehicle_id").notNull(),
  driverId: text("driver_id"),
  tripDate: text("trip_date").notNull(),
  purpose: text("purpose"),
  route: text("route"),
  odometerStart: doublePrecision("odometer_start"),
  odometerEnd: doublePrecision("odometer_end"),
  distanceKm: doublePrecision("distance_km"),
  fuelConsumed: doublePrecision("fuel_consumed"),
  fuelFilledLitres: doublePrecision("fuel_filled_litres"),
  fuelCostInr: doublePrecision("fuel_cost_inr"),
  /** Optional scan(s) for fuel receipts under uploads/fleet/trips/{id}/. */
  fuelReceiptDocs: jsonb("fuel_receipt_docs").$type<string[]>(),
  officerId: text("officer_id"),
});

export const vehicleFuelRegister = gapmc.table("vehicle_fuel_register", {
  id: text("id").primaryKey(),
  vehicleId: text("vehicle_id").notNull(),
  fuelDate: text("fuel_date").notNull(),
  quantityLitres: doublePrecision("quantity_litres").notNull(),
  ratePerLitre: doublePrecision("rate_per_litre"),
  totalAmount: doublePrecision("total_amount"),
  voucherId: text("voucher_id"),
  officerId: text("officer_id"),
});

export const vehicleMaintenance = gapmc.table("vehicle_maintenance", {
  id: text("id").primaryKey(),
  vehicleId: text("vehicle_id").notNull(),
  maintenanceType: text("maintenance_type").notNull(), // Scheduled | Repair | Inspection
  serviceDate: text("service_date").notNull(),
  odometerReadingKm: doublePrecision("odometer_reading_km"),
  description: text("description"),
  cost: doublePrecision("cost"),
  vendorName: text("vendor_name"),
  invoiceNo: text("invoice_no"),
  /** Optional workshop invoice docs under uploads/fleet/maintenance/{id}/. */
  invoiceDocs: jsonb("invoice_docs").$type<string[]>(),
  /** For high-cost maintenance: link to M-08 works/work order. */
  workId: text("work_id"),
  /** Emergency breakdown: post-facto approval path. */
  isEmergency: boolean("is_emergency").default(false),
  voucherId: text("voucher_id"),
  nextServiceDate: text("next_service_date"),
  officerId: text("officer_id"),
});

// ----- M-08: Construction & Maintenance -----
/** Shared vendor master (Works + later AMC). */
export const vendors = gapmc.table("vendors", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  code: text("code"),
  gstin: text("gstin"),
  pan: text("pan"),
  contactName: text("contact_name"),
  phone: text("phone"),
  email: text("email"),
  address: text("address"),
  status: text("status").notNull().default("Active"), // Active | Inactive
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const works = gapmc.table("works", {
  id: text("id").primaryKey(),
  workNo: text("work_no").unique(),
  yardId: text("yard_id").notNull(),
  workType: text("work_type").notNull(),
  description: text("description"),
  location: text("location"),
  /** @deprecated Prefer vendorId; kept for legacy rows. */
  contractorName: text("contractor_name"),
  contractorContact: text("contractor_contact"),
  vendorId: text("vendor_id"),
  estimateAmount: doublePrecision("estimate_amount"),
  tenderValue: doublePrecision("tender_value"),
  /** WO value excl. GST — base for 10% advance cap. */
  woAmountExclGst: doublePrecision("wo_amount_excl_gst"),
  workOrderNo: text("work_order_no"),
  workOrderDate: text("work_order_date"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  completionDate: text("completion_date"),
  /** Draft | Verified | Approved | Rejected | Completed | Closed */
  status: text("status").notNull(),
  scopeText: text("scope_text"),
  termsConditions: text("terms_conditions"),
  dlpMonths: integer("dlp_months"),
  penaltyText: text("penalty_text"),
  retentionPercent: doublePrecision("retention_percent"),
  remarks: text("remarks"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  updatedAt: text("updated_at"),
});

export const worksBills = gapmc.table("works_bills", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull(),
  billNo: text("bill_no"),
  billDate: text("bill_date").notNull(),
  /** Total = taxable + GST (GST-inclusive total). */
  amount: doublePrecision("amount").notNull(),
  taxableAmount: doublePrecision("taxable_amount"),
  gstPercent: doublePrecision("gst_percent"),
  gstAmount: doublePrecision("gst_amount"),
  cumulativePaid: doublePrecision("cumulative_paid").default(0),
  voucherId: text("voucher_id"),
  /** Draft | Verified | Approved | Rejected | Locked */
  status: text("status").notNull(),
  approvedBy: text("approved_by"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  lockedAt: text("locked_at"),
  overbillingOverrideRemark: text("overbilling_override_remark"),
  remarks: text("remarks"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** Mobilization advance — one row per work order. */
export const worksAdvances = gapmc.table("works_advances", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull().unique(),
  amount: doublePrecision("amount").notNull(),
  status: text("status").notNull().default("Draft"), // Draft | Verified | Approved | Rejected
  remarks: text("remarks"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const worksAdvanceAdjustments = gapmc.table("works_advance_adjustments", {
  id: text("id").primaryKey(),
  advanceId: text("advance_id").notNull(),
  billId: text("bill_id"),
  voucherId: text("voucher_id"),
  amount: doublePrecision("amount").notNull(),
  remarks: text("remarks"),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
});

/** Security Deposit / Performance Bank Guarantee. */
export const worksSdPbg = gapmc.table("works_sd_pbg", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull(),
  instrumentType: text("instrument_type").notNull(), // SD | PBG
  amount: doublePrecision("amount").notNull(),
  mode: text("mode").notNull(), // Cash | DD | BG | Other
  instrumentNo: text("instrument_no"),
  bankName: text("bank_name"),
  validFrom: text("valid_from"),
  validTo: text("valid_to"),
  otherDetails: text("other_details"),
  /** Active | Released | Invoked */
  status: text("status").notNull().default("Active"),
  /** @deprecated Prefer releaseDate + release letter upload after WO completion */
  releaseStatus: text("release_status"),
  releaseRemarks: text("release_remarks"),
  releaseDate: text("release_date"),
  /** Stored file name under works/sd-pbg/{id}/ */
  releaseLetterFile: text("release_letter_file"),
  releasedBy: text("released_by"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  voucherId: text("voucher_id"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** Optional licenses / approvals / other scans attached to a Work Order. */
export const worksDocuments = gapmc.table("works_documents", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull(),
  category: text("category").notNull().default("Other"), // License | Approval | Other
  originalName: text("original_name"),
  storedName: text("stored_name").notNull(),
  uploadedBy: text("uploaded_by"),
  createdAt: text("created_at"),
});

/** Multi-bill payment lines linked to an M-06 payment voucher. */
export const worksPaymentAllocations = gapmc.table("works_payment_allocations", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull(),
  voucherId: text("voucher_id").notNull(),
  billId: text("bill_id").notNull(),
  amount: doublePrecision("amount").notNull(),
  advanceAdjusted: doublePrecision("advance_adjusted").notNull().default(0),
  createdBy: text("created_by"),
  createdAt: text("created_at"),
});

/** US-M08-002: milestone/progress entries per work/project. */
export const worksMilestones = gapmc.table("works_milestones", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull(),
  milestoneName: text("milestone_name").notNull(),
  expectedDate: text("expected_date"),
  actualDate: text("actual_date"),
  percentComplete: integer("percent_complete").notNull(), // 0..100 (monotonic per work)
  valueOfWorkInr: doublePrecision("value_of_work_inr").default(0).notNull(),
  /** Stored file names under uploads/works/milestones/{id}/ (same blob store as vouchers/dak). */
  attachments: jsonb("attachments").$type<string[]>(),
  status: text("status").notNull(), // Draft | Verified | Approved
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  createdAt: text("created_at"),
});

/** US-M08-002: final account per work/project. */
export const worksFinalAccounts = gapmc.table("works_final_accounts", {
  id: text("id").primaryKey(),
  workId: text("work_id").notNull().unique(),
  actualCostInr: doublePrecision("actual_cost_inr").notNull(),
  sanctionedAmountInr: doublePrecision("sanctioned_amount_inr"),
  revisedEstimateApprovedBy: text("revised_estimate_approved_by"),
  revisedEstimateRemarks: text("revised_estimate_remarks"),
  supportingDocs: jsonb("supporting_docs").$type<string[]>(),
  status: text("status").notNull(), // Draft | Submitted | Approved
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  createdAt: text("created_at"),
  approvedAt: text("approved_at"),
});

export const amcContracts = gapmc.table("amc_contracts", {
  id: text("id").primaryKey(),
  yardId: text("yard_id").notNull(),
  contractorName: text("contractor_name").notNull(),
  description: text("description"),
  amountPerPeriod: doublePrecision("amount_per_period").notNull(),
  periodType: text("period_type"), // Monthly | Quarterly | Annual
  contractStart: text("contract_start").notNull(),
  contractEnd: text("contract_end").notNull(),
  status: text("status").notNull(), // Active | Expired | Renewed
  daUser: text("da_user"),
});

export const amcBills = gapmc.table("amc_bills", {
  id: text("id").primaryKey(),
  amcId: text("amc_id").notNull(),
  billDate: text("bill_date").notNull(),
  amount: doublePrecision("amount").notNull(),
  voucherId: text("voucher_id"),
});

export const landRecords = gapmc.table("land_records", {
  id: text("id").primaryKey(),
  yardId: text("yard_id").notNull(),
  surveyNo: text("survey_no").notNull(),
  village: text("village"),
  taluk: text("taluk"),
  district: text("district"),
  areaSqm: doublePrecision("area_sqm"),
  saleDeedNo: text("sale_deed_no"),
  saleDeedDate: text("sale_deed_date"),
  encumbrance: text("encumbrance"),
  remarks: text("remarks"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});

export const fixedAssets = gapmc.table("fixed_assets", {
  id: text("id").primaryKey(),
  yardId: text("yard_id").notNull(),
  assetType: text("asset_type").notNull(),
  description: text("description"),
  acquisitionDate: text("acquisition_date").notNull(),
  acquisitionValue: doublePrecision("acquisition_value").notNull(),
  usefulLifeYears: integer("useful_life_years"),
  depreciationMethod: text("depreciation_method"),
  currentBookValue: doublePrecision("current_book_value"),
  disposalDate: text("disposal_date"),
  disposalValue: doublePrecision("disposal_value"),
  disposalApprovedBy: text("disposal_approved_by"),
  worksId: text("works_id"),
  status: text("status").notNull(), // Active | Disposed
});

// ----- M-09: Correspondence Management -----
/** Atomic sequence for auto-generated dak inward diary numbers (per yard or central — see system_config dak_diary_sequence_scope). */
export const dakDiarySequence = gapmc.table(
  "dak_diary_sequence",
  {
    scopeKey: text("scope_key").notNull(),
    financialYear: text("financial_year").notNull(),
    lastSeq: integer("last_seq").default(0).notNull(),
  },
  (t) => [primaryKey({ columns: [t.scopeKey, t.financialYear] })]
);

export const dakInward = gapmc.table("dak_inward", {
  id: text("id").primaryKey(),
  yardId: text("yard_id"), // optional; when set, scoped by user's yards
  diaryNo: text("diary_no").unique(),
  receivedDate: text("received_date").notNull(),
  fromParty: text("from_party").notNull(),
  fromAddress: text("from_address"),
  /**
   * Location Master id when "Received from Yard / Checkpost / HO" = Yes.
   * Used to preselect the location dropdown on Edit.
   */
  fromLocationId: text("from_location_id"),
  subject: text("subject").notNull(),
  modeOfReceipt: text("mode_of_receipt").notNull(), // Hand | Post | Courier | Email | Fax
  receivedBy: text("received_by"),
  assignedTo: text("assigned_to"),
  deadline: text("deadline"),
  fileRef: text("file_ref"),
  /** Stored scan/file names under uploads/dak/inward/{id}/ (see dak attachment routes). */
  attachments: jsonb("attachments").$type<string[]>(),
  status: text("status").notNull(), // Pending | InProgress | Closed
  createdAt: text("created_at"),
});

export type DakOutwardRecipient = {
  name: string;
  address: string;
  /** When set, row was filled from Location Master (HO / Yard / Checkpost). */
  locationId?: string | null;
};

export const dakOutward = gapmc.table("dak_outward", {
  id: text("id").primaryKey(),
  yardId: text("yard_id"), // optional; when set, scoped by user's yards
  despatchNo: text("despatch_no").unique(),
  despatchDate: text("despatch_date").notNull(),
  toParty: text("to_party").notNull(),
  toAddress: text("to_address"),
  /** Primary To recipients (external rows and/or location-mapped). */
  toRecipientsJson: jsonb("to_recipients_json").$type<DakOutwardRecipient[] | null>(),
  /** Copy-to recipients (external and/or location-mapped). */
  copyToJson: jsonb("copy_to_json").$type<DakOutwardRecipient[] | null>(),
  subject: text("subject").notNull(),
  modeOfDespatch: text("mode_of_despatch").notNull(),
  inwardRefId: text("inward_ref_id"),
  fileRef: text("file_ref"),
  /** Stored scan/file names under uploads/dak/outward/{id}/ (see dak attachment routes). */
  attachments: jsonb("attachments").$type<string[]>(),
  despatchedBy: text("despatched_by"),
  createdAt: text("created_at"),
});

export const dakActionLog = gapmc.table("dak_action_log", {
  id: text("id").primaryKey(),
  inwardId: text("inward_id").notNull(),
  actionBy: text("action_by").notNull(),
  actionDate: text("action_date").notNull(),
  actionNote: text("action_note"),
  statusAfter: text("status_after"),
});

export const dakEscalations = gapmc.table("dak_escalations", {
  id: text("id").primaryKey(),
  inwardId: text("inward_id").notNull(),
  escalatedTo: text("escalated_to").notNull(),
  escalationReason: text("escalation_reason"),
  escalatedAt: text("escalated_at").notNull(),
  resolvedAt: text("resolved_at"),
});

// ----- Bug tracking (all authenticated users may report; ADMIN manages lifecycle) -----
export const bugTicketSeq = gapmc.table("bug_ticket_seq", {
  year: text("year").primaryKey(),
  lastSeq: integer("last_seq").notNull().default(0),
});

export const bugTickets = gapmc.table("bug_tickets", {
  id: text("id").primaryKey(),
  ticketNo: text("ticket_no").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  bugType: text("bug_type").notNull(),
  bugSubtype: text("bug_subtype").notNull(),
  severity: text("severity").notNull(), // low | medium | high | critical
  status: text("status").notNull(), // open | in_progress | resolved | closed
  reporterUserId: text("reporter_user_id").notNull(),
  assignedToUserId: text("assigned_to_user_id"),
  resolutionSummary: text("resolution_summary"),
  closedByUserId: text("closed_by_user_id"),
  resolvedAt: text("resolved_at"),
  closedAt: text("closed_at"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const bugAttachments = gapmc.table("bug_attachments", {
  id: text("id").primaryKey(),
  bugTicketId: text("bug_ticket_id").notNull(),
  uploadedByUserId: text("uploaded_by_user_id").notNull(),
  originalFilename: text("original_filename").notNull(),
  storedFilename: text("stored_filename").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  createdAt: text("created_at").notNull(),
});

export const bugComments = gapmc.table("bug_comments", {
  id: text("id").primaryKey(),
  bugTicketId: text("bug_ticket_id").notNull(),
  userId: text("user_id").notNull(),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull(),
});

// ----- Multi-premises agreements / renewal / notices (M-02) -----

/** One agreement covering one or more premises in a single yard. */
export const premisesAgreements = gapmc.table("premises_agreements", {
  id: text("id").primaryKey(),
  /** Human-readable unique agreement ref (AGR-…). */
  agreementNo: text("agreement_no").notNull().unique(),
  /** TrackA | TrackB */
  track: text("track").notNull(),
  traderLicenceId: text("trader_licence_id"),
  entityId: text("entity_id"),
  yardId: text("yard_id").notNull(),
  allotteeName: text("allottee_name").notNull(),
  allotmentDate: text("allotment_date"),
  fromDate: text("from_date").notNull(),
  toDate: text("to_date").notNull(),
  agreementType: text("agreement_type").notNull().default("RentalAgreement"),
  agreementRef: text("agreement_ref"),
  rentRevisionMode: text("rent_revision_mode").notNull().default("StandardConsecutiveRenewal"),
  /** Starts at 1 for new agreements; +1 on each successful renewal. */
  agreementPeriodNumber: integer("agreement_period_number").notNull().default(1),
  /** Revision due at period frequency+1, then every frequency periods. */
  rentRevisionFrequency: integer("rent_revision_frequency").notNull().default(3),
  renewalTenureMonths: integer("renewal_tenure_months"),
  penaltyClauseRef: text("penalty_clause_ref"),
  penaltyMethod: text("penalty_method"),
  penaltyRate: doublePrecision("penalty_rate"),
  totalSecurityDeposit: doublePrecision("total_security_deposit").notNull().default(0),
  /** Draft | Verified | Approved | Rejected */
  approvalStatus: text("approval_status").notNull().default("Draft"),
  /** One of 9 renewal statuses (see shared/premises-agreement). */
  renewalStatus: text("renewal_status").notNull().default("Active"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  dvReturnRemarks: text("dv_return_remarks"),
  rejectionRemarks: text("rejection_remarks"),
  agreementDocFile: text("agreement_doc_file"),
  agreementDocUploadedAt: text("agreement_doc_uploaded_at"),
  gstApplicable: boolean("gst_applicable").notNull().default(true),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const agreementPremisesLines = gapmc.table("agreement_premises_lines", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  assetId: text("asset_id").notNull(),
  monthlyRent: doublePrecision("monthly_rent").notNull().default(0),
  depositShare: doublePrecision("deposit_share").notNull().default(0),
  areaSqm: doublePrecision("area_sqm"),
  /** Pending | Active | Vacating | Vacated */
  tenancyStatus: text("tenancy_status").notNull().default("Pending"),
  vacatedOn: text("vacated_on"),
  /** Bridge to legacy single-row allotments for rent billing. */
  legacyAssetAllotmentId: text("legacy_asset_allotment_id"),
  legacyEntityAllotmentId: text("legacy_entity_allotment_id"),
  rentRevisionModeOverride: text("rent_revision_mode_override"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const agreementRenewals = gapmc.table("agreement_renewals", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  renewalDate: text("renewal_date").notNull(),
  priorFromDate: text("prior_from_date").notNull(),
  priorToDate: text("prior_to_date").notNull(),
  renewalFromDate: text("renewal_from_date").notNull(),
  renewalToDate: text("renewal_to_date").notNull(),
  priorPeriodNumber: integer("prior_period_number").notNull(),
  newPeriodNumber: integer("new_period_number").notNull(),
  /** Draft | Initiated | PendingRevision | PendingPenalty | Completed | Cancelled */
  status: text("status").notNull().default("Draft"),
  revisionBatchId: text("revision_batch_id"),
  penaltyId: text("penalty_id"),
  remarks: text("remarks"),
  completedAt: text("completed_at"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const renewalNotices = gapmc.table("renewal_notices", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  noticeNo: text("notice_no").notNull().unique(),
  versionNo: integer("version_no").notNull().default(1),
  noticeDate: text("notice_date").notNull(),
  lastDateToRenew: text("last_date_to_renew"),
  pdfFile: text("pdf_file"),
  generatedBy: text("generated_by"),
  generatedAt: text("generated_at").notNull(),
  dispatchDate: text("dispatch_date"),
  dispatchRemarks: text("dispatch_remarks"),
  isReprint: boolean("is_reprint").notNull().default(false),
});

export const rentRevisionBatches = gapmc.table("rent_revision_batches", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  renewalId: text("renewal_id"),
  effectiveDate: text("effective_date").notNull(),
  revisionBasis: text("revision_basis").notNull().default("FixedMonthlyRent"),
  /** Draft | Verified | Approved | Returned | Rejected */
  status: text("status").notNull().default("Draft"),
  remarks: text("remarks"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  returnRemarks: text("return_remarks"),
  rejectionRemarks: text("rejection_remarks"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const rentRevisionLines = gapmc.table("rent_revision_lines", {
  id: text("id").primaryKey(),
  batchId: text("batch_id").notNull(),
  agreementLineId: text("agreement_line_id").notNull(),
  assetId: text("asset_id").notNull(),
  existingRent: doublePrecision("existing_rent").notNull(),
  revisedRent: doublePrecision("revised_rent").notNull(),
  createdAt: text("created_at").notNull(),
});

export const delayPenalties = gapmc.table("delay_penalties", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  renewalId: text("renewal_id"),
  expiryDate: text("expiry_date").notNull(),
  regularisationDate: text("regularisation_date").notNull(),
  daysOfDelay: integer("days_of_delay").notNull(),
  method: text("method").notNull(),
  rate: doublePrecision("rate").notNull(),
  calculatedAmount: doublePrecision("calculated_amount").notNull(),
  /** Draft | Verified | Approved | Returned | Rejected */
  status: text("status").notNull().default("Draft"),
  remarks: text("remarks"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  returnRemarks: text("return_remarks"),
  rejectionRemarks: text("rejection_remarks"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const vacationEvictionEvents = gapmc.table("vacation_eviction_events", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  agreementLineId: text("agreement_line_id").notNull(),
  /** PrematureIntimation | EndDateVacation | EvictionByOrder */
  caseType: text("case_type").notNull(),
  intimationDate: text("intimation_date"),
  proposedVacationDate: text("proposed_vacation_date"),
  actualVacationDate: text("actual_vacation_date"),
  orderType: text("order_type"),
  orderRefNo: text("order_ref_no"),
  orderDate: text("order_date"),
  orderDocFile: text("order_doc_file"),
  remarks: text("remarks"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const fullFinalSettlements = gapmc.table("full_final_settlements", {
  id: text("id").primaryKey(),
  agreementId: text("agreement_id").notNull(),
  agreementLineId: text("agreement_line_id").notNull(),
  vacationEventId: text("vacation_event_id").notNull(),
  revisionNo: integer("revision_no").notNull().default(1),
  outstandingRent: doublePrecision("outstanding_rent").notNull().default(0),
  interestAmount: doublePrecision("interest_amount").notNull().default(0),
  otherDues: doublePrecision("other_dues").notNull().default(0),
  additionalReceivable: doublePrecision("additional_receivable").notNull().default(0),
  depositHeld: doublePrecision("deposit_held").notNull().default(0),
  deductions: doublePrecision("deductions").notNull().default(0),
  systemCalculatedNet: doublePrecision("system_calculated_net").notNull().default(0),
  proposedAdjustmentsJson: text("proposed_adjustments_json"),
  approvedAdjustmentsJson: text("approved_adjustments_json"),
  finalApprovedNet: doublePrecision("final_approved_net"),
  /** Draft | Verified | Approved | Returned | Rejected */
  status: text("status").notNull().default("Draft"),
  remarks: text("remarks"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const finalDemandNotices = gapmc.table("final_demand_notices", {
  id: text("id").primaryKey(),
  settlementId: text("settlement_id").notNull(),
  agreementId: text("agreement_id").notNull(),
  noticeNo: text("notice_no").notNull().unique(),
  versionNo: integer("version_no").notNull().default(1),
  noticeDate: text("notice_date").notNull(),
  paymentDueDate: text("payment_due_date"),
  totalPayable: doublePrecision("total_payable").notNull(),
  pdfFile: text("pdf_file"),
  generatedBy: text("generated_by"),
  generatedAt: text("generated_at").notNull(),
});

export const premisesAgreementSeq = gapmc.table("premises_agreement_seq", {
  yearKey: text("year_key").primaryKey(),
  lastSeq: integer("last_seq").notNull().default(0),
});

export const renewalNoticeSeq = gapmc.table("renewal_notice_seq", {
  yearKey: text("year_key").primaryKey(),
  lastSeq: integer("last_seq").notNull().default(0),
});

export const finalDemandNoticeSeq = gapmc.table("final_demand_notice_seq", {
  yearKey: text("year_key").primaryKey(),
  lastSeq: integer("last_seq").notNull().default(0),
});

// ----- Leave and Licence Agreement Generator -----

/** One Leave & Licence agreement linked to a premises allotment/renewal. */
export const leaveLicenceAgreements = gapmc.table("leave_licence_agreements", {
  id: text("id").primaryKey(),
  premisesAgreementId: text("premises_agreement_id").notNull(),
  allotmentRef: text("allotment_ref").notNull(),
  /** New | Renewal */
  basis: text("basis").notNull().default("New"),
  licenceOrEntityNo: text("licence_or_entity_no"),
  renewalNo: integer("renewal_no").notNull().default(1),
  /** Draft | Final | Executed | Cancelled */
  status: text("status").notNull().default("Draft"),
  currentVersionNo: integer("current_version_no").notNull().default(0),
  supersededById: text("superseded_by_id"),
  cancelledFromId: text("cancelled_from_id"),
  cancelReason: text("cancel_reason"),
  cancelEffectiveDate: text("cancel_effective_date"),
  cancelOrderRef: text("cancel_order_ref"),
  cancelOrderFile: text("cancel_order_file"),
  cancelledAt: text("cancelled_at"),
  cancelledBy: text("cancelled_by"),
  executedAt: text("executed_at"),
  executedBy: text("executed_by"),
  signedScanFile: text("signed_scan_file"),
  signedScanUploadedAt: text("signed_scan_uploaded_at"),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const leaveLicenceAgreementVersions = gapmc.table("leave_licence_agreement_versions", {
  id: text("id").primaryKey(),
  leaveLicenceAgreementId: text("leave_licence_agreement_id").notNull(),
  versionNo: integer("version_no").notNull(),
  /** Draft | Final | Voided | Executed */
  kind: text("kind").notNull().default("Draft"),
  snapshotJson: text("snapshot_json").notNull(),
  contentSha256: text("content_sha256"),
  pdfFile: text("pdf_file"),
  pdfPageCount: integer("pdf_page_count"),
  generatedBy: text("generated_by"),
  generatedAt: text("generated_at").notNull(),
  voidedAt: text("voided_at"),
});

/**
 * M-02 godown security deposit per premises (Held | Reserved | Refunded).
 * One row per premises deposit; consolidated SECDEP receipts may cover many rows.
 */
export const premisesSecurityDeposits = gapmc.table("premises_security_deposits", {
  id: text("id").primaryKey(),
  yardId: text("yard_id").notNull(),
  assetId: text("asset_id").notNull(),
  premisesLabel: text("premises_label"),
  /** TraderLicence | Entity */
  payerType: text("payer_type").notNull(),
  payerRefId: text("payer_ref_id").notNull(),
  payerName: text("payer_name"),
  unifiedEntityId: text("unified_entity_id"),
  assetAllotmentId: text("asset_allotment_id"),
  entityAllotmentId: text("entity_allotment_id"),
  premisesAgreementId: text("premises_agreement_id"),
  agreementLineId: text("agreement_line_id"),
  amount: doublePrecision("amount").notNull(),
  /** Held | Reserved | Refunded */
  status: text("status").notNull().default("Held"),
  depositReceiptId: text("deposit_receipt_id"),
  depositReceiptNo: text("deposit_receipt_no"),
  depositReceiptDate: text("deposit_receipt_date"),
  refundProposalId: text("refund_proposal_id"),
  refundReceiptId: text("refund_receipt_id"),
  refundReceiptNo: text("refund_receipt_no"),
  refundedAt: text("refunded_at"),
  vacatedOn: text("vacated_on"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

/** Refund of Security Deposit of Premises — DO → DV → DA proposal. */
export const sdRefundProposals = gapmc.table("sd_refund_proposals", {
  id: text("id").primaryKey(),
  proposalNo: text("proposal_no").notNull().unique(),
  yardId: text("yard_id").notNull(),
  payerType: text("payer_type").notNull(),
  payerRefId: text("payer_ref_id").notNull(),
  payerName: text("payer_name"),
  unifiedEntityId: text("unified_entity_id"),
  proposalDate: text("proposal_date").notNull(),
  selectedDepositTotal: doublePrecision("selected_deposit_total").notNull().default(0),
  deductionsTotal: doublePrecision("deductions_total").notNull().default(0),
  netPayable: doublePrecision("net_payable").notNull().default(0),
  /** Draft | PendingVerification | PendingApproval | Approved | ReturnedToDO | Rejected | Completed */
  status: text("status").notNull().default("Draft"),
  paymentMode: text("payment_mode"),
  paymentDate: text("payment_date"),
  chequeNo: text("cheque_no"),
  bankName: text("bank_name"),
  chequeDate: text("cheque_date"),
  utrRef: text("utr_ref"),
  paymentRemarks: text("payment_remarks"),
  doUser: text("do_user"),
  dvUser: text("dv_user"),
  daUser: text("da_user"),
  submittedAt: text("submitted_at"),
  verifiedAt: text("verified_at"),
  approvedAt: text("approved_at"),
  returnedAt: text("returned_at"),
  rejectedAt: text("rejected_at"),
  returnOrRejectRemarks: text("return_or_reject_remarks"),
  refundReceiptId: text("refund_receipt_id"),
  refundReceiptNo: text("refund_receipt_no"),
  workflowRevisionCount: integer("workflow_revision_count").default(0),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
});

export const sdRefundProposalDeposits = gapmc.table("sd_refund_proposal_deposits", {
  id: text("id").primaryKey(),
  proposalId: text("proposal_id").notNull(),
  depositId: text("deposit_id").notNull(),
  amount: doublePrecision("amount").notNull(),
});

export const sdRefundProposalDeductions = gapmc.table("sd_refund_proposal_deductions", {
  id: text("id").primaryKey(),
  proposalId: text("proposal_id").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  reason: text("reason").notNull(),
  amount: doublePrecision("amount").notNull(),
});

/** Request / proposal number sequence for SD refunds (per FY). */
export const sdRefundProposalSequence = gapmc.table("sd_refund_proposal_sequence", {
  id: text("id").primaryKey(),
  financialYear: text("financial_year").notNull().unique(),
  lastSeq: integer("last_seq").notNull().default(0),
});

/**
 * Trader/entity godown SD ledger under Tally head Cash Security Deposit for Godown.
 * Lines created only by deposit receipt or refund completion.
 */
export const premisesSdLedgerEntries = gapmc.table("premises_sd_ledger_entries", {
  id: text("id").primaryKey(),
  yardId: text("yard_id").notNull(),
  payerType: text("payer_type").notNull(),
  payerRefId: text("payer_ref_id").notNull(),
  unifiedEntityId: text("unified_entity_id"),
  entryDate: text("entry_date").notNull(),
  particulars: text("particulars").notNull(),
  linkedDocType: text("linked_doc_type"),
  linkedDocId: text("linked_doc_id"),
  linkedDocNo: text("linked_doc_no"),
  premisesLabel: text("premises_label"),
  assetId: text("asset_id"),
  creditAmount: doublePrecision("credit_amount").notNull().default(0),
  debitAmount: doublePrecision("debit_amount").notNull().default(0),
  createdAt: text("created_at"),
});

/** IRCAR request / cancellation / reversal number sequence per financial year and series. */
export const receiptCancellationSequence = gapmc.table(
  "receipt_cancellation_sequence",
  {
    series: text("series").notNull(),
    financialYear: text("financial_year").notNull(),
    lastSeq: integer("last_seq").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.series, t.financialYear] })],
);

export const receiptCancellationRequests = gapmc.table("receipt_cancellation_request", {
  id: text("id").primaryKey(),
  requestNo: text("request_no").unique(),
  receiptId: text("receipt_id").notNull(),
  receiptNo: text("receipt_no").notNull(),
  generatedByUserId: text("generated_by_user_id"),
  generatedByEmployeeId: text("generated_by_employee_id"),
  office: text("office"),
  locationId: text("location_id"),
  caseType: text("case_type"),
  reasonCategory: text("reason_category"),
  reason: text("reason"),
  employeeExplanation: text("employee_explanation"),
  emailDate: text("email_date"),
  applicationDate: text("application_date"),
  declarationNoMoney: boolean("declaration_no_money").default(false),
  declarationNotDeposited: boolean("declaration_not_deposited").default(false),
  declarationCheque: boolean("declaration_cheque").default(false),
  declarationOnline: boolean("declaration_online").default(false),
  status: text("status").notNull(),
  initiatedBy: text("initiated_by"),
  initiatedAt: text("initiated_at"),
  verifiedBy: text("verified_by"),
  verifiedAt: text("verified_at"),
  verifierRemark: text("verifier_remark"),
  verifierChecklistJson: text("verifier_checklist_json"),
  decidedBy: text("decided_by"),
  decidedAt: text("decided_at"),
  decisionReason: text("decision_reason"),
  cancellationRef: text("cancellation_ref"),
  reversalRef: text("reversal_ref"),
  cancelledAt: text("cancelled_at"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const receiptCancellationDocuments = gapmc.table("receipt_cancellation_document", {
  id: text("id").primaryKey(),
  requestId: text("request_id").notNull(),
  documentType: text("document_type").notNull(),
  fileName: text("file_name").notNull(),
  filePath: text("file_path").notNull(),
  fileHash: text("file_hash").notNull(),
  fileSize: integer("file_size").notNull(),
  contentType: text("content_type"),
  uploadedBy: text("uploaded_by").notNull(),
  uploadedAt: text("uploaded_at").notNull(),
});

/** Insert-only IRCAR audit trail. */
export const receiptCancellationLog = gapmc.table("receipt_cancellation_log", {
  id: text("id").primaryKey(),
  requestId: text("request_id"),
  receiptId: text("receipt_id"),
  requestNo: text("request_no"),
  action: text("action").notNull(),
  oldStatus: text("old_status"),
  newStatus: text("new_status"),
  userId: text("user_id"),
  loginId: text("login_id"),
  designation: text("designation"),
  remark: text("remark"),
  ip: text("ip"),
  createdAt: text("created_at").notNull(),
});

export const accountingReversals = gapmc.table("accounting_reversal", {
  id: text("id").primaryKey(),
  reversalRef: text("reversal_ref").notNull().unique(),
  originalEntryId: text("original_entry_id").notNull(),
  requestId: text("request_id").notNull(),
  receiptId: text("receipt_id").notNull(),
  amount: doublePrecision("amount").notNull(),
  postedAt: text("posted_at").notNull(),
  postedBy: text("posted_by").notNull(),
});

/** M-02 trader licence Renewal Notice / Late Renewal Notice Word templates. */
export const traderNoticeTemplates = gapmc.table("trader_notice_templates", {
  id: text("id").primaryKey(),
  noticeType: text("notice_type").notNull(),
  version: integer("version").notNull(),
  fileName: text("file_name").notNull(),
  blobKey: text("blob_key").notNull(),
  placeholdersJson: text("placeholders_json").notNull(),
  mappingJson: text("mapping_json").notNull(),
  status: text("status").notNull(),
  uploadedBy: text("uploaded_by"),
  uploadedAt: text("uploaded_at").notNull(),
  activatedBy: text("activated_by"),
  activatedAt: text("activated_at"),
});

export const traderNoticeBatches = gapmc.table("trader_notice_batches", {
  id: text("id").primaryKey(),
  noticeType: text("notice_type").notNull(),
  currentMarketYear: text("current_market_year").notNull(),
  renewalMarketYear: text("renewal_market_year").notNull(),
  noticeDate: text("notice_date").notNull(),
  startDate: text("start_date"),
  lastDate: text("last_date"),
  duesUpto: text("dues_upto"),
  lateMonth: text("late_month"),
  lateFeeDate1: text("late_fee_date_1"),
  lateFeeDate2: text("late_fee_date_2"),
  lateEndDate: text("late_end_date"),
  noticeYear: text("notice_year"),
  locationId: text("location_id"),
  statusFilter: text("status_filter").notNull(),
  outsideSchedule: boolean("outside_schedule").notNull().default(false),
  createdBy: text("created_by"),
  createdAt: text("created_at").notNull(),
  successCount: integer("success_count").notNull().default(0),
  failCount: integer("fail_count").notNull().default(0),
  skippedCount: integer("skipped_count").notNull().default(0),
});

export const traderNotices = gapmc.table("trader_notices", {
  id: text("id").primaryKey(),
  batchId: text("batch_id").notNull(),
  licenceId: text("licence_id").notNull(),
  traderName: text("trader_name").notNull(),
  firmName: text("firm_name"),
  licenceNo: text("licence_no"),
  locationName: text("location_name"),
  noticeType: text("notice_type").notNull(),
  renewalMarketYear: text("renewal_market_year").notNull(),
  templateId: text("template_id"),
  templateVersion: integer("template_version"),
  status: text("status").notNull(),
  failureReason: text("failure_reason"),
  warningText: text("warning_text"),
  pdfBlobKey: text("pdf_blob_key"),
  fileName: text("file_name"),
  generatedAt: text("generated_at").notNull(),
  generatedBy: text("generated_by"),
  regeneratedAt: text("regenerated_at"),
  regeneratedBy: text("regenerated_by"),
});


