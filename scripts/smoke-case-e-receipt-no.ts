/**
 * Smoke: Case E receipt numbers must use SDEP (not MISC) and not collide.
 */
import "dotenv/config";
import { eq } from "drizzle-orm";
import { yards } from "@shared/db-schema";
import { CASE_E_SD_REVENUE_HEAD } from "@shared/case-e-security-deposit";
import { abbreviateReceiptHeadCode } from "@shared/manual-receipt-types";
import { db, pool } from "../server/db";
import { generateNextReceiptNo, createIomsReceipt } from "../server/routes-receipts-ioms";

async function main() {
  const code = abbreviateReceiptHeadCode(CASE_E_SD_REVENUE_HEAD);
  if (code !== "SDEP") {
    console.error("FAIL: CaseESecurityDeposit must abbreviate to SDEP, got", code);
    process.exitCode = 1;
    return;
  }
  console.log("OK: CaseESecurityDeposit → SDEP");

  const [pat] = await db.select({ id: yards.id, code: yards.code }).from(yards).where(eq(yards.code, "CP-PAT")).limit(1);
  if (!pat) {
    console.error("FAIL: CP-PAT yard missing");
    process.exitCode = 1;
    return;
  }

  const n1 = await generateNextReceiptNo(pat.id, CASE_E_SD_REVENUE_HEAD);
  console.log("allocated:", n1);
  if (!n1.includes("/SDEP/")) {
    console.error("FAIL: expected /SDEP/ in receipt no");
    process.exitCode = 1;
    return;
  }
  console.log("OK: allocated SDEP series");

  // Ensure insert works (then delete smoke row).
  const created = await createIomsReceipt({
    yardId: pat.id,
    revenueHead: CASE_E_SD_REVENUE_HEAD,
    payerName: "SMOKE Case E",
    payerType: "WalkIn",
    amount: 1,
    paymentMode: "Cash",
    sourceModule: "SMOKE",
    createdBy: "smoke-case-e-receipt-no",
  });
  console.log("created:", created.receiptNo);
  if (!created.receiptNo.includes("/SDEP/")) {
    console.error("FAIL: created receipt not SDEP");
    process.exitCode = 1;
  } else {
    console.log("OK: createIomsReceipt Case E SDEP");
  }

  await pool.query(`DELETE FROM gapmc.ioms_receipts WHERE id = $1`, [created.id]);
  console.log("cleaned smoke receipt");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
