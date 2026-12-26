/**
 * Auth middleware: resolve user from session and attach to req.
 * Loads user roles and permissions (from role_permissions); ADMIN role gets all permissions.
 */
import type { Request, Response, NextFunction } from "express";
import { sendApiError } from "./api-errors";
import { eq, inArray } from "drizzle-orm";
import { db } from "./db";
import { users, employees, userRoles, roles, userYards, rolePermissions, permissions, roleMenuPermissions, yards } from "@shared/db-schema";
import {
  MENU_LINKS,
  MENU_LINK_BY_KEY,
  actionToFlagKey,
  getMenuKeysForApiPath,
  type MenuLinkPermissionFlags,
  type MenuPermissionAction,
} from "@shared/menu-links";
import { ensureEmployeeRecordForUser } from "./ensure-user-employee";
import { getMergedSystemConfig } from "./system-config";
import {
  listAllActiveYards,
  resolveLoginLocationOptions,
  type LoginLocationOption,
} from "./active-login-location";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  /** Employee master row (SRS §1.4); required for every app user. */
  employeeId: string;
  /** Human-readable employee code from master, when set. */
  employeeEmpId: string | null;
  roles: { id: string; tier: string; name: string }[];
  yardIds: string[];
  /** Resolved from role_permissions + permissions; used for permission checks. */
  permissions: { module: string; action: string }[];
  /** Resolved from role_menu_permissions (M-10 menu-link level access + actions). */
  menuPermissions: Record<string, MenuLinkPermissionFlags>;
  /** True when menu-link level permissions are active for this user (table populated). */
  menuPermissionsActive: boolean;
  /** Must change password before using the app (first login / reset / migration). */
  forcePasswordChange: boolean;
  /** True when any role tier is ADMIN. */
  isAdmin: boolean;
  /** Session Active Login Location (null until selected / auto-set). */
  activeLoginLocationId?: string | null;
  activeLoginLocation?: LoginLocationOption | null;
  /** True when user must pick a location before continuing. */
  needsLocationSelection?: boolean;
  /** Locations available for Active Login selection. */
  availableLocations?: LoginLocationOption[];
  /** Active Login is Head Office — centralised ops. */
  headOfficeCentralBypass?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      scopedLocationIds?: string[];
      /**
       * Check-post operators may view/use any trader licence for M-04/checkpost work
       * even when the licence registration yard is outside their assigned locations.
       */
      checkPostLicenceBypass?: boolean;
      /** Active Login location is HO — org-wide licences/entities and cross-yard collections. */
      headOfficeCentralBypass?: boolean;
    }
  }
}

declare module "express-session" {
  interface SessionData {
    userId: string;
    /** US-M10-003: when true, session has passed MFA check for privileged roles. */
    mfaVerified?: boolean;
    /** When MFA is required but not yet enrolled/verified, allow only MFA endpoints. */
    mfaPending?: boolean;
    mfaTempSecret?: string;
    /** Location-Based Login: single Active Login Location for this session. */
    activeLoginLocationId?: string;
  }
}

/** Route shape for M-05 public receipt verify + QR (no login when enabled). */
export function matchesPublicReceiptVerificationRoute(path: string, method: string): boolean {
  if (method !== "GET") return false;
  if (path.startsWith("/api/ioms/receipts/verify/")) return true;
  if (path === "/api/ioms/receipts/public/qr") return true;
  return false;
}

let receiptVerifyEnabledCache: { at: number; value: boolean } | null = null;
const RECEIPT_VERIFY_CACHE_MS = 5000;

/** Env `PUBLIC_RECEIPT_VERIFY_ENABLED=false` disables regardless of DB. Otherwise uses `public_receipt_verify_enabled` in system_config. */
export async function isReceiptPublicVerifyEnabled(): Promise<boolean> {
  if (process.env.PUBLIC_RECEIPT_VERIFY_ENABLED === "false") return false;
  const now = Date.now();
  if (receiptVerifyEnabledCache && now - receiptVerifyEnabledCache.at < RECEIPT_VERIFY_CACHE_MS) {
    return receiptVerifyEnabledCache.value;
  }
  try {
    const cfg = await getMergedSystemConfig();
    const raw = String(cfg.public_receipt_verify_enabled ?? "true").trim().toLowerCase();
    const value = !(raw === "false" || raw === "0" || raw === "no" || raw === "off");
    receiptVerifyEnabledCache = { at: now, value };
    return value;
  } catch (e) {
    console.error(e);
    return false;
  }
}

