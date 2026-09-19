import "server-only";

import { unstable_cache } from "next/cache";

import { CACHE_TAGS, REVALIDATE_INTERVALS } from "@/lib/cache-tags";
import { prisma } from "@/lib/prisma";
import type { PostCardDTO } from "@/types";

import { revivePostCard, serializePostCard } from "./serializers";

export interface TrendingOptions {
  /** Number of articles to return. Clamped to 1..10 by callers. Default 5. */
  limit?: number;
  /** When true, restrict to editorially flagged `isTrending` posts. */
  flaggedOnly?: boolean;
}

/**
 * Top-N trending articles.
 *
 * Ranking: `viewCount DESC, publishedAt DESC` — the most-read stories first,
 * newest breaking the tie. Served from a 60-second cache tagged `trending`;
 * the view-counter endpoint revalidates that tag whenever counts move, so the
 * rail (and `/api/trending`) stays fresh without hitting Postgres per request.
 */
async function getTrendingPostsUncached(options: {
  limit: number;
  flaggedOnly: boolean;
}): Promise<PostCardDTO[]> {
  const { limit, flaggedOnly } = options;
  try {
    const posts = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        publishedAt: { lte: new Date() },
        ...(flaggedOnly ? { isTrending: true } : {}),
      },
      orderBy: [{ viewCount: "desc" }, { publishedAt: "desc" }],
      take: limit,
      include: {
        category: true,
        author: { select: { name: true, avatar: true } },
      },
    });
    return posts.map(serializePostCard);
  } catch (error) {
    console.error("[trending] getTrendingPosts failed:", error);
    return [];
  }
}

export async function getTrendingPosts(
  options: TrendingOptions = {},
): Promise<PostCardDTO[]> {
  const limit = Math.min(Math.max(options.limit ?? 5, 1), 10);
  const flaggedOnly = options.flaggedOnly ?? false;

  const cached = await unstable_cache(
    getTrendingPostsUncached,
    ["trending-posts", String(limit), String(flaggedOnly)],
    {
      tags: [CACHE_TAGS.trending, CACHE_TAGS.posts],
      revalidate: REVALIDATE_INTERVALS.trending,
    },
  )({ limit, flaggedOnly });

  return cached.map(revivePostCard);
}

/**
 * Record a page view and invalidate trending caches.
 *
 * Called by `POST /api/posts/[slug]/view`. Increments are fire-and-forget at
 * the DB level; the cache tag purge is what surfaces the new ranking.
 *
 * NOTE: `viewCount` updates are deliberately NOT awaited by the page render —
 * article pages stay fully static (ISR) and counts arrive via this endpoint.
 *
 * `updateMany` + status filter: unpublished drafts can never accrue views
 * (and no P2025 throw — a 0 count simply means "unknown or not live").
 */
export async function incrementPostViews(slug: string): Promise<boolean> {
  try {
    const post = await prisma.post.findFirst({
      where: { slug, status: "PUBLISHED" },
      select: { id: true },
    });
    if (!post) return false;

    await prisma.post.update({
      where: { id: post.id },
      data: { viewCount: { increment: 1 } },
    });

    // Record the timestamped event that powers admin analytics. A failure
    // here must never drop the view count.
    try {
      await prisma.viewEvent.create({ data: { postId: post.id } });
    } catch (eventError) {
      console.error(`[trending] ViewEvent insert failed for "${slug}":`, eventError);
    }
    return true;
  } catch (error) {
    console.error(`[trending] incrementPostViews failed for "${slug}":`, error);
    return false;
  }
}
