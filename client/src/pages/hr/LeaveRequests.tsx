import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/context/AuthContext";
import {
  LTC_DISABLED_HELPER_MESSAGE,
  LTC_ENCASHMENT_ORDER_FILENAME,
  LTC_ENCASHMENT_REQUIRED_DAYS,
  LTC_HARD_COPY_MESSAGE,
  computeInclusiveCalendarDays,
} from "@shared/hr-ltc-encashment";
import { useToast } from "@/hooks/use-toast";
import { useYardLabels } from "@/hooks/useYardLabels";
import { Calendar, AlertCircle, CheckCircle, XCircle, ShieldCheck, SendHorizontal, Plus, Download, Loader2, FileText, Pencil } from "lucide-react";
import { REJECTION_REASON_CODES, MIN_WORKFLOW_REMARKS_LENGTH } from "@shared/workflow-rejection";
import { localCalendarYmd } from "@shared/premises-allocation";
import { normalizeIsoCalendarYmd } from "@shared/iso-calendar-ymd";
import { formatDisplayDateTime, formatYmdToDisplay } from "@/lib/dateFormat";
import {
  buildDefaultSanctionCopyTo,
  classifyLeaveYardKind,
  formatLeaveCopyToLine,
  formatLeaveOrderDateDisplay,
  formatSanctionLeaveDatesPhrase,
  isNextYearEntitlementLeave,
  isPastYearEntitlementLeave,
  leaveSupportingDocRequired,
  buildSanctionBalanceCertificateParagraph,
  buildSanctionContinuationParagraph,
  buildSanctionGrantParagraph,
  buildSanctionReadLine,
  buildSanctionRevisionHistoryLines,
  applySalutationsToCopyToLines,
  ensureSanctionCopyToTrailers,
  employeeMrHonorific,
  SANCTION_COPY_TO_ACCOUNTS,
  SANCTION_COPY_TO_PERSONAL,
  LEAVE_PUBLIC_HOLIDAY_MESSAGE,
  LEAVE_PUBLIC_HOLIDAY_IN_PERIOD_NOTE,
  isSingleDayLeavePeriod,
  type LeaveYardKind,
} from "@shared/hr-leave-display";
import { parseAdditionalChargeYardIds } from "@shared/hr-additional-charge-locations";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import { EmployeeSearchSelect, formatEmployeeSelectLabel } from "@/components/selects/employee-search-select";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import { fetchApiGet } from "@/lib/queryClient";

interface LeaveRequest {
  id: string;
  employeeId: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  status: string;
  reason?: string | null;
  supportingDocumentUrl?: string | null;
  isRetrospective?: boolean | null;
  cancelledAt?: string | null;
  cancelledBy?: string | null;
  cancelReason?: string | null;
  cancellationOrderNo?: string | null;
  cancellationOrderDate?: string | null;
  cancellationOrderPdfUrl?: string | null;
  doUser?: string | null;
  dvUser?: string | null;
  approvedBy?: string | null;
  rejectionReasonCode?: string | null;
  rejectionRemarks?: string | null;
  workflowRevisionCount?: number | null;
  dvReturnRemarks?: string | null;
  prefixDays?: number | null;
  suffixDays?: number | null;
  prefixFromDate?: string | null;
  suffixToDate?: string | null;
  debitDays?: number | null;
  debitFromSetOffDays?: number | null;
  debitFromBalanceDays?: number | null;
  substituteEmployeeId?: string | null;
  addressDuringLeave?: string | null;
  ltcProposed?: boolean | null;
  ltcBlockYear?: string | null;
  ltcLeaveEncashment?: boolean | null;
  encashmentFromDate?: string | null;
  encashmentToDate?: string | null;
  encashmentDays?: number | null;
  encashmentStatus?: string | null;
  encashmentProcessed?: boolean | null;
  generatedEncashmentOrderNo?: string | null;
  refundUndertakingI?: string | null;
  refundUndertakingIi?: string | null;
  leaveHq?: string | null;
  fileNo?: string | null;
  orderPdfUrl?: string | null;
  isExPostFacto?: boolean | null;
  copyToJson?: string | null;
  halfDay?: string | null;
  dutyDateForSplH?: string | null;
  controllingOfficerRemarks?: string | null;
  prefixSuffixDisallowed?: boolean | null;
  rejoiningDate?: string | null;
  rejoiningReportedAt?: string | null;
  joiningReportPdfUrl?: string | null;
  joiningReportScanUrl?: string | null;
  fitnessCertUrl?: string | null;
  revisedFromLeaveId?: string | null;
  supersededByLeaveId?: string | null;
  joiningReportAckAt?: string | null;
  joiningReportAckBy?: string | null;
  joiningReportAckRemarks?: string | null;
  /** ISO timestamp when leave was submitted — used as READ date on sanction order. */
  appliedAt?: string | null;
  createdAt?: string | null;
  verifiedAt?: string | null;
  approvedAt?: string | null;
  /** YYYY-MM-DD fixed at DA approval — sanction order date (stable on re-download). */
  orderDate?: string | null;
  /** Balance after debit frozen at DA approval (Sanction Order certificate). */
  balanceAfterSanctionDays?: number | null;
  /** Remaining EL set-off days frozen at DA approval (Sanction Order certificate). */
  setOffDaysAfterSanction?: number | null;
}
interface Employee {
  id: string;
  empId?: string | null;
  firstName: string;
  middleName?: string | null;
  surname: string;
  designation?: string | null;
  locationPosted?: string | null;
  section?: string | null;
  yardId?: string | null;
  gender?: string | null;
  payLevel?: number | null;
  basicPayInr?: number | null;
  maritalStatus?: string | null;
}

interface YardRow {
  id: string;
  code?: string | null;
  name?: string | null;
  type?: string | null;
}

const PAY_LEVELS = Array.from({ length: 18 }, (_, i) => i + 1);

function isHeadOfficeYard(y: YardRow | undefined): boolean {
  if (!y) return false;
  if (String(y.type ?? "").trim().toUpperCase() === "HO") return true;
  const name = String(y.name ?? "").toLowerCase();
  const code = String(y.code ?? "").toLowerCase();
  return name.includes("head office") || code === "ho" || code.startsWith("ho-");
}

interface LeaveBalanceRow {
  id: string;
  employeeId: string;
  leaveType: string;
  balanceDays: number;
  setOffDays?: number | null;
  setOffExpiryDate?: string | null;
}

interface HolidayRow {
  id: string;
  date: string;
  name: string;
  category: string;
  year: number;
}

interface PrefixSuffixPreview {
  prefixDays: number;
  suffixDays: number;
  prefixFromDate: string | null;
  suffixToDate: string | null;
}

const ALL_LEAVE_TYPES = ["EL", "HPL", "COMMUTED", "CL", "RH", "SPL_H", "ML", "PL", "EOL", "CCL"] as const;
const SHORT_FORM_TYPES = ["CL", "RH", "SPL_H"];
const FORM1_TYPES = ["EL", "HPL", "COMMUTED", "ML", "PL", "EOL", "CCL"];
const LEAVE_TYPE_LABELS: Record<string, string> = {
  EL: "Earned Leave", HPL: "Half Pay Leave", COMMUTED: "Commuted Leave",
  CL: "Casual Leave", RH: "Restricted Holiday", SPL_H: "Special Holiday",
  ML: "Maternity Leave", PL: "Paternity Leave", EOL: "Extraordinary Leave", CCL: "Child Care Leave",
};

function employeeDisplayName(emp: Employee): string {
  return `${emp.firstName} ${emp.middleName ?? ""} ${emp.surname}`.replace(/\s+/g, " ").trim();
}

function parseCopyToJson(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json);
    return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function yardKindOf(y: YardRow | undefined): LeaveYardKind {
  if (!y) return "unknown";
  return classifyLeaveYardKind(y);
}

function buildDefaultCopyToRows(
  emp: Employee | null | undefined,
  primaryLocation?: string | null,
  opts?: {
    yardKind?: LeaveYardKind;
    yardIsHo?: boolean;
    substitute?: {
      name: string;
      gender?: string | null;
      maritalStatus?: string | null;
      section?: string | null;
      primaryLocation?: string | null;
      yardKind?: LeaveYardKind | null;
    } | null;
  },
): string[] {
  if (!emp) return [SANCTION_COPY_TO_ACCOUNTS, SANCTION_COPY_TO_PERSONAL];
  return buildDefaultSanctionCopyTo({
    gender: emp.gender,
    maritalStatus: emp.maritalStatus,
    empName: employeeDisplayName(emp),
    section: emp.section,
    primaryLocation: primaryLocation ?? emp.locationPosted,
    yardKind: opts?.yardKind,
    yardIsHo: Boolean(opts?.yardIsHo ?? emp.section),
    substituteName: opts?.substitute?.name,
    substituteGender: opts?.substitute?.gender,
    substituteMaritalStatus: opts?.substitute?.maritalStatus,
    substituteSection: opts?.substitute?.section,
    substitutePrimaryLocation: opts?.substitute?.primaryLocation,
    substituteYardKind: opts?.substitute?.yardKind,
  });
}

function sanitizeCopyToRows(
  rows: string[],
  emp: Employee | null | undefined,
  primaryLocation?: string | null,
  people?: Array<{ name: string; gender?: string | null; maritalStatus?: string | null }>,
): string[] {
  const yardId = emp?.yardId?.trim();
  const loc = primaryLocation?.trim() || emp?.locationPosted?.trim() || null;
  const empName = emp ? employeeDisplayName(emp).toLowerCase() : "";
  const cleaned = rows
    .map((item) => {
      const t = item.trim();
      if (yardId && loc && t === yardId) return loc;
      return formatLeaveCopyToLine(t);
    })
    .filter(Boolean)
    .filter((item) => {
      const t = item.trim().toLowerCase();
      if (empName && t === empName) return false;
      if (t === "guard file") return false;
      if (t.includes("entered on service book")) return false;
      return true;
    });
  const folks =
    people && people.length > 0
      ? people
      : emp
        ? [{ name: employeeDisplayName(emp), gender: emp.gender, maritalStatus: emp.maritalStatus }]
        : [];
  return ensureSanctionCopyToTrailers(applySalutationsToCopyToLines(cleaned, folks));
}

function resolveCopyToList(
  leave: LeaveRequest,
  employee: Employee | null | undefined,
  primaryLocation?: string | null,
  opts?: {
    yardKind?: LeaveYardKind;
    yardIsHo?: boolean;
    substitute?: {
      name: string;
      gender?: string | null;
      maritalStatus?: string | null;
      section?: string | null;
      primaryLocation?: string | null;
      yardKind?: LeaveYardKind | null;
    } | null;
  },
): { list: string[]; usingDefault: boolean } {
  const people = [
    ...(employee
      ? [{ name: employeeDisplayName(employee), gender: employee.gender, maritalStatus: employee.maritalStatus }]
      : []),
    ...(opts?.substitute
      ? [
          {
            name: opts.substitute.name,
            gender: opts.substitute.gender,
            maritalStatus: opts.substitute.maritalStatus,
          },
        ]
      : []),
  ];
  const custom = parseCopyToJson(leave.copyToJson).map(formatLeaveCopyToLine).filter(Boolean);
  if (custom.length > 0) {
    return {
      list: sanitizeCopyToRows(custom, employee, primaryLocation, people),
      usingDefault: false,
    };
  }
  return {
    list: ensureSanctionCopyToTrailers(
      applySalutationsToCopyToLines(buildDefaultCopyToRows(employee, primaryLocation, opts), people),
    ),
    usingDefault: true,
  };
}

function substituteCopyOpts(
  subEmp: Employee | null | undefined,
  yardById: Record<string, YardRow>,
): {
  name: string;
  gender?: string | null;
  maritalStatus?: string | null;
  section?: string | null;
  primaryLocation?: string | null;
  yardKind?: LeaveYardKind | null;
} | null {
  if (!subEmp) return null;
  const y = subEmp.yardId ? yardById[subEmp.yardId] : undefined;
  return {
    name: employeeDisplayName(subEmp),
    gender: subEmp.gender,
    maritalStatus: subEmp.maritalStatus,
    section: subEmp.section,
    primaryLocation: y?.name ?? y?.code ?? subEmp.locationPosted ?? null,
    yardKind: yardKindOf(y),
  };
}

function leaveBalanceAfterDebit(
  leave: LeaveRequest,
  balances: LeaveBalanceRow[],
  approved: boolean,
  revisedFromLeave?: LeaveRequest | null,
): number | null {
  const balLeaveType = leave.leaveType === "COMMUTED" ? "HPL" : leave.leaveType;
  const bal = balances.find(
    (b) =>
      b.employeeId === leave.employeeId &&
      String(b.leaveType).trim().toUpperCase() === String(balLeaveType).trim().toUpperCase(),
  );
  if (approved) {
    if (leave.balanceAfterSanctionDays != null && Number.isFinite(Number(leave.balanceAfterSanctionDays))) {
      return Number(leave.balanceAfterSanctionDays);
    }
    if (!bal) return null;
    return Number(bal.balanceDays ?? 0);
  }
  if (!bal) return null;

  let available = Number(bal.balanceDays ?? 0);
  const asOf = localCalendarYmd();
  let setOffAvailable = 0;
  if (String(balLeaveType).trim().toUpperCase() === "EL") {
    const setOffDays = Number(bal.setOffDays ?? 0);
    const setOffExpiry = bal.setOffExpiryDate ? String(bal.setOffExpiryDate).trim() : "";
    setOffAvailable = setOffDays > 0 && (!setOffExpiry || setOffExpiry >= asOf) ? setOffDays : 0;
  }

  // Approving a revision first restores the superseded leave's debit, then applies the new debit.
  if (revisedFromLeave && revisedFromLeave.status === "Approved") {
    const origDebit = Number(revisedFromLeave.debitDays ?? 0);
    if (origDebit > 0) {
      const fromSetOff =
        revisedFromLeave.debitFromSetOffDays != null ? Number(revisedFromLeave.debitFromSetOffDays) : null;
      const fromBalance =
        revisedFromLeave.debitFromBalanceDays != null ? Number(revisedFromLeave.debitFromBalanceDays) : null;
      if (fromSetOff != null && fromBalance != null && Math.abs(fromSetOff + fromBalance - origDebit) < 1e-6) {
        setOffAvailable += fromSetOff;
        available += fromBalance;
      } else {
        available += origDebit;
      }
    }
  }

  const debit = Number(leave.debitDays ?? 0);
  if (debit <= 0) return Math.max(0, available);

  if (String(balLeaveType).trim().toUpperCase() === "EL") {
    const debitFromBalance = Math.max(0, debit - setOffAvailable);
    return Math.max(0, available - debitFromBalance);
  }

  return Math.max(0, available - debit);
}

