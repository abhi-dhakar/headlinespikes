import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import { CACHE_TAGS } from "@/lib/cache-tags";
import { incrementPostViews } from "@/server/trending";

/**
 * POST /api/posts/[slug]/view
 *
 * View-counter endpoint hit by the <ViewTracker> client beacon on article
 * pages. It:
 *   1. increments `Post.viewCount` in Postgres, and
 *   2. revalidates the `trending` + `post:<slug>` cache tags so the trending
 *      rail, /trending page and /api/trending reflect the new counts.
 *
 * Abuse control: a small in-memory per-instance rate limit (IP + slug,
 * 1 count / 30 s). On multi-instance deployments swap the Map for Redis /
 * Vercel KV — the call site is isolated in `hitRateLimit()`.
 */

export const dynamic = "force-dynamic";

interface RateBucket {
  count: number;
  resetAt: number;
}

const WINDOW_MS = 30_000;
const MAX_HITS_PER_WINDOW = 1;
const buckets = new Map<string, RateBucket>();

function hitRateLimit(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key);

  if (!bucket || now >= bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false; // allowed
  }

  bucket.count += 1;
  return bucket.count > MAX_HITS_PER_WINDOW; // true → limited
}

/** Opportunistic GC so the Map can't grow unbounded. */
function pruneBuckets(): void {
  if (buckets.size < 10_000) return;
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;

  if (!slug || slug.length > 320) {
    return NextResponse.json(
      { ok: false, error: { code: "bad_request", message: "Invalid slug." } },
      { status: 400 },
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "local";

  if (hitRateLimit(`${ip}:${slug}`)) {
    // Rate-limited hits are not an error for the beacon — return 204.
    return new NextResponse(null, { status: 204 });
  }
  pruneBuckets();

  const updated = await incrementPostViews(slug);
  if (!updated) {
    return NextResponse.json(
      { ok: false, error: { code: "not_found", message: `No post with slug "${slug}".` } },
      { status: 404 },
    );
  }

  // Rankings changed → purge trending caches and this article's cached copy.
  revalidateTag(CACHE_TAGS.trending);
  revalidateTag(CACHE_TAGS.post(slug));

  return NextResponse.json({ ok: true, slug });
}
