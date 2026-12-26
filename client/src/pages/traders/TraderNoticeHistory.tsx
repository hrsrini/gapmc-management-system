import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useToast } from "@/hooks/use-toast";

interface HistoryRow {
  id: string;
  traderName: string;
  firmName: string | null;
  licenceNo: string | null;
  locationName: string | null;
  noticeType: string;
  renewalMarketYear: string;
  generatedAt: string;
  generatedBy: string | null;
  generatedByName: string | null;
  templateVersion: number | null;
  status: string;
  failureReason: string | null;
  regeneratedAt: string | null;
  regeneratedBy: string | null;
  regeneratedByName: string | null;
}

function formatHistoryTime(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
}

export default function TraderNoticeHistory() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [renewalMarketYear, setRenewalMarketYear] = useState("");
  const [noticeType, setNoticeType] = useState("ALL");
  const [location, setLocation] = useState("");
  const [traderName, setTraderName] = useState("");
  const [licenceNo, setLicenceNo] = useState("");
  const [status, setStatus] = useState("ALL");

  const { data, isLoading, isError } = useQuery<{ rows: HistoryRow[] }>({
    queryKey: ["/api/ioms/trader-notices/history", renewalMarketYear, noticeType, location, traderName, licenceNo, status],
    queryFn: async () => {
      const sp = new URLSearchParams();
      if (renewalMarketYear) sp.set("renewalMarketYear", renewalMarketYear);
      if (noticeType !== "ALL") sp.set("noticeType", noticeType);
      if (location) sp.set("location", location);
      if (traderName) sp.set("traderName", traderName);
      if (licenceNo) sp.set("licenceNo", licenceNo);
      if (status !== "ALL") sp.set("status", status);
      const res = await fetch(`/api/ioms/trader-notices/history?${sp}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load history");
      return res.json();
    },
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Notice generation history</h1>
          <Button variant="outline" asChild>
            <Link href="/traders/notices">Back to generation</Link>
          </Button>
        </div>
        <Card>
          <CardHeader><CardTitle>Search</CardTitle></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            <div>
              <Label>Renewal Market Year</Label>
              <Input value={renewalMarketYear} onChange={(e) => setRenewalMarketYear(e.target.value)} placeholder="2027-28" />
            </div>
            <div>
              <Label>Notice type</Label>
              <Select value={noticeType} onValueChange={setNoticeType}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All</SelectItem>
                  <SelectItem value="RENEWAL">Renewal Notice</SelectItem>
                  <SelectItem value="LATE_RENEWAL">Late Renewal Notice</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Location</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} />
            </div>
            <div>
              <Label>Trader name</Label>
              <Input value={traderName} onChange={(e) => setTraderName(e.target.value)} />
            </div>
            <div>
              <Label>Licence number</Label>
              <Input value={licenceNo} onChange={(e) => setLicenceNo(e.target.value)} />
            </div>
            <div>
              <Label>Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All</SelectItem>
                  <SelectItem value="Successful">Successful</SelectItem>
                  <SelectItem value="Failed">Failed</SelectItem>
                  <SelectItem value="Skipped">Skipped</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>
        <div className="overflow-auto border rounded-md">
          <table className="w-full text-sm">
            <thead className="bg-muted">
              <tr>
                <th className="p-2 text-left">Trader</th>
                <th className="p-2 text-left">Licence</th>
                <th className="p-2 text-left">Location</th>
                <th className="p-2 text-left">Type</th>
                <th className="p-2 text-left">Renewal Market Year</th>
                <th className="p-2 text-left">Generated</th>
                <th className="p-2 text-left">Generated by</th>
                <th className="p-2 text-left">Regenerated</th>
                <th className="p-2 text-left">Template</th>
                <th className="p-2 text-left">Status</th>
                <th className="p-2 text-left">PDF</th>
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-2">{row.traderName}<div className="text-xs text-muted-foreground">{row.firmName}</div></td>
                  <td className="p-2">{row.licenceNo}</td>
                  <td className="p-2">{row.locationName}</td>
                  <td className="p-2">{row.noticeType === "LATE_RENEWAL" ? "Late Renewal" : "Renewal"}</td>
                  <td className="p-2">{row.renewalMarketYear}</td>
                  <td className="p-2">{formatHistoryTime(row.generatedAt)}</td>
                  <td className="p-2">{row.generatedByName ?? "—"}</td>
                  <td className="p-2">
                    {row.regeneratedAt
                      ? `${formatHistoryTime(row.regeneratedAt)}${row.regeneratedByName ? ` · ${row.regeneratedByName}` : ""}`
                      : "—"}
                  </td>
                  <td className="p-2">{row.templateVersion ?? "—"}</td>
                  <td className="p-2">{row.status}{row.failureReason ? ` · ${row.failureReason}` : ""}</td>
                  <td className="p-2 space-x-2">
                    {row.status === "Successful" && (
                      <a className="underline" href={`/api/ioms/trader-notices/${row.id}/pdf`}>Download</a>
                    )}
                    {row.status === "Failed" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={async () => {
                          const res = await fetch(`/api/ioms/trader-notices/${row.id}/regenerate`, {
                            method: "POST",
                            credentials: "include",
                          });
                          const body = await res.json().catch(() => ({}));
                          if (!res.ok) {
                            toast({
                              title: "Regeneration failed",
                              description: body.error ?? body.message,
                              variant: "destructive",
                            });
                            return;
                          }
                          const next = Array.isArray(body.results) ? body.results[0] : null;
                          toast({
                            title: next?.status === "Successful" ? "Notice regenerated" : "Regeneration finished",
                            description: next?.failureReason ?? undefined,
                          });
                          void qc.invalidateQueries({ queryKey: ["/api/ioms/trader-notices/history"] });
                        }}
                      >
                        Regenerate
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {(data?.rows ?? []).length === 0 && (
                <tr>
                  <td className="p-4 text-muted-foreground" colSpan={11}>
                    {isLoading ? "Loading history…" : isError ? "Failed to load notice history." : "No notice records match the selected filters."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
