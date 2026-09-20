"use client";

import { ErrorPanel } from "@/components/error-panel";

/**
 * Error boundary for public routes. Because it sits inside `(site)`, the
 * masthead/footer stay mounted while the failing page is replaced.
 */
export default function SiteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <ErrorPanel error={error} reset={reset} />;
}
