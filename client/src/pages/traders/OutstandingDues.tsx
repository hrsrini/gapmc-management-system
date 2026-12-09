import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { openIomsReceiptPdfInBrowser } from "@/lib/downloadIomsReceiptPdf";
import { useAuth } from "@/context/AuthContext";
import { AlertCircle, Wallet, CheckCircle } from "lucide-react";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Link } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatInr } from "@/lib/formatInr";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { formatUnifiedEntityOptionLabel } from "@shared/unified-entity-display";
import { PaymentPreferenceForm } from "@/components/payments/PaymentPreferenceForm";
import {
  buildCounterDuesPaymentApiBody,
  defaultPaymentPreferenceValue,
  validatePaymentPreference,
  type PaymentPreferenceValue,
} from "@/lib/duesCounterPayment";
import { useYardLabels } from "@/hooks/useYardLabels";
import { splitM03RentPaymentGst } from "@shared/m03-receipt-breakdown";

interface UnifiedEntityRow {
  id: string;
  kind: "TrackA" | "TrackB" | "AdHoc";
  refId: string;
  yardId: string;
  name: string;
  status: string;
  publicEntityCode?: string | null;
  displayEntityId?: string | null;
}

interface DueRentInvoice {
  kind: "RentInvoice";
  invoiceId: string;
  invoiceNo?: string | null;
  periodMonth: string;
  assetId: string;
  yardId: string;
  totalAmount: number;
  rentAmount?: number;
  cgst?: number;
  sgst?: number;
  paidAmount: number;
  outstandingAmount: number;
  outstandingRentAmount?: number;
  outstandingInterestAmount?: number;
  unpaidInterestLedgerEntryIds?: string[];
  status: string;
  originLicenceNo?: string | null;
  displayLicenceLabel?: string | null;
}

type RentPayMode = "rent_only" | "interest_only" | "combined";
interface DuePreReceipt {
  kind: "PreReceipt";
  preReceiptId: string;
  preReceiptNo?: string | null;
  yardId: string;
  amount: number;
  status: string;
}

interface DueMarketFeePurchase {
  kind: "MarketFeePurchase";
  purchaseTransactionId: string;
  transactionNo?: string | null;
  transactionDate: string;
  yardId: string;
  commodityId: string;
  totalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  receiptId?: string | null;
  receiptStatus?: string | null;
  originLicenceNo?: string | null;
  displayLicenceLabel?: string | null;
}

interface DuesApiResponse {
  dues: Array<DueRentInvoice | DuePreReceipt | DueMarketFeePurchase>;
  trackBBillingHint?: string;
  trackBEntitySubType?: string | null;
}
interface AssetRef {
  id: string;
  assetId: string;
}

const columns: ReportTableColumn[] = [
  { key: "kind", header: "Type", sortField: "kind" },
  { key: "displayLicenceLabel", header: "Licence" },
  { key: "_ref", header: "Reference" },
  { key: "periodMonth", header: "Period" },
  { key: "assetLabel", header: "Asset" },
  { key: "_amount", header: "Amount" },
  { key: "_paid", header: "Paid" },
  { key: "_outstanding", header: "Rent due" },
  { key: "_interestDue", header: "Interest due" },
  { key: "_status", header: "Status" },
  { key: "_actions", header: "Actions" },
];

