import type { Client } from "pg";

/**
 * Migrations 058–060 hold older versions of the licence sync functions. Running them again on a database that
 * already has the sync would replace the current functions, and 059 / 060 file licences with an unrecognised yard
 * under Margao Main Yard. The current version is in 101-lm-licence-sync-live-definition.sql.
 */
export async function assertLicenceSyncNotInstalled(client: Client): Promise<void> {
  const { rows } = await client.query(
    "SELECT to_regprocedure('gapmc.sync_trader_licence_from_applications()') IS NOT NULL AS installed",
  );
  if (rows[0]?.installed) {
    throw new Error(
      "Not applied: this database already has the licence sync, and this script would replace it with an older version. " +
        "The current version is scripts/migrations/101-lm-licence-sync-live-definition.sql.",
    );
  }
}
