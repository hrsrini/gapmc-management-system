import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "wouter";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { noticeDisabledByRenewal } from "@shared/premises-agreement";
import {
  renewalNoticePeriod,
  renewalNoticePremisesLine,
  renewalNoticeReference,
  ymdToNoticeDate,
} from "@shared/renewal-notice";

type PremisesLine = { premisesId?: string; assetType?: string };

export default function PremisesAgreementNotice() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: agr } = useQuery<Record<string, unknown>>({
    queryKey: [`/api/ioms/premises-agreements/${id}`],
    enabled: Boolean(id),
  });
  const { data: hist } = useQuery<{ notices: Array<Record<string, unknown>> }>({
    queryKey: [`/api/ioms/premises-agreements/${id}/history`],
    enabled: Boolean(id),
  });
  const [lastNoticeId, setLastNoticeId] = useState<string | null>(null);

  const disabled = noticeDisabledByRenewal(String(agr?.renewalStatus ?? ""));
  const premises = useMemo(
    () => ((agr?.premises as PremisesLine[]) ?? []).filter((p) => Boolean(p.premisesId)),
    [agr],
  );
  const notices = hist?.notices ?? [];
  const nextVersion = (notices[0] ? Number(notices[0].versionNo ?? 0) : 0) + 1;
  const noticeDate = new Date().toISOString().slice(0, 10);
  const locationName = String(agr?.locationName ?? "");
  const locationCode = String(agr?.locationCode ?? "");
  const locationAddress = String(agr?.locationAddress ?? "");
  const locationPartyName = String(agr?.locationPartyName ?? "");
  const period = renewalNoticePeriod({
    agreementToDate: String(agr?.toDate ?? ""),
    tenureMonths: agr?.renewalTenureMonths != null ? Number(agr.renewalTenureMonths) : null,
  });
  const reference = renewalNoticeReference({
    premisesIds: premises.map((p) => String(p.premisesId)),
    locationCode,
    noticeDate,
  });

  const generate = useMutation({
    mutationFn: async (isReprint: boolean) => {
      const res = await fetch(`/api/ioms/premises-agreements/${id}/notices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isReprint }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? res.statusText);
      return body as { id: string; noticeNo: string };
    },
    onSuccess: (body) => {
      setLastNoticeId(body.id);
      toast({ title: "Notice generated", description: body.noticeNo });
      void qc.invalidateQueries({ queryKey: [`/api/ioms/premises-agreements/${id}`] });
      void qc.invalidateQueries({ queryKey: [`/api/ioms/premises-agreements/${id}/history`] });
      window.open(`/api/ioms/renewal-notices/${body.id}/pdf`, "_blank");
    },
    onError: (e: Error) => toast({ title: "Failed", description: e.message, variant: "destructive" }),
  });

  return (
    <AppShell
      breadcrumbs={[
        { label: "Agreements", href: "/assets/agreements" },
        { label: String(agr?.agreementNo ?? id), href: `/assets/agreements/${id}` },
        { label: "Renewal notice" },
      ]}
    >
      <div className="space-y-4 max-w-3xl">
        <div>
          <h1 className="text-2xl font-semibold">Generate renewal notice</h1>
          <p className="text-sm text-muted-foreground">
            {String(agr?.agreementNo)} · {String(agr?.allotteeName)}
          </p>
        </div>

        {!disabled ? (
          <Alert className="border-teal-500/30 bg-teal-500/5">
            <AlertTitle>Renewal window is open</AlertTitle>
            <AlertDescription>
              The notice can be generated and reprinted until renewal is initiated or completed.
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="destructive">
            <AlertTitle>Notice printing disabled</AlertTitle>
            <AlertDescription>Renewal has started or completed for this agreement.</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardContent className="pt-6 space-y-4">
            <div className="space-y-1">
              <Label>Notice date</Label>
              <Input readOnly value={ymdToNoticeDate(noticeDate)} />
              <p className="text-xs text-muted-foreground">Filled in automatically on the day the notice is generated.</p>
            </div>
            <div className="space-y-1">
              <Label>Current agreement</Label>
              <Input
                readOnly
                value={`${ymdToNoticeDate(String(agr?.fromDate ?? ""))} to ${ymdToNoticeDate(String(agr?.toDate ?? ""))}`}
              />
            </div>
            <div className="space-y-1">
              <Label>Renewal period</Label>
              <Input
                readOnly
                value={`${ymdToNoticeDate(period.fromDate)} to ${ymdToNoticeDate(period.toDate)} (${period.months} months)`}
              />
              <p className="text-xs text-muted-foreground">
                The notice asks the allottee to execute the renewed agreement on or before {ymdToNoticeDate(period.executeByDate)}.
              </p>
            </div>
            <div className="space-y-1">
              <Label>Premises on the notice</Label>
              <div className="flex flex-wrap gap-2">
                {premises.map((p) => (
                  <Badge key={String(p.premisesId)} variant="secondary">
                    {renewalNoticePremisesLine({ assetType: p.assetType, premisesId: p.premisesId })}
                  </Badge>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">All premises under this agreement are listed.</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Preview</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="rounded-md border bg-white p-5 text-sm space-y-3 font-serif text-black">
              <div className="flex justify-between gap-6">
                <div className="font-bold underline">NOTICE</div>
                <div className="text-right text-xs font-semibold leading-5">
                  <div>NO. {reference}</div>
                  <div>OFFICE OF THE</div>
                  <div>GOA AGRICULTURAL PRODUCE &</div>
                  <div>LIVESTOCK MARKETING BOARD,</div>
                  <div>{locationName.toUpperCase() || "—"}</div>
                  {locationAddress ? <div>{locationAddress.toUpperCase()}</div> : null}
                  <div className="mt-2 underline">DATE :- {ymdToNoticeDate(noticeDate)}</div>
                </div>
              </div>
              <div className="leading-5">
                <div>To,</div>
                <div>{String(agr?.allotteeName ?? "—")},</div>
                {premises.map((p) => (
                  <div key={String(p.premisesId)}>
                    {renewalNoticePremisesLine({ assetType: p.assetType, premisesId: p.premisesId })},
                  </div>
                ))}
                <div>{locationName || "—"},</div>
                {locationAddress ? <div>{locationAddress}</div> : null}
              </div>
              <div className="text-center font-bold underline">Sub: - Renewal of Leave & Licence Agreement.</div>
              <div>Sir,</div>
              <p className="text-justify leading-6">
                It is to inform you that Leave & Licence Agreement dated{" "}
                <span className="font-semibold underline">{ymdToNoticeDate(String(agr?.fromDate ?? ""))}</span> executed
                with the office is expiring on{" "}
                <span className="font-semibold underline">{ymdToNoticeDate(String(agr?.toDate ?? ""))}</span>.
              </p>
              <p className="text-justify leading-6">
                In this connection you are requested to renew it with further period w.e.f.{" "}
                <span className="font-semibold underline">{ymdToNoticeDate(period.fromDate)}</span> to{" "}
                <span className="font-semibold underline">{ymdToNoticeDate(period.toDate)}</span> for {period.months}{" "}
                months within 7 days from the date of receipt of this notice, failure to execute the Leave & Licence
                Agreement on or before{" "}
                <span className="font-semibold underline">{ymdToNoticeDate(period.executeByDate)}</span> it will be
                treated that you are not interested to continue for further period. You are also liable to be evicted
                from the premises without any further notice by filing the case before &apos;Estate officer&apos; as
                provided under The Goa Public Premises (Eviction of unauthorized occupants) Act, 1988.
              </p>
              <div className="text-right">
                <div>Yours faithfully,</div>
                <div className="mt-8 font-semibold">{locationPartyName || "—"}</div>
                <div>{locationAddress || locationName || "—"}</div>
              </div>
              <p className="text-xs">
                Copy Submitted to: - The Secretary. The Goa Agricultural Produce & Livestock Marketing Board, for
                information Please.
              </p>
              <p className="text-xs text-muted-foreground">Version {nextVersion} will be stored when this notice is generated.</p>
            </div>
          </CardContent>
        </Card>

        {notices.length > 0 && (
          <Alert className="border-amber-500/30 bg-amber-500/5">
            <AlertDescription>
              <strong>{notices.length} earlier notice{notices.length > 1 ? "s" : ""}:</strong>{" "}
              {notices
                .slice(0, 3)
                .map(
                  (n) =>
                    `${String(n.noticeNo)} (version ${String(n.versionNo)}, ${ymdToNoticeDate(String(n.noticeDate))})`,
                )
                .join(" and ")}
              . This will create version {nextVersion}. Earlier copies are kept and never overwritten.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
          <Button asChild variant="outline">
            <Link href={`/assets/agreements/${id}`}>Cancel</Link>
          </Button>
          {lastNoticeId && (
            <Button asChild variant="outline">
              <a href={`/api/ioms/renewal-notices/${lastNoticeId}/pdf`} target="_blank" rel="noreferrer">
                Print
              </a>
            </Button>
          )}
          <Button disabled={disabled || generate.isPending || !agr} onClick={() => generate.mutate(false)}>
            Generate and download PDF
          </Button>
        </div>
      </div>
    </AppShell>
  );
}
