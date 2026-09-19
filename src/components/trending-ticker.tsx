"use client";

import Link from "next/link";
import { Flame } from "lucide-react";

export interface TickerItem {
  slug: string;
  title: string;
}

interface TrendingTickerProps {
  items: TickerItem[];
}

/**
 * Real-time trending ticker — a seamless CSS marquee fixed under the header.
 *
 * Performance & a11y choices:
 *  - Pure CSS transform animation (compositor-only, no JS per frame).
 *  - List rendered twice inside a `w-max` track; -50% translate = one loop.
 *  - Pauses on hover/focus; fully disabled for `prefers-reduced-motion`
 *    (track becomes manually scrollable instead).
 *  - Fixed h-9 track → zero layout shift.
 *  - Duplicate half is `aria-hidden` so screen readers read each headline once.
 */
export function TrendingTicker({ items }: TrendingTickerProps) {
  if (items.length === 0) return null;

  // ~5s of scroll per headline, clamped so tiny/huge lists stay sane.
  const duration = `${Math.min(Math.max(items.length * 5, 20), 60)}s`;

  return (
    <div
      className="ticker relative flex h-9 items-center overflow-hidden border-t bg-muted/60"
      style={{ "--ticker-duration": duration } as React.CSSProperties}
      role="region"
      aria-label="Trending headlines"
    >
      {/* LIVE pill */}
      <div className="absolute inset-y-0 left-0 z-10 flex items-center gap-1.5 bg-primary px-3 text-xs font-bold tracking-wide text-primary-foreground">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary-foreground opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-primary-foreground" />
        </span>
        LIVE
      </div>

      {/* Fade on the right edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-background to-transparent"
      />

      <div className="ticker-track flex w-max items-center pl-20">
        {[0, 1].map((copy) => (
          <ul
            key={copy}
            className="flex items-center"
            aria-hidden={copy === 1 ? "true" : undefined}
          >
            {items.map((item) => (
              <li key={`${copy}-${item.slug}`} className="flex items-center">
                <Link
                  href={`/news/${item.slug}`}
                  tabIndex={copy === 1 ? -1 : 0}
                  className="flex items-center gap-1.5 px-4 py-1 text-sm text-muted-foreground transition-colors hover:text-primary"
                >
                  <Flame className="size-3.5 shrink-0 text-primary/70" aria-hidden="true" />
                  <span className="whitespace-nowrap">{item.title}</span>
                </Link>
                <span aria-hidden="true" className="text-border">
                  •
                </span>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}
