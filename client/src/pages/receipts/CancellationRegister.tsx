import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import { CANCELLATION_REQUEST_STATUSES, cancellationRequestStatusLabel } from "@shared/receipt-cancellation";
import { formatInr } from "@/lib/formatInr";
import { formatApiDateOrDateTime } from "@/lib/dateFormat";

interface RegisterRow {
  id: string;
  requestNo: string | null;
  cancellationRef: string | null;
  receiptId: string;
  receiptNo: string;
  receiptDate: string;
  payerName: string | null;
  revenueHead: string | null;
  paymentMode: string | null;
  totalAmount: number | null;
  reason: string | null;
  locationId: string | null;
  locationName: string | null;
  initiatedByName: string | null;
  initiatedAt: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  cancelledAt: string | null;
  reversalRef: string | null;
  status: string;
}

export default function CancellationRegister() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [locationId, setLocationId] = useState("all");
  const [status, setStatus] = useState("all");
  const [revenueHead, setRevenueHead] = useState("");
  const [user, setUser] = useState("");
  const [q, setQ] = useState("");
  const { data: yards = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ["/api/yards"] });

  const params = new URLSearchParams({ scope: "register" });
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (locationId !== "all") params.set("locationId", locationId);
  if (status !== "all") params.set("status", status);
  if (revenueHead.trim()) params.set("revenueHead", revenueHead.trim());
  if (user.trim()) params.set("user", user.trim());
  if (q.trim()) params.set("q", q.trim());
  const url = `/api/ioms/receipt-cancellations?${params.toString()}`;
  const { data: rows = [], isLoading, error } = useQuery<RegisterRow[]>({ queryKey: [url] });

  const columns: ReportTableColumn[] = useMemo(
    () => [
      { key: "_ref", header: "Cancellation ref" },
      { key: "_receipt", header: "Original receipt" },
      { key: "payerName", header: "Party / payer" },
      { key: "_head", header: "Type head" },
      { key: "_amount", header: "Amount" },
      { key: "reason", header: "Reason" },
      { key: "_initiated", header: "Initiated by" },
      { key: "_verified", header: "Verified by" },
      { key: "_decided", header: "Approved or rejected by" },
      { key: "cancelledAt", header: "Date of cancellation" },
      { key: "reversalRef", header: "Reversal ref" },
      { key: "_status", header: "Status" },
      { key: "_actions", header: "Actions" },
    ],
    [],
  );

  const sourceRows = rows.map((r) => ({
    id: r.id,
    _ref: (
      <div>
        <div>{r.cancellationRef ?? "—"}</div>
        <div className="text-xs text-muted-foreground">{r.requestNo ?? "Draft"}</div>
      </div>
    ),
    _receipt: (
      <div>
        <div className="font-mono text-xs">{r.receiptNo}</div>
        <div className="text-xs text-muted-foreground">{r.receiptDate}</div>
      </div>
    ),
    payerName: r.payerName ?? "—",
    _head: `${r.revenueHead ?? "—"} · ${r.paymentMode ?? "—"}`,
    _amount: formatInr(Number(r.totalAmount ?? 0)),
    reason: r.reason ?? "—",
    _initiated: `${r.initiatedByName ?? "—"} ${r.initiatedAt ? formatApiDateOrDateTime(r.initiatedAt) : ""}`,
    _verified: `${r.verifiedByName ?? "—"} ${r.verifiedAt ? formatApiDateOrDateTime(r.verifiedAt) : ""}`,
    _decided: `${r.decidedByName ?? "—"} ${r.decidedAt ? formatApiDateOrDateTime(r.decidedAt) : ""}`,
    cancelledAt: r.cancelledAt ? String(r.cancelledAt).slice(0, 10) : "—",
    reversalRef: r.reversalRef ?? "—",
    _status: <Badge variant="secondary">{cancellationRequestStatusLabel(r.status)}</Badge>,
    _actions: (
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="outline" asChild>
          <Link href={`/receipts/ioms/cancellation/${r.id}`}>View</Link>
        </Button>
        {r.status === "ApprovedCancelled" && (
          <>
            <Button size="sm" variant="outline" asChild>
              <a href={`/api/ioms/receipt-cancellations/${r.id}/record`}>Export record</a>
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a href={`/api/ioms/receipts/${r.receiptId}/pdf?inline=1`} target="_blank" rel="noreferrer">
                Cancelled receipt
              </a>
            </Button>
          </>
        )}
      </div>
    ),
  }));

  return (
    <AppShell breadcrumbs={[{ label: "Receipts" }, { label: "Cancellation register" }]}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h1 className="text-xl font-semibold">Cancellation register</h1>
        <div className="flex gap-2">
          <Button variant="outline" asChild>
            <a href={`/api/ioms/receipt-cancellations/register/export?format=xlsx&${params.toString()}`}>Excel</a>
          </Button>
          <Button variant="outline" asChild>
            <a href={`/api/ioms/receipt-cancellations/register/export?format=pdf&${params.toString()}`}>PDF</a>
          </Button>
        </div>
      </div>
      <Card className="mb-4">
        <CardContent className="pt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="space-y-1"><Label>From</Label><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div className="space-y-1"><Label>To</Label><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div className="space-y-1">
            <Label>Location</Label>
            <Select value={locationId} onValueChange={setLocationId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All locations</SelectItem>
                {yards.map((y) => <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {CANCELLATION_REQUEST_STATUSES.map((s) => (
                  <SelectItem key={s} value={s}>{cancellationRequestStatusLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Type head</Label><Input value={revenueHead} onChange={(e) => setRevenueHead(e.target.value)} placeholder="e.g. Rent" /></div>
          <div className="space-y-1"><Label>User</Label><Input value={user} onChange={(e) => setUser(e.target.value)} /></div>
          <div className="space-y-1"><Label>Search</Label><Input value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Requests</CardTitle></CardHeader>
        <CardContent>
          {error ? (
            <p className="text-sm text-destructive">Only Head Office Accounts staff, audit, or an administrator can open the cancellation register.</p>
          ) : (
            <ClientDataGrid
              columns={columns}
              sourceRows={sourceRows}
              searchKeys={["payerName", "reason", "reversalRef"]}
              defaultSortKey="cancelledAt"
              isLoading={isLoading}
              emptyMessage="No cancellation requests."
            />
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
