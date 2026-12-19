import { useEffect, useMemo, useState } from "react";
import { useParams, useLocation, Link, useSearchParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Receipt, ArrowLeft, AlertCircle, ExternalLink, Download, QrCode, Undo2 } from "lucide-react";
import QRCode from "qrcode";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useYardLabels } from "@/hooks/useYardLabels";
import { formatReceiptGeneratedOnIst } from "@shared/receipt-generated-on";
import { fetchApiGet } from "@/lib/queryClient";
import { parseUnifiedEntityId } from "@shared/unified-entity-id";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatInr } from "@/lib/formatInr";
import { Label } from "@/components/ui/label";
import { receiptCancellationDisplayStatus, isReceiptCancelled } from "@shared/receipt-cancellation";

function depositStatusBadgeVariant(status: string | null | undefined): "default" | "secondary" | "destructive" | "outline" {
  const s = String(status ?? "").trim();
  if (s === "NotCleared") return "destructive";
  if (s === "DepositSettled" || s === "AutoSettled") return "default";
  if (s === "Undeposited") return "outline";
  return "secondary";
}

function isM03RentReceipt(r: IomsReceipt): boolean {
  const mod = String(r.sourceModule ?? "").trim();
  const rh = String(r.revenueHead ?? "").trim();
  return mod === "M-03" && Boolean(r.sourceRecordId?.trim()) && (rh === "Rent" || rh === "GSTInvoice");
}

interface LinkedRentInvoice {
  id: string;
  allotmentId: string;
  assetId: string;
}

interface RentArrearsDisclosure {
  approxInterestInr: number;
  overdueDays: number;
  dueDateIso: string;
  asOfIso: string;
  principalInr: number;
  ratePercentPerAnnum: number;
  note: string;
}

interface IomsReceipt {
  id: string;
  receiptNo: string;
  yardId: string;
  revenueHead: string;
  payerName?: string | null;
  payerDisplayName?: string | null;
  payerType?: string | null;
  payerRefId?: string | null;
  payerPartyType?: string | null;
  payerAddress?: string | null;
  payerContact?: string | null;
  premisesAssetId?: string | null;
  applicationRef?: string | null;
  narration?: string | null;
  manualReceiptTypeLedgerName?: string | null;
  manualTallyLedgerName?: string | null;
  amount: number;
  cgst?: number | null;
  sgst?: number | null;
  totalAmount: number;
  paymentMode: string;
  gatewayRef?: string | null;
  chequeNo?: string | null;
  bankName?: string | null;
  chequeDate?: string | null;
  sourceModule?: string | null;
  sourceRecordId?: string | null;
  sourceInvoiceNo?: string | null;
  sourceInvoicePeriodMonth?: string | null;
  /** M-03 rent receipt: premises code + allotment ref from linked invoice. */
  allotmentReferenceNo?: string | null;
  unifiedEntityId?: string | null;
  unifiedEntityDisplayName?: string | null;
  licenceNo?: string | null;
  qrCodeUrl?: string | null;
  pdfUrl?: string | null;
  status: string;
  createdBy: string;
  createdByName?: string | null;
  createdAt: string;
  generatedAt?: string | null;
  rentArrearsDisclosure?: RentArrearsDisclosure | null;
  dishonourReason?: string | null;
  rentRecomputationNote?: string | null;
  rentDishonourScaffold?: { bankChargeInr: number | null; bankChargeHint: string | null; voucherCreateHref: string | null } | null;
  depositStatus?: string | null;
  depositDeferredUntil?: string | null;
  depositRefNo?: string | null;
  depositRecordStatus?: string | null;
  depositRecordId?: string | null;
  hasDishonouredChequeOnDeposit?: boolean;
  cancellationStatus?: string | null;
  cancellationRef?: string | null;
  cancelledAt?: string | null;
}

