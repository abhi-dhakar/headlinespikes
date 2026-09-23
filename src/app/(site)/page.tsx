import { EmptyFeedHint } from "@/components/empty-feed-hint";
import { HeroCarousel } from "@/components/hero-carousel";
import { NewsletterBox } from "@/components/newsletter-box";
import { PostCard } from "@/components/post-card";
import { SearchBox } from "@/components/search-box";
import { TopSpikesList } from "@/components/top-spikes-list";
import { getHeroStories, getLatestPosts } from "@/server/posts";
import { getTrendingPosts } from "@/server/trending";

/**
 * Homepage — hero + breaking grid + sticky sidebar.
 *
 * ISR: statically rendered; data via `cachedData()` (`posts`, `trending`
 * tags) with a 300 s floor and instant on-demand purges from
 * `POST /api/revalidate` and the view-counter endpoint. In development the
 * cache is bypassed so a freshly seeded database shows up immediately.
 */
export const revalidate = 300; // mirrors REVALIDATE_INTERVALS.posts (segment config must be literal)

export default async function HomePage() {
  const [latest, trending, heroStories] = await Promise.all([
    getLatestPosts(17),
    getTrendingPosts({ limit: 5 }),
    getHeroStories(5),
  ]);

  // Hero carousel = the stories an editor switched on in admin → Hero Stories
  // (falls back to the top trending stories when nothing is curated yet).
  const heroSlugs = new Set(heroStories.map((post) => post.slug));
  const breaking = latest.filter((post) => !heroSlugs.has(post.slug)).slice(0, 8);

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* ── Main column ─────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-col gap-10">
        {heroStories.length > 0 ? (
          <section aria-labelledby="hero-heading">
            <h2 id="hero-heading" className="sr-only">
              Featured stories
            </h2>
            <HeroCarousel posts={heroStories} />
          </section>
        ) : null}

        <section aria-labelledby="breaking-heading">
          <div className="mb-5 flex items-center gap-3">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-primary" />
            <h2 id="breaking-heading" className="font-serif text-2xl font-black">
              Breaking Stories
            </h2>
            <span className="h-px flex-1 bg-border" aria-hidden="true" />
          </div>

          {breaking.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2">
              {breaking.map((post) => (
                <PostCard key={post.slug} post={post} />
              ))}
            </div>
          ) : (
            <EmptyFeedHint />
          )}
        </section>
      </div>

      {/* ── Sidebar: Top Spikes + Search + Newsletter ───────────────── */}
      <aside
        aria-label="Sidebar"
        className="flex flex-col gap-6 lg:sticky lg:top-28"
      >
         <SearchBox />
        <TopSpikesList posts={trending} />
       
        <NewsletterBox />
      </aside>
    </div>
  );
}