function computeSanctionSetOffAfter(
  leave: LeaveRequest,
  balances: LeaveBalanceRow[],
  approved: boolean,
  revisedFromLeave?: LeaveRequest | null,
): number {
  const balLeaveType = leave.leaveType === "COMMUTED" ? "HPL" : leave.leaveType;
  if (String(balLeaveType).trim().toUpperCase() !== "EL") return 0;
  const bal = balances.find(
    (b) =>
      b.employeeId === leave.employeeId &&
      String(b.leaveType).trim().toUpperCase() === "EL",
  );
  if (approved) {
    if (leave.setOffDaysAfterSanction != null && Number.isFinite(Number(leave.setOffDaysAfterSanction))) {
      return Number(leave.setOffDaysAfterSanction);
    }
    return bal ? Number(bal.setOffDays ?? 0) : 0;
  }
  if (!bal) return 0;
  const asOf = localCalendarYmd();
  const setOffDays = Number(bal.setOffDays ?? 0);
  const setOffExpiry = bal.setOffExpiryDate ? String(bal.setOffExpiryDate).trim() : "";
  let setOffAvailable = setOffDays > 0 && (!setOffExpiry || setOffExpiry >= asOf) ? setOffDays : 0;
  if (revisedFromLeave && revisedFromLeave.status === "Approved") {
    const origDebit = Number(revisedFromLeave.debitDays ?? 0);
    if (origDebit > 0) {
      const fromSetOff =
        revisedFromLeave.debitFromSetOffDays != null ? Number(revisedFromLeave.debitFromSetOffDays) : null;
      const fromBalance =
        revisedFromLeave.debitFromBalanceDays != null ? Number(revisedFromLeave.debitFromBalanceDays) : null;
      if (fromSetOff != null && fromBalance != null && Math.abs(fromSetOff + fromBalance - origDebit) < 1e-6) {
        setOffAvailable += fromSetOff;
      }
    }
  }
  const debit = Number(leave.debitDays ?? 0);
  if (debit <= 0) return Math.max(0, setOffAvailable);
  return Math.max(0, setOffAvailable - debit);
}

function SanctionOrderPreviewPanel({
  leave,
  employee,
  employeeLabel,
  copyToList,
  balanceAfter,
  setOffDaysAfter,
  prefixSuffixNil,
  fileNo,
  usingDefaultCopyTo,
  pendingFileNo,
  primaryLocation,
  yardIsHo,
  isExPostFactoOverride,
  revisedFromLeave,
}: {
  leave: LeaveRequest;
  employee: Employee | null;
  employeeLabel: string;
  copyToList: string[];
  balanceAfter: number | null;
  setOffDaysAfter?: number | null;
  prefixSuffixNil: boolean;
  fileNo?: string | null;
  usingDefaultCopyTo?: boolean;
  pendingFileNo?: boolean;
  primaryLocation?: string | null;
  yardIsHo?: boolean;
  /** When set (Approve dialog), overrides leave.isExPostFacto for live preview. */
  isExPostFactoOverride?: boolean | null;
  /** Original sanctioned leave when this application is an extension/curtailment revision. */
  revisedFromLeave?: LeaveRequest | null;
}) {
  const empName = employee ? employeeDisplayName(employee) : employeeLabel;
  const leaveTypeLabel = LEAVE_TYPE_LABELS[leave.leaveType] ?? leave.leaveType;
  const isExPostFacto =
    isExPostFactoOverride != null ? Boolean(isExPostFactoOverride) : Boolean(leave.isExPostFacto);
  const location =
    primaryLocation?.trim() ||
    employee?.locationPosted?.trim() ||
    null;
  const shortOrderTypes = new Set(["CL", "RH", "SPL_H"]);
  const applicationDated =
    (leave.appliedAt && /^\d{4}-\d{2}-\d{2}/.test(leave.appliedAt) ? leave.appliedAt.slice(0, 10) : "") ||
    "________";
  const orderDateNote =
    leave.orderDate && /^\d{4}-\d{2}-\d{2}/.test(leave.orderDate)
      ? formatLeaveOrderDateDisplay(leave.orderDate)
      : null;
  const revisionReadLines =
    revisedFromLeave != null
      ? buildSanctionRevisionHistoryLines({
          gender: employee?.gender,
          maritalStatus: employee?.maritalStatus,
          empName,
          designation: employee?.designation,
          primaryLocation: location,
          section: employee?.section,
          yardIsHo: Boolean(yardIsHo),
          leaveTypeLabel,
          originalApplicationDated:
            revisedFromLeave.appliedAt && /^\d{4}-\d{2}-\d{2}/.test(revisedFromLeave.appliedAt)
              ? revisedFromLeave.appliedAt.slice(0, 10)
              : revisedFromLeave.fromDate,
          originalFromDate: revisedFromLeave.fromDate,
          originalToDate: revisedFromLeave.toDate,
          originalFileNo: revisedFromLeave.fileNo,
          originalOrderDate: revisedFromLeave.orderDate ?? null,
          revisedApplicationDated: applicationDated === "________" ? leave.fromDate : applicationDated,
          revisedFromDate: leave.fromDate,
          revisedToDate: leave.toDate,
        })
      : null;

  return (
    <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-2">
      <div className="font-medium">Sanction order preview</div>
      {fileNo ? (
        <p className="text-muted-foreground">
          File No. <span className="text-foreground font-medium">{fileNo}</span>
        </p>
      ) : null}
      {orderDateNote ? (
        <p className="text-muted-foreground">
          Order date: <span className="text-foreground font-medium">{orderDateNote}</span>
        </p>
      ) : null}
      {revisionReadLines ? (
        <div className="space-y-1 text-muted-foreground">
          {revisionReadLines.map((line, idx) => (
            <p key={`${idx}-${line.slice(0, 40)}`} className={idx > 0 ? "pl-3" : undefined}>
              {line}
            </p>
          ))}
        </div>
      ) : (
        <p className="text-muted-foreground">
          {buildSanctionReadLine({
            gender: employee?.gender,
            maritalStatus: employee?.maritalStatus,
            empName,
            designation: employee?.designation,
            primaryLocation: location,
            section: employee?.section,
            yardIsHo: Boolean(yardIsHo),
            applicationDated,
          })}
        </p>
      )}
      {shortOrderTypes.has(leave.leaveType) ? (
        <p className="text-muted-foreground">
          {isExPostFacto ? "Ex-post facto sanction" : "Sanction"} for {leaveTypeLabel} —{" "}
          <span className="text-foreground font-medium">{Number(leave.debitDays ?? 0)} day(s)</span>{" "}
          {formatSanctionLeaveDatesPhrase(leave.fromDate, leave.toDate)}.
        </p>
      ) : (
        <>
          <p className="text-muted-foreground">
            {buildSanctionGrantParagraph({
              gender: employee?.gender,
              maritalStatus: employee?.maritalStatus,
              empName,
              designation: employee?.designation,
              primaryLocation: location,
              leaveTypeLabel,
              leaveType: leave.leaveType,
              debitDays: Number(leave.debitDays ?? 0),
              fromDate: leave.fromDate,
              toDate: leave.toDate,
              isExPostFacto,
              leaveHq: leave.leaveHq,
              prefixDays: leave.prefixDays,
              suffixDays: leave.suffixDays,
              prefixFromDate: leave.prefixFromDate,
              suffixToDate: leave.suffixToDate,
              prefixSuffixDisallowed: prefixSuffixNil,
              ltcProposed: leave.ltcProposed,
              ltcBlockYear: leave.ltcBlockYear,
              ltcLeaveEncashment: leave.ltcLeaveEncashment,
              encashmentDays: leave.encashmentDays,
            })}
          </p>
          <p className="text-muted-foreground">
            {buildSanctionContinuationParagraph({
              gender: employee?.gender,
              maritalStatus: employee?.maritalStatus,
              empName,
              designation: employee?.designation,
            })}
          </p>
          <p className="text-muted-foreground">
            {buildSanctionBalanceCertificateParagraph({
              leaveTypeLabel,
              leaveType: leave.leaveType,
              balanceAfter: balanceAfter ?? 0,
              setOffDaysAfter,
              toDate: leave.toDate,
            })}
            {pendingFileNo || balanceAfter == null ? (
              <span className="block text-xs mt-1">Balance shown after debit when available.</span>
            ) : null}
          </p>
        </>
      )}
      <div>
        <div className="font-medium text-foreground">To,</div>
        <p className="mt-1 text-muted-foreground">
          {`${employeeMrHonorific(employee?.gender, employee?.maritalStatus)} ${empName}`.replace(/\s+/g, " ").trim()}
        </p>
      </div>
      <div>
        <div className="font-medium text-foreground">Copy To,</div>
        <ol className="mt-1 list-decimal list-inside text-muted-foreground">
          {copyToList.map((item, i) => (
            <li key={`sanction-copy-preview-${i}`}>{item}</li>
          ))}
        </ol>
        {usingDefaultCopyTo ? (
          <p className="mt-1 text-xs text-muted-foreground">Default copy-to list (no custom rows saved).</p>
        ) : null}
      </div>
      {pendingFileNo ? (
        <p className="text-xs text-muted-foreground">File number is assigned when the order PDF is generated.</p>
      ) : null}
    </div>
  );
}


