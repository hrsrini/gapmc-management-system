import { useEffect } from "react";
import { Switch, Route, Redirect, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { AdminRoute } from "@/components/AdminRoute";
import { RequirePermission } from "@/components/RequirePermission";
import { Auth403Listener } from "@/components/Auth403Listener";

import Login from "@/pages/Login";
import ChangePassword from "@/pages/ChangePassword";
import SelectLoginLocation from "@/pages/SelectLoginLocation";
import { DashboardRouteGate, WelcomeRouteGate } from "@/components/HomeRouteGate";
import RentInvoiceList from "@/pages/rent/RentInvoiceList";
import RentInvoiceForm from "@/pages/rent/RentInvoiceForm";
import RentInvoiceEditPage from "@/pages/rent/RentInvoiceEditPage";
import RentReports from "@/pages/rent/RentReports";
import TraderList from "@/pages/traders/TraderList";
import TraderForm from "@/pages/traders/TraderForm";
import TraderEditPage from "@/pages/traders/TraderEditPage";
import TraderAgreements from "@/pages/traders/TraderAgreements";
import FeeCollection from "@/pages/market-fee/FeeCollection";
import ImportExport from "@/pages/market-fee/ImportExport";
import Returns from "@/pages/market-fee/Returns";
import ReceiptList from "@/pages/receipts/ReceiptList";
import ReceiptForm from "@/pages/receipts/ReceiptForm";
import LedgerReports from "@/pages/receipts/LedgerReports";
import IomsReceiptList from "@/pages/receipts/IomsReceiptList";
import IomsReceiptDetail from "@/pages/receipts/IomsReceiptDetail";
import IomsReceiptReconciliation from "@/pages/receipts/IomsReceiptReconciliation";
import ReceiptCashInHand from "@/pages/receipts/ReceiptCashInHand";
import ReceiptDepositEntry from "@/pages/receipts/ReceiptDepositEntry";
import ReceiptDepositRegister from "@/pages/receipts/ReceiptDepositRegister";
import ReceiptCancellationHome from "@/pages/receipts/ReceiptCancellationHome";
import ReceiptCancellationRequest from "@/pages/receipts/ReceiptCancellationRequest";
import ReceiptCancellationReview from "@/pages/receipts/ReceiptCancellationReview";
import CancellationRegister from "@/pages/receipts/CancellationRegister";
import AdminBankAccounts from "@/pages/receipts/AdminBankAccounts";
import IomsManualReceiptForm from "@/pages/receipts/IomsManualReceiptForm";
import IomsConsolidatedManualReceiptForm from "@/pages/receipts/IomsConsolidatedManualReceiptForm";
import VerifyReceipt from "@/pages/VerifyReceipt";
import Health from "@/pages/Health";
import AdminRoles from "@/pages/admin/AdminRoles";
import AdminLocations from "@/pages/admin/AdminLocations";
import AdminConfig from "@/pages/admin/AdminConfig";
import AdminSidebarMenuPage from "@/pages/admin/AdminSidebarMenuPage";
import AdminAudit from "@/pages/admin/AdminAudit";
import AdminPermissionMatrix from "@/pages/admin/AdminPermissionMatrix";
import AdminSlaConfig from "@/pages/admin/AdminSlaConfig";
import AdminCaseESdRefundConfig from "@/pages/admin/AdminCaseESdRefundConfig";
import AdminRentBillingConfig from "@/pages/admin/AdminRentBillingConfig";
import AdminFinanceMappings from "@/pages/admin/AdminFinanceMappings";
import AdminMeasurementUnits from "@/pages/admin/AdminMeasurementUnits";
import HrEmployees from "@/pages/hr/HrEmployees";
import HrEmployeeDetail from "@/pages/hr/HrEmployeeDetail";
import HrEmployeeForm from "@/pages/hr/HrEmployeeForm";
import HrPostingUpdateForm from "@/pages/hr/HrPostingUpdateForm";
import HrPostingUpdates from "@/pages/hr/HrPostingUpdates";
import HrPostingUpdateDetail from "@/pages/hr/HrPostingUpdateDetail";
import HrDesignationMaster from "@/pages/hr/HrDesignationMaster";
import LeaveRequests from "@/pages/hr/LeaveRequests";
import HrLtcStatusUpdate from "@/pages/hr/HrLtcStatusUpdate";
import HrClaims from "@/pages/hr/HrClaims";
import HrLeaveBalances from "@/pages/hr/HrLeaveBalances";
import HrLeaveBalanceImport from "@/pages/hr/HrLeaveBalanceImport";
import HrHolidayCalendar from "@/pages/hr/HrHolidayCalendar";
import HrEmployeePostingReport from "@/pages/hr/HrEmployeePostingReport";
import HrLeaveReports from "@/pages/hr/HrLeaveReports";
import Entities from "@/pages/traders/Entities";
import EntityDetail from "@/pages/traders/EntityDetail";
import PreReceipts from "@/pages/traders/PreReceipts";
import PreReceiptDetail from "@/pages/traders/PreReceiptDetail";
import OutstandingDues from "@/pages/traders/OutstandingDues";
import UnifiedEntities from "@/pages/traders/UnifiedEntities";
import FunctionaryRegistrations from "@/pages/traders/FunctionaryRegistrations";
import TraderLicences from "@/pages/traders/TraderLicences";
import TraderLicenceForm from "@/pages/traders/TraderLicenceForm";
import TraderLicenceDetail from "@/pages/traders/TraderLicenceDetail";
import TraderNotices from "@/pages/traders/TraderNotices";
import TraderNoticeHistory from "@/pages/traders/TraderNoticeHistory";
import TraderNoticeTemplates from "@/pages/traders/TraderNoticeTemplates";
import TraderBlockingLog from "@/pages/traders/TraderBlockingLog";
import PremisesRegister from "@/pages/assets/PremisesRegister";
import PremisesMasterReport from "@/pages/assets/PremisesMasterReport";
import AssetAllotments from "@/pages/assets/AssetAllotments";
import PremisesAgreementsList from "@/pages/assets/PremisesAgreementsList";
import PremisesAgreementForm from "@/pages/assets/PremisesAgreementForm";
import PremisesAgreementDetail from "@/pages/assets/PremisesAgreementDetail";
import PremisesAgreementRenew from "@/pages/assets/PremisesAgreementRenew";
import PremisesAgreementNotice from "@/pages/assets/PremisesAgreementNotice";
import PremisesAgreementRevision from "@/pages/assets/PremisesAgreementRevision";
import PremisesAgreementApprovals from "@/pages/assets/PremisesAgreementApprovals";
import PremisesAgreementHistory from "@/pages/assets/PremisesAgreementHistory";
import PremisesAgreementMis from "@/pages/assets/PremisesAgreementMis";
import PremisesAgreementVacation from "@/pages/assets/PremisesAgreementVacation";
import LeaveLicenceAgreementGenerator from "@/pages/assets/LeaveLicenceAgreementGenerator";
import PremisesSecurityDepositRegister from "@/pages/assets/PremisesSecurityDepositRegister";
import PremisesSecurityDepositCollect from "@/pages/assets/PremisesSecurityDepositCollect";
import PremisesSdRefundForm from "@/pages/assets/PremisesSdRefundForm";
import PremisesSdLedger from "@/pages/assets/PremisesSdLedger";
import AssetForm from "@/pages/assets/AssetForm";
import IomsRentInvoices from "@/pages/rent/IomsRentInvoices";
import IomsRentInvoiceDetail from "@/pages/rent/IomsRentInvoiceDetail";
import IomsRentInvoiceForm from "@/pages/rent/IomsRentInvoiceForm";
import IomsRentCombinedInvoices from "@/pages/rent/IomsRentCombinedInvoices";
import IomsRentCombinedInvoiceForm from "@/pages/rent/IomsRentCombinedInvoiceForm";
import IomsRentCombinedInvoiceDetail from "@/pages/rent/IomsRentCombinedInvoiceDetail";
import IomsCreditNotes from "@/pages/rent/IomsCreditNotes";
import RentLedger from "@/pages/rent/RentLedger";
import AdvanceRentDeposits from "@/pages/rent/AdvanceRentDeposits";
import AdvanceRentDepositLedger from "@/pages/rent/AdvanceRentDepositLedger";
import PaymentAdjustments from "@/pages/traders/PaymentAdjustments";
import RentRevisions from "@/pages/rent/RentRevisions";
import CommoditiesList from "@/pages/market/CommoditiesList";
import MarketTransactions from "@/pages/market/MarketTransactions";
import MarketTransactionWizard from "@/pages/market/MarketTransactionWizard";
import FeeRatesList from "@/pages/market/FeeRatesList";
import FarmersList from "@/pages/market/FarmersList";
import MspSettingsList from "@/pages/market/MspSettingsList";
import MarketReturns from "@/pages/market/MarketReturns";
import MarketFeeStatement from "@/pages/market/MarketFeeStatement";
import MarketCollectionReports from "@/pages/market/MarketCollectionReports";
import MarketDailyPrices from "@/pages/market/MarketDailyPrices";
import MarketAdvanceLedger from "@/pages/market/MarketAdvanceLedger";
import MarketCommodityReports from "@/pages/market/MarketCommodityReports";
import TraderTransactionReport from "@/pages/market/TraderTransactionReport";
import MarketWizardTransactionReport from "@/pages/market/MarketWizardTransactionReport";
import TraderVoiceSessions from "@/pages/market/TraderVoiceSessions";
import TraderVoiceTranscriptScript from "@/pages/market/TraderVoiceTranscriptScript";
import CheckPostInward from "@/pages/checkpost/CheckPostInward";
import CheckPostOutward from "@/pages/checkpost/CheckPostOutward";
import ExitPermitsList from "@/pages/checkpost/ExitPermitsList";
import BankDepositsList from "@/pages/checkpost/BankDepositsList";
import CheckPostStockReturns from "@/pages/checkpost/CheckPostStockReturns";
import CheckPostCaseESdRefund from "@/pages/checkpost/CheckPostCaseESdRefund";
import CheckPostCaseESdRefundReport from "@/pages/checkpost/CheckPostCaseESdRefundReport";
import VouchersList from "@/pages/vouchers/VouchersList";
import VoucherCreate from "@/pages/vouchers/VoucherCreate";
import VoucherDetail from "@/pages/vouchers/VoucherDetail";
import VouchersAdvances from "@/pages/vouchers/VouchersAdvances";
import VoucherMonthlyStatement from "@/pages/vouchers/VoucherMonthlyStatement";
import FleetVehicles from "@/pages/fleet/FleetVehicles";
import FleetVehicleForm from "@/pages/fleet/FleetVehicleForm";
import FleetVehicleDetail from "@/pages/fleet/FleetVehicleDetail";
import FleetReports from "@/pages/fleet/FleetReports";
import VehicleCategoryMaster from "@/pages/fleet/VehicleCategoryMaster";
import ConstructionWorks from "@/pages/construction/ConstructionWorks";
import WorkForm from "@/pages/construction/WorkForm";
import WorkDetail from "@/pages/construction/WorkDetail";
import ConstructionAmc from "@/pages/construction/ConstructionAmc";
import ConstructionLandRecords from "@/pages/construction/ConstructionLandRecords";
import ConstructionFixedAssets from "@/pages/construction/ConstructionFixedAssets";
import ConstructionVendors from "@/pages/construction/ConstructionVendors";
import ConstructionTdsReport from "@/pages/construction/ConstructionTdsReport";
import DakInward from "@/pages/correspondence/DakInward";
import DakMyPending from "@/pages/correspondence/DakMyPending";
import DakEscalations from "@/pages/correspondence/DakEscalations";
import DakSubjectIndex from "@/pages/correspondence/DakSubjectIndex";
import DakInwardForm from "@/pages/correspondence/DakInwardForm";
import DakInwardDetail from "@/pages/correspondence/DakInwardDetail";
import DakOutward from "@/pages/correspondence/DakOutward";
import DakOutwardDetail from "@/pages/correspondence/DakOutwardDetail";
import DakOutwardForm from "@/pages/correspondence/DakOutwardForm";
import DakSlaReport from "@/pages/correspondence/DakSlaReport";
import AccessDenied from "@/pages/AccessDenied";
import IomsReports from "@/pages/reports/IomsReports";
import NotFound from "@/pages/not-found";
import BugList from "@/pages/bugs/BugList";
import BugNew from "@/pages/bugs/BugNew";
import BugDetail from "@/pages/bugs/BugDetail";
import BugDashboard from "@/pages/bugs/BugDashboard";

/** Legacy entity-profile link `/rent/ioms/invoices` → list with query string preserved. */
function RentIomsInvoicesAliasRedirect() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    const qs = typeof window !== "undefined" ? window.location.search : "";
    setLocation(`/rent/ioms${qs}`);
  }, [setLocation]);
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Login} />
      <Route path="/change-password">
        <ProtectedRoute allowForcePasswordChange>
          <ChangePassword />
        </ProtectedRoute>
      </Route>
      <Route path="/select-location">
        <ProtectedRoute allowLocationSelection>
          <SelectLoginLocation />
        </ProtectedRoute>
      </Route>
      <Route path="/dashboard">
        <ProtectedRoute><DashboardRouteGate /></ProtectedRoute>
      </Route>
      <Route path="/welcome">
        <ProtectedRoute><WelcomeRouteGate /></ProtectedRoute>
      </Route>
      <Route path="/bugs/dashboard">
        <ProtectedRoute><BugDashboard /></ProtectedRoute>
      </Route>
      <Route path="/bugs/new">
        <ProtectedRoute><BugNew /></ProtectedRoute>
      </Route>
      <Route path="/bugs/:id">
        <ProtectedRoute><BugDetail /></ProtectedRoute>
      </Route>
      <Route path="/bugs">
        <ProtectedRoute><BugList /></ProtectedRoute>
      </Route>
      <Route path="/rent">
        <Redirect to="/rent/ioms" />
      </Route>
      <Route path="/rent/legacy">
        <ProtectedRoute><RentInvoiceList /></ProtectedRoute>
      </Route>
      <Route path="/rent/new">
        <ProtectedRoute><RequirePermission module="M-03" action="Create"><RentInvoiceForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/edit/:id">
        <ProtectedRoute><RequirePermission module="M-03" action="Update"><RentInvoiceEditPage /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/reports">
        <ProtectedRoute><RentReports /></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms">
        <ProtectedRoute><IomsRentInvoices /></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/invoices">
        <RentIomsInvoicesAliasRedirect />
      </Route>
      <Route path="/rent/ioms/invoices/new">
        <ProtectedRoute><RequirePermission module="M-03" action="Create"><IomsRentInvoiceForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/invoices/:id">
        <ProtectedRoute><IomsRentInvoiceDetail /></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/combined-invoices">
        <ProtectedRoute><IomsRentCombinedInvoices /></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/combined-invoices/new">
        <ProtectedRoute><RequirePermission module="M-03" action="Create"><IomsRentCombinedInvoiceForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/combined-invoices/:id">
        <ProtectedRoute><IomsRentCombinedInvoiceDetail /></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/ledger">
        <ProtectedRoute><RequirePermission module="M-03" action="Read"><RentLedger /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/advance-deposits">
        <ProtectedRoute><RequirePermission module="M-03" action="Read"><AdvanceRentDeposits /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/advance-deposits/:id">
        <ProtectedRoute><RequirePermission module="M-03" action="Read"><AdvanceRentDepositLedger /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/revisions">
        <ProtectedRoute><RequirePermission module="M-03" action="Read"><RentRevisions /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/rent/ioms/credit-notes">
        <ProtectedRoute><RequirePermission module="M-03" action="Read"><IomsCreditNotes /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders">
        {/* Legacy trader directory table is often empty in IOMS-only deployments. */}
        <ProtectedRoute><TraderLicences /></ProtectedRoute>
      </Route>
      <Route path="/traders/legacy-directory">
        <ProtectedRoute><TraderList /></ProtectedRoute>
      </Route>
      <Route path="/traders/new">
        <ProtectedRoute><RequirePermission module="M-02" action="Create"><TraderForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/edit/:id">
        <ProtectedRoute><RequirePermission module="M-02" action="Update"><TraderEditPage /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/agreements">
        <ProtectedRoute><TraderAgreements /></ProtectedRoute>
      </Route>
      <Route path="/market-fee">
        <ProtectedRoute><FeeCollection /></ProtectedRoute>
      </Route>
      <Route path="/market-fee/entry">
        <ProtectedRoute><ImportExport /></ProtectedRoute>
      </Route>
      <Route path="/market-fee/returns">
        <ProtectedRoute><Returns /></ProtectedRoute>
      </Route>
      <Route path="/market/commodities">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><CommoditiesList /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/returns">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketReturns /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/fee-statement">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketFeeStatement /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/reports">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketCollectionReports /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/daily-prices">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketDailyPrices /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/advance-ledger">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketAdvanceLedger /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/commodity-reports">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketCommodityReports /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/trader-transaction-report">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><TraderTransactionReport /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/transaction-reports">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketWizardTransactionReport /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/voice-sessions">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><TraderVoiceSessions /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/voice-transcript-script">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><TraderVoiceTranscriptScript /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/transactions/new">
        <ProtectedRoute><RequirePermission module="M-04" action="Create"><MarketTransactionWizard /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/transactions">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><MarketTransactions /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/fee-rates">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><FeeRatesList /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/farmers">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><FarmersList /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/market/msp">
        <ProtectedRoute><MspSettingsList /></ProtectedRoute>
      </Route>
      <Route path="/checkpost/inward">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><CheckPostInward /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/checkpost/outward">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><CheckPostOutward /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/checkpost/exit-permits">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><ExitPermitsList /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/checkpost/bank-deposits">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><BankDepositsList /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/checkpost/stock-returns">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><CheckPostStockReturns /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/checkpost/case-e-sd-refund">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><CheckPostCaseESdRefund /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/checkpost/case-e-sd-refund-report">
        <ProtectedRoute><RequirePermission module="M-04" action="Read"><CheckPostCaseESdRefundReport /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/vouchers">
        <ProtectedRoute><VouchersList /></ProtectedRoute>
      </Route>
      <Route path="/vouchers/advances">
        <ProtectedRoute><VouchersAdvances /></ProtectedRoute>
      </Route>
      <Route path="/vouchers/create">
        <ProtectedRoute><RequirePermission module="M-06" action="Create"><VoucherCreate /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/vouchers/monthly-statement">
        <ProtectedRoute><VoucherMonthlyStatement /></ProtectedRoute>
      </Route>
      <Route path="/vouchers/:id">
        <ProtectedRoute><VoucherDetail /></ProtectedRoute>
      </Route>
      <Route path="/fleet">
        <ProtectedRoute><FleetVehicles /></ProtectedRoute>
      </Route>
      <Route path="/fleet/vehicle-categories">
        <ProtectedRoute><RequirePermission module="M-07" action="Read"><VehicleCategoryMaster /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/fleet/vehicles/new">
        <ProtectedRoute><RequirePermission module="M-07" action="Create"><FleetVehicleForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/fleet/vehicles/:id/edit">
        <ProtectedRoute><RequirePermission module="M-07" action="Update"><FleetVehicleForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/fleet/vehicles/:id">
        <ProtectedRoute><FleetVehicleDetail /></ProtectedRoute>
      </Route>
      <Route path="/fleet/reports">
        <ProtectedRoute><FleetReports /></ProtectedRoute>
      </Route>
      <Route path="/construction">
        <ProtectedRoute><ConstructionWorks /></ProtectedRoute>
      </Route>
      <Route path="/construction/works/new">
        <ProtectedRoute><RequirePermission module="M-08" action="Create"><WorkForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/construction/works/:id/edit">
        <ProtectedRoute><RequirePermission module="M-08" action="Update"><WorkForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/construction/works/:id">
        <ProtectedRoute><WorkDetail /></ProtectedRoute>
      </Route>
      <Route path="/construction/vendors">
        <ProtectedRoute><ConstructionVendors /></ProtectedRoute>
      </Route>
      <Route path="/construction/tds-report">
        <ProtectedRoute><ConstructionTdsReport /></ProtectedRoute>
      </Route>
      <Route path="/construction/amc">
        <ProtectedRoute><ConstructionAmc /></ProtectedRoute>
      </Route>
      <Route path="/construction/land">
        <ProtectedRoute><ConstructionLandRecords /></ProtectedRoute>
      </Route>
      <Route path="/construction/fixed-assets">
        <ProtectedRoute><ConstructionFixedAssets /></ProtectedRoute>
      </Route>
      <Route path="/correspondence/sla-report">
        <ProtectedRoute><RequirePermission module="M-09" action="Read"><DakSlaReport /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward/my-pending">
        <ProtectedRoute>
          <RequirePermission module="M-09" action="Read">
            <DakMyPending />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward/escalations">
        <ProtectedRoute>
          <RequirePermission module="M-09" action="Read">
            <DakEscalations />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward/subjects">
        <ProtectedRoute>
          <RequirePermission module="M-09" action="Read">
            <DakSubjectIndex />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward">
        <ProtectedRoute><DakInward /></ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward/new">
        <ProtectedRoute><RequirePermission module="M-09" action="Create"><DakInwardForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward/:id/edit">
        <ProtectedRoute><RequirePermission module="M-09" action="Update"><DakInwardForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/correspondence/inward/:id">
        <ProtectedRoute><DakInwardDetail /></ProtectedRoute>
      </Route>
      <Route path="/correspondence/outward/new">
        <ProtectedRoute><RequirePermission module="M-09" action="Create"><DakOutwardForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/correspondence/outward/:id/edit">
        <ProtectedRoute><RequirePermission module="M-09" action="Update"><DakOutwardForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/correspondence/outward/:id">
        <ProtectedRoute><DakOutwardDetail /></ProtectedRoute>
      </Route>
      <Route path="/correspondence/outward">
        <ProtectedRoute><DakOutward /></ProtectedRoute>
      </Route>
      <Route path="/receipts">
        <ProtectedRoute><ReceiptList /></ProtectedRoute>
      </Route>
      <Route path="/receipts/new">
        <ProtectedRoute><RequirePermission module="M-05" action="Create"><ReceiptForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/new/consolidated">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Create">
            <IomsConsolidatedManualReceiptForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/new">
        <ProtectedRoute><RequirePermission module="M-05" action="Create"><IomsManualReceiptForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/receipts/ledger">
        <ProtectedRoute><LedgerReports /></ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms">
        <ProtectedRoute><IomsReceiptList /></ProtectedRoute>
      </Route>
      {/* Must be before /receipts/ioms/:id or "reconciliation" is captured as an id */}
      <Route path="/receipts/ioms/reconciliation">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <IomsReceiptReconciliation />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/cash-in-hand">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <ReceiptCashInHand />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/deposit-entry">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Create">
            <ReceiptDepositEntry />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/deposits">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <ReceiptDepositRegister />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/cancellation/new">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <ReceiptCancellationRequest />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/cancellation/:id">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <ReceiptCancellationReview />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/cancellation">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <ReceiptCancellationHome />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/cancellation-register">
        <ProtectedRoute>
          <RequirePermission module="M-05" action="Read">
            <CancellationRegister />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/receipts/ioms/:id">
        <ProtectedRoute><IomsReceiptDetail /></ProtectedRoute>
      </Route>
      <Route path="/reports/ioms">
        <ProtectedRoute><IomsReports /></ProtectedRoute>
      </Route>
      <Route path="/access-denied">
        <ProtectedRoute><AccessDenied /></ProtectedRoute>
      </Route>
      <Route path="/verify/:receiptNo" component={VerifyReceipt} />
      <Route path="/health" component={Health} />
      <Route path="/admin/roles">
        <AdminRoute><AdminRoles /></AdminRoute>
      </Route>
      <Route path="/admin/locations">
        <AdminRoute><AdminLocations /></AdminRoute>
      </Route>
      <Route path="/admin/config">
        <AdminRoute><AdminConfig /></AdminRoute>
      </Route>
      <Route path="/admin/sidebar-menu">
        <AdminRoute><AdminSidebarMenuPage /></AdminRoute>
      </Route>
      <Route path="/admin/audit">
        <AdminRoute><AdminAudit /></AdminRoute>
      </Route>
      <Route path="/admin/permissions">
        <AdminRoute><AdminPermissionMatrix /></AdminRoute>
      </Route>
      <Route path="/admin/sla-config">
        <AdminRoute><AdminSlaConfig /></AdminRoute>
      </Route>
      <Route path="/admin/checkpost-sd-refund-config">
        <AdminRoute><AdminCaseESdRefundConfig /></AdminRoute>
      </Route>
      <Route path="/admin/rent-billing-config">
        <AdminRoute><AdminRentBillingConfig /></AdminRoute>
      </Route>
      <Route path="/admin/finance-mappings">
        <AdminRoute><AdminFinanceMappings /></AdminRoute>
      </Route>
      <Route path="/admin/bank-accounts">
        <AdminRoute><AdminBankAccounts /></AdminRoute>
      </Route>
      <Route path="/admin/units">
        <AdminRoute><AdminMeasurementUnits /></AdminRoute>
      </Route>
      <Route path="/hr/employees/new">
        <ProtectedRoute><RequirePermission module="M-01" action="Create"><HrEmployeeForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/hr/employees/:id/posting-update">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrPostingUpdateForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/employees/:id/edit">
        <ProtectedRoute><RequirePermission module="M-01" action="Update"><HrEmployeeForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/hr/employees">
        <ProtectedRoute><HrEmployees /></ProtectedRoute>
      </Route>
      <Route path="/hr/employees/:id">
        <ProtectedRoute><HrEmployeeDetail /></ProtectedRoute>
      </Route>
      <Route path="/hr/posting-updates/:id">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrPostingUpdateDetail />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/posting-updates">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrPostingUpdates />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/designations">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrDesignationMaster />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/leaves">
        <ProtectedRoute><LeaveRequests /></ProtectedRoute>
      </Route>
      <Route path="/hr/ltc-status-update">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrLtcStatusUpdate />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/leave-balances">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrLeaveBalances />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/leave-balances/import">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Update">
            <HrLeaveBalanceImport />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/holiday-calendar">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrHolidayCalendar />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/employee-posting-report">
        <AdminRoute>
          <HrEmployeePostingReport />
        </AdminRoute>
      </Route>
      <Route path="/hr/leave-reports">
        <ProtectedRoute>
          <RequirePermission module="M-01" action="Read">
            <HrLeaveReports />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/hr/claims">
        <ProtectedRoute><HrClaims /></ProtectedRoute>
      </Route>
      <Route path="/traders/licences/new">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Create">
            <TraderLicenceForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/traders/licences/:id/edit">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <TraderLicenceForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/traders/licences/:id">
        <ProtectedRoute><TraderLicenceDetail /></ProtectedRoute>
      </Route>
      <Route path="/traders/licences">
        <ProtectedRoute><TraderLicences /></ProtectedRoute>
      </Route>
      <Route path="/traders/notices/history">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <TraderNoticeHistory />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/traders/notices">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <TraderNotices />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/traders/notice-templates">
        <ProtectedRoute>
          <AdminRoute>
            <TraderNoticeTemplates />
          </AdminRoute>
        </ProtectedRoute>
      </Route>
      <Route path="/traders/entities/:id">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><EntityDetail /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/entities">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><Entities /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/pre-receipts/:id">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><PreReceiptDetail /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/pre-receipts">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><PreReceipts /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/dues">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><OutstandingDues /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/payment-adjustments">
        <ProtectedRoute><RequirePermission module="M-03" action="Read"><PaymentAdjustments /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/unified-entities">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><UnifiedEntities /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/functionaries">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><FunctionaryRegistrations /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/traders/blocking-log">
        <ProtectedRoute><TraderBlockingLog /></ProtectedRoute>
      </Route>
      <Route path="/assets/allotments">
        <ProtectedRoute><AssetAllotments /></ProtectedRoute>
      </Route>
      <Route path="/assets/security-deposits/collect">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Create">
            <PremisesSecurityDepositCollect />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/security-deposits/refund/:id">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesSdRefundForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/security-deposits/refund">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Create">
            <PremisesSdRefundForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/security-deposits/ledger">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesSdLedger />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/security-deposits">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesSecurityDepositRegister />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/leave-licence/new">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <LeaveLicenceAgreementGenerator />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/leave-licence/:id">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <LeaveLicenceAgreementGenerator />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/new">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Create">
            <PremisesAgreementForm />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/approvals">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <PremisesAgreementApprovals />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/mis">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesAgreementMis />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/:id/lines/:lineId/vacation">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <PremisesAgreementVacation />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/:id/renew">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <PremisesAgreementRenew />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/:id/notice">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <PremisesAgreementNotice />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/:id/revision">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Update">
            <PremisesAgreementRevision />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/:id/history">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesAgreementHistory />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements/:id">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesAgreementDetail />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/agreements">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesAgreementsList />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/premises-master-report">
        <ProtectedRoute>
          <RequirePermission module="M-02" action="Read">
            <PremisesMasterReport />
          </RequirePermission>
        </ProtectedRoute>
      </Route>
      <Route path="/assets/vacant">
        <ProtectedRoute>
          <Redirect to="/assets?status=Vacant" />
        </ProtectedRoute>
      </Route>
      <Route path="/assets/new">
        <ProtectedRoute><RequirePermission module="M-02" action="Create"><AssetForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/assets/:id/edit">
        <ProtectedRoute><RequirePermission module="M-02" action="Update"><AssetForm /></RequirePermission></ProtectedRoute>
      </Route>
      <Route path="/assets">
        <ProtectedRoute><RequirePermission module="M-02" action="Read"><PremisesRegister /></RequirePermission></ProtectedRoute>
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <Toaster />
          <Auth403Listener />
          <Router />
        </AuthProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
