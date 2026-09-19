"use client";

import { useEffect, useRef } from "react";

interface ViewTrackerProps {
  slug: string;
}

/**
 * Client-side view counter for ISR-cached article pages.
 *
 * Article pages are fully static, so the view increment cannot happen during
 * render. Instead this component fires a single `sendBeacon` POST (falling
 * back to `fetch keepalive`) to `/api/posts/[slug]/view`, which bumps
 * `viewCount` in Postgres and revalidates the `trending` cache tag.
 *
 * Strict-mode double invocations and accidental re-renders are guarded with a
 * ref; the API route additionally rate-limits per IP+slug.
 */
export function ViewTracker({ slug }: ViewTrackerProps) {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;

    const url = `/api/posts/${encodeURIComponent(slug)}/view`;

    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([], { type: "application/json" }));
        return;
      }
    } catch {
      // fall through to fetch
    }

    void fetch(url, { method: "POST", keepalive: true }).catch(() => {
      // Non-critical: silently drop if the beacon fails.
    });
  }, [slug]);

  return null;
}