/** Restricted Holidays to choose from, plus the date already on the leave being revised or edited (it may have passed). */
function RestrictedHolidaySelect({
  value,
  onChange,
  holidays,
  loadFailed,
  listFrom,
  existingDate,
}: {
  value: string;
  onChange: (date: string) => void;
  holidays: HolidayRow[] | undefined;
  loadFailed: boolean;
  /** First date covered when past holidays are included; omit when the list starts today. */
  listFrom?: string | null;
  existingDate?: string | null;
}) {
  const rows = holidays ?? [];
  const showExisting = Boolean(existingDate) && !rows.some((h) => h.date === existingDate);
  return (
    <div className="space-y-1">
      <Label>Restricted holiday date</Label>
      <Select value={value || "__none__"} onValueChange={(v) => onChange(v === "__none__" ? "" : v)}>
        <SelectTrigger>
          <SelectValue placeholder="Select Restricted Holiday date from holiday list" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__none__">Select date…</SelectItem>
          {showExisting ? <SelectItem value={existingDate!}>{existingDate} — current date on this leave</SelectItem> : null}
          {rows.map((h) => (
            <SelectItem key={h.id} value={h.date}>
              {h.date} — {h.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {loadFailed ? (
        <p className="text-xs text-destructive">Could not load Restricted Holidays. Close the form and try again.</p>
      ) : holidays?.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          {listFrom
            ? `No Restricted Holidays from ${formatLeaveOrderDateDisplay(listFrom)} onward in the Holiday Master.`
            : "No upcoming Restricted Holidays in the Holiday Master."}
        </p>
      ) : null}
    </div>
  );
}

function calculateClientDebitDays(leaveType: string, fromDate: string, toDate: string, halfDay?: string): number {
  const days = inclusiveCalendarDays(fromDate, toDate);
  const upper = leaveType.trim().toUpperCase();
  if (days <= 0) return 0;
  if (upper === "COMMUTED") return days * 2;
  if (upper === "CL" && halfDay && days === 1) return 0.5;
  return days;
}

function supportingDocNameFromUrl(url: string | null | undefined): string {
  const u = String(url ?? "").trim();
  if (!u) return "";
  try {
    const key = new URL(u, "http://local").searchParams.get("key");
    if (key) return key.split("/").pop() || "Supporting document.pdf";
  } catch {
    /* ignore */
  }
  return "Supporting document.pdf";
}

async function uploadLeaveSupportingPdf(
  file: File,
  leaveType: string,
): Promise<{ url: string; fileName: string }> {
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Supporting document must be <= 5MB.");
  }
  if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("Only PDF documents are allowed.");
  }
  const form = new FormData();
  form.append("file", file);
  form.append("leaveType", leaveType.trim().toUpperCase() || "EL");
  const res = await fetch("/api/hr/leaves/supporting-document-upload", {
    method: "POST",
    body: form,
    credentials: "include",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  const data = (await res.json()) as { url?: string };
  if (!data.url) throw new Error("Upload succeeded but no URL returned.");
  return { url: data.url, fileName: file.name };
}

function inclusiveCalendarDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = String(fromIso).slice(0, 10).split("-").map((x) => Number(x));
  const [ty, tm, td] = String(toIso).slice(0, 10).split("-").map((x) => Number(x));
  if (![fy, fm, fd, ty, tm, td].every((n) => Number.isFinite(n))) return 0;
  const d0 = Date.UTC(fy, fm - 1, fd);
  const d1 = Date.UTC(ty, tm - 1, td);
  if (d1 < d0) return 0;
  return Math.round((d1 - d0) / 86400000) + 1;
}

export default function LeaveRequests() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const roles = user?.roles?.map((r) => r.tier) ?? [];
  const canVerify = roles.includes("DV") || roles.includes("ADMIN");
  const canApprove = roles.includes("DA") || roles.includes("ADMIN");
  const canSubmitNew = roles.includes("DO") || roles.includes("ADMIN");
  const canSeeAllLeaves = roles.includes("ADMIN");
  const canSeeTeamLeaves = roles.includes("DV") || roles.includes("DA") || roles.includes("ADMIN");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [mineOnly, setMineOnly] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [newEmployeeId, setNewEmployeeId] = useState("");
  const [newLeaveType, setNewLeaveType] = useState("EL");
  const [newApplicationDate, setNewApplicationDate] = useState(() => localCalendarYmd());
  const [newFrom, setNewFrom] = useState("");
  const [newTo, setNewTo] = useState("");
  const [newReason, setNewReason] = useState("");
  const [newDocUrl, setNewDocUrl] = useState("");
  const [newDocFileName, setNewDocFileName] = useState<string>("");
  const [newDocUploading, setNewDocUploading] = useState(false);
  const [newRetrospective, setNewRetrospective] = useState(false);
  const [newHalfDay, setNewHalfDay] = useState("");
  const [newAddress, setNewAddress] = useState("");
  const [newLtc, setNewLtc] = useState(false);
  const [newLtcBlockYear, setNewLtcBlockYear] = useState("");
  const [newLtcLeaveEncashment, setNewLtcLeaveEncashment] = useState(false);
  const [newEncashFrom, setNewEncashFrom] = useState("");
  const [newEncashTo, setNewEncashTo] = useState("");
  const [newLtcFormUrl, setNewLtcFormUrl] = useState("");
  const [newLtcFormName, setNewLtcFormName] = useState("");
  const [ltcFormUploading, setLtcFormUploading] = useState(false);
  const [ltcFormError, setLtcFormError] = useState<string | null>(null);
  const [newRefundI, setNewRefundI] = useState("Not Applicable");
  const [newRefundIi, setNewRefundIi] = useState("Not Applicable");
  const [newLeaveHq, setNewLeaveHq] = useState("");
  const [newDutyDate, setNewDutyDate] = useState("");
  const [newExPostFacto, setNewExPostFacto] = useState(false);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectCode, setRejectCode] = useState<string>(REJECTION_REASON_CODES[0]);
  const [rejectRemarks, setRejectRemarks] = useState("");
  const [returnLeaveId, setReturnLeaveId] = useState<string | null>(null);
  const [returnRemarks, setReturnRemarks] = useState("");
  const [cancelLeaveId, setCancelLeaveId] = useState<string | null>(null);
  const [cancelLeaveStatus, setCancelLeaveStatus] = useState<string>("");
  const [cancelReason, setCancelReason] = useState("");
  const [verifyLeaveId, setVerifyLeaveId] = useState<string | null>(null);
  const [verifyRemarks, setVerifyRemarks] = useState("");
  const [verifyCopyToRows, setVerifyCopyToRows] = useState<string[]>([""]);
  const [verifySubstituteId, setVerifySubstituteId] = useState("");
  const [verifyExPostFacto, setVerifyExPostFacto] = useState(false);
  const [verifyDocUrl, setVerifyDocUrl] = useState("");
  const [verifyDocFileName, setVerifyDocFileName] = useState("");
  const [verifyDocUploading, setVerifyDocUploading] = useState(false);
  const [approveLeaveId, setApproveLeaveId] = useState<string | null>(null);
  const [approvePrefixSuffixNil, setApprovePrefixSuffixNil] = useState(false);
  const [approveCopyToRows, setApproveCopyToRows] = useState<string[]>([]);
  const [approveSubstituteId, setApproveSubstituteId] = useState("");
  const [approveExPostFacto, setApproveExPostFacto] = useState(false);
  const [approveDocUrl, setApproveDocUrl] = useState("");
  const [approveDocFileName, setApproveDocFileName] = useState("");
  const [approveDocUploading, setApproveDocUploading] = useState(false);
  const [previewOrderLeaveId, setPreviewOrderLeaveId] = useState<string | null>(null);
  const [editLeaveId, setEditLeaveId] = useState<string | null>(null);
  const [editLeaveType, setEditLeaveType] = useState("EL");
  const [editFrom, setEditFrom] = useState("");
  const [editTo, setEditTo] = useState("");
  const [editReason, setEditReason] = useState("");
  const [rejoinLeaveId, setRejoinLeaveId] = useState<string | null>(null);
  const [rejoinDate, setRejoinDate] = useState("");
  const [rejoinFitnessUrl, setRejoinFitnessUrl] = useState("");
  const [rejoinScanUrl, setRejoinScanUrl] = useState("");
  const [rejoinUploading, setRejoinUploading] = useState(false);
  const [newRevisedFromId, setNewRevisedFromId] = useState("");
  const [newPayLevel, setNewPayLevel] = useState("");
  const [newPayRs, setNewPayRs] = useState("");

  const listUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (pendingOnly) params.set("pendingMyAction", "1");
    if (mineOnly) params.set("mine", "1");
    const q = params.toString();
    return q ? `/api/hr/leaves?${q}` : "/api/hr/leaves";
  }, [pendingOnly, mineOnly]);
  const { data: list, isLoading, isError } = useQuery<LeaveRequest[]>({
    queryKey: [listUrl],
  });
  const { data: employees = [] } = useQuery<Employee[]>({
    queryKey: ["/api/hr/employees"],
  });
  const { yards, getYardName } = useYardLabels();
  const yardById = useMemo(
    () => Object.fromEntries(yards.map((y) => [y.id, y as YardRow])),
    [yards],
  );
  const { data: balances = [] } = useQuery<LeaveBalanceRow[]>({
    queryKey: ["/api/hr/leave-balances"],
  });
  const isAdmin = roles.includes("ADMIN");
  const effectiveEmployeeId = isAdmin ? newEmployeeId : user?.employeeId ?? "";
  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === effectiveEmployeeId) ?? null,
    [employees, effectiveEmployeeId],
  );
  const selectedYard = selectedEmployee?.yardId ? yardById[selectedEmployee.yardId] : undefined;
  const selectedIsHo = isHeadOfficeYard(selectedYard);

  useEffect(() => {
    if (!selectedEmployee) {
      setNewPayLevel("");
      setNewPayRs("");
      return;
    }
    setNewPayLevel(
      selectedEmployee.payLevel != null && Number.isFinite(Number(selectedEmployee.payLevel))
        ? String(selectedEmployee.payLevel)
        : "",
    );
    setNewPayRs(
      selectedEmployee.basicPayInr != null && Number.isFinite(Number(selectedEmployee.basicPayInr))
        ? String(selectedEmployee.basicPayInr)
        : "",
    );
  }, [selectedEmployee?.id, selectedEmployee?.payLevel, selectedEmployee?.basicPayInr]);

  const { data: prefixSuffixPreview } = useQuery<PrefixSuffixPreview | null>({
    queryKey: ["/api/hr/leaves/prefix-suffix-preview", newFrom, newTo, selectedYard?.type ?? ""],
    queryFn: () =>
      newFrom && newTo
        ? fetchApiGet<PrefixSuffixPreview>(
            `/api/hr/leaves/prefix-suffix-preview?fromDate=${encodeURIComponent(newFrom)}&toDate=${encodeURIComponent(newTo)}&locationType=${encodeURIComponent(selectedYard?.type ?? "")}`,
          )
        : Promise.resolve(null),
    enabled: newOpen && !!newFrom && !!newTo,
  });
  const employeeLabelById = Object.fromEntries(
    employees.map((e) => [e.id, formatEmployeeSelectLabel(e)]),
  );

  const verifyLeave = useMemo(
    () => (verifyLeaveId ? (list ?? []).find((r) => r.id === verifyLeaveId) ?? null : null),
    [verifyLeaveId, list],
  );
  const approveLeave = useMemo(
    () => (approveLeaveId ? (list ?? []).find((r) => r.id === approveLeaveId) ?? null : null),
    [approveLeaveId, list],
  );
  const substituteFrom = verifyLeave?.fromDate ?? approveLeave?.fromDate ?? newFrom;
  const substituteTo = verifyLeave?.toDate ?? approveLeave?.toDate ?? newTo;
  const { data: substitutes = [] } = useQuery<{ id: string; empId?: string | null; firstName: string; surname: string }[]>({
    queryKey: ["/api/hr/leaves/available-substitutes", substituteFrom, substituteTo],
    queryFn: () =>
      substituteFrom && substituteTo
        ? fetch(
            `/api/hr/leaves/available-substitutes?fromDate=${encodeURIComponent(substituteFrom)}&toDate=${encodeURIComponent(substituteTo)}`,
          ).then((r) => r.json())
        : Promise.resolve([]),
    enabled:
      !!substituteFrom &&
      !!substituteTo &&
      (newOpen || verifyLeaveId != null || approveLeaveId != null),
  });
  const approveEmployee = useMemo(
    () => (approveLeave ? employees.find((e) => e.id === approveLeave.employeeId) ?? null : null),
    [approveLeave, employees],
  );
  const approvePreviewCopyTo = useMemo(() => {
    const trimmed = approveCopyToRows.map((x) => x.trim()).filter(Boolean);
    const yard = approveEmployee?.yardId ? yardById[approveEmployee.yardId] : undefined;
    const loc = yard?.name ?? yard?.code ?? null;
    const yardKind = yardKindOf(yard);
    const yardIsHo = isHeadOfficeYard(yard);
    const subEmp = approveSubstituteId
      ? employees.find((e) => e.id === approveSubstituteId) ?? null
      : null;
    const substitute = substituteCopyOpts(subEmp, yardById);
    const people = [
      ...(approveEmployee
        ? [
            {
              name: employeeDisplayName(approveEmployee),
              gender: approveEmployee.gender,
              maritalStatus: approveEmployee.maritalStatus,
            },
          ]
        : []),
      ...(substitute
        ? [{ name: substitute.name, gender: substitute.gender, maritalStatus: substitute.maritalStatus }]
        : []),
    ];
    if (trimmed.length > 0) return sanitizeCopyToRows(trimmed, approveEmployee, loc, people);
    return ensureSanctionCopyToTrailers(
      applySalutationsToCopyToLines(
        buildDefaultCopyToRows(approveEmployee, loc, { yardKind, yardIsHo, substitute }),
        people,
      ),
    );
  }, [approveCopyToRows, approveEmployee, approveSubstituteId, yardById, employees]);
  const approvePreviewBalanceAfter = useMemo(() => {
    if (!approveLeave) return null;
    const revisedFrom = approveLeave.revisedFromLeaveId
      ? (list ?? []).find((r) => r.id === approveLeave.revisedFromLeaveId) ?? null
      : null;
    return leaveBalanceAfterDebit(approveLeave, balances, false, revisedFrom);
  }, [approveLeave, balances, list]);
  const previewOrderLeave = useMemo(
    () => (previewOrderLeaveId ? (list ?? []).find((r) => r.id === previewOrderLeaveId) ?? null : null),
    [previewOrderLeaveId, list],
  );
  const previewOrderEmployee = useMemo(
    () => (previewOrderLeave ? employees.find((e) => e.id === previewOrderLeave.employeeId) ?? null : null),
    [previewOrderLeave, employees],
  );
  const previewOrderCopyTo = useMemo(() => {
    if (!previewOrderLeave) return { list: [] as string[], usingDefault: false };
    const yard = previewOrderEmployee?.yardId ? yardById[previewOrderEmployee.yardId] : undefined;
    const loc = yard?.name ?? yard?.code ?? null;
    const yardKind = yardKindOf(yard);
    const yardIsHo = isHeadOfficeYard(yard);
    const subEmp = previewOrderLeave.substituteEmployeeId
      ? employees.find((e) => e.id === previewOrderLeave.substituteEmployeeId) ?? null
      : null;
    return resolveCopyToList(previewOrderLeave, previewOrderEmployee, loc, {
      yardKind,
      yardIsHo,
      substitute: substituteCopyOpts(subEmp, yardById),
    });
  }, [previewOrderLeave, previewOrderEmployee, yardById, employees]);
  const previewOrderBalanceAfter = useMemo(
    () => (previewOrderLeave ? leaveBalanceAfterDebit(previewOrderLeave, balances, true) : null),
    [previewOrderLeave, balances],
  );

  const leaveTypesForEmployee = useMemo((): string[] => {
    return [...ALL_LEAVE_TYPES];
  }, []);

  const selectedBalance = useMemo((): LeaveBalanceRow | null => {
    const empId = effectiveEmployeeId.trim();
    const lt = newLeaveType.trim().toUpperCase();
    const balType = lt === "COMMUTED" ? "HPL" : lt;
    if (!empId || !balType) return null;
    return balances.find((b) => b.employeeId === empId && String(b.leaveType).trim().toUpperCase() === balType) ?? null;
  }, [balances, effectiveEmployeeId, newLeaveType]);

  const rhYear = newFrom ? Number(String(newFrom).slice(0, 4)) : new Date().getFullYear();
  const leaveToYear = newTo ? Number(String(newTo).slice(0, 4)) : rhYear;
  const { data: holidaysForRh = [] } = useQuery<HolidayRow[]>({
    queryKey: ["/api/hr/holidays", rhYear],
    queryFn: () => fetch(`/api/hr/holidays?year=${rhYear}`).then((r) => r.json()),
    enabled: newOpen,
  });
  const { data: holidaysForToYear = [] } = useQuery<HolidayRow[]>({
    queryKey: ["/api/hr/holidays", leaveToYear],
    queryFn: () => fetch(`/api/hr/holidays?year=${leaveToYear}`).then((r) => r.json()),
    enabled: newOpen && leaveToYear !== rhYear,
  });
  // Restricted Holidays from 1 January of last year, across every later year in the Holiday Master.
  // Forms list today onward; a late entry (ex-post facto / retrospective) on the new form lists them all.
  const isRhApplication = newLeaveType.trim().toUpperCase() === "RH";
  const todayYmd = localCalendarYmd();
  const rhFromYmd = `${Number(todayYmd.slice(0, 4)) - 1}-01-01`;
  const rhIncludePast = newExPostFacto || (isAdmin && newRetrospective);
  const { data: allRestrictedHolidays, isError: restrictedHolidaysError } = useQuery<HolidayRow[]>({
    queryKey: ["/api/hr/holidays", "restricted-from", rhFromYmd],
    queryFn: () => fetchApiGet<HolidayRow[]>(`/api/hr/holidays?category=Restricted&from=${rhFromYmd}`),
    enabled: (newOpen && isRhApplication) || (editLeaveId != null && editLeaveType === "RH"),
    staleTime: 0,
  });
  const upcomingRestrictedHolidays = useMemo(
    () => allRestrictedHolidays?.filter((h) => h.date >= todayYmd),
    [allRestrictedHolidays, todayYmd],
  );
  const newFormRestrictedHolidays = rhIncludePast ? allRestrictedHolidays : upcomingRestrictedHolidays;
  const revisedLeave = newRevisedFromId ? (list ?? []).find((l) => l.id === newRevisedFromId) : undefined;
  const revisedRhDate = revisedLeave?.leaveType === "RH" ? revisedLeave.fromDate : null;
  const selectedRhIsListed =
    newFrom === revisedRhDate || (newFormRestrictedHolidays ?? []).some((h) => h.date === newFrom);
  // Drop a date that is not in the list (other leave type, earlier form, or late entry unticked);
  // it would be submitted without being visible.
  useEffect(() => {
    if (!newOpen || !isRhApplication || !newFormRestrictedHolidays) return;
    if ((newFrom || newTo) && (!selectedRhIsListed || newTo !== newFrom)) {
      setNewFrom("");
      setNewTo("");
    }
  }, [newOpen, isRhApplication, newFormRestrictedHolidays, selectedRhIsListed, newFrom, newTo]);
  const publicHolidaysInPeriod = useMemo(() => {
    if (!newFrom || !newTo || newFrom > newTo) return [] as HolidayRow[];
    const all = leaveToYear === rhYear ? holidaysForRh : [...holidaysForRh, ...holidaysForToYear];
    return all
      .filter((h) => h.category === "Public" && h.date >= newFrom && h.date <= newTo)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [holidaysForRh, holidaysForToYear, leaveToYear, newFrom, newTo, rhYear]);
  const blocksSolePublicHoliday =
    publicHolidaysInPeriod.length > 0 && isSingleDayLeavePeriod(newFrom, newTo);

  const editFromYear = editFrom ? Number(String(editFrom).slice(0, 4)) : new Date().getFullYear();
  const editToYear = editTo ? Number(String(editTo).slice(0, 4)) : editFromYear;
  const { data: holidaysEditFrom = [] } = useQuery<HolidayRow[]>({
    queryKey: ["/api/hr/holidays", editFromYear],
    queryFn: () => fetch(`/api/hr/holidays?year=${editFromYear}`).then((r) => r.json()),
    enabled: editLeaveId != null && !!editFrom,
  });
  const { data: holidaysEditTo = [] } = useQuery<HolidayRow[]>({
    queryKey: ["/api/hr/holidays", editToYear],
    queryFn: () => fetch(`/api/hr/holidays?year=${editToYear}`).then((r) => r.json()),
    enabled: editLeaveId != null && !!editTo && editToYear !== editFromYear,
  });
  const editPublicHolidaysInPeriod = useMemo(() => {
    if (!editFrom || !editTo || editFrom > editTo) return [] as HolidayRow[];
    const all = editToYear === editFromYear ? holidaysEditFrom : [...holidaysEditFrom, ...holidaysEditTo];
    return all
      .filter((h) => h.category === "Public" && h.date >= editFrom && h.date <= editTo)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [editFrom, editTo, editFromYear, editToYear, holidaysEditFrom, holidaysEditTo]);
  const editBlocksSolePublicHoliday =
    editPublicHolidaysInPeriod.length > 0 && isSingleDayLeavePeriod(editFrom, editTo);

  const requestedDays = useMemo(() => {
    if (!newFrom || !newTo) return 0;
    return inclusiveCalendarDays(newFrom, newTo);
  }, [newFrom, newTo]);
  const estimatedDebitDays = useMemo(
    () => calculateClientDebitDays(newLeaveType, newFrom, newTo, newHalfDay || undefined),
    [newLeaveType, newFrom, newTo, newHalfDay],
  );

  useEffect(() => {
    if (!newOpen) return;
    if (isAdmin && !newEmployeeId && employees.length > 0) {
      setNewEmployeeId(employees[0]!.id);
    }
  }, [newOpen, isAdmin, newEmployeeId, employees]);

  useEffect(() => {
    if (!newOpen) return;
    const lt = newLeaveType.trim().toUpperCase();
    if (!lt || !leaveTypesForEmployee.includes(lt)) {
      setNewLeaveType(leaveTypesForEmployee[0] ?? "EL");
    }
  }, [newOpen, leaveTypesForEmployee, newLeaveType]);

  const createMutation = useMutation({
    mutationFn: async (body: Record<string, unknown>) => {
      const res = await fetch("/api/hr/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leaves"] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("/api/hr/leaves") });
      queryClient.invalidateQueries({ queryKey: ["/api/hr/employees"] });
      toast({
        title: "Leave submitted",
        description:
          newLtc && newLtcLeaveEncashment
            ? `Request is Pending for DV verification. ${LTC_HARD_COPY_MESSAGE}`
            : "Request is Pending for DV verification.",
      });
      setNewOpen(false);
      setNewReason("");
      setNewDocUrl("");
      setNewRetrospective(false);
      setNewHalfDay("");
      setNewAddress("");
      setNewLtc(false);
      setNewLtcBlockYear("");
      setNewLtcLeaveEncashment(false);
      setNewEncashFrom("");
      setNewEncashTo("");
      setNewLtcFormUrl("");
      setNewLtcFormName("");
      setLtcFormError(null);
      setNewRefundI("Not Applicable");
      setNewRefundIi("Not Applicable");
      setNewLeaveHq("");
      setNewDutyDate("");
      setNewExPostFacto(false);
      setNewDocUrl("");
      setNewDocFileName("");
      setNewDocUploading(false);
      setNewRevisedFromId("");
      setNewPayLevel("");
      setNewPayRs("");
      setNewApplicationDate(localCalendarYmd());
    },
    onError: (e: Error) => toast({ title: "Create failed", description: e.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: async (vars: { id: string; body: Record<string, unknown> }) => {
      const res = await fetch(`/api/hr/leaves/${vars.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(vars.body),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leaves"] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("/api/hr/leaves") });
      toast({ title: "Leave updated", description: "Pending leave request saved." });
      setEditLeaveId(null);
    },
    onError: (e: Error) => toast({ title: "Update failed", description: e.message, variant: "destructive" }),
  });

  const statusMutation = useMutation({
    mutationFn: async (vars: { id: string; status: string } & Record<string, unknown>) => {
      const { id, ...body } = vars;
      const res = await fetch(`/api/hr/leaves/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leaves"] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("/api/hr/leaves") });
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leave-balances"] });
      const cancelledApproved =
        vars.status === "Cancelled" && String(vars.cancelReason ?? "").trim() !== "";
      toast({
        title: cancelledApproved ? "Leave cancelled" : "Status updated",
        description: cancelledApproved
          ? "Leave cancelled. Balance restored where applicable; cancellation order will be available under Actions."
          : `Leave request set to ${vars.status}.`,
      });
      setRejectId(null);
      setRejectRemarks("");
      setReturnLeaveId(null);
      setReturnRemarks("");
      setCancelLeaveId(null);
      setCancelLeaveStatus("");
      setCancelReason("");
      setVerifyLeaveId(null);
      setVerifyRemarks("");
      setVerifyCopyToRows([""]);
      setVerifySubstituteId("");
      setVerifyExPostFacto(false);
      setVerifyDocUrl("");
      setVerifyDocFileName("");
      setVerifyDocUploading(false);
      setApproveLeaveId(null);
      setApprovePrefixSuffixNil(false);
      setApproveCopyToRows([]);
      setApproveSubstituteId("");
      setApproveExPostFacto(false);
      setApproveDocUrl("");
      setApproveDocFileName("");
      setApproveDocUploading(false);
    },
    onError: (e: Error) => {
      toast({ title: "Update failed", description: e.message, variant: "destructive" });
    },
  });

  const rejoinMutation = useMutation({
    mutationFn: async (vars: {
      id: string;
      rejoiningDate: string;
      fitnessCertUrl?: string | null;
      joiningReportScanUrl?: string | null;
    }) => {
      const res = await fetch(`/api/hr/leaves/${vars.id}/rejoin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rejoiningDate: vars.rejoiningDate,
          fitnessCertUrl: vars.fitnessCertUrl || null,
          joiningReportScanUrl: vars.joiningReportScanUrl || null,
        }),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leaves"] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("/api/hr/leaves") });
      toast({ title: "Rejoining recorded", description: "Joining Report PDF is ready to download, sign, and submit offline." });
      setRejoinLeaveId(null);
      setRejoinDate("");
      setRejoinFitnessUrl("");
      setRejoinScanUrl("");
      window.open(`/api/hr/leaves/${vars.id}/joining-report`, "_blank");
    },
    onError: (e: Error) => toast({ title: "Rejoin failed", description: e.message, variant: "destructive" }),
  });

  const joiningAckMutation = useMutation({
    mutationFn: async (vars: { id: string; remarks?: string }) => {
      const res = await fetch(`/api/hr/leaves/${vars.id}/joining-report-ack`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remarks: vars.remarks ?? null }),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leaves"] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith("/api/hr/leaves") });
      toast({ title: "Joining report acknowledged", description: "Hard copy / scan receipt recorded." });
    },
    onError: (e: Error) => toast({ title: "Acknowledgment failed", description: e.message, variant: "destructive" }),
  });

  const showActions = canVerify || canApprove;
  const canCancel = roles.includes("DO") || roles.includes("ADMIN");
  /** DA/Admin may cancel Verified or Approved leave (Approved restores balance + cancellation order). */
  const canCancelApproved = roles.includes("DA") || roles.includes("ADMIN");

  const columns = useMemo((): ReportTableColumn[] => {
    const base: ReportTableColumn[] = [
      { key: "employeeLabel", header: "Employee" },
      { key: "leaveType", header: "Leave type" },
      { key: "fromDate", header: "From" },
      { key: "toDate", header: "To" },
      { key: "_reason", header: "Reason / attachment", sortField: "reason" },
      { key: "_statusBlock", header: "Status", sortField: "status" },
    ];
    if (
      showActions ||
      (list ?? []).some(
        (r) =>
          r.status === "Approved" ||
          r.status === "Pending" ||
          r.status === "Verified" ||
          r.status === "Rejected" ||
          r.status === "Cancelled",
      )
    ) {
      base.push({ key: "_actions", header: "Actions" });
    }
    return base;
  }, [showActions, list]);

  const sourceRows = useMemo((): Record<string, unknown>[] => {
    return (list ?? []).map((r) => {
      const leaveTypeLabel = LEAVE_TYPE_LABELS[String(r.leaveType).trim().toUpperCase()] ?? r.leaveType;
      const storedDebit = Number(r.debitDays ?? 0);
      const effectiveDebit =
        storedDebit > 0
          ? storedDebit
          : calculateClientDebitDays(r.leaveType, r.fromDate, r.toDate, r.halfDay ?? undefined);
      return {
      id: r.id,
      employeeLabel: employeeLabelById[r.employeeId] ?? r.employeeId,
      leaveType: leaveTypeLabel,
      fromDate: r.fromDate,
      toDate: r.toDate,
      reason: r.reason ?? "",
      _reason: (
        <div className="flex flex-col gap-0.5 text-xs min-w-[180px] max-w-[260px] whitespace-normal break-words">
          {r.reason ? <span className="whitespace-normal break-words">{r.reason}</span> : <span className="text-muted-foreground">—</span>}
          {r.supportingDocumentUrl ? (
            <a
              className="text-primary underline truncate max-w-[220px]"
              href={r.supportingDocumentUrl}
              target="_blank"
              rel="noreferrer"
            >
              Attachment
            </a>
          ) : null}
        </div>
      ),
      status: r.status,
      rejectionSnippet:
        r.status === "Rejected" && r.rejectionRemarks
          ? `${r.rejectionReasonCode ?? ""}: ${r.rejectionRemarks}`
          : "",
      dvReturnSnippet: r.dvReturnRemarks ? `DV return: ${r.dvReturnRemarks}` : "",
      _statusBlock: (
        <div className="flex flex-col gap-1 min-w-[160px] max-w-[240px] whitespace-normal break-words">
          <Badge variant="secondary" className="w-fit">{r.status}</Badge>
          {r.isRetrospective ? <span className="text-xs text-muted-foreground">Retrospective</span> : null}
          {r.status === "Rejected" && r.rejectionRemarks && (
            <span className="text-xs text-muted-foreground whitespace-normal break-words" title={r.rejectionRemarks}>
              {r.rejectionReasonCode}: {r.rejectionRemarks}
            </span>
          )}
          {r.controllingOfficerRemarks && (
            <span className="text-xs text-muted-foreground whitespace-normal break-words" title={r.controllingOfficerRemarks}>
              DV remarks: {r.controllingOfficerRemarks}
            </span>
          )}
          {r.dvReturnRemarks && (
            <span className="text-xs text-muted-foreground whitespace-normal break-words" title={r.dvReturnRemarks}>
              DV return: {r.dvReturnRemarks}
            </span>
          )}
          {(Number(r.prefixDays ?? 0) > 0 || Number(r.suffixDays ?? 0) > 0 || effectiveDebit > 0) && (
            <span className="text-xs text-muted-foreground">
              Debit {effectiveDebit}d
              {Number(r.prefixDays ?? 0) > 0 ? ` | Prefix ${Number(r.prefixDays ?? 0)}d` : ""}
              {Number(r.suffixDays ?? 0) > 0 ? ` | Suffix ${Number(r.suffixDays ?? 0)}d` : ""}
              {r.prefixSuffixDisallowed ? " | Prefix/Suffix Nil" : ""}
            </span>
          )}
          {r.rejoiningDate ? (
            <span className="text-xs text-muted-foreground">
              Rejoined: {formatYmdToDisplay(r.rejoiningDate)}
              {r.joiningReportAckAt ? " · Joining report acknowledged" : ""}
            </span>
          ) : null}
          {r.createdAt ? (
            <span className="text-xs text-muted-foreground">Entered: {formatDisplayDateTime(r.createdAt)}</span>
          ) : null}
          {r.verifiedAt ? (
            <span className="text-xs text-muted-foreground">Verified: {formatDisplayDateTime(r.verifiedAt)}</span>
          ) : null}
          {r.approvedAt ? (
            <span className="text-xs text-muted-foreground">Approved: {formatDisplayDateTime(r.approvedAt)}</span>
          ) : null}
          {r.revisedFromLeaveId ? (
            <span className="text-xs text-muted-foreground">Revision of prior sanction</span>
          ) : null}
          {r.supersededByLeaveId ? (
            <span className="text-xs text-muted-foreground">Superseded by revision</span>
          ) : null}
          {r.status === "Cancelled" && r.cancelReason ? (
            <span className="text-xs text-muted-foreground whitespace-normal break-words" title={r.cancelReason}>
              Cancel: {r.cancelReason}
            </span>
          ) : null}
        </div>
      ),
      _actions:
        showActions ||
        r.status === "Approved" ||
        r.status === "Pending" ||
        r.status === "Verified" ||
        r.status === "Cancelled" ? (
        <div className="flex flex-wrap gap-1">
          {r.status !== "Cancelled" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => window.open(`/api/hr/leaves/${r.id}/application-form`, "_blank")}
            >
              <FileText className="h-3.5 w-3.5 mr-1" />
              Print form
            </Button>
          )}
          {r.status === "Cancelled" &&
            (r.cancellationOrderNo || r.cancellationOrderPdfUrl || r.fileNo) && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => window.open(`/api/hr/leaves/${r.id}/cancellation-order`, "_blank")}
              title={r.cancellationOrderNo ? `Order ${r.cancellationOrderNo}` : "Cancellation order"}
            >
              <FileText className="h-3.5 w-3.5 mr-1" />
              Cancellation order
            </Button>
          )}
          {r.encashmentStatus === "Approved" && r.encashmentProcessed && (
            <Button
              size="sm"
              variant="outline"
              className="border-emerald-600/40 text-emerald-700 dark:text-emerald-400"
              onClick={() => window.open(`/api/hr/leaves/${r.id}/ltc-encashment-order`, "_blank")}
              title={LTC_ENCASHMENT_ORDER_FILENAME}
            >
              <FileText className="h-3.5 w-3.5 mr-1" />
              {LTC_ENCASHMENT_ORDER_FILENAME}
            </Button>
          )}
          {showActions && canCancel && r.status === "Pending" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setEditLeaveId(r.id);
                setEditLeaveType(r.leaveType);
                setEditFrom(r.fromDate);
                setEditTo(r.toDate);
                setEditReason(r.reason ?? "");
              }}
              disabled={statusMutation.isPending || updateMutation.isPending}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Edit
            </Button>
          )}
          {showActions && canCancel && r.status === "Pending" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => statusMutation.mutate({ id: r.id, status: "Cancelled" })}
              disabled={statusMutation.isPending}
            >
              Cancel
            </Button>
          )}
          {canCancelApproved && (r.status === "Verified" || r.status === "Approved") && (
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                setCancelLeaveId(r.id);
                setCancelLeaveStatus(r.status);
                setCancelReason("");
              }}
              disabled={statusMutation.isPending}
            >
              Cancel leave
            </Button>
          )}
          {showActions && canVerify && r.status === "Pending" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setVerifyLeaveId(r.id);
                setVerifyRemarks(r.controllingOfficerRemarks ?? "");
                const existing = parseCopyToJson(r.copyToJson);
                setVerifyCopyToRows(existing.length > 0 ? existing : [""]);
                setVerifySubstituteId(r.substituteEmployeeId ?? "");
                setVerifyExPostFacto(Boolean(r.isExPostFacto));
                setVerifyDocUrl(r.supportingDocumentUrl ?? "");
                setVerifyDocFileName(supportingDocNameFromUrl(r.supportingDocumentUrl));
                setVerifyDocUploading(false);
              }}
              disabled={statusMutation.isPending}
            >
              <ShieldCheck className="h-3.5 w-3.5 mr-1" />
              Verify
            </Button>
          )}
          {showActions && canVerify && r.status === "Verified" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setReturnLeaveId(r.id);
                setReturnRemarks("");
              }}
              disabled={statusMutation.isPending}
            >
              <SendHorizontal className="h-3.5 w-3.5 mr-1" />
              Send back
            </Button>
          )}
          {showActions && canApprove && r.status === "Verified" && (
            <>
              <Button
                size="sm"
                variant="default"
                onClick={() => {
                  setApproveLeaveId(r.id);
                  setApprovePrefixSuffixNil(Boolean(r.prefixSuffixDisallowed));
                  setApproveExPostFacto(Boolean(r.isExPostFacto));
                  setApproveDocUrl(r.supportingDocumentUrl ?? "");
                  setApproveDocFileName(supportingDocNameFromUrl(r.supportingDocumentUrl));
                  setApproveDocUploading(false);
                  const emp = employees.find((e) => e.id === r.employeeId);
                  const existing = parseCopyToJson(r.copyToJson);
                  const yard = emp?.yardId ? yardById[emp.yardId] : undefined;
                  const loc = yard?.name ?? yard?.code ?? null;
                  const yardKind = yardKindOf(yard);
                  const yardIsHo = isHeadOfficeYard(yard);
                  const subId = r.substituteEmployeeId ?? "";
                  const subEmp = subId ? employees.find((e) => e.id === subId) ?? null : null;
                  const people = [
                    ...(emp
                      ? [
                          {
                            name: employeeDisplayName(emp),
                            gender: emp.gender,
                            maritalStatus: emp.maritalStatus,
                          },
                        ]
                      : []),
                    ...(subEmp
                      ? [
                          {
                            name: employeeDisplayName(subEmp),
                            gender: subEmp.gender,
                            maritalStatus: subEmp.maritalStatus,
                          },
                        ]
                      : []),
                  ];
                  const rows =
                    existing.length > 0
                      ? sanitizeCopyToRows(existing, emp, loc, people)
                      : ensureSanctionCopyToTrailers(
                          applySalutationsToCopyToLines(
                            buildDefaultCopyToRows(emp, loc, {
                              yardKind,
                              yardIsHo,
                              substitute: substituteCopyOpts(subEmp, yardById),
                            }),
                            people,
                          ),
                        );
                  setApproveCopyToRows(rows);
                  setApproveSubstituteId(subId);
                }}
                disabled={statusMutation.isPending}
              >
                <CheckCircle className="h-3.5 w-3.5 mr-1" />
                Approve
              </Button>
              <Button
                size="sm"
                variant="destructive"
                onClick={() => {
                  setRejectId(r.id);
                  setRejectCode(REJECTION_REASON_CODES[0]);
                  setRejectRemarks("");
                }}
                disabled={statusMutation.isPending}
              >
                <XCircle className="h-3.5 w-3.5 mr-1" />
                Reject
              </Button>
            </>
          )}
          {r.status === "Approved" && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPreviewOrderLeaveId(r.id)}
              >
                <FileText className="h-3.5 w-3.5 mr-1" />
                View order
              </Button>
              {!r.rejoiningDate && (canSubmitNew || roles.includes("ADMIN")) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setRejoinLeaveId(r.id);
                    setRejoinDate("");
                    setRejoinFitnessUrl("");
                    setRejoinScanUrl("");
                  }}
                  disabled={rejoinMutation.isPending}
                >
                  Report rejoining
                </Button>
              )}
              {r.rejoiningDate && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(`/api/hr/leaves/${r.id}/joining-report`, "_blank")}
                >
                  <Download className="h-3.5 w-3.5 mr-1" />
                  Joining report
                </Button>
              )}
              {r.rejoiningDate &&
                !r.joiningReportAckAt &&
                r.employeeId !== (user?.employeeId ?? "") &&
                (roles.includes("DV") || roles.includes("DA") || roles.includes("ADMIN")) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={joiningAckMutation.isPending}
                    onClick={() => joiningAckMutation.mutate({ id: r.id })}
                  >
                    Ack joining report
                  </Button>
                )}
              {canSubmitNew &&
                !r.supersededByLeaveId &&
                !(list ?? []).some(
                  (o) =>
                    o.revisedFromLeaveId === r.id &&
                    ["Pending", "Verified"].includes(String(o.status)),
                ) && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setNewEmployeeId(r.employeeId);
                    setNewLeaveType(r.leaveType);
                    setNewFrom(r.fromDate);
                    setNewTo(r.toDate);
                    setNewReason(r.reason ? `Revision of sanctioned leave: ${r.reason}` : "Revision of sanctioned leave");
                    setNewRevisedFromId(r.id);
                    setNewApplicationDate(localCalendarYmd());
                    setNewOpen(true);
                  }}
                >
                  Apply revision
                </Button>
              )}
            </>
          )}
        </div>
      ) : null,
    };
    });
  }, [list, employeeLabelById, employees, showActions, canVerify, canApprove, canCancel, canCancelApproved, canSubmitNew, roles, statusMutation.isPending, updateMutation.isPending, rejoinMutation.isPending, joiningAckMutation.isPending, yardById]);

  if (isError) {
    return (
      <AppShell breadcrumbs={[{ label: "HR", href: "/hr/employees" }, { label: "Leave requests" }]}>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">Failed to load leave requests.</span>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "HR", href: "/hr/employees" }, { label: "Leave requests (M-01)" }]}>
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Calendar className="h-5 w-5" />
                Leave requests (IOMS M-01)
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                Workflow: Pending (DO) → Verified (immediate Reporting Officer / DV) → Approved or Rejected (next /
                final approving officer / DA). Visibility follows Reporting Officer mapping — not role or location alone.
                DV may return Verified → Pending with remarks.
              </p>
            </div>
            {canSubmitNew && (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const employeeId = user?.employeeId ?? "";
                    if (!employeeId) return;
                    window.open(`/api/hr/leave-balance-statement?employeeIds=${encodeURIComponent(employeeId)}`, "_blank");
                  }}
                >
                  <Download className="h-4 w-4 mr-1" />
                  My balance statement
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setNewEmployeeId(user?.employeeId ?? "");
                    setNewRevisedFromId("");
                    setNewApplicationDate(localCalendarYmd());
                    setNewOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  New leave
                </Button>
              </div>
            )}
          </div>
            <div className="flex flex-wrap items-center gap-4 pt-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="leave-pending-me"
                checked={pendingOnly}
                onCheckedChange={(c) => {
                  const on = c === true;
                  setPendingOnly(on);
                  if (on) setMineOnly(false);
                }}
              />
              <Label htmlFor="leave-pending-me" className="text-sm font-normal cursor-pointer">
                Pending my action (reporting hierarchy queue)
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="leave-mine-only"
                checked={mineOnly}
                onCheckedChange={(c) => {
                  const on = c === true;
                  setMineOnly(on);
                  if (on) setPendingOnly(false);
                }}
                disabled={!canSeeTeamLeaves && !pendingOnly}
              />
              <Label htmlFor="leave-mine-only" className="text-sm font-normal cursor-pointer">
                My leaves only
                {canSeeAllLeaves
                  ? " (Admin: uncheck to see all)"
                  : canSeeTeamLeaves
                    ? " (uncheck to see reportees in your hierarchy)"
                    : ""}
              </Label>
            </div>
          </div>
          <p className="text-xs text-muted-foreground pt-1">
            Role = what you can do; Reporting Officer mapping = whose leave you can access; the reporting hierarchy =
            where the application moves upward. Primary posting / Additional Charge do not grant access by themselves —
            only employees mapped to you as Reporting Officer (across those locations) appear in your queue.
          </p>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ClientDataGrid
              columns={columns}
              sourceRows={sourceRows}
              searchKeys={[
                "employeeLabel",
                "leaveType",
                "fromDate",
                "toDate",
                "reason",
                "status",
                "rejectionSnippet",
                "dvReturnSnippet",
              ]}
              searchPlaceholder="Search leave requests…"
              defaultSortKey="fromDate"
              defaultSortDir="desc"
              resetPageDependency={listUrl}
              emptyMessage="No leave requests."
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={newOpen}
        onOpenChange={(o) => {
          if (!o) setNewOpen(false);
        }}
      >
        <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{newRevisedFromId ? "Revised leave application" : "New leave application"}</DialogTitle>
          </DialogHeader>
          {newRevisedFromId ? (
            <p className="text-sm text-muted-foreground">
              This application revises an already-sanctioned leave. On approval, a new order is issued and balances are
              adjusted (original order becomes Superseded).
            </p>
          ) : null}
          <div className="space-y-3">
            {roles.includes("ADMIN") && (
              <div className="space-y-1">
                <Label>Employee</Label>
                <EmployeeSearchSelect
                  value={newEmployeeId}
                  onValueChange={setNewEmployeeId}
                  placeholder="Select employee"
                />
              </div>
            )}
            {selectedEmployee ? (
              <div className="rounded-md border bg-muted/30 p-3 space-y-3 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-muted-foreground">Primary Location Posted</p>
                    <p className="font-medium">
                      {selectedYard?.name ?? selectedYard?.code ?? getYardName(selectedEmployee.yardId)}
                    </p>
                  </div>
                  {selectedIsHo ? (
                    <div>
                      <p className="text-xs text-muted-foreground">Section (HO)</p>
                      <p className="font-medium">{selectedEmployee.section?.trim() || "—"}</p>
                    </div>
                  ) : null}
                  {(() => {
                    const chargeLabels = parseAdditionalChargeYardIds(
                      selectedEmployee.locationPosted,
                      selectedEmployee.yardId,
                    ).map((id) => getYardName(id));
                    if (chargeLabels.length === 0) return null;
                    return (
                      <div className={selectedIsHo ? "sm:col-span-2" : undefined}>
                        <p className="text-xs text-muted-foreground">Additional Charge Locations</p>
                        <p className="font-medium">{chargeLabels.join("; ")}</p>
                      </div>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Pay level</Label>
                    <Select
                      value={newPayLevel || "__none__"}
                      onValueChange={(v) => setNewPayLevel(v === "__none__" ? "" : v)}
                    >
                      <SelectTrigger><SelectValue placeholder="1–18" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">Not specified</SelectItem>
                        {PAY_LEVELS.map((n) => (
                          <SelectItem key={n} value={String(n)}>{n}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label>Pay Rs.</Label>
                    <Input
                      value={newPayRs}
                      onChange={(e) => setNewPayRs(e.target.value.replace(/[^\d.]/g, ""))}
                      inputMode="decimal"
                      placeholder="Basic pay (INR)"
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Pay level / Pay Rs. default from the employee record; update here if needed before submit.
                </p>
              </div>
            ) : null}
            <div className="space-y-1">
              <Label>Leave application date</Label>
              <Input
                type="date"
                value={newApplicationDate}
                max={localCalendarYmd()}
                onChange={(e) => {
                  const v = e.target.value;
                  const today = localCalendarYmd();
                  if (v && v > today) {
                    toast({
                      title: "Future date not allowed",
                      description: "Leave application date cannot be after today.",
                      variant: "destructive",
                    });
                    setNewApplicationDate(today);
                    return;
                  }
                  setNewApplicationDate(v || today);
                }}
              />
              <p className="text-xs text-muted-foreground">
                Defaults to today. Backdating is allowed; a future date is not.
              </p>
            </div>
            <div className="space-y-1">
              <Label>Leave type</Label>
              <Select value={newLeaveType.trim().toUpperCase() || (leaveTypesForEmployee[0] ?? "EL")} onValueChange={setNewLeaveType}>
                <SelectTrigger>
                  <SelectValue placeholder="Select leave type" />
                </SelectTrigger>
                <SelectContent>
                  {leaveTypesForEmployee.map((t) => (
                    <SelectItem key={t} value={t}>
                      {LEAVE_TYPE_LABELS[t] ?? t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground pt-1">
                <span>
                  Balance{newLeaveType.trim().toUpperCase() === "COMMUTED" ? " (Half Pay Leave)" : ""}:{" "}
                  <span className="font-medium text-foreground">
                    {selectedBalance ? `${Number(selectedBalance.balanceDays ?? 0)} days` : "N/A"}
                  </span>
                  {newLeaveType.trim().toUpperCase() === "EL" && selectedBalance && Number(selectedBalance.setOffDays ?? 0) > 0 ? (
                    <span className="ml-1">
                      (+ set-off {Number(selectedBalance.setOffDays ?? 0)}d)
                    </span>
                  ) : null}
                </span>
                {requestedDays > 0 && (
                  <span>
                    Requested: <span className="font-medium text-foreground">{requestedDays} days</span>
                  </span>
                )}
              </div>
              {isNextYearEntitlementLeave(newLeaveType, newFrom, todayYmd) && (
                <p className="text-xs text-muted-foreground">
                  This date is in {newFrom.slice(0, 4)}, so it counts against the {newFrom.slice(0, 4)} entitlement, not
                  the balance above.
                </p>
              )}
              {isPastYearEntitlementLeave(newLeaveType, newFrom, todayYmd) && (
                <p className="text-xs text-muted-foreground">
                  This date is in {newFrom.slice(0, 4)}, so it counts against the balance left on 31/12/{newFrom.slice(0, 4)},
                  not the balance above.
                </p>
              )}
              {newLeaveType.trim().toUpperCase() === "COMMUTED" && (
                <p className="text-xs text-muted-foreground">Commuted Leave debits the Half Pay Leave balance at 2× calendar days.</p>
              )}
            </div>
            {newLeaveType.trim().toUpperCase() === "RH" ? (
              <RestrictedHolidaySelect
                value={newFrom}
                onChange={(d) => {
                  setNewFrom(d);
                  setNewTo(d);
                }}
                holidays={newFormRestrictedHolidays}
                loadFailed={restrictedHolidaysError}
                listFrom={rhIncludePast ? rhFromYmd : null}
                existingDate={revisedRhDate}
              />
            ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label>From</Label>
                <Input
                  type="date"
                  value={newFrom}
                  onChange={(e) => setNewFrom(normalizeIsoCalendarYmd(e.target.value) ?? e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label>To</Label>
                <Input
                  type="date"
                  value={newTo}
                  onChange={(e) => setNewTo(normalizeIsoCalendarYmd(e.target.value) ?? e.target.value)}
                />
              </div>
            </div>
            )}
            {publicHolidaysInPeriod.length > 0 && (
              <div
                className={
                  blocksSolePublicHoliday
                    ? "rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
                    : "rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-100"
                }
              >
                {blocksSolePublicHoliday ? LEAVE_PUBLIC_HOLIDAY_MESSAGE : LEAVE_PUBLIC_HOLIDAY_IN_PERIOD_NOTE}
                <div className="mt-1 text-xs">
                  {publicHolidaysInPeriod
                    .map((h) => `${formatLeaveOrderDateDisplay(h.date)} — ${h.name}`)
                    .join("; ")}
                </div>
              </div>
            )}
            {(requestedDays > 0 || prefixSuffixPreview) && (
              <div className="rounded-md border bg-muted/30 p-3 text-sm">
                <div className="font-medium">Preview</div>
                <div className="mt-1 text-muted-foreground">
                  Calendar days: {requestedDays || 0} | Debit days: {estimatedDebitDays}
                  {prefixSuffixPreview ? ` | Prefix: ${prefixSuffixPreview.prefixDays} | Suffix: ${prefixSuffixPreview.suffixDays}` : ""}
                </div>
                {prefixSuffixPreview?.prefixFromDate || prefixSuffixPreview?.suffixToDate ? (
                  <div className="mt-1 text-xs text-muted-foreground">
                    {prefixSuffixPreview.prefixFromDate ? `Prefix from ${prefixSuffixPreview.prefixFromDate}` : ""}
                    {prefixSuffixPreview.prefixFromDate && prefixSuffixPreview.suffixToDate ? " | " : ""}
                    {prefixSuffixPreview.suffixToDate ? `Suffix to ${prefixSuffixPreview.suffixToDate}` : ""}
                  </div>
                ) : null}
                {selectedYard?.type ? (
                  <div className="mt-1 text-xs text-muted-foreground">Location basis: {selectedYard.type}</div>
                ) : null}
              </div>
            )}
            {newLeaveType === "CL" && requestedDays === 1 && (
              <div className="space-y-1">
                <Label>Half-day</Label>
                <Select value={newHalfDay || "__none__"} onValueChange={(v) => setNewHalfDay(v === "__none__" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="Full day" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Full day</SelectItem>
                    <SelectItem value="first_half">First half</SelectItem>
                    <SelectItem value="second_half">Second half</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {newLeaveType === "SPL_H" && (
              <div className="space-y-1">
                <Label>Duty date (in lieu of)</Label>
                <Input type="date" value={newDutyDate} onChange={(e) => setNewDutyDate(e.target.value)} />
              </div>
            )}
            <div className="space-y-1">
              <Label>Reason / Grounds</Label>
              <Textarea value={newReason} onChange={(e) => setNewReason(e.target.value)} rows={2} />
            </div>
            {FORM1_TYPES.includes(newLeaveType) && (
              <>
                <div className="space-y-1">
                  <Label>Address during leave</Label>
                  <Input value={newAddress} onChange={(e) => setNewAddress(e.target.value)} placeholder="Address where you can be contacted" />
                </div>
                <div className="space-y-1">
                  <Label>Leave headquarters / destination</Label>
                  <Input value={newLeaveHq} onChange={(e) => setNewLeaveHq(e.target.value)} placeholder="Station / City" />
                </div>
                <div className="space-y-2">
                  <Label>LTC proposed?</Label>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="ltc-proposed"
                        checked={newLtc === true}
                        onChange={() => setNewLtc(true)}
                      />
                      Yes
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="ltc-proposed"
                        checked={newLtc === false}
                        onChange={() => {
                          setNewLtc(false);
                          setNewLtcBlockYear("");
                          setNewLtcLeaveEncashment(false);
                          setNewEncashFrom("");
                          setNewEncashTo("");
                          setNewLtcFormUrl("");
                          setNewLtcFormName("");
                          setLtcFormError(null);
                        }}
                      />
                      No
                    </label>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {newLtc
                      ? `Form-1 item 10: I propose to avail myself of leave travel concession for the block year ${newLtcBlockYear.trim() || "_______"} ensuing leave.`
                      : `Form-1 item 10: I do not propose to avail myself of leave travel concession for the block year ${newLtcBlockYear.trim() || "_______"} ensuing leave.`}
                  </p>
                </div>
                {newLtc && (
                  <div className="space-y-1">
                    <Label>
                      LTC block year (Form-1 item 10) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={newLtcBlockYear}
                      onChange={(e) => setNewLtcBlockYear(e.target.value)}
                      placeholder="e.g. 2022-2026"
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label>Do You Want to Avail Leave Encashment?</Label>
                  <div className="flex items-center gap-4">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="ltc-leave-encashment"
                        checked={newLtc && newLtcLeaveEncashment === true}
                        disabled={!newLtc}
                        onChange={() => setNewLtcLeaveEncashment(true)}
                      />
                      Yes
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="radio"
                        name="ltc-leave-encashment"
                        checked={!newLtc || newLtcLeaveEncashment === false}
                        disabled={!newLtc}
                        onChange={() => {
                          setNewLtcLeaveEncashment(false);
                          setNewEncashFrom("");
                          setNewEncashTo("");
                          setNewLtcFormUrl("");
                          setNewLtcFormName("");
                          setLtcFormError(null);
                        }}
                      />
                      No
                    </label>
                  </div>
                  {!newLtc && (
                    <p className="text-xs text-muted-foreground">{LTC_DISABLED_HELPER_MESSAGE}</p>
                  )}
                </div>
                {newLtc && newLtcLeaveEncashment && (
                  <div className="space-y-3 rounded-md border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-3">
                    <div className="space-y-2">
                      <Label className="font-medium">
                        Leave encashment period <span className="text-destructive">*</span>
                      </Label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs">
                            From Date <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            type="date"
                            value={newEncashFrom}
                            onChange={(e) => setNewEncashFrom(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">
                            To Date <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            type="date"
                            value={newEncashTo}
                            onChange={(e) => setNewEncashTo(e.target.value)}
                          />
                        </div>
                      </div>
                      {newEncashFrom && newEncashTo && (() => {
                        const d = computeInclusiveCalendarDays(newEncashFrom, newEncashTo);
                        if (d === -1) {
                          return (
                            <p className="text-xs font-medium text-destructive">
                              To Date cannot be earlier than From Date.
                            </p>
                          );
                        }
                        if (d != null) {
                          const ok = d === LTC_ENCASHMENT_REQUIRED_DAYS;
                          return (
                            <p className={ok ? "text-xs font-medium text-emerald-700 dark:text-emerald-400" : "text-xs font-medium text-destructive"}>
                              No. of days: {d} days (required: {LTC_ENCASHMENT_REQUIRED_DAYS})
                              {!ok ? ` — Leave encashment must be exactly ${LTC_ENCASHMENT_REQUIRED_DAYS} days. Adjust the From or To Date.` : ""}
                            </p>
                          );
                        }
                        return null;
                      })()}
                    </div>

                    <div className="space-y-1.5">
                      <Label className="font-bold text-blue-700 dark:text-blue-400">
                        Attached Filled in LTC Form <span className="text-destructive">*</span>{" "}
                        <span className="font-normal text-xs">(PDF, 5MB)</span>
                      </Label>
                      <Input
                        type="file"
                        accept="application/pdf,.pdf"
                        disabled={ltcFormUploading}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          setLtcFormError(null);
                          if (!file) return;
                          if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
                            setLtcFormError("Only PDF files are accepted.");
                            e.target.value = "";
                            return;
                          }
                          if (file.size > 5 * 1024 * 1024) {
                            setLtcFormError("File is larger than 5MB. Choose a smaller scan.");
                            e.target.value = "";
                            return;
                          }
                          setLtcFormUploading(true);
                          try {
                            const fd = new FormData();
                            fd.append("file", file);
                            const res = await fetch("/api/hr/leaves/supporting-document-upload", {
                              method: "POST",
                              body: fd,
                              credentials: "include",
                            });
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok) {
                              throw new Error((data as { error?: string }).error ?? "Upload failed");
                            }
                            setNewLtcFormUrl((data as { url: string }).url);
                            setNewLtcFormName(file.name);
                          } catch (err) {
                            setLtcFormError(err instanceof Error ? err.message : "Upload failed");
                          } finally {
                            setLtcFormUploading(false);
                          }
                        }}
                      />
                      {ltcFormUploading && <p className="text-xs text-muted-foreground">Uploading LTC form...</p>}
                      {newLtcFormName && !ltcFormUploading && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-400">
                          Attached: {newLtcFormName}
                        </p>
                      )}
                      {ltcFormError && <p className="text-xs text-destructive">{ltcFormError}</p>}
                    </div>

                    <div className="rounded-md border border-blue-300 dark:border-blue-800 bg-blue-100/60 dark:bg-blue-950/50 px-3 py-2 text-xs text-blue-900 dark:text-blue-200">
                      {LTC_HARD_COPY_MESSAGE}
                    </div>
                  </div>
                )}
                <div className="rounded-md border bg-muted/30 p-3 space-y-3">
                  <p className="text-sm font-medium">
                    12. In the event of my resignation or Voluntary retirement from service I undertake to refund:
                  </p>
                  <p className="text-xs text-muted-foreground">
                    (i) The difference between the leave salary drawn during the commuted leave and that admissible
                    during the half pay leave which would not have been admissible had sub-rule (1) of rule 30 not
                    been applied
                  </p>
                  <div className="space-y-1">
                    <Label>Refund undertaking 12(i)</Label>
                    <Textarea
                      value={newRefundI}
                      onChange={(e) => setNewRefundI(e.target.value)}
                      rows={2}
                      placeholder="Not Applicable"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    (ii) The leave salary during the leave which would not have been admissible had sub-rule (1) of
                    rule 31 not been applied
                  </p>
                  <div className="space-y-1">
                    <Label>Refund undertaking 12(ii)</Label>
                    <Textarea
                      value={newRefundIi}
                      onChange={(e) => setNewRefundIi(e.target.value)}
                      rows={2}
                      placeholder="Not Applicable"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">(Score out whichever be not applicable)</p>
                </div>
              </>
            )}
            <div className="space-y-1">
              <Label>
                Supporting document (PDF, 5MB)
                {leaveSupportingDocRequired(newLeaveType, requestedDays) ? " *" : ""}
              </Label>
              <Input
                type="file"
                accept="application/pdf,.pdf"
                disabled={newDocUploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  // Fast client-side guard (server will still enforce).
                  if (file.size > 5 * 1024 * 1024) {
                    toast({ title: "File too large", description: "Supporting document must be <= 5MB.", variant: "destructive" });
                    return;
                  }
                  if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
                    toast({ title: "Invalid file type", description: "Only PDF documents are allowed.", variant: "destructive" });
                    return;
                  }
                  try {
                    setNewDocUploading(true);
                    setNewDocUrl("");
                    setNewDocFileName(file.name);
                    const form = new FormData();
                    form.append("file", file);
                    form.append("leaveType", newLeaveType.trim().toUpperCase());
                    const res = await fetch("/api/hr/leaves/supporting-document-upload", {
                      method: "POST",
                      body: form,
                      credentials: "include",
                    });
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({}));
                      throw new Error((err as { error?: string }).error ?? res.statusText);
                    }
                    const data = (await res.json()) as { url?: string; key?: string };
                    if (!data.url) throw new Error("Upload succeeded but no URL returned.");
                    setNewDocUrl(data.url);
                    toast({ title: "Document uploaded", description: file.name });
                  } catch (err) {
                    setNewDocUrl("");
                    setNewDocFileName("");
                    toast({ title: "Upload failed", description: err instanceof Error ? err.message : "Unknown error", variant: "destructive" });
                  } finally {
                    setNewDocUploading(false);
                  }
                }}
              />
              {newDocUploading ? (
                <div className="text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading…
                </div>
              ) : newDocUrl ? (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="min-w-0">
                    <div className="text-xs text-muted-foreground">Uploaded</div>
                    <div className="text-sm truncate" title={newDocFileName}>
                      {newDocFileName || "PDF"}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => window.open(newDocUrl, "_blank")}
                    >
                      View
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setNewDocUrl("");
                        setNewDocFileName("");
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ) : null}
              {leaveSupportingDocRequired(newLeaveType, requestedDays) ? (
                <p className="text-xs text-destructive">Required when leave exceeds 3 days</p>
              ) : ["ML", "PL", "COMMUTED", "HPL"].includes(newLeaveType.trim().toUpperCase()) ? (
                <p className="text-xs text-muted-foreground">Required only when leave exceeds 3 calendar days</p>
              ) : null}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox checked={newExPostFacto} onCheckedChange={(v) => setNewExPostFacto(Boolean(v))} />
              <Label>Ex-post facto (applied after return from leave)</Label>
            </div>
            {roles.includes("ADMIN") && (
              <div className="flex items-center gap-2 pt-1">
                <Checkbox checked={newRetrospective} onCheckedChange={(v) => setNewRetrospective(Boolean(v))} />
                <Label>Retrospective entry</Label>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNewOpen(false);
                setNewDocUrl("");
                setNewDocFileName("");
                setNewDocUploading(false);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={createMutation.isPending}
              onClick={() => {
                const employeeId = roles.includes("ADMIN") ? newEmployeeId : user?.employeeId ?? "";
                if (!employeeId || !newFrom || !newTo) {
                  toast({ title: "Missing fields", description: "Employee, from and to dates are required.", variant: "destructive" });
                  return;
                }
                if (blocksSolePublicHoliday) {
                  toast({
                    title: "Public Holiday",
                    description: LEAVE_PUBLIC_HOLIDAY_MESSAGE,
                    variant: "destructive",
                  });
                  return;
                }
                const today = localCalendarYmd();
                const fromDate = normalizeIsoCalendarYmd(newFrom);
                const toDate = normalizeIsoCalendarYmd(newTo);
                if (!fromDate || !toDate) {
                  toast({
                    title: "Invalid dates",
                    description: "From/To must use a 4-digit year (e.g. 2026), not 0026.",
                    variant: "destructive",
                  });
                  return;
                }
                const applicationDate =
                  normalizeIsoCalendarYmd(newApplicationDate || today) ?? today;
                if (applicationDate > today) {
                  toast({
                    title: "Future date not allowed",
                    description: "Leave application date cannot be after today.",
                    variant: "destructive",
                  });
                  return;
                }
                const lt = newLeaveType.trim().toUpperCase() || "EL";
                const calDays = inclusiveCalendarDays(fromDate, toDate);
                if (lt === "CL" && calDays > 3) {
                  toast({
                    title: "Casual Leave limit",
                    description: "Casual Leave maximum is 3 consecutive days per application.",
                    variant: "destructive",
                  });
                  return;
                }
                if (lt === "SPL_H" && !newDutyDate.trim()) {
                  toast({
                    title: "Duty date required",
                    description: "Enter the duty date this Special Holiday is taken in lieu of.",
                    variant: "destructive",
                  });
                  return;
                }
                if (leaveSupportingDocRequired(lt, calDays) && !newDocUrl.trim()) {
                  toast({
                    title: "Supporting document required",
                    description: "Upload a medical / supporting PDF when leave exceeds 3 days.",
                    variant: "destructive",
                  });
                  return;
                }
                if (newLtc && !newLtcBlockYear.trim()) {
                  toast({
                    title: "Validation error",
                    description: "Enter the LTC block year (Form-1 item 10).",
                    variant: "destructive",
                  });
                  return;
                }
                if (newLtc && newLtcLeaveEncashment) {
                  if (!newEncashFrom) {
                    toast({ title: "Validation error", description: "Enter the encashment From Date.", variant: "destructive" });
                    return;
                  }
                  if (!newEncashTo) {
                    toast({ title: "Validation error", description: "Enter the encashment To Date.", variant: "destructive" });
                    return;
                  }
                  const encDays = computeInclusiveCalendarDays(newEncashFrom, newEncashTo);
                  if (encDays == null || encDays < 0) {
                    toast({ title: "Validation error", description: "To Date cannot be earlier than From Date.", variant: "destructive" });
                    return;
                  }
                  if (encDays !== LTC_ENCASHMENT_REQUIRED_DAYS) {
                    toast({
                      title: "Validation error",
                      description: `Leave encashment must be exactly ${LTC_ENCASHMENT_REQUIRED_DAYS} days. Adjust the From or To Date.`,
                      variant: "destructive",
                    });
                    return;
                  }
                  if (!newLtcFormUrl.trim()) {
                    toast({
                      title: "Validation error",
                      description: "Attach the scanned copy of the filled-in LTC form.",
                      variant: "destructive",
                    });
                    return;
                  }
                }
                createMutation.mutate({
                  employeeId,
                  leaveType: lt,
                  fromDate,
                  toDate,
                  applicationDate,
                  reason: newReason.trim() || null,
                  supportingDocumentUrl: newDocUrl.trim() || null,
                  isRetrospective: roles.includes("ADMIN") ? newRetrospective : false,
                  isExPostFacto: newExPostFacto,
                  halfDay: newHalfDay || null,
                  substituteEmployeeId: null,
                  addressDuringLeave: newAddress.trim() || null,
                  ltcProposed: newLtc,
                  ltcBlockYear: newLtc ? newLtcBlockYear.trim() || null : null,
                  ltcLeaveEncashment: newLtc ? newLtcLeaveEncashment : false,
                  encashmentFromDate: newLtc && newLtcLeaveEncashment ? newEncashFrom : null,
                  encashmentToDate: newLtc && newLtcLeaveEncashment ? newEncashTo : null,
                  ltcFormFileUrl: newLtc && newLtcLeaveEncashment ? newLtcFormUrl.trim() : null,
                  ltcFormFileName: newLtc && newLtcLeaveEncashment ? newLtcFormName.trim() || null : null,
                  refundUndertakingI: newRefundI.trim() || "Not Applicable",
                  refundUndertakingIi: newRefundIi.trim() || "Not Applicable",
                  leaveHq: newLeaveHq.trim() || null,
                  dutyDateForSplH: newDutyDate || null,
                  copyToJson: null,
                  revisedFromLeaveId: newRevisedFromId.trim() || null,
                  payLevel: newPayLevel ? Number(newPayLevel) : null,
                  basicPayInr: newPayRs.trim() ? Number(newPayRs.trim()) : null,
                });
              }}
            >
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={rejectId != null} onOpenChange={(o) => !o && setRejectId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject leave request</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Reason code</Label>
              <Select value={rejectCode} onValueChange={setRejectCode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REJECTION_REASON_CODES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c.replace(/_/g, " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="leave-reject-remarks">Remarks (min {MIN_WORKFLOW_REMARKS_LENGTH} characters)</Label>
              <Textarea
                id="leave-reject-remarks"
                value={rejectRemarks}
                onChange={(e) => setRejectRemarks(e.target.value)}
                rows={4}
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejectId(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={
                rejectId == null ||
                rejectRemarks.trim().length < MIN_WORKFLOW_REMARKS_LENGTH ||
                statusMutation.isPending
              }
              onClick={() => {
                if (!rejectId) return;
                statusMutation.mutate({
                  id: rejectId,
                  status: "Rejected",
                  rejectionReasonCode: rejectCode,
                  rejectionRemarks: rejectRemarks.trim(),
                });
              }}
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cancelLeaveId != null}
        onOpenChange={(o) => {
          if (!o) {
            setCancelLeaveId(null);
            setCancelLeaveStatus("");
            setCancelReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {cancelLeaveStatus === "Approved" ? "Cancel approved leave" : "Cancel verified leave"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <p className="text-sm text-muted-foreground">
              {cancelLeaveStatus === "Approved"
                ? "This will cancel the sanction, restore the leave balance under the same leave category, and issue a cancellation order."
                : "This will cancel the verified leave application before sanction. Enter the reason for cancellation."}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="cancel-leave-reason">Cancellation reason</Label>
              <Textarea
                id="cancel-leave-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                rows={3}
                placeholder="e.g. Erroneously applied / approved; employee did not avail leave"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setCancelLeaveId(null);
                setCancelLeaveStatus("");
                setCancelReason("");
              }}
              disabled={statusMutation.isPending}
            >
              Back
            </Button>
            <Button
              variant="destructive"
              disabled={
                cancelLeaveId == null ||
                statusMutation.isPending ||
                cancelReason.trim().length < 3
              }
              onClick={() => {
                if (!cancelLeaveId) return;
                statusMutation.mutate({
                  id: cancelLeaveId,
                  status: "Cancelled",
                  cancelReason: cancelReason.trim(),
                });
              }}
            >
              Confirm cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={returnLeaveId != null} onOpenChange={(o) => !o && setReturnLeaveId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Return leave to Pending</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Remarks are required (min {MIN_WORKFLOW_REMARKS_LENGTH} characters).
          </p>
          <div className="space-y-2">
            <Label htmlFor="leave-return-remarks">Return remarks</Label>
            <Textarea
              id="leave-return-remarks"
              value={returnRemarks}
              onChange={(e) => setReturnRemarks(e.target.value)}
              rows={4}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReturnLeaveId(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={
                returnLeaveId == null ||
                returnRemarks.trim().length < MIN_WORKFLOW_REMARKS_LENGTH ||
                statusMutation.isPending
              }
              onClick={() => {
                if (!returnLeaveId) return;
                statusMutation.mutate({
                  id: returnLeaveId,
                  status: "Pending",
                  returnRemarks: returnRemarks.trim(),
                });
              }}
            >
              Send back to Pending
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={verifyLeaveId != null}
        onOpenChange={(o) => {
          if (!o) {
            setVerifyLeaveId(null);
            setVerifyCopyToRows([""]);
            setVerifySubstituteId("");
            setVerifyExPostFacto(false);
            setVerifyDocUrl("");
            setVerifyDocFileName("");
            setVerifyDocUploading(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Verify leave request</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Supporting document (PDF, 5MB)</Label>
              <Input
                type="file"
                accept="application/pdf,.pdf"
                disabled={verifyDocUploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    setVerifyDocUploading(true);
                    const uploaded = await uploadLeaveSupportingPdf(file, verifyLeave?.leaveType ?? "EL");
                    setVerifyDocUrl(uploaded.url);
                    setVerifyDocFileName(uploaded.fileName);
                    toast({ title: "Document uploaded", description: uploaded.fileName });
                  } catch (err) {
                    toast({
                      title: "Upload failed",
                      description: err instanceof Error ? err.message : "Unknown error",
                      variant: "destructive",
                    });
                  } finally {
                    setVerifyDocUploading(false);
                    e.target.value = "";
                  }
                }}
              />
              {verifyDocUploading ? (
                <div className="text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Uploading…
                </div>
              ) : verifyDocUrl ? (
                <div className="flex items-center justify-between gap-3 pt-1">
                  <div className="min-w-0">
                    <div className="text-xs text-muted-foreground">Attached</div>
                    <div className="text-sm truncate" title={verifyDocFileName}>
                      {verifyDocFileName || "PDF"}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => window.open(verifyDocUrl, "_blank")}>
                      View
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => {
                        setVerifyDocUrl("");
                        setVerifyDocFileName("");
                      }}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">Optional — attach or correct supporting document before verify.</p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Checkbox checked={verifyExPostFacto} onCheckedChange={(v) => setVerifyExPostFacto(Boolean(v))} />
              <Label>Ex-post facto (applied after return from leave)</Label>
            </div>
            <div className="space-y-1">
              <Label htmlFor="leave-verify-remarks">Controlling officer remarks</Label>
              <Textarea
                id="leave-verify-remarks"
                value={verifyRemarks}
                onChange={(e) => setVerifyRemarks(e.target.value)}
                rows={4}
                placeholder="Optional remarks recorded at DV step"
              />
            </div>
            <div className="space-y-2">
              <Label>Copy to (optional)</Label>
              <p className="text-xs text-muted-foreground">Set before sanction order. Can be refined again at Approve.</p>
              {verifyCopyToRows.map((value, index) => (
                <div key={`verify-copy-to-${index}`} className="flex gap-2">
                  <Input
                    value={value}
                    onChange={(e) => {
                      const next = [...verifyCopyToRows];
                      next[index] = e.target.value;
                      setVerifyCopyToRows(next);
                    }}
                    placeholder={`Copy to recipient ${index + 1}`}
                  />
                  {verifyCopyToRows.length > 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setVerifyCopyToRows(verifyCopyToRows.filter((_, i) => i !== index))}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => setVerifyCopyToRows([...verifyCopyToRows, ""])}>
                Add copy-to row
              </Button>
            </div>
            <div className="space-y-1">
              <Label>Substitute employee (optional)</Label>
              <Select
                value={verifySubstituteId || "__none__"}
                onValueChange={(v) => setVerifySubstituteId(v === "__none__" ? "" : v)}
              >
                <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">None</SelectItem>
                  {substitutes.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {formatEmployeeSelectLabel(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setVerifyLeaveId(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={verifyLeaveId == null || statusMutation.isPending}
              onClick={() => {
                if (!verifyLeaveId) return;
                const trimmedCopyTo = verifyCopyToRows.map((x) => x.trim()).filter(Boolean);
                statusMutation.mutate({
                  id: verifyLeaveId,
                  status: "Verified",
                  controllingOfficerRemarks: verifyRemarks.trim() || null,
                  copyToJson: trimmedCopyTo.length > 0 ? JSON.stringify(trimmedCopyTo) : null,
                  substituteEmployeeId: verifySubstituteId || null,
                  isExPostFacto: verifyExPostFacto,
                  supportingDocumentUrl: verifyDocUrl.trim() || null,
                });
              }}
            >
              Verify
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={approveLeaveId != null}
        onOpenChange={(o) => {
          if (!o) {
            setApproveLeaveId(null);
            setApproveCopyToRows([]);
            setApproveSubstituteId("");
            setApproveExPostFacto(false);
            setApproveDocUrl("");
            setApproveDocFileName("");
            setApproveDocUploading(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Approve leave &amp; sanction order</DialogTitle>
          </DialogHeader>
          {approveLeave && (
            <SanctionOrderPreviewPanel
              leave={approveLeave}
              employee={approveEmployee}
              employeeLabel={employeeLabelById[approveLeave.employeeId] ?? approveLeave.employeeId}
              copyToList={approvePreviewCopyTo}
              balanceAfter={approvePreviewBalanceAfter}
              setOffDaysAfter={computeSanctionSetOffAfter(
                approveLeave,
                balances,
                false,
                approveLeave.revisedFromLeaveId
                  ? (list ?? []).find((x) => x.id === approveLeave.revisedFromLeaveId) ?? null
                  : null,
              )}
              prefixSuffixNil={approvePrefixSuffixNil}
              usingDefaultCopyTo={approveCopyToRows.map((x) => x.trim()).filter(Boolean).length === 0}
              pendingFileNo
              primaryLocation={
                approveEmployee?.yardId
                  ? (yardById[approveEmployee.yardId]?.name ??
                    yardById[approveEmployee.yardId]?.code ??
                    getYardName(approveEmployee.yardId))
                  : null
              }
              yardIsHo={
                approveEmployee?.yardId ? isHeadOfficeYard(yardById[approveEmployee.yardId]) : false
              }
              isExPostFactoOverride={approveExPostFacto}
              revisedFromLeave={
                approveLeave.revisedFromLeaveId
                  ? (list ?? []).find((r) => r.id === approveLeave.revisedFromLeaveId) ?? null
                  : null
              }
            />
          )}
          <div className="flex items-center gap-2">
            <Checkbox
              checked={approvePrefixSuffixNil}
              onCheckedChange={(v) => setApprovePrefixSuffixNil(v === true)}
            />
            <Label>Override prefix / suffix to Nil</Label>
          </div>
          <p className="text-sm text-muted-foreground">
            Use this only when DA wants non-working prefix/suffix days not to be counted in the sanction order.
          </p>
          <div className="space-y-2">
            <Label>Copy to recipients</Label>
            <p className="text-xs text-muted-foreground">
              Edit rows below to match the sanction order. Leave all blank to use the default list shown in the preview.
            </p>
            {approveCopyToRows.map((value, index) => (
              <div key={`approve-copy-to-${index}`} className="flex gap-2">
                <Input
                  value={value}
                  onChange={(e) => {
                    const next = [...approveCopyToRows];
                    next[index] = e.target.value;
                    setApproveCopyToRows(next);
                  }}
                  placeholder={`Copy to recipient ${index + 1}`}
                />
                {approveCopyToRows.length > 1 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setApproveCopyToRows(approveCopyToRows.filter((_, i) => i !== index))}
                  >
                    Remove
                  </Button>
                )}
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setApproveCopyToRows([...approveCopyToRows, ""])}
            >
              Add copy-to row
            </Button>
          </div>
          <div className="space-y-1">
            <Label>Substitute employee (optional)</Label>
            <Select
              value={approveSubstituteId || "__none__"}
              onValueChange={(v) => {
                const subId = v === "__none__" ? "" : v;
                setApproveSubstituteId(subId);
                const emp = approveEmployee;
                const yard = emp?.yardId ? yardById[emp.yardId] : undefined;
                const loc = yard?.name ?? yard?.code ?? null;
                const yardKind = yardKindOf(yard);
                const yardIsHo = isHeadOfficeYard(yard);
                const subEmp = subId ? employees.find((e) => e.id === subId) ?? null : null;
                setApproveCopyToRows(
                  buildDefaultCopyToRows(emp, loc, {
                    yardKind,
                    yardIsHo,
                    substitute: substituteCopyOpts(subEmp, yardById),
                  }),
                );
              }}
            >
              <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">None</SelectItem>
                {substitutes.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {formatEmployeeSelectLabel(s)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Supporting document (PDF, 5MB)</Label>
            <Input
              type="file"
              accept="application/pdf,.pdf"
              disabled={approveDocUploading}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  setApproveDocUploading(true);
                  const uploaded = await uploadLeaveSupportingPdf(file, approveLeave?.leaveType ?? "EL");
                  setApproveDocUrl(uploaded.url);
                  setApproveDocFileName(uploaded.fileName);
                  toast({ title: "Document uploaded", description: uploaded.fileName });
                } catch (err) {
                  toast({
                    title: "Upload failed",
                    description: err instanceof Error ? err.message : "Unknown error",
                    variant: "destructive",
                  });
                } finally {
                  setApproveDocUploading(false);
                  e.target.value = "";
                }
              }}
            />
            {approveDocUploading ? (
              <div className="text-xs text-muted-foreground flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Uploading…
              </div>
            ) : approveDocUrl ? (
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="min-w-0">
                  <div className="text-xs text-muted-foreground">Attached</div>
                  <div className="text-sm truncate" title={approveDocFileName}>
                    {approveDocFileName || "PDF"}
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => window.open(approveDocUrl, "_blank")}>
                    View
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setApproveDocUrl("");
                      setApproveDocFileName("");
                    }}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Optional — attach or correct before issuing the sanction order.</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Checkbox checked={approveExPostFacto} onCheckedChange={(v) => setApproveExPostFacto(Boolean(v))} />
            <Label>Ex-post facto (applied after return from leave)</Label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setApproveLeaveId(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={approveLeaveId == null || statusMutation.isPending}
              onClick={() => {
                if (!approveLeaveId) return;
                const trimmedCopyTo = approveCopyToRows.map((x) => x.trim()).filter(Boolean);
                statusMutation.mutate({
                  id: approveLeaveId,
                  status: "Approved",
                  prefixSuffixDisallowed: approvePrefixSuffixNil,
                  copyToJson: trimmedCopyTo.length > 0 ? JSON.stringify(trimmedCopyTo) : null,
                  substituteEmployeeId: approveSubstituteId || null,
                  isExPostFacto: approveExPostFacto,
                  supportingDocumentUrl: approveDocUrl.trim() || null,
                });
              }}
            >
              Approve
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editLeaveId != null} onOpenChange={(o) => !o && setEditLeaveId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Edit pending leave</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Leave type</Label>
              <Input value={editLeaveType} disabled />
            </div>
            {editLeaveType === "RH" ? (
              <RestrictedHolidaySelect
                value={editFrom}
                onChange={(d) => {
                  setEditFrom(d);
                  setEditTo(d);
                }}
                holidays={upcomingRestrictedHolidays}
                loadFailed={restrictedHolidaysError}
                existingDate={(list ?? []).find((l) => l.id === editLeaveId)?.fromDate}
              />
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>From</Label>
                  <Input
                    type="date"
                    value={editFrom}
                    onChange={(e) => setEditFrom(normalizeIsoCalendarYmd(e.target.value) ?? e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>To</Label>
                  <Input
                    type="date"
                    value={editTo}
                    onChange={(e) => setEditTo(normalizeIsoCalendarYmd(e.target.value) ?? e.target.value)}
                  />
                </div>
              </div>
            )}
            {isNextYearEntitlementLeave(editLeaveType, editFrom, todayYmd) && (
              <p className="text-xs text-muted-foreground">
                This date is in {editFrom.slice(0, 4)}, so it counts against the {editFrom.slice(0, 4)} entitlement, not
                the current balance.
              </p>
            )}
            {isPastYearEntitlementLeave(editLeaveType, editFrom, todayYmd) && (
              <p className="text-xs text-muted-foreground">
                This date is in {editFrom.slice(0, 4)}, so it counts against the balance left on 31/12/{editFrom.slice(0, 4)},
                not the current balance.
              </p>
            )}
            {editPublicHolidaysInPeriod.length > 0 && (
              <div
                className={
                  editBlocksSolePublicHoliday
                    ? "rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
                    : "rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-950 dark:text-amber-100"
                }
              >
                {editBlocksSolePublicHoliday ? LEAVE_PUBLIC_HOLIDAY_MESSAGE : LEAVE_PUBLIC_HOLIDAY_IN_PERIOD_NOTE}
                <div className="mt-1 text-xs">
                  {editPublicHolidaysInPeriod
                    .map((h) => `${formatLeaveOrderDateDisplay(h.date)} — ${h.name}`)
                    .join("; ")}
                </div>
              </div>
            )}
            <div className="space-y-1">
              <Label>Reason</Label>
              <Textarea value={editReason} onChange={(e) => setEditReason(e.target.value)} rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditLeaveId(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={editLeaveId == null || updateMutation.isPending}
              onClick={() => {
                if (!editLeaveId) return;
                if (editBlocksSolePublicHoliday) {
                  toast({
                    title: "Public Holiday",
                    description: LEAVE_PUBLIC_HOLIDAY_MESSAGE,
                    variant: "destructive",
                  });
                  return;
                }
                const fromDate = normalizeIsoCalendarYmd(editFrom);
                const toDate = normalizeIsoCalendarYmd(editTo);
                if (!fromDate || !toDate) {
                  toast({
                    title: "Invalid dates",
                    description: "From and To must be valid calendar dates with a 4-digit year (e.g. 2026).",
                    variant: "destructive",
                  });
                  return;
                }
                if (editLeaveType === "CL" && inclusiveCalendarDays(fromDate, toDate) > 3) {
                  toast({
                    title: "Casual Leave limit",
                    description: "Casual Leave maximum is 3 consecutive days per application.",
                    variant: "destructive",
                  });
                  return;
                }
                updateMutation.mutate({
                  id: editLeaveId,
                  body: {
                    fromDate,
                    toDate,
                    reason: editReason.trim() || null,
                  },
                });
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOrderLeaveId != null} onOpenChange={(o) => !o && setPreviewOrderLeaveId(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Sanction order</DialogTitle>
          </DialogHeader>
          {previewOrderLeave && (
            <SanctionOrderPreviewPanel
              leave={previewOrderLeave}
              employee={previewOrderEmployee}
              employeeLabel={employeeLabelById[previewOrderLeave.employeeId] ?? previewOrderLeave.employeeId}
              copyToList={previewOrderCopyTo.list}
              balanceAfter={previewOrderBalanceAfter}
              setOffDaysAfter={computeSanctionSetOffAfter(
                previewOrderLeave,
                balances,
                previewOrderLeave.status === "Approved" || previewOrderLeave.status === "Superseded",
                previewOrderLeave.revisedFromLeaveId
                  ? (list ?? []).find((x) => x.id === previewOrderLeave.revisedFromLeaveId) ?? null
                  : null,
              )}
              prefixSuffixNil={Boolean(previewOrderLeave.prefixSuffixDisallowed)}
              fileNo={previewOrderLeave.fileNo}
              usingDefaultCopyTo={previewOrderCopyTo.usingDefault}
              primaryLocation={
                previewOrderEmployee?.yardId
                  ? (yardById[previewOrderEmployee.yardId]?.name ??
                    yardById[previewOrderEmployee.yardId]?.code ??
                    getYardName(previewOrderEmployee.yardId))
                  : null
              }
              yardIsHo={
                previewOrderEmployee?.yardId
                  ? isHeadOfficeYard(yardById[previewOrderEmployee.yardId])
                  : false
              }
              revisedFromLeave={
                previewOrderLeave.revisedFromLeaveId
                  ? (list ?? []).find((r) => r.id === previewOrderLeave.revisedFromLeaveId) ?? null
                  : null
              }
            />
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPreviewOrderLeaveId(null)}>
              Close
            </Button>
            <Button
              type="button"
              disabled={previewOrderLeaveId == null}
              onClick={() => {
                if (!previewOrderLeaveId) return;
                window.open(`/api/hr/leaves/${previewOrderLeaveId}/sanction-order`, "_blank");
              }}
            >
              <Download className="h-4 w-4 mr-1" />
              Download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={rejoinLeaveId != null}
        onOpenChange={(o) => {
          if (!o) {
            setRejoinLeaveId(null);
            setRejoinDate("");
            setRejoinFitnessUrl("");
            setRejoinScanUrl("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Report rejoining / duty resumption</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Enter the joining date. The system will generate a pre-filled Joining Report PDF for you to sign, scan, and
            submit offline (and in hard copy). Fitness certificate upload is optional.
          </p>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Joining / rejoining date</Label>
              <Input type="date" value={rejoinDate} onChange={(e) => setRejoinDate(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Fitness certificate (optional PDF)</Label>
              <Input
                type="file"
                accept="application/pdf,.pdf"
                disabled={rejoinUploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    toast({ title: "File too large", description: "Must be <= 5MB.", variant: "destructive" });
                    return;
                  }
                  try {
                    setRejoinUploading(true);
                    const form = new FormData();
                    form.append("file", file);
                    const res = await fetch("/api/hr/leaves/supporting-document-upload", {
                      method: "POST",
                      body: form,
                      credentials: "include",
                    });
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({}));
                      throw new Error((err as { error?: string }).error ?? res.statusText);
                    }
                    const data = (await res.json()) as { url?: string };
                    if (!data.url) throw new Error("No URL returned");
                    setRejoinFitnessUrl(data.url);
                    toast({ title: "Fitness certificate uploaded" });
                  } catch (err) {
                    toast({
                      title: "Upload failed",
                      description: err instanceof Error ? err.message : "Unknown error",
                      variant: "destructive",
                    });
                  } finally {
                    setRejoinUploading(false);
                  }
                }}
              />
              {rejoinFitnessUrl ? <p className="text-xs text-muted-foreground">Uploaded.</p> : null}
            </div>
            <div className="space-y-1">
              <Label>Signed Joining Report scan (optional PDF)</Label>
              <Input
                type="file"
                accept="application/pdf,.pdf"
                disabled={rejoinUploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    toast({ title: "File too large", description: "Must be <= 5MB.", variant: "destructive" });
                    return;
                  }
                  try {
                    setRejoinUploading(true);
                    const form = new FormData();
                    form.append("file", file);
                    const res = await fetch("/api/hr/leaves/supporting-document-upload", {
                      method: "POST",
                      body: form,
                      credentials: "include",
                    });
                    if (!res.ok) {
                      const err = await res.json().catch(() => ({}));
                      throw new Error((err as { error?: string }).error ?? res.statusText);
                    }
                    const data = (await res.json()) as { url?: string };
                    if (!data.url) throw new Error("No URL returned");
                    setRejoinScanUrl(data.url);
                    toast({ title: "Joining report scan uploaded" });
                  } catch (err) {
                    toast({
                      title: "Upload failed",
                      description: err instanceof Error ? err.message : "Unknown error",
                      variant: "destructive",
                    });
                  } finally {
                    setRejoinUploading(false);
                  }
                }}
              />
              {rejoinScanUrl ? <p className="text-xs text-muted-foreground">Uploaded.</p> : null}
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejoinLeaveId(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!rejoinLeaveId || !rejoinDate || rejoinMutation.isPending}
              onClick={() => {
                if (!rejoinLeaveId || !rejoinDate) return;
                rejoinMutation.mutate({
                  id: rejoinLeaveId,
                  rejoiningDate: rejoinDate,
                  fitnessCertUrl: rejoinFitnessUrl || null,
                  joiningReportScanUrl: rejoinScanUrl || null,
                });
              }}
            >
              Save &amp; generate report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
