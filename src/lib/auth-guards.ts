import { redirect } from "next/navigation";

import { getCurrentUser, type AdminUser } from "@/auth";
import { isStaffRole } from "@/lib/roles";

export { isStaffRole } from "@/lib/roles";

/**
 * Server-side RBAC guards for admin pages and server actions.
 * Middleware provides the first gate; these enforce it again at the
 * data-mutation layer (defence in depth — actions are callable directly).
 */

export async function requireUser(): Promise<AdminUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/admin/login");
  return user;
}

/** ADMIN or EDITOR — content creation/approval. */
export async function requireStaff(): Promise<AdminUser> {
  const user = await requireUser();
  if (!isStaffRole(user.role)) redirect("/admin/login");
  return user;
}

/** API-safe RBAC check — unlike page guards it never redirects to HTML. */
export async function getStaffApiUser(): Promise<AdminUser | null> {
  const user = await getCurrentUser();
  return user && isStaffRole(user.role) ? user : null;
}

/** ADMIN only — settings and destructive platform operations. */
export async function requireAdmin(): Promise<AdminUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") redirect("/admin");
  return user;
}
