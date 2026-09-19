import { NextResponse, type NextRequest } from "next/server";

import { trendingQuerySchema } from "@/lib/validations";
import { getTrendingPosts } from "@/server/trending";
import type { TrendingResponse } from "@/types";

/**
 * GET /api/trending — public.
 *
 * Returns the top trending articles ordered by `viewCount DESC,
 * publishedAt DESC` (most-read first, newest wins ties).
 *
 * Query params:
 *  - `limit`       (optional, 1..10, default 5)
 *  - `flaggedOnly` (optional, "true" restricts to editorially flagged posts)
 *
 * Caching: the underlying query is wrapped in `unstable_cache` tagged
 * `trending` (60 s floor) and the route segment itself is cached for 60 s,
 * so repeated hits are served from the Data Cache with zero DB load. The
 * view-counter endpoint purges the tag whenever rankings change.
 */
// Segment config must be a literal; mirrors REVALIDATE_INTERVALS.trending.
export const revalidate = 60;

export async function GET(request: NextRequest) {
  const parsed = trendingQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "validation_error",
          message: parsed.error.issues
            .map((i) => `${i.path.join(".")}: ${i.message}`)
            .join("; "),
        },
      },
      { status: 400 },
    );
  }

  try {
    const posts = await getTrendingPosts({
      limit: parsed.data.limit ?? 5,
      flaggedOnly: parsed.data.flaggedOnly === "true",
    });

    const body: TrendingResponse = {
      ok: true,
      count: posts.length,
      generatedAt: new Date().toISOString(),
      data: posts,
    };

    return NextResponse.json(body, {
      headers: {
        // Allow CDNs/browsers to reuse the payload for 60 s, matching ISR.
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    });
  } catch (error) {
    console.error("[api/trending] failed:", error);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "internal_error",
          message: "Failed to load trending articles. Please retry shortly.",
        },
      },
      { status: 500 },
    );
  }
}