export default function IomsReceiptDetail() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [gatewayTxnId, setGatewayTxnId] = useState<string | null>(null);

  const { data: receipt, isLoading, isError } = useQuery<IomsReceipt>({
    queryKey: ["/api/ioms/receipts", id],
    enabled: !!id,
  });
  const { getYardName } = useYardLabels();

  const m03RentReceipt = receipt ? isM03RentReceipt(receipt) : false;
  const linkedInvoiceId = m03RentReceipt ? receipt?.sourceRecordId?.trim() ?? "" : "";

  const { data: linkedInvoice } = useQuery<LinkedRentInvoice>({
    queryKey: ["/api/ioms/rent/invoices", linkedInvoiceId],
    queryFn: () => fetchApiGet<LinkedRentInvoice>(`/api/ioms/rent/invoices/${encodeURIComponent(linkedInvoiceId)}`),
    enabled: m03RentReceipt && Boolean(linkedInvoiceId),
  });

  const { data: assets = [] } = useQuery<{ id: string; assetId: string }[]>({
    queryKey: ["/api/ioms/assets"],
    enabled: m03RentReceipt || Boolean(receipt?.premisesAssetId),
  });
  const assetById = useMemo(
    () => Object.fromEntries(assets.map((a) => [a.id, a.assetId])),
    [assets],
  );

  const allotmentReferenceDisplay = useMemo(() => {
    if (!m03RentReceipt) return "";
    const fromApi = receipt?.allotmentReferenceNo?.trim();
    if (fromApi) return fromApi;
    if (linkedInvoice?.assetId) {
      return assetById[linkedInvoice.assetId]?.trim() || linkedInvoice.assetId;
    }
    return "";
  }, [m03RentReceipt, receipt?.allotmentReferenceNo, linkedInvoice, assetById]);

  const taLicenceId = useMemo(() => {
    if (!receipt) return null as string | null;
    const t = (receipt.payerType ?? "").trim();
    if ((t === "TraderLicence" || t === "TenantLicence") && receipt.payerRefId?.trim()) {
      return receipt.payerRefId.trim();
    }
    const u = receipt.unifiedEntityId ? parseUnifiedEntityId(receipt.unifiedEntityId) : null;
    if (u?.kind === "TA") return u.refId;
    return null;
  }, [receipt]);

  const { data: taLicence } = useQuery({
    queryKey: ["/api/ioms/traders/licences/detail", taLicenceId],
    queryFn: () => fetchApiGet<{ firmName: string }>(`/api/ioms/traders/licences/${taLicenceId}`),
    enabled: Boolean(taLicenceId),
  });

  const payerResolvedLabel = useMemo(() => {
    if (!receipt) return "—";
    if (taLicence?.firmName?.trim()) return taLicence.firmName.trim();
    return (receipt.payerDisplayName ?? receipt.payerName)?.trim() || "—";
  }, [receipt, taLicence?.firmName]);

  const unifiedEntityResolvedLabel = useMemo(() => {
    if (!receipt?.unifiedEntityId) return null as string | null;
    if (receipt.unifiedEntityDisplayName?.trim()) return receipt.unifiedEntityDisplayName.trim();
    return receipt.unifiedEntityId.trim();
  }, [receipt?.unifiedEntityId, receipt?.unifiedEntityDisplayName]);

  const sourceLabel = useMemo(() => {
    if (!receipt?.sourceModule) return "";
    const mod = receipt.sourceModule.trim();
    if (mod === "M-05-MANUAL" && receipt.manualReceiptTypeLedgerName?.trim()) {
      return `${mod} · ${receipt.manualReceiptTypeLedgerName.trim()}`;
    }
    if (mod === "M-03" && receipt.sourceInvoiceNo?.trim()) {
      const inv = receipt.sourceInvoiceNo.trim();
      const pm = receipt.sourceInvoicePeriodMonth?.trim();
      return pm ? `${mod} · ${inv} (${pm})` : `${mod} · ${inv}`;
    }
    return [mod, receipt.sourceRecordId?.trim()].filter(Boolean).join(" ");
  }, [
    receipt?.sourceModule,
    receipt?.sourceRecordId,
    receipt?.sourceInvoiceNo,
    receipt?.sourceInvoicePeriodMonth,
    receipt?.manualReceiptTypeLedgerName,
  ]);

  const premisesLabel = useMemo(() => {
    const pid = receipt?.premisesAssetId?.trim();
    if (!pid) return null;
    return assetById[pid] ?? pid;
  }, [receipt?.premisesAssetId, assetById]);

  const canMockPay = can("M-05", "Create");
  const canUpdate = can("M-05", "Update");
  const [dishonourOpen, setDishonourOpen] = useState(false);
  const [dishonourReason, setDishonourReason] = useState("");

  const initiatePaymentMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/ioms/receipts/${id}/payments/initiate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ gateway: "MockGateway" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json() as Promise<{ gatewayTxnId: string }>;
    },
    onSuccess: (data) => {
      setGatewayTxnId(data.gatewayTxnId);
      toast({ title: "Payment initiated", description: `gatewayTxnId: ${data.gatewayTxnId}` });
    },
    onError: (e: Error) => toast({ title: "Payment initiate failed", description: e.message, variant: "destructive" }),
  });

  const callbackPaidMutation = useMutation({
    mutationFn: async () => {
      if (!gatewayTxnId) throw new Error("No gatewayTxnId to callback");
      const res = await fetch(`/api/ioms/receipts/${id}/payments/dev-simulate-callback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ gatewayTxnId, status: "Paid", gatewayRef: "MOCK_REF" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onSuccess: () => {
      setGatewayTxnId(null);
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipts", id] });
      toast({ title: "Receipt marked as Paid (mock)", description: `Receipt updated.` });
    },
    onError: (e: Error) => toast({ title: "Callback failed", description: e.message, variant: "destructive" }),
  });

  const reverseMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error("Missing receipt id");
      const reason = dishonourReason.trim();
      if (reason.length < 5) throw new Error("Enter a short reason (min 5 characters)");
      const res = await fetch(`/api/ioms/receipts/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: "Reversed", dishonourReason: reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText);
      return data as IomsReceipt;
    },
    onSuccess: (data) => {
      setDishonourOpen(false);
      setDishonourReason("");
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipts", id] });
      toast({
        title: "Receipt reversed",
        description: data.rentRecomputationNote ? data.rentRecomputationNote : "Cheque/DD dishonour reversal recorded.",
      });
    },
    onError: (e: Error) => toast({ title: "Reverse failed", description: e.message, variant: "destructive" }),
  });

  const verifyUrl = useMemo(() => {
    if (!receipt?.receiptNo) return "";
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return `${origin}/verify/${encodeURIComponent(receipt.receiptNo)}`;
  }, [receipt?.receiptNo]);

  useEffect(() => {
    let cancelled = false;
    async function run() {
      if (!verifyUrl) return;
      try {
        const url = await QRCode.toDataURL(verifyUrl, { margin: 2, width: 256 });
        if (!cancelled) setQrDataUrl(url);
      } catch {
        if (!cancelled) setQrDataUrl("");
      }
    }
    run();
    return () => {
      cancelled = true;
    };
  }, [verifyUrl]);

  const downloadQrPng = () => {
    if (!qrDataUrl || !receipt?.receiptNo) return;
    const a = document.createElement("a");
    a.href = qrDataUrl;
    a.download = `${receipt.receiptNo}-qr.png`;
    a.click();
  };

  const downloadServerPdf = async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/ioms/receipts/${id}/pdf`, { credentials: "include" });
      if (!res.ok) {
        const t = await res.text();
        throw new Error(t || res.statusText);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `receipt-${(receipt?.receiptNo ?? id).replace(/[^\w.-]+/g, "_")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "PDF downloaded", description: "Server-generated receipt PDF." });
    } catch (e: unknown) {
      toast({
        title: "PDF failed",
        description: e instanceof Error ? e.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    if (!id) setLocation("/receipts/ioms");
  }, [id, setLocation]);

  if (!id) return null;
  if (isLoading || receipt === undefined) {
    return (
      <AppShell breadcrumbs={[{ label: "Receipts", href: "/receipts" }, { label: "IOMS Receipt" }]}>
        <Card>
          <CardContent className="p-6">
            <Skeleton className="h-8 w-48 mb-4" />
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      </AppShell>
    );
  }
  if (isError || !receipt) {
    return (
      <AppShell breadcrumbs={[{ label: "Receipts", href: "/receipts" }, { label: "IOMS Receipt" }]}>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">Receipt not found.</span>
            <Button variant="outline" size="sm" onClick={() => setLocation("/receipts/ioms")}>Back to list</Button>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Receipts", href: "/receipts" }, { label: receipt.receiptNo }]}>
      <Card className="receipt-print-content">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 min-w-0">
            <Receipt className="h-5 w-5 shrink-0" />
            <span className="font-mono text-base md:text-lg break-all">{receipt.receiptNo}</span>
          </CardTitle>
          <div className="flex flex-wrap gap-2 shrink-0 no-print">
            <Button variant="ghost" size="sm" onClick={() => setLocation("/receipts/ioms")}>
              <ArrowLeft className="h-4 w-4 mr-1" /> Back
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href={`/verify/${encodeURIComponent(receipt.receiptNo)}`} target="_blank" rel="noopener noreferrer">
                Public verify <ExternalLink className="h-4 w-4 ml-1" />
              </a>
            </Button>
            <Button variant="outline" size="sm" onClick={() => downloadServerPdf()}>
              <Download className="h-4 w-4 mr-1" /> {isReceiptCancelled(receipt.status, receipt.cancellationStatus) ? "Cancelled PDF" : "PDF"}
            </Button>
            {canUpdate &&
              !isReceiptCancelled(receipt.status, receipt.cancellationStatus) &&
              receipt.cancellationStatus !== "CancellationInProgress" &&
              (receipt.paymentMode === "Cheque" || receipt.paymentMode === "DD") &&
              (receipt.status === "Paid" || receipt.status === "Reconciled") && (
                <Button variant="destructive" size="sm" onClick={() => setDishonourOpen(true)}>
                  <Undo2 className="h-4 w-4 mr-1" /> Mark dishonoured
                </Button>
              )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {isReceiptCancelled(receipt.status, receipt.cancellationStatus) && (
            <Alert>
              <AlertTitle>Cancelled – Null and Void</AlertTitle>
              <AlertDescription>
                This receipt was cancelled{receipt.cancellationRef ? ` (${receipt.cancellationRef})` : ""}. Every print is the watermarked cancelled copy. Cancellation does not result in a refund.
              </AlertDescription>
            </Alert>
          )}
          <Dialog open={dishonourOpen} onOpenChange={setDishonourOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Mark cheque/DD dishonoured</DialogTitle>
              </DialogHeader>
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  This will set receipt status to <span className="font-medium text-foreground">Reversed</span> and, for rent
                  receipts, flip linked Paid invoices to <span className="font-medium text-foreground">Reversed</span> on
                  Outstanding dues, and post a{" "}
                  <span className="font-medium text-foreground">ChequeDishonour</span> entry in the rent deposit ledger (if
                  a prior collection exists).
                </p>
                <div className="space-y-1">
                  <Label>Reason *</Label>
                  <Input value={dishonourReason} onChange={(e) => setDishonourReason(e.target.value)} placeholder="e.g. Cheque bounced (insufficient funds)" />
                </div>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDishonourOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" variant="destructive" disabled={reverseMutation.isPending} onClick={() => reverseMutation.mutate()}>
                  {reverseMutation.isPending ? "Reversing…" : "Confirm dishonour"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {receipt.status === "Reversed" && (receipt.rentRecomputationNote || receipt.dishonourReason) ? (
            <Alert className="border-amber-500/40 bg-amber-500/5">
              <AlertTitle className="text-amber-950 dark:text-amber-100">Cheque/DD dishonour recorded</AlertTitle>
              <AlertDescription className="text-sm text-foreground space-y-2">
                {receipt.dishonourReason ? (
                  <div>
                    <span className="text-muted-foreground">Reason:</span> {receipt.dishonourReason}
                  </div>
                ) : null}
                {receipt.rentRecomputationNote ? (
                  <div className="text-muted-foreground">{receipt.rentRecomputationNote}</div>
                ) : null}
                {receipt.rentDishonourScaffold?.voucherCreateHref ? (
                  <p>
                    <Link className="text-primary font-medium hover:underline" href={receipt.rentDishonourScaffold.voucherCreateHref}>
                      Create bank charge voucher
                    </Link>
                    {receipt.rentDishonourScaffold.bankChargeInr != null ? (
                      <span className="text-muted-foreground"> ({formatInr(receipt.rentDishonourScaffold.bankChargeInr)})</span>
                    ) : null}
                  </p>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {receipt.rentArrearsDisclosure && receipt.sourceModule === "M-03" && receipt.sourceRecordId ? (
            <Alert className="border-amber-500/40 bg-amber-500/5">
              <AlertTitle className="text-amber-950 dark:text-amber-100">Rent arrears after prior dishonour</AlertTitle>
              <AlertDescription className="text-foreground space-y-2 text-sm">
                <p>
                  A previous receipt for this rent invoice was reversed (cheque/DD dishonour). Simple interest from
                  period end ({receipt.rentArrearsDisclosure.dueDateIso}) to this receipt date (
                  {receipt.rentArrearsDisclosure.asOfIso}) is indicative only: about{" "}
                  <strong>{formatInr(receipt.rentArrearsDisclosure.approxInterestInr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> over{" "}
                  {receipt.rentArrearsDisclosure.overdueDays} day(s) at {receipt.rentArrearsDisclosure.ratePercentPerAnnum}
                  % p.a. on principal {formatInr(receipt.rentArrearsDisclosure.principalInr, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. It is{" "}
                  <strong>not included</strong> in the receipt total above — confirm posting with finance.
                </p>
                <p className="flex flex-wrap gap-x-4 gap-y-1">
                  <Link
                    className="text-primary font-medium hover:underline"
                    href={`/rent/ioms/invoices/${encodeURIComponent(receipt.sourceRecordId)}`}
                  >
                    Open rent invoice
                  </Link>
                  {receipt.unifiedEntityId ? (
                    <Link
                      className="text-primary font-medium hover:underline"
                      href={`/rent/ioms/ledger?unifiedEntityId=${encodeURIComponent(receipt.unifiedEntityId)}`}
                    >
                      Rent deposit ledger
                    </Link>
                  ) : null}
                </p>
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">Collection location</span>
              <br />
              {getYardName(
                (receipt as { collectionLocationId?: string | null }).collectionLocationId || receipt.yardId,
              )}
            </div>
            {(receipt as { accountingLocationId?: string | null }).accountingLocationId &&
            (receipt as { accountingLocationId?: string | null }).accountingLocationId !==
              ((receipt as { collectionLocationId?: string | null }).collectionLocationId || receipt.yardId) ? (
              <div>
                <span className="text-muted-foreground">Accounting location</span>
                <br />
                {getYardName((receipt as { accountingLocationId?: string | null }).accountingLocationId!)}
              </div>
            ) : (
              <div>
                <span className="text-muted-foreground">Yard</span>
                <br />
                {getYardName(receipt.yardId)}
              </div>
            )}
            <div>
              <span className="text-muted-foreground">Revenue head (Tally)</span>
              <br />
              {receipt.manualReceiptTypeLedgerName?.trim() || receipt.revenueHead}
              {receipt.manualTallyLedgerName &&
              receipt.manualTallyLedgerName !== receipt.manualReceiptTypeLedgerName ? (
                <span className="text-muted-foreground text-xs block">Tally ledger: {receipt.manualTallyLedgerName}</span>
              ) : null}
            </div>
            {m03RentReceipt ? (
              <>
                <div>
                  <span className="text-muted-foreground">Payer</span>
                  <br />
                  {payerResolvedLabel}
                </div>
                <div>
                  <span className="text-muted-foreground">Licence No.</span>
                  <br />
                  {receipt.licenceNo?.trim() || "—"}
                </div>
                <div>
                  <span className="text-muted-foreground">Allotment Reference No.</span>
                  <br />
                  {allotmentReferenceDisplay || "—"}
                </div>
              </>
            ) : (
              <>
                <div>
                  <span className="text-muted-foreground">Payer</span>
                  <br />
                  {payerResolvedLabel}
                </div>
                <div>
                  <span className="text-muted-foreground">Licence No.</span>
                  <br />
                  {receipt.licenceNo?.trim() || "—"}
                </div>
              </>
            )}
            <div>
              <span className="text-muted-foreground">Status</span>
              <br />
              <Badge
                variant={
                  receipt.status === "Paid"
                    ? "default"
                    : receipt.status === "Reversed" || receipt.status === "Failed"
                      ? "destructive"
                      : "secondary"
                }
              >
                {receiptCancellationDisplayStatus(receipt.status, receipt.cancellationStatus)}
              </Badge>
            </div>
            {(receipt.depositStatus || receipt.paymentMode === "Cash" || receipt.paymentMode === "Cheque" || receipt.paymentMode === "DD") && (
              <div>
                <span className="text-muted-foreground">Bank deposit</span>
                <br />
                <Badge variant={depositStatusBadgeVariant(receipt.depositStatus)}>
                  {receipt.depositStatus ?? "—"}
                </Badge>
                {receipt.depositStatus === "NotCleared" ? (
                  <span className="text-destructive text-xs block mt-1">Cheque/DD not cleared after bank deposit</span>
                ) : null}
                {receipt.depositRefNo ? (
                  <span className="text-xs block mt-1">
                    Deposit ref:{" "}
                    {receipt.depositRecordId ? (
                      <Link className="text-primary hover:underline" href="/receipts/ioms/deposits">
                        {receipt.depositRefNo}
                      </Link>
                    ) : (
                      receipt.depositRefNo
                    )}
                    {receipt.depositRecordStatus ? (
                      <span className="text-muted-foreground"> ({receipt.depositRecordStatus})</span>
                    ) : null}
                  </span>
                ) : null}
                {receipt.hasDishonouredChequeOnDeposit ? (
                  <span className="text-destructive text-xs block mt-1">Linked deposit flagged for dishonoured cheque</span>
                ) : null}
                {receipt.depositDeferredUntil ? (
                  <span className="text-muted-foreground text-xs block mt-1">
                    Deferred until {receipt.depositDeferredUntil.slice(0, 10)}
                  </span>
                ) : null}
              </div>
            )}
            <div><span className="text-muted-foreground">Amount</span><br />{formatInr(receipt.amount)}</div>
            <div><span className="text-muted-foreground">CGST / SGST</span><br />{formatInr((receipt.cgst ?? 0))} / {formatInr((receipt.sgst ?? 0))}</div>
            <div><span className="text-muted-foreground">Total</span><br />{formatInr(receipt.totalAmount)}</div>
            <div><span className="text-muted-foreground">Payment mode</span><br />{receipt.paymentMode}</div>
            {receipt.gatewayRef && <div><span className="text-muted-foreground">Gateway ref</span><br />{receipt.gatewayRef}</div>}
            {receipt.chequeNo && <div><span className="text-muted-foreground">Cheque no</span><br />{receipt.chequeNo} {receipt.bankName ? `(${receipt.bankName})` : ""}</div>}
            {receipt.sourceModule && <div><span className="text-muted-foreground">Source</span><br />{sourceLabel}</div>}
            {premisesLabel ? (
              <div>
                <span className="text-muted-foreground">Premises</span>
                <br />
                {premisesLabel}
              </div>
            ) : null}
            {receipt.payerAddress ? (
              <div>
                <span className="text-muted-foreground">Payer address</span>
                <br />
                {receipt.payerAddress}
              </div>
            ) : null}
            {receipt.payerContact ? (
              <div>
                <span className="text-muted-foreground">Payer contact</span>
                <br />
                {receipt.payerContact}
              </div>
            ) : null}
            {receipt.applicationRef ? (
              <div>
                <span className="text-muted-foreground">Application ref</span>
                <br />
                {receipt.applicationRef}
              </div>
            ) : null}
            {receipt.narration ? (
              <div className="md:col-span-2">
                <span className="text-muted-foreground">Narration</span>
                <br />
                {receipt.narration}
              </div>
            ) : null}
            {receipt.unifiedEntityId && !m03RentReceipt ? (
              <div className="md:col-span-2">
                <span className="text-muted-foreground">Unified entity</span>
                <br />
                <span className="text-sm break-words">{unifiedEntityResolvedLabel ?? receipt.unifiedEntityId}</span>
              </div>
            ) : null}
            <div>
              <span className="text-muted-foreground">Receipt Generated On</span>
              <br />
              {formatReceiptGeneratedOnIst(receipt.generatedAt || receipt.createdAt)} by {receipt.createdByName?.trim() || receipt.createdBy}
            </div>
            {canMockPay && receipt.status === "Pending" && (
              <div className="md:col-span-2 no-print">
                <span className="text-muted-foreground">Payment (Mock)</span>
                <div className="flex flex-wrap gap-2 mt-2">
                  {!gatewayTxnId ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => initiatePaymentMutation.mutate()}
                      disabled={initiatePaymentMutation.isPending}
                    >
                      Initiate payment
                    </Button>
                  ) : (
                    <>
                      <div className="text-xs text-muted-foreground break-all pt-1">
                        gatewayTxnId: {gatewayTxnId}
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => callbackPaidMutation.mutate()}
                        disabled={callbackPaidMutation.isPending}
                      >
                        Simulate Paid
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
            <div className="md:col-span-2">
              <span className="text-muted-foreground">QR</span><br />
              <div className="flex flex-col md:flex-row md:items-center gap-4 mt-2">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Receipt QR code" className="h-40 w-40 border rounded" />
                ) : (
                  <div className="h-40 w-40 border rounded flex items-center justify-center text-muted-foreground">
                    <QrCode className="h-8 w-8" />
                  </div>
                )}
                <div className="space-y-2">
                  <div className="text-xs text-muted-foreground break-all">
                    {verifyUrl ? <>QR encodes public verify URL: <span className="font-mono">{verifyUrl}</span></> : "—"}
                  </div>
                  <div className="flex gap-2 flex-wrap no-print">
                    <Button size="sm" variant="outline" onClick={downloadQrPng} disabled={!qrDataUrl}>
                      <Download className="h-4 w-4 mr-1" /> Download QR (PNG)
                    </Button>
                    <Button size="sm" variant="outline" asChild>
                      <a href={verifyUrl} target="_blank" rel="noopener noreferrer">
                        Open verify link <ExternalLink className="h-4 w-4 ml-1" />
                      </a>
                    </Button>
                    {receipt.qrCodeUrl && (
                      <Button size="sm" variant="ghost" asChild>
                        <a href={receipt.qrCodeUrl} target="_blank" rel="noopener noreferrer">Legacy QR URL</a>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
            {receipt.pdfUrl && (
              <div className="md:col-span-2">
                <span className="text-muted-foreground">PDF</span><br />
                <a href={receipt.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-primary text-sm">Download PDF</a>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </AppShell>
  );
}
