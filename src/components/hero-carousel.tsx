"use client";

import * as React from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";

import { HeroStory } from "@/components/hero-story";
import { cn } from "@/lib/utils";
import type { PostCardDTO } from "@/types";

/**
 * Homepage hero carousel — auto-advancing slides of the stories an editor
 * picked in the admin panel (admin → Hero Stories).
 *
 * Behaviour
 *  - Auto-advances every `interval` ms, looping back to the first slide.
 *  - Pauses on hover / keyboard focus, on tab blur (`document.hidden`) and
 *    when the visitor presses the pause button (WCAG 2.2.2).
 *  - Never auto-advances for users who prefer reduced motion, or when there
 *    is a single slide.
 *  - Left/right arrow buttons + dot indicators + ← → Home End keyboard
 *    navigation.
 *
 * Accessibility
 *  - `role="region"` + `aria-roledescription="carousel"`.
 *  - Off-screen slides are `aria-hidden` and `inert`, so screen readers and
 *    the tab order only ever see the active story.
 *  - Slide changes are announced through a polite live region.
 */

interface HeroCarouselProps {
  posts: PostCardDTO[];
  /** Auto-advance delay in ms. */
  interval?: number;
  className?: string;
}

/** `prefers-reduced-motion` as reactive state (SSR-safe: starts `false`). */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(false);

  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

/** True while the browser tab is in the background. */
function useDocumentHidden(): boolean {
  const [hidden, setHidden] = React.useState(false);

  React.useEffect(() => {
    const onChange = () => setHidden(document.hidden);
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  return hidden;
}

export function HeroCarousel({
  posts,
  interval = 6000,
  className,
}: HeroCarouselProps) {
  const count = posts.length;
  const [index, setIndex] = React.useState(0);
  const [pausedByUser, setPausedByUser] = React.useState(false);
  const [interacting, setInteracting] = React.useState(false);

  const reducedMotion = usePrefersReducedMotion();
  const hidden = useDocumentHidden();

  const multi = count > 1;
  const autoPlaying = multi && !pausedByUser && !interacting && !hidden && !reducedMotion;

  // Keep the index in range when the curated set shrinks (story unpublished).
  React.useEffect(() => {
    setIndex((current) => (current > count - 1 ? 0 : current));
  }, [count]);

  const goTo = React.useCallback(
    (next: number) => {
      if (count === 0) return;
      setIndex(((next % count) + count) % count);
    },
    [count],
  );

  const next = React.useCallback(() => goTo(index + 1), [goTo, index]);
  const prev = React.useCallback(() => goTo(index - 1), [goTo, index]);

  // ── Auto-advance ────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!autoPlaying) return;
    const timer = window.setTimeout(next, interval);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, interval, next, index]);

  if (count === 0) return null;

  const active = posts[index]!;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div
        className="group relative overflow-hidden rounded-2xl border bg-card"
        role="region"
        aria-roledescription="carousel"
        aria-label="Featured stories"
        tabIndex={multi ? 0 : undefined}
        onMouseEnter={() => setInteracting(true)}
        onMouseLeave={() => setInteracting(false)}
        onFocus={() => setInteracting(true)}
        onBlur={() => setInteracting(false)}
        onKeyDown={(event) => {
          if (!multi) return;
          if (event.key === "ArrowRight") {
            event.preventDefault();
            next();
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            prev();
          } else if (event.key === "Home") {
            event.preventDefault();
            goTo(0);
          } else if (event.key === "End") {
            event.preventDefault();
            goTo(count - 1);
          }
        }}
      >
        {/* ── Slides ───────────────────────────────────────────────────── */}
        <div
          className="flex transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `translate3d(-${index * 100}%, 0, 0)` }}
        >
          {posts.map((post, slide) => {
            const isActive = slide === index;
            return (
              <div
                key={post.slug}
                className="w-full shrink-0"
                role="group"
                aria-roledescription="slide"
                aria-label={`${slide + 1} of ${count}`}
                aria-hidden={!isActive}
                inert={!isActive}
              >
                <HeroStory
                  post={post}
                  priority={slide === 0}
                  slideIndex={slide + 1}
                  slideCount={count}
                />
              </div>
            );
          })}
        </div>

        {/* ── Prev / next arrows ───────────────────────────────────────── */}
        {multi ? (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="Previous story"
              className="absolute top-1/2 left-3 z-10 -translate-y-1/2 rounded-full border border-white/25 bg-black/45 p-2 text-white shadow-lg backdrop-blur-sm transition hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Next story"
              className="absolute top-1/2 right-3 z-10 -translate-y-1/2 rounded-full border border-white/25 bg-black/45 p-2 text-white shadow-lg backdrop-blur-sm transition hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:outline-none"
            >
              <ChevronRight className="size-5" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      {/* ── Controls: dots + play/pause ─────────────────────────────────── */}
      {multi ? (
        <div className="flex items-center gap-3">
          <div className="flex flex-1 items-center gap-1.5">
            {posts.map((post, slide) => (
              <button
                key={post.slug}
                type="button"
                onClick={() => goTo(slide)}
                aria-label={`Go to slide ${slide + 1}: ${post.title}`}
                aria-current={slide === index}
                className={cn(
                  "h-1.5 rounded-full transition-all focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                  slide === index ? "w-8 bg-primary" : "w-4 bg-border hover:bg-muted-foreground/50",
                )}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPausedByUser((value) => !value)}
            aria-label={pausedByUser ? "Resume automatic slide rotation" : "Pause automatic slide rotation"}
            className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {pausedByUser ? (
              <Play className="size-3.5" aria-hidden="true" />
            ) : (
              <Pause className="size-3.5" aria-hidden="true" />
            )}
            {pausedByUser ? "Autoplay off" : "Autoplay on"}
          </button>
        </div>
      ) : null}

      {/* Auto-advance progress (hidden for reduced-motion users: no rotation) */}
      {multi && !reducedMotion ? (
        <div className="h-0.5 w-full overflow-hidden rounded-full bg-border">
          <div
            key={`${index}-${pausedByUser ? "paused" : "running"}`}
            className="h-full origin-left bg-primary/70"
            style={{
              animation: `hero-progress ${interval}ms linear forwards`,
              animationPlayState: autoPlaying ? "running" : "paused",
            }}
          />
        </div>
      ) : null}

      {/* Polite announcement of the visible slide (screen readers only). */}
      <p aria-live="polite" className="sr-only">
        Slide {index + 1} of {count}: {active.title}
      </p>
    </div>
  );
}
