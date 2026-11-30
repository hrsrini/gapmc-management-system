/**
 * Smoke: Board-format monthly return PDF + FY return number.
 */
import "dotenv/config";
import fs from "fs";
import path from "path";
import { eq } from "drizzle-orm";
import { marketMonthlyReturns, marketMonthlyReturnLines, traderLicences, commodities, measurementUnits } from "@shared/db-schema";
import { financialYearFromIsoTransactionDate } from "../server/market-purchase-transaction-no";
import {
  buildMarketReturnPdf,
  formatLicenceNoWithClass,
} from "../server/market-return-pdf";
import { db, pool } from "../server/db";

async function main() {
  const fyApr = financialYearFromIsoTransactionDate("2026-04-01");
  const fyMar = financialYearFromIsoTransactionDate("2027-03-15");
  const fyNext = financialYearFromIsoTransactionDate("2027-04-01");
  if (fyApr !== "2026-27" || fyMar !== "2026-27" || fyNext !== "2027-28") {
    console.error("FAIL FY", { fyApr, fyMar, fyNext });
    process.exitCode = 1;
    return;
  }
  console.log("OK: FY Apr–Mar mapping");

  const [ret] = await db
    .select()
    .from(marketMonthlyReturns)
    .where(eq(marketMonthlyReturns.status, "Submitted"))
    .limit(1);
  if (!ret) {
    console.log("SKIP: no submitted return in DB — writing dummy PDF only");
    const dummy = await buildMarketReturnPdf({
      ret: {
        id: "smoke",
        traderLicenceId: "x",
        period: "2026-11",
        status: "Submitted",
        acknowledgementRef: "GAPLMB/Y-PON/2026-27/00001",
        filingMode: "Self",
        filedByUserId: null,
        totalPurchaseValueInr: 1336850,
        totalMarketFeeInr: 13368.5,
        lateSubmissionFlag: false,
        deadlineDate: "2026-12-07",
        daysLate: 0,
        interestAmountInr: 0,
        submittedAt: "2026-11-29T10:00:00.000Z",
        createdAt: "2026-11-29T10:00:00.000Z",
        updatedAt: "2026-11-29T10:00:00.000Z",
      },
      lines: [
        {
          id: "1",
          returnId: "smoke",
          commodityId: "c1",
          openingQty: 19000,
          purchaseQty: 103480,
          purchaseValueInr: 1336850,
          salesQty: 21000,
          closingQty: 101480,
        },
      ],
      yardLabel: "Ponda",
      trader: {
        firmName: "M/s. Smoke Trader",
        licenceNoWithClass: "1205/A",
        address: "Ponda, Goa",
      },
      commodityById: { c1: { name: "Coconut", unit: "Nos" } },
      directorName: "Ulhas Umarye",
    });
    const out = path.join(process.cwd(), "tmp-smoke-market-return.pdf");
    fs.writeFileSync(out, dummy);
    console.log("OK: wrote", out, "bytes", dummy.length);
    return;
  }

  const [lic] = await db.select().from(traderLicences).where(eq(traderLicences.id, ret.traderLicenceId)).limit(1);
  const lines = await db.select().from(marketMonthlyReturnLines).where(eq(marketMonthlyReturnLines.returnId, ret.id));
  const ids = [...new Set(lines.map((l) => l.commodityId))];
  const commodityById: Record<string, { name: string; unit: string | null }> = {};
  if (ids.length) {
    const rows = await db
      .select({
        id: commodities.id,
        name: commodities.name,
        unitLegacy: commodities.unit,
        unitName: measurementUnits.name,
      })
      .from(commodities)
      .leftJoin(measurementUnits, eq(commodities.unitId, measurementUnits.id));
    for (const c of rows) {
      if (ids.includes(c.id)) commodityById[c.id] = { name: c.name, unit: c.unitName ?? c.unitLegacy ?? null };
    }
  }

  const pdf = await buildMarketReturnPdf({
    ret,
    lines,
    yardLabel: lic?.yardId ?? "—",
    trader: {
      firmName: lic?.firmName ?? "—",
      licenceNoWithClass: formatLicenceNoWithClass(lic?.licenceNo, lic?.lmLicenseClass),
      address: lic?.address ?? "—",
    },
    commodityById,
    directorName: "Ulhas Umarye",
  });
  const out = path.join(process.cwd(), "tmp-smoke-market-return.pdf");
  fs.writeFileSync(out, pdf);
  console.log("OK: return", ret.acknowledgementRef, "lines", lines.length, "→", out, pdf.length);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
