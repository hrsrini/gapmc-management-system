import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ClientDataGrid } from "@/components/reports/ClientDataGrid";
import type { ReportTableColumn } from "@/components/reports/ReportDataTable";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useYardLabels } from "@/hooks/useYardLabels";
import { FileSpreadsheet, FileText, History, Landmark, Loader2, MapPin, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { formatApiDateOrDateTime } from "@/lib/dateFormat";
import {
  BANK_ACCOUNT_CHANGE_REASONS,
  type BankAccountChangeReason,
} from "@shared/bank-account-change";

interface BankAccountRow {
  id: string;
  bankName: string;
  accountNumber: string;
  ifscCode?: string | null;
  branch?: string | null;
  isActive: boolean;
  yardIds: string[];
  roleTiers: string[];
  linkedDepositCount?: number;
  canDelete?: boolean;
}

interface YardRef {
  id: string;
  name: string;
  code: string;
}

interface MappingHistoryRow {
  id: string;
  actionType: string;
  yardId: string | null;
  previousMapping: string[];
  newMapping: string[];
  remarks: string | null;
  changedByName: string | null;
  changedAt: string;
}

interface DetailChangeHistoryRow {
  id: string;
  changeReason: string;
  changeRemarks: string | null;
  previous: { accountNumber: string; bankName: string; branch: string; ifscCode: string };
  updated: { accountNumber: string; bankName: string; branch: string; ifscCode: string };
  changedByName: string | null;
  changedAt: string;
}

const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** Empty or every current yard selected → persist [] (= All Locations, including future yards). */
function normalizeYardIdsForAllLocations(selected: string[], allYardIds: string[]): string[] {
  if (selected.length === 0) return [];
  if (allYardIds.length === 0) return selected;
  if (selected.length < allYardIds.length) return selected;
  const set = new Set(selected);
  if (allYardIds.every((id) => set.has(id))) return [];
  return selected;
}

async function downloadBlob(url: string, fallbackName: string) {
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error ?? res.statusText);
  }
  const blob = await res.blob();
  const cd = res.headers.get("Content-Disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(cd);
  const filename = match?.[1] ?? fallbackName;
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}

