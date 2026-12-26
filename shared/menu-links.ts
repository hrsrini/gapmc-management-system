/**
 * Central Menu Link Master (M-10 Role-Based Menu Link and Action-Level Permission Management).
 *
 * Each menu link has:
 * - key: stable unique identifier used in `role_menu_permissions.menu_key`
 * - module: parent IOMS module code (M-01 .. M-10)
 * - group: sidebar group label
 * - title: display label
 * - href: primary frontend route
 * - routePrefixes: frontend URL prefixes controlled by this menu link (for direct URL access enforcement)
 * - apiPrefixes: backend API URL prefixes controlled by this menu link (for API-level enforcement)
 */

export type MenuPermissionAction = "Read" | "Create" | "Update" | "Delete" | "Approve";

export interface MenuLinkPermissionFlags {
  canMenuAccess: boolean;
  canRead: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  canApprove: boolean;
}

export interface MenuLinkDefinition {
  key: string;
  module: string;
  group: string;
  title: string;
  href: string;
  routePrefixes: string[];
  apiPrefixes: string[];
}

export const MODULE_DISPLAY_NAMES: Record<string, string> = {
  "M-01": "HR",
  "M-02": "Traders & Assets",
  "M-03": "Rent / Tax",
  "M-04": "Market Fee & Check Post",
  "M-05": "Receipts",
  "M-06": "Vouchers",
  "M-07": "Fleet",
  "M-08": "Construction",
  "M-09": "Correspondence (Dak)",
  "M-10": "Admin (RBAC)",
};

