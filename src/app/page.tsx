import { HeroStory } from "@/components/hero-story";
import { NewsletterBox } from "@/components/newsletter-box";
import { PostCard } from "@/components/post-card";
import { SearchBox } from "@/components/search-box";
import { TopSpikesList } from "@/components/top-spikes-list";
import { getLatestPosts } from "@/server/posts";
import { getTrendingPosts } from "@/server/trending";

/**
 * Homepage — hero + breaking grid + sticky sidebar.
 *
 * ISR: statically rendered; data via `unstable_cache` (`posts`, `trending`
 * tags) with a 300 s floor and instant on-demand purges from
 * `POST /api/revalidate` and the view-counter endpoint.
 */
export const revalidate = 300; // mirrors REVALIDATE_INTERVALS.posts (segment config must be literal)

export default async function HomePage() {
  const [latest, trending] = await Promise.all([
    getLatestPosts(13),
    getTrendingPosts({ limit: 5 }),
  ]);

  // Hero = #1 trending story, falling back to the newest article.
  const hero = trending[0] ?? latest[0];
  const breaking = latest.filter((post) => post.slug !== hero?.slug).slice(0, 8);

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* ── Main column ─────────────────────────────────────────────── */}
      <div className="flex min-w-0 flex-col gap-10">
        {hero ? (
          <section aria-labelledby="hero-heading">
            <h2 id="hero-heading" className="sr-only">
              Featured story
            </h2>
            <HeroStory post={hero} />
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
            <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
              No articles yet. Seed the database with `npm run db:seed`.
            </p>
          )}
        </section>
      </div>

      {/* ── Sidebar: Top Spikes + Search + Newsletter ───────────────── */}
      <aside
        aria-label="Sidebar"
        className="flex flex-col gap-6 lg:sticky lg:top-28"
      >
        <TopSpikesList posts={trending} />
        <SearchBox />
        <NewsletterBox />
      </aside>
    </div>
  );
}
