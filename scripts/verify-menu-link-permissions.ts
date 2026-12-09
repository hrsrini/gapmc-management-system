import { db } from "../server/db";
import { roleMenuPermissions, roles } from "../shared/db-schema";
import { MENU_LINKS, getMenuKeysForRoutePath, getMenuKeysForApiPath } from "../shared/menu-links";
import { hasMenuAccess, hasMenuActionPermission, type AuthUser } from "../server/auth";

let failures = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    failures++;
  } else {
    console.log("PASS:", msg);
  }
}

async function main() {
  const allRoles = await db.select().from(roles);
  const allRmp = await db.select().from(roleMenuPermissions);
  console.log(`DB: ${allRoles.length} roles, ${MENU_LINKS.length} menu links, ${allRmp.length} role_menu_permissions rows`);
  assert(allRoles.length > 0, "roles table has rows");
  assert(allRmp.length > 0, "role_menu_permissions table has rows");

  const routeChecks: [string, string[]][] = [
    ["/assets", ["m02_premises_register"]],
    ["/assets/new", ["m02_premises_master_registration"]],
    ["/assets/premises-master-report", ["m02_premises_master_report"]],
    ["/assets/agreements", ["m02_premises_allocations", "m02_rent_agreement_generator"]],
    ["/assets/agreements/approvals", ["m02_allotment_approvals"]],
    ["/assets/agreements/mis", ["m02_allotment_mis"]],
    ["/assets/agreements/leave-licence/new", ["m02_rent_agreement_generator"]],
    ["/traders/licences", ["m02_licences"]],
    ["/traders/licences/123", ["m02_licences"]],
    ["/dashboard", []],
  ];
  for (const [p, expected] of routeChecks) {
    const got = getMenuKeysForRoutePath(p);
    assert(JSON.stringify(got) === JSON.stringify(expected), `route ${p} -> ${JSON.stringify(got)}`);
  }

  const apiChecks: [string, string[]][] = [
    ["/api/ioms/assets", ["m02_premises_register", "m02_premises_master_registration"]],
    ["/api/ioms/premises-register", ["m02_premises_register"]],
    ["/api/ioms/reports/premises-master", ["m02_premises_master_report"]],
    ["/api/ioms/reports/premises-allotment", ["m02_allotment_mis"]],
    ["/api/ioms/traders/licences", ["m02_licences"]],
    ["/api/ioms/traders/licences/abc/approve", ["m02_licences"]],
    ["/api/ioms/premises-agreements", ["m02_premises_allocations", "m02_rent_agreement_generator"]],
    ["/api/ioms/premises-agreements-approvals", ["m02_allotment_approvals"]],
    ["/api/admin/role-menu-permissions", ["m10_permissions"]],
  ];
  for (const [p, expected] of apiChecks) {
    const got = getMenuKeysForApiPath(p);
    assert(JSON.stringify(got) === JSON.stringify(expected), `api ${p} -> ${JSON.stringify(got)}`);
  }

  const makeUser = (flags: any): AuthUser => ({
    id: "u1",
    email: "t@t",
    name: "Test",
    employeeId: "e1",
    employeeEmpId: "EMP-1",
    roles: [{ id: "r1", tier: "DO", name: "DO" }],
    yardIds: [],
    permissions: [],
    menuPermissions: { m02_premises_register: flags },
    menuPermissionsActive: true,
    forcePasswordChange: false,
    isAdmin: false,
  });

  // FRD Section 8 Matrix
  const uNoMenu = makeUser({ canMenuAccess: false, canRead: true, canCreate: true, canUpdate: true, canDelete: true, canApprove: true });
  assert(!hasMenuAccess(uNoMenu, "m02_premises_register"), "NoMenu: canMenuAccess=false");
  assert(!hasMenuActionPermission(uNoMenu, "m02_premises_register", "Read"), "NoMenu: Read denied even when canRead=true");
  assert(!hasMenuActionPermission(uNoMenu, "m02_premises_register", "Create"), "NoMenu: Create denied even when canCreate=true");

  const uMenuNoRead = makeUser({ canMenuAccess: true, canRead: false, canCreate: false, canUpdate: false, canDelete: false, canApprove: false });
  assert(hasMenuAccess(uMenuNoRead, "m02_premises_register"), "MenuNoRead: menu visible");
  assert(!hasMenuActionPermission(uMenuNoRead, "m02_premises_register", "Read"), "MenuNoRead: Read denied");

  const uReadOnly = makeUser({ canMenuAccess: true, canRead: true, canCreate: false, canUpdate: false, canDelete: false, canApprove: false });
  assert(hasMenuAccess(uReadOnly, "m02_premises_register"), "ReadOnly: menu visible");
  assert(hasMenuActionPermission(uReadOnly, "m02_premises_register", "Read"), "ReadOnly: Read allowed");
  assert(!hasMenuActionPermission(uReadOnly, "m02_premises_register", "Create"), "ReadOnly: Create denied");
  assert(!hasMenuActionPermission(uReadOnly, "m02_premises_register", "Update"), "ReadOnly: Update denied");
  assert(!hasMenuActionPermission(uReadOnly, "m02_premises_register", "Delete"), "ReadOnly: Delete denied");
  assert(!hasMenuActionPermission(uReadOnly, "m02_premises_register", "Approve"), "ReadOnly: Approve denied");

  if (failures > 0) {
    console.error(`\n${failures} assertion(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll M-10 menu-link permission checks passed!");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
