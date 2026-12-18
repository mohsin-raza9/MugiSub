import type { Role } from "@prisma/client";

export type AdminScope = "catalogue" | "users";

export const catalogueRoles: readonly Role[] = ["Developer", "SuperAdmin"];
const userManagementRole: Role = "SuperAdmin";

export function canAccessAdmin(role: string | null | undefined, scope: AdminScope = "catalogue") {
  return scope === "users"
    ? role === userManagementRole
    : catalogueRoles.some((allowedRole) => allowedRole === role);
}
