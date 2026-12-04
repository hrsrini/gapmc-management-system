import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { formatInr } from "@/lib/formatInr";
import { PaymentPreferenceForm } from "@/components/payments/PaymentPreferenceForm";
import {
  buildCounterDuesPaymentApiBody,
  defaultPaymentPreferenceValue,
  validatePaymentPreference,
  type PaymentPreferenceValue,
} from "@/lib/duesCounterPayment";
import { downloadIomsReceiptPdf } from "@/lib/downloadIomsReceiptPdf";
import { useAuth } from "@/context/AuthContext";
import { Loader2 } from "lucide-react";
import { localCalendarYmd } from "@shared/premises-allocation";
import { LocalSearchSelect } from "@/components/ui/local-search-select";
import { TraderLicenceSearchSelect } from "@/components/selects/trader-licence-search-select";

type LicenceOpt = { id: string; firmName: string; licenceNo?: string | null; yardId: string };
type EntityOpt = { id: string; name: string; yardId: string; entityCode?: string | null };
type DepositRow = {
  id: string;
  premisesLabel?: string | null;
  amount: number;
  status: string;
  depositReceiptId?: string | null;
  depositReceiptNo?: string | null;
  depositReceiptDate?: string | null;
  yardId: string;
};

function parsePayerFromSearch(searchParams: URLSearchParams): {
  kind: "TraderLicence" | "Entity";
  refId: string;
  locked: boolean;
  returnTo: string;
  premisesAgreementId: string;
} {
  const trader = searchParams.get("traderLicenceId")?.trim() || "";
  const entity = searchParams.get("entityId")?.trim() || "";
  const payerRefId = searchParams.get("payerRefId")?.trim() || "";
  const payerTypeRaw = (searchParams.get("payerType") || searchParams.get("type") || "").trim();
  const premisesAgreementId =
    searchParams.get("premisesAgreementId")?.trim() || searchParams.get("agreementId")?.trim() || "";
  const returnTo =
    searchParams.get("returnTo")?.trim() ||
    (premisesAgreementId ? `/assets/agreements/${premisesAgreementId}` : "/assets/security-deposits");

  if (trader) {
    return { kind: "TraderLicence", refId: trader, locked: true, returnTo, premisesAgreementId };
  }
  if (entity) {
    return { kind: "Entity", refId: entity, locked: true, returnTo, premisesAgreementId };
  }
  if (payerRefId) {
    const kind: "TraderLicence" | "Entity" =
      payerTypeRaw === "Entity" || payerTypeRaw === "TrackB" ? "Entity" : "TraderLicence";
    return { kind, refId: payerRefId, locked: true, returnTo, premisesAgreementId };
  }
  if (premisesAgreementId) {
    return { kind: "TraderLicence", refId: "", locked: true, returnTo, premisesAgreementId };
  }
  return { kind: "TraderLicence", refId: "", locked: false, returnTo, premisesAgreementId: "" };
}

