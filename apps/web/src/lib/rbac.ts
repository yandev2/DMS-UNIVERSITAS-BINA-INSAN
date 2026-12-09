export interface RbacUserLike {
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
}

export function isSuperAdminUser(user: RbacUserLike | null | undefined): boolean {
  return Boolean(user?.roles.includes('super_admin'));
}

export function hasClientPermission(
  user: RbacUserLike | null | undefined,
  permission: string,
): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  return user.permissions.includes(permission);
}

export function hasAnyClientPermission(
  user: RbacUserLike | null | undefined,
  permissions: readonly string[],
): boolean {
  if (!user) return false;
  if (isSuperAdminUser(user)) return true;
  return permissions.some((p) => user.permissions.includes(p));
}
