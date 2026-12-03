import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/context/AuthContext";
import { formatInr } from "@/lib/formatInr";
import { formatApiDateOrDateTime, formatYmdToDisplay } from "@/lib/dateFormat";
import {
  Eye,
  FileSpreadsheet,
  FileText,
  Landmark,
  Loader2,
  ShieldCheck,
  Undo2,
} from "lucide-react";

interface DepositLine {
  receiptId: string;
  receiptNo: string;
  payerName: string | null;
  paymentMode: string;
  amount: number;
  receiptCreatedAt?: string | null;
}

interface DepositTotals {
  receiptCount: number;
  cashSubtotal: number;
  chequeDdSubtotal: number;
  otherSubtotal: number;
  grandTotal: number;
}

interface DepositRecord {
  id: string;
  depositRefNo: string;
  yardId: string;
  depositDate: string;
  totalAmount: number;
  status: string;
  hasDishonouredCheque?: boolean;
  dishonourDate?: string | null;
  passbookReference?: string | null;
  passbookDate?: string | null;
  verifiedAt?: string | null;
  approvedAt?: string | null;
  bankAccount?: {
    bankName: string;
    accountNumber: string;
    branch?: string | null;
    ifscCode?: string | null;
  } | null;
  lines: DepositLine[];
  totals?: DepositTotals;
}

async function downloadBlob(url: string, fallbackName: string) {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string; message?: string }).error ?? (err as { message?: string }).message ?? res.statusText);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(cd);
  const filename = match?.[1] ?? fallbackName;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

function computeTotals(d: DepositRecord): DepositTotals {
  if (d.totals) return d.totals;
  let cashSubtotal = 0;
  let chequeDdSubtotal = 0;
  let otherSubtotal = 0;
  for (const line of d.lines ?? []) {
    const amt = Number(line.amount ?? 0);
    const mode = String(line.paymentMode ?? "").trim();
    if (mode === "Cash") cashSubtotal += amt;
    else if (mode === "Cheque" || mode === "DD") chequeDdSubtotal += amt;
    else otherSubtotal += amt;
  }
  return {
    receiptCount: d.lines?.length ?? 0,
    cashSubtotal,
    chequeDdSubtotal,
    otherSubtotal,
    grandTotal: cashSubtotal + chequeDdSubtotal + otherSubtotal,
  };
}

function bankLabel(d: DepositRecord): string {
  if (!d.bankAccount) return "—";
  return `${d.bankAccount.bankName} (${d.bankAccount.accountNumber})`;
}

