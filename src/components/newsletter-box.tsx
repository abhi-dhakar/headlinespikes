"use client";

import * as React from "react";
import { CheckCircle2, Loader2, Mail, TriangleAlert } from "lucide-react";

import { Input } from "@/components/ui/input";

type Status =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "success"; message: string }
  | { state: "error"; message: string };

/**
 * Newsletter subscription box → `POST /api/newsletter`.
 * Inline validation feedback, loading state, and idempotent success
 * (already-subscribed emails get a friendly confirmation, not an error).
 */
export function NewsletterBox() {
  const [status, setStatus] = React.useState<Status>({ state: "idle" });

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = new FormData(form).get("email");

    if (typeof email !== "string" || email.trim().length === 0) {
      setStatus({ state: "error", message: "Please enter your email address." });
      return;
    }

    setStatus({ state: "loading" });
    try {
      const response = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const body: unknown = await response.json();

      if (!response.ok || typeof body !== "object" || body === null || !("ok" in body) || !body.ok) {
        const message =
          typeof body === "object" && body !== null && "error" in body
            ? String((body as { error?: { message?: unknown } }).error?.message ?? "Something went wrong.")
            : "Something went wrong.";
        setStatus({ state: "error", message });
        return;
      }

      const already = (body as { alreadySubscribed?: boolean }).alreadySubscribed === true;
      setStatus({
        state: "success",
        message: already
          ? "You're already on the list — see you in your inbox!"
          : "You're in! The Spikes Daily lands at 7 AM IST.",
      });
      form.reset();
    } catch {
      setStatus({ state: "error", message: "Network error — please try again." });
    }
  }

  return (
    <section
      aria-labelledby="newsletter-heading"
      className="rounded-xl border bg-gradient-to-b from-primary/5 to-transparent p-5"
    >
      <div className="mb-1 flex items-center gap-2">
        <Mail className="size-4 text-primary" aria-hidden="true" />
        <h2 id="newsletter-heading" className="font-serif text-lg font-bold">
          The Spikes Daily
        </h2>
      </div>
      <p className="mb-4 text-sm text-muted-foreground">
        The 5 biggest stories of the day, in your inbox every morning. No spam,
        unsubscribe anytime.
      </p>

      {status.state === "success" ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-lg bg-primary/10 p-3 text-sm font-medium text-primary"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {status.message}
        </p>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-2">
          <div className="flex gap-2">
            <Input
              type="email"
              name="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              aria-label="Email address"
              aria-invalid={status.state === "error"}
              disabled={status.state === "loading"}
              className="h-10 flex-1"
            />
            <button
              type="submit"
              disabled={status.state === "loading"}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {status.state === "loading" && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              Subscribe
            </button>
          </div>
          {status.state === "error" && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-sm font-medium text-destructive"
            >
              <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
              {status.message}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
