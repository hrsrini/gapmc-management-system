import { useMemo, useState } from "react";
import { Link, useLocation, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { formatInr } from "@/lib/formatInr";
import { cancellationRequestStatusLabel } from "@shared/receipt-cancellation";
import { CheckCircle2, XCircle } from "lucide-react";

interface Actor {
  canInitiate: boolean;
  canVerify: boolean;
  canApprove: boolean;
}

interface Bundle {
  request: {
    id: string;
    requestNo: string | null;
    receiptId: string;
    receiptNo: string;
    status: string;
    caseType: string | null;
    reasonCategory: string | null;
    reason: string | null;
    employeeExplanation: string | null;
    emailDate: string | null;
    applicationDate: string | null;
    declarationNoMoney: boolean | null;
    declarationNotDeposited: boolean | null;
    declarationCheque: boolean | null;
    declarationOnline: boolean | null;
    verifierRemark: string | null;
    verifierChecklistJson: string | null;
    decisionReason: string | null;
    cancellationRef: string | null;
    reversalRef: string | null;
  };
  details: {
    payerName?: string | null;
    totalAmount?: number;
    heads?: Array<{ head: string; amount: number }>;
    locationName?: string;
    paymentMode?: string;
  } | null;
  checks: Array<{ key: string; label: string; passed: boolean; message: string }>;
  eligible: boolean;
  blockMessage: string | null;
  documents: Array<{ id: string; documentType: string; fileName: string }>;
  logs: Array<{ id: string; action: string; createdAt: string; remark: string | null; loginId: string | null }>;
  names: { initiatedBy: string | null; verifiedBy: string | null; decidedBy: string | null };
}

export default function ReceiptCancellationReview() {
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [remark, setRemark] = useState("");
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { data: actor } = useQuery<Actor>({ queryKey: ["/api/ioms/receipt-cancellations/me"] });
  const { data, isLoading } = useQuery<Bundle>({
    queryKey: [`/api/ioms/receipt-cancellations/${id}`],
    enabled: Boolean(id),
  });

  const checklistReady = ["documentsReadable", "documentsMatch", "declarationsPresent", "eligibilityGreen"].every(
    (k) => checklist[k] === true,
  );

  const refresh = () => {
    qc.invalidateQueries({ queryKey: [`/api/ioms/receipt-cancellations/${id}`] });
    qc.invalidateQueries({ queryKey: ["/api/ioms/receipt-cancellations"] });
  };

  const verifyMutation = useMutation({
    mutationFn: async (action: "verify" | "return" | "reject") => {
      await apiRequest("POST", `/api/ioms/receipt-cancellations/${id}/verify`, { action, remark, checklist });
    },
    onSuccess: () => {
      toast({ title: "Verification action recorded" });
      refresh();
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const decideMutation = useMutation({
    mutationFn: async (action: "approve" | "reject") => {
      await apiRequest("POST", `/api/ioms/receipt-cancellations/${id}/decide`, { action, reason: remark });
    },
    onSuccess: () => {
      toast({ title: "Decision recorded" });
      setConfirmOpen(false);
      refresh();
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const withdrawMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", `/api/ioms/receipt-cancellations/${id}/withdraw`);
    },
    onSuccess: () => {
      toast({ title: "Request withdrawn" });
      refresh();
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const checklistSaved = useMemo(() => {
    try {
      return data?.request.verifierChecklistJson ? (JSON.parse(data.request.verifierChecklistJson) as Record<string, boolean>) : null;
    } catch {
      return null;
    }
  }, [data?.request.verifierChecklistJson]);

  if (isLoading || !data) {
    return (
      <AppShell breadcrumbs={[{ label: "Receipt cancellation", href: "/receipts/ioms/cancellation" }, { label: "Request" }]}>
        <p className="text-sm text-muted-foreground">Loading request…</p>
      </AppShell>
    );
  }

  const req = data.request;
  return (
    <AppShell breadcrumbs={[{ label: "Receipt cancellation", href: "/receipts/ioms/cancellation" }, { label: req.requestNo ?? "Draft" }]}>
      <div className="flex items-center justify-between gap-2 mb-4">
        <div>
          <h1 className="text-xl font-semibold">{req.requestNo ?? "Draft request"}</h1>
          <p className="text-sm text-muted-foreground">{req.receiptNo}</p>
        </div>
        <Badge>{cancellationRequestStatusLabel(req.status)}</Badge>
      </div>

      <Card className="mb-4">
        <CardHeader><CardTitle>Receipt and request</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm">
          <div>Party: {data.details?.payerName ?? "—"}</div>
          <div>Amount: {formatInr(Number(data.details?.totalAmount ?? 0))}</div>
          <div>Location: {data.details?.locationName ?? "—"} · {data.details?.paymentMode ?? ""}</div>
          {(data.details?.heads ?? []).map((h) => (
            <div key={h.head}>{h.head}: {formatInr(h.amount)}</div>
          ))}
          <div>Case: {req.caseType ?? "—"} · {req.reasonCategory ?? "—"}</div>
          <div>Reason: {req.reason ?? "—"}</div>
          <div>Employee explanation: {req.employeeExplanation ?? "—"}</div>
          <div>Email date: {req.emailDate ?? "—"} · Application date: {req.applicationDate ?? "—"}</div>
          <div>Initiated by: {data.names.initiatedBy ?? "—"}</div>
          <div>Verified by: {data.names.verifiedBy ?? "—"} {req.verifierRemark ? `· ${req.verifierRemark}` : ""}</div>
          <div>Decided by: {data.names.decidedBy ?? "—"} {req.decisionReason ? `· ${req.decisionReason}` : ""}</div>
          {req.cancellationRef && <div>Cancellation ref: {req.cancellationRef} · Reversal: {req.reversalRef}</div>}
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Live eligibility check</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {data.checks.map((c) => (
            <div key={c.key} className="flex gap-2 text-sm">
              {c.passed ? <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" /> : <XCircle className="h-4 w-4 text-destructive mt-0.5" />}
              <div>
                <div className="font-medium">{c.label}</div>
                <div className="text-muted-foreground">{c.message}</div>
              </div>
            </div>
          ))}
          {!data.eligible && <p className="text-sm text-destructive">{data.blockMessage}</p>}
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm">
          {data.documents.map((d) => (
            <div key={d.id}>
              <a className="text-primary underline" href={`/api/ioms/receipt-cancellations/documents/${d.id}`} target="_blank" rel="noreferrer">
                {d.documentType}: {d.fileName}
              </a>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle>Action timeline</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm">
          {data.logs.map((log) => (
            <div key={log.id}>{log.createdAt} · {log.action} · {log.loginId ?? "—"}{log.remark ? ` · ${log.remark}` : ""}</div>
          ))}
        </CardContent>
      </Card>

      {checklistSaved && (
        <Card className="mb-4">
          <CardHeader><CardTitle>Accountant checklist</CardTitle></CardHeader>
          <CardContent className="text-sm space-y-1">
            {Object.entries(checklistSaved).map(([k, v]) => (
              <div key={k}>{v ? "✓" : "✗"} {k}</div>
            ))}
          </CardContent>
        </Card>
      )}

      {actor?.canInitiate && req.status === "PendingVerification" && (
        <Button variant="outline" onClick={() => withdrawMutation.mutate()}>Withdraw</Button>
      )}
      {actor?.canInitiate && (req.status === "Draft" || req.status === "Returned") && (
        <Button asChild>
          <Link href={`/receipts/ioms/cancellation/new?id=${encodeURIComponent(req.id)}`}>Edit and resubmit</Link>
        </Button>
      )}

      {actor?.canVerify && req.status === "PendingVerification" && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Verification</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {[
              ["documentsReadable", "Documents are readable and consistent with the reason"],
              ["documentsMatch", "Employee’s email and signed application match the receipt"],
              ["declarationsPresent", "Declarations are present"],
              ["eligibilityGreen", "Live eligibility check is green"],
            ].map(([key, label]) => (
              <label key={key} className="flex gap-2 text-sm items-start">
                <Checkbox checked={checklist[key] === true} onCheckedChange={(v) => setChecklist((c) => ({ ...c, [key]: v === true }))} />
                {label}
              </label>
            ))}
            <Label>Remark</Label>
            <Textarea value={remark} onChange={(e) => setRemark(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button disabled={!checklistReady || !data.eligible} onClick={() => verifyMutation.mutate("verify")}>Verify</Button>
              <Button variant="outline" onClick={() => verifyMutation.mutate("return")}>Return for correction</Button>
              <Button variant="destructive" onClick={() => verifyMutation.mutate("reject")}>Reject</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {actor?.canApprove && req.status === "VerifiedPendingApproval" && (
        <Card className="mt-4">
          <CardHeader><CardTitle>Final approval</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            <Label>Reason</Label>
            <Textarea value={remark} onChange={(e) => setRemark(e.target.value)} />
            <div className="flex gap-2">
              <Button disabled={!data.eligible} onClick={() => setConfirmOpen(true)}>Approve</Button>
              <Button variant="destructive" onClick={() => decideMutation.mutate("reject")}>Reject</Button>
            </div>
          </CardContent>
        </Card>
      )}

      {req.status === "ApprovedCancelled" && (
        <div className="flex flex-wrap gap-2 mt-4">
          <Button variant="outline" asChild>
            <a href={`/api/ioms/receipt-cancellations/${req.id}/record`}>Export cancellation record</a>
          </Button>
          <Button variant="outline" asChild>
            <a href={`/api/ioms/receipts/${req.receiptId}/pdf?inline=1`} target="_blank" rel="noreferrer">View cancelled receipt</a>
          </Button>
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm cancellation</DialogTitle>
          </DialogHeader>
          <p className="text-sm">
            Receipt {req.receiptNo}, party {data.details?.payerName ?? "—"}, amount {formatInr(Number(data.details?.totalAmount ?? 0))}.
            Cancellation never results in a refund.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>Back</Button>
            <Button onClick={() => decideMutation.mutate("approve")}>Approve and cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <div className="mt-4">
        <Button variant="ghost" onClick={() => setLocation("/receipts/ioms/cancellation")}>Back to list</Button>
      </div>
    </AppShell>
  );
}
