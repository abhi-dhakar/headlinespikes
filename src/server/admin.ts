import "server-only";

import type { StoryStatus } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/**
 * Admin dashboard data layer.
 *
 * Deliberately NOT wrapped in `unstable_cache` — admin surfaces must show
 * fresh numbers immediately after mutations (pages are dynamic and already
 * behind auth + middleware).
 */

// ── Dashboard metrics ───────────────────────────────────────────────────────

export interface DashboardMetrics {
  totalPublished: number;
  totalDrafts: number;
  totalScheduled: number;
  viewsToday: number;
  viewsAllTime: number;
  activeTrends: number;
  subscribers: number;
}

export async function getDashboardMetrics(): Promise<DashboardMetrics> {
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);

  const [totalPublished, totalDrafts, totalScheduled, viewsToday, viewsAgg, activeTrends, subscribers] =
    await Promise.all([
      prisma.post.count({ where: { status: "PUBLISHED" } }),
      prisma.post.count({ where: { status: "DRAFT" } }),
      prisma.post.count({ where: { status: "SCHEDULED" } }),
      prisma.viewEvent.count({ where: { createdAt: { gte: startOfToday } } }),
      prisma.post.aggregate({ _sum: { viewCount: true } }),
      prisma.post.count({ where: { isTrending: true, status: "PUBLISHED" } }),
      prisma.subscriber.count(),
    ]);

  return {
    totalPublished,
    totalDrafts,
    totalScheduled,
    viewsToday,
    viewsAllTime: viewsAgg._sum.viewCount ?? 0,
    activeTrends,
    subscribers,
  };
}

// ── Views-over-time chart ───────────────────────────────────────────────────

export interface ChartPoint {
  /** yyyy-MM-dd (UTC bucket). */
  date: string;
  /** Short display label, e.g. "19 Sep". */
  label: string;
  views: number;
}

export async function getDailyViews(days = 7): Promise<ChartPoint[]> {
  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - (days - 1));

  const rows = await prisma.$queryRaw<Array<{ day: Date; views: number }>>`
    SELECT date_trunc('day', "createdAt") AS day, COUNT(*)::int AS views
    FROM view_events
    WHERE "createdAt" >= ${since}
    GROUP BY day
    ORDER BY day
  `;

  const byDay = new Map(
    rows.map((row) => [row.day.toISOString().slice(0, 10), row.views]),
  );

  // Fill gaps so the chart always has `days` contiguous points.
  const points: ChartPoint[] = [];
  for (let i = 0; i < days; i++) {
    const date = new Date(since);
    date.setUTCDate(since.getUTCDate() + i);
    const key = date.toISOString().slice(0, 10);
    points.push({
      date: key,
      label: date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }),
      views: byDay.get(key) ?? 0,
    });
  }
  return points;
}

// ── Articles data table ─────────────────────────────────────────────────────

export interface ArticleRow {
  id: string;
  title: string;
  slug: string;
  status: StoryStatus;
  viewCount: number;
  isTrending: boolean;
  /** Curated into the homepage hero carousel (admin → Hero Stories). */
  showInHero: boolean;
  publishedAt: Date;
  scheduledAt: Date | null;
  updatedAt: Date;
  categoryName: string;
  categorySlug: string;
  authorName: string;
}

export interface ArticleListResult {
  rows: ArticleRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface ArticleListParams {
  search?: string;
  categorySlug?: string;
  status?: StoryStatus | "ALL";
  page?: number;
  pageSize?: number;
}

export async function listArticles(
  params: ArticleListParams = {},
): Promise<ArticleListResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(5, params.pageSize ?? 10));
  const search = params.search?.trim();

  const where = {
    ...(params.status && params.status !== "ALL"
      ? { status: params.status }
      : { status: { not: "REJECTED" as const } }),
    ...(params.categorySlug ? { category: { slug: params.categorySlug } } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { summary: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, posts] = await Promise.all([
    prisma.post.count({ where }),
    prisma.post.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        viewCount: true,
        isTrending: true,
        showInHero: true,
        publishedAt: true,
        scheduledAt: true,
        updatedAt: true,
        category: { select: { name: true, slug: true } },
        author: { select: { name: true } },
      },
    }),
  ]);

  return {
    rows: posts.map((post) => ({
      id: post.id,
      title: post.title,
      slug: post.slug,
      status: post.status,
      viewCount: post.viewCount,
      isTrending: post.isTrending,
      showInHero: post.showInHero,
      publishedAt: post.publishedAt,
      scheduledAt: post.scheduledAt,
      updatedAt: post.updatedAt,
      categoryName: post.category.name,
      categorySlug: post.category.slug,
      authorName: post.author.name,
    })),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

// ── Editor source ───────────────────────────────────────────────────────────

export interface EditorArticle {
  id: string;
  title: string;
  slug: string;
  content: string;
  subtitle: string | null;
  summary: string;
  seoTitle: string | null;
  metaDescription: string | null;
  tldr: string[];
  coverImage: string | null;
  status: StoryStatus;
  scheduledAt: Date | null;
  isTrending: boolean;
  /** Curated into the homepage hero carousel. */
  showInHero: boolean;
  targetKeywords: string[];
  tags: string[];
  categoryId: string;
  sourceTrendId: string | null;
  sources: Array<{
    title: string;
    url: string;
    publisher: string | null;
    publishedAt: Date | null;
    sourceType: string;
    priority: number | null;
  }>;
  updatedAt: Date;
}

export async function getArticleForEditor(
  id: string,
): Promise<EditorArticle | null> {
  const post = await prisma.post.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      slug: true,
      content: true,
      subtitle: true,
      summary: true,
      seoTitle: true,
      metaDescription: true,
      tldr: true,
      coverImage: true,
      status: true,
      scheduledAt: true,
      isTrending: true,
      showInHero: true,
      matchedKeywords: true,
      tags: true,
      categoryId: true,
      trendId: true,
      articleSources: {
        orderBy: [{ priority: "asc" }, { publishedAt: "desc" }],
        select: { title: true, url: true, publisher: true, publishedAt: true, sourceType: true, priority: true },
      },
      updatedAt: true,
    },
  });
  if (!post) return null;

  return {
    ...post,
    targetKeywords: post.matchedKeywords,
    tags: post.tags,
    sourceTrendId: post.trendId,
    sources: post.articleSources,
  };
}

