import { unstable_cache } from "next/cache";

type AsyncFn<TArgs extends readonly unknown[], TResult> = (
  ...args: TArgs
) => Promise<TResult>;

/**
 * Cache wrapper for the database read path.
 *
 * Production: `unstable_cache` — results live in the Next.js Data Cache,
 * shared across requests, tagged for on-demand purging (`revalidateTag` from
 * `lib/story-cache.ts` / `POST /api/revalidate`) with a time-based floor as a
 * safety net.
 *
 * Development: the function runs on every request. The Data Cache is written
 * to `.next/cache` on disk and therefore SURVIVES dev-server restarts, so a
 * database that was empty when the server first rendered a page would keep
 * serving that empty result — the classic "I ran db:seed but the homepage
 * still says there are no articles" trap. In dev, correctness beats caching.
 */
export function cachedData<TArgs extends readonly unknown[], TResult>(
  fn: AsyncFn<TArgs, TResult>,
  keyParts: string[],
  options: { tags: string[]; revalidate: number },
): AsyncFn<TArgs, TResult> {
  if (process.env.NODE_ENV !== "production") return fn;
  return unstable_cache(fn, keyParts, options);
}
