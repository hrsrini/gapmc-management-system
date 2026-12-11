import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  FileText,
  Upload,
  CheckCircle2,
  XCircle,
  Clock,
  Lock,
  AlertTriangle,
  ExternalLink,
} from "lucide-react";
import {
  LTC_ENCASHMENT_ORDER_FILENAME,
  LTC_ENCASHMENT_REQUIRED_DAYS,
  LTC_REJECTED_BLOCKING_MESSAGE,
  buildLtcEncashmentServiceBookText,
  formatYmdToDmySlash,
} from "@shared/hr-ltc-encashment";

interface LtcEncashmentApp {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmpId: string | null;
  designation: string;
  officeName: string;
  appliedAt: string | null;
  applicationDate?: string | null;
  fromDate: string;
  toDate: string;
  fileNo: string | null;
  orderDate: string | null;
  ltcBlockYear: string | null;
  encashmentFromDate: string | null;
  encashmentToDate: string | null;
  encashmentDays: number | null;
  ltcFormFileUrl: string | null;
  ltcFormFileName: string | null;
  ltcStatus: string | null;
  ltcOrderNo: string | null;
  ltcOrderDate: string | null;
  ltcOrderFileUrl: string | null;
  ltcOrderFileName: string | null;
  encashmentStatus: string | null;
  encashmentOrderNo: string | null;
  encashmentOrderDate: string | null;
  encashmentOrderFileUrl: string | null;
  encashmentOrderFileName: string | null;
  generatedEncashmentOrderNo: string | null;
  generatedEncashmentOrderDate: string | null;
  generatedEncashmentOrderFileUrl: string | null;
  encashmentProcessed: boolean | null;
  encashmentProcessedAt: string | null;
  currentElBalance: number;
  stage: "pending" | "processed";
}

type StageTab = "pending" | "processed" | "all";

interface FieldErrors {
  ltcStatus?: string;
  ltcOrderFile?: string;
  ltcOrderNo?: string;
  ltcOrderDate?: string;
  encashmentStatus?: string;
  encashmentOrderFile?: string;
  encashmentOrderNo?: string;
  encashmentOrderDate?: string;
}

