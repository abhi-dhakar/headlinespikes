export type StaffRole = "ADMIN" | "EDITOR";

/** Shared authorization predicate for server actions, API routes and tests. */
export function isStaffRole(role: unknown): role is StaffRole {
  return role === "ADMIN" || role === "EDITOR";
}
