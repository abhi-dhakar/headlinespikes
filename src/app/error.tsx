"use client";

import { ErrorPanel } from "@/components/error-panel";

/**
 * Root error boundary — catches render errors outside the `(site)` group
 * (admin panel, API-backed segments) and any error the `(site)` boundary
 * does not.
 *
 * It renders with the minimal root layout only (no masthead/footer), which is
 * exactly what we want inside `/admin/**`: a bare, self-contained panel.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-16">
      <ErrorPanel error={error} reset={reset} />
    </div>
  );
}