export default function PremisesSecurityDepositCollect() {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const fromUrl = useMemo(() => parsePayerFromSearch(searchParams), [searchParams]);

  const [payerKind, setPayerKind] = useState<"TraderLicence" | "Entity">(fromUrl.kind);
  const [payerRefId, setPayerRefId] = useState(fromUrl.refId);
  const [payerLocked] = useState(fromUrl.locked || Boolean(fromUrl.premisesAgreementId));
  const [agreementId] = useState(fromUrl.premisesAgreementId);
  const [selected, setSelected] = useState<string[]>([]);
  const [payment, setPayment] = useState<PaymentPreferenceValue>(() => defaultPaymentPreferenceValue());

  useEffect(() => {
    const next = parsePayerFromSearch(searchParams);
    if (!next.locked && !next.premisesAgreementId) return;
    if (next.refId) {
      setPayerKind(next.kind);
      setPayerRefId(next.refId);
    }
    setSelected([]);
  }, [searchParams]);

  const { data: agreementDetail } = useQuery<Record<string, unknown>>({
    queryKey: [`/api/ioms/premises-agreements/${agreementId}`],
    enabled: Boolean(agreementId) && !payerRefId,
  });

  useEffect(() => {
    if (!agreementDetail || payerRefId) return;
    const track = String(agreementDetail.track ?? "TrackA");
    if (track === "TrackB" && agreementDetail.entityId) {
      setPayerKind("Entity");
      setPayerRefId(String(agreementDetail.entityId));
    } else if (agreementDetail.traderLicenceId) {
      setPayerKind("TraderLicence");
      setPayerRefId(String(agreementDetail.traderLicenceId));
    }
  }, [agreementDetail, payerRefId]);

  const { data: licences = [] } = useQuery<LicenceOpt[]>({
    queryKey: ["/api/ioms/traders/licences"],
    enabled: payerKind === "TraderLicence",
  });
  const { data: entities = [] } = useQuery<EntityOpt[]>({
    queryKey: ["/api/ioms/entities"],
    enabled: payerKind === "Entity",
  });

  const depositsUrl = payerRefId
    ? `/api/ioms/premises-security-deposits/for-payer?payerType=${encodeURIComponent(payerKind)}&payerRefId=${encodeURIComponent(payerRefId)}${
        agreementId ? `&premisesAgreementId=${encodeURIComponent(agreementId)}` : ""
      }`
    : "";
  const { data: deposits = [], isLoading } = useQuery<DepositRow[]>({
    queryKey: [depositsUrl],
    enabled: !!payerRefId,
    queryFn: async () => {
      const res = await fetch(depositsUrl, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load deposits");
      return res.json();
    },
  });

  const selectable = useMemo(
    () => deposits.filter((d) => !d.depositReceiptId && d.status === "Held"),
    [deposits],
  );

  // From allotment detail / Leave & Licence: pre-tick all unreceipted deposits for this agreement.
  useEffect(() => {
    if (!agreementId) return;
    const ids = selectable.map((d) => d.id);
    if (!ids.length) return;
    setSelected((prev) => (prev.length ? prev : ids));
  }, [agreementId, selectable]);

  const selectedRows = selectable.filter((d) => selected.includes(d.id));
  const total = selectedRows.reduce((s, d) => s + Number(d.amount), 0);

  const lockedPayerLabel = useMemo(() => {
    if (!payerRefId) return "";
    if (payerKind === "TraderLicence") {
      const l = licences.find((x) => x.id === payerRefId);
      if (l) return [l.licenceNo, l.firmName].filter(Boolean).join(" — ") || l.firmName;
      return payerRefId;
    }
    const e = entities.find((x) => x.id === payerRefId);
    if (e) return [e.entityCode, e.name].filter(Boolean).join(" · ") || e.name;
    return payerRefId;
  }, [payerKind, payerRefId, licences, entities]);

  const entityOptions = useMemo(
    () =>
      entities.map((e) => ({
        value: e.id,
        label: e.entityCode ? `${e.entityCode} · ${e.name}` : e.name,
        keywords: `${e.entityCode ?? ""} ${e.name}`.trim(),
      })),
    [entities],
  );

  const mutate = useMutation({
    mutationFn: async () => {
      const pref = { ...payment, paidAmount: String(Math.round(total * 100) / 100) };
      const err = validatePaymentPreference(pref);
      if (err) throw new Error(err);
      const body = {
        depositIds: selected,
        ...buildCounterDuesPaymentApiBody(pref, total),
      };
      const res = await fetch("/api/ioms/premises-security-deposits/consolidated-receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new Error((e as { error?: string }).error ?? res.statusText);
      }
      return res.json() as Promise<{ receiptId: string; receiptNo: string }>;
    },
    onSuccess: async (r) => {
      toast({ title: "Receipt generated", description: r.receiptNo });
      setSelected([]);
      queryClient.invalidateQueries({ queryKey: [depositsUrl] });
      queryClient.invalidateQueries({ queryKey: ["/api/ioms/premises-security-deposits"] });
      if (agreementId) {
        queryClient.invalidateQueries({
          queryKey: [`/api/ioms/premises-security-deposits/for-agreement/${agreementId}`],
        });
        queryClient.invalidateQueries({ queryKey: [`/api/ioms/premises-agreements/${agreementId}`] });
        queryClient.invalidateQueries({
          predicate: (q) =>
            typeof q.queryKey[0] === "string" &&
            String(q.queryKey[0]).includes("/api/ioms/leave-licence-agreements"),
        });
      }
      try {
        await downloadIomsReceiptPdf(r.receiptId, r.receiptNo);
      } catch {
        /* ignore */
      }
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  const receivedByLabel = user?.name ? `${user.name} (Logged in user)` : "Logged in user";
  const cancelHref = fromUrl.returnTo || "/assets/security-deposits";

  return (
    <AppShell
      breadcrumbs={[
        { label: "Assets", href: "/assets" },
        { label: "Security deposits", href: "/assets/security-deposits" },
        { label: "Collect" },
      ]}
    >
      <h1 className="text-2xl font-semibold mb-1">Collect security deposit</h1>
      <p className="text-sm text-muted-foreground mb-4">
        Tick one or more unreceipted premises deposits and generate one consolidated SECDEP receipt.
      </p>

      <Card className="mb-4">
        <CardHeader>
          <CardTitle className="text-base">Trader / entity</CardTitle>
          <p className="text-xs text-muted-foreground">
            {payerLocked
              ? "Pre-filled from the page you came from. Selection is locked for this collection."
              : "Search and select a trader licence or entity, then tick unreceipted deposits below."}
          </p>
        </CardHeader>
        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Type</Label>
            {payerLocked ? (
              <Input
                readOnly
                className="bg-muted/50"
                value={payerKind === "TraderLicence" ? "Trader licence" : "Entity"}
              />
            ) : (
              <RadioGroup
                value={payerKind}
                onValueChange={(v) => {
                  setPayerKind(v as "TraderLicence" | "Entity");
                  setPayerRefId("");
                  setSelected([]);
                }}
                className="flex flex-wrap gap-4 pt-1"
              >
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <RadioGroupItem value="TraderLicence" id="sd-type-trader" />
                  Trader licence
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <RadioGroupItem value="Entity" id="sd-type-entity" />
                  Entity
                </label>
              </RadioGroup>
            )}
          </div>
          <div className="space-y-2">
            <Label>{payerKind === "TraderLicence" ? "Licence" : "Entity"}</Label>
            {payerLocked ? (
              <Input readOnly className="bg-muted/50" value={lockedPayerLabel || payerRefId} />
            ) : payerKind === "TraderLicence" ? (
              <TraderLicenceSearchSelect
                value={payerRefId}
                onValueChange={(v) => {
                  setPayerRefId(v);
                  setSelected([]);
                }}
                searchBy="all"
                searchPlaceholder="Type licence no. or name…"
                placeholder="Search trader licence…"
                allYards
              />
            ) : (
              <LocalSearchSelect
                value={payerRefId}
                onValueChange={(v) => {
                  setPayerRefId(v);
                  setSelected([]);
                }}
                options={entityOptions}
                placeholder="Search entity…"
                searchPlaceholder="Type entity name or code…"
                emptyMessage="No matching entities."
                allowClear
              />
            )}
          </div>
        </CardContent>
      </Card>

      {payerRefId ? (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="text-base">Premises deposits</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {isLoading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : deposits.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No deposit rows. Create a premises allotment with security deposit first.
              </p>
            ) : (
              deposits.map((d) => {
                const locked = Boolean(d.depositReceiptId);
                const checked = selected.includes(d.id);
                return (
                  <label
                    key={d.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${
                      locked ? "opacity-60 bg-muted/40" : "cursor-pointer"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Checkbox
                        checked={checked}
                        disabled={locked}
                        onCheckedChange={(c) => {
                          setSelected((prev) =>
                            c === true ? [...prev, d.id] : prev.filter((x) => x !== d.id),
                          );
                        }}
                      />
                      <span className="font-medium">{d.premisesLabel || d.id}</span>
                    </div>
                    <div className="text-right">
                      <div>{formatInr(d.amount)}</div>
                      <div className="text-xs text-muted-foreground">
                        {locked
                          ? `Receipted · ${d.depositReceiptNo} · ${d.depositReceiptDate}`
                          : "On generate"}
                      </div>
                    </div>
                  </label>
                );
              })
            )}
            <p className="text-sm font-medium pt-2">
              Selected total · {selectedRows.length} premises {formatInr(total)}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {selectedRows.length > 0 ? (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="text-base">Payment & receipt</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm space-y-1">
              {selectedRows.map((d, i) => (
                <div key={d.id}>
                  {i + 1} · Security Deposit : {d.premisesLabel} {formatInr(d.amount)}
                </div>
              ))}
              <div className="font-medium">Total {formatInr(total)}</div>
            </div>
            <PaymentPreferenceForm
              value={{ ...payment, paidAmount: String(Math.round(total * 100) / 100) }}
              onChange={setPayment}
              receivedByLabel={receivedByLabel}
              receivedAtLabel="Yard"
              summaryAmount={String(Math.round(total * 100) / 100)}
            />
            <div className="flex gap-2">
              <Button variant="outline" asChild>
                <Link href={cancelHref}>Cancel</Link>
              </Button>
              <Button
                disabled={mutate.isPending || selected.length === 0}
                onClick={() => {
                  if (!payment.paymentDate) {
                    setPayment((p) => ({ ...p, paymentDate: localCalendarYmd() }));
                  }
                  mutate.mutate();
                }}
              >
                {mutate.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Generate consolidated receipt"}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </AppShell>
  );
}
