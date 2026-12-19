import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { BookOpen, Download, AlertCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { downloadCsv } from "@/lib/csvDownload";
import { formatYmdToDisplay } from "@/lib/dateFormat";
import type { Receipt, Trader } from "@shared/schema";
import {
  type ApiYardRef,
  legacyRowMatchesSelectedApiYard,
} from "@/lib/legacyYardMatch";
import {
  ReportDataTable,
  type ReportPagedParams,
  type ReportTableColumn,
} from "@/components/reports/ReportDataTable";
import { formatInr } from "@/lib/formatInr";
import { sliceClientReport } from "@/lib/clientReportSlice";

type ReportType = "trader" | "head" | "yard" | "daily" | "payment";

type LedgerPosting = { head: string; total: number };
type LedgerReceipt = Receipt & {
  iomsYardId?: string;
  ledgerPostings?: LedgerPosting[];
};

function normLocationName(n: string): string {
  return String(n).trim().toLowerCase().replace(/\s+/g, " ");
}

function locationTypeSuffix(type: string | null | undefined): string {
  const t = String(type ?? "").trim();
  if (t === "HO") return "HO";
  if (t === "CheckPost") return "Check-post";
  if (t === "Yard") return "Yard";
  return t;
}

function receiptMatchesLocation(
  receipt: LedgerReceipt,
  selectedLocationId: string,
  yards: ApiYardRef[],
): boolean {
  if (selectedLocationId === "all") return true;
  if (receipt.iomsYardId && receipt.iomsYardId === selectedLocationId) return true;
  if (legacyRowMatchesSelectedApiYard(receipt.yardId, receipt.yardName, selectedLocationId, yards)) {
    return true;
  }
  const loc = yards.find((y) => y.id === selectedLocationId);
  if (loc?.name && receipt.yardName) {
    return normLocationName(receipt.yardName) === normLocationName(loc.name);
  }
  return false;
}

/** Split a consolidated receipt into one ledger row per selected Tally head. */
function sourceReceiptId(id: string): string {
  const idx = id.lastIndexOf(":");
  return idx === -1 ? id : id.slice(0, idx);
}

function expandLedgerReceipts(receipts: LedgerReceipt[]): LedgerReceipt[] {
  const out: LedgerReceipt[] = [];
  for (const receipt of receipts) {
    const rawPostings = receipt.ledgerPostings?.filter((p) => p.head && Number.isFinite(p.total)) ?? [];
    const merged = new Map<string, LedgerPosting>();
    for (const posting of rawPostings) {
      const key = posting.head.trim().toLowerCase();
      const current = merged.get(key);
      if (!current) merged.set(key, { head: posting.head, total: posting.total });
      else current.total = Math.round((current.total + posting.total) * 100) / 100;
    }
    const postings = [...merged.values()];
    if (!postings.length) {
      out.push(receipt);
      continue;
    }
    postings.forEach((posting, index) => {
      out.push({
        ...receipt,
        id: `${receipt.id}:${index}`,
        head: posting.head,
        total: posting.total,
        amount: posting.total,
      });
    });
  }
  return out;
}

const reportTypes = [
  { value: "trader", label: "Trader-wise Ledger" },
  { value: "head", label: "Head-wise Collection Summary" },
  { value: "yard", label: "Yard-wise Collection" },
  { value: "daily", label: "Daily Collection Report" },
  { value: "payment", label: "Payment Mode Summary" },
];

function receiptInDateRange(r: Receipt, dateFrom: string, dateTo: string): boolean {
  const d = r.receiptDate.slice(0, 10);
  if (dateFrom && d < dateFrom) return false;
  if (dateTo && d > dateTo) return false;
  return true;
}

function defaultSortKey(reportType: ReportType): string {
  switch (reportType) {
    case "trader":
      return "receiptDate";
    case "head":
      return "total";
    case "yard":
      return "yard";
    case "daily":
      return "date";
    case "payment":
      return "total";
    default:
      return "id";
  }
}

export default function LedgerReports() {
  const { toast } = useToast();
  const [reportType, setReportType] = useState<ReportType>("trader");
  const [selectedTrader, setSelectedTrader] = useState<string>("all");
  const [selectedLocation, setSelectedLocation] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [tableParams, setTableParams] = useState<ReportPagedParams>({
    page: 1,
    pageSize: 25,
    q: "",
    sortKey: "receiptDate",
    sortDir: "desc",
  });

  const mergeParams = useCallback((next: Partial<ReportPagedParams>) => {
    setTableParams((s) => ({ ...s, ...next }));
  }, []);

  useEffect(() => {
    setTableParams({
      page: 1,
      pageSize: 25,
      q: "",
      sortKey: defaultSortKey(reportType),
      sortDir: "desc",
    });
  }, [reportType]);

  useEffect(() => {
    setTableParams((p) => ({ ...p, page: 1 }));
  }, [dateFrom, dateTo, selectedTrader, selectedLocation]);

  const { data: receipts, isLoading: receiptsLoading } = useQuery<LedgerReceipt[]>({
    queryKey: ["/api/receipts"],
  });

  const { data: traders, isLoading: tradersLoading } = useQuery<Trader[]>({
    queryKey: ["/api/traders"],
  });

  const { data: yards = [], isLoading: yardsLoading, isError: yardsError } = useQuery<ApiYardRef[]>({
    queryKey: ["/api/yards/for-reports"],
  });

  const locationRows = useMemo(
    () => [...yards].sort((a, b) => a.name.localeCompare(b.name)),
    [yards],
  );

  const isLoading = receiptsLoading || tradersLoading || yardsLoading;

  const receiptsInDateRange = useMemo(() => {
    return (receipts ?? []).filter(
      (r) =>
        r.status !== "Voided" &&
        receiptInDateRange(r, dateFrom, dateTo) &&
        receiptMatchesLocation(r, selectedLocation, yards),
    );
  }, [receipts, dateFrom, dateTo, selectedLocation, yards]);

  const ledgerReceipts = useMemo(() => expandLedgerReceipts(receiptsInDateRange), [receiptsInDateRange]);

  const traderLedger = useMemo(() => {
    return ledgerReceipts
      .filter((r) => selectedTrader === "all" || r.traderId === selectedTrader)
      .map((r) => ({
        ...r,
        traderDetails: (traders ?? []).find((t) => t.id === r.traderId),
      }));
  }, [ledgerReceipts, selectedTrader, traders]);

  const headWiseSummary = useMemo(() => {
    return ledgerReceipts.reduce(
      (acc, r) => {
        const tallyHead = String(r.head ?? "").trim() || "—";
        const key = tallyHead.toLowerCase();
        if (!acc[key]) {
          acc[key] = { type: tallyHead, head: tallyHead, count: 0, total: 0 };
        }
        acc[key].count++;
        acc[key].total += r.total;
        return acc;
      },
      {} as Record<string, { type: string; head: string; count: number; total: number }>,
    );
  }, [ledgerReceipts]);

  const yardWiseSummary = useMemo(() => {
    const rows = locationRows.map((apiYard) => {
      const yardReceipts = receiptsInDateRange.filter((r) => receiptMatchesLocation(r, apiYard.id, yards));
      return {
        yardId: apiYard.id,
        yard: apiYard.name,
        code: apiYard.code ?? "—",
        inactive: apiYard.isActive === false,
        count: yardReceipts.length,
        total: yardReceipts.reduce((sum, r) => sum + r.total, 0),
      };
    });
    const withData = rows.filter((y) => y.count > 0);
    if (selectedLocation === "all") return withData;
    return withData.filter((r) => r.yardId === selectedLocation);
  }, [receiptsInDateRange, locationRows, selectedLocation, yards]);

  const dailyCollection = useMemo(() => {
    const map = new Map<string, { date: string; count: number; total: number; receiptIds: Set<string> }>();
    for (const r of ledgerReceipts) {
      const d = r.receiptDate.slice(0, 10);
      const cur = map.get(d) ?? { date: d, count: 0, total: 0, receiptIds: new Set<string>() };
      cur.total += r.total;
      const receiptId = sourceReceiptId(r.id);
      if (!cur.receiptIds.has(receiptId)) {
        cur.receiptIds.add(receiptId);
        cur.count += 1;
      }
      map.set(d, cur);
    }
    return Array.from(map.values())
      .map(({ receiptIds: _receiptIds, ...row }) => row)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [ledgerReceipts]);

  const paymentModeSummary = useMemo(() => {
    return receiptsInDateRange.reduce(
      (acc, r) => {
        if (!acc[r.paymentMode]) {
          acc[r.paymentMode] = { mode: r.paymentMode, count: 0, total: 0 };
        }
        acc[r.paymentMode].count++;
        acc[r.paymentMode].total += r.total;
        return acc;
      },
      {} as Record<string, { mode: string; count: number; total: number }>,
    );
  }, [receiptsInDateRange]);

  const reportSourceRows = useMemo((): Record<string, unknown>[] => {
    switch (reportType) {
      case "trader":
        return traderLedger.map((item) => ({
          id: item.id,
          receiptNo: item.receiptNo,
          receiptDate: item.receiptDate.slice(0, 10),
          traderName: item.traderName,
          type: item.head,
          head: item.head,
          total: item.total,
          _amount: `${formatInr(item.total)}`,
          paymentMode: item.paymentMode,
        }));
      case "head":
        return Object.entries(headWiseSummary).map(([key, item]) => ({
          id: key,
          type: item.type,
          head: item.head,
          count: item.count,
          total: item.total,
          _amount: `${formatInr(item.total)}`,
        }));
      case "yard":
        return yardWiseSummary.map((item) => ({
          id: item.yardId,
          yard: item.yard,
          yardNote: item.inactive ? `${item.yard} (inactive)` : item.yard,
          code: item.code,
          inactive: item.inactive,
          count: item.count,
          total: item.total,
          _amount: `${formatInr(item.total)}`,
        }));
      case "daily":
        return dailyCollection.map((row) => ({
          id: row.date,
          date: row.date,
          count: row.count,
          total: row.total,
          _amount: `${formatInr(row.total)}`,
        }));
      case "payment":
        return Object.values(paymentModeSummary).map((item) => ({
          id: item.mode,
          mode: item.mode,
          count: item.count,
          total: item.total,
          _amount: `${formatInr(item.total)}`,
        }));
      default:
        return [];
    }
  }, [
    reportType,
    traderLedger,
    headWiseSummary,
    yardWiseSummary,
    dailyCollection,
    paymentModeSummary,
  ]);

  const searchKeysForType = useMemo((): string[] | undefined => {
    switch (reportType) {
      case "trader":
        return ["receiptNo", "receiptDate", "traderName", "type", "head", "paymentMode", "total"];
      case "head":
        return ["type", "head", "count", "total"];
      case "yard":
        return ["yard", "code", "count", "total"];
      case "daily":
        return ["date", "count", "total"];
      case "payment":
        return ["mode", "count", "total"];
      default:
        return undefined;
    }
  }, [reportType]);

  const columns = useMemo((): ReportTableColumn[] => {
    switch (reportType) {
      case "trader":
        return [
          { key: "receiptNo", header: "Receipt No" },
          { key: "receiptDate", header: "Date" },
          { key: "traderName", header: "Trader" },
          { key: "type", header: "Receipt Type" },
          { key: "head", header: "Tally Head" },
          { key: "_amount", header: "Amount", sortField: "total" },
          { key: "paymentMode", header: "Mode" },
        ];
      case "head":
        return [
          { key: "type", header: "Receipt Type" },
          { key: "head", header: "Tally Head" },
          { key: "count", header: "Count" },
          { key: "_amount", header: "Total Amount", sortField: "total" },
        ];
      case "yard":
        return [
          { key: "yardNote", header: "Yard", sortField: "yard" },
          { key: "code", header: "Code" },
          { key: "count", header: "Receipts" },
          { key: "_amount", header: "Total Collection", sortField: "total" },
        ];
      case "daily":
        return [
          { key: "date", header: "Date" },
          { key: "count", header: "Receipts" },
          { key: "_amount", header: "Total", sortField: "total" },
        ];
      case "payment":
        return [
          { key: "mode", header: "Mode" },
          { key: "count", header: "Count" },
          { key: "_amount", header: "Total", sortField: "total" },
        ];
      default:
        return [];
    }
  }, [reportType]);

  const { rows, total } = useMemo(
    () => sliceClientReport(reportSourceRows, tableParams, searchKeysForType),
    [reportSourceRows, tableParams, searchKeysForType],
  );

  const totalPages =
    tableParams.pageSize === "all" ? 1 : Math.max(1, Math.ceil(total / tableParams.pageSize));

  useEffect(() => {
    if (total > 0 && tableParams.page > totalPages) {
      setTableParams((p) => ({ ...p, page: totalPages }));
    }
  }, [total, totalPages, tableParams.page]);

  const traderGrandTotal = useMemo(
    () => traderLedger.reduce((sum, r) => sum + r.total, 0),
    [traderLedger],
  );

  const traderReceiptCount = useMemo(
    () => new Set(traderLedger.map((r) => sourceReceiptId(r.id))).size,
    [traderLedger],
  );

  const searchPlaceholder = useMemo(() => {
    switch (reportType) {
      case "trader":
        return "Search by receipt no., trader, type, Tally head, mode…";
      case "head":
        return "Search by receipt type, Tally head…";
      case "yard":
        return "Search by yard, code…";
      case "daily":
        return "Search by date…";
      case "payment":
        return "Search by payment mode…";
      default:
        return "Search…";
    }
  }, [reportType]);

  const handleExport = () => {
    const suffix = dateFrom || dateTo ? `_${dateFrom || "start"}_${dateTo || "end"}` : "";
    if (reportType === "trader") {
      downloadCsv(
        `ledger-trader${suffix}`,
        ["Receipt No", "Date (DD-MM-YYYY)", "Trader", "Receipt Type", "Tally Head", "Amount", "Mode"],
        traderLedger.map((item) => [
          item.receiptNo,
          formatYmdToDisplay(item.receiptDate),
          item.traderName,
          item.head,
          item.head,
          item.total,
          item.paymentMode,
        ]),
      );
    } else if (reportType === "head") {
      downloadCsv(
        `ledger-head${suffix}`,
        ["Receipt type", "Tally Head", "Count", "Total"],
        Object.values(headWiseSummary).map((item) => [item.type, item.head, item.count, item.total]),
      );
    } else if (reportType === "yard") {
      downloadCsv(
        `ledger-yard${suffix}`,
        ["Yard", "Code", "Receipts", "Total"],
        yardWiseSummary.map((item) => [item.yard, item.code, item.count, item.total]),
      );
    } else if (reportType === "daily") {
      downloadCsv(
        `ledger-daily${suffix}`,
        ["Date (DD-MM-YYYY)", "Receipts", "Total"],
        dailyCollection.map((row) => [formatYmdToDisplay(row.date), row.count, row.total]),
      );
    } else {
      downloadCsv(
        `ledger-payment-modes${suffix}`,
        ["Mode", "Count", "Total"],
        Object.values(paymentModeSummary).map((item) => [item.mode, item.count, item.total]),
      );
    }
    toast({ title: "Download started", description: "CSV file download should begin shortly." });
  };

  if (yardsError) {
    return (
      <AppShell breadcrumbs={[{ label: "Receipts", href: "/receipts" }, { label: "Ledger Reports" }]}>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">Failed to load yard list for reports. Please try again.</span>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Receipts", href: "/receipts" }, { label: "Ledger Reports" }]}>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-primary" />
            Ledger Reports
          </h1>
          <p className="text-muted-foreground">
            Generate and export receipt ledger reports (yards: your scope, including inactive). Tables support search,
            sort, pagination, and scroll.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-base">Report Configuration</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-2">
                <Label>Report Type</Label>
                <Select value={reportType} onValueChange={(v) => setReportType(v as ReportType)}>
                  <SelectTrigger data-testid="select-report-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {reportTypes.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {reportType === "trader" && (
                <div className="space-y-2">
                  <Label>Trader</Label>
                  <Select value={selectedTrader} onValueChange={setSelectedTrader}>
                    <SelectTrigger data-testid="select-trader">
                      <SelectValue placeholder="All Traders" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Traders</SelectItem>
                      {(traders ?? []).map((trader) => (
                        <SelectItem key={trader.id} value={trader.id}>
                          {trader.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="space-y-2">
                <Label>Location</Label>
                <Select value={selectedLocation} onValueChange={setSelectedLocation}>
                  <SelectTrigger data-testid="select-location">
                    <SelectValue placeholder="Location" />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    <SelectItem value="all">All locations</SelectItem>
                    {locationRows.map((yard) => {
                      const suffix = locationTypeSuffix(yard.type);
                      return (
                        <SelectItem key={yard.id} value={yard.id}>
                          {suffix ? `${yard.name} (${suffix})` : yard.name}
                          {yard.isActive === false ? " (inactive)" : ""}
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>From Date</Label>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  data-testid="input-date-from"
                />
              </div>
              <div className="space-y-2">
                <Label>To Date</Label>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  data-testid="input-date-to"
                />
              </div>
              <div className="flex items-end">
                <Button onClick={handleExport} variant="outline" className="w-full" data-testid="button-export">
                  <Download className="h-4 w-4 mr-2" />
                  Export CSV
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {isLoading ? (
          <Card>
            <CardContent className="p-6">
              <Skeleton className="h-64 w-full" />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>
                {reportTypes.find((t) => t.value === reportType)?.label ?? "Report"}
              </CardTitle>
              <CardDescription>
                {reportType === "trader" && "Receipt history by trader"}
                {reportType === "head" && "Collection summary by Tally head"}
                {reportType === "yard" && "Collection summary by location"}
                {reportType === "daily" && "Receipt totals grouped by receipt date (uses From/To filters)"}
                {reportType === "payment" && "Collection summary by payment mode"}
              </CardDescription>
              {reportType === "trader" ? (
                <p className="text-sm font-medium pt-1">
                  Grand total: {formatInr(traderGrandTotal)} ({traderReceiptCount} receipt
                  {traderReceiptCount === 1 ? "" : "s"})
                </p>
              ) : null}
            </CardHeader>
            <CardContent>
              <ReportDataTable
                columns={columns}
                rows={rows}
                total={total}
                params={tableParams}
                onParamsChange={mergeParams}
                isLoading={false}
                searchPlaceholder={searchPlaceholder}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
