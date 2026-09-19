import { AdminShell } from "@/components/admin/admin-shell";
import { requireUser } from "@/lib/auth-guards";

/**
 * Panel layout — every page under /admin (except /admin/login) renders
 * inside the sidebar+header shell. `requireUser` re-checks the session at
 * render time (defence in depth behind the middleware).
 *
 * Dynamic by default: admin pages must never be statically cached — they
 * contain per-user data and fresh metrics.
 */
export const dynamic = "force-dynamic";

export default async function PanelLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();

  return <AdminShell user={user}>{children}</AdminShell>;
}