// ── Categories / analytics / settings ───────────────────────────────────────

export interface CategoryAdminRow {
  id: string;
  name: string;
  slug: string;
  postCount: number;
}

export async function getCategoriesWithCounts(): Promise<CategoryAdminRow[]> {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { posts: true } } },
  });
  return categories.map((category) => ({
    id: category.id,
    name: category.name,
    slug: category.slug,
    postCount: category._count.posts,
  }));
}

export async function getTopArticlesByViews(take = 10): Promise<ArticleRow[]> {
  const posts = await prisma.post.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { viewCount: "desc" },
    take,
    select: {
      id: true,
      title: true,
      slug: true,
      status: true,
      viewCount: true,
      isTrending: true,
      showInHero: true,
      publishedAt: true,
      scheduledAt: true,
      updatedAt: true,
      category: { select: { name: true, slug: true } },
      author: { select: { name: true } },
    },
  });
  return posts.map((post) => ({
    id: post.id,
    title: post.title,
    slug: post.slug,
    status: post.status,
    viewCount: post.viewCount,
    isTrending: post.isTrending,
    showInHero: post.showInHero,
    publishedAt: post.publishedAt,
    scheduledAt: post.scheduledAt,
    updatedAt: post.updatedAt,
    categoryName: post.category.name,
    categorySlug: post.category.slug,
    authorName: post.author.name,
  }));
}

// ── Homepage hero carousel curation ────────────────────────────────────────

export interface HeroRow {
  id: string;
  title: string;
  slug: string;
  coverImage: string | null;
  categoryName: string;
  viewCount: number;
  publishedAt: Date;
  showInHero: boolean;
  /** Manual slide position (null = unsorted / appended last). */
  heroOrder: number | null;
}

/**
 * Stories currently curated into the hero carousel, in slide order.
 * Unpublished / deleted stories drop out automatically.
 */
export async function getHeroSelection(): Promise<HeroRow[]> {
  const posts = await prisma.post.findMany({
    where: { showInHero: true, status: "PUBLISHED" },
    orderBy: [{ heroOrder: { sort: "asc", nulls: "last" } }, { publishedAt: "desc" }],
    take: 12,
    select: {
      id: true,
      title: true,
      slug: true,
      coverImage: true,
      viewCount: true,
      publishedAt: true,
      showInHero: true,
      heroOrder: true,
      category: { select: { name: true } },
    },
  });

  return posts.map((post) => ({
    id: post.id,
    title: post.title,
    slug: post.slug,
    coverImage: post.coverImage,
    categoryName: post.category.name,
    viewCount: post.viewCount,
    publishedAt: post.publishedAt,
    showInHero: post.showInHero,
    heroOrder: post.heroOrder,
  }));
}

export interface HeroCandidateResult {
  rows: HeroRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/**
 * Published stories an editor can add to the hero carousel (search +
 * pagination are URL-driven, like the articles table).
 */
export async function listHeroCandidates(params: {
  search?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<HeroCandidateResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(50, Math.max(5, params.pageSize ?? 10));
  const search = params.search?.trim();

  const where = {
    status: "PUBLISHED" as const,
    publishedAt: { lte: new Date() },
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { summary: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [total, posts] = await Promise.all([
    prisma.post.count({ where }),
    prisma.post.findMany({
      where,
      orderBy: [{ showInHero: "desc" }, { publishedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        title: true,
        slug: true,
        coverImage: true,
        viewCount: true,
        publishedAt: true,
        showInHero: true,
        heroOrder: true,
        category: { select: { name: true } },
      },
    }),
  ]);

  return {
    rows: posts.map((post) => ({
      id: post.id,
      title: post.title,
      slug: post.slug,
      coverImage: post.coverImage,
      categoryName: post.category.name,
      viewCount: post.viewCount,
      publishedAt: post.publishedAt,
      showInHero: post.showInHero,
      heroOrder: post.heroOrder,
    })),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export interface AdminUserRow {
  id: string;
  name: string | null;
  email: string | null;
  role: "ADMIN" | "EDITOR";
  createdAt: Date;
  /** Linked sign-in providers (google, credentials, …). */
  providers: string[];
  /** Expiry of the newest session — a recency proxy for "last active". */
  lastSignIn: Date | null;
}

export async function getAdminUsers(): Promise<AdminUserRow[]> {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      accounts: { select: { provider: true } },
      sessions: {
        orderBy: { expires: "desc" },
        take: 1,
        select: { expires: true },
      },
    },
  });
  return users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    providers: user.accounts.map((account) => account.provider),
    lastSignIn: user.sessions[0]?.expires ?? null,
  }));
}
