"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

/**
 * Root error boundary — catches render errors from any route below it.
 * `digest` correlates with the server log entry for debugging.
 */
export default function GlobalError({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    // Wire up Sentry / logging here in production.
    console.error("[error-boundary]", error.digest, error.message);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
      <p className="font-serif text-7xl font-black text-destructive/30">500</p>
      <h1 className="font-serif text-3xl font-bold">Something broke</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        We could not load this page. Our engineers have been notified
        {error.digest ? ` (ref: ${error.digest})` : ""}.
      </p>
      <div className="flex gap-3">
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