export default function AdminBankAccounts() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [accountNumber, setAccountNumber] = useState("");
  const [bankName, setBankName] = useState("");
  const [branch, setBranch] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [yardIds, setYardIds] = useState<string[]>([]);
  const [createStatus, setCreateStatus] = useState<"Active" | "Inactive">("Active");
  const [createRemarks, setCreateRemarks] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [manageAccount, setManageAccount] = useState<BankAccountRow | null>(null);
  const [manageYardIds, setManageYardIds] = useState<string[]>([]);
  const [manageRemarks, setManageRemarks] = useState("");
  const [editAccount, setEditAccount] = useState<BankAccountRow | null>(null);
  const [editAccountNumber, setEditAccountNumber] = useState("");
  const [editBankName, setEditBankName] = useState("");
  const [editBranch, setEditBranch] = useState("");
  const [editIfsc, setEditIfsc] = useState("");
  const [editReason, setEditReason] = useState<BankAccountChangeReason | "">("");
  const [editRemarks, setEditRemarks] = useState("");
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<BankAccountRow | null>(null);
  const [statusFilter, setStatusFilter] = useState<"All" | "Active" | "Inactive">("All");
  const listQRef = useRef("");
  const [exporting, setExporting] = useState<"xlsx" | "pdf" | null>(null);
  const onSearchDraftChange = useCallback((q: string) => {
    listQRef.current = q;
  }, []);

  const { data: list = [], isLoading } = useQuery<BankAccountRow[]>({
    queryKey: ["/api/ioms/receipt-deposits/bank-accounts/all"],
  });
  const { data: yards = [] } = useQuery<YardRef[]>({ queryKey: ["/api/yards"] });
  const { getYardName, yards: yardLabels } = useYardLabels();

  const { data: mappingHistory = [], isLoading: mappingLoading } = useQuery<MappingHistoryRow[]>({
    queryKey: [`/api/ioms/receipt-deposits/bank-accounts/${historyId}/mapping-history`],
    enabled: Boolean(historyId),
  });

  const {
    data: changeHistory = [],
    isLoading: changeHistoryLoading,
    isError: changeHistoryError,
    error: changeHistoryErr,
  } = useQuery<DetailChangeHistoryRow[]>({
    queryKey: [`/api/ioms/receipt-deposits/bank-accounts/${historyId}/change-history`],
    enabled: Boolean(historyId),
  });

  const { data: versionHistory = [], isLoading: versionsLoading } = useQuery<
    Array<{ id: string; changedAt: string; changedBy: string | null; snapshot: Record<string, unknown> }>
  >({
    queryKey: [`/api/ioms/receipt-deposits/bank-accounts/${historyId}/versions`],
    enabled: Boolean(historyId),
  });

  const { data: deleteCheck, isLoading: deleteCheckLoading } = useQuery<{
    canDelete: boolean;
    isActive: boolean;
    links: { receiptDeposits: number };
  }>({
    queryKey: ["/api/ioms/receipt-deposits/bank-accounts", deleteTarget?.id, "deletion-check"],
    queryFn: async () => {
      const res = await fetch(
        `/api/ioms/receipt-deposits/bank-accounts/${encodeURIComponent(deleteTarget!.id)}/deletion-check`,
        { credentials: "include" },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText);
      return data as { canDelete: boolean; isActive: boolean; links: { receiptDeposits: number } };
    },
    enabled: Boolean(deleteTarget?.id),
  });

  const resetForm = () => {
    setAccountNumber("");
    setBankName("");
    setBranch("");
    setIfscCode("");
    setYardIds([]);
    setCreateStatus("Active");
    setCreateRemarks("");
    setFieldErrors({});
  };

  const validateForm = (): boolean => {
    const next: Record<string, string> = {};
    const acct = accountNumber.trim();
    const bank = bankName.trim();
    const br = branch.trim();
    const ifsc = ifscCode.trim().toUpperCase();
    if (!acct) next.accountNumber = "Account No. is required";
    else if (!/^\d+$/.test(acct)) next.accountNumber = "Account No. must contain digits only";
    if (!bank) next.bankName = "Bank Name is required";
    if (!br) next.branch = "Branch Name is required";
    if (!ifsc) next.ifscCode = "IFSC Code is required";
    else if (!IFSC_RE.test(ifsc)) next.ifscCode = "IFSC must be 4 letters, 0, then 6 letters or digits";
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!validateForm()) throw new Error("Please correct the highlighted fields.");
      const res = await fetch("/api/ioms/receipt-deposits/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase(),
          branch: branch.trim(),
          yardIds: normalizeYardIdsForAllLocations(
            yardIds,
            yards.map((y) => y.id),
          ),
          roleTiers: [],
          isActive: createStatus === "Active",
          remarks: createRemarks.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string; message?: string }).error ?? (data as { message?: string }).message ?? res.statusText);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits/bank-accounts/all"] });
      toast({ title: "Bank account saved" });
      resetForm();
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const toggleActive = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const res = await fetch(`/api/ioms/receipt-deposits/bank-accounts/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isActive }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            "Update failed",
        );
      }
    },
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits/bank-accounts/all"] });
      toast({ title: vars.isActive ? "Account activated" : "Account deactivated" });
      setDeleteTarget(null);
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const openEdit = (a: BankAccountRow) => {
    setEditAccount(a);
    setEditAccountNumber(a.accountNumber);
    setEditBankName(a.bankName);
    setEditBranch(a.branch ?? "");
    setEditIfsc((a.ifscCode ?? "").toString().toUpperCase());
    setEditReason("");
    setEditRemarks("");
    setEditErrors({});
  };

  const validateEdit = (): boolean => {
    const next: Record<string, string> = {};
    const acct = editAccountNumber.trim();
    const bank = editBankName.trim();
    const br = editBranch.trim();
    const ifsc = editIfsc.trim().toUpperCase();
    if (!acct) next.accountNumber = "Account No. is required";
    else if (!/^\d+$/.test(acct)) next.accountNumber = "Account No. must contain digits only";
    if (!bank) next.bankName = "Bank Name is required";
    if (!br) next.branch = "Branch Name is required";
    if (!ifsc) next.ifscCode = "IFSC Code is required";
    else if (!IFSC_RE.test(ifsc)) next.ifscCode = "IFSC must be 4 letters, 0, then 6 letters or digits";
    if (!editReason) next.changeReason = "Reason for modification is required";
    else if (editReason === "Other" && !editRemarks.trim()) {
      next.changeRemarks = "Remarks are mandatory when reason is Other";
    }
    if (editAccount) {
      const unchanged =
        acct === editAccount.accountNumber &&
        bank === editAccount.bankName &&
        br === (editAccount.branch ?? "").trim() &&
        ifsc === (editAccount.ifscCode ?? "").toString().trim().toUpperCase();
      if (unchanged) next._form = "No changes to save";
    }
    setEditErrors(next);
    return Object.keys(next).length === 0;
  };

  const saveEdit = useMutation({
    mutationFn: async () => {
      if (!editAccount) throw new Error("No account selected");
      if (!validateEdit()) throw new Error("Please correct the highlighted fields.");
      const res = await fetch(`/api/ioms/receipt-deposits/bank-accounts/${editAccount.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          accountNumber: editAccountNumber.trim(),
          bankName: editBankName.trim(),
          branch: editBranch.trim(),
          ifscCode: editIfsc.trim().toUpperCase(),
          changeReason: editReason,
          changeRemarks: editRemarks.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            res.statusText,
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits/bank-accounts/all"] });
      toast({ title: "Bank account details updated" });
      setEditAccount(null);
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const deleteAccount = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/ioms/receipt-deposits/bank-accounts/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          (data as { error?: string; message?: string }).error ??
            (data as { message?: string }).message ??
            res.statusText,
        );
      }
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits/bank-accounts/all"] });
      toast({ title: "Bank account deleted" });
      setDeleteTarget(null);
    },
    onError: (e: Error) => toast({ title: "Delete failed", description: e.message, variant: "destructive" }),
  });

  const saveYardMappings = useMutation({
    mutationFn: async () => {
      if (!manageAccount) throw new Error("No account selected");
      const res = await fetch(`/api/ioms/receipt-deposits/bank-accounts/${manageAccount.id}/yards`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          yardIds: normalizeYardIdsForAllLocations(
            manageYardIds,
            yards.map((y) => y.id),
          ),
          remarks: manageRemarks.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string; message?: string }).error ?? (data as { message?: string }).message ?? res.statusText);
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/receipt-deposits/bank-accounts/all"] });
      if (manageAccount) {
        queryClient.invalidateQueries({
          queryKey: [`/api/ioms/receipt-deposits/bank-accounts/${manageAccount.id}/mapping-history`],
        });
      }
      toast({ title: "Yard mappings updated" });
      setManageAccount(null);
      setManageRemarks("");
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const yardNameOnly = useMemo(() => {
    const m: Record<string, string> = {};
    for (const y of [...yardLabels, ...yards]) {
      const name = String(y.name ?? "").trim();
      if (y.id && name) m[y.id] = name;
    }
    return m;
  }, [yardLabels, yards]);

  const yardCode = useMemo(
    () =>
      Object.fromEntries(
        [...yardLabels, ...yards].map((y) => [y.id, String(y.code ?? "").trim()]).filter(([, c]) => c),
      ),
    [yardLabels, yards],
  );

  const locationLabel = (ids: string[]) => {
    if (ids.length === 0) return "All Locations";
    if (yards.length > 0 && ids.length >= yards.length) {
      const set = new Set(ids);
      if (yards.every((y) => set.has(y.id))) return "All Locations";
    }
    return ids.map((id) => yardNameOnly[id] ?? getYardName(id)).join(", ");
  };

  /** History keeps full ID lists distinct from [] so normalize DeLink is readable. */
  const formatMappingHistoryList = (ids: string[]) => {
    if (ids.length === 0) return "All Locations";
    return ids.map((id) => yardNameOnly[id] ?? getYardName(id)).join(", ");
  };

  const filteredList = useMemo(() => {
    if (statusFilter === "Active") return list.filter((a) => a.isActive);
    if (statusFilter === "Inactive") return list.filter((a) => !a.isActive);
    return list;
  }, [list, statusFilter]);

  const columns: ReportTableColumn[] = [
    { key: "accountNumber", header: "Account No.", sortField: "_accountNumberRaw" },
    { key: "bankName", header: "Bank Name" },
    { key: "branchName", header: "Branch Name", sortField: "_branchRaw" },
    { key: "ifscCode", header: "IFSC Code", sortField: "_ifscRaw" },
    { key: "_locations", header: "Mapped to Locations" },
    { key: "_status", header: "Status" },
    { key: "_actions", header: "Actions" },
  ];

  const sourceRows = useMemo(
    () =>
      filteredList.map((a) => {
        const locLabel = locationLabel(a.yardIds);
        const locIds = a.yardIds;
        const showAll = locLabel === "All Locations";
        return {
          id: a.id,
          accountNumber: <span className="font-semibold tabular-nums">{a.accountNumber}</span>,
          bankName: a.bankName,
          branchName: a.branch?.trim() || "—",
          ifscCode: (a.ifscCode ?? "—").toString().toUpperCase(),
          _locations: showAll ? (
            <Badge variant="secondary">All Locations</Badge>
          ) : (
            <div className="flex flex-wrap gap-1">
              {locIds.map((id) => (
                <Badge key={id} variant="outline" className="font-normal">
                  {yardNameOnly[id] ?? getYardName(id)}
                </Badge>
              ))}
            </div>
          ),
          _status: a.isActive ? (
            <Badge className="bg-emerald-600 hover:bg-emerald-600">Active</Badge>
          ) : (
            <Badge variant="secondary">Inactive</Badge>
          ),
          _actions: (
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" onClick={() => openEdit(a)}>
                <Pencil className="h-3.5 w-3.5 mr-1" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setManageAccount(a);
                  // [] means All Locations — show every yard checked for editing
                  setManageYardIds(
                    a.yardIds.length === 0 ? yards.map((y) => y.id) : [...a.yardIds],
                  );
                  setManageRemarks("");
                }}
              >
                <MapPin className="h-3.5 w-3.5 mr-1" />
                Manage yards
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const next = !a.isActive;
                  const ok = window.confirm(
                    next
                      ? `Activate account ${a.accountNumber}?`
                      : `Deactivate account ${a.accountNumber}? Deactivated accounts cannot be used for new deposits.`,
                  );
                  if (!ok) return;
                  toggleActive.mutate({ id: a.id, isActive: next });
                }}
              >
                {a.isActive ? "Deactivate" : "Activate"}
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="text-destructive border-destructive/40"
                onClick={() => setDeleteTarget(a)}
                title={
                  a.canDelete === false
                    ? "Linked to deposits — delete is restricted; deactivate instead"
                    : "Delete bank account"
                }
              >
                <Trash2 className="h-3.5 w-3.5 mr-1" />
                Delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setHistoryId(a.id)}>
                <History className="h-3.5 w-3.5 mr-1" />
                History
              </Button>
            </div>
          ),
          // plain strings for search
          _accountNumberRaw: a.accountNumber,
          _bankNameRaw: a.bankName,
          _branchRaw: a.branch ?? "",
          _ifscRaw: a.ifscCode ?? "",
        };
      }),
    [filteredList, yardNameOnly, getYardName, toggleActive, yards],
  );

  const runExport = async (format: "xlsx" | "pdf") => {
    setExporting(format);
    try {
      const u = new URL("/api/ioms/receipt-deposits/bank-accounts/all", window.location.origin);
      u.searchParams.set("format", format);
      u.searchParams.set("status", statusFilter);
      const q = listQRef.current.trim();
      if (q) u.searchParams.set("q", q);
      const stamp = new Date().toLocaleDateString("en-GB").split("/").join("-");
      await downloadBlob(
        u.pathname + u.search,
        `Bank_Account_Yard_Mapping_${stamp}.${format === "pdf" ? "pdf" : "xlsx"}`,
      );
    } catch (e) {
      toast({
        title: "Export failed",
        description: e instanceof Error ? e.message : "Could not export",
        variant: "destructive",
      });
    } finally {
      setExporting(null);
    }
  };

  const historyAccount = list.find((a) => a.id === historyId);
  const formValid =
    Boolean(accountNumber.trim()) &&
    Boolean(bankName.trim()) &&
    Boolean(branch.trim()) &&
    IFSC_RE.test(ifscCode.trim().toUpperCase()) &&
    /^\d+$/.test(accountNumber.trim());

  return (
    <AppShell
      breadcrumbs={[
        { label: "Admin", href: "/admin/config" },
        { label: "Bank Account – Yard Mapping" },
      ]}
    >
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <Landmark className="h-6 w-6" />
            Bank Account – Yard Mapping
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Map each bank account to the locations that may use it, and keep its status up to date.
          </p>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Plus className="h-5 w-5" />
              Add bank account
            </CardTitle>
            <CardDescription>Fields marked * are required</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="ba-acct">Account No. *</Label>
                <Input
                  id="ba-acct"
                  inputMode="numeric"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/[^\d]/g, ""))}
                  aria-invalid={Boolean(fieldErrors.accountNumber)}
                />
                {fieldErrors.accountNumber ? (
                  <p className="text-xs text-destructive">{fieldErrors.accountNumber}</p>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="ba-bank">Bank Name *</Label>
                <Input
                  id="ba-bank"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.bankName)}
                />
                {fieldErrors.bankName ? <p className="text-xs text-destructive">{fieldErrors.bankName}</p> : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="ba-branch">Branch Name *</Label>
                <Input
                  id="ba-branch"
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.branch)}
                />
                {fieldErrors.branch ? <p className="text-xs text-destructive">{fieldErrors.branch}</p> : null}
              </div>
              <div className="space-y-1">
                <Label htmlFor="ba-ifsc">IFSC Code *</Label>
                <Input
                  id="ba-ifsc"
                  value={ifscCode}
                  maxLength={11}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  aria-invalid={Boolean(fieldErrors.ifscCode)}
                  className="uppercase"
                />
                {fieldErrors.ifscCode ? <p className="text-xs text-destructive">{fieldErrors.ifscCode}</p> : null}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Mapped to Locations (leave all unchecked, or tick every location, to map to All Locations)</Label>
              <div className="flex flex-wrap gap-x-4 gap-y-2 rounded-md border bg-muted/20 p-3">
                {yards.map((y) => (
                  <label key={y.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={yardIds.includes(y.id)}
                      onCheckedChange={(c) =>
                        setYardIds((prev) => (c ? [...prev, y.id] : prev.filter((id) => id !== y.id)))
                      }
                    />
                    {y.name || y.code}
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Status *</Label>
              <RadioGroup
                value={createStatus}
                onValueChange={(v) => setCreateStatus(v as "Active" | "Inactive")}
                className="flex flex-wrap gap-4"
              >
                <label className="flex items-center gap-2 text-sm">
                  <RadioGroupItem value="Active" id="ba-status-active" />
                  Active
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <RadioGroupItem value="Inactive" id="ba-status-inactive" />
                  Inactive
                </label>
              </RadioGroup>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ba-remarks">Remarks (optional)</Label>
              <Textarea
                id="ba-remarks"
                value={createRemarks}
                onChange={(e) => setCreateRemarks(e.target.value)}
                rows={2}
                placeholder="Reason for the initial mapping"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={resetForm}>
                <RotateCcw className="h-4 w-4 mr-1" />
                Reset
              </Button>
              <Button
                disabled={createMutation.isPending || !formValid}
                onClick={() => createMutation.mutate()}
              >
                {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save account"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Bank Account – Yard Mapping Management</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">Status</span>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as "All" | "Active" | "Inactive")}
              >
                <SelectTrigger className="w-[140px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All</SelectItem>
                  <SelectItem value="Active">Active</SelectItem>
                  <SelectItem value="Inactive">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {isLoading ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <ClientDataGrid
                columns={columns}
                sourceRows={sourceRows}
                searchKeys={["_accountNumberRaw", "_bankNameRaw", "_branchRaw", "_ifscRaw"]}
                searchPlaceholder="Search Account No., Bank, Branch, IFSC…"
                defaultSortKey="bankName"
                defaultSortDir="asc"
                resetPageDependency={statusFilter}
                emptyMessage="No bank accounts."
                layout="fit"
                onSearchDraftChange={onSearchDraftChange}
                toolbarExtra={
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={exporting !== null}
                      onClick={() => runExport("xlsx")}
                    >
                      {exporting === "xlsx" ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <FileSpreadsheet className="h-4 w-4 mr-1" />
                      )}
                      Export to Excel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={exporting !== null}
                      onClick={() => runExport("pdf")}
                    >
                      {exporting === "pdf" ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1" />
                      ) : (
                        <FileText className="h-4 w-4 mr-1" />
                      )}
                      Export to PDF
                    </Button>
                  </div>
                }
              />
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={Boolean(editAccount)} onOpenChange={(o) => !o && setEditAccount(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit bank account details</DialogTitle>
          </DialogHeader>
          {editAccount ? (
            <div className="space-y-3 text-sm">
              <p className="text-muted-foreground">
                Current: {editAccount.bankName} — {editAccount.accountNumber}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Account No. *</Label>
                  <Input
                    inputMode="numeric"
                    value={editAccountNumber}
                    onChange={(e) => setEditAccountNumber(e.target.value.replace(/[^\d]/g, ""))}
                  />
                  {editErrors.accountNumber ? (
                    <p className="text-xs text-destructive">{editErrors.accountNumber}</p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label>Bank Name *</Label>
                  <Input value={editBankName} onChange={(e) => setEditBankName(e.target.value)} />
                  {editErrors.bankName ? (
                    <p className="text-xs text-destructive">{editErrors.bankName}</p>
                  ) : null}
                </div>
                <div className="space-y-1">
                  <Label>Branch Name *</Label>
                  <Input value={editBranch} onChange={(e) => setEditBranch(e.target.value)} />
                  {editErrors.branch ? <p className="text-xs text-destructive">{editErrors.branch}</p> : null}
                </div>
                <div className="space-y-1">
                  <Label>IFSC Code *</Label>
                  <Input
                    className="uppercase"
                    maxLength={11}
                    value={editIfsc}
                    onChange={(e) => setEditIfsc(e.target.value.toUpperCase())}
                  />
                  {editErrors.ifscCode ? (
                    <p className="text-xs text-destructive">{editErrors.ifscCode}</p>
                  ) : null}
                </div>
              </div>
              <div className="space-y-1">
                <Label>Reason for modification *</Label>
                <Select
                  value={editReason || undefined}
                  onValueChange={(v) => setEditReason(v as BankAccountChangeReason)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    {BANK_ACCOUNT_CHANGE_REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {r}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {editErrors.changeReason ? (
                  <p className="text-xs text-destructive">{editErrors.changeReason}</p>
                ) : null}
              </div>
              <div className="space-y-1">
                <Label>Remarks{editReason === "Other" ? " *" : " (optional)"}</Label>
                <Textarea
                  rows={2}
                  value={editRemarks}
                  onChange={(e) => setEditRemarks(e.target.value)}
                  placeholder={
                    editReason === "Other" ? "Describe the reason for this change" : "Optional notes"
                  }
                />
                {editErrors.changeRemarks ? (
                  <p className="text-xs text-destructive">{editErrors.changeRemarks}</p>
                ) : null}
              </div>
              {editErrors._form ? <p className="text-xs text-destructive">{editErrors._form}</p> : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditAccount(null)}>
              Cancel
            </Button>
            <Button disabled={saveEdit.isPending} onClick={() => saveEdit.mutate()}>
              {saveEdit.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete bank account</DialogTitle>
          </DialogHeader>
          {deleteTarget ? (
            <div className="space-y-3 text-sm">
              <p>
                {deleteTarget.bankName} — <span className="font-semibold tabular-nums">{deleteTarget.accountNumber}</span>
              </p>
              {deleteCheckLoading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : deleteCheck && !deleteCheck.canDelete ? (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-950 space-y-2">
                  <p>
                    This account has{" "}
                    <strong>{deleteCheck.links.receiptDeposits}</strong> linked deposit
                    {deleteCheck.links.receiptDeposits === 1 ? "" : "s"} and cannot be deleted.
                    Existing receipts and deposits will be retained.
                  </p>
                  <p>Deactivate the account instead so it cannot be used for new transactions.</p>
                </div>
              ) : (
                <p className="text-muted-foreground">
                  No linked deposits found. This will permanently remove the bank account and its
                  yard mappings. This cannot be undone.
                </p>
              )}
            </div>
          ) : null}
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            {deleteTarget && deleteCheck && !deleteCheck.canDelete ? (
              <Button
                disabled={toggleActive.isPending || !deleteTarget.isActive}
                onClick={() => {
                  if (!deleteTarget.isActive) {
                    setDeleteTarget(null);
                    return;
                  }
                  const ok = window.confirm(
                    `Deactivate account ${deleteTarget.accountNumber}? It will no longer be available for new deposits.`,
                  );
                  if (!ok) return;
                  toggleActive.mutate({ id: deleteTarget.id, isActive: false });
                }}
              >
                {toggleActive.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : deleteTarget.isActive ? (
                  "Deactivate instead"
                ) : (
                  "Already inactive"
                )}
              </Button>
            ) : (
              <Button
                variant="destructive"
                disabled={
                  deleteAccount.isPending ||
                  deleteCheckLoading ||
                  (deleteCheck != null && !deleteCheck.canDelete) ||
                  deleteTarget?.canDelete === false
                }
                onClick={() => {
                  if (!deleteTarget) return;
                  const ok = window.confirm(
                    `Permanently delete account ${deleteTarget.accountNumber}?`,
                  );
                  if (!ok) return;
                  deleteAccount.mutate(deleteTarget.id);
                }}
              >
                {deleteAccount.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(manageAccount)} onOpenChange={(o) => !o && setManageAccount(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage yard mappings</DialogTitle>
          </DialogHeader>
          {manageAccount ? (
            <div className="space-y-4 text-sm">
              <p className="text-muted-foreground">
                {manageAccount.bankName} — {manageAccount.accountNumber}
                {manageAccount.branch ? ` · ${manageAccount.branch}` : ""}
              </p>
              <div className="space-y-2">
                <Label>Linked locations (all checked, or none, saves as All Locations)</Label>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto border rounded-md p-2">
                  {yards.map((y) => (
                    <label key={y.id} className="flex items-center gap-1">
                      <Checkbox
                        checked={manageYardIds.includes(y.id)}
                        onCheckedChange={(c) =>
                          setManageYardIds((prev) =>
                            c ? [...prev, y.id] : prev.filter((id) => id !== y.id),
                          )
                        }
                      />
                      {y.name || y.code}
                    </label>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <Label>Remarks (optional)</Label>
                <Textarea
                  value={manageRemarks}
                  onChange={(e) => setManageRemarks(e.target.value)}
                  rows={2}
                  placeholder="Reason for link / de-link / add / remove"
                />
              </div>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setManageAccount(null)}>
              Cancel
            </Button>
            <Button disabled={saveYardMappings.isPending} onClick={() => saveYardMappings.mutate()}>
              {saveYardMappings.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save mappings"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(historyId)} onOpenChange={(o) => !o && setHistoryId(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Account history</DialogTitle>
          </DialogHeader>
          {historyAccount ? (
            <p className="text-sm text-muted-foreground mb-2">
              {historyAccount.bankName} — {historyAccount.accountNumber}
            </p>
          ) : null}

          <h3 className="text-sm font-semibold mt-2 mb-1">Detail changes</h3>
          {changeHistoryLoading ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : changeHistoryError ? (
            <p className="text-sm text-destructive">
              Could not load detail change history
              {changeHistoryErr instanceof Error ? `: ${changeHistoryErr.message}` : "."}
            </p>
          ) : changeHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">No detail changes recorded yet.</p>
          ) : (
            <div className="overflow-x-auto mb-4">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-2">Date / time</th>
                    <th className="py-2 pr-2">User</th>
                    <th className="py-2 pr-2">Reason</th>
                    <th className="py-2 pr-2">Previous</th>
                    <th className="py-2 pr-2">Updated</th>
                    <th className="py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {changeHistory.map((h) => (
                    <tr key={h.id} className="border-b align-top">
                      <td className="py-2 pr-2 whitespace-nowrap">{formatApiDateOrDateTime(h.changedAt)}</td>
                      <td className="py-2 pr-2">{h.changedByName ?? "—"}</td>
                      <td className="py-2 pr-2 font-medium">{h.changeReason}</td>
                      <td className="py-2 pr-2 text-muted-foreground text-xs whitespace-pre-wrap">
                        {[
                          h.previous.accountNumber,
                          h.previous.bankName,
                          h.previous.branch,
                          h.previous.ifscCode,
                        ]
                          .filter(Boolean)
                          .join("\n")}
                      </td>
                      <td className="py-2 pr-2 text-xs whitespace-pre-wrap">
                        {[
                          h.updated.accountNumber,
                          h.updated.bankName,
                          h.updated.branch,
                          h.updated.ifscCode,
                        ]
                          .filter(Boolean)
                          .join("\n")}
                      </td>
                      <td className="py-2 text-muted-foreground">{h.changeRemarks ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 className="text-sm font-semibold mt-2 mb-1">Yard mapping changes</h3>
          {mappingLoading ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : mappingHistory.length === 0 ? (
            <p className="text-sm text-muted-foreground">No mapping changes recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b text-left">
                    <th className="py-2 pr-2">Date / time</th>
                    <th className="py-2 pr-2">User</th>
                    <th className="py-2 pr-2">Action</th>
                    <th className="py-2 pr-2">Previous</th>
                    <th className="py-2 pr-2">New</th>
                    <th className="py-2">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {mappingHistory.map((h) => (
                    <tr key={h.id} className="border-b align-top">
                      <td className="py-2 pr-2 whitespace-nowrap">{formatApiDateOrDateTime(h.changedAt)}</td>
                      <td className="py-2 pr-2">{h.changedByName ?? "—"}</td>
                      <td className="py-2 pr-2 font-medium">
                        {h.actionType}
                        {h.yardId ? ` (${yardNameOnly[h.yardId] || yardCode[h.yardId] || getYardName(h.yardId)})` : ""}
                      </td>
                      <td className="py-2 pr-2 text-muted-foreground">{formatMappingHistoryList(h.previousMapping)}</td>
                      <td className="py-2 pr-2">{formatMappingHistoryList(h.newMapping)}</td>
                      <td className="py-2 text-muted-foreground">{h.remarks ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <details className="mt-4 text-sm">
            <summary className="cursor-pointer text-muted-foreground">Full account snapshots</summary>
            {versionsLoading ? (
              <Loader2 className="h-5 w-5 animate-spin mt-2" />
            ) : versionHistory.length === 0 ? (
              <p className="text-muted-foreground mt-2">No snapshots.</p>
            ) : (
              <ul className="space-y-2 mt-2">
                {versionHistory.map((v) => (
                  <li key={v.id} className="rounded-md border p-2">
                    <div className="font-medium">{formatApiDateOrDateTime(v.changedAt)}</div>
                    <pre className="mt-1 overflow-x-auto text-xs bg-muted p-2 rounded">
                      {JSON.stringify(v.snapshot, null, 2)}
                    </pre>
                  </li>
                ))}
              </ul>
            )}
          </details>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
