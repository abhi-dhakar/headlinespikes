import * as React from "react";
import { redirect } from "next/navigation";
import { Flame, KeyRound, ShieldAlert } from "lucide-react";

import { auth, signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * /admin/login — OAuth 2.0 (Sign in with Google) + optional dev credentials.
 *
 * The Google button renders only when AUTH_GOOGLE_ID/SECRET are configured;
 * the dev form only when AUTH_DEV_LOGIN=true (never enable in production).
 */
export const dynamic = "force-dynamic";

const googleEnabled = Boolean(
  process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET,
);
const devLoginEnabled =
  process.env.AUTH_DEV_LOGIN === "true" &&
  Boolean(process.env.AUTH_DEV_PASSWORD);

interface LoginPageProps {
  searchParams: Promise<{ error?: string }>;
}

export default async function AdminLoginPage({ searchParams }: LoginPageProps) {
  const session = await auth();
  if (session?.user) redirect("/admin");

  const { error } = await searchParams;

  async function googleSignIn(): Promise<void> {
    "use server";
    await signIn("google", { redirectTo: "/admin" });
  }

  async function devSignIn(formData: FormData): Promise<void> {
    "use server";
    try {
      await signIn("credentials", {
        email: String(formData.get("email") ?? ""),
        password: String(formData.get("password") ?? ""),
        redirectTo: "/admin",
      });
    } catch (signInError) {
      // Let Next's redirect (success path) propagate; anything else → error UI.
      const digest = (signInError as { digest?: string } | null)?.digest ?? "";
      if (digest.startsWith("NEXT_REDIRECT")) throw signInError;
      redirect("/admin/login?error=credentials");
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/40 p-4">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <main className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary/10 ring-1 ring-primary/30">
            <Flame className="size-6 text-primary" aria-hidden="true" />
          </span>
          <h1 className="font-serif text-2xl font-black">
            Headline<span className="text-primary">Spikes</span> Admin
          </h1>
          <p className="text-sm text-muted-foreground">
            Sign in to manage stories, the trending queue and settings.
          </p>
        </div>

        <div className="rounded-xl border bg-card p-6 shadow-sm">
          {error && (
            <p
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm font-medium text-destructive"
            >
              <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              Sign-in failed. Check your credentials and try again.
            </p>
          )}

          {googleEnabled ? (
            <form action={googleSignIn}>
              <Button type="submit" variant="outline" className="w-full gap-2" size="lg">
                <GoogleGlyph />
                Sign in with Google
              </Button>
            </form>
          ) : (
            <p className="rounded-lg border border-dashed p-3 text-center text-xs text-muted-foreground">
              Google OAuth is not configured on this server
              <br />
              (<code>AUTH_GOOGLE_ID</code> / <code>AUTH_GOOGLE_SECRET</code>).
            </p>
          )}

          {devLoginEnabled && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground" aria-hidden="true">
                <span className="h-px flex-1 bg-border" />
                or
                <span className="h-px flex-1 bg-border" />
              </div>

              <form action={devSignIn} className="flex flex-col gap-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  DEV LOGIN (disabled in production)
                </p>
                <div className="grid gap-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    required
                    autoComplete="username"
                    defaultValue="admin@headlinespikes.com"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                    placeholder="AUTH_DEV_PASSWORD"
                  />
                </div>
                <Button type="submit" size="lg" className="mt-1">
                  Sign in
                </Button>
                <p className="text-center text-[11px] text-muted-foreground">
                  Seeded accounts: <code>admin@headlinespikes.com</code> (ADMIN) ·{" "}
                  <code>editor@headlinespikes.com</code> (EDITOR)
                </p>
              </form>
            </>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-muted-foreground">
          <a href="/" className="underline-offset-4 hover:underline">
            ← Back to HeadlineSpikes.com
          </a>
        </p>
      </main>
    </div>
  );
}

/** Google "G" glyph (official brand path). */
function GoogleGlyph() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 12 1 11 11 0 0 0 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
      />
    </svg>
  );
}