export default function ReceiptDepositRegister() {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const tiers = user?.roles?.map((r) => r.tier) ?? [];
  const canVerify = tiers.includes("DV") || tiers.includes("DA") || tiers.includes("ADMIN");
  const canApprove = tiers.includes("DA") || tiers.includes("ADMIN");

  const [verifyId, setVerifyId] = useState<string | null>(null);
  const [passbookReference, setPassbookReference] = useState("");
  const [passbookDate, setPassbookDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<"pdf" | "xlsx" | null>(null);

  const MIN_REVERSE_REASON = 100;

  const { data: list = [], isLoading } = useQuery<DepositRecord[]>({
    queryKey: ["/api/ioms/receipt-deposits"],
  });

  const detailDeposit = useMemo(
    () => (detailId ? list.find((d) => d.id === detailId) ?? null : null),
    [detailId, list],
  );
  const reverseDeposit = useMemo(
    () => (reverseId ? list.find((d) => d.id === reverseId) ?? null : null),
    [reverseId, list],
  );

  const verifyMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/ioms/receipt-deposits/${verifyId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ passbookReference, passbookDate }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            res.statusText,
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits"] });
      toast({ title: "Deposit verified" });
      setVerifyId(null);
    },
    onError: (e: Error) => toast({ title: "Verify failed", description: e.message, variant: "destructive" }),
  });

  const approveMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/ioms/receipt-deposits/${id}/approve`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            res.statusText,
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits"] });
      toast({ title: "Deposit approved and settled" });
    },
    onError: (e: Error) => toast({ title: "Approve failed", description: e.message, variant: "destructive" }),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/ioms/receipt-deposits/${rejectId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ rejectionReason: rejectReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            res.statusText,
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits"] });
      toast({ title: "Deposit returned to DV" });
      setRejectId(null);
      setRejectReason("");
    },
    onError: (e: Error) => toast({ title: "Reject failed", description: e.message, variant: "destructive" }),
  });

  const reverseMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/ioms/receipt-deposits/${reverseId}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reversalReason: reverseReason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            res.statusText,
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits"] });
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits/undeposited"] });
      toast({ title: "Deposit reversed; receipts released for fresh deposit selection" });
      setReverseId(null);
      setReverseReason("");
    },
    onError: (e: Error) => toast({ title: "Reverse failed", description: e.message, variant: "destructive" }),
  });

  const runExport = async (id: string, format: "pdf" | "xlsx", refNo: string) => {
    setExportingId(id);
    setExportingFormat(format);
    try {
      const stamp = new Date().toLocaleDateString("en-GB").split("/").join("-");
      const safeRef = refNo.replace(/[^\w.-]+/g, "_");
      await downloadBlob(
        `/api/ioms/receipt-deposits/${encodeURIComponent(id)}/export?format=${format}`,
        `Deposit_Register_${safeRef}_${stamp}.${format === "pdf" ? "pdf" : "xlsx"}`,
      );
    } catch (e) {
      toast({
        title: "Export failed",
        description: e instanceof Error ? e.message : "Could not export",
        variant: "destructive",
      });
    } finally {
      setExportingId(null);
      setExportingFormat(null);
    }
  };

  const columns: ReportTableColumn[] = [
    { key: "depositRefNo", header: "Deposit ref." },
    { key: "depositDate", header: "Date" },
    { key: "bank", header: "Bank account" },
    { key: "_amount", header: "Amount" },
    { key: "_status", header: "Status" },
    { key: "_flags", header: "Flags" },
    { key: "receiptCount", header: "Receipts" },
    { key: "_actions", header: "Actions" },
  ];

  const sourceRows = useMemo(
    () =>
      list.map((d) => {
        const canReversePending = canVerify && d.status === "DepositedPendingVerification";
        const canReverseApproved = canApprove && d.status === "ApprovedSettled";
        return {
          id: d.id,
          depositRefNo: d.depositRefNo,
          depositDate: d.depositDate.slice(0, 10),
          bank: bankLabel(d),
          _amount: formatInr(d.totalAmount),
          status: d.status,
          _status: <Badge variant="secondary">{d.status}</Badge>,
          _flags: d.hasDishonouredCheque ? (
            <Badge variant="destructive">Dishonoured cheque</Badge>
          ) : (
            "—"
          ),
          receiptCount: String(d.lines?.length ?? 0),
          _actions: (
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" onClick={() => setDetailId(d.id)}>
                <Eye className="h-3.5 w-3.5 mr-1" />
                View
              </Button>
              {canVerify && d.status === "DepositedPendingVerification" && (
                <Button size="sm" variant="outline" onClick={() => setVerifyId(d.id)}>
                  <ShieldCheck className="h-3.5 w-3.5 mr-1" />
                  Verify
                </Button>
              )}
              {canApprove && d.status === "VerifiedPendingApproval" && (
                <>
                  <Button
                    size="sm"
                    onClick={() => approveMutation.mutate(d.id)}
                    disabled={approveMutation.isPending}
                  >
                    Approve
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => setRejectId(d.id)}>
                    Reject
                  </Button>
                </>
              )}
              {(canReversePending || canReverseApproved) && (
                <Button size="sm" variant="outline" onClick={() => setReverseId(d.id)}>
                  <Undo2 className="h-3.5 w-3.5 mr-1" />
                  Reverse
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={exportingId === d.id}
                onClick={() => runExport(d.id, "pdf", d.depositRefNo)}
              >
                {exportingId === d.id && exportingFormat === "pdf" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                ) : (
                  <FileText className="h-3.5 w-3.5 mr-1" />
                )}
                Export to PDF
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={exportingId === d.id}
                onClick={() => runExport(d.id, "xlsx", d.depositRefNo)}
              >
                {exportingId === d.id && exportingFormat === "xlsx" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                ) : (
                  <FileSpreadsheet className="h-3.5 w-3.5 mr-1" />
                )}
                Export to Excel
              </Button>
            </div>
          ),
        };
      }),
    [list, canVerify, canApprove, approveMutation, exportingId, exportingFormat],
  );

  const detailTotals = detailDeposit ? computeTotals(detailDeposit) : null;

  return (
    <AppShell breadcrumbs={[{ label: "Receipts", href: "/receipts/ioms" }, { label: "Deposit register" }]}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Landmark className="h-5 w-5" />
            Deposit register (DV / DA workflow)
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <ClientDataGrid
              columns={columns}
              sourceRows={sourceRows}
              defaultSortKey="depositDate"
              defaultSortDir="desc"
              emptyMessage="No deposits."
            />
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(detailId)} onOpenChange={(o) => !o && setDetailId(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Deposit details — receipt-wise view</DialogTitle>
          </DialogHeader>
          {detailDeposit ? (
            <div className="space-y-4 text-sm">
              <div className="grid gap-2 sm:grid-cols-2 rounded-md border bg-muted/20 p-3">
                <div>
                  <span className="text-muted-foreground">Deposit Ref. No.</span>
                  <div className="font-medium">{detailDeposit.depositRefNo}</div>
                </div>
                <div>
                  <span className="text-muted-foreground">Deposit Date</span>
                  <div className="font-medium">
                    {formatYmdToDisplay(detailDeposit.depositDate.slice(0, 10))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-muted-foreground">Bank Account</span>
                  <div className="font-medium">{bankLabel(detailDeposit)}</div>
                  {detailDeposit.bankAccount?.branch || detailDeposit.bankAccount?.ifscCode ? (
                    <div className="text-muted-foreground text-xs mt-0.5">
                      {[detailDeposit.bankAccount.branch, detailDeposit.bankAccount.ifscCode]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  ) : null}
                </div>
                <div>
                  <span className="text-muted-foreground">Status</span>
                  <div>
                    <Badge variant="secondary">{detailDeposit.status}</Badge>
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground">Passbook ref.</span>
                  <div className="font-medium">
                    {detailDeposit.passbookReference?.trim() || "—"}
                    {detailDeposit.passbookDate
                      ? ` (${formatYmdToDisplay(detailDeposit.passbookDate.slice(0, 10))})`
                      : ""}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="py-2 pr-2">Receipt No.</th>
                      <th className="py-2 pr-2">Receipt Date</th>
                      <th className="py-2 pr-2">Payer Name</th>
                      <th className="py-2 pr-2">Payment Mode</th>
                      <th className="py-2 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(detailDeposit.lines ?? []).map((line) => (
                      <tr key={line.receiptId} className="border-b align-top">
                        <td className="py-2 pr-2 font-medium">{line.receiptNo}</td>
                        <td className="py-2 pr-2 whitespace-nowrap">
                          {line.receiptCreatedAt
                            ? formatApiDateOrDateTime(line.receiptCreatedAt)
                            : "—"}
                        </td>
                        <td className="py-2 pr-2">{line.payerName ?? "—"}</td>
                        <td className="py-2 pr-2">{line.paymentMode}</td>
                        <td className="py-2 text-right tabular-nums">{formatInr(line.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detailTotals ? (
                <div className="rounded-md border p-3 space-y-1 text-sm">
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Total receipts</span>
                    <span className="font-medium">{detailTotals.receiptCount}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Sub Total — Cash</span>
                    <span className="tabular-nums">{formatInr(detailTotals.cashSubtotal)}</span>
                  </div>
                  <div className="flex justify-between gap-4">
                    <span className="text-muted-foreground">Sub Total — Cheque / DD</span>
                    <span className="tabular-nums">{formatInr(detailTotals.chequeDdSubtotal)}</span>
                  </div>
                  {detailTotals.otherSubtotal > 0 ? (
                    <div className="flex justify-between gap-4">
                      <span className="text-muted-foreground">Sub Total — Other</span>
                      <span className="tabular-nums">{formatInr(detailTotals.otherSubtotal)}</span>
                    </div>
                  ) : null}
                  <div className="flex justify-between gap-4 border-t pt-2 font-semibold">
                    <span>Grand Total Deposit Amount</span>
                    <span className="tabular-nums">{formatInr(detailTotals.grandTotal)}</span>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <Loader2 className="h-6 w-6 animate-spin" />
          )}
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDetailId(null)}>
              Close
            </Button>
            {detailDeposit ? (
              <>
                <Button
                  variant="outline"
                  disabled={exportingId === detailDeposit.id}
                  onClick={() => runExport(detailDeposit.id, "pdf", detailDeposit.depositRefNo)}
                >
                  <FileText className="h-4 w-4 mr-1" />
                  Export to PDF
                </Button>
                <Button
                  variant="outline"
                  disabled={exportingId === detailDeposit.id}
                  onClick={() => runExport(detailDeposit.id, "xlsx", detailDeposit.depositRefNo)}
                >
                  <FileSpreadsheet className="h-4 w-4 mr-1" />
                  Export to Excel
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(verifyId)} onOpenChange={(o) => !o && setVerifyId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Verify deposit (DV)</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Passbook / statement reference *</Label>
              <Input value={passbookReference} onChange={(e) => setPassbookReference(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Passbook date *</Label>
              <Input type="date" value={passbookDate} onChange={(e) => setPassbookDate(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVerifyId(null)}>
              Cancel
            </Button>
            <Button disabled={verifyMutation.isPending || !passbookReference.trim()} onClick={() => verifyMutation.mutate()}>
              {verifyMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Mark verified"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rejectId)} onOpenChange={(o) => !o && setRejectId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject deposit (DA)</DialogTitle>
          </DialogHeader>
          <div className="space-y-1">
            <Label>Reason *</Label>
            <Input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={rejectMutation.isPending || !rejectReason.trim()}
              onClick={() => rejectMutation.mutate()}
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reverseId)} onOpenChange={(o) => !o && setReverseId(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {reverseDeposit?.status === "DepositedPendingVerification"
                ? "Reverse deposit (DV — before verification)"
                : "Reverse approved deposit (DA)"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            {reverseDeposit ? (
              <p className="text-muted-foreground">
                {reverseDeposit.depositRefNo} · {bankLabel(reverseDeposit)} ·{" "}
                {formatInr(reverseDeposit.totalAmount)}
              </p>
            ) : null}
            {reverseDeposit?.status === "DepositedPendingVerification" ? (
              <p className="rounded-md border bg-muted/30 p-2 text-muted-foreground">
                Linked receipts will be released to Undeposited so they can be selected again for a
                fresh deposit. Deposit lines are retained for audit.
              </p>
            ) : null}
            <div className="space-y-1">
              <Label>Reversal reason (min {MIN_REVERSE_REASON} characters) *</Label>
              <textarea
                className="flex min-h-[120px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {reverseReason.trim().length}/{MIN_REVERSE_REASON} characters
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReverseId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={reverseMutation.isPending || reverseReason.trim().length < MIN_REVERSE_REASON}
              onClick={() => reverseMutation.mutate()}
            >
              {reverseMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Reverse deposit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
