import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TraderLicenceSearchSelect } from "@/components/selects/trader-licence-search-select";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, ArrowLeft, Wallet, Plus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Link, useSearchParams } from "wouter";
import { formatInr } from "@/lib/formatInr";
import { useAuth } from "@/context/AuthContext";
import { formatYmdToDisplay } from "@/lib/dateFormat";

interface LedgerEntry {
  id: string;
  traderLicenceId: string;
  yardId: string;
  entryDate: string;
  entryType: string;
  amountInr: number;
  receiptId?: string | null;
  sourceModule?: string | null;
  sourceRecordId?: string | null;
  createdAt?: string | null;
  transactionRef?: string;
  tallyHeadLabel?: string;
  debitInr?: number | null;
  creditInr?: number | null;
  balanceAfter?: number;
  receiptNo?: string | null;
  sourceLabel?: string;
}

interface LedgerResponse {
  traderLicenceId: string;
  balance: number;
  deposited?: number;
  adjusted?: number;
  refunded?: number;
  available?: number;
  refundCount?: number;
  belowThreshold?: boolean;
  thresholdInr?: number;
  entries: LedgerEntry[];
}

type TypeFilter = "All" | "Deposit" | "Adjustment" | "Refund";

function newClientRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function typeBadgeVariant(t: string): "default" | "secondary" | "outline" | "destructive" {
  if (t === "Deposit") return "default";
  if (t === "Refund") return "destructive";
  return "secondary";
}