export default function OutstandingDues() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { can, user } = useAuth();
  const { getYardName } = useYardLabels();
  const canMarkPaid = can("M-03", "Update");
  const canPayMarketFee = can("M-04", "Create") || can("M-04", "Update");

  const { data: unified = [], isLoading: unifiedLoading } = useQuery<UnifiedEntityRow[]>({
    queryKey: ["/api/ioms/unified-entities"],
  });
  const { data: assets = [] } = useQuery<AssetRef[]>({ queryKey: ["/api/ioms/assets"] });
  const assetLabelById = useMemo(() => Object.fromEntries(assets.map((a) => [a.id, a.assetId])), [assets]);

  const [unifiedId, setUnifiedId] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const uid = params.get("unifiedId");
    if (uid && uid.trim()) {
      setUnifiedId(uid.trim());
      return;
    }
    const legacy = params.get("licenceId");
    if (legacy && legacy.trim()) setUnifiedId(`TA:${legacy.trim()}`);
  }, []);

  const duesUrl = unifiedId.trim() ? `/api/ioms/dues?unifiedId=${encodeURIComponent(unifiedId.trim())}` : "";
  const { data: duesResp, isLoading, isError } = useQuery<DuesApiResponse>({
    queryKey: [duesUrl],
    enabled: Boolean(duesUrl),
    queryFn: async () => {
      const res = await fetch(duesUrl, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load dues");
      return (await res.json()) as DuesApiResponse;
    },
  });
  const dues = duesResp?.dues ?? [];

  const totalOutstanding = useMemo(() => {
    return dues.reduce((s, d) => {
      if (d.kind === "RentInvoice") {
        return (
          s +
          Number(d.outstandingRentAmount ?? d.outstandingAmount ?? 0) +
          Number(d.outstandingInterestAmount ?? 0)
        );
      }
      if (d.kind === "MarketFeePurchase") return s + Number(d.outstandingAmount ?? 0);
      return s + Number(d.amount ?? 0);
    }, 0);
  }, [dues]);

  const [payOpen, setPayOpen] = useState(false);
  const [payStep, setPayStep] = useState<"summary" | "payment">("summary");
  const [payKind, setPayKind] = useState<"rent" | "market">("rent");
  const [payInvoice, setPayInvoice] = useState<DueRentInvoice | null>(null);
  const [payMarket, setPayMarket] = useState<DueMarketFeePurchase | null>(null);
  const [payYardId, setPayYardId] = useState("");
  const [payAmount, setPayAmount] = useState("");
  const [rentPayMode, setRentPayMode] = useState<RentPayMode>("rent_only");
  const [rentAmountInput, setRentAmountInput] = useState("");
  const [paymentPref, setPaymentPref] = useState<PaymentPreferenceValue>(() => defaultPaymentPreferenceValue());
  const [onlineReceiptHref, setOnlineReceiptHref] = useState<string>("");

  const receivedByLabel = user?.name ? `${user.name} (Logged in user)` : "Logged in user";
  const receivedAtLabel = useMemo(() => getYardName(payYardId), [payYardId, getYardName]);

  const openPayDialog = (kind: "rent" | "market", invoice: DueRentInvoice | null, market: DueMarketFeePurchase | null, outstanding: number, yardId: string) => {
    setPayKind(kind);
    setPayInvoice(invoice);
    setPayMarket(market);
    setPayYardId(yardId);
    if (kind === "rent" && invoice) {
      const rentDue = Number(invoice.outstandingRentAmount ?? invoice.outstandingAmount ?? 0);
      const interestDue = Number(invoice.outstandingInterestAmount ?? 0);
      const defaultMode: RentPayMode =
        rentDue > 0 ? "rent_only" : interestDue > 0 ? "interest_only" : "rent_only";
      setRentPayMode(defaultMode);
      setRentAmountInput(String(Math.max(0, rentDue)));
      const totalDue = Math.round((rentDue + (defaultMode === "rent_only" ? 0 : interestDue)) * 100) / 100;
      setPayAmount(String(totalDue || Math.max(0, outstanding)));
      setPaymentPref(defaultPaymentPreferenceValue(totalDue || outstanding));
    } else {
      setRentPayMode("rent_only");
      setRentAmountInput("");
      setPayAmount(String(Math.max(0, outstanding)));
      setPaymentPref(defaultPaymentPreferenceValue(outstanding));
    }
    setPayStep("summary");
    setPayOpen(true);
  };

  const rentDueForDialog = Number(payInvoice?.outstandingRentAmount ?? payInvoice?.outstandingAmount ?? 0);
  const interestDueForDialog = Number(payInvoice?.outstandingInterestAmount ?? 0);
  const interestEntryIds = payInvoice?.unpaidInterestLedgerEntryIds ?? [];

  const rentPayTotal = useMemo(() => {
    if (payKind !== "rent") return Number(payAmount) || 0;
    const rent = rentPayMode === "interest_only" ? 0 : Number(rentAmountInput) || 0;
    const interest = rentPayMode === "rent_only" ? 0 : interestDueForDialog;
    return Math.round((rent + interest) * 100) / 100;
  }, [payKind, payAmount, rentPayMode, rentAmountInput, interestDueForDialog]);

  const receiptParticularsPreview = useMemo(() => {
    if (payKind !== "rent" || rentPayTotal <= 0) return [];
    const rentPay = rentPayMode === "interest_only" ? 0 : Number(rentAmountInput) || 0;
    const interestPay = rentPayMode === "rent_only" ? 0 : interestDueForDialog;
    const rows: Array<{ label: string; amount: number; note?: string }> = [];
    if (rentPay > 0.005) {
      const invTotal = Number(payInvoice?.totalAmount ?? 0);
      const invRent = Number(payInvoice?.rentAmount ?? 0);
      const invCgst = Number(payInvoice?.cgst ?? 0);
      const invSgst = Number(payInvoice?.sgst ?? 0);
      if (invTotal > 0.005 && (invCgst > 0.005 || invSgst > 0.005 || invRent > 0.005)) {
        const parts = splitM03RentPaymentGst({
          rentPay,
          invoiceRentAmount: invRent,
          invoiceCgst: invCgst,
          invoiceSgst: invSgst,
          invoiceTotalAmount: invTotal,
        });
        rows.push({ label: "Rent", amount: parts.amount });
        if (parts.cgst > 0.005) rows.push({ label: "CGST", amount: parts.cgst });
        if (parts.sgst > 0.005) rows.push({ label: "SGST", amount: parts.sgst });
        if (Math.abs(parts.roundingAmount) >= 0.005) {
          rows.push({ label: "Rounding Off", amount: parts.roundingAmount });
        }
      } else {
        rows.push({ label: "Rent", amount: rentPay });
      }
    }
    if (interestPay > 0.005) {
      rows.push({
        label: "Interest on Rent",
        amount: interestPay,
        note: "Rounded once to nearest whole rupee (grace through 10th every month)",
      });
    }
    return rows;
  }, [payKind, rentPayTotal, rentPayMode, rentAmountInput, interestDueForDialog, payInvoice]);

  const payMutation = useMutation({
    mutationFn: async () => {
      const amt = payKind === "rent" ? rentPayTotal : Number(paymentPref.paidAmount || payAmount);
      const prefErr = validatePaymentPreference({ ...paymentPref, paidAmount: String(amt) });
      if (prefErr) throw new Error(prefErr);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter a valid amount");
      const payBody = buildCounterDuesPaymentApiBody({ ...paymentPref, paidAmount: String(amt) }, amt);
      if (payKind === "rent") {
        if (!payInvoice) throw new Error("Select an invoice");
        const rentAmt = rentPayMode === "interest_only" ? 0 : Number(rentAmountInput);
        if ((rentPayMode === "rent_only" || rentPayMode === "combined") && (!Number.isFinite(rentAmt) || rentAmt <= 0)) {
          throw new Error("Enter a valid rent amount.");
        }
        if (
          (rentPayMode === "interest_only" || rentPayMode === "combined") &&
          (interestDueForDialog <= 0 || interestEntryIds.length === 0)
        ) {
          throw new Error("No unpaid interest is available for this invoice.");
        }
        if (rentPayMode === "rent_only" && rentAmt > rentDueForDialog + 0.02) {
          throw new Error("Rent amount exceeds outstanding rent.");
        }
        if (rentPayMode === "combined" && rentAmt > rentDueForDialog + 0.02) {
          throw new Error("Rent amount exceeds outstanding rent.");
        }
        const res = await fetch("/api/ioms/rent/ledger/record-payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            invoiceId: payInvoice.invoiceId,
            mode: rentPayMode,
            rentAmount: rentPayMode === "interest_only" ? undefined : rentAmt,
            interestLedgerEntryIds: rentPayMode === "rent_only" ? undefined : interestEntryIds,
            ...payBody,
            amount: rentPayTotal,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = (data as { message?: string; error?: string }).message ?? (data as { error?: string }).error;
          throw new Error(msg ?? res.statusText);
        }
        return {
          kind: "rent" as const,
          receiptNo: (data as { receiptNo?: string }).receiptNo ?? "",
          receiptId: (data as { receiptId?: string }).receiptId ?? "",
        };
      }
      if (!payMarket) throw new Error("Select a purchase");
      const res = await fetch("/api/ioms/dues/pay-market-fee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ purchaseTransactionId: payMarket.purchaseTransactionId, ...payBody }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (data as { message?: string; error?: string }).message ?? (data as { error?: string }).error;
        throw new Error(msg ?? res.statusText);
      }
      return {
        kind: "market" as const,
        receiptId: (data as { receiptId?: string }).receiptId ?? "",
        receiptNo: (data as { receiptNo?: string }).receiptNo ?? "",
      };
    },
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: [duesUrl] });
      if (r.receiptId) {
        openIomsReceiptPdfInBrowser(r.receiptId);
      }
      const receiptHref =
        r.kind === "rent" && "receiptId" in r && r.receiptId
          ? `/receipts/ioms/${encodeURIComponent(r.receiptId)}`
          : "";
      toast({
        title: "Payment recorded",
        description: r.receiptNo
          ? `Receipt ${r.receiptNo}.${receiptHref ? " Open the receipt for the consolidated PDF." : ""}`
          : "Payment saved.",
      });
      setPayOpen(false);
      setPayStep("summary");
      setPayInvoice(null);
      setPayMarket(null);
      setPayYardId("");
      setPayAmount("");
      setRentAmountInput("");
      setRentPayMode("rent_only");
      setPaymentPref(defaultPaymentPreferenceValue());
    },
    onError: (e: Error) => toast({ title: "Payment failed", description: e.message, variant: "destructive" }),
  });

  const onlineMutation = useMutation({
    mutationFn: async () => {
      const amt = Number(payAmount);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error("Enter a valid amount");
      const body =
        payKind === "rent"
          ? { kind: "rent", invoiceId: payInvoice?.invoiceId, amount: amt }
          : { kind: "market", purchaseTransactionId: payMarket?.purchaseTransactionId, amount: amt };
      const res = await fetch("/api/ioms/dues/create-online-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText);
      return data as { receiptId: string; receiptNo?: string };
    },
    onSuccess: (d) => {
      setPayOpen(false);
      setPayInvoice(null);
      setPayMarket(null);
      setPayAmount("");
      const href = `/receipts/ioms/${encodeURIComponent(d.receiptId)}`;
      setOnlineReceiptHref(href);
      toast({
        title: "Online receipt created",
        description: d.receiptNo ? `Receipt ${d.receiptNo}. Open it to initiate payment.` : "Open receipt to initiate payment.",
      });
    },
    onError: (e: Error) => toast({ title: "Online payment failed", description: e.message, variant: "destructive" }),
  });

  const unifiedLabelById = useMemo(() => {
    return Object.fromEntries(
      unified.map((u) => [
        u.id,
        formatUnifiedEntityOptionLabel({
          kind: u.kind,
          publicEntityCode: u.publicEntityCode,
          name: u.name,
        }),
      ]),
    );
  }, [unified]);

  const rows = useMemo((): Record<string, unknown>[] => {
    return dues.map((d) => {
      if (d.kind === "MarketFeePurchase") {
        return {
          id: `m04:${d.purchaseTransactionId}`,
          kind: "Market fee (M-04)",
          displayLicenceLabel: d.displayLicenceLabel?.trim() || d.originLicenceNo?.trim() || "—",
          _ref: d.receiptId ? (
            <Link href={`/receipts/ioms/${encodeURIComponent(d.receiptId)}`} className="text-primary hover:underline font-mono text-sm">
              {d.transactionNo ?? d.purchaseTransactionId}
            </Link>
          ) : (
            <Link href="/market/transactions" className="text-primary hover:underline font-mono text-sm">
              {d.transactionNo ?? d.purchaseTransactionId}
            </Link>
          ),
          periodMonth: d.transactionDate?.slice(0, 7) ?? d.transactionDate ?? "—",
          assetLabel: d.commodityId,
          _amount: `${formatInr(Number(d.totalAmount ?? 0))}`,
          _paid: `${formatInr(Number(d.paidAmount ?? 0))}`,
          _outstanding: `${formatInr(Number(d.outstandingAmount ?? 0))}`,
          _status: (
            <span>
              {d.receiptStatus ?? "Pending receipt"}
            </span>
          ),
          _actions: (
            <Button
              size="sm"
              disabled={!canPayMarketFee}
              onClick={() => openPayDialog("market", null, d, d.outstandingAmount, d.yardId)}
            >
              <CheckCircle className="h-4 w-4 mr-1" />
              Pay
            </Button>
          ),
        };
      }
      if (d.kind === "PreReceipt") {
        return {
          id: `pre:${d.preReceiptId}`,
          kind: "Pre-receipt",
          displayLicenceLabel: "—",
          _ref: (
            <Link href={`/traders/pre-receipts/${encodeURIComponent(d.preReceiptId)}`} className="text-primary hover:underline font-mono text-sm">
              {d.preReceiptNo ?? d.preReceiptId}
            </Link>
          ),
          periodMonth: "—",
          assetLabel: "—",
          _amount: `${formatInr(Number(d.amount ?? 0))}`,
          _paid: "—",
          _outstanding: `${formatInr(Number(d.amount ?? 0))}`,
          _status: <span>{d.status}</span>,
          _actions: <span className="text-sm text-muted-foreground">Open to settle</span>,
        };
      }

      return {
        id: `inv:${d.invoiceId}`,
        kind: "Rent invoice",
        displayLicenceLabel: d.displayLicenceLabel?.trim() || d.originLicenceNo?.trim() || "—",
        _ref: (
          <Link href={`/rent/ioms/invoices/${d.invoiceId}`} className="text-primary hover:underline font-mono text-sm">
            {d.invoiceNo ?? d.invoiceId}
          </Link>
        ),
        periodMonth: d.periodMonth,
        assetLabel: assetLabelById[d.assetId] ?? d.assetId,
        _amount: `${formatInr(Number(d.totalAmount ?? 0))}`,
        _paid: `${formatInr(Number(d.paidAmount ?? 0))}`,
        _outstanding: `${formatInr(Number(d.outstandingRentAmount ?? d.outstandingAmount ?? 0))}`,
        _interestDue: `${formatInr(Number(d.outstandingInterestAmount ?? 0))}`,
        _status:
          d.status === "Reversed" ? (
            <Badge variant="destructive" title="Payment reversed due to cheque/DD dishonour">
              Reversed
            </Badge>
          ) : Number(d.paidAmount ?? 0) > 0.005 &&
            Number(d.outstandingRentAmount ?? d.outstandingAmount ?? 0) > 0.005 ? (
            <div className="flex flex-wrap items-center gap-1">
              <span>{d.status}</span>
              <Badge variant="secondary" title="Part settled (includes advance deposit adjustments)">
                Adjusted
              </Badge>
            </div>
          ) : (
            <span>{d.status}</span>
          ),
        _actions: (
          <Button
            size="sm"
            disabled={!canMarkPaid}
            onClick={() =>
              openPayDialog(
                "rent",
                d,
                null,
                Number(d.outstandingRentAmount ?? d.outstandingAmount ?? 0) +
                  Number(d.outstandingInterestAmount ?? 0),
                d.yardId,
              )
            }
          >
            <CheckCircle className="h-4 w-4 mr-1" />
            Pay
          </Button>
        ),
      };
    });
  }, [dues, assetLabelById, canMarkPaid, canPayMarketFee]);

  const loading = unifiedLoading || isLoading;

  if (isError) {
    return (
      <AppShell breadcrumbs={[{ label: "Traders", href: "/traders/licences" }, { label: "Outstanding dues" }]}>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">Failed to load dues.</span>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Traders", href: "/traders/licences" }, { label: "Outstanding dues" }]}>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5" />
                Outstanding dues
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Everything pending for one trader, with interest on late payment. Advance deposits adjust automatically on
                invoice approval.
              </p>
            </div>
            <div className="flex gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href="/receipts/ioms">Receipts</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/traders/payment-adjustments">Payment adjustments</Link>
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div className="space-y-1">
              <Label>Unified entity</Label>
              <Select value={unifiedId || "__none__"} onValueChange={(v) => setUnifiedId(v === "__none__" ? "" : v)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select entity…" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Select…</SelectItem>
                  {unified.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {unifiedLabelById[u.id]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="text-sm">
              <span className="text-muted-foreground">Total outstanding:</span>{" "}
              <span className="font-medium">{formatInr(totalOutstanding)}</span>
            </div>
          </div>

          {duesResp?.trackBBillingHint ? (
            <Alert>
              <AlertTitle>Track B billing</AlertTitle>
              <AlertDescription className="text-sm">{duesResp.trackBBillingHint}</AlertDescription>
            </Alert>
          ) : null}

          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <ClientDataGrid
              columns={columns}
              sourceRows={rows}
              searchKeys={["kind", "periodMonth", "assetLabel", "displayLicenceLabel"]}
              searchPlaceholder="Search dues…"
              defaultSortKey="kind"
              defaultSortDir="asc"
              emptyMessage={unifiedId.trim() ? "No outstanding dues." : "Select a unified entity to load dues."}
            />
          )}
        </CardContent>
      </Card>

      <Dialog
        open={payOpen}
        onOpenChange={(open) => {
          setPayOpen(open);
          if (!open) {
            setPayStep("summary");
            setPayInvoice(null);
            setPayMarket(null);
            setPayYardId("");
            setPayAmount("");
            setRentAmountInput("");
            setRentPayMode("rent_only");
            setPaymentPref(defaultPaymentPreferenceValue());
            setOnlineReceiptHref("");
          }
        }}
      >
        <DialogContent className={payStep === "payment" ? "sm:max-w-2xl max-h-[90vh]" : "sm:max-w-lg"}>
          <DialogHeader>
            <DialogTitle>{payKind === "rent" ? "Pay outstanding dues" : "Pay market fee (M-04)"}</DialogTitle>
          </DialogHeader>
          {payStep === "summary" ? (
            <div className="space-y-3">
              {payKind === "rent" && payInvoice?.invoiceId ? (
                <Alert className="border-amber-500/30 bg-muted/40">
                  <AlertTitle className="text-sm">After a cheque/DD dishonour</AlertTitle>
                  <AlertDescription className="text-xs text-muted-foreground space-y-1">
                    <p>
                      If this invoice had a reversed receipt earlier, accrued interest may appear as a separate line.
                      Use <strong>Pay (Interest)</strong> or <strong>Pay Both</strong> to settle interest on one receipt
                      with rent (CGST/SGST split on the rent portion).
                    </p>
                    <Link
                      className="text-primary font-medium hover:underline inline-block"
                      href={`/rent/ioms/invoices/${encodeURIComponent(payInvoice.invoiceId)}`}
                    >
                      Rent invoice detail
                    </Link>
                  </AlertDescription>
                </Alert>
              ) : null}
              <div className="text-sm space-y-1">
                {payKind === "rent" ? (
                  <>
                    <div>
                      <span className="text-muted-foreground">Invoice:</span>{" "}
                      <span className="font-mono">{payInvoice?.invoiceNo ?? payInvoice?.invoiceId}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Outstanding rent:</span>{" "}
                      <span className="font-medium">{formatInr(rentDueForDialog)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Outstanding interest:</span>{" "}
                      <span className="font-medium">{formatInr(interestDueForDialog)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <span className="text-muted-foreground">Purchase:</span>{" "}
                    <span className="font-mono">{payMarket?.transactionNo ?? payMarket?.purchaseTransactionId}</span>
                    <br />
                    <span className="text-muted-foreground">Outstanding:</span>{" "}
                    <span className="font-medium">{formatInr(Number(payMarket?.outstandingAmount ?? 0))}</span>
                  </>
                )}
              </div>
              {payKind === "rent" ? (
                <>
                  <div className="space-y-1">
                    <Label>Payment action</Label>
                    <Select
                      value={rentPayMode}
                      onValueChange={(v) => {
                        const mode = v as RentPayMode;
                        setRentPayMode(mode);
                        const rent = mode === "interest_only" ? 0 : rentDueForDialog;
                        if (mode !== "interest_only") setRentAmountInput(String(rentDueForDialog));
                        const total =
                          Math.round((rent + (mode === "rent_only" ? 0 : interestDueForDialog)) * 100) / 100;
                        setPayAmount(String(total));
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="rent_only" disabled={rentDueForDialog <= 0}>
                          Pay (Rent)
                        </SelectItem>
                        <SelectItem value="interest_only" disabled={interestDueForDialog <= 0}>
                          Pay (Interest)
                        </SelectItem>
                        <SelectItem
                          value="combined"
                          disabled={rentDueForDialog <= 0 || interestDueForDialog <= 0}
                        >
                          Pay Both (Rent + Interest)
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {(rentPayMode === "rent_only" || rentPayMode === "combined") && (
                    <div className="space-y-1">
                      <Label>Rent amount (₹)</Label>
                      <Input
                        value={rentAmountInput}
                        onChange={(e) => {
                          setRentAmountInput(e.target.value);
                          const rent = Number(e.target.value) || 0;
                          const interest = rentPayMode === "combined" ? interestDueForDialog : 0;
                          setPayAmount(String(Math.round((rent + interest) * 100) / 100));
                        }}
                        inputMode="decimal"
                        placeholder={`Max ${formatInr(rentDueForDialog)}`}
                      />
                    </div>
                  )}
                  {rentPayTotal > 0 ? (
                    <div className="rounded-md border bg-muted/30 p-3 text-sm space-y-1">
                      <p className="font-medium">Receipt particulars (preview)</p>
                      {receiptParticularsPreview.map((row) => (
                        <div key={row.label} className="flex justify-between gap-4">
                          <span className="text-muted-foreground">
                            {row.label}
                            {row.note ? (
                              <span className="block text-xs font-normal">{row.note}</span>
                            ) : null}
                          </span>
                          <span className="tabular-nums">{formatInr(row.amount)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between gap-4 border-t pt-2 font-medium">
                        <span>Total</span>
                        <span className="tabular-nums">{formatInr(rentPayTotal)}</span>
                      </div>
                      {rentPayMode === "combined" ? (
                        <p className="text-xs text-muted-foreground pt-1">
                          One consolidated receipt is issued for the combined payment.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="space-y-1">
                  <Label>Amount</Label>
                  <Input value={payAmount} onChange={(e) => setPayAmount(e.target.value)} placeholder="e.g. 11800" />
                </div>
              )}
            </div>
          ) : (
            <PaymentPreferenceForm
              value={paymentPref}
              onChange={setPaymentPref}
              receivedByLabel={receivedByLabel}
              receivedAtLabel={receivedAtLabel}
              summaryAmount={payKind === "rent" ? String(rentPayTotal) : payAmount}
            />
          )}
          <DialogFooter className="flex-wrap gap-2">
            {payStep === "payment" ? (
              <Button
                variant="outline"
                onClick={() => {
                  setPayStep("summary");
                  setPaymentPref((p) => ({
                    ...p,
                    paidAmount: payKind === "rent" ? String(rentPayTotal) : payAmount,
                  }));
                }}
              >
                Back
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => setPayOpen(false)}>
              Cancel
            </Button>
            {payStep === "summary" ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => onlineMutation.mutate()}
                  disabled={
                    onlineMutation.isPending ||
                    !Number.isFinite(Number(payAmount)) ||
                    Number(payAmount) <= 0 ||
                    (payKind === "rent" ? !payInvoice : !payMarket)
                  }
                >
                  Pay online
                </Button>
                <Button
                  onClick={() => {
                    const amt = payKind === "rent" ? rentPayTotal : Number(payAmount);
                    if (!Number.isFinite(amt) || amt <= 0) {
                      toast({ title: "Invalid amount", description: "Enter a valid amount.", variant: "destructive" });
                      return;
                    }
                    if (payKind === "rent") {
                      const rentAmt = rentPayMode === "interest_only" ? 0 : Number(rentAmountInput);
                      if ((rentPayMode === "rent_only" || rentPayMode === "combined") && (!Number.isFinite(rentAmt) || rentAmt <= 0)) {
                        toast({ title: "Rent amount", description: "Enter a valid rent amount.", variant: "destructive" });
                        return;
                      }
                      if (
                        (rentPayMode === "interest_only" || rentPayMode === "combined") &&
                        interestDueForDialog <= 0
                      ) {
                        toast({ title: "Interest", description: "No unpaid interest for this invoice.", variant: "destructive" });
                        return;
                      }
                    }
                    setPaymentPref(defaultPaymentPreferenceValue(amt));
                    setPayStep("payment");
                  }}
                  disabled={
                    payKind === "rent"
                      ? !payInvoice || rentPayTotal <= 0
                      : !Number.isFinite(Number(payAmount)) || Number(payAmount) <= 0 || !payMarket
                  }
                >
                  Continue
                </Button>
              </>
            ) : (
              <Button onClick={() => payMutation.mutate()} disabled={payMutation.isPending}>
                Confirm payment
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {onlineReceiptHref ? (
        <Alert className="mt-4">
          <AlertTitle>Next step</AlertTitle>
          <AlertDescription className="text-sm">
            Open the receipt and use <span className="font-medium">Initiate payment</span> (gateway must be enabled).
            <div className="mt-2">
              <Link className="text-primary font-medium hover:underline" href={onlineReceiptHref}>
                Open created receipt
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
    </AppShell>
  );
}
