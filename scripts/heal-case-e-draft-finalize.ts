/**
 * Finalize stuck Case E Draft market transactions after SDEP receipt_no fix.
 * Usage: dotenv -e .env -- tsx scripts/heal-case-e-draft-finalize.ts
 */
import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { marketTransactions } from "@shared/db-schema";
import { db, pool } from "../server/db";
import { finalizeMarketTransaction } from "../server/market-transaction-wizard";

async function main() {
  const drafts = await db
    .select({
      id: marketTransactions.id,
      transactionNo: marketTransactions.transactionNo,
      totalPayable: marketTransactions.totalPayable,
    })
    .from(marketTransactions)
    .where(and(eq(marketTransactions.caseType, "E"), eq(marketTransactions.status, "Draft")));

  console.log("stuck Case E drafts:", drafts.length);
  for (const d of drafts) {
    try {
      // Omit paidAmount so finalize uses recomputed Case E totals (config/formula).
      const result = await finalizeMarketTransaction({
        transactionId: d.id,
        paymentMode: "Cash",
        createdBy: "heal-case-e-draft-finalize",
      });
      console.log("OK", d.transactionNo, "→", result.receiptNo, `(was draft total ${d.totalPayable})`);
    } catch (e) {
      console.error("FAIL", d.transactionNo, e instanceof Error ? e.message : e);
      process.exitCode = 1;
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end().catch(() => undefined);
  });
