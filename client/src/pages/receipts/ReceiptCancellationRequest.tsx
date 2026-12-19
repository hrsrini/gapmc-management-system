import { useEffect, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { formatInr } from "@/lib/formatInr";
import { formatReceiptGeneratedOnIst } from "@shared/receipt-generated-on";
import { CANCELLATION_REASON_CATEGORIES } from "@shared/receipt-cancellation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";

interface Actor {
  canInitiate: boolean;
  canView: boolean;
}

interface Check {
  key: string;
  label: string;
  passed: boolean;
  message: string;
}

interface Details {
  receiptNo: string;
  receiptDate: string;
  generatedAt: string;
  locationName: string;
  revenueHead: string;
  heads: Array<{ head: string; amount: number }>;
  payerName: string | null;
  licenceNo: string | null;
  paymentMode: string;
  chequeNo?: string | null;
  chequeDate?: string | null;
  bankName?: string | null;
  totalAmount: number;
  generatedByName: string;
  generatedByEmployeeId: string | null;
  accountingRef: string;
  status: string;
  depositStatus: string;
  ageDays: number;
  ageLimitDays: number;
}

interface Eligibility {
  eligible: boolean;
  blockMessage: string | null;
  checks: Check[];
  details: Details | null;
  existingRequestId: string | null;
}

interface RequestBundle {
  request: {
    id: string;
    receiptNo: string;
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
    status: string;
  };
  documents: Array<{ id: string; documentType: string; fileName: string }>;
}

export default function ReceiptCancellationRequest() {
  const [params] = useSearchParams();
  const editId = params.get("id");
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [receiptNo, setReceiptNo] = useState("");
  const [eligibility, setEligibility] = useState<Eligibility | null>(null);
  const [requestId, setRequestId] = useState<string | null>(editId);
  const [caseType, setCaseType] = useState("");
  const [reasonCategory, setReasonCategory] = useState("");
  const [reason, setReason] = useState("");
  const [explanation, setExplanation] = useState("");
  const [emailDate, setEmailDate] = useState("");
  const [applicationDate, setApplicationDate] = useState("");
  const [d1, setD1] = useState(false);
  const [d2, setD2] = useState(false);
  const [d3, setD3] = useState(false);
  const [d4, setD4] = useState(false);

  const { data: actor } = useQuery<Actor>({ queryKey: ["/api/ioms/receipt-cancellations/me"] });
  const { data: existing } = useQuery<RequestBundle>({
    queryKey: [`/api/ioms/receipt-cancellations/${editId}`],
    enabled: Boolean(editId),
  });

  useEffect(() => {
    if (!existing) return;
    setRequestId(existing.request.id);
    setReceiptNo(existing.request.receiptNo);
    setCaseType(existing.request.caseType ?? "");
    setReasonCategory(existing.request.reasonCategory ?? "");
    setReason(existing.request.reason ?? "");
    setExplanation(existing.request.employeeExplanation ?? "");
    setEmailDate(existing.request.emailDate ?? "");
    setApplicationDate(existing.request.applicationDate ?? "");
    setD1(existing.request.declarationNoMoney === true);
    setD2(existing.request.declarationNotDeposited === true);
    setD3(existing.request.declarationCheque === true);
    setD4(existing.request.declarationOnline === true);
  }, [existing]);

  const details = eligibility?.details;
  const cheque = details?.paymentMode === "Cheque" || details?.paymentMode === "DD";
  const online = details?.paymentMode === "Online";
  const formOpen = Boolean(eligibility?.eligible && details);

  const checkMutation = useMutation({
    mutationFn: async (no: string) => {
      const res = await fetch(`/api/ioms/receipt-cancellations/eligibility?receiptNo=${encodeURIComponent(no)}`, {
        credentials: "include",
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.message || body.error || "Eligibility check failed");
      return body as Eligibility;
    },
    onSuccess: (data) => {
      setEligibility(data);
      if (data.existingRequestId) setRequestId(data.existingRequestId);
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  useEffect(() => {
    if (existing?.request.receiptNo) checkMutation.mutate(existing.request.receiptNo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existing?.request.receiptNo]);

  const payload = useMemo(
    () => ({
      requestId: requestId ?? undefined,
      receiptNo,
      caseType,
      reasonCategory,
      reason,
      employeeExplanation: explanation,
      emailDate,
      applicationDate,
      declarationNoMoney: d1,
      declarationNotDeposited: d2,
      declarationCheque: d3,
      declarationOnline: d4,
    }),
    [requestId, receiptNo, caseType, reasonCategory, reason, explanation, emailDate, applicationDate, d1, d2, d3, d4],
  );

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ioms/receipt-cancellations", payload);
      return res.json() as Promise<{ id: string }>;
    },
    onSuccess: (row) => {
      setRequestId(row.id);
      qc.invalidateQueries({ queryKey: ["/api/ioms/receipt-cancellations"] });
      toast({ title: "Draft saved" });
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      const saved = await apiRequest("POST", "/api/ioms/receipt-cancellations", payload);
      const row = (await saved.json()) as { id: string };
      setRequestId(row.id);
      await apiRequest("POST", `/api/ioms/receipt-cancellations/${row.id}/submit`);
      return row.id;
    },
    onSuccess: (id) => {
      toast({ title: "Request submitted for verification" });
      setLocation(`/receipts/ioms/cancellation/${id}`);
    },
    onError: (e: Error) => toast({ title: e.message, variant: "destructive" }),
  });

  async function upload(documentType: string, file: File | undefined) {
    if (!file) return;
    let id = requestId;
    if (!id) {
      const saved = await apiRequest("POST", "/api/ioms/receipt-cancellations", payload);
      const row = (await saved.json()) as { id: string };
      id = row.id;
      setRequestId(id);
    }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("documentType", documentType);
    const res = await fetch(`/api/ioms/receipt-cancellations/${id}/documents`, {
      method: "POST",
      body: fd,
      credentials: "include",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.message || "Upload failed");
    }
    toast({ title: "Document uploaded" });
    qc.invalidateQueries({ queryKey: [`/api/ioms/receipt-cancellations/${id}`] });
  }

  if (actor && !actor.canInitiate) {
    return (
      <AppShell breadcrumbs={[{ label: "Receipt cancellation", href: "/receipts/ioms/cancellation" }, { label: "New request" }]}>
        <Card>
          <CardContent className="pt-6 text-sm">Only the Head Office Account Clerk can initiate a cancellation request.</CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Receipt cancellation", href: "/receipts/ioms/cancellation" }, { label: "New request" }]}>
      <Card className="mb-4">
        <CardHeader>
          <CardTitle>Section A — Receipt details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2 items-end">
            <div className="space-y-1 grow">
              <Label>Receipt number</Label>
              <Input value={receiptNo} onChange={(e) => setReceiptNo(e.target.value)} placeholder="GAPLMB/..." />
            </div>
            <Button onClick={() => checkMutation.mutate(receiptNo.trim())} disabled={!receiptNo.trim() || checkMutation.isPending}>
              {checkMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check eligibility"}
            </Button>
          </div>
          {details && (
            <div className="grid gap-2 sm:grid-cols-2 text-sm">
              <div>Receipt: {details.receiptNo}, {details.receiptDate}</div>
              <div>Location: {details.locationName}</div>
              <div>Type head: {details.revenueHead}</div>
              <div>Party: {details.payerName ?? "—"} {details.licenceNo ? `· ${details.licenceNo}` : ""}</div>
              <div>Mode and amount: {details.paymentMode}, {formatInr(details.totalAmount)}</div>
              {cheque && <div>Cheque: {details.chequeNo ?? "—"} {details.chequeDate ?? ""} {details.bankName ?? ""}</div>}
              <div>Generated by: {details.generatedByName}{details.generatedByEmployeeId ? `, ${details.generatedByEmployeeId}` : ""} on {formatReceiptGeneratedOnIst(details.generatedAt)}</div>
              <div>Accounting reference: {details.accountingRef}</div>
              <div>Receipt status: {details.status}, {details.depositStatus}</div>
              <div>Receipt age: {details.ageDays} days from the receipt date, against the {details.ageLimitDays}-day limit</div>
              {details.heads?.length > 1 && (
                <div className="sm:col-span-2">
                  {details.heads.map((h) => (
                    <div key={h.head}>{h.head}: {formatInr(h.amount)}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {eligibility && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle>Section B — Eligibility check</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {eligibility.checks.map((c) => (
              <div key={c.key} className="flex gap-2 text-sm">
                {c.passed ? <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" /> : <XCircle className="h-4 w-4 text-destructive mt-0.5" />}
                <div>
                  <div className="font-medium">{c.label}</div>
                  <div className="text-muted-foreground">{c.message}</div>
                </div>
              </div>
            ))}
            {!eligibility.eligible && (
              <div className="pt-2">
                <p className="text-sm text-destructive mb-2">{eligibility.blockMessage}</p>
                <Button variant="outline" onClick={() => setLocation("/receipts/ioms/cancellation")}>Back</Button>
              </div>
            )}
            {eligibility.eligible && <p className="text-sm text-green-700 font-medium">Eligible</p>}
          </CardContent>
        </Card>
      )}

      {formOpen && (
        <>
          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Section C — Request details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Case type</Label>
                <Select value={caseType} onValueChange={setCaseType}>
                  <SelectTrigger><SelectValue placeholder="Select case" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="A">A. Cash or cheque, nothing received</SelectItem>
                    <SelectItem value="B">B. Online payment not received</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Reason category</Label>
                <Select value={reasonCategory} onValueChange={setReasonCategory}>
                  <SelectTrigger><SelectValue placeholder="Select reason" /></SelectTrigger>
                  <SelectContent>
                    {CANCELLATION_REASON_CATEGORIES.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Detailed reason (minimum 20 characters)</Label>
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Employee’s explanation</Label>
                <Textarea value={explanation} onChange={(e) => setExplanation(e.target.value)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Date of employee’s email</Label>
                  <Input type="date" value={emailDate} onChange={(e) => setEmailDate(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label>Date of signed application</Label>
                  <Input type="date" value={applicationDate} onChange={(e) => setApplicationDate(e.target.value)} />
                </div>
              </div>
              <label className="flex gap-2 text-sm items-start">
                <Checkbox checked={d1} onCheckedChange={(v) => setD1(v === true)} />
                No money or cheque was received from the party named on the receipt.
              </label>
              <label className="flex gap-2 text-sm items-start">
                <Checkbox checked={d2} onCheckedChange={(v) => setD2(v === true)} />
                The receipt has not been deposited in the bank.
              </label>
              {cheque && (
                <label className="flex gap-2 text-sm items-start">
                  <Checkbox checked={d3} onCheckedChange={(v) => setD3(v === true)} />
                  The cheque was never received or has been returned to the party.
                </label>
              )}
              {online && (
                <label className="flex gap-2 text-sm items-start">
                  <Checkbox checked={d4} onCheckedChange={(v) => setD4(v === true)} />
                  The RTGS / NEFT amount was not received, and this has been verified in the bank statement.
                </label>
              )}
            </CardContent>
          </Card>

          <Card className="mb-4">
            <CardHeader>
              <CardTitle>Section D — Documents</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>Copy of the receipt is attached automatically as PDF when the draft is saved.</p>
              {existing?.documents?.map((d) => (
                <div key={d.id}>
                  <a className="text-primary underline" href={`/api/ioms/receipt-cancellations/documents/${d.id}`} target="_blank" rel="noreferrer">
                    {d.documentType}: {d.fileName}
                  </a>
                </div>
              ))}
              <div className="space-y-1">
                <Label>Employee’s email (PDF / JPG / PNG, up to 5 MB)</Label>
                <Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => upload("EmployeeEmail", e.target.files?.[0]).catch((err: Error) => toast({ title: err.message, variant: "destructive" }))} />
              </div>
              <div className="space-y-1">
                <Label>Signed physical application (PDF / JPG / PNG, up to 5 MB)</Label>
                <Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => upload("SignedApplication", e.target.files?.[0]).catch((err: Error) => toast({ title: err.message, variant: "destructive" }))} />
              </div>
              {online && (
                <div className="space-y-1">
                  <Label>Bank statement extract</Label>
                  <Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => upload("BankStatementExtract", e.target.files?.[0]).catch((err: Error) => toast({ title: err.message, variant: "destructive" }))} />
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
              Save draft
            </Button>
            <Button onClick={() => submitMutation.mutate()} disabled={submitMutation.isPending}>
              Submit
            </Button>
          </div>
        </>
      )}
    </AppShell>
  );
}