export const MENU_LINKS: MenuLinkDefinition[] = [
  // ---------- M-03: Rent & Tax ----------
  {
    key: "m03_invoices",
    module: "M-03",
    group: "Rent & Tax",
    title: "Invoices",
    href: "/rent/ioms",
    routePrefixes: ["/rent/ioms", "/rent/ioms/new", "/rent/ioms/combined"],
    apiPrefixes: ["/api/ioms/rent/invoices", "/api/ioms/rent/combined-invoices", "/api/ioms/rent/run-arrears-interest"],
  },
  {
    key: "m03_reports",
    module: "M-03",
    group: "Rent & Tax",
    title: "Reports",
    href: "/rent/reports",
    routePrefixes: ["/rent/reports"],
    apiPrefixes: ["/api/ioms/rent/reports"],
  },
  {
    key: "m03_legacy_invoices",
    module: "M-03",
    group: "Rent & Tax",
    title: "Legacy rent invoices",
    href: "/rent/legacy",
    routePrefixes: ["/rent/legacy", "/rent/invoices"],
    apiPrefixes: ["/api/invoices"],
  },
  {
    key: "m03_credit_notes",
    module: "M-03",
    group: "Rent & Tax",
    title: "Credit Notes (M-03)",
    href: "/rent/ioms/credit-notes",
    routePrefixes: ["/rent/ioms/credit-notes"],
    apiPrefixes: ["/api/ioms/rent/credit-notes"],
  },
  {
    key: "m03_advance_deposits",
    module: "M-03",
    group: "Rent & Tax",
    title: "Advance rent deposits",
    href: "/rent/ioms/advance-deposits",
    routePrefixes: ["/rent/ioms/advance-deposits"],
    apiPrefixes: ["/api/ioms/rent/advance-deposits"],
  },
  {
    key: "m03_deposit_ledger",
    module: "M-03",
    group: "Rent & Tax",
    title: "Rent deposit ledger",
    href: "/rent/ioms/ledger",
    routePrefixes: ["/rent/ioms/ledger"],
    apiPrefixes: ["/api/ioms/rent/ledger"],
  },
  {
    key: "m03_revisions",
    module: "M-03",
    group: "Rent & Tax",
    title: "Rent revisions",
    href: "/rent/ioms/revisions",
    routePrefixes: ["/rent/ioms/revisions"],
    apiPrefixes: ["/api/ioms/rent/revisions", "/api/ioms/rent-revision-batches"],
  },

  // ---------- M-02: Traders ----------
  {
    key: "m02_agreements",
    module: "M-02",
    group: "Traders",
    title: "Agreements",
    href: "/traders/agreements",
    routePrefixes: ["/traders/agreements"],
    apiPrefixes: ["/api/agreements"],
  },
  {
    key: "m02_licences",
    module: "M-02",
    group: "Traders",
    title: "Licences (IOMS M-02)",
    href: "/traders/licences",
    routePrefixes: ["/traders/licences"],
    apiPrefixes: [
      "/api/ioms/traders/licences",
      "/api/ioms/traders/assistants",
      "/api/ioms/traders/stock-openings",
    ],
  },
  {
    key: "m02_trader_notices",
    module: "M-02",
    group: "Traders",
    title: "Licence Renewal Notices",
    href: "/traders/notices",
    routePrefixes: ["/traders/notices"],
    apiPrefixes: ["/api/ioms/trader-notices"],
  },
  {
    key: "m02_trader_notice_templates",
    module: "M-02",
    group: "Traders",
    title: "Notice Templates",
    href: "/traders/notice-templates",
    routePrefixes: ["/traders/notice-templates"],
    apiPrefixes: ["/api/ioms/trader-notice-templates"],
  },
  {
    key: "m02_functionaries",
    module: "M-02",
    group: "Traders",
    title: "Functionary registrations (BM)",
    href: "/traders/functionaries",
    routePrefixes: ["/traders/functionaries"],
    apiPrefixes: ["/api/ioms/traders/functionaries"],
  },
  {
    key: "m02_entities",
    module: "M-02",
    group: "Traders",
    title: "Entities (Track B)",
    href: "/traders/entities",
    routePrefixes: ["/traders/entities"],
    apiPrefixes: ["/api/ioms/entities", "/api/ioms/entity-allotments"],
  },
  {
    key: "m02_unified_entities",
    module: "M-02",
    group: "Traders",
    title: "Unified entities",
    href: "/traders/unified-entities",
    routePrefixes: ["/traders/unified-entities"],
    apiPrefixes: ["/api/ioms/unified-entities"],
  },
  {
    key: "m02_pre_receipts",
    module: "M-02",
    group: "Traders",
    title: "Pre-receipts (Govt)",
    href: "/traders/pre-receipts",
    routePrefixes: ["/traders/pre-receipts"],
    apiPrefixes: ["/api/ioms/pre-receipts"],
  },
  {
    key: "m02_outstanding_dues",
    module: "M-02",
    group: "Traders",
    title: "Outstanding dues",
    href: "/traders/dues",
    routePrefixes: ["/traders/dues"],
    apiPrefixes: ["/api/ioms/dues"],
  },
  {
    key: "m03_payment_adjustments",
    module: "M-03",
    group: "Traders",
    title: "Payment adjustments",
    href: "/traders/payment-adjustments",
    routePrefixes: ["/traders/payment-adjustments"],
    apiPrefixes: ["/api/ioms/rent/payment-adjustments"],
  },
  {
    key: "m02_blocking_log",
    module: "M-02",
    group: "Traders",
    title: "Blocking log",
    href: "/traders/blocking-log",
    routePrefixes: ["/traders/blocking-log"],
    apiPrefixes: ["/api/ioms/traders/blocking-log"],
  },

  // ---------- M-02: Assets (IOMS M-02) ----------
  {
    key: "m02_premises_register",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Premises Register",
    href: "/assets",
    routePrefixes: ["/assets"],
    apiPrefixes: ["/api/ioms/assets", "/api/ioms/premises-register"],
  },
  {
    key: "m02_premises_master_report",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Premises Master Report",
    href: "/assets/premises-master-report",
    routePrefixes: ["/assets/premises-master-report"],
    apiPrefixes: ["/api/ioms/reports/premises-master", "/api/ioms/assets/premises-master-report"],
  },
  {
    key: "m02_premises_master_registration",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Premises Master Registration",
    href: "/assets/new",
    routePrefixes: ["/assets/new"],
    apiPrefixes: ["/api/ioms/assets"],
  },
  {
    key: "m02_shop_allotments",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Shop Allotments",
    href: "/assets/allotments",
    routePrefixes: ["/assets/allotments"],
    apiPrefixes: ["/api/ioms/asset-allotments"],
  },
  {
    key: "m02_security_deposits",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Security deposits",
    href: "/assets/security-deposits",
    routePrefixes: ["/assets/security-deposits"],
    apiPrefixes: ["/api/ioms/premises-security-deposits"],
  },
  {
    key: "m02_premises_allocations",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Premises allocations",
    href: "/assets/agreements",
    routePrefixes: ["/assets/agreements"],
    apiPrefixes: [
      "/api/ioms/premises-agreements",
      "/api/ioms/agreement-renewals",
      "/api/ioms/renewal-notices",
      "/api/ioms/delay-penalties",
      "/api/ioms/full-final-settlements",
      "/api/ioms/final-demand-notices",
    ],
  },
  {
    key: "m02_allotment_approvals",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Allotment approvals",
    href: "/assets/agreements/approvals",
    routePrefixes: ["/assets/agreements/approvals"],
    apiPrefixes: ["/api/ioms/premises-agreements-approvals"],
  },
  {
    key: "m02_allotment_mis",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Allotment MIS",
    href: "/assets/agreements/mis",
    routePrefixes: ["/assets/agreements/mis"],
    apiPrefixes: ["/api/ioms/premises-agreements-mis", "/api/ioms/reports/premises-allotment"],
  },
  {
    key: "m02_rent_agreement_generator",
    module: "M-02",
    group: "Assets (IOMS M-02)",
    title: "Rent Agreement Generator",
    href: "/assets/agreements",
    routePrefixes: ["/assets/agreements/leave-licence", "/assets/agreements"],
    apiPrefixes: ["/api/ioms/premises-agreements"],
  },

  // ---------- M-04: Market Fee ----------
  {
    key: "m04_fee_collection",
    module: "M-04",
    group: "Market Fee",
    title: "Fee Collection",
    href: "/market-fee",
    routePrefixes: ["/market-fee"],
    apiPrefixes: ["/api/marketfees"],
  },
  {
    key: "m04_import_export",
    module: "M-04",
    group: "Market Fee",
    title: "Import/Export",
    href: "/market-fee/entry",
    routePrefixes: ["/market-fee/entry"],
    apiPrefixes: ["/api/marketfees"],
  },
  {
    key: "m04_legacy_returns",
    module: "M-04",
    group: "Market Fee",
    title: "Returns",
    href: "/market-fee/returns",
    routePrefixes: ["/market-fee/returns"],
    apiPrefixes: ["/api/stockreturns"],
  },
  {
    key: "m04_monthly_returns",
    module: "M-04",
    group: "Market Fee",
    title: "Monthly returns (M-04)",
    href: "/market/returns",
    routePrefixes: ["/market/returns"],
    apiPrefixes: ["/api/ioms/market/returns"],
  },
  {
    key: "m04_fee_statement",
    module: "M-04",
    group: "Market Fee",
    title: "Fee statement (M-04)",
    href: "/market/fee-statement",
    routePrefixes: ["/market/fee-statement"],
    apiPrefixes: ["/api/ioms/market/fee-statement"],
  },
  {
    key: "m04_reports",
    module: "M-04",
    group: "Market Fee",
    title: "Reports (M-04)",
    href: "/market/reports",
    routePrefixes: ["/market/reports"],
    apiPrefixes: ["/api/ioms/market/reports"],
  },
  {
    key: "m04_daily_prices",
    module: "M-04",
    group: "Market Fee",
    title: "Daily prices (M-04)",
    href: "/market/daily-prices",
    routePrefixes: ["/market/daily-prices"],
    apiPrefixes: ["/api/ioms/market/daily-prices"],
  },
  {
    key: "m04_advance_ledger",
    module: "M-04",
    group: "Market Fee",
    title: "Advance ledger (M-04)",
    href: "/market/advance-ledger",
    routePrefixes: ["/market/advance-ledger"],
    apiPrefixes: ["/api/ioms/market/advance-ledger"],
  },
  {
    key: "m04_commodity_reports",
    module: "M-04",
    group: "Market Fee",
    title: "Commodity reports (M-04)",
    href: "/market/commodity-reports",
    routePrefixes: ["/market/commodity-reports"],
    apiPrefixes: ["/api/ioms/market/commodity-reports"],
  },
  {
    key: "m04_trader_transaction_report",
    module: "M-04",
    group: "Market Fee",
    title: "Trader Transaction Report",
    href: "/market/trader-transaction-report",
    routePrefixes: ["/market/trader-transaction-report"],
    apiPrefixes: ["/api/ioms/market/trader-transaction-report"],
  },
  {
    key: "m04_transaction_reports",
    module: "M-04",
    group: "Market Fee",
    title: "Transaction Reports (A–G)",
    href: "/market/transaction-reports",
    routePrefixes: ["/market/transaction-reports"],
    apiPrefixes: ["/api/ioms/market/transaction-reports"],
  },
  {
    key: "m04_voice_sessions",
    module: "M-04",
    group: "Market Fee",
    title: "AI calling / voice sessions",
    href: "/market/voice-sessions",
    routePrefixes: ["/market/voice-sessions"],
    apiPrefixes: ["/api/ioms/market/voice-sessions"],
  },
  {
    key: "m04_voice_scripts",
    module: "M-04",
    group: "Market Fee",
    title: "AI calling sample scripts",
    href: "/market/voice-transcript-script",
    routePrefixes: ["/market/voice-transcript-script"],
    apiPrefixes: ["/api/ioms/market/voice-transcript-script"],
  },
  {
    key: "m04_commodities",
    module: "M-04",
    group: "Market Fee",
    title: "Commodities (M-04)",
    href: "/market/commodities",
    routePrefixes: ["/market/commodities"],
    apiPrefixes: ["/api/ioms/commodities"],
  },
  {
    key: "m04_fee_rates",
    module: "M-04",
    group: "Market Fee",
    title: "Fee rates (M-04)",
    href: "/market/fee-rates",
    routePrefixes: ["/market/fee-rates"],
    apiPrefixes: ["/api/ioms/market/fee-rates"],
  },
  {
    key: "m04_farmers",
    module: "M-04",
    group: "Market Fee",
    title: "Farmers (M-04)",
    href: "/market/farmers",
    routePrefixes: ["/market/farmers"],
    apiPrefixes: ["/api/ioms/farmers"],
  },
  {
    key: "m04_transactions",
    module: "M-04",
    group: "Market Fee",
    title: "Transactions (M-04)",
    href: "/market/transactions",
    routePrefixes: ["/market/transactions"],
    apiPrefixes: ["/api/ioms/market/transactions"],
  },
  {
    key: "m04_new_transaction_wizard",
    module: "M-04",
    group: "Market Fee",
    title: "New transaction wizard",
    href: "/market/transactions/new",
    routePrefixes: ["/market/transactions/new"],
    apiPrefixes: ["/api/ioms/market/transactions"],
  },
  {
    key: "m02_msp_settings",
    module: "M-02",
    group: "Market Fee",
    title: "MSP settings (M-02)",
    href: "/market/msp",
    routePrefixes: ["/market/msp"],
    apiPrefixes: ["/api/ioms/msp-settings"],
  },

  // ---------- M-04: Check Post ----------
  {
    key: "m04_checkpost_inward",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "Inward",
    href: "/checkpost/inward",
    routePrefixes: ["/checkpost/inward"],
    apiPrefixes: ["/api/ioms/checkpost/inward"],
  },
  {
    key: "m04_checkpost_outward",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "Outward",
    href: "/checkpost/outward",
    routePrefixes: ["/checkpost/outward"],
    apiPrefixes: ["/api/ioms/checkpost/outward"],
  },
  {
    key: "m04_checkpost_sd_refund",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "Security Deposit Refund",
    href: "/checkpost/case-e-sd-refund",
    routePrefixes: ["/checkpost/case-e-sd-refund"],
    apiPrefixes: ["/api/ioms/checkpost/case-e-sd-refund"],
  },
  {
    key: "m04_checkpost_sd_refund_report",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "SD Refund Report",
    href: "/checkpost/case-e-sd-refund-report",
    routePrefixes: ["/checkpost/case-e-sd-refund-report"],
    apiPrefixes: ["/api/ioms/checkpost/case-e-sd-refund-report"],
  },
  {
    key: "m04_checkpost_stock_returns",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "Stock returns",
    href: "/checkpost/stock-returns",
    routePrefixes: ["/checkpost/stock-returns"],
    apiPrefixes: ["/api/ioms/checkpost/stock-returns"],
  },
  {
    key: "m04_checkpost_exit_permits",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "Exit permits",
    href: "/checkpost/exit-permits",
    routePrefixes: ["/checkpost/exit-permits"],
    apiPrefixes: ["/api/ioms/checkpost/exit-permits"],
  },
  {
    key: "m04_checkpost_bank_deposits",
    module: "M-04",
    group: "Check Post (IOMS M-04)",
    title: "Bank deposits",
    href: "/checkpost/bank-deposits",
    routePrefixes: ["/checkpost/bank-deposits"],
    apiPrefixes: ["/api/ioms/checkpost/bank-deposits"],
  },

  // ---------- M-05: Receipts ----------
  {
    key: "m05_all_receipts",
    module: "M-05",
    group: "Receipts",
    title: "All Receipts",
    href: "/receipts",
    routePrefixes: ["/receipts"],
    apiPrefixes: ["/api/receipts"],
  },
  {
    key: "m05_create_receipt_ioms",
    module: "M-05",
    group: "Receipts",
    title: "Create receipt (IOMS)",
    href: "/receipts/ioms/new",
    routePrefixes: ["/receipts/ioms/new"],
    apiPrefixes: ["/api/ioms/receipts"],
  },
  {
    key: "m05_create_receipt_legacy",
    module: "M-05",
    group: "Receipts",
    title: "Create receipt (legacy)",
    href: "/receipts/new",
    routePrefixes: ["/receipts/new"],
    apiPrefixes: ["/api/receipts"],
  },
  {
    key: "m05_ledger_reports",
    module: "M-05",
    group: "Receipts",
    title: "Ledger Reports",
    href: "/receipts/ledger",
    routePrefixes: ["/receipts/ledger"],
    apiPrefixes: ["/api/receipts/ledger"],
  },
  {
    key: "m05_ioms_receipts",
    module: "M-05",
    group: "Receipts",
    title: "IOMS Receipts (M-05)",
    href: "/receipts/ioms",
    routePrefixes: ["/receipts/ioms"],
    apiPrefixes: ["/api/ioms/receipts"],
  },
  {
    key: "m05_cash_in_hand",
    module: "M-05",
    group: "Receipts",
    title: "Cash-in-hand",
    href: "/receipts/ioms/cash-in-hand",
    routePrefixes: ["/receipts/ioms/cash-in-hand"],
    apiPrefixes: ["/api/ioms/receipt-deposits/cash-in-hand"],
  },
  {
    key: "m05_record_deposit",
    module: "M-05",
    group: "Receipts",
    title: "Record deposit",
    href: "/receipts/ioms/deposit-entry",
    routePrefixes: ["/receipts/ioms/deposit-entry"],
    apiPrefixes: ["/api/ioms/receipt-deposits"],
  },
  {
    key: "m05_deposit_register",
    module: "M-05",
    group: "Receipts",
    title: "Deposit register",
    href: "/receipts/ioms/deposits",
    routePrefixes: ["/receipts/ioms/deposits"],
    apiPrefixes: ["/api/ioms/receipt-deposits"],
  },
  {
    key: "m05_receipt_cancellation",
    module: "M-05",
    group: "Receipts",
    title: "Receipt cancellation",
    href: "/receipts/ioms/cancellation",
    routePrefixes: ["/receipts/ioms/cancellation"],
    apiPrefixes: ["/api/ioms/receipt-cancellations"],
  },
  {
    key: "m05_cancellation_register",
    module: "M-05",
    group: "Receipts",
    title: "Cancellation register",
    href: "/receipts/ioms/cancellation-register",
    routePrefixes: ["/receipts/ioms/cancellation-register"],
    apiPrefixes: ["/api/ioms/receipt-cancellations"],
  },
  {
    key: "m05_reconciliation",
    module: "M-05",
    group: "Receipts",
    title: "Receipt reconciliation",
    href: "/receipts/ioms/reconciliation",
    routePrefixes: ["/receipts/ioms/reconciliation"],
    apiPrefixes: ["/api/ioms/receipts/reconciliation"],
  },
  {
    key: "m05_ioms_reports",
    module: "M-05",
    group: "Receipts",
    title: "IOMS Reports & Export",
    href: "/reports/ioms",
    routePrefixes: ["/reports/ioms"],
    apiPrefixes: ["/api/ioms/reports"],
  },

  // ---------- M-06: Vouchers ----------
  {
    key: "m06_payment_vouchers",
    module: "M-06",
    group: "Vouchers (IOMS M-06)",
    title: "Payment Vouchers",
    href: "/vouchers",
    routePrefixes: ["/vouchers"],
    apiPrefixes: ["/api/ioms/vouchers"],
  },
  {
    key: "m06_monthly_statement",
    module: "M-06",
    group: "Vouchers (IOMS M-06)",
    title: "Monthly statement",
    href: "/vouchers/monthly-statement",
    routePrefixes: ["/vouchers/monthly-statement"],
    apiPrefixes: ["/api/ioms/vouchers/monthly-statement"],
  },
  {
    key: "m06_create_voucher",
    module: "M-06",
    group: "Vouchers (IOMS M-06)",
    title: "Create voucher",
    href: "/vouchers/create",
    routePrefixes: ["/vouchers/create"],
    apiPrefixes: ["/api/ioms/vouchers"],
  },
  {
    key: "m06_advance_requests",
    module: "M-06",
    group: "Vouchers (IOMS M-06)",
    title: "Advance requests",
    href: "/vouchers/advances",
    routePrefixes: ["/vouchers/advances"],
    apiPrefixes: ["/api/ioms/advances"],
  },

  // ---------- M-07: Fleet ----------
  {
    key: "m07_vehicles",
    module: "M-07",
    group: "Fleet (IOMS M-07)",
    title: "Vehicles",
    href: "/fleet",
    routePrefixes: ["/fleet"],
    apiPrefixes: ["/api/ioms/fleet"],
  },
  {
    key: "m07_vehicle_categories",
    module: "M-07",
    group: "Fleet (IOMS M-07)",
    title: "Vehicle categories",
    href: "/fleet/vehicle-categories",
    routePrefixes: ["/fleet/vehicle-categories"],
    apiPrefixes: ["/api/ioms/fleet/vehicle-categories"],
  },
  {
    key: "m07_reports",
    module: "M-07",
    group: "Fleet (IOMS M-07)",
    title: "Reports",
    href: "/fleet/reports",
    routePrefixes: ["/fleet/reports"],
    apiPrefixes: ["/api/ioms/fleet/reports"],
  },

  // ---------- M-08: Construction ----------
  {
    key: "m08_works",
    module: "M-08",
    group: "Construction (IOMS M-08)",
    title: "Works",
    href: "/construction",
    routePrefixes: ["/construction"],
    apiPrefixes: ["/api/ioms/works"],
  },
  {
    key: "m08_vendors",
    module: "M-08",
    group: "Construction (IOMS M-08)",
    title: "Vendors",
    href: "/construction/vendors",
    routePrefixes: ["/construction/vendors"],
    apiPrefixes: ["/api/ioms/works/vendors"],
  },
  {
    key: "m08_tds_report",
    module: "M-08",
    group: "Construction (IOMS M-08)",
    title: "Works TDS report",
    href: "/construction/tds-report",
    routePrefixes: ["/construction/tds-report"],
    apiPrefixes: ["/api/ioms/works/tds-report"],
  },
  {
    key: "m08_amc_contracts",
    module: "M-08",
    group: "Construction (IOMS M-08)",
    title: "AMC contracts",
    href: "/construction/amc",
    routePrefixes: ["/construction/amc"],
    apiPrefixes: ["/api/ioms/amc"],
  },
  {
    key: "m08_land_records",
    module: "M-08",
    group: "Construction (IOMS M-08)",
    title: "Land records",
    href: "/construction/land",
    routePrefixes: ["/construction/land"],
    apiPrefixes: ["/api/ioms/land-records"],
  },
  {
    key: "m08_fixed_assets",
    module: "M-08",
    group: "Construction (IOMS M-08)",
    title: "Fixed assets",
    href: "/construction/fixed-assets",
    routePrefixes: ["/construction/fixed-assets"],
    apiPrefixes: ["/api/ioms/fixed-assets"],
  },

  // ---------- M-09: Correspondence ----------
  {
    key: "m09_tapal_inward",
    module: "M-09",
    group: "Correspondence (IOMS M-09)",
    title: "Tapal Inward",
    href: "/correspondence/inward",
    routePrefixes: ["/correspondence/inward"],
    apiPrefixes: ["/api/ioms/dak/inward"],
  },
  {
    key: "m09_my_pending_tapal",
    module: "M-09",
    group: "Correspondence (IOMS M-09)",
    title: "My pending tapal",
    href: "/correspondence/inward/my-pending",
    routePrefixes: ["/correspondence/inward/my-pending"],
    apiPrefixes: ["/api/ioms/dak/inward"],
  },
  {
    key: "m09_tapal_escalations",
    module: "M-09",
    group: "Correspondence (IOMS M-09)",
    title: "Tapal escalations",
    href: "/correspondence/inward/escalations",
    routePrefixes: ["/correspondence/inward/escalations"],
    apiPrefixes: ["/api/ioms/dak/escalations"],
  },
  {
    key: "m09_inward_by_subject",
    module: "M-09",
    group: "Correspondence (IOMS M-09)",
    title: "Inward by subject",
    href: "/correspondence/inward/subjects",
    routePrefixes: ["/correspondence/inward/subjects"],
    apiPrefixes: ["/api/ioms/dak/inward"],
  },
  {
    key: "m09_sla_breach_report",
    module: "M-09",
    group: "Correspondence (IOMS M-09)",
    title: "SLA breach report",
    href: "/correspondence/sla-report",
    routePrefixes: ["/correspondence/sla-report"],
    apiPrefixes: ["/api/ioms/dak/sla-report"],
  },
  {
    key: "m09_tapal_outward",
    module: "M-09",
    group: "Correspondence (IOMS M-09)",
    title: "Tapal Outward",
    href: "/correspondence/outward",
    routePrefixes: ["/correspondence/outward"],
    apiPrefixes: ["/api/ioms/dak/outward"],
  },

  // ---------- M-01: HR ----------
  {
    key: "m01_employees",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Employees",
    href: "/hr/employees",
    routePrefixes: ["/hr/employees"],
    apiPrefixes: ["/api/hr/employees"],
  },
  {
    key: "m01_posting_updates",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Posting updates",
    href: "/hr/posting-updates",
    routePrefixes: ["/hr/posting-updates"],
    apiPrefixes: ["/api/hr/posting-updates"],
  },
  {
    key: "m01_designations",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Designation master",
    href: "/hr/designations",
    routePrefixes: ["/hr/designations"],
    apiPrefixes: ["/api/hr/designations"],
  },
  {
    key: "m01_leaves",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Leave requests (M-01)",
    href: "/hr/leaves",
    routePrefixes: ["/hr/leaves"],
    apiPrefixes: ["/api/hr/leaves"],
  },
  {
    key: "m01_ltc_status_update",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "LTC status update",
    href: "/hr/ltc-status-update",
    routePrefixes: ["/hr/ltc-status-update"],
    apiPrefixes: ["/api/hr/ltc-encashment"],
  },
  {
    key: "m01_leave_balances",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Leave opening balances",
    href: "/hr/leave-balances",
    routePrefixes: ["/hr/leave-balances"],
    apiPrefixes: ["/api/hr/leave-balances"],
  },
  {
    key: "m01_import_leave_balances",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Import leave balances",
    href: "/hr/leave-balances/import",
    routePrefixes: ["/hr/leave-balances/import"],
    apiPrefixes: ["/api/hr/leave-balances"],
  },
  {
    key: "m01_holiday_calendar",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Holiday calendar",
    href: "/hr/holiday-calendar",
    routePrefixes: ["/hr/holiday-calendar"],
    apiPrefixes: ["/api/hr/holidays"],
  },
  {
    key: "m01_leave_reports",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Leave reports",
    href: "/hr/leave-reports",
    routePrefixes: ["/hr/leave-reports"],
    apiPrefixes: ["/api/hr/leave-reports"],
  },
  {
    key: "m01_employee_posting_report",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Employee Posting Report",
    href: "/hr/employee-posting-report",
    routePrefixes: ["/hr/employee-posting-report"],
    apiPrefixes: ["/api/hr/employee-posting-report"],
  },
  {
    key: "m01_claims",
    module: "M-01",
    group: "HR (IOMS M-01)",
    title: "Claims (LTC / TA-DA)",
    href: "/hr/claims",
    routePrefixes: ["/hr/claims"],
    apiPrefixes: ["/api/hr/claims", "/api/hr/tours"],
  },

  // ---------- M-10: Admin ----------
  {
    key: "m10_roles",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Roles",
    href: "/admin/roles",
    routePrefixes: ["/admin/roles"],
    apiPrefixes: ["/api/admin/roles"],
  },
  {
    key: "m10_locations",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Locations",
    href: "/admin/locations",
    routePrefixes: ["/admin/locations"],
    apiPrefixes: ["/api/admin/yards"],
  },
  {
    key: "m10_config",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Config & PDF logo",
    href: "/admin/config",
    routePrefixes: ["/admin/config"],
    apiPrefixes: ["/api/admin/config"],
  },
  {
    key: "m10_checkpost_sd_refund_config",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Check Post SD refund settings",
    href: "/admin/checkpost-sd-refund-config",
    routePrefixes: ["/admin/checkpost-sd-refund-config"],
    apiPrefixes: ["/api/admin/config"],
  },
  {
    key: "m10_sidebar_menu",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Sidebar menu visibility",
    href: "/admin/sidebar-menu",
    routePrefixes: ["/admin/sidebar-menu"],
    apiPrefixes: ["/api/admin/config"],
  },
  {
    key: "m10_audit",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Audit Log",
    href: "/admin/audit",
    routePrefixes: ["/admin/audit"],
    apiPrefixes: ["/api/admin/audit"],
  },
  {
    key: "m10_permissions",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Permission matrix",
    href: "/admin/permissions",
    routePrefixes: ["/admin/permissions"],
    apiPrefixes: ["/api/admin/permissions", "/api/admin/role-permissions", "/api/admin/role-menu-permissions", "/api/admin/menu-links"],
  },
  {
    key: "m10_sla_config",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "SLA config",
    href: "/admin/sla-config",
    routePrefixes: ["/admin/sla-config"],
    apiPrefixes: ["/api/admin/sla-config"],
  },
  {
    key: "m10_finance_mappings",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Finance mappings",
    href: "/admin/finance-mappings",
    routePrefixes: ["/admin/finance-mappings"],
    apiPrefixes: ["/api/admin/expenditure-heads", "/api/admin/tally-ledgers"],
  },
  {
    key: "m10_bank_accounts",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Bank accounts (M-05)",
    href: "/admin/bank-accounts",
    routePrefixes: ["/admin/bank-accounts"],
    apiPrefixes: ["/api/admin/bank-accounts"],
  },
  {
    key: "m10_units",
    module: "M-10",
    group: "Admin (IOMS)",
    title: "Units master",
    href: "/admin/units",
    routePrefixes: ["/admin/units"],
    apiPrefixes: ["/api/admin/measurement-units"],
  },
];