export default function MarketAdvanceLedger() {
  const { can } = useAuth();
  const canRead = can("M-04", "Read");
  const canCreate = can("M-04", "Create");
  const { toast } = useToast();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();
  const traderFromUrl = searchParams.get("traderLicenceId")?.trim() ?? "";

  const [traderLicenceId, setTraderLicenceId] = useState(traderFromUrl);
  const [depositAmount, setDepositAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState("Cash");
  const [chequeUtr, setChequeUtr] = useState("");
  const [depositRemarks, setDepositRemarks] = useState("");
  const [refundAmount, setRefundAmount] = useState("");
  const [refundMode, setRefundMode] = useState("Cash");
  const [refundChequeUtr, setRefundChequeUtr] = useState("");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("All");
  /** Stable per in-flight click so double-submit hits server idempotency. */
  const depositRequestIdRef = useRef<string | null>(null);
  const refundRequestIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (traderFromUrl) setTraderLicenceId(traderFromUrl);
  }, [traderFromUrl]);

  const url = useMemo(() => {
    if (!traderLicenceId.trim()) return null;
    const u = new URL("/api/ioms/market/advance-ledger", window.location.origin);
    u.searchParams.set("traderLicenceId", traderLicenceId.trim());
    return u.pathname + u.search;
  }, [traderLicenceId]);

  const { data, isLoading, isError } = useQuery<LedgerResponse>({
    queryKey: [url ?? "no-trader-selected"],
    enabled: canRead && Boolean(url),
  });

  const available = Number(data?.available ?? data?.balance ?? 0);
  const deposited = Number(data?.deposited ?? 0);
  const adjusted = Number(data?.adjusted ?? 0);
  const refunded = Number(data?.refunded ?? 0);

  const depositMutation = useMutation({
    mutationFn: async () => {
      const amt = Number(depositAmount);
      if (!traderLicenceId.trim()) throw new Error("Select a trader first.");
      if (!Number.isFinite(amt) || amt <= 0) throw new Error("Deposit amount must be > 0.");
      if (!depositRequestIdRef.current) depositRequestIdRef.current = newClientRequestId();
      const payload: Record<string, unknown> = {
        traderLicenceId: traderLicenceId.trim(),
        amountInr: amt,
        paymentMode,
        clientRequestId: depositRequestIdRef.current,
        remarks: depositRemarks.trim() || undefined,
      };
      if (chequeUtr.trim()) {
        if (paymentMode === "Cash") payload.utrNo = chequeUtr.trim();
        else payload.chequeNo = chequeUtr.trim();
      }
      const res = await fetch("/api/ioms/market/advance-ledger/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? res.statusText);
      return body as { receiptId?: string; receiptNo?: string; transactionRef?: string };
    },
    onSuccess: (body) => {
      depositRequestIdRef.current = null;
      if (url) qc.invalidateQueries({ queryKey: [url] });
      setDepositAmount("");
      setChequeUtr("");
      setDepositRemarks("");
      toast({
        title: "Deposit recorded",
        description: body.receiptNo
          ? `Deposit receipt ${body.receiptNo} generated.`
          : body.transactionRef
            ? `Ref ${body.transactionRef}`
            : undefined,
      });
    },
    onError: (e: Error) => {
      // Keep request id so a retry of the same click is idempotent; clear if user edits amount later.
      toast({ title: "Deposit failed", description: e.message, variant: "destructive" });
    },
  });

  const refundMutation = useMutation({
    mutationFn: async () => {
      const amt = Number(refundAmount);
      if (!traderLicenceId.trim()) throw new Error("Select a trader first.");
      if (!Number.isFinite(amt) || amt <= 0) throw new Error("Refund amount must be > 0.");
      if (amt > available + 0.01) {
        throw new Error(`Refund cannot exceed unadjusted balance (${formatInr(available)}).`);
      }
      if (!refundRequestIdRef.current) refundRequestIdRef.current = newClientRequestId();
      const payload: Record<string, unknown> = {
        traderLicenceId: traderLicenceId.trim(),
        amountInr: amt,
        paymentMode: refundMode,
        clientRequestId: refundRequestIdRef.current,
      };
      if (refundChequeUtr.trim()) {
        if (refundMode === "Cash") payload.utrNo = refundChequeUtr.trim();
        else payload.chequeNo = refundChequeUtr.trim();
      }
      const res = await fetch("/api/ioms/market/advance-ledger/refund", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? res.statusText);
      return body as { receiptId?: string; receiptNo?: string; transactionRef?: string };
    },
    onSuccess: (body) => {
      refundRequestIdRef.current = null;
      if (url) qc.invalidateQueries({ queryKey: [url] });
      setRefundAmount("");
      setRefundChequeUtr("");
      toast({
        title: "Refund recorded",
        description: body.receiptNo
          ? `Refund Receipt ${body.receiptNo} generated.`
          : undefined,
      });
    },
    onError: (e: Error) => toast({ title: "Refund failed", description: e.message, variant: "destructive" }),
  });

  useEffect(() => {
    depositRequestIdRef.current = null;
  }, [depositAmount, paymentMode, traderLicenceId]);

  useEffect(() => {
    refundRequestIdRef.current = null;
  }, [refundAmount, refundMode, traderLicenceId]);

  const cols: ReportTableColumn[] = useMemo(
    () => [
      { key: "entryDate", header: "Date" },
      { key: "entryType", header: "Type" },
      { key: "transactionRef", header: "Transaction ref" },
      { key: "tallyHeadLabel", header: "Tally head (trader-wise)" },
      { key: "_debit", header: "Debit (₹)" },
      { key: "_credit", header: "Credit (₹)" },
      { key: "_balance", header: "Balance (₹)" },
      { key: "_receipt", header: "Receipt" },
      { key: "sourceLabel", header: "Source" },
    ],
    [],
  );

  const filteredEntries = useMemo(() => {
    const list = data?.entries ?? [];
    if (typeFilter === "All") return list;
    return list.filter((e) => e.entryType === typeFilter);
  }, [data?.entries, typeFilter]);

  const rows = useMemo((): Record<string, unknown>[] => {
    return filteredEntries.map((e) => ({
      id: e.id,
      entryDate: formatYmdToDisplay(String(e.entryDate ?? "").slice(0, 10)),
      entryType: <Badge variant={typeBadgeVariant(e.entryType)}>{e.entryType}</Badge>,
      transactionRef: e.transactionRef || "—",
      tallyHeadLabel: e.tallyHeadLabel || "—",
      _debit: e.debitInr != null && e.debitInr > 0 ? formatInr(e.debitInr) : "—",
      _credit: e.creditInr != null && e.creditInr > 0 ? formatInr(e.creditInr) : "—",
      _balance: formatInr(Number(e.balanceAfter ?? 0)),
      _receipt: e.receiptId ? (
        <Link className="text-primary hover:underline text-sm" href={`/receipts/ioms/${e.receiptId}`}>
          View
        </Link>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
      sourceLabel: e.sourceLabel ?? e.sourceRecordId ?? "—",
      _typeRaw: e.entryType,
    }));
  }, [filteredEntries]);

  const refundPreview = Number(refundAmount);
  const refundValid = Number.isFinite(refundPreview) && refundPreview > 0;
  const balanceAfterRefund = refundValid ? Math.max(0, available - refundPreview) : available;

  if (!canRead) {
    return (
      <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "Advance ledger" }]}>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">M-04 Read permission required.</span>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "Advance ledger" }]}>
      <div className="space-y-4">
        <Button asChild variant="default" size="sm" className="bg-orange-600 hover:bg-orange-700">
          <Link href="/market/transactions">
            <ArrowLeft className="h-4 w-4 mr-1" /> Back
          </Link>
        </Button>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5" />
              Market fee advance ledger
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Advance Market Fee is held under Individual Deposit (Market Fee) against the trader. It moves to Market
              Fee only when an approved purchase generates a fee, and any unadjusted balance can be refunded.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
              <div className="space-y-1 md:col-span-2">
                <Label>Trader licence</Label>
                <TraderLicenceSearchSelect
                  value={traderLicenceId}
                  onValueChange={setTraderLicenceId}
                  placeholder="Select trader"
                />
              </div>
              <div className="space-y-1">
                <Label>Available advance balance</Label>
                <Input
                  readOnly
                  className="bg-muted font-semibold"
                  value={traderLicenceId ? formatInr(available) : "—"}
                />
                {traderLicenceId && data?.belowThreshold ? (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    Low balance: below {formatInr(Number(data.thresholdInr ?? 0))}
                  </p>
                ) : null}
              </div>
            </div>

            {traderLicenceId ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Total deposited</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-xl font-semibold">{formatInr(deposited)}</div>
                    <p className="text-xs text-muted-foreground mt-1">Individual Deposit (Market Fee)</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Adjusted against Market Fee</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-xl font-semibold">− {formatInr(adjusted)}</div>
                    <p className="text-xs text-muted-foreground mt-1">Approved purchases only</p>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Refunded to trader</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-xl font-semibold">− {formatInr(refunded)}</div>
                    <p className="text-xs text-muted-foreground mt-1">Unadjusted balance only</p>
                  </CardContent>
                </Card>
                <Card className="bg-primary/5 border-primary/20">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium text-muted-foreground">Available balance</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-xl font-semibold">{formatInr(available)}</div>
                    <p className="text-xs text-muted-foreground mt-1">Deposits − Adjustments − Refunds</p>
                  </CardContent>
                </Card>
              </div>
            ) : null}

            {canCreate && (
              <Card className="border-muted">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Plus className="h-4 w-4" /> Deposit
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                    <div className="space-y-1">
                      <Label>Amount (₹)</Label>
                      <Input type="number" value={depositAmount} onChange={(e) => setDepositAmount(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Mode</Label>
                      <Select value={paymentMode} onValueChange={setPaymentMode}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Cash">Cash</SelectItem>
                          <SelectItem value="Cheque">Cheque</SelectItem>
                          <SelectItem value="DD">DD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Cheque / UTR no.</Label>
                      <Input value={chequeUtr} onChange={(e) => setChequeUtr(e.target.value)} placeholder="Optional" />
                    </div>
                    <div className="space-y-1">
                      <Label>Remarks (optional)</Label>
                      <Input value={depositRemarks} onChange={(e) => setDepositRemarks(e.target.value)} />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Tally posting: Dr Cash / Bank · Cr Individual Deposit (Market Fee). Not credited to Market Fee until
                    an approved purchase adjusts the advance. A unique deposit reference and MFD receipt are generated.
                  </p>
                  <Button
                    type="button"
                    disabled={depositMutation.isPending || !traderLicenceId.trim()}
                    onClick={() => depositMutation.mutate()}
                  >
                    {depositMutation.isPending ? "Recording..." : "Record deposit"}
                  </Button>
                </CardContent>
              </Card>
            )}

            {canCreate && (
              <Card className="border-muted">
                <CardHeader>
                  <CardTitle className="text-base flex items-center justify-between gap-2 flex-wrap">
                    <span>Refund (advance payout)</span>
                    <span className="text-sm font-normal text-muted-foreground">
                      Max refundable now: {formatInr(available)}
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                    <div className="space-y-1">
                      <Label>Refund amount (₹)</Label>
                      <Input type="number" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} />
                    </div>
                    <div className="space-y-1">
                      <Label>Refund mode</Label>
                      <Select value={refundMode} onValueChange={setRefundMode}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Cash">Cash</SelectItem>
                          <SelectItem value="Cheque">Cheque</SelectItem>
                          <SelectItem value="DD">DD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label>Cheque / UTR no.</Label>
                      <Input
                        value={refundChequeUtr}
                        onChange={(e) => setRefundChequeUtr(e.target.value)}
                        placeholder="Optional"
                      />
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!traderLicenceId.trim() || available <= 0}
                        onClick={() => setRefundAmount(String(available))}
                      >
                        Refund full balance
                      </Button>
                    </div>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Balance before: {formatInr(available)} · Refund:{" "}
                    {refundValid ? formatInr(refundPreview) : formatInr(0)} · Balance after:{" "}
                    {formatInr(balanceAfterRefund)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Only unadjusted balance can be refunded; amounts already adjusted against Market Fee cannot. Dr
                    Individual Deposit (Market Fee) · Cr Cash / Bank. Duplicate submissions are blocked.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={refundMutation.isPending || !traderLicenceId.trim() || available <= 0}
                    onClick={() => refundMutation.mutate()}
                  >
                    {refundMutation.isPending ? "Recording..." : "Record refund"}
                  </Button>
                </CardContent>
              </Card>
            )}

            {!traderLicenceId ? (
              <div className="text-sm text-muted-foreground">Select a trader to view ledger entries.</div>
            ) : isError ? (
              <Card className="bg-destructive/10 border-destructive/20">
                <CardContent className="p-6 flex items-center gap-3">
                  <AlertCircle className="h-5 w-5 text-destructive" />
                  <span className="text-destructive">Failed to load advance ledger.</span>
                </CardContent>
              </Card>
            ) : isLoading ? (
              <Skeleton className="h-64 w-full" />
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1">
                  {(["All", "Deposit", "Adjustment", "Refund"] as const).map((t) => (
                    <Button
                      key={t}
                      size="sm"
                      variant={typeFilter === t ? "default" : "outline"}
                      onClick={() => setTypeFilter(t)}
                    >
                      {t}
                    </Button>
                  ))}
                </div>
                <ClientDataGrid
                  columns={cols}
                  sourceRows={rows}
                  searchKeys={["entryDate", "transactionRef", "tallyHeadLabel", "sourceLabel"]}
                  defaultSortKey="entryDate"
                  defaultSortDir="desc"
                  emptyMessage="No advance ledger entries."
                />
                <p className="text-sm text-muted-foreground">
                  Totals · Closing advance balance · Debit {formatInr(adjusted + refunded)} · Credit{" "}
                  {formatInr(deposited)} · Balance {formatInr(available)}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
