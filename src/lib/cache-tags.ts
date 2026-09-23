/**
 * Central registry of ISR cache tags.
 *
 * Every cached data function is tagged with one or more of these keys, and the
 * `/api/revalidate` webhook (or any server action / admin flow) revalidates by
 * tag via `revalidateTag()`. Keeping the tag vocabulary in one module prevents
 * typos from silently orphaning cache entries.
 */
export const CACHE_TAGS = {
  /** All post lists (home feed, latest, archives). */
  posts: "posts",
  /** A single post, addressed by slug. */
  post: (slug: string) => `post:${slug}`,
  /** All categories. */
  categories: "categories",
  /** A single category archive, addressed by slug. */
  category: (slug: string) => `category:${slug}`,
  /** The trending rail / `/api/trending` payload. */
  trending: "trending",
  /** The curated homepage hero carousel (admin-selected stories). */
  hero: "hero",
  /** All authors. */
  authors: "authors",
} as const;

export type CacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS];

/**
 * Default time-based revalidation (seconds) used as a safety net in addition
 * to tag-based on-demand revalidation.
 */
export const REVALIDATE_INTERVALS = {
  /** Trending data must feel live — refresh every minute at most. */
  trending: 60,
  /** Individual articles rarely change; 5 minutes. */
  post: 300,
  /** Hero carousel reflects editor changes; 5 minutes. */
  hero: 300,
  /** Index/archive pages; 5 minutes. */
  posts: 300,
  /** Categories change very rarely; 1 hour. */
  categories: 3600,
} as const;
