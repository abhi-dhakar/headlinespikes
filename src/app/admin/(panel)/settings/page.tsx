import { CheckCircle2, Settings as SettingsIcon, ShieldCheck, Users, XCircle } from "lucide-react";

import { requireAdmin } from "@/lib/auth-guards";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getAdminUsers } from "@/server/admin";

export const metadata = { title: "Settings" };

/** ADMIN-only: integration health + team management. */
export default async function SettingsPage() {
  await requireAdmin(); // redirects non-admins to /admin

  const users = await getAdminUsers();

  const integrations = [
    {
      name: "Google OAuth",
      description: "Sign in with Google for staff accounts",
      configured: Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET),
    },
    {
      name: "Dev credentials login",
      description: "Password fallback for local development",
      configured:
        process.env.AUTH_DEV_LOGIN === "true" && Boolean(process.env.AUTH_DEV_PASSWORD),
    },
    {
      name: "Cloudinary",
      description: "Signed direct uploads for featured images",
      configured: Boolean(
        process.env.CLOUDINARY_CLOUD_NAME &&
          process.env.CLOUDINARY_API_KEY &&
          process.env.CLOUDINARY_API_SECRET,
      ),
    },
    {
      name: "AI writer (Gemini)",
      description: "One-click auto-generation of queued drafts",
      configured: Boolean(process.env.GEMINI_API_KEY),
    },
    {
      name: "Revalidation webhook",
      description: "Bearer-token ISR purge endpoint for external callers",
      configured: Boolean(process.env.REVALIDATE_SECRET),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
          <SettingsIcon className="size-6 text-primary" aria-hidden="true" />
          Settings
        </h1>
        <p className="text-sm text-muted-foreground">
          Integration status and newsroom team — administrators only.
        </p>
      </header>

      <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold">
          <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
          Integrations
        </h2>
        <ul className="flex flex-col gap-3">
          {integrations.map((integration) => (
            <li key={integration.name} className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">{integration.name}</p>
                <p className="text-xs text-muted-foreground">{integration.description}</p>
              </div>
              {integration.configured ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="size-3.5" aria-hidden="true" />
                  Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                  <XCircle className="size-3.5" aria-hidden="true" />
                  Not set
                </span>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-muted-foreground">
          Environment variables are read server-side only. Add them to{" "}
          <code className="rounded bg-muted px-1 py-0.5">.env</code> and restart the app.
        </p>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-bold">
            <Users className="size-4 text-primary" aria-hidden="true" />
            Team ({users.length})
          </h2>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Sign-in</TableHead>
              <TableHead>Session expires</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar className="size-8">
                      <AvatarFallback className="text-xs">
                        {(user.name ?? user.email ?? "?")
                          .split(" ")
                          .map((part) => part[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-sm font-medium">{user.name ?? "Unnamed"}</p>
                      <p className="text-xs text-muted-foreground">{user.email}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={user.role === "ADMIN" ? "default" : "secondary"}>
                    {user.role}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {user.providers.join(", ") || "credentials"}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  {user.lastSignIn
                    ? new Date(user.lastSignIn).toLocaleString(undefined, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })
                    : "never"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <Separator />
      <p className="text-xs text-muted-foreground">
        Roles: <strong>ADMIN</strong> — full control including categories, settings and
        deletions. <strong>EDITOR</strong> — creates, edits, publishes and triages the
        trending queue.
      </p>
    </div>
  );
}
