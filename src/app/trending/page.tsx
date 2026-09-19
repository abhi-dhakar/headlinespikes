import type { Metadata } from "next";

import { PostCard } from "@/components/post-card";
import { absoluteUrl } from "@/lib/site";
import { getTrendingPosts } from "@/server/trending";

/**
 * Full-page trending board. Revalidates every 60 s (time-based) and
 * instantly whenever the view-counter endpoint purges the `trending` tag.
 */
// Time-based ISR floor; mirrors REVALIDATE_INTERVALS.trending (segment config must be a literal).
export const revalidate = 60;

export const metadata: Metadata = {
  title: "Trending Now",
  description:
    "The most-read stories on HeadlineSpikes right now, ranked by views and freshness.",
  alternates: { canonical: absoluteUrl("/trending") },
};

export default async function TrendingPage() {
  const posts = await getTrendingPosts({ limit: 10 });

  return (
    <section aria-labelledby="trending-page-heading">
      <header className="mb-8 border-b pb-4">
        <h1
          id="trending-page-heading"
          className="font-serif text-4xl font-black"
        >
          🔥 Trending Now
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ranked by views, refreshed every minute.
        </p>
      </header>

      {posts.length > 0 ? (
        <ol className="grid list-none gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post, index) => (
            <li key={post.slug}>
              <PostCard post={post} rank={index + 1} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          Nothing is trending right now — check back soon.
        </p>
      )}
    </section>
  );
}