export async function isPublicReceiptVerificationPath(path: string, method: string): Promise<boolean> {
  if (!matchesPublicReceiptVerificationRoute(path, method)) return false;
  return isReceiptPublicVerifyEnabled();
}

/** M-05: payment gateway callback (no session); secured by optional HMAC on raw body (`PAYMENT_WEBHOOK_HMAC_SECRET`). */
export function isPublicPaymentWebhookCallbackPath(path: string, method: string): boolean {
  return method === "POST" && path === "/api/ioms/receipts/payments/callback";
}

async function isPublicApiAsync(path: string, method: string): Promise<boolean> {
  if (path === "/api/health" && method === "GET") return true;
  if (path === "/api/auth/login" && method === "POST") return true;
  if (await isPublicReceiptVerificationPath(path, method)) return true;
  if (isPublicPaymentWebhookCallbackPath(path, method)) return true;
  return false;
}

export async function loadAuthUser(userId: string): Promise<AuthUser | null> {
  await ensureEmployeeRecordForUser(userId);
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user || !user.isActive) return null;
  if (!user.employeeId) {
    console.warn(
      `[auth] User ${userId} has no employee_id after ensure (e.g. no locations in DB); session denied.`,
    );
    return null;
  }
  const [emp] = await db
    .select({ id: employees.id, empId: employees.empId, status: employees.status })
    .from(employees)
    .where(eq(employees.id, user.employeeId))
    .limit(1);
  if (!emp) {
    console.warn(`[auth] User ${userId} points to missing employee ${user.employeeId}; session denied.`);
    return null;
  }
  if (emp.status !== "Active") {
    console.warn(`[auth] User ${userId} employee ${emp.id} status=${emp.status}; session denied (§1.4 / US-M10-001).`);
    return null;
  }
  const roleRows = await db
    .select({ roleId: userRoles.roleId, tier: roles.tier, name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(eq(userRoles.userId, user.id));
  const yardRows = await db.select({ yardId: userYards.yardId }).from(userYards).where(eq(userYards.userId, user.id));
  const roleIds = roleRows.map((r) => r.roleId);
  const isAdmin = roleRows.some((r) => r.tier === "ADMIN");

  let permList: { module: string; action: string }[] = [];
  const menuPerms: Record<string, MenuLinkPermissionFlags> = {};
  let menuPermissionsActive = false;

  if (isAdmin) {
    const allPerms = await db.select({ module: permissions.module, action: permissions.action }).from(permissions);
    permList = allPerms.map((p) => ({ module: p.module, action: p.action }));
    for (const link of MENU_LINKS) {
      menuPerms[link.key] = {
        canMenuAccess: true,
        canRead: true,
        canCreate: true,
        canUpdate: true,
        canDelete: true,
        canApprove: true,
      };
    }
    menuPermissionsActive = true;
  } else if (roleIds.length > 0) {
    let rmpRows: (typeof roleMenuPermissions.$inferSelect)[] = [];
    try {
      const anyRow = await db.select({ roleId: roleMenuPermissions.roleId }).from(roleMenuPermissions).limit(1);
      if (anyRow.length > 0) {
        menuPermissionsActive = true;
        rmpRows = await db
          .select()
          .from(roleMenuPermissions)
          .where(inArray(roleMenuPermissions.roleId, roleIds));
      }
    } catch {
      // Table may not exist yet before migration 096 is applied; fall back gracefully.
      menuPermissionsActive = false;
    }

    if (menuPermissionsActive) {
      for (const row of rmpRows) {
        const prev = menuPerms[row.menuKey];
        menuPerms[row.menuKey] = {
          canMenuAccess: Boolean(prev?.canMenuAccess || row.canMenuAccess),
          canRead: Boolean(prev?.canRead || row.canRead),
          canCreate: Boolean(prev?.canCreate || row.canCreate),
          canUpdate: Boolean(prev?.canUpdate || row.canUpdate),
          canDelete: Boolean(prev?.canDelete || row.canDelete),
          canApprove: Boolean(prev?.canApprove || row.canApprove),
        };
      }
      // Derive module-level permissions strictly from menu links that have canMenuAccess = true.
      const seen = new Set<string>();
      const actions: MenuPermissionAction[] = ["Read", "Create", "Update", "Delete", "Approve"];
      for (const [menuKey, flags] of Object.entries(menuPerms)) {
        if (!flags.canMenuAccess) continue;
        const def = MENU_LINK_BY_KEY[menuKey];
        if (!def) continue;
        for (const act of actions) {
          if (flags[actionToFlagKey(act)]) {
            const k = `${def.module}:${act}`;
            if (!seen.has(k)) {
              seen.add(k);
              permList.push({ module: def.module, action: act });
            }
          }
        }
      }
    } else {
      const rpRows = await db
        .select({ module: permissions.module, action: permissions.action })
        .from(rolePermissions)
        .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
        .where(inArray(rolePermissions.roleId, roleIds));
      const seen = new Set<string>();
      for (const p of rpRows) {
        const key = `${p.module}:${p.action}`;
        if (!seen.has(key)) {
          seen.add(key);
          permList.push({ module: p.module, action: p.action });
        }
      }
    }
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    employeeId: user.employeeId,
    employeeEmpId: emp.empId ?? null,
    roles: roleRows.map((r) => ({ id: r.roleId, tier: r.tier, name: r.name })),
    yardIds: yardRows.map((y) => y.yardId),
    permissions: permList,
    menuPermissions: menuPerms,
    menuPermissionsActive,
    // ADMIN accounts are exempt from mandatory password-change gating.
    forcePasswordChange: isAdmin ? false : user.forcePasswordChange === true,
    isAdmin,
  };
}

export async function requireAuthApi(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.path.startsWith("/api")) {
    next();
    return;
  }
  if (await isPublicApiAsync(req.path, req.method)) {
    next();
    return;
  }
  // US-M10-003: If MFA is pending, allow only MFA verification/setup endpoints (+ logout) until completed.
  if (req.session?.userId && req.session.mfaPending && req.path.startsWith("/api/auth/mfa")) {
    next();
    return;
  }
  if (req.session?.userId && req.session.mfaPending && req.path === "/api/auth/logout" && req.method === "POST") {
    next();
    return;
  }
  const userId = req.session?.userId;
  if (!userId) {
    sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
    return;
  }
  try {
    const user = await loadAuthUser(userId);
    if (!user) {
      (req.session as any) = null;
      sendApiError(res, 401, "AUTH_SESSION_INVALID", "Session invalid");
      return;
    }
    req.user = user;
    req.checkPostLicenceBypass = false;
    req.headOfficeCentralBypass = false;

    // Check-post operators (any CheckPost in assigned yards) — retain org-wide licence access.
    if (user.yardIds.length > 0 && !user.isAdmin) {
      const locTypes = await db
        .select({ type: yards.type })
        .from(yards)
        .where(inArray(yards.id, user.yardIds));
      req.checkPostLicenceBypass = locTypes.some((r) => String(r.type) === "CheckPost");
    }

    const availableLocations = user.isAdmin
      ? ([] as LoginLocationOption[])
      : await resolveLoginLocationOptions({
          employeeId: user.employeeId,
          fallbackYardIds: user.yardIds,
        });
    user.availableLocations = availableLocations;

    let activeId = String(req.session.activeLoginLocationId ?? "").trim() || null;
    if (activeId && !availableLocations.some((l) => l.id === activeId)) {
      activeId = null;
      delete req.session.activeLoginLocationId;
    }

    // Auto-select when exactly one location (non-Admin).
    if (!user.isAdmin && !activeId && availableLocations.length === 1) {
      activeId = availableLocations[0]!.id;
      req.session.activeLoginLocationId = activeId;
    }

    const activeLoc = activeId ? availableLocations.find((l) => l.id === activeId) ?? null : null;
    user.activeLoginLocationId = activeId;
    user.activeLoginLocation = activeLoc ?? null;
    user.needsLocationSelection = !user.isAdmin && availableLocations.length > 1 && !activeId;
    user.headOfficeCentralBypass = Boolean(activeLoc && String(activeLoc.type) === "HO");
    req.headOfficeCentralBypass = user.headOfficeCentralBypass === true;

    if (user.isAdmin) {
      // Admin: keep broad scope (all assigned / unrestricted when empty treated as all by callers).
      req.scopedLocationIds = user.yardIds;
    } else if (user.headOfficeCentralBypass) {
      const all = await listAllActiveYards();
      req.scopedLocationIds = all.map((y) => y.id);
    } else if (activeId) {
      req.scopedLocationIds = [activeId];
    } else {
      // No location yet — empty scope until selection (API gated below).
      req.scopedLocationIds = [];
    }

    // Mandatory password change: block all APIs except me / logout / change-password.
    if (user.forcePasswordChange) {
      const path = req.path;
      const method = req.method;
      const allowed =
        (path === "/api/auth/me" && method === "GET") ||
        (path === "/api/auth/logout" && method === "POST") ||
        (path === "/api/auth/change-password" && method === "POST") ||
        (path === "/api/auth/password-policy" && method === "GET");
      if (!allowed) {
        sendApiError(
          res,
          403,
          "AUTH_PASSWORD_CHANGE_REQUIRED",
          "You must change your password before continuing.",
        );
        return;
      }
    }

    // Location selection required before other APIs.
    if (user.needsLocationSelection) {
      const path = req.path;
      const method = req.method;
      const allowed =
        (path === "/api/auth/me" && method === "GET") ||
        (path === "/api/auth/locations" && method === "GET") ||
        (path === "/api/auth/active-location" && method === "POST") ||
        (path === "/api/auth/logout" && method === "POST") ||
        (path === "/api/auth/change-password" && method === "POST") ||
        (path === "/api/auth/password-policy" && method === "GET") ||
        path.startsWith("/api/auth/mfa");
      if (!allowed) {
        sendApiError(
          res,
          403,
          "AUTH_LOCATION_REQUIRED",
          "Select an Active Login Location to continue.",
        );
        return;
      }
    }

    next();
  } catch (err) {
    console.error(err);
    sendApiError(res, 500, "INTERNAL_ERROR", "Auth failed");
  }
}

/** Use after requireAuthApi. Returns 403 if user has none of the given role tiers (e.g. "ADMIN", "DA"). */
export function requireRole(...allowedTiers: string[]) {
  const set = new Set(allowedTiers);
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    const hasRole = req.user.roles.some((r) => set.has(r.tier));
    if (!hasRole) {
      sendApiError(res, 403, "AUTH_ROLE_DENIED", "Insufficient permissions");
      return;
    }
    next();
  };
}

/** Check if user has a specific permission (module + action). ADMIN tier is not auto-granted here; use permissions from loadAuthUser (ADMIN gets all). */
export function hasPermission(user: AuthUser | undefined, module: string, action: string): boolean {
  if (!user?.permissions?.length) return false;
  return user.permissions.some((p) => p.module === module && p.action === action);
}

/** Check if user has Menu Link Access for a specific menuKey. */
export function hasMenuAccess(user: AuthUser | undefined, menuKey: string): boolean {
  if (!user) return false;
  if (user.isAdmin || user.roles.some((r) => r.tier === "ADMIN")) return true;
  if (!user.menuPermissionsActive) {
    const def = MENU_LINK_BY_KEY[menuKey];
    return def ? hasPermission(user, def.module, "Read") : false;
  }
  return Boolean(user.menuPermissions?.[menuKey]?.canMenuAccess);
}

/**
 * Read-only (GET) cross-screen lookup dependencies.
 * When a user has Menu Access + Read on a screen in one of `allowedReaderModules`
 * (e.g., M-03 Invoices), the screen may fetch read-only reference/lookup data from
 * related endpoints (e.g., GET /api/ioms/assets for premises labels) without requiring
 * Menu Access to those other screens. Write operations (POST/PUT/PATCH/DELETE/Approve)
 * and direct URL navigation to those other screens remain strictly denied.
 */
const DEPENDENT_READ_MODULES_BY_API_PREFIX: { prefix: string; allowedReaderModules: string[] }[] = [
  { prefix: "/api/ioms/assets", allowedReaderModules: ["M-02", "M-03", "M-05"] },
  { prefix: "/api/ioms/asset-allotments", allowedReaderModules: ["M-02", "M-03", "M-05"] },
  { prefix: "/api/ioms/entity-allotments", allowedReaderModules: ["M-02", "M-03", "M-05"] },
  { prefix: "/api/ioms/premises-agreements", allowedReaderModules: ["M-02", "M-03", "M-05"] },
  { prefix: "/api/ioms/traders/licences", allowedReaderModules: ["M-02", "M-03", "M-04", "M-05"] },
  { prefix: "/api/ioms/traders/assistants", allowedReaderModules: ["M-02", "M-05"] },
  { prefix: "/api/ioms/entities", allowedReaderModules: ["M-02", "M-03", "M-04", "M-05"] },
  { prefix: "/api/ioms/unified-entities", allowedReaderModules: ["M-02", "M-03", "M-04", "M-05"] },
  { prefix: "/api/traders", allowedReaderModules: ["M-02", "M-03", "M-04", "M-05"] },
  { prefix: "/api/ioms/pre-receipts", allowedReaderModules: ["M-02", "M-05"] },
  { prefix: "/api/ioms/rent/invoices", allowedReaderModules: ["M-03", "M-05"] },
  { prefix: "/api/ioms/rent/credit-notes", allowedReaderModules: ["M-03", "M-05"] },
  { prefix: "/api/ioms/receipts", allowedReaderModules: ["M-02", "M-03", "M-04", "M-05"] },
  { prefix: "/api/ioms/commodities", allowedReaderModules: ["M-02", "M-04", "M-05"] },
  { prefix: "/api/ioms/measurement-units", allowedReaderModules: ["M-04", "M-05", "M-08", "M-10"] },
  { prefix: "/api/ioms/farmers", allowedReaderModules: ["M-04", "M-05"] },
  { prefix: "/api/ioms/market/fee-rates", allowedReaderModules: ["M-04"] },
  { prefix: "/api/ioms/market/transactions", allowedReaderModules: ["M-04", "M-05"] },
  { prefix: "/api/ioms/expenditure-heads", allowedReaderModules: ["M-06", "M-08", "M-10"] },
  { prefix: "/api/ioms/vouchers", allowedReaderModules: ["M-06", "M-08"] },
  { prefix: "/api/ioms/fleet/vehicle-categories", allowedReaderModules: ["M-07"] },
  { prefix: "/api/ioms/works/vendors", allowedReaderModules: ["M-08"] },
  { prefix: "/api/ioms/works", allowedReaderModules: ["M-06", "M-08"] },
  { prefix: "/api/hr/employees", allowedReaderModules: ["M-01", "M-06", "M-07", "M-08", "M-09"] },
  { prefix: "/api/hr/designations", allowedReaderModules: ["M-01"] },
  { prefix: "/api/hr/holidays", allowedReaderModules: ["M-01"] },
  { prefix: "/api/hr/leave-balances", allowedReaderModules: ["M-01"] },
];

