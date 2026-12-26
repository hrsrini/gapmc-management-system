import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  FileText,
  BarChart3,
  FileBarChart,
  Users,
  FileSignature,
  Wallet,
  ArrowLeftRight,
  ClipboardList,
  Receipt,
  PlusCircle,
  BookOpen,
  Leaf,
  Settings,
  MapPin,
  Shield,
  ScrollText,
  UserCircle,
  FileCheck,
  Building2,
  StickyNote,
  Package,
  Percent,
  ArrowRightLeft,
  LogIn,
  Banknote,
  Truck,
  HardHat,
  Landmark,
  FileSpreadsheet,
  Mail,
  Inbox,
  BellRing,
  Calendar,
  CalendarDays,
  Send,
  Grid3X3,
  PanelLeft,
  Clock,
  KeyRound,
  ShieldAlert,
  Bug,
  BookMarked,
  Ruler,
  Briefcase,
  Mic,
} from "lucide-react";

export type SidebarMenuPermission = { module: string; action: "Read" | "Create" | "Update" | "Delete" };

export type SidebarMenuItem = {
  title: string;
  icon: LucideIcon;
  href: string;
  /** Unique menu link identifier from shared/menu-links.ts for M-10 menu-link visibility control. */
  menuKey?: string;
  requirePermission?: SidebarMenuPermission;
  /** When true, only users with Admin access see this item. */
  adminOnly?: boolean;
};

export type SidebarMenuGroup = {
  group: string;
  adminOnly?: boolean;
  items: SidebarMenuItem[];
};

