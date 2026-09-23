import "server-only";

import type { Prisma } from "@prisma/client";

import { CACHE_TAGS, REVALIDATE_INTERVALS } from "@/lib/cache-tags";
import { cachedData } from "@/lib/data-cache";
import { prisma } from "@/lib/prisma";
import { toDate } from "@/lib/utils";
import type { PostCardDTO, PostWithRelationsDTO } from "@/types";

import {
  revivePostCard,
  revivePostWithRelations,
  serializePostCard,
  serializePostWithRelations,
} from "./serializers";
import { getTrendingPosts } from "./trending";

/**
 * Data-access layer for posts.
 *
 * Every function is wrapped in `cachedData()` so results are shared across
 * requests, persisted in the Next.js Data Cache, and invalidated on demand via
 * `revalidateTag(CACHE_TAGS.…)` from `/api/revalidate`. (In development the
 * wrapper runs the query directly — see `lib/data-cache.ts`.)
 *
 * Read-path failures degrade gracefully (logged + `null`/`[]`) so a database
 * blip renders an empty state instead of taking the whole site down — write
 * paths and API mutations still throw.
 */

const CARD_INCLUDE = {
  category: true,
  author: { select: { name: true, avatar: true } },
} satisfies Prisma.PostInclude;

// ── Single article ──────────────────────────────────────────────────────────

async function getPostBySlugUncached(
  slug: string,
): Promise<PostWithRelationsDTO | null> {
  try {
    const post = await prisma.post.findFirst({
      where: { slug, status: "PUBLISHED" },
      include: { category: true, author: true },
    });
    return post ? serializePostWithRelations(post) : null;
  } catch (error) {
    console.error(`[posts] getPostBySlug failed for "${slug}":`, error);
    return null;
  }
}

export async function getPostBySlug(
  slug: string,
): Promise<PostWithRelationsDTO | null> {
  const cached = await cachedData(getPostBySlugUncached, [`post-by-slug`, slug], {
    tags: [CACHE_TAGS.posts, CACHE_TAGS.post(slug)],
    revalidate: REVALIDATE_INTERVALS.post,
  })(slug);
  return cached ? revivePostWithRelations(cached) : null;
}

// ── Latest feed ─────────────────────────────────────────────────────────────

async function getLatestPostsUncached(take: number): Promise<PostCardDTO[]> {
  try {
    const posts = await prisma.post.findMany({
      where: { status: "PUBLISHED", publishedAt: { lte: new Date() } },
      orderBy: { publishedAt: "desc" },
      take,
      include: CARD_INCLUDE,
    });
    return posts.map(serializePostCard);
  } catch (error) {
    console.error("[posts] getLatestPosts failed:", error);
    return [];
  }
}

export async function getLatestPosts(take = 12): Promise<PostCardDTO[]> {
  const cached = await cachedData(getLatestPostsUncached, ["latest-posts", String(take)], {
    tags: [CACHE_TAGS.posts],
    revalidate: REVALIDATE_INTERVALS.posts,
  })(take);
  return cached.map(revivePostCard);
}

// ── Homepage hero carousel (admin-curated) ──────────────────────────────────

/**
 * Stories the newsroom hand-picked for the homepage hero carousel
 * (admin → Hero Stories → toggle). Ordered by the manual `heroOrder`, then
 * newest-first; only PUBLISHED stories that are already live qualify.
 *
 * When nothing is curated the hero falls back to the top trending stories, so
 * the homepage is never empty on a fresh install — but as soon as an editor
 * switches a story on, ONLY curated stories are shown.
 */
async function getCuratedHeroStoriesUncached(limit: number): Promise<PostCardDTO[]> {
  try {
    const posts = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        publishedAt: { lte: new Date() },
        showInHero: true,
      },
      orderBy: [{ heroOrder: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
      take: limit,
      include: CARD_INCLUDE,
    });
    return posts.map(serializePostCard);
  } catch (error) {
    console.error("[posts] getHeroStories failed:", error);
    return [];
  }
}

