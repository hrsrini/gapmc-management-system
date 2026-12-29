/**
 * Licences in the License app (public.applications) that the database trigger could not copy into
 * trader_licences, or whose yard name it does not recognise. Read-only: compares the two tables on request.
 */
import type { LicenceSyncGap } from "@shared/licence-sync-gap";
import { pool } from "./db";

export async function findLicenceSyncGaps(): Promise<LicenceSyncGap[]> {
  const ready = await pool.query<{ ok: boolean }>(
    `SELECT to_regclass('public.applications') IS NOT NULL
        AND to_regprocedure('gapmc.resolve_yard_id(text)') IS NOT NULL AS ok`,
  );
  if (!ready.rows[0]?.ok) return [];

  const { rows } = await pool.query<{
    application_id: string | null;
    license_number: string | null;
    name: string | null;
    yard: string | null;
    yard_known: boolean;
    listed_id: string | null;
    listed_yard: string | null;
  }>(`
    SELECT a.application_id, a.license_number,
           COALESCE(NULLIF(btrim(a.firm_name), ''), NULLIF(btrim(a.trader_name), '')) AS name,
           a.yard, r.yard_id IS NOT NULL AS yard_known,
           t.id AS listed_id, y.name AS listed_yard
    FROM public.applications a
    CROSS JOIN LATERAL (SELECT gapmc.resolve_yard_id(a.yard) AS yard_id) r
    LEFT JOIN gapmc.trader_licences t ON t.licence_no = a.license_number
    LEFT JOIN gapmc.yards y ON y.id = t.yard_id
    WHERE a.status IN ('License Issued', 'License Expired')
      AND (t.id IS NULL OR r.yard_id IS NULL)
    ORDER BY (t.id IS NULL) DESC, a.license_number`);

  return rows.map((r) => {
    const licenceNo = r.license_number?.trim() || null;
    const yard = r.yard?.trim() || null;
    let reason: string;
    if (!licenceNo || licenceNo.toUpperCase() === "NEW") {
      reason = "No licence number in the License app.";
    } else if (!r.yard_known) {
      reason = yard ? "Yard name not recognised." : "Yard is blank.";
      if (r.listed_id) reason += ` Still listed under ${r.listed_yard ?? "its earlier yard"}.`;
    } else {
      reason = "Not copied yet. Save the licence again in the License app.";
    }
    return {
      applicationId: r.application_id?.trim() || null,
      licenceNo,
      name: r.name,
      yard,
      reason,
      missing: !r.listed_id,
    };
  });
}
