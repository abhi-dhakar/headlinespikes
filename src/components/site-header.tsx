import Link from "next/link";
import { Flame } from "lucide-react";

import { MobileNav } from "@/components/mobile-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { TrendingTicker } from "@/components/trending-ticker";
import { getCategories } from "@/server/categories";
import { getTrendingPosts } from "@/server/trending";

/**
 * Sticky masthead: logo + category nav + dark-mode toggle, with the live
 * trending ticker fixed directly beneath. One sticky container holds both
 * rows so they pin together.
 *
 * The nav bar is fully OPAQUE — solid `bg-background`, no translucency, no
 * backdrop blur — and lives in its own stacking layer (`relative z-20`)
 * above the ticker. That is what lets the ticker slide UP and hide
 * underneath the bar when the reader scrolls (see `TrendingTicker`).
 *
 * The masthead keeps a CONSTANT height: when the ticker tucks away, its
 * strip is simply vacated (the page content scrolling underneath shows
 * through). `pointer-events-none` on the header + `pointer-events-auto` on
 * the bar/ticker keep that vacated strip fully clickable.
 *
 * Server component — categories (tag: `categories`) and ticker headlines
 * (tag: `trending`, 60 s floor) come from the cached data layer, so the
 * header adds no client JS beyond the toggle/ticker/menu islands.
 */
export async function SiteHeader() {
  const [categories, trending] = await Promise.all([
    getCategories(),
    getTrendingPosts({ limit: 8 }),
  ]);

  return (
    <header className="pointer-events-none sticky top-0 z-50">
      {/* Opaque nav bar — also the layer the ticker tucks itself under. */}
      <div className="pointer-events-auto relative z-20 border-b bg-background">
        <div className="relative mx-auto max-w-6xl px-4">
          <div className="flex h-14 items-center justify-between gap-3">
            {/* Logo */}
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2"
              aria-label="HeadlineSpikes home"
            >
              <Flame className="size-6 text-primary" aria-hidden="true" />
              <span className="font-serif text-xl font-black tracking-tight">
                Headline<span className="text-primary">Spikes</span>
              </span>
            </Link>

            {/* Category nav (desktop) */}
            <nav aria-label="Categories" className="hidden md:block">
              <ul className="flex items-center gap-1 text-sm font-medium">
                {categories.map((category) => (
                  <li key={category.id}>
                    <Link
                      href={`/category/${category.slug}`}
                      className="rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                    >
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {/* Right cluster */}
            <div className="flex items-center gap-1">
              <Link
                href="/trending"
                className="mr-1 hidden items-center gap-1.5 rounded-md bg-primary/10 px-3 py-1.5 text-sm font-semibold text-primary ring-1 ring-primary/30 transition-colors hover:bg-primary hover:text-primary-foreground sm:inline-flex"
              >
                <Flame className="size-4" aria-hidden="true" />
                Trending
              </Link>
              <ThemeToggle />
              <MobileNav categories={categories} />
            </div>
          </div>
        </div>
      </div>

      {/* Real-time trending ticker, pinned below the nav row */}
      <TrendingTicker
        items={trending.map((post) => ({ slug: post.slug, title: post.title }))}
      />
    </header>
  );
}