export const MENU_LINK_BY_KEY: Record<string, MenuLinkDefinition> = Object.fromEntries(
  MENU_LINKS.map((m) => [m.key, m]),
);

function matchesPrefix(path: string, prefix: string): boolean {
  if (path === prefix) return true;
  return path.startsWith(`${prefix}/`);
}

/**
 * Resolve the most specific menu link(s) matching a frontend route path.
 * Returns empty array for non-menu-controlled routes (e.g. /dashboard, /bugs, /change-password).
 */
export function getMenuKeysForRoutePath(routePath: string): string[] {
  const clean = routePath.split("?")[0]?.split("#")[0] ?? routePath;
  let bestLen = 0;
  const matched: { key: string; len: number }[] = [];

  for (const link of MENU_LINKS) {
    for (const prefix of link.routePrefixes) {
      if (matchesPrefix(clean, prefix)) {
        if (prefix.length > bestLen) bestLen = prefix.length;
        matched.push({ key: link.key, len: prefix.length });
      }
    }
  }

  if (bestLen === 0) return [];
  const keys = new Set<string>();
  for (const m of matched) {
    if (m.len === bestLen) keys.add(m.key);
  }
  return Array.from(keys);
}

/**
 * Resolve the most specific menu link(s) matching a backend API path.
 * Returns empty array if the API path does not map to a specific menu link.
 */
export function getMenuKeysForApiPath(apiPath: string): string[] {
  const clean = apiPath.split("?")[0] ?? apiPath;
  let bestLen = 0;
  const matched: { key: string; len: number }[] = [];

  for (const link of MENU_LINKS) {
    for (const prefix of link.apiPrefixes) {
      if (matchesPrefix(clean, prefix)) {
        if (prefix.length > bestLen) bestLen = prefix.length;
        matched.push({ key: link.key, len: prefix.length });
      }
    }
  }

  if (bestLen === 0) return [];
  const keys = new Set<string>();
  for (const m of matched) {
    if (m.len === bestLen) keys.add(m.key);
  }
  return Array.from(keys);
}

export function actionToFlagKey(action: MenuPermissionAction): keyof MenuLinkPermissionFlags {
  switch (action) {
    case "Read":
      return "canRead";
    case "Create":
      return "canCreate";
    case "Update":
      return "canUpdate";
    case "Delete":
      return "canDelete";
    case "Approve":
      return "canApprove";
  }
}
