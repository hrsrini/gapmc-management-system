import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import { cancellationRequestStatusLabel } from "@shared/receipt-cancellation";
import { formatApiDateOrDateTime } from "@/lib/dateFormat";
import { PlusCircle } from "lucide-react";

interface Actor {
  role: string;
  canView: boolean;
  canInitiate: boolean;
  canVerify: boolean;
  canApprove: boolean;
  name: string;
}

interface RequestRow {
  id: string;
  requestNo: string | null;
  receiptNo: string;
  status: string;
  office: string | null;
  reasonCategory: string | null;
  initiatedAt: string | null;
  updatedAt: string;
}

const CLERK_CHIPS = [
  "Draft",
  "PendingVerification",
  "Returned",
  "VerifiedPendingApproval",
  "ApprovedCancelled",
  "Rejected",
  "Withdrawn",
];

export default function ReceiptCancellationHome() {
  const [chip, setChip] = useState<string>("all");
  const { data: actor, error: actorError } = useQuery<Actor>({
    queryKey: ["/api/ioms/receipt-cancellations/me"],
  });
  const { data: rows = [], isLoading } = useQuery<RequestRow[]>({
    queryKey: ["/api/ioms/receipt-cancellations"],
    enabled: Boolean(actor?.canView),
  });

  const visible = useMemo(() => {
    let list = rows;
    if (actor?.canVerify) list = rows.filter((r) => r.status === "PendingVerification");
    else if (actor?.canApprove) list = rows.filter((r) => r.status === "VerifiedPendingApproval");
    if (chip !== "all") list = list.filter((r) => r.status === chip);
    return list;
  }, [rows, chip, actor]);

  const columns: ReportTableColumn[] = [
    { key: "requestNo", header: "Request no." },
    { key: "receiptNo", header: "Receipt no." },
    { key: "office", header: "Location" },
    { key: "reasonCategory", header: "Reason" },
    { key: "_status", header: "Status" },
    { key: "_when", header: "Updated" },
    { key: "_actions", header: "Actions" },
  ];

  const sourceRows = visible.map((r) => ({
    id: r.id,
    requestNo: r.requestNo ?? "Draft",
    receiptNo: r.receiptNo,
    office: r.office ?? "—",
    reasonCategory: r.reasonCategory ?? "—",
    _status: <Badge variant="secondary">{cancellationRequestStatusLabel(r.status)}</Badge>,
    _when: formatApiDateOrDateTime(r.initiatedAt || r.updatedAt),
    _actions: (
      <div className="flex gap-1">
        <Button size="sm" variant="outline" asChild>
          <Link href={`/receipts/ioms/cancellation/${r.id}`}>View</Link>
        </Button>
        {actor?.canInitiate && (r.status === "Draft" || r.status === "Returned") && (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/receipts/ioms/cancellation/new?id=${encodeURIComponent(r.id)}`}>
              {r.status === "Returned" ? "Edit and resubmit" : "Edit"}
            </Link>
          </Button>
        )}
      </div>
    ),
  }));

  if (actorError || (actor && !actor.canView)) {
    return (
      <AppShell breadcrumbs={[{ label: "Receipts" }, { label: "Receipt cancellation" }]}>
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            Only Head Office Accounts staff, audit, or an administrator can open receipt cancellation.
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Receipts" }, { label: "Receipt cancellation" }]}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div>
          <h1 className="text-xl font-semibold">Receipt cancellation</h1>
          <p className="text-sm text-muted-foreground">
            {actor?.canInitiate
              ? "Your cancellation requests"
              : actor?.canVerify
                ? "Requests pending verification"
                : actor?.canApprove
                  ? "Requests pending approval"
                  : "Read-only cancellation requests"}
          </p>
        </div>
        {actor?.canInitiate && (
          <Button asChild>
            <Link href="/receipts/ioms/cancellation/new">
              <PlusCircle className="h-4 w-4 mr-1" />
              New request
            </Link>
          </Button>
        )}
      </div>
      {actor?.canInitiate && (
        <div className="flex flex-wrap gap-1 mb-3">
          <Button size="sm" variant={chip === "all" ? "default" : "outline"} onClick={() => setChip("all")}>
            All
          </Button>
          {CLERK_CHIPS.map((status) => (
            <Button key={status} size="sm" variant={chip === status ? "default" : "outline"} onClick={() => setChip(status)}>
              {cancellationRequestStatusLabel(status)}
            </Button>
          ))}
        </div>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Requests</CardTitle>
        </CardHeader>
        <CardContent>
          <ClientDataGrid
            columns={columns}
            sourceRows={sourceRows}
            searchKeys={["requestNo", "receiptNo", "office", "reasonCategory"]}
            defaultSortKey="requestNo"
            isLoading={isLoading}
            emptyMessage="No cancellation requests."
          />
        </CardContent>
      </Card>
    </AppShell>
  );
}