export default function HrLtcStatusUpdate() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [tab, setTab] = useState<StageTab>("pending");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Section A state
  const [ltcStatus, setLtcStatus] = useState<"" | "Approved" | "Rejected">("");
  const [ltcOrderNo, setLtcOrderNo] = useState("");
  const [ltcOrderDate, setLtcOrderDate] = useState("");
  const [ltcOrderFileUrl, setLtcOrderFileUrl] = useState("");
  const [ltcOrderFileName, setLtcOrderFileName] = useState("");
  const [uploadingA, setUploadingA] = useState(false);

  // Section B state
  const [encashmentStatus, setEncashmentStatus] = useState<"" | "Approved" | "Rejected">("");
  const [encashmentOrderNo, setEncashmentOrderNo] = useState("");
  const [encashmentOrderDate, setEncashmentOrderDate] = useState("");
  const [encashmentOrderFileUrl, setEncashmentOrderFileUrl] = useState("");
  const [encashmentOrderFileName, setEncashmentOrderFileName] = useState("");
  const [uploadingB, setUploadingB] = useState(false);

  const [errors, setErrors] = useState<FieldErrors>({});

  const { data: apps = [], isLoading } = useQuery<LtcEncashmentApp[]>({
    queryKey: ["/api/hr/ltc-encashment"],
  });

  const pendingCount = useMemo(() => apps.filter((a) => a.stage === "pending").length, [apps]);
  const processedCount = useMemo(() => apps.filter((a) => a.stage === "processed").length, [apps]);

  const filteredApps = useMemo(() => {
    if (tab === "pending") return apps.filter((a) => a.stage === "pending");
    if (tab === "processed") return apps.filter((a) => a.stage === "processed");
    return apps;
  }, [apps, tab]);

  const selectedApp = useMemo(
    () => apps.find((a) => a.id === selectedId) ?? null,
    [apps, selectedId],
  );

  const resetForm = () => {
    setLtcStatus("");
    setLtcOrderNo("");
    setLtcOrderDate("");
    setLtcOrderFileUrl("");
    setLtcOrderFileName("");
    setEncashmentStatus("");
    setEncashmentOrderNo("");
    setEncashmentOrderDate("");
    setEncashmentOrderFileUrl("");
    setEncashmentOrderFileName("");
    setErrors({});
  };

  const handleSelect = (app: LtcEncashmentApp) => {
    setSelectedId(app.id);
    resetForm();
  };

  const uploadPdf = async (
    file: File,
    setBusy: (v: boolean) => void,
    onDone: (url: string, name: string) => void,
    errKey: "ltcOrderFile" | "encashmentOrderFile",
  ) => {
    setErrors((prev) => ({ ...prev, [errKey]: undefined }));
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setErrors((prev) => ({ ...prev, [errKey]: "Only PDF files are accepted." }));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrors((prev) => ({ ...prev, [errKey]: "File is larger than 5MB. Choose a smaller scan." }));
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/hr/leaves/supporting-document-upload", {
        method: "POST",
        body: fd,
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? "Upload failed");
      onDone((data as { url: string }).url, file.name);
    } catch (err) {
      setErrors((prev) => ({
        ...prev,
        [errKey]: err instanceof Error ? err.message : "Upload failed",
      }));
    } finally {
      setBusy(false);
    }
  };

  const saveMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/hr/ltc-encashment/${encodeURIComponent(id)}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ltcStatus,
          ltcOrderNo: ltcOrderNo.trim(),
          ltcOrderDate,
          ltcOrderFileUrl,
          ltcOrderFileName: ltcOrderFileName || null,
          encashmentStatus,
          encashmentOrderNo: encashmentOrderNo.trim(),
          encashmentOrderDate,
          encashmentOrderFileUrl,
          encashmentOrderFileName: encashmentOrderFileName || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error ?? res.statusText);
      }
      return data as {
        balanceBefore: number | null;
        balanceAfter: number | null;
        generatedOrderNo: string | null;
      };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/hr/ltc-encashment"] });
      queryClient.invalidateQueries({ queryKey: ["/api/hr/leaves"] });
      toast({
        title: "LTC status saved",
        description: data.generatedOrderNo
          ? `Order ${data.generatedOrderNo} generated (${LTC_ENCASHMENT_ORDER_FILENAME}). Balance: ${data.balanceBefore} → ${data.balanceAfter} days.`
          : "Decision recorded and application moved to Processed.",
      });
    },
    onError: (e: Error) => {
      toast({ title: "Save failed", description: e.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    if (!selectedApp || selectedApp.encashmentProcessed) return;
    const todayYmd = new Date().toISOString().slice(0, 10);
    const nextErrors: FieldErrors = {};

    if (!ltcStatus) nextErrors.ltcStatus = "Select Approved or Rejected.";
    if (!ltcOrderFileUrl) nextErrors.ltcOrderFile = "Upload the order copy.";
    if (!ltcOrderNo.trim()) nextErrors.ltcOrderNo = "Enter the order code or number.";
    if (!ltcOrderDate) nextErrors.ltcOrderDate = "Enter the order date.";
    else if (ltcOrderDate > todayYmd) nextErrors.ltcOrderDate = "Order date cannot be in the future.";

    if (!encashmentStatus) nextErrors.encashmentStatus = "Select Approved or Rejected.";
    else if (ltcStatus === "Rejected" && encashmentStatus === "Approved") {
      nextErrors.encashmentStatus = LTC_REJECTED_BLOCKING_MESSAGE;
    }
    if (!encashmentOrderFileUrl) nextErrors.encashmentOrderFile = "Upload the order copy.";
    if (!encashmentOrderNo.trim()) nextErrors.encashmentOrderNo = "Enter the order code or number.";
    if (!encashmentOrderDate) nextErrors.encashmentOrderDate = "Enter the order date.";
    else if (encashmentOrderDate > todayYmd) nextErrors.encashmentOrderDate = "Order date cannot be in the future.";

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    saveMutation.mutate(selectedApp.id);
  };

  const todayYmd = new Date().toISOString().slice(0, 10);
  const encashDays = selectedApp?.encashmentDays ?? LTC_ENCASHMENT_REQUIRED_DAYS;

  return (
    <AppShell breadcrumbs={[{ label: "HR", href: "/hr/employees" }, { label: "LTC Status Update" }]}>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">LTC Application Status Update (Accounts)</h1>
            <p className="text-sm text-muted-foreground">
              Record Accounts decisions and manual sanction orders for LTC and 10-day Earned Leave encashment.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={tab === "pending" ? "default" : "outline"}
              onClick={() => setTab("pending")}
            >
              Pending at Accounts ({pendingCount})
            </Button>
            <Button
              size="sm"
              variant={tab === "processed" ? "default" : "outline"}
              onClick={() => setTab("processed")}
            >
              Processed ({processedCount})
            </Button>
            <Button
              size="sm"
              variant={tab === "all" ? "default" : "outline"}
              onClick={() => setTab("all")}
            >
              All ({apps.length})
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Applications list */}
          <Card className="lg:col-span-5">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">LTC Applications</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {isLoading ? (
                <Skeleton className="h-48 w-full" />
              ) : filteredApps.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  No LTC encashment applications in this stage.
                </p>
              ) : (
                filteredApps.map((app) => {
                  const isSelected = app.id === selectedId;
                  const stageBadge =
                    app.stage === "pending" ? (
                      <Badge variant="secondary" className="gap-1">
                        <Clock className="h-3 w-3" /> Pending at Accounts
                      </Badge>
                    ) : app.encashmentStatus === "Approved" ? (
                      <Badge className="bg-emerald-600 hover:bg-emerald-600 gap-1">
                        <CheckCircle2 className="h-3 w-3" /> Processed Approved
                      </Badge>
                    ) : (
                      <Badge variant="destructive" className="gap-1">
                        <XCircle className="h-3 w-3" /> Processed Rejected
                      </Badge>
                    );

                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleSelect(app)}
                      className={`w-full text-left rounded-md border p-3 transition-colors ${
                        isSelected
                          ? "border-primary bg-primary/5"
                          : "hover:bg-muted/50"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-medium text-sm">{app.employeeName}</div>
                          <div className="text-xs text-muted-foreground">
                            {app.designation} · {app.officeName}
                          </div>
                        </div>
                        {stageBadge}
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                        <span>Applied: {formatYmdToDmySlash(app.appliedAt || app.fromDate)}</span>
                        <span>EL Balance: {app.currentElBalance} days</span>
                      </div>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          {/* Right: Detail & Decision form */}
          <Card className="lg:col-span-7">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                {selectedApp ? `${selectedApp.employeeName} — LTC & Encashment Decision` : "Select an application"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!selectedApp ? (
                <p className="text-sm text-muted-foreground py-12 text-center">
                  Select an LTC application from the list to view details and record the Accounts decision.
                </p>
              ) : (
                <div className="space-y-5">
                  {/* Summary header */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-md border bg-muted/30 p-3 text-xs">
                    <div>
                      <span className="text-muted-foreground block">Employee</span>
                      <span className="font-medium">{selectedApp.employeeName}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Designation / Office</span>
                      <span className="font-medium">{selectedApp.designation} · {selectedApp.officeName}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Application Date</span>
                      <span className="font-medium">{formatYmdToDmySlash(selectedApp.appliedAt || selectedApp.fromDate)}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Leave Order (Order 1)</span>
                      <span className="font-medium">
                        {selectedApp.fileNo || "Pending"} {selectedApp.orderDate ? `(${formatYmdToDmySlash(selectedApp.orderDate)})` : ""}
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Encashment Period</span>
                      <span className="font-medium">
                        {formatYmdToDmySlash(selectedApp.encashmentFromDate)} to {formatYmdToDmySlash(selectedApp.encashmentToDate)} ({encashDays} days)
                      </span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block">Earned Leave Balance</span>
                      <span className="font-semibold text-primary">{selectedApp.currentElBalance} days</span>
                    </div>
                  </div>

                  {selectedApp.ltcFormFileUrl && (
                    <div className="flex items-center gap-2 text-xs">
                      <FileText className="h-4 w-4 text-blue-600" />
                      <span>Applicant LTC Form:</span>
                      <a
                        href={selectedApp.ltcFormFileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline inline-flex items-center gap-1"
                      >
                        {selectedApp.ltcFormFileName || "View scanned LTC form"}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}

                  {selectedApp.encashmentProcessed ? (
                    /* Read-only locked view for Processed application */
                    <div className="space-y-4">
                      <div className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50/60 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                        <Lock className="h-4 w-4 shrink-0" />
                        <span>This application has been processed and is locked. A second save is not permitted.</span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="rounded-md border p-3 space-y-1.5 text-sm">
                          <div className="font-semibold">Section A — LTC Application</div>
                          <div>Status: <Badge variant={selectedApp.ltcStatus === "Approved" ? "default" : "destructive"}>{selectedApp.ltcStatus}</Badge></div>
                          <div className="text-xs text-muted-foreground">Order No.: {selectedApp.ltcOrderNo}</div>
                          <div className="text-xs text-muted-foreground">Order Date: {formatYmdToDmySlash(selectedApp.ltcOrderDate)}</div>
                          {selectedApp.ltcOrderFileUrl && (
                            <a href={selectedApp.ltcOrderFileUrl} target="_blank" rel="noreferrer" className="text-xs text-primary underline inline-flex items-center gap-1">
                              View uploaded order <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                        <div className="rounded-md border p-3 space-y-1.5 text-sm">
                          <div className="font-semibold">Section B — Leave Encashment ({encashDays} days)</div>
                          <div>Status: <Badge variant={selectedApp.encashmentStatus === "Approved" ? "default" : "destructive"}>{selectedApp.encashmentStatus}</Badge></div>
                          <div className="text-xs text-muted-foreground">Order No.: {selectedApp.encashmentOrderNo}</div>
                          <div className="text-xs text-muted-foreground">Order Date: {formatYmdToDmySlash(selectedApp.encashmentOrderDate)}</div>
                          {selectedApp.encashmentOrderFileUrl && (
                            <a href={selectedApp.encashmentOrderFileUrl} target="_blank" rel="noreferrer" className="text-xs text-primary underline inline-flex items-center gap-1">
                              View uploaded order <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </div>

                      {selectedApp.encashmentStatus === "Approved" && selectedApp.generatedEncashmentOrderNo && (
                        <div className="rounded-md border border-emerald-300 bg-emerald-50/50 dark:bg-emerald-950/30 p-3 space-y-2">
                          <div className="font-semibold text-sm text-emerald-800 dark:text-emerald-300">
                            Generated Final Order (Order 2)
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Order No.: <strong>{selectedApp.generatedEncashmentOrderNo}</strong> · Date: {formatYmdToDmySlash(selectedApp.generatedEncashmentOrderDate)}
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => window.open(`/api/hr/leaves/${selectedApp.id}/ltc-encashment-order`, "_blank")}
                          >
                            <FileText className="h-4 w-4 mr-1.5" />
                            Download {LTC_ENCASHMENT_ORDER_FILENAME}
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Editable form for Pending application */
                    <div className="space-y-5">
                      {/* Section A */}
                      <div className="rounded-md border p-4 space-y-3">
                        <h3 className="font-semibold text-sm">Section A — LTC Application Decision</h3>
                        <div className="space-y-1">
                          <Label>LTC application status <span className="text-destructive">*</span></Label>
                          <div className="flex items-center gap-4 pt-1">
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name="sec-a-status"
                                checked={ltcStatus === "Approved"}
                                onChange={() => {
                                  setLtcStatus("Approved");
                                  setErrors((p) => ({ ...p, ltcStatus: undefined }));
                                }}
                              />
                              Approved
                            </label>
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name="sec-a-status"
                                checked={ltcStatus === "Rejected"}
                                onChange={() => {
                                  setLtcStatus("Rejected");
                                  if (encashmentStatus === "Approved") {
                                    setEncashmentStatus("");
                                  }
                                  setErrors((p) => ({ ...p, ltcStatus: undefined, encashmentStatus: undefined }));
                                }}
                              />
                              Rejected
                            </label>
                          </div>
                          {errors.ltcStatus && <p className="text-xs text-destructive">{errors.ltcStatus}</p>}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label>Order code / number <span className="text-destructive">*</span></Label>
                            <Input
                              value={ltcOrderNo}
                              onChange={(e) => {
                                setLtcOrderNo(e.target.value);
                                setErrors((p) => ({ ...p, ltcOrderNo: undefined }));
                              }}
                              placeholder="e.g. GAPLMB/37-A/ACCTS/2026/345"
                            />
                            {errors.ltcOrderNo && <p className="text-xs text-destructive">{errors.ltcOrderNo}</p>}
                          </div>
                          <div className="space-y-1">
                            <Label>Order date <span className="text-destructive">*</span></Label>
                            <Input
                              type="date"
                              max={todayYmd}
                              value={ltcOrderDate}
                              onChange={(e) => {
                                setLtcOrderDate(e.target.value);
                                setErrors((p) => ({ ...p, ltcOrderDate: undefined }));
                              }}
                            />
                            {errors.ltcOrderDate && <p className="text-xs text-destructive">{errors.ltcOrderDate}</p>}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label>Upload order copy (PDF, max 5MB) <span className="text-destructive">*</span></Label>
                          <Input
                            type="file"
                            accept="application/pdf,.pdf"
                            disabled={uploadingA}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void uploadPdf(
                                  file,
                                  setUploadingA,
                                  (url, name) => {
                                    setLtcOrderFileUrl(url);
                                    setLtcOrderFileName(name);
                                  },
                                  "ltcOrderFile",
                                );
                              }
                            }}
                          />
                          {uploadingA && <p className="text-xs text-muted-foreground">Uploading...</p>}
                          {ltcOrderFileName && !uploadingA && (
                            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                              <Upload className="h-3 w-3" /> {ltcOrderFileName}
                            </p>
                          )}
                          {errors.ltcOrderFile && <p className="text-xs text-destructive">{errors.ltcOrderFile}</p>}
                        </div>
                      </div>

                      {/* Section B */}
                      <div className="rounded-md border p-4 space-y-3">
                        <h3 className="font-semibold text-sm">Section B — Leave Encashment ({encashDays} days) Decision</h3>

                        {ltcStatus === "Rejected" && (
                          <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                            <AlertTriangle className="h-4 w-4 shrink-0" />
                            <span>{LTC_REJECTED_BLOCKING_MESSAGE}</span>
                          </div>
                        )}

                        <div className="space-y-1">
                          <Label>Leave encashment ({encashDays} days) status <span className="text-destructive">*</span></Label>
                          <div className="flex items-center gap-4 pt-1">
                            <label className={`flex items-center gap-2 text-sm ${ltcStatus === "Rejected" ? "opacity-50 cursor-not-allowed" : ""}`}>
                              <input
                                type="radio"
                                name="sec-b-status"
                                disabled={ltcStatus === "Rejected"}
                                checked={encashmentStatus === "Approved"}
                                onChange={() => {
                                  setEncashmentStatus("Approved");
                                  setErrors((p) => ({ ...p, encashmentStatus: undefined }));
                                }}
                              />
                              Approved
                            </label>
                            <label className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name="sec-b-status"
                                checked={encashmentStatus === "Rejected"}
                                onChange={() => {
                                  setEncashmentStatus("Rejected");
                                  setErrors((p) => ({ ...p, encashmentStatus: undefined }));
                                }}
                              />
                              Rejected
                            </label>
                          </div>
                          {errors.encashmentStatus && <p className="text-xs text-destructive">{errors.encashmentStatus}</p>}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <Label>Order code / number <span className="text-destructive">*</span></Label>
                            <Input
                              value={encashmentOrderNo}
                              onChange={(e) => {
                                setEncashmentOrderNo(e.target.value);
                                setErrors((p) => ({ ...p, encashmentOrderNo: undefined }));
                              }}
                              placeholder="e.g. GAPLMB/37-A/ACCTS/2026/345"
                            />
                            {errors.encashmentOrderNo && <p className="text-xs text-destructive">{errors.encashmentOrderNo}</p>}
                          </div>
                          <div className="space-y-1">
                            <Label>Order date <span className="text-destructive">*</span></Label>
                            <Input
                              type="date"
                              max={todayYmd}
                              value={encashmentOrderDate}
                              onChange={(e) => {
                                setEncashmentOrderDate(e.target.value);
                                setErrors((p) => ({ ...p, encashmentOrderDate: undefined }));
                              }}
                            />
                            {errors.encashmentOrderDate && <p className="text-xs text-destructive">{errors.encashmentOrderDate}</p>}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label>Upload order copy (PDF, max 5MB) <span className="text-destructive">*</span></Label>
                          <Input
                            type="file"
                            accept="application/pdf,.pdf"
                            disabled={uploadingB}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                void uploadPdf(
                                  file,
                                  setUploadingB,
                                  (url, name) => {
                                    setEncashmentOrderFileUrl(url);
                                    setEncashmentOrderFileName(name);
                                  },
                                  "encashmentOrderFile",
                                );
                              }
                            }}
                          />
                          {uploadingB && <p className="text-xs text-muted-foreground">Uploading...</p>}
                          {encashmentOrderFileName && !uploadingB && (
                            <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                              <Upload className="h-3 w-3" /> {encashmentOrderFileName}
                            </p>
                          )}
                          {errors.encashmentOrderFile && <p className="text-xs text-destructive">{errors.encashmentOrderFile}</p>}
                        </div>
                      </div>

                      {/* Section C Preview */}
                      <div className="rounded-md border bg-muted/30 p-4 space-y-2 text-xs">
                        <div className="font-semibold text-sm">Section C — System Actions on Save</div>
                        {encashmentStatus === "Approved" ? (
                          <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                            <li>
                              Deduct <strong>{encashDays} days</strong> from Earned Leave balance:{" "}
                              <strong>{selectedApp.currentElBalance}</strong> →{" "}
                              <strong>{Math.max(0, selectedApp.currentElBalance - encashDays)} days</strong>.
                            </li>
                            <li>
                              Post Service Book entry:{" "}
                              <span className="italic">
                                &ldquo;{buildLtcEncashmentServiceBookText(encashmentOrderNo || "[Order No]", encashmentOrderDate || todayYmd)}&rdquo;
                              </span>
                            </li>
                            <li>
                              Generate <strong>{LTC_ENCASHMENT_ORDER_FILENAME}</strong> and post it to the employee&apos;s Documents section and Leave application result page.
                            </li>
                          </ul>
                        ) : encashmentStatus === "Rejected" ? (
                          <ul className="list-disc pl-4 space-y-1 text-muted-foreground">
                            <li>No deduction from Earned Leave balance (stays <strong>{selectedApp.currentElBalance} days</strong>).</li>
                            <li>No Service Book entry and no final order generated.</li>
                            <li>Rejection order copy, number, and date are stored in the LTC record.</li>
                          </ul>
                        ) : (
                          <p className="text-muted-foreground">
                            Select Approved or Rejected in Section B to preview the system actions.
                          </p>
                        )}
                      </div>

                      <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={resetForm} disabled={saveMutation.isPending}>
                          Reset
                        </Button>
                        <Button onClick={handleSave} disabled={saveMutation.isPending || uploadingA || uploadingB}>
                          {saveMutation.isPending ? "Saving..." : "Submit Decision"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
