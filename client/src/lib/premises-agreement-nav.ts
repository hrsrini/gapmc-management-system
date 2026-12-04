/** Build Premises Allocation detail URL for a legacy asset/entity allotment id. */
export async function hrefForLegacyAllotmentPremisesAgreement(
  allotmentId: string,
  opts?: { approvalStatus?: string | null },
): Promise<string | null> {
  const res = await fetch(
    `/api/ioms/premises-agreements/by-legacy-allotment/${encodeURIComponent(allotmentId)}`,
    { credentials: "include" },
  );
  if (!res.ok) return null;
  const body = (await res.json()) as {
    agreementId: string;
    lineId: string;
    approvalStatus?: string;
  };
  const approval = String(opts?.approvalStatus ?? body.approvalStatus ?? "");
  if (approval === "Approved") {
    return `/assets/agreements/${encodeURIComponent(body.agreementId)}?manageLine=${encodeURIComponent(body.lineId)}`;
  }
  return `/assets/agreements/${encodeURIComponent(body.agreementId)}`;
}
