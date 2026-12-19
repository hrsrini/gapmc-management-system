import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, ArrowDown, ArrowUp, CalendarDays, FileDown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { todayYmdIst } from "@shared/premises-allocation";
import {
  COMMODITY_REPORT_MIN_DATE,
  addDaysYmd,
  formatChangePct,
  formatDmy,
  formatIndianNumber,
  monthEnd,
  monthStart,
  reportFileStem,
  type CommodityReportPeriod,
  type CommodityReportResult,
  type CommodityReportRow,
} from "@shared/commodity-arrivals-report";

type View = "summary" | "period";
type SortDir = "asc" | "desc";

type Column = { key: string; header: string; align: "left" | "right" };

const SUMMARY_COLUMNS: Column[] = [
  { key: "locationLabel", header: "Location", align: "left" },
  { key: "commodityName", header: "Commodity", align: "left" },
  { key: "qtyQtl", header: "Qty (Qtl)", align: "right" },
  { key: "valueInr", header: "Value (₹)", align: "right" },
  { key: "minPrice", header: "Min (₹/Qtl)", align: "right" },
  { key: "maxPrice", header: "Max (₹/Qtl)", align: "right" },
  { key: "modalAvg", header: "Modal avg (₹/Qtl)", align: "right" },
  { key: "arrivalDays", header: "Arrival days", align: "right" },
  { key: "modalChangePct", header: "Modal change", align: "right" },
  { key: "qtyChangePct", header: "Qty change", align: "right" },
];

const PERIOD_COLUMNS: Column[] = [{ key: "periodLabel", header: "Period", align: "left" }, ...SUMMARY_COLUMNS];

function periodTitle(period: CommodityReportPeriod): string {
  return period === "DateRange" ? "Date range" : period;
}

function cellText(row: CommodityReportRow, key: string): string {
  switch (key) {
    case "periodLabel":
      return row.periodLabel;
    case "locationLabel":
      return row.locationLabel;
    case "commodityName":
      return row.commodityName;
    case "qtyQtl":
      return formatIndianNumber(row.qtyQtl, 1);
    case "valueInr":
      return formatIndianNumber(row.valueInr, 0);
    case "minPrice":
      return row.minPrice == null ? "—" : formatIndianNumber(row.minPrice, 0);
    case "maxPrice":
      return row.maxPrice == null ? "—" : formatIndianNumber(row.maxPrice, 0);
    case "modalAvg":
      return row.modalAvg == null ? "—" : formatIndianNumber(row.modalAvg, 2);
    case "arrivalDays":
      return `${row.arrivalDays} / ${row.periodDays}`;
    case "modalChangePct":
    case "qtyChangePct": {
      const value = key === "modalChangePct" ? row.modalChangePct : row.qtyChangePct;
      if (value == null) return "";
      const arrow = value > 0 ? "↑" : value < 0 ? "↓" : "";
      return `${arrow} ${formatChangePct(value, false)}`.trim();
    }
    default:
      return "";
  }
}

function sortValue(row: CommodityReportRow, key: string): string | number | null {
  if (key === "periodLabel") return row.periodStart;
  const value = (row as unknown as Record<string, string | number | null>)[key];
  return value ?? null;
}

function filterSort(rows: CommodityReportRow[], q: string, sortKey: string, sortDir: SortDir): CommodityReportRow[] {
  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? rows.filter((row) => [row.locationLabel, row.commodityName, row.periodLabel].some((v) => v.toLowerCase().includes(needle)))
    : rows.slice();
  const dir = sortDir === "desc" ? -1 : 1;
  filtered.sort((a, b) => {
    const av = sortValue(a, sortKey);
    const bv = sortValue(b, sortKey);
    if (av == null && bv == null) return a.commodityName.localeCompare(b.commodityName);
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "number" && typeof bv === "number" && av !== bv) return (av - bv) * dir;
    const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
    if (cmp !== 0) return cmp * dir;
    return a.commodityName.localeCompare(b.commodityName);
  });
  return filtered;
}

async function downloadBlob(url: string, filename: string) {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Export failed");
  }
  const blob = await res.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(href);
}