export const SIDEBAR_MENU_GROUPS: SidebarMenuGroup[] = [
  {
    group: "Dashboard",
    items: [{ title: "Dashboard", icon: LayoutDashboard, href: "/dashboard" }],
  },
  {
    group: "Support",
    items: [
      { title: "Bugs", icon: Bug, href: "/bugs" },
      { title: "Bug dashboard", icon: LayoutDashboard, href: "/bugs/dashboard" },
    ],
  },
  {
    group: "Rent & Tax",
    items: [
      { title: "Invoices", icon: FileText, href: "/rent/ioms", menuKey: "m03_invoices", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Reports", icon: BarChart3, href: "/rent/reports", menuKey: "m03_reports", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Legacy rent invoices", icon: FileText, href: "/rent/legacy", menuKey: "m03_legacy_invoices", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Credit Notes (M-03)", icon: StickyNote, href: "/rent/ioms/credit-notes", menuKey: "m03_credit_notes", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Advance rent deposits", icon: Wallet, href: "/rent/ioms/advance-deposits", menuKey: "m03_advance_deposits", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Rent deposit ledger", icon: BookOpen, href: "/rent/ioms/ledger", menuKey: "m03_deposit_ledger", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Rent revisions", icon: CalendarDays, href: "/rent/ioms/revisions", menuKey: "m03_revisions", requirePermission: { module: "M-03", action: "Read" } },
    ],
  },
  {
    group: "Traders",
    items: [
      { title: "Agreements", icon: FileSignature, href: "/traders/agreements", menuKey: "m02_agreements", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Licences (IOMS M-02)", icon: FileCheck, href: "/traders/licences", menuKey: "m02_licences", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Licence Renewal Notices", icon: FileText, href: "/traders/notices", menuKey: "m02_trader_notices", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Notice Templates", icon: FileText, href: "/traders/notice-templates", menuKey: "m02_trader_notice_templates", requirePermission: { module: "M-02", action: "Update" } },
      { title: "Functionary registrations (BM)", icon: FileCheck, href: "/traders/functionaries", menuKey: "m02_functionaries", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Entities (Track B)", icon: Building2, href: "/traders/entities", menuKey: "m02_entities", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Unified entities", icon: Building2, href: "/traders/unified-entities", menuKey: "m02_unified_entities", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Pre-receipts (Govt)", icon: FileText, href: "/traders/pre-receipts", menuKey: "m02_pre_receipts", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Outstanding dues", icon: Wallet, href: "/traders/dues", menuKey: "m02_outstanding_dues", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Payment adjustments", icon: Landmark, href: "/traders/payment-adjustments", menuKey: "m03_payment_adjustments", requirePermission: { module: "M-03", action: "Read" } },
      { title: "Blocking log", icon: ShieldAlert, href: "/traders/blocking-log", menuKey: "m02_blocking_log", requirePermission: { module: "M-02", action: "Read" } },
    ],
  },
  {
    group: "Assets (IOMS M-02)",
    items: [
      { title: "Premises Register", icon: Building2, href: "/assets", menuKey: "m02_premises_register", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Premises Master Report", icon: FileSpreadsheet, href: "/assets/premises-master-report", menuKey: "m02_premises_master_report", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Premises Master Registration", icon: PlusCircle, href: "/assets/new", menuKey: "m02_premises_master_registration", requirePermission: { module: "M-02", action: "Create" } },
      { title: "Shop Allotments", icon: KeyRound, href: "/assets/allotments", menuKey: "m02_shop_allotments", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Security deposits", icon: Landmark, href: "/assets/security-deposits", menuKey: "m02_security_deposits", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Premises allocations", icon: KeyRound, href: "/assets/agreements", menuKey: "m02_premises_allocations", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Allotment approvals", icon: FileCheck, href: "/assets/agreements/approvals", menuKey: "m02_allotment_approvals", requirePermission: { module: "M-02", action: "Update" } },
      { title: "Allotment MIS", icon: FileSpreadsheet, href: "/assets/agreements/mis", menuKey: "m02_allotment_mis", requirePermission: { module: "M-02", action: "Read" } },
      { title: "Rent Agreement Generator", icon: FileText, href: "/assets/agreements", menuKey: "m02_rent_agreement_generator", requirePermission: { module: "M-02", action: "Update" } },
    ],
  },
  {
    group: "Market Fee",
    items: [
      { title: "Fee Collection", icon: Wallet, href: "/market-fee", menuKey: "m04_fee_collection", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Import/Export", icon: ArrowLeftRight, href: "/market-fee/entry", menuKey: "m04_import_export", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Returns", icon: ClipboardList, href: "/market-fee/returns", menuKey: "m04_legacy_returns", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Monthly returns (M-04)", icon: ClipboardList, href: "/market/returns", menuKey: "m04_monthly_returns", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Fee statement (M-04)", icon: Banknote, href: "/market/fee-statement", menuKey: "m04_fee_statement", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Reports (M-04)", icon: BarChart3, href: "/market/reports", menuKey: "m04_reports", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Daily prices (M-04)", icon: BarChart3, href: "/market/daily-prices", menuKey: "m04_daily_prices", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Advance ledger (M-04)", icon: Wallet, href: "/market/advance-ledger", menuKey: "m04_advance_ledger", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Commodity reports (M-04)", icon: BarChart3, href: "/market/commodity-reports", menuKey: "m04_commodity_reports", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Trader Transaction Report", icon: BarChart3, href: "/market/trader-transaction-report", menuKey: "m04_trader_transaction_report", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Transaction Reports (A–G)", icon: BarChart3, href: "/market/transaction-reports", menuKey: "m04_transaction_reports", requirePermission: { module: "M-04", action: "Read" } },
      { title: "AI calling / voice sessions", icon: Mic, href: "/market/voice-sessions", menuKey: "m04_voice_sessions", requirePermission: { module: "M-04", action: "Read" } },
      { title: "AI calling sample scripts", icon: BookOpen, href: "/market/voice-transcript-script", menuKey: "m04_voice_scripts", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Commodities (M-04)", icon: Package, href: "/market/commodities", menuKey: "m04_commodities", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Fee rates (M-04)", icon: Percent, href: "/market/fee-rates", menuKey: "m04_fee_rates", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Farmers (M-04)", icon: Users, href: "/market/farmers", menuKey: "m04_farmers", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Transactions (M-04)", icon: ArrowRightLeft, href: "/market/transactions", menuKey: "m04_transactions", requirePermission: { module: "M-04", action: "Read" } },
      { title: "New transaction wizard", icon: PlusCircle, href: "/market/transactions/new", menuKey: "m04_new_transaction_wizard", requirePermission: { module: "M-04", action: "Create" } },
      { title: "MSP settings (M-02)", icon: Percent, href: "/market/msp", menuKey: "m02_msp_settings", requirePermission: { module: "M-02", action: "Read" } },
    ],
  },
  {
    group: "Check Post (IOMS M-04)",
    items: [
      { title: "Inward", icon: LogIn, href: "/checkpost/inward", menuKey: "m04_checkpost_inward", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Outward", icon: Send, href: "/checkpost/outward", menuKey: "m04_checkpost_outward", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Security Deposit Refund", icon: Banknote, href: "/checkpost/case-e-sd-refund", menuKey: "m04_checkpost_sd_refund", requirePermission: { module: "M-04", action: "Read" } },
      { title: "SD Refund Report", icon: FileBarChart, href: "/checkpost/case-e-sd-refund-report", menuKey: "m04_checkpost_sd_refund_report", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Stock returns", icon: ArrowLeftRight, href: "/checkpost/stock-returns", menuKey: "m04_checkpost_stock_returns", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Exit permits", icon: FileCheck, href: "/checkpost/exit-permits", menuKey: "m04_checkpost_exit_permits", requirePermission: { module: "M-04", action: "Read" } },
      { title: "Bank deposits", icon: Banknote, href: "/checkpost/bank-deposits", menuKey: "m04_checkpost_bank_deposits", requirePermission: { module: "M-04", action: "Read" } },
    ],
  },
  {
    group: "Receipts",
    items: [
      { title: "All Receipts", icon: Receipt, href: "/receipts", menuKey: "m05_all_receipts", requirePermission: { module: "M-05", action: "Read" } },
      { title: "Create receipt (IOMS)", icon: PlusCircle, href: "/receipts/ioms/new", menuKey: "m05_create_receipt_ioms", requirePermission: { module: "M-05", action: "Create" } },
      { title: "Create receipt (legacy)", icon: PlusCircle, href: "/receipts/new", menuKey: "m05_create_receipt_legacy", requirePermission: { module: "M-05", action: "Create" } },
      { title: "Ledger Reports", icon: BookOpen, href: "/receipts/ledger", menuKey: "m05_ledger_reports", requirePermission: { module: "M-05", action: "Read" } },
      { title: "IOMS Receipts (M-05)", icon: Receipt, href: "/receipts/ioms", menuKey: "m05_ioms_receipts", requirePermission: { module: "M-05", action: "Read" } },
      { title: "Cash-in-hand", icon: Wallet, href: "/receipts/ioms/cash-in-hand", menuKey: "m05_cash_in_hand", requirePermission: { module: "M-05", action: "Read" } },
      { title: "Record deposit", icon: Landmark, href: "/receipts/ioms/deposit-entry", menuKey: "m05_record_deposit", requirePermission: { module: "M-05", action: "Create" } },
      { title: "Deposit register", icon: Landmark, href: "/receipts/ioms/deposits", menuKey: "m05_deposit_register", requirePermission: { module: "M-05", action: "Read" } },
      { title: "Receipt cancellation", icon: FileText, href: "/receipts/ioms/cancellation", menuKey: "m05_receipt_cancellation", requirePermission: { module: "M-05", action: "Read" } },
      { title: "Cancellation register", icon: ClipboardList, href: "/receipts/ioms/cancellation-register", menuKey: "m05_cancellation_register", requirePermission: { module: "M-05", action: "Read" } },
      { title: "Receipt reconciliation", icon: FileSignature, href: "/receipts/ioms/reconciliation", menuKey: "m05_reconciliation", requirePermission: { module: "M-05", action: "Read" } },
      { title: "IOMS Reports & Export", icon: BarChart3, href: "/reports/ioms", menuKey: "m05_ioms_reports", requirePermission: { module: "M-05", action: "Read" } },
    ],
  },
  {
    group: "Vouchers (IOMS M-06)",
    items: [
      { title: "Payment Vouchers", icon: Banknote, href: "/vouchers", menuKey: "m06_payment_vouchers", requirePermission: { module: "M-06", action: "Read" } },
      { title: "Monthly statement", icon: CalendarDays, href: "/vouchers/monthly-statement", menuKey: "m06_monthly_statement", requirePermission: { module: "M-06", action: "Read" } },
      { title: "Create voucher", icon: PlusCircle, href: "/vouchers/create", menuKey: "m06_create_voucher", requirePermission: { module: "M-06", action: "Create" } },
      { title: "Advance requests", icon: Wallet, href: "/vouchers/advances", menuKey: "m06_advance_requests", requirePermission: { module: "M-06", action: "Read" } },
    ],
  },
  {
    group: "Fleet (IOMS M-07)",
    items: [
      { title: "Vehicles", icon: Truck, href: "/fleet", menuKey: "m07_vehicles", requirePermission: { module: "M-07", action: "Read" } },
      {
        title: "Vehicle categories",
        icon: Truck,
        href: "/fleet/vehicle-categories",
        menuKey: "m07_vehicle_categories",
        requirePermission: { module: "M-07", action: "Read" },
      },
      { title: "Reports", icon: BarChart3, href: "/fleet/reports", menuKey: "m07_reports", requirePermission: { module: "M-07", action: "Read" } },
    ],
  },
  {
    group: "Construction (IOMS M-08)",
    items: [
      { title: "Works", icon: HardHat, href: "/construction", menuKey: "m08_works", requirePermission: { module: "M-08", action: "Read" } },
      { title: "Vendors", icon: Building2, href: "/construction/vendors", menuKey: "m08_vendors", requirePermission: { module: "M-08", action: "Read" } },
      { title: "Works TDS report", icon: FileSpreadsheet, href: "/construction/tds-report", menuKey: "m08_tds_report", requirePermission: { module: "M-08", action: "Read" } },
      { title: "AMC contracts", icon: FileCheck, href: "/construction/amc", menuKey: "m08_amc_contracts", requirePermission: { module: "M-08", action: "Read" } },
      { title: "Land records", icon: MapPin, href: "/construction/land", menuKey: "m08_land_records", requirePermission: { module: "M-08", action: "Read" } },
      { title: "Fixed assets", icon: Building2, href: "/construction/fixed-assets", menuKey: "m08_fixed_assets", requirePermission: { module: "M-08", action: "Read" } },
    ],
  },
  {
    group: "Correspondence (IOMS M-09)",
    items: [
      { title: "Tapal Inward", icon: Mail, href: "/correspondence/inward", menuKey: "m09_tapal_inward", requirePermission: { module: "M-09", action: "Read" } },
      { title: "My pending tapal", icon: Inbox, href: "/correspondence/inward/my-pending", menuKey: "m09_my_pending_tapal", requirePermission: { module: "M-09", action: "Read" } },
      { title: "Tapal escalations", icon: BellRing, href: "/correspondence/inward/escalations", menuKey: "m09_tapal_escalations", requirePermission: { module: "M-09", action: "Read" } },
      { title: "Inward by subject", icon: Grid3X3, href: "/correspondence/inward/subjects", menuKey: "m09_inward_by_subject", requirePermission: { module: "M-09", action: "Read" } },
      { title: "SLA breach report", icon: ClipboardList, href: "/correspondence/sla-report", menuKey: "m09_sla_breach_report", requirePermission: { module: "M-09", action: "Read" } },
      { title: "Tapal Outward", icon: Send, href: "/correspondence/outward", menuKey: "m09_tapal_outward", requirePermission: { module: "M-09", action: "Read" } },
    ],
  },
  {
    group: "HR (IOMS M-01)",
    items: [
      { title: "Employees", icon: UserCircle, href: "/hr/employees", menuKey: "m01_employees", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Posting updates", icon: MapPin, href: "/hr/posting-updates", menuKey: "m01_posting_updates", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Designation master", icon: Briefcase, href: "/hr/designations", menuKey: "m01_designations", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Leave requests (M-01)", icon: Calendar, href: "/hr/leaves", menuKey: "m01_leaves", requirePermission: { module: "M-01", action: "Read" } },
      { title: "LTC status update", icon: FileCheck, href: "/hr/ltc-status-update", menuKey: "m01_ltc_status_update", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Leave opening balances", icon: CalendarDays, href: "/hr/leave-balances", menuKey: "m01_leave_balances", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Import leave balances", icon: CalendarDays, href: "/hr/leave-balances/import", menuKey: "m01_import_leave_balances", requirePermission: { module: "M-01", action: "Update" } },
      { title: "Holiday calendar", icon: Calendar, href: "/hr/holiday-calendar", menuKey: "m01_holiday_calendar", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Leave reports", icon: FileSpreadsheet, href: "/hr/leave-reports", menuKey: "m01_leave_reports", requirePermission: { module: "M-01", action: "Read" } },
      { title: "Employee Posting Report", icon: MapPin, href: "/hr/employee-posting-report", menuKey: "m01_employee_posting_report", adminOnly: true },
      { title: "Claims (LTC / TA-DA)", icon: Wallet, href: "/hr/claims", menuKey: "m01_claims", requirePermission: { module: "M-01", action: "Read" } },
    ],
  },
  {
    group: "Admin (IOMS)",
    adminOnly: true,
    items: [
      { title: "Roles", icon: Shield, href: "/admin/roles", menuKey: "m10_roles" },
      { title: "Locations", icon: MapPin, href: "/admin/locations", menuKey: "m10_locations" },
      { title: "Config & PDF logo", icon: Settings, href: "/admin/config", menuKey: "m10_config" },
      {
        title: "Check Post SD refund settings",
        icon: Clock,
        href: "/admin/checkpost-sd-refund-config",
        menuKey: "m10_checkpost_sd_refund_config",
        requirePermission: { module: "M-10", action: "Read" },
      },
      { title: "Sidebar menu visibility", icon: PanelLeft, href: "/admin/sidebar-menu", menuKey: "m10_sidebar_menu" },
      { title: "Audit Log", icon: ScrollText, href: "/admin/audit", menuKey: "m10_audit" },
      { title: "Permission matrix", icon: Grid3X3, href: "/admin/permissions", menuKey: "m10_permissions" },
      { title: "SLA config", icon: Clock, href: "/admin/sla-config", menuKey: "m10_sla_config" },
      { title: "Finance mappings", icon: BookMarked, href: "/admin/finance-mappings", menuKey: "m10_finance_mappings" },
      { title: "Bank accounts (M-05)", icon: Landmark, href: "/admin/bank-accounts", menuKey: "m10_bank_accounts" },
      { title: "Units master", icon: Ruler, href: "/admin/units", menuKey: "m10_units" },
    ],
  },
];