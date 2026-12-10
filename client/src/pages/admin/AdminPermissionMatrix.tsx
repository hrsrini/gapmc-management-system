import { useState, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/context/AuthContext";
import { AlertCircle, Loader2, Grid3X3, Search, Eye, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_403_MESSAGE } from "@/lib/queryClient";
import {
  MODULE_DISPLAY_NAMES,
  type MenuLinkDefinition,
  type MenuLinkPermissionFlags,
} from "@shared/menu-links";

function moduleDisplay(moduleCode: string): string {
  const name = MODULE_DISPLAY_NAMES[moduleCode];
  return name ? `${moduleCode} (${name})` : moduleCode;
}

interface Role {
  id: string;
  name: string;
  tier: string;
}

interface RoleMenuPermissionRow extends MenuLinkPermissionFlags {
  roleId: string;
  menuKey: string;
  updatedAt?: string | null;
}

type PermissionFlagField = keyof MenuLinkPermissionFlags;

const PERMISSION_ROWS: { field: PermissionFlagField; label: string; isMenuAccess?: boolean }[] = [
  { field: "canMenuAccess", label: "Menu Access", isMenuAccess: true },
  { field: "canRead", label: "Read" },
  { field: "canCreate", label: "Create" },
  { field: "canUpdate", label: "Update" },
  { field: "canDelete", label: "Delete" },
  { field: "canApprove", label: "Approve" },
];

function cellKey(roleId: string, menuKey: string, field: PermissionFlagField) {
  return `${roleId}:${menuKey}:${field}`;
}

export default function AdminPermissionMatrix() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { can, user } = useAuth();
  const isAdminUser = Boolean(user?.isAdmin) || Boolean(user?.roles?.some((r) => r.tier === "ADMIN"));
  const canUpdate = isAdminUser || can("M-10", "Update");

  const [selectedModule, setSelectedModule] = useState<string>("ALL");
  const [selectedRoleId, setSelectedRoleId] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});

  const {
    data: menuLinks = [],
    isLoading: linksLoading,
    isError: linksError,
    error: linksErr,
  } = useQuery<MenuLinkDefinition[]>({
    queryKey: ["/api/admin/menu-links"],
  });

  const {
    data: roles = [],
    isLoading: rolesLoading,
    isError: rolesError,
    error: rolesErr,
  } = useQuery<Role[]>({
    queryKey: ["/api/admin/roles"],
  });

  const {
    data: roleMenuPerms = [],
    isLoading: rmpLoading,
    isError: rmpError,
    error: rmpErr,
  } = useQuery<RoleMenuPermissionRow[]>({
    queryKey: ["/api/admin/role-menu-permissions"],
  });

  const anyError = linksError || rolesError || rmpError;
  const errorObj = rmpErr ?? rolesErr ?? linksErr;
  const isAccessDenied =
    anyError &&
    errorObj instanceof Error &&
    (errorObj.message.includes("403") ||
      errorObj.message.includes("Access denied") ||
      errorObj.message.includes("Insufficient"));

  const permMap = useMemo(() => {
    const map = new Map<string, RoleMenuPermissionRow>();
    for (const row of roleMenuPerms) {
      map.set(`${row.roleId}:${row.menuKey}`, row);
    }
    return map;
  }, [roleMenuPerms]);

  const isChecked = useCallback(
    (roleId: string, menuKey: string, field: PermissionFlagField): boolean => {
      const key = cellKey(roleId, menuKey, field);
      if (key in optimistic) return optimistic[key];
      const row = permMap.get(`${roleId}:${menuKey}`);
      return Boolean(row?.[field]);
    },
    [permMap, optimistic],
  );

  const toggleMutation = useMutation({
    mutationFn: async ({
      roleId,
      menuKey,
      field,
      value,
    }: {
      roleId: string;
      menuKey: string;
      field: PermissionFlagField;
      value: boolean;
    }) => {
      const res = await fetch("/api/admin/role-menu-permissions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId, menuKey, [field]: value }),
        credentials: "include",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? res.statusText);
      }
      return res.json();
    },
    onMutate: ({ roleId, menuKey, field, value }) => {
      const key = cellKey(roleId, menuKey, field);
      setOptimistic((prev) => ({ ...prev, [key]: value }));
    },
    onSuccess: (_data, { roleId, menuKey, field }) => {
      const key = cellKey(roleId, menuKey, field);
      setOptimistic((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/role-menu-permissions"] });
    },
    onError: (e: Error, { roleId, menuKey, field }) => {
      const key = cellKey(roleId, menuKey, field);
      setOptimistic((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/role-menu-permissions"] });
      toast({ title: "Failed to update permission", description: e.message, variant: "destructive" });
    },
  });

  const updatingKey =
    toggleMutation.isPending && toggleMutation.variables
      ? cellKey(
          toggleMutation.variables.roleId,
          toggleMutation.variables.menuKey,
          toggleMutation.variables.field,
        )
      : null;

  const handleToggle = (roleId: string, menuKey: string, field: PermissionFlagField) => {
    if (!canUpdate) return;
    const checked = isChecked(roleId, menuKey, field);
    toggleMutation.mutate({ roleId, menuKey, field, value: !checked });
  };

  const modules = useMemo(() => {
    const set = new Set(menuLinks.map((m) => m.module));
    return Array.from(set).sort();
  }, [menuLinks]);

  const filteredLinks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuLinks.filter((link) => {
      if (selectedModule !== "ALL" && link.module !== selectedModule) return false;
      if (!q) return true;
      return (
        link.title.toLowerCase().includes(q) ||
        link.group.toLowerCase().includes(q) ||
        link.module.toLowerCase().includes(q) ||
        link.href.toLowerCase().includes(q)
      );
    });
  }, [menuLinks, selectedModule, searchQuery]);

  const visibleRoles = useMemo(() => {
    if (selectedRoleId === "ALL") return roles;
    return roles.filter((r) => r.id === selectedRoleId);
  }, [roles, selectedRoleId]);

  const loading = linksLoading || rolesLoading || rmpLoading;

  if (anyError) {
    return (
      <AppShell breadcrumbs={[{ label: "Admin", href: "/admin/locations" }, { label: "Permission matrix" }]}>
        <Card className={isAccessDenied ? "bg-amber-500/10 border-amber-500/30" : "bg-destructive/10 border-destructive/20"}>
          <CardContent className="p-6 flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0 text-destructive" />
              <span className={isAccessDenied ? "text-amber-700 dark:text-amber-400" : "text-destructive"}>
                {isAccessDenied
                  ? ADMIN_403_MESSAGE
                  : errorObj instanceof Error
                    ? errorObj.message
                    : "Failed to load permission data."}
              </span>
            </div>
            {isAccessDenied && (
              <p className="text-sm text-muted-foreground">
                Log out and sign in as an Administrator to access this section.
              </p>
            )}
          </CardContent>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell breadcrumbs={[{ label: "Admin", href: "/admin/locations" }, { label: "Permission matrix" }]}>
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Grid3X3 className="h-5 w-5" />
                Permission matrix (M-10)
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Individual Menu Link Access and Functional Action Permissions (Create, Read, Update, Delete, Approve) per role.
                Both controls are independently configurable.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="outline" className="gap-1">
                <Eye className="h-3 w-3" /> Menu Access = Visibility &amp; URL Access
              </Badge>
              <Badge variant="outline" className="gap-1">
                <ShieldCheck className="h-3 w-3" /> Actions = Operations inside Screen
              </Badge>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <div className="w-full sm:w-64">
              <Select value={selectedModule} onValueChange={setSelectedModule}>
                <SelectTrigger>
                  <SelectValue placeholder="Filter by module" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Modules ({menuLinks.length} links)</SelectItem>
                  {modules.map((mod) => (
                    <SelectItem key={mod} value={mod}>
                      {moduleDisplay(mod)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full sm:w-64">
              <Select value={selectedRoleId} onValueChange={setSelectedRoleId}>
                <SelectTrigger>
                  <SelectValue placeholder="Filter by role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Roles ({roles.length})</SelectItem>
                  {roles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name} ({r.tier})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search menu link, group, or path..."
                className="pl-9"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {loading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="overflow-x-auto border rounded-md">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="min-w-[160px]">Module</TableHead>
                    <TableHead className="min-w-[200px]">Menu Link</TableHead>
                    <TableHead className="min-w-[130px]">Permission Type</TableHead>
                    {visibleRoles.map((r) => (
                      <TableHead key={r.id} className="text-center min-w-[100px]" title={`${r.name} (${r.tier})`}>
                        <div className="flex flex-col items-center gap-0.5 py-1">
                          <span className="text-xs font-semibold leading-tight max-w-[110px] truncate">
                            {r.name}
                          </span>
                          <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                            {r.tier}
                          </Badge>
                        </div>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLinks.map((link) =>
                    PERMISSION_ROWS.map((permRow, idx) => (
                      <TableRow
                        key={`${link.key}:${permRow.field}`}
                        className={cn(
                          permRow.isMenuAccess && "bg-primary/[0.04] border-t-2 border-t-border",
                        )}
                      >
                        {idx === 0 ? (
                          <>
                            <TableCell
                              rowSpan={PERMISSION_ROWS.length}
                              className="font-medium align-top whitespace-nowrap border-r bg-background"
                            >
                              {moduleDisplay(link.module)}
                            </TableCell>
                            <TableCell
                              rowSpan={PERMISSION_ROWS.length}
                              className="align-top border-r bg-background"
                            >
                              <div className="font-medium text-sm">{link.title}</div>
                              <div className="text-xs text-muted-foreground">{link.group}</div>
                              <div className="text-[11px] text-muted-foreground/80 font-mono mt-0.5">
                                {link.href}
                              </div>
                            </TableCell>
                          </>
                        ) : null}
                        <TableCell className="whitespace-nowrap py-2">
                          {permRow.isMenuAccess ? (
                            <Badge variant="default" className="text-xs font-medium">
                              {permRow.label}
                            </Badge>
                          ) : (
                            <span className="text-sm text-muted-foreground pl-1">{permRow.label}</span>
                          )}
                        </TableCell>
                        {visibleRoles.map((r) => {
                          const isAdminRole = r.tier === "ADMIN";
                          const checked = isAdminRole ? true : isChecked(r.id, link.key, permRow.field);
                          const key = cellKey(r.id, link.key, permRow.field);
                          const isUpdating = updatingKey === key;
                          return (
                            <TableCell key={r.id} className="text-center p-1.5 align-middle">
                              <div className="flex items-center justify-center gap-1 min-h-[1.75rem]">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={isAdminRole || isUpdating || !canUpdate}
                                  onChange={() => handleToggle(r.id, link.key, permRow.field)}
                                  onClick={(e) => e.stopPropagation()}
                                  className={cn(
                                    "h-4 w-4 rounded border border-primary cursor-pointer",
                                    "focus:ring-2 focus:ring-ring focus:ring-offset-2",
                                    "disabled:cursor-not-allowed disabled:opacity-50",
                                    "accent-primary",
                                  )}
                                  aria-label={`${link.title} ${permRow.label} for ${r.name}`}
                                />
                                {isUpdating && (
                                  <Loader2 className="h-3 w-3 animate-spin text-muted-foreground shrink-0" />
                                )}
                              </div>
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    )),
                  )}
                </TableBody>
              </Table>
            </div>
          )}
          {!loading && filteredLinks.length === 0 && (
            <p className="text-sm text-muted-foreground py-6 text-center">
              No menu links match the current filter.
            </p>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