export default function MarketCommodityReports() {
  const { can } = useAuth();
  const canRead = can("M-04", "Read");
  const canSave = can("M-04", "Create") || can("M-04", "Update");
  const qc = useQueryClient();
  const { toast } = useToast();
  const today = todayYmdIst();

  const [locationMode, setLocationMode] = useState<"combined" | "single">("combined");
  const [locationId, setLocationId] = useState("");
  const [includeYards, setIncludeYards] = useState(true);
  const [includeHeadOffice, setIncludeHeadOffice] = useState(true);
  const [includeCheckPosts, setIncludeCheckPosts] = useState(true);
  const [period, setPeriod] = useState<CommodityReportPeriod>("Weekly");
  const [from, setFrom] = useState(COMMODITY_REPORT_MIN_DATE);
  const [to, setTo] = useState(today);
  const [view, setView] = useState<View>("summary");
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(1);
  const [summarySort, setSummarySort] = useState("commodityName");
  const [summaryDir, setSummaryDir] = useState<SortDir>("asc");
  const [periodSort, setPeriodSort] = useState("periodLabel");
  const [periodDir, setPeriodDir] = useState<SortDir>("asc");
  const [snapshot, setSnapshot] = useState<CommodityReportResult | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfView, setPdfView] = useState<View>("summary");
  const [excelOpen, setExcelOpen] = useState(false);
  const [lastValid, setLastValid] = useState<CommodityReportResult | null>(null);

  const dateError = from && to && to < from ? "The From date must be on or before the To date." : "";
  const groupError =
    locationMode === "combined" && !includeYards && !includeHeadOffice && !includeCheckPosts
      ? "Select at least one location type to include."
      : "";
  const singleError = locationMode === "single" && !locationId ? "Select a location." : "";
  const filtersValid = !dateError && !groupError && !singleError && Boolean(from && to);

  const queryUrl = useMemo(() => {
    const u = new URL("/api/ioms/market/reports/commodity-summary", window.location.origin);
    u.searchParams.set("from", from);
    u.searchParams.set("to", to);
    u.searchParams.set("period", period);
    u.searchParams.set("locationMode", locationMode);
    if (locationMode === "single" && locationId) u.searchParams.set("locationId", locationId);
    u.searchParams.set("includeYards", includeYards ? "1" : "0");
    u.searchParams.set("includeHeadOffice", includeHeadOffice ? "1" : "0");
    u.searchParams.set("includeCheckPosts", includeCheckPosts ? "1" : "0");
    return u.pathname + u.search;
  }, [from, to, period, locationMode, locationId, includeYards, includeHeadOffice, includeCheckPosts]);

  const { data, isLoading, isError, error } = useQuery<CommodityReportResult>({
    queryKey: [queryUrl],
    enabled: canRead && filtersValid && !snapshot,
  });

  useEffect(() => {
    if (data) setLastValid(data);
  }, [data]);

  const report = snapshot ?? (filtersValid ? data ?? lastValid : lastValid);

  const { data: scopedYards = [] } = useQuery<Array<{ id: string; name: string; code: string; type?: string }>>({
    queryKey: ["/api/yards"],
    enabled: canRead,
  });

  const { data: snapshots = [] } = useQuery<Array<{ id: string; reportKind: string; from: string; to: string; generatedAt: string }>>({
    queryKey: ["/api/ioms/market/reports/commodity-summary/snapshots"],
    enabled: canRead,
  });

  const locations = (report?.locations?.length ? report.locations : scopedYards)
    .filter((l) => l.type === "Yard" || l.type === "HO" || l.type === "CheckPost")
    .map((l) => ({ id: l.id, name: l.name, code: l.code, type: l.type as "Yard" | "HO" | "CheckPost" }));
  const yards = locations.filter((l) => l.type === "Yard");
  const offices = locations.filter((l) => l.type === "HO");
  const posts = locations.filter((l) => l.type === "CheckPost");

  useEffect(() => {
    if (locationMode === "single" && !locationId && locations[0]) setLocationId(locations[0].id);
  }, [locationMode, locationId, locations]);

  const columns = view === "period" ? PERIOD_COLUMNS : SUMMARY_COLUMNS;
  const sortKey = view === "period" ? periodSort : summarySort;
  const sortDir = view === "period" ? periodDir : summaryDir;
  const sourceRows = view === "period" ? report?.periodRows ?? [] : report?.summaryRows ?? [];
  const visibleRows = useMemo(() => filterSort(sourceRows, search, sortKey, sortDir), [sourceRows, search, sortKey, sortDir]);
  const pageCount = Math.max(1, Math.ceil(visibleRows.length / pageSize));
  const pageRows = visibleRows.slice((page - 1) * pageSize, page * pageSize);
  const filteredQty = visibleRows.reduce((sum, row) => sum + row.qtyQtl, 0);
  const filteredValue = visibleRows.reduce((sum, row) => sum + row.valueInr, 0);

  useEffect(() => {
    setPage(1);
  }, [view, search, pageSize, queryUrl, snapshot]);

  const exportQuery = () => {
    const u = new URL(queryUrl, window.location.origin);
    u.searchParams.set("q", search);
    u.searchParams.set("summarySort", summarySort);
    u.searchParams.set("summaryDir", summaryDir);
    u.searchParams.set("periodSort", periodSort === "periodLabel" ? "periodStart" : periodSort);
    u.searchParams.set("periodDir", periodDir);
    return u;
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/ioms/market/reports/commodity-summary/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          from,
          to,
          period,
          locationMode,
          locationId: locationMode === "single" ? locationId : "",
          includeYards,
          includeHeadOffice,
          includeCheckPosts,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? "Save failed");
      return body;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["/api/ioms/market/reports/commodity-summary/snapshots"] });
      toast({ title: "Snapshot saved" });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const openSnapshot = async (id: string) => {
    const res = await fetch(`/api/ioms/market/reports/commodity-summary/snapshots/${encodeURIComponent(id)}`, {
      credentials: "include",
    });
    const body = (await res.json().catch(() => ({}))) as { report?: CommodityReportResult; error?: string };
    if (!res.ok || !body.report) {
      toast({ title: "Could not open snapshot", description: body.error ?? "Snapshot not found", variant: "destructive" });
      return;
    }
    const saved = body.report;
    setSnapshot(saved);
    setFrom(saved.from);
    setTo(saved.to);
    setPeriod(saved.period);
    setLocationMode(saved.locationMode);
    setLocationId(saved.locationId ?? "");
    setIncludeYards(saved.includeYards);
    setIncludeHeadOffice(saved.includeHeadOffice);
    setIncludeCheckPosts(saved.includeCheckPosts);
  };

  const leaveSnapshot = () => setSnapshot(null);

  const setPreset = (kind: "4w" | "3m" | "prev" | "ytd") => {
    leaveSnapshot();
    if (kind === "4w") {
      setFrom(addDaysYmd(today, -27) < COMMODITY_REPORT_MIN_DATE ? COMMODITY_REPORT_MIN_DATE : addDaysYmd(today, -27));
      setTo(today);
      return;
    }
    if (kind === "3m") {
      const start = addDaysYmd(today, -90);
      setFrom(start < COMMODITY_REPORT_MIN_DATE ? COMMODITY_REPORT_MIN_DATE : start);
      setTo(today);
      return;
    }
    if (kind === "prev") {
      const prevMonthEnd = addDaysYmd(monthStart(today), -1);
      const start = monthStart(prevMonthEnd);
      setFrom(start < COMMODITY_REPORT_MIN_DATE ? COMMODITY_REPORT_MIN_DATE : start);
      setTo(monthEnd(prevMonthEnd) > today ? today : monthEnd(prevMonthEnd));
      return;
    }
    setFrom(COMMODITY_REPORT_MIN_DATE);
    setTo(today);
  };

  const toggleSort = (key: string) => {
    if (view === "period") {
      if (periodSort === key) setPeriodDir((d) => (d === "asc" ? "desc" : "asc"));
      else {
        setPeriodSort(key);
        setPeriodDir("asc");
      }
    } else if (summarySort === key) setSummaryDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSummarySort(key);
      setSummaryDir("asc");
    }
  };

  if (!canRead) {
    return (
      <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "Commodity reports" }]}>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-6 flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-destructive" />
            <span className="text-destructive">M-04 Read permission required.</span>
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  const pdfRows = filterSort(
    pdfView === "period" ? report?.periodRows ?? [] : report?.summaryRows ?? [],
    search,
    pdfView === "period" ? periodSort : summarySort,
    pdfView === "period" ? periodDir : summaryDir,
  );
  const excelSummary = filterSort(report?.summaryRows ?? [], search, summarySort, summaryDir);
  const excelPeriod = filterSort(report?.periodRows ?? [], search, periodSort, periodDir);

  return (
    <AppShell breadcrumbs={[{ label: "Market (M-04)", href: "/market/transactions" }, { label: "Commodity reports" }]}>
      <div className="space-y-4 min-w-0">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5" />
              Commodity arrivals and price trend
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Approved arrivals with a receipt price, across yards, Head Office and check posts.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label>Location</Label>
                <Select
                  value={locationMode}
                  onValueChange={(v) => {
                    leaveSnapshot();
                    setLocationMode(v === "single" ? "single" : "combined");
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="combined">All locations combined</SelectItem>
                    <SelectItem value="single">Single location</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {locationMode === "single" ? (
                <div className="space-y-1">
                  <Label>Single location</Label>
                  <Select
                    value={locationId || undefined}
                    onValueChange={(v) => {
                      leaveSnapshot();
                      setLocationId(v);
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectLabel>Yards</SelectLabel>
                        {yards.map((loc) => (
                          <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                        ))}
                      </SelectGroup>
                      <SelectGroup>
                        <SelectLabel>Head Office</SelectLabel>
                        {offices.map((loc) => (
                          <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                        ))}
                      </SelectGroup>
                      <SelectGroup>
                        <SelectLabel>Check posts</SelectLabel>
                        {posts.map((loc) => (
                          <SelectItem key={loc.id} value={loc.id}>{loc.name}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-1 md:col-span-1">
                  <Label>Include</Label>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={includeYards} onCheckedChange={(v) => { leaveSnapshot(); setIncludeYards(v === true); }} />
                      Yards
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={includeHeadOffice} onCheckedChange={(v) => { leaveSnapshot(); setIncludeHeadOffice(v === true); }} />
                      Head Office
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <Checkbox checked={includeCheckPosts} onCheckedChange={(v) => { leaveSnapshot(); setIncludeCheckPosts(v === true); }} />
                      Check posts
                    </label>
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <Label>Report period</Label>
                <Select
                  value={period}
                  onValueChange={(v) => {
                    leaveSnapshot();
                    setPeriod(v as CommodityReportPeriod);
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Weekly">Weekly</SelectItem>
                    <SelectItem value="Fortnightly">Fortnightly</SelectItem>
                    <SelectItem value="Monthly">Monthly</SelectItem>
                    <SelectItem value="DateRange">Date range</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>From</Label>
                <Input
                  type="date"
                  min={COMMODITY_REPORT_MIN_DATE}
                  max={today}
                  value={from}
                  onChange={(e) => {
                    leaveSnapshot();
                    setFrom(e.target.value);
                  }}
                />
                <p className="text-xs text-muted-foreground">{formatDmy(from)}</p>
              </div>
              <div className="space-y-1">
                <Label>To</Label>
                <Input
                  type="date"
                  min={COMMODITY_REPORT_MIN_DATE}
                  max={today}
                  value={to}
                  onChange={(e) => {
                    leaveSnapshot();
                    setTo(e.target.value);
                  }}
                />
                <p className="text-xs text-muted-foreground">{formatDmy(to)}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => setPreset("4w")}>Last 4 weeks</Button>
              <Button type="button" variant="outline" onClick={() => setPreset("3m")}>Last 3 months</Button>
              <Button type="button" variant="outline" onClick={() => setPreset("prev")}>Previous month</Button>
              <Button type="button" variant="outline" onClick={() => setPreset("ytd")}>Year to date</Button>
              <Button type="button" variant="outline" onClick={() => { setPdfView(view); setPdfOpen(true); }}>
                <FileDown className="h-4 w-4 mr-1" /> Export PDF
              </Button>
              <Button type="button" variant="outline" onClick={() => setExcelOpen(true)}>
                <FileDown className="h-4 w-4 mr-1" /> Export Excel
              </Button>
              <Button type="button" disabled={!canSave || !filtersValid || saveMutation.isPending} onClick={() => saveMutation.mutate()}>
                {saveMutation.isPending ? "Saving..." : "Save snapshot"}
              </Button>
            </div>

            {dateError || groupError || singleError ? (
              <p className="text-sm text-destructive">{dateError || groupError || singleError}</p>
            ) : null}
            {snapshot ? <p className="text-sm text-muted-foreground">Showing a saved snapshot. Change a filter to return to the live report.</p> : null}

            {report ? (
              <div className="space-y-2">
                <p className="text-sm">
                  {report.locationLabel}, {periodTitle(report.period)}, {formatDmy(report.from)} to {formatDmy(report.to)}, {report.periodCount} {report.periodCount === 1 ? "period" : "periods"}
                </p>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 text-sm">
                  <div className="rounded-md border p-2"><div className="text-muted-foreground">Arrivals (Qtl)</div><div className="font-medium">{formatIndianNumber(report.totals.qtyQtl, 1)}</div></div>
                  <div className="rounded-md border p-2"><div className="text-muted-foreground">Value (₹)</div><div className="font-medium">{formatIndianNumber(report.totals.valueInr, 0)}</div></div>
                  <div className="rounded-md border p-2"><div className="text-muted-foreground">Locations included</div><div className="font-medium">{report.totals.locationsIncluded}</div></div>
                  <div className="rounded-md border p-2"><div className="text-muted-foreground">Days with arrivals</div><div className="font-medium">{report.totals.daysWithArrivals}</div></div>
                </div>
              </div>
            ) : null}

            {snapshots.length > 0 ? (
              <div className="text-sm text-muted-foreground">
                Saved snapshots:{" "}
                {snapshots.slice(0, 6).map((s, idx) => (
                  <span key={s.id}>
                    <button type="button" className="text-primary underline" onClick={() => openSnapshot(s.id)}>
                      {formatDmy(s.from)} to {formatDmy(s.to)}
                    </button>
                    {idx < Math.min(5, snapshots.length - 1) ? " · " : ""}
                  </span>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant={view === "summary" ? "default" : "outline"} onClick={() => setView("summary")}>
                Summary by commodity
              </Button>
              <Button type="button" variant={view === "period" ? "default" : "outline"} onClick={() => setView("period")}>
                Period-wise detail
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="max-w-xs" placeholder="Search location, commodity or period" value={search} onChange={(e) => setSearch(e.target.value)} />
              <Label className="text-sm text-muted-foreground">Rows per page</Label>
              <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
                <SelectTrigger className="w-[90px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {isError && !report ? (
              <p className="text-sm text-destructive">{(error as Error)?.message ?? "Failed to load report."}</p>
            ) : isLoading && !report ? (
              <Skeleton className="h-64 w-full" />
            ) : visibleRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No rows for this selection.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b bg-muted/40">
                      {columns.map((col) => (
                        <th key={col.key} className={`p-2 font-medium ${col.align === "right" ? "text-right" : "text-left"}`}>
                          <button type="button" className="inline-flex items-center gap-1" onClick={() => toggleSort(col.key)}>
                            {col.header}
                            {sortKey === col.key ? (sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />) : null}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr key={`${row.periodKey}:${row.commodityId}`} className="border-b">
                        {columns.map((col) => (
                          <td key={col.key} className={`p-2 align-top ${col.align === "right" ? "text-right tabular-nums" : "text-left"}`}>
                            {cellText(row, col.key)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr className="font-medium bg-muted/30">
                      {columns.map((col, index) => (
                        <td key={col.key} className={`p-2 ${col.align === "right" ? "text-right tabular-nums" : "text-left"}`}>
                          {index === 0
                            ? "Total"
                            : col.key === "qtyQtl"
                              ? formatIndianNumber(filteredQty, 1)
                              : col.key === "valueInr"
                                ? formatIndianNumber(filteredValue, 0)
                                : ""}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
            {visibleRows.length > 0 ? (
              <div className="flex items-center justify-between pt-3 text-sm">
                <span>
                  {visibleRows.length} rows · page {page} of {pageCount}
                </span>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                  <Button type="button" variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>Next</Button>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Dialog open={pdfOpen} onOpenChange={setPdfOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>PDF preview</DialogTitle>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={pdfView === "summary" ? "default" : "outline"} onClick={() => setPdfView("summary")}>Summary by commodity</Button>
            <Button type="button" variant={pdfView === "period" ? "default" : "outline"} onClick={() => setPdfView("period")}>Period-wise detail</Button>
            <Button
              type="button"
              onClick={async () => {
                if (!report) return;
                const u = exportQuery();
                u.pathname = "/api/ioms/market/reports/commodity-summary/pdf";
                u.searchParams.set("view", pdfView);
                try {
                  await downloadBlob(u.pathname + u.search, `${reportFileStem(report.locationLabel, report.period, report.from, report.to)}.pdf`);
                } catch (e) {
                  toast({ title: "PDF export failed", description: e instanceof Error ? e.message : "Export failed", variant: "destructive" });
                }
              }}
            >
              Download PDF
            </Button>
          </div>
          {pdfRows.length === 0 ? (
            <p className="text-sm">No rows to export for this selection.</p>
          ) : (
            <div className="text-sm space-y-2" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
              <p className="font-bold text-center">Goa Agricultural Produce and Livestock Marketing Board</p>
              <p className="font-bold text-center">Commodity Arrivals and Price Trend Report</p>
              <p className="text-center">{report ? `${report.locationLabel}, ${periodTitle(report.period)}, ${formatDmy(report.from)} to ${formatDmy(report.to)}` : ""}</p>
              <p className="text-justify">{report?.basis}</p>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr>
                      {(pdfView === "period" ? PERIOD_COLUMNS : SUMMARY_COLUMNS).map((col) => (
                        <th key={col.key} className="border p-1 text-center bg-muted">{col.header}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pdfRows.slice(0, 40).map((row) => (
                      <tr key={`pdf:${row.periodKey}:${row.commodityId}`}>
                        {(pdfView === "period" ? PERIOD_COLUMNS : SUMMARY_COLUMNS).map((col) => (
                          <td key={col.key} className={`border p-1 ${col.align === "right" ? "text-right" : "text-justify"}`}>{cellText(row, col.key)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {pdfRows.length > 40 ? <p>Preview shows the first 40 rows. The downloaded PDF contains every filtered row.</p> : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={excelOpen} onOpenChange={setExcelOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Excel preview</DialogTitle>
          </DialogHeader>
          <Button
            type="button"
            onClick={async () => {
              if (!report) return;
              const u = exportQuery();
              u.pathname = "/api/ioms/market/reports/commodity-summary/xlsx";
              try {
                await downloadBlob(u.pathname + u.search, `${reportFileStem(report.locationLabel, report.period, report.from, report.to)}.xlsx`);
              } catch (e) {
                toast({ title: "Excel export failed", description: e instanceof Error ? e.message : "Export failed", variant: "destructive" });
              }
            }}
          >
            Download Excel
          </Button>
          {excelSummary.length === 0 && excelPeriod.length === 0 ? (
            <p className="text-sm">No rows to export for this selection.</p>
          ) : (
            <div className="space-y-4" style={{ fontFamily: '"Times New Roman", Times, serif' }}>
              <ExcelPreview title="Summary" columns={SUMMARY_COLUMNS} rows={excelSummary.slice(0, 60)} />
              <ExcelPreview title="Period-wise" columns={PERIOD_COLUMNS} rows={excelPeriod.slice(0, 60)} />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function ExcelPreview({ title, columns, rows }: { title: string; columns: Column[]; rows: CommodityReportRow[] }) {
  return (
    <div>
      <p className="font-bold mb-1">{title}</p>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              {columns.map((col) => (
                <th key={col.key} className="border p-1 text-center bg-muted">{col.header}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${title}:${row.periodKey}:${row.commodityId}`}>
                {columns.map((col) => (
                  <td key={col.key} className={`border p-1 ${col.align === "right" ? "text-right" : "text-left"}`}>{cellText(row, col.key)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
