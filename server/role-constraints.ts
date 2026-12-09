/**
 * M-10: Role assignment validation.
 * A single employee may hold any combination of DO, DV, and DA roles so small locations
 * managed by 1–2 employees can operate without blocking role assignment.
 */
export async function assertRoleIdsNoDvDaConflict(
  _roleIds: string[],
): Promise<{ ok: true } | { ok: false; message: string }> {
  return { ok: true };
}