export function hasDependentReadLookupAccess(user: AuthUser | undefined, apiPath: string): boolean {
  if (!user) return false;
  const clean = apiPath.split("?")[0] ?? apiPath;
  for (const rule of DEPENDENT_READ_MODULES_BY_API_PREFIX) {
    if (clean === rule.prefix || clean.startsWith(`${rule.prefix}/`)) {
      if (rule.allowedReaderModules.some((mod) => hasPermission(user, mod, "Read"))) {
        return true;
      }
    }
  }
  return false;
}

/** Check if user has BOTH Menu Link Access AND the given functional action for a specific menuKey. */
export function hasMenuActionPermission(
  user: AuthUser | undefined,
  menuKey: string,
  action: MenuPermissionAction,
): boolean {
  if (!user) return false;
  if (user.isAdmin || user.roles.some((r) => r.tier === "ADMIN")) return true;
  if (!user.menuPermissionsActive) {
    const def = MENU_LINK_BY_KEY[menuKey];
    return def ? hasPermission(user, def.module, action) : false;
  }
  const flags = user.menuPermissions?.[menuKey];
  if (!flags || !flags.canMenuAccess) return false;
  return Boolean(flags[actionToFlagKey(action)]);
}

/** Use after requireAuthApi. Returns 403 if user does not have the given permission (module:action). */
export function requirePermission(module: string, action: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (!hasPermission(req.user, module, action)) {
      sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", { required: `${module}:${action}` });
      return;
    }
    next();
  };
}

