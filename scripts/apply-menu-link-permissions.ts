/**
 * Apply scripts/migrations/096-menu-link-permissions.sql and backfill initial
 * role_menu_permissions from existing module-level role_permissions so existing
 * roles keep their current access until customized by the Administrator in M-10.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pg from "pg";
import { MENU_LINKS } from "../shared/menu-links";

const { Client } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(__dirname, "migrations", "096-menu-link-permissions.sql");

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    console.error("DATABASE_URL is required");
    process.exit(1);
  }
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(fs.readFileSync(sqlPath, "utf8"));
    console.log("Applied:", sqlPath);

    // Check if role_menu_permissions already has rows; only backfill if empty.
    const countRes = await client.query<{ cnt: string }>(
      "SELECT COUNT(*)::text AS cnt FROM gapmc.role_menu_permissions",
    );
    const existingCount = parseInt(countRes.rows[0]?.cnt ?? "0", 10);
    if (existingCount > 0) {
      console.log(`role_menu_permissions already has ${existingCount} rows; skipping backfill.`);
      return;
    }

    const rolesRes = await client.query<{ id: string; tier: string }>(
      "SELECT id, tier FROM gapmc.roles",
    );
    const rpRes = await client.query<{ role_id: string; module: string; action: string }>(
      `SELECT rp.role_id, p.module, p.action
       FROM gapmc.role_permissions rp
       INNER JOIN gapmc.permissions p ON p.id = rp.permission_id`,
    );

    const byRoleModule = new Map<string, Set<string>>();
    for (const row of rpRes.rows) {
      const k = `${row.role_id}::${row.module}`;
      if (!byRoleModule.has(k)) byRoleModule.set(k, new Set());
      byRoleModule.get(k)!.add(row.action);
    }

    const now = new Date().toISOString();
    let inserted = 0;

    for (const role of rolesRes.rows) {
      const isAdmin = role.tier === "ADMIN";
      for (const link of MENU_LINKS) {
        const actions = byRoleModule.get(`${role.id}::${link.module}`) ?? new Set<string>();
        const canRead = isAdmin || actions.has("Read");
        const canCreate = isAdmin || actions.has("Create");
        const canUpdate = isAdmin || actions.has("Update");
        const canDelete = isAdmin || actions.has("Delete");
        const canApprove = isAdmin || actions.has("Approve");
        const canMenuAccess = isAdmin || canRead || canCreate || canUpdate || canDelete || canApprove;

        if (!canMenuAccess) continue;

        await client.query(
          `INSERT INTO gapmc.role_menu_permissions
            (role_id, menu_key, can_menu_access, can_read, can_create, can_update, can_delete, can_approve, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (role_id, menu_key) DO NOTHING`,
          [role.id, link.key, canMenuAccess, canRead, canCreate, canUpdate, canDelete, canApprove, now],
        );
        inserted++;
      }
    }
    console.log(`Backfilled ${inserted} role_menu_permissions rows.`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