export async function getHeroStories(limit = 5): Promise<PostCardDTO[]> {
  const cached = await cachedData(
    getCuratedHeroStoriesUncached,
    ["hero-stories", String(limit)],
    {
      tags: [CACHE_TAGS.hero, CACHE_TAGS.posts],
      revalidate: REVALIDATE_INTERVALS.hero,
    },
  )(limit);

  const curated = cached.map(revivePostCard);

  // Nothing curated → fall back to the top trending stories.
  if (curated.length > 0) return curated;
  return getTrendingPosts({ limit });
}

// ── Category archive ────────────────────────────────────────────────────────

async function getPostsByCategoryUncached(
  categorySlug: string,
  take: number,
): Promise<PostCardDTO[]> {
  try {
    const posts = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        category: { slug: categorySlug },
        publishedAt: { lte: new Date() },
      },
      orderBy: { publishedAt: "desc" },
      take,
      include: CARD_INCLUDE,
    });
    return posts.map(serializePostCard);
  } catch (error) {
    console.error(
      `[posts] getPostsByCategory failed for "${categorySlug}":`,
      error,
    );
    return [];
  }
}

export async function getPostsByCategory(
  categorySlug: string,
  take = 24,
): Promise<PostCardDTO[]> {
  const cached = await cachedData(
    getPostsByCategoryUncached,
    ["posts-by-category", categorySlug, String(take)],
    {
      tags: [CACHE_TAGS.posts, CACHE_TAGS.category(categorySlug)],
      revalidate: REVALIDATE_INTERVALS.posts,
    },
  )(categorySlug, take);
  return cached.map(revivePostCard);
}

// ── Search ──────────────────────────────────────────────────────────────────

async function searchPostsUncached(
  query: string,
  take: number,
): Promise<PostCardDTO[]> {
  try {
    const posts = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        publishedAt: { lte: new Date() },
        OR: [
          { title: { contains: query, mode: "insensitive" } },
          { summary: { contains: query, mode: "insensitive" } },
        ],
      },
      orderBy: [{ publishedAt: "desc" }],
      take,
      include: CARD_INCLUDE,
    });
    return posts.map(serializePostCard);
  } catch (error) {
    console.error(`[posts] searchPosts failed for "${query}":`, error);
    return [];
  }
}

/**
 * Case-insensitive title/summary search. Cached per normalised query under
 * the `posts` tag with a short floor, so popular searches never touch
 * Postgres and new publishes invalidate them automatically.
 */
export async function searchPosts(
  query: string,
  take = 24,
): Promise<PostCardDTO[]> {
  const normalized = query.trim().toLowerCase().slice(0, 100);
  if (!normalized) return [];

  const cached = await cachedData(
    searchPostsUncached,
    ["search-posts", normalized, String(take)],
    {
      tags: [CACHE_TAGS.posts],
      revalidate: REVALIDATE_INTERVALS.posts,
    },
  )(normalized, take);

  return cached.map(revivePostCard);
}

// ── Sitemap source (all published slugs + timestamps) ──────────────────────

export interface SitemapPostEntry {
  slug: string;
  updatedAt: Date;
}

async function getAllPublishedSlugsUncached(): Promise<SitemapPostEntry[]> {
  try {
    const posts = await prisma.post.findMany({
      where: { status: "PUBLISHED", publishedAt: { lte: new Date() } },
      select: { slug: true, updatedAt: true },
      orderBy: { publishedAt: "desc" },
    });
    return posts.map((p) => ({
      slug: p.slug,
      updatedAt: p.updatedAt instanceof Date ? p.updatedAt : new Date(p.updatedAt),
    }));
  } catch (error) {
    console.error("[posts] getAllPublishedSlugs failed:", error);
    return [];
  }
}

export async function getAllPublishedSlugs(): Promise<SitemapPostEntry[]> {
  const cached = await cachedData(getAllPublishedSlugsUncached, ["sitemap-post-slugs"], {
    tags: [CACHE_TAGS.posts],
    revalidate: REVALIDATE_INTERVALS.posts,
  })();
  return cached.map((entry) => ({
    slug: entry.slug,
    updatedAt: toDate(entry.updatedAt as Date | string),
  }));
}