const METHOD_TO_ACTION: Record<string, string> = {
  GET: "Read",
  POST: "Create",
  PUT: "Update",
  PATCH: "Update",
  DELETE: "Delete",
};

/** Map API path prefix to module code (M-01 .. M-10). Returns null if path is not tied to a single module. */
export function getModuleForPath(path: string): string | null {
  /** Bug tracking: all authenticated users; not tied to IOMS module permissions. */
  if (path.startsWith("/api/bugs")) return null;
  /** Reference data: Tally catalogue, GST exempt categories (read-only for any logged-in user). */
  if (path.startsWith("/api/ioms/reference")) return null;
  /** Read-only merged system defaults for any logged-in user (Admin edits via /api/admin/config). */
  if (path.startsWith("/api/system")) return null;
  if (path.startsWith("/api/hr")) return "M-01";
  if (path.startsWith("/api/ioms/rent")) return "M-03";
  if (
    path.startsWith("/api/ioms/receipts") ||
    path.startsWith("/api/ioms/receipt-deposits") ||
    path.startsWith("/api/ioms/receipt-cancellations") ||
    path.startsWith("/api/ioms/reports/tally-export")
  )
    return "M-05";
  if (
    path.startsWith("/api/ioms/traders") ||
    path.startsWith("/api/ioms/trader-notices") ||
    path.startsWith("/api/ioms/trader-notice-templates") ||
    path.startsWith("/api/ioms/assets") ||
    path.startsWith("/api/ioms/premises-register") ||
    path.startsWith("/api/ioms/premises-security-deposits") ||
    path.startsWith("/api/ioms/asset-allotments") ||
    path.startsWith("/api/ioms/entities") ||
    path.startsWith("/api/ioms/entity-allotments") ||
    path.startsWith("/api/ioms/premises-agreements") ||
    path.startsWith("/api/ioms/premises-agreements-approvals") ||
    path.startsWith("/api/ioms/premises-agreements-mis") ||
    path.startsWith("/api/ioms/premises-register") ||
    path.startsWith("/api/ioms/premises-security-deposits") ||
    path.startsWith("/api/ioms/agreement-renewals") ||
    path.startsWith("/api/ioms/renewal-notices") ||
    path.startsWith("/api/ioms/rent-revision-batches") ||
    path.startsWith("/api/ioms/delay-penalties") ||
    path.startsWith("/api/ioms/full-final-settlements") ||
    path.startsWith("/api/ioms/final-demand-notices") ||
    path.startsWith("/api/ioms/unified-entities") ||
    path.startsWith("/api/ioms/pre-receipts") ||
    path.startsWith("/api/ioms/msp-settings")
  )
    return "M-02";
  if (
    path.startsWith("/api/ioms/commodities") ||
    path.startsWith("/api/ioms/measurement-units") ||
    path.startsWith("/api/ioms/market") ||
    path.startsWith("/api/ioms/farmers") ||
    path.startsWith("/api/ioms/checkpost")
  )
    return "M-04";
  if (
    path.startsWith("/api/ioms/expenditure-heads") ||
    path.startsWith("/api/ioms/vouchers") ||
    path.startsWith("/api/ioms/advances")
  )
    return "M-06";
  if (path.startsWith("/api/ioms/fleet")) return "M-07";
  if (
    path.startsWith("/api/ioms/works") ||
    path.startsWith("/api/ioms/amc") ||
    path.startsWith("/api/ioms/land-records") ||
    path.startsWith("/api/ioms/fixed-assets")
  )
    return "M-08";
  if (path.startsWith("/api/ioms/dak") || path.startsWith("/api/ioms/tapal")) return "M-09";
  if (path.startsWith("/api/ioms/reports")) return "M-05";
  if (path.startsWith("/api/traders")) return "M-02";
  if (path.startsWith("/api/invoices")) return "M-03";
  if (path.startsWith("/api/receipts")) return "M-05";
  if (path.startsWith("/api/agreements")) return "M-02";
  if (path.startsWith("/api/marketfees") || path.startsWith("/api/stockreturns")) return "M-04";
  return null;
}

