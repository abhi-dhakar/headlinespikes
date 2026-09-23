"use client";

import Link from "next/link";
import { Flame } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

export interface TickerItem {
  slug: string;
  title: string;
}

interface TrendingTickerProps {
  items: TickerItem[];
}

/**
 * Real-time trending ticker — a seamless CSS marquee pinned under the header.
 *
 * Scroll behaviour: as the page scrolls DOWN, the ticker slides UP behind the
 * opaque header bar (`-translate-y-9`, purely compositor-driven). When the
 * reader scrolls back UP, it slides down into place below the header again.
 * Near the very top of the page it always shows.
 *
 * The tuck is transform-only on purpose: the sticky masthead keeps a constant
 * height, so no content reflows while reading and the browser's scroll
 * anchoring can never feed back into the scroll direction (which a
 * height/margin animation would).
 *
 * Performance & a11y choices:
 *  - Pure CSS transform animation (compositor-only, no JS per frame).
 *  - List rendered twice inside a `w-max` track; -50% translate = one loop.
 *  - Pauses on hover/focus; fully disabled for `prefers-reduced-motion`
 *    (track becomes manually scrollable instead).
 *  - Fixed h-9 track → zero layout shift; the tuck animates `transform`
 *    only (no transition under reduced motion).
 *  - Duplicate half is `aria-hidden` so screen readers read each headline
 *    once; while tucked away the whole bar goes `inert`, so it never leaves
 *    hidden focus targets behind the header.
 */
export function TrendingTicker({ items }: TrendingTickerProps) {
  // `tucked` = slid up under the header. Starts (and SSR-renders) visible.
  const [tucked, setTucked] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    if (items.length === 0) return;

    // Dead zone so sub-pixel/trackpad jitter doesn't flap the bar.
    const DELTA_THRESHOLD = 4;
    // Within this distance of the top the ticker always sits below the header.
    const TOP_THRESHOLD = 8;

    lastScrollY.current = window.scrollY;

    // Restored/refreshed mid-page? Start tucked — matches the reading state.
    if (window.scrollY > TOP_THRESHOLD) setTucked(true);

    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastScrollY.current;
      lastScrollY.current = y;

      if (y <= TOP_THRESHOLD) {
        setTucked(false); // at the top of the page → show
      } else if (delta > DELTA_THRESHOLD) {
        setTucked(true); // page scrolled down → tuck under the header
      } else if (delta < -DELTA_THRESHOLD) {
        setTucked(false); // page scrolled back up → drop back down
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [items.length]);

  if (items.length === 0) return null;

  // ~5s of scroll per headline, clamped so tiny/huge lists stay sane.
  const duration = `${Math.min(Math.max(items.length * 5, 40), 180)}s`;

  return (
    <div
      inert={tucked}
      className={cn(
        "ticker relative flex h-9 items-center overflow-hidden border-b bg-muted",
        "pointer-events-auto transition-transform duration-300 ease-in-out motion-reduce:transition-none",
        tucked ? "-translate-y-9" : "translate-y-0",
      )}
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
        className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-muted to-transparent"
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
