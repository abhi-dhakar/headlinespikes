import "server-only";

import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import { normalizeCountry } from "./normalization";
import { trendListQuerySchema } from "./schemas";
import type { TrendListFilters, TrendRecord, TrendScoreBreakdown } from "./types";

export const DEFAULT_TRENDS_COUNTRY = normalizeCountry(process.env.TRENDS_DEFAULT_COUNTRY);

function serializeTrend(row: Prisma.TrendGetPayload<{ include: { generatedPost: { select: { id: true; title: true; slug: true } } } }>): TrendRecord {
  return {
    id: row.id,
    query: row.query,
    normalizedQuery: row.normalizedQuery,
    searchVolume: row.searchVolume,
    searchGrowth: row.searchGrowth,
    searchGrowthIsEstimate: row.searchGrowthIsEstimate,
    startedAt: row.startedAt?.toISOString() ?? null,
    isActive: row.isActive,
    relatedQueries: row.relatedQueries,
    country: row.country,
    category: row.category,
    source: row.source,
    opportunityScore: row.opportunityScore,
    scoreBreakdown: row.scoreBreakdown as unknown as TrendScoreBreakdown,
    recommendation: row.recommendation,
    status: row.status,
    firstSeenAt: row.firstSeenAt.toISOString(),
    lastSeenAt: row.lastSeenAt.toISOString(),
    lastAnalyzedAt: row.lastAnalyzedAt?.toISOString() ?? null,
    researchedAt: row.researchedAt?.toISOString() ?? null,
    generatedArticle: row.generatedPost
      ? { id: row.generatedPost.id, title: row.generatedPost.title, slug: row.generatedPost.slug }
      : null,
  };
}

function rangeDate(range: TrendListFilters["range"]): Date | null {
  const hours: Record<NonNullable<TrendListFilters["range"]>, number | null> = {
    "24h": 24,
    "7d": 24 * 7,
    "30d": 24 * 30,
    all: null,
  };
  const selected = range ?? "24h";
  const value = hours[selected];
  return value === null ? null : new Date(Date.now() - value * 3_600_000);
}

export async function listTrendsForAdmin(filters: TrendListFilters = {}): Promise<TrendRecord[]> {
  // The repository's sandbox preview intentionally has no PostgreSQL. Keep
  // the protected page useful (empty state) without pretending to have data.
  if (process.env.MOCK_DB === "1") return [];

  const parsed = trendListQuerySchema.safeParse(filters);
  if (!parsed.success) return [];
  const query = parsed.data;
  const country = normalizeCountry(query.country ?? DEFAULT_TRENDS_COUNTRY);
  const since = rangeDate(query.range);

  const where: Prisma.TrendWhereInput = {
    country,
    ...(query.status && query.status !== "ALL"
      ? { status: query.status }
      : { isActive: true }),
    ...(query.category ? { category: query.category } : {}),
    ...(query.minVolume !== undefined ? { searchVolume: { gte: query.minVolume } } : {}),
    ...(since
      ? {
          OR: [
            { startedAt: { gte: since } },
            { startedAt: null, firstSeenAt: { gte: since } },
          ],
        }
      : {}),
  };

  const orderBy: Prisma.TrendOrderByWithRelationInput[] =
    query.sort === "volume"
      ? [{ searchVolume: { sort: "desc", nulls: "last" } }, { opportunityScore: "desc" }]
      : query.sort === "freshness"
        ? [{ firstSeenAt: "desc" }, { opportunityScore: "desc" }]
        : query.sort === "momentum"
          ? [{ searchGrowth: { sort: "desc", nulls: "last" } }, { opportunityScore: "desc" }]
          : [{ opportunityScore: "desc" }, { firstSeenAt: "desc" }];

  const rows = await prisma.trend.findMany({
    where,
    orderBy,
    take: 100,
    include: { generatedPost: { select: { id: true, title: true, slug: true } } },
  });
  return rows.map(serializeTrend);
}

export async function getTrendForAdmin(id: string): Promise<TrendRecord | null> {
  if (process.env.MOCK_DB === "1") return null;
  const row = await prisma.trend.findUnique({
    where: { id },
    include: { generatedPost: { select: { id: true, title: true, slug: true } } },
  });
  return row ? serializeTrend(row) : null;
}