/** Use after requireAuthApi. For all /api (except auth, health, admin), requires module permission by path and method. ADMIN full access; READ_ONLY only Read. */
export async function requireModulePermissionByPath(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.path.startsWith("/api")) return next();
  if (req.path.startsWith("/api/auth") || req.path.startsWith("/api/health")) return next();
  if (req.path.startsWith("/api/admin")) return next();
  if (await isPublicReceiptVerificationPath(req.path, req.method)) return next();
  if (isPublicPaymentWebhookCallbackPath(req.path, req.method)) return next();
  /** Counter market-fee settlement creates M-05 receipts; allow M-04 Create or Update (purchase desk). */
  if (req.method === "POST" && req.path === "/api/ioms/dues/pay-market-fee") {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (hasPermission(req.user, "M-04", "Create") || hasPermission(req.user, "M-04", "Update")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-04:Create or M-04:Update",
    });
    return;
  }
  /** Outstanding dues (M-02 Sr.6): read for traders or rent desk; rent counter payment matches OutstandingDues UI (M-03 Update). */
  if (req.method === "GET" && req.path === "/api/ioms/dues") {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (hasPermission(req.user, "M-02", "Read") || hasPermission(req.user, "M-03", "Read")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-02:Read or M-03:Read",
    });
    return;
  }
  if (req.method === "POST" && req.path === "/api/ioms/dues/pay-rent-invoice") {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (hasPermission(req.user, "M-03", "Update")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-03:Update",
    });
    return;
  }
  /** M-03: overdue + interest accrual job (same as daily cron); not plain POST Create. */
  if (req.method === "POST" && req.path === "/api/ioms/rent/run-arrears-interest") {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (
      hasPermission(req.user, "M-03", "Create") ||
      hasPermission(req.user, "M-03", "Update") ||
      hasPermission(req.user, "M-03", "Approve")
    ) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-03:Create, Update, or Approve",
    });
    return;
  }
  /** Unified entity picker on dues/ledger: allow rent module readers without full M-02 master access. */
  if (req.method === "GET" && req.path.startsWith("/api/ioms/unified-entities")) {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (hasPermission(req.user, "M-02", "Read") || hasPermission(req.user, "M-03", "Read")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-02:Read or M-03:Read",
    });
    return;
  }
  /** BM form file upload: DO may have Create on new apps or Update when editing drafts. */
  if (req.method === "POST" && /^\/api\/ioms\/traders\/licences\/[^/]+\/bm-form-document$/.test(req.path)) {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (hasPermission(req.user, "M-02", "Update") || hasPermission(req.user, "M-02", "Create")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-02:Create or M-02:Update",
    });
    return;
  }
  /** BM form file remove: same as upload (not a master Delete). */
  if (req.method === "DELETE" && /^\/api\/ioms\/traders\/licences\/[^/]+\/bm-form-document$/.test(req.path)) {
    if (!req.user) {
      sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
      return;
    }
    if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
    if (hasPermission(req.user, "M-02", "Update") || hasPermission(req.user, "M-02", "Create")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
      required: "M-02:Create or M-02:Update",
    });
    return;
  }
  const module = getModuleForPath(req.path);
  const matchedMenuKeys = req.user?.menuPermissionsActive ? getMenuKeysForApiPath(req.path) : [];
  if (!module && matchedMenuKeys.length === 0) return next();
  if (!req.user) {
    sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
    return;
  }
  if (req.user.roles.some((r) => r.tier === "ADMIN")) return next();
  // M-01 BR-EMP-06: DA assigns EMP-NNN via dedicated route (POST would otherwise require M-01:Create).
  if (
    req.method === "POST" &&
    /^\/api\/hr\/employees\/[^/]+\/approve-registration$/.test(req.path)
  ) {
    if (req.user.roles.some((r) => r.tier === "DA") || hasPermission(req.user, "M-01", "Approve")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", { required: "M-01:Approve or DA role" });
    return;
  }
  // M-10: app login provisioning is HR-scoped but governed by M-10 Create/Update (not plain M-01 POST/PUT).
  if (
    (req.method === "POST" || req.method === "PUT") &&
    /^\/api\/hr\/employees\/[^/]+\/login$/.test(req.path)
  ) {
    const action = req.method === "POST" ? "Create" : "Update";
    if (hasPermission(req.user, "M-10", action)) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", { required: `M-10:${action}` });
    return;
  }
  if (
    req.method === "GET" &&
    /^\/api\/hr\/employees\/[^/]+\/login-profile$/.test(req.path)
  ) {
    if (hasPermission(req.user, "M-10", "Read")) {
      return next();
    }
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", { required: "M-10:Read" });
    return;
  }
  const action = (
    (req.method === "POST" || req.method === "PUT" || req.method === "PATCH") &&
    /\/approve(\/|$)/i.test(req.path)
      ? "Approve"
      : (METHOD_TO_ACTION[req.method] ?? "Read")
  ) as MenuPermissionAction;

  // M-10 Menu-Link Level API Enforcement: when active and path maps to specific menu link(s),
  // require BOTH Menu Access AND the functional action permission on at least one matching menu link.
  // For GET requests only, also allow read-only cross-screen lookup dependencies when the user
  // holds Menu Access + Read on a dependent screen (e.g., M-03 Invoices reading /api/ioms/assets).
  if (req.user.menuPermissionsActive && matchedMenuKeys.length > 0) {
    const allowed =
      matchedMenuKeys.some((k) => hasMenuActionPermission(req.user, k, action)) ||
      (req.method === "GET" && hasDependentReadLookupAccess(req.user, req.path));
    if (!allowed) {
      sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
        required: `${matchedMenuKeys.join("|")}:${action}`,
        menuAccessRequired: true,
      });
      return;
    }
    next();
    return;
  }

  if (
    module &&
    !hasPermission(req.user, module, action) &&
    !(req.method === "GET" && hasDependentReadLookupAccess(req.user, req.path))
  ) {
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", { required: `${module}:${action}` });
    return;
  }
  next();
}

/** Use after requireAuthApi. For /api/admin/*, requires M-10 permission for the request method. ADMIN tier always allowed. */
export function requireAdminPermissionByMethod(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    sendApiError(res, 401, "AUTH_NOT_AUTHENTICATED", "Not authenticated");
    return;
  }
  // ADMIN tier: full access regardless of permission matrix
  if (req.user.roles.some((r) => r.tier === "ADMIN")) {
    return next();
  }
  const action = (METHOD_TO_ACTION[req.method] ?? "Read") as MenuPermissionAction;
  if (req.user.menuPermissionsActive) {
    const matchedMenuKeys = getMenuKeysForApiPath(req.path);
    if (matchedMenuKeys.length > 0) {
      const allowed = matchedMenuKeys.some((k) => hasMenuActionPermission(req.user, k, action));
      if (!allowed) {
        sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", {
          required: `${matchedMenuKeys.join("|")}:${action}`,
          menuAccessRequired: true,
        });
        return;
      }
      return next();
    }
  }
  if (!hasPermission(req.user, "M-10", action)) {
    sendApiError(res, 403, "AUTH_PERMISSION_DENIED", "Insufficient permissions", { required: `M-10:${action}` });
    return;
  }
  next();
}
