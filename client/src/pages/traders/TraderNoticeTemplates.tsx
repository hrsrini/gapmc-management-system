import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

interface TemplateRow {
  id: string;
  noticeType: string;
  version: number;
  fileName: string;
  status: string;
  uploadedAt: string;
  placeholders: string[];
  mapping: Record<string, string>;
  validation: { ok: boolean; unsupported: string[]; missing: string[] };
}

export default function TraderNoticeTemplates() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [noticeType, setNoticeType] = useState<"RENEWAL" | "LATE_RENEWAL">("RENEWAL");
  const [file, setFile] = useState<File | null>(null);
  const [mappingDraft, setMappingDraft] = useState<Record<string, Record<string, string>>>({});

  const { data, isLoading, isError } = useQuery<{
    sourceFields: { key: string; label: string }[];
    rows: TemplateRow[];
  }>({ queryKey: ["/api/ioms/trader-notice-templates"] });

  const rows = useMemo(
    () => (data?.rows ?? []).filter((r) => r.noticeType === noticeType),
    [data, noticeType],
  );
  const active = rows.find((r) => r.status === "Active");

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a .docx template");
      const fd = new FormData();
      fd.set("file", file);
      fd.set("noticeType", noticeType);
      const res = await fetch("/api/ioms/trader-notice-templates", { method: "POST", body: fd, credentials: "include" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? body.message ?? "Upload failed");
      return body;
    },
    onSuccess: () => {
      toast({ title: "Template uploaded" });
      setFile(null);
      void qc.invalidateQueries({ queryKey: ["/api/ioms/trader-notice-templates"] });
    },
    onError: (e: Error) => toast({ title: "Upload failed", description: e.message, variant: "destructive" }),
  });

  return (
    <AppShell>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Notice template management</h1>
          <Button variant="outline" asChild>
            <Link href="/traders/notices">Back to generation</Link>
          </Button>
        </div>
        <div className="flex gap-2">
          <Button variant={noticeType === "RENEWAL" ? "default" : "outline"} onClick={() => setNoticeType("RENEWAL")}>
            Renewal Notice
          </Button>
          <Button variant={noticeType === "LATE_RENEWAL" ? "default" : "outline"} onClick={() => setNoticeType("LATE_RENEWAL")}>
            Late Renewal Notice
          </Button>
        </div>
        {isLoading && <p className="text-sm text-muted-foreground">Loading templates…</p>}
        {isError && <p className="text-sm text-destructive">Failed to load notice templates.</p>}
        {active && (
          <Card>
            <CardHeader><CardTitle>Active template</CardTitle></CardHeader>
            <CardContent>
              Version {active.version} · {active.fileName} · {active.status}
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader><CardTitle>Upload or replace template</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3">
            <div>
              <Label>Word .docx file</Label>
              <input type="file" accept=".docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
            <Button onClick={() => upload.mutate()} disabled={upload.isPending}>Upload</Button>
          </CardContent>
        </Card>
        {rows.map((row) => {
          const mapping = mappingDraft[row.id] ?? row.mapping;
          return (
            <Card key={row.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  Version {row.version}
                  <Badge>{row.status}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-sm">
                  {row.fileName} · uploaded{" "}
                  {Number.isNaN(new Date(row.uploadedAt).getTime())
                    ? row.uploadedAt
                    : new Date(row.uploadedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}
                </div>
                {!row.validation.ok && (
                  <div className="text-sm text-destructive">
                    {row.validation.missing.length > 0 && <div>Missing mandatory placeholders: {row.validation.missing.join(", ")}</div>}
                    {row.validation.unsupported.length > 0 && <div>Unsupported placeholders: {row.validation.unsupported.join(", ")}</div>}
                  </div>
                )}
                <div className="grid gap-2 md:grid-cols-2">
                  {row.placeholders.map((ph) => (
                    <div key={ph}>
                      <Label>{`{{${ph}}}`}</Label>
                      <Select
                        value={mapping[ph] ?? ph}
                        onValueChange={(v) =>
                          setMappingDraft((s) => ({ ...s, [row.id]: { ...mapping, [ph]: v } }))
                        }
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(data?.sourceFields ?? []).map((f) => (
                            <SelectItem key={f.key} value={f.key}>{f.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const res = await fetch(`/api/ioms/trader-notice-templates/${row.id}/mapping`, {
                        method: "PUT",
                        headers: { "Content-Type": "application/json" },
                        credentials: "include",
                        body: JSON.stringify({ mapping }),
                      });
                      if (!res.ok) toast({ title: "Mapping failed", variant: "destructive" });
                      else {
                        toast({ title: "Mapping saved" });
                        void qc.invalidateQueries({ queryKey: ["/api/ioms/trader-notice-templates"] });
                      }
                    }}
                  >
                    Save mapping
                  </Button>
                  <Button variant="outline" asChild>
                    <a href={`/api/ioms/trader-notice-templates/${row.id}/preview`} target="_blank" rel="noreferrer">Preview</a>
                  </Button>
                  <Button variant="outline" asChild>
                    <a href={`/api/ioms/trader-notice-templates/${row.id}/file`}>Download template</a>
                  </Button>
                  <Button
                    disabled={row.status === "Active"}
                    onClick={async () => {
                      const res = await fetch(`/api/ioms/trader-notice-templates/${row.id}/activate`, {
                        method: "POST",
                        credentials: "include",
                      });
                      const body = await res.json().catch(() => ({}));
                      if (!res.ok) toast({ title: "Activation failed", description: body.error ?? body.message, variant: "destructive" });
                      else {
                        toast({ title: "Template activated" });
                        void qc.invalidateQueries({ queryKey: ["/api/ioms/trader-notice-templates"] });
                      }
                    }}
                  >
                    Activate
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </AppShell>
  );
}
