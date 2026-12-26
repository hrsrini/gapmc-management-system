import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/context/AuthContext";

type NoticeType = "RENEWAL" | "LATE_RENEWAL";

interface TraderRow {
  id: string;
  traderName: string;
  firmName: string;
  licenceNo: string | null;
  licenceClass: string;
  locationName: string;
  status: string;
  renewedForRenewalYear: boolean;
  missingMandatory: string[];
  warnings: string[];
}

interface BatchDates {
  noticeDate: string;
  startDate: string;
  lastDate: string;
  duesUpto: string;
  lateMonth: string;
  lateFeeDate1: string;
  lateFeeDate2: string;
  lateEndDate: string;
  noticeYear: string;
}

export default function TraderNotices() {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const isAdmin = Boolean(user?.roles?.some((r) => r.tier === "ADMIN"));
  const [noticeType, setNoticeType] = useState<NoticeType>("RENEWAL");
  const [locationId, setLocationId] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("Both");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Record<string, TraderRow>>({});
  const [dates, setDates] = useState<BatchDates | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [warnOpen, setWarnOpen] = useState(false);
  const [warningText, setWarningText] = useState("");
  const [regenerate, setRegenerate] = useState(false);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);

  const { data: yards = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ["/api/yards"] });
  const { data: context } = useQuery<{
    currentMarketYear: string;
    renewalMarketYear: string;
    dates: BatchDates;
    renewalWarning: string | null;
    lateWarning: string | null;
    secretaryWarning: string | null;
  }>({ queryKey: ["/api/ioms/trader-notices/context"] });

  const tradersQuery = useQuery<{
    currentMarketYear: string;
    renewalMarketYear: string;
    traders: TraderRow[];
  }>({
    queryKey: ["/api/ioms/trader-notices/traders", noticeType, locationId, statusFilter, debouncedQ],
    queryFn: async () => {
      const sp = new URLSearchParams({ noticeType, locationId, statusFilter, q: debouncedQ });
      const res = await fetch(`/api/ioms/trader-notices/traders?${sp}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load traders");
      return res.json();
    },
  });

  const traders = tradersQuery.data?.traders ?? [];
  const selectedRows = Object.values(selected);
  const batchDates = dates ?? context?.dates ?? null;
  const pageSize = 25;
  const pageCount = Math.max(1, Math.ceil(traders.length / pageSize));
  const pagedTraders = traders.slice(page * pageSize, page * pageSize + pageSize);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(q), 300);
    return () => window.clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    setPage(0);
  }, [noticeType, locationId, statusFilter, debouncedQ]);

  const generate = useMutation({
    mutationFn: async (confirmOutsideSchedule: boolean) => {
      const res = await fetch("/api/ioms/trader-notices/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          noticeType,
          locationId,
          statusFilter,
          licenceIds: selectedRows.map((r) => r.id),
          dates: batchDates,
          confirmOutsideSchedule,
          regenerate,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409 && body.needsConfirm) {
        const err = new Error(body.warning) as Error & { needsConfirm?: boolean; warning?: string };
        err.needsConfirm = true;
        err.warning = body.warning;
        throw err;
      }
      if (!res.ok) throw new Error(body.error ?? body.message ?? "Generation failed");
      return body as Record<string, unknown>;
    },
    onSuccess: (body) => {
      setResult(body);
      setReviewOpen(false);
      setWarnOpen(false);
      toast({ title: "Notice generation completed" });
      void qc.invalidateQueries({ queryKey: ["/api/ioms/trader-notices/history"] });
    },
    onError: (e: Error & { needsConfirm?: boolean; warning?: string }) => {
      if (e.needsConfirm) {
        setReviewOpen(false);
        setWarningText(e.warning ?? e.message);
        setWarnOpen(true);
        return;
      }
      toast({ title: "Failed", description: e.message, variant: "destructive" });
    },
  });

  const allSelected = traders.length > 0 && traders.every((t) => selected[t.id]);
  const typeLabel = noticeType === "RENEWAL" ? "Renewal Notice" : "Late Renewal Notice";

  const dateFields = useMemo(
    () =>
      [
        ["noticeDate", "Notice date"],
        ["startDate", "Renewal start date"],
        ["lastDate", "Last date for renewal"],
        ["duesUpto", "Dues up to"],
        ["lateMonth", "Late renewal month"],
        ["lateFeeDate1", "10% late fee up to"],
        ["lateFeeDate2", "25% late fee from"],
        ["lateEndDate", "Late renewal last date"],
        ["noticeYear", "Notice year"],
      ] as const,
    [],
  );

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold">Licence Renewal Notices</h1>
            <p className="text-sm text-muted-foreground">
              Current Market Year {context?.currentMarketYear ?? "—"} · Renewal Market Year{" "}
              {context?.renewalMarketYear ?? "—"}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" asChild>
              <Link href="/traders/notices/history">Notice history</Link>
            </Button>
            {isAdmin && (
              <Button variant="outline" asChild>
                <Link href="/traders/notice-templates">Template management</Link>
              </Button>
            )}
          </div>
        </div>

        {context?.secretaryWarning && (
          <Alert>
            <AlertTitle>Secretary configuration</AlertTitle>
            <AlertDescription>{context.secretaryWarning}</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Select traders</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <Label>Notice type</Label>
                <Select
                  value={noticeType}
                  onValueChange={(v) => {
                    setNoticeType(v as NoticeType);
                    setSelected({});
                    setResult(null);
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="RENEWAL">Renewal Notice</SelectItem>
                    <SelectItem value="LATE_RENEWAL">Late Renewal Notice</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Location</Label>
                <Select
                  value={locationId}
                  onValueChange={(v) => {
                    setLocationId(v);
                    setSelected({});
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Locations</SelectItem>
                    {yards.map((y) => (
                      <SelectItem key={y.id} value={y.id}>{y.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Trader status</Label>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => {
                    setStatusFilter(v);
                    setSelected({});
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Expired">Expired</SelectItem>
                    <SelectItem value="Both">Both</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Search</Label>
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or licence number" />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setSelected(Object.fromEntries(traders.map((t) => [t.id, t])))}>
                Select all
              </Button>
              <Button variant="outline" size="sm" onClick={() => setSelected({})}>Deselect all</Button>
              <Badge variant="secondary">{selectedRows.length} selected</Badge>
              <Badge>{typeLabel}</Badge>
            </div>

            <div className="overflow-auto border rounded-md max-h-[420px]">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-2 text-left">
                      <Checkbox
                        checked={allSelected}
                        onCheckedChange={(c) =>
                          setSelected(c === true ? Object.fromEntries(traders.map((t) => [t.id, t])) : {})
                        }
                        aria-label="Select all matching traders"
                      />
                    </th>
                    <th className="p-2 text-left">Trader Name</th>
                    <th className="p-2 text-left">Firm Name</th>
                    <th className="p-2 text-left">Licence Number</th>
                    <th className="p-2 text-left">Licence Class</th>
                    <th className="p-2 text-left">Location</th>
                    <th className="p-2 text-left">Status</th>
                    <th className="p-2 text-left">Renewal status</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedTraders.map((t) => (
                    <tr key={t.id} className="border-t">
                      <td className="p-2">
                        <Checkbox
                          checked={Boolean(selected[t.id])}
                          onCheckedChange={(c) =>
                            setSelected((s) => {
                              const next = { ...s };
                              if (c === true) next[t.id] = t;
                              else delete next[t.id];
                              return next;
                            })
                          }
                          aria-label={`Select ${t.traderName} ${t.licenceNo ?? ""}`}
                        />
                      </td>
                      <td className="p-2">{t.traderName}</td>
                      <td className="p-2">{t.firmName}</td>
                      <td className="p-2">{t.licenceNo}</td>
                      <td className="p-2">{t.licenceClass}</td>
                      <td className="p-2">{t.locationName}</td>
                      <td className="p-2">{t.status}</td>
                      <td className="p-2">
                        {t.renewedForRenewalYear ? "Renewed" : "Not renewed"}
                        {t.missingMandatory.length > 0 && (
                          <div className="text-destructive text-xs">Missing: {t.missingMandatory.join(", ")}</div>
                        )}
                        {t.warnings.length > 0 && (
                          <div className="text-amber-700 text-xs">{t.warnings.join(". ")}</div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {traders.length === 0 && (
                    <tr>
                      <td className="p-4 text-muted-foreground" colSpan={8}>
                        {tradersQuery.isLoading
                          ? "Loading traders…"
                          : tradersQuery.isError
                            ? "Failed to load traders."
                            : "No eligible traders for the selected filters."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {traders.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  Showing {page * pageSize + 1}–{Math.min(traders.length, (page + 1) * pageSize)} of {traders.length}
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page + 1 >= pageCount}
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Batch details for Market Year {context?.renewalMarketYear ?? ""}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            {batchDates &&
              dateFields.map(([key, label]) => (
                <div key={key}>
                  <Label>{label}</Label>
                  <Input
                    value={batchDates[key]}
                    onChange={(e) => setDates({ ...batchDates, [key]: e.target.value })}
                  />
                </div>
              ))}
            <div className="md:col-span-3 flex items-center gap-2">
              <Checkbox checked={regenerate} onCheckedChange={(c) => setRegenerate(c === true)} id="regen" />
              <Label htmlFor="regen">Regenerate even if a successful notice already exists</Label>
            </div>
            <div className="md:col-span-3">
              <Button disabled={selectedRows.length === 0} onClick={() => setReviewOpen(true)}>
                Review selected traders
              </Button>
            </div>
          </CardContent>
        </Card>

        {result && (
          <Card>
            <CardHeader>
              <CardTitle>Generation results</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Badge>Selected {String(result.selected ?? 0)}</Badge>
                <Badge variant="secondary">Successful {String(result.successCount ?? 0)}</Badge>
                <Badge variant="destructive">Failed {String(result.failCount ?? 0)}</Badge>
                <Badge variant="outline">Skipped {String(result.skippedCount ?? 0)}</Badge>
              </div>
              {Number(result.successCount ?? 0) > 0 && (
                <Button asChild>
                  <a href={`/api/ioms/trader-notices/batches/${String(result.batchId)}/zip`}>Download successful notices (ZIP)</a>
                </Button>
              )}
              <div className="overflow-auto border rounded-md">
                <table className="w-full text-sm">
                  <thead className="bg-muted">
                    <tr>
                      <th className="p-2 text-left">Trader</th>
                      <th className="p-2 text-left">Licence</th>
                      <th className="p-2 text-left">Status</th>
                      <th className="p-2 text-left">Details</th>
                      <th className="p-2 text-left">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {((result.results as Array<Record<string, unknown>>) ?? []).map((row) => (
                      <tr key={String(row.id)} className="border-t">
                        <td className="p-2">{String(row.traderName ?? "")}</td>
                        <td className="p-2">{String(row.licenceNo ?? "")}</td>
                        <td className="p-2">{String(row.status ?? "")}</td>
                        <td className="p-2">{String(row.failureReason ?? row.warningText ?? "")}</td>
                        <td className="p-2 space-x-2">
                          {row.status === "Successful" && (
                            <a className="underline" href={`/api/ioms/trader-notices/${String(row.id)}/pdf`}>Download PDF</a>
                          )}
                          {row.status === "Failed" && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={async () => {
                                const res = await fetch(`/api/ioms/trader-notices/${String(row.id)}/regenerate`, {
                                  method: "POST",
                                  credentials: "include",
                                });
                                const body = await res.json().catch(() => ({}));
                                if (!res.ok) {
                                  toast({ title: "Regeneration failed", description: body.error ?? body.message, variant: "destructive" });
                                  return;
                                }
                                const next = Array.isArray(body.results) ? body.results[0] : null;
                                setResult((prev) => {
                                  if (!prev || !next) return body as Record<string, unknown>;
                                  const results = ((prev.results as Array<Record<string, unknown>>) ?? []).map((item) =>
                                    String(item.id) === String(row.id) ? next : item,
                                  );
                                  const successCount = results.filter((item) => item.status === "Successful").length;
                                  const failCount = results.filter((item) => item.status === "Failed").length;
                                  const skippedCount = results.filter((item) => item.status === "Skipped").length;
                                  return {
                                    ...prev,
                                    successCount,
                                    failCount,
                                    skippedCount,
                                    downloadable: successCount,
                                    results,
                                  };
                                });
                              }}
                            >
                              Regenerate
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={reviewOpen} onOpenChange={setReviewOpen}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>
              Review {selectedRows.length} {selectedRows.length === 1 ? "trader" : "traders"} for {typeLabel}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Renewal Market Year {context?.renewalMarketYear}. Each selected trader will receive a separate Legal-size PDF.
          </p>
          <div className="max-h-72 overflow-auto border rounded-md">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="p-2 text-left">Trader</th>
                  <th className="p-2 text-left">Firm Name</th>
                  <th className="p-2 text-left">Licence</th>
                  <th className="p-2 text-left">Licence Class</th>
                  <th className="p-2 text-left">Location</th>
                  <th className="p-2 text-left">Status</th>
                  <th className="p-2 text-left">Renewal status</th>
                </tr>
              </thead>
              <tbody>
                {selectedRows.map((t) => (
                  <tr key={t.id} className="border-t">
                    <td className="p-2">
                      {t.traderName}
                      {t.missingMandatory.length > 0 && (
                        <div className="text-destructive text-xs">Missing: {t.missingMandatory.join(", ")}</div>
                      )}
                      {t.warnings.length > 0 && (
                        <div className="text-amber-700 text-xs">{t.warnings.join(". ")}</div>
                      )}
                    </td>
                    <td className="p-2">{t.firmName}</td>
                    <td className="p-2">{t.licenceNo}</td>
                    <td className="p-2">{t.licenceClass}</td>
                    <td className="p-2">{t.locationName}</td>
                    <td className="p-2">{t.status}</td>
                    <td className="p-2">{t.renewedForRenewalYear ? "Renewed" : "Not renewed"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReviewOpen(false)}>Cancel</Button>
            <Button onClick={() => generate.mutate(false)} disabled={generate.isPending}>
              {generate.isPending ? "Generating…" : "Generate notices"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={warnOpen} onOpenChange={setWarnOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Notice generation schedule</DialogTitle>
          </DialogHeader>
          <p>{warningText}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWarnOpen(false)}>Cancel</Button>
            <Button onClick={() => generate.mutate(true)} disabled={generate.isPending}>Proceed</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
