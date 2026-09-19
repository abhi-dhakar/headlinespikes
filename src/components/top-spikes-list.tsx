import Link from "next/link";
import { TrendingUp } from "lucide-react";

import { formatCount } from "@/lib/utils";
import type { PostCardDTO } from "@/types";

interface TopSpikesListProps {
  posts: PostCardDTO[];
}

/**
 * "Top Spikes Today" — ranked 1–5 sidebar list.
 * Server component fed by the `trending`-tagged cache (60 s floor + instant
 * tag revalidation from the view-counter endpoint).
 */
export function TopSpikesList({ posts }: TopSpikesListProps) {
  return (
    <section
      aria-labelledby="top-spikes-heading"
      className="rounded-xl border bg-card p-5"
    >
      <div className="mb-4 flex items-center gap-2 border-b pb-3">
        <TrendingUp className="size-4 text-primary" aria-hidden="true" />
        <h2 id="top-spikes-heading" className="font-serif text-lg font-bold">
          Top Spikes Today
        </h2>
      </div>

      {posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Rankings are warming up — check back soon.
        </p>
      ) : (
        <ol className="flex flex-col">
          {posts.slice(0, 5).map((post, index) => (
            <li key={post.slug}>
              <Link
                href={`/news/${post.slug}`}
                className="group -mx-2 flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-accent"
              >
                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-center font-serif text-xl font-black leading-6 text-primary/40 group-hover:text-primary"
                >
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm font-semibold leading-snug group-hover:text-primary">
                    {post.title}
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {post.category.name} · {formatCount(post.viewCount)} views
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
