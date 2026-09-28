import "server-only";

import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

import { createAIProvider, hasAIProviderConfiguration } from "./openai-compatible-provider";
import { NewsroomServiceError, ProviderUnavailableError } from "./errors";
import { calculateOpportunityScore, opportunityRecommendation } from "./opportunity-score";
import { deduplicateProviderTrends, inferTrendCategory, isTrendExpired, normalizeCountry, normalizeTrendQuery, providerTrendSchemaValue, topicSimilarity } from "./normalization";
import { createTrendProvider } from "./google-trends-rss";
import { listTrendsForAdmin } from "./trend-repository";
import { researchResultSchema } from "./schemas";
import type { ProviderTrend, TrendAnalysis, TrendRecord, TrendScoreBreakdown } from "./types";

const PROVIDER_CACHE_TTL_MS = 15 * 60_000;
const ANALYSIS_REFRESH_MS = 12 * 60 * 60_000;
const MAX_ANALYSES_PER_REFRESH = 3;
const TREND_EXPIRY_HOURS = 36;

export interface TrendRefreshResult {
  country: string;
  source: string;
  cached: boolean;
  stale: boolean;
  fetched: number;
  analyzed: number;
  trends: TrendRecord[];
  warning: string | null;
}

const refreshesInFlight = new Map<string, Promise<TrendRefreshResult>>();

function requirePersistentDatabase(): void {
  if (process.env.MOCK_DB === "1") {
    throw new NewsroomServiceError(
      "Trend discovery needs the configured PostgreSQL database. The MOCK_DB preview is read-only for newsroom trends.",
      "database_unavailable",
      503,
    );
  }
}

function providerPayload(value: Prisma.JsonValue | null | undefined, country: string): ProviderTrend[] | null {
  if (!Array.isArray(value)) return null;
  const rows: ProviderTrend[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    if (typeof raw.query !== "string" || typeof raw.source !== "string") continue;
    rows.push(providerTrendSchemaValue({
      query: raw.query,
      normalizedQuery: typeof raw.normalizedQuery === "string" ? raw.normalizedQuery : undefined,
      searchVolume: typeof raw.searchVolume === "number" ? raw.searchVolume : null,
      searchGrowth: typeof raw.searchGrowth === "number" ? raw.searchGrowth : null,
      startedAt: typeof raw.startedAt === "string" ? raw.startedAt : null,
      isActive: typeof raw.isActive === "boolean" ? raw.isActive : true,
      relatedQueries: Array.isArray(raw.relatedQueries) ? raw.relatedQueries.filter((entry): entry is string => typeof entry === "string") : [],
      country,
      category: typeof raw.category === "string" ? raw.category : null,
      source: raw.source,
    }));
  }
  return deduplicateProviderTrends(rows);
}

function dateValue(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function trendAnalysisData(value: Prisma.JsonValue | null | undefined): TrendAnalysis | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const object = value as Record<string, unknown>;
  if (
    typeof object.searchIntentClarity !== "number" ||
    typeof object.newsworthiness !== "number" ||
    typeof object.articleUsefulness !== "number" ||
    typeof object.category !== "string" ||
    typeof object.recommendation !== "string" ||
    typeof object.rationale !== "string"
  ) return null;
  return object as unknown as TrendAnalysis;
}

function credibleResearchSourceCount(value: Prisma.JsonValue | null | undefined): number | undefined {
  const parsed = researchResultSchema.safeParse(value);
  return parsed.success ? parsed.data.sources.length : undefined;
}

function estimateSnapshotGrowth(previous: number | null, current: number | null): number | null {
  if (!previous || !current || previous <= 0 || current <= 0 || previous === current) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

async function recentCoverageQueries() {
  const posts = await prisma.post.findMany({
    where: { status: { not: "REJECTED" } },
    orderBy: { updatedAt: "desc" },
    take: 400,
    select: { id: true, title: true, summary: true, slug: true, status: true },
  });
  return posts.map((post) => ({ ...post, similarityTo: (query: string) => topicSimilarity(query, `${post.title} ${post.summary}`) }));
}

function findCoverage(query: string, recentPosts: Awaited<ReturnType<typeof recentCoverageQueries>>) {
  let best: { title: string; slug: string; similarity: number } | null = null;
  for (const post of recentPosts) {
    const similarity = post.similarityTo(query);
    if (similarity >= 0.72 && (!best || similarity > best.similarity)) {
      best = { title: post.title, slug: post.slug, similarity };
    }
  }
  return best;
}

function isGoodAnalysisCandidate(
  item: ProviderTrend,
  score: number,
  coverage: { similarity: number } | null,
): boolean {
  if (coverage || score < 35) return false;
  const words = normalizeTrendQuery(item.query).split(" ").filter(Boolean).length;
  return words >= 2 || (item.searchVolume ?? 0) >= 100_000;
}

function serializeJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

async function upsertProviderTrends(country: string, providerItems: ProviderTrend[], source: string): Promise<number> {
  const now = new Date();
  const normalizedQueries = providerItems.map((item) => item.normalizedQuery);
  const existingRows = normalizedQueries.length
    ? await prisma.trend.findMany({ where: { country, normalizedQuery: { in: normalizedQueries } } })
    : [];
  const existingByQuery = new Map(existingRows.map((row) => [row.normalizedQuery, row]));
  const recentPosts = await recentCoverageQueries();

  let saved = 0;
  for (const item of providerItems.slice(0, 60)) {
    const existing = existingByQuery.get(item.normalizedQuery);
    const previousGrowth = estimateSnapshotGrowth(existing?.searchVolume ?? null, item.searchVolume);
    const growth = item.searchGrowth ?? previousGrowth;
    const growthIsEstimate = item.searchGrowth === null && previousGrowth !== null;
    const coverage = findCoverage(item.query, recentPosts);
    const analysis = trendAnalysisData(existing?.analysisData);
    const firstSeenAt = existing?.firstSeenAt ?? now;
    const startedAt = dateValue(item.startedAt) ?? existing?.startedAt ?? null;
    const scoreBreakdown = calculateOpportunityScore({
      query: item.query,
      searchVolume: item.searchVolume,
      searchGrowth: growth,
      startedAt,
      firstSeenAt,
      isActive: item.isActive,
      relatedQueries: item.relatedQueries,
      searchIntentClarity: analysis?.searchIntentClarity,
      newsworthiness: analysis?.newsworthiness,
      articleUsefulness: analysis?.articleUsefulness,
      credibleSourceCount: credibleResearchSourceCount(existing?.researchData),
      alreadyCovered: Boolean(coverage),
    }, now);
    const status = existing?.status === "IGNORED" || existing?.status === "ARTICLE_GENERATED" || existing?.status === "GENERATING"
      ? existing.status
      : existing?.researchedAt
        ? "RESEARCHED"
        : existing?.lastAnalyzedAt
          ? "ANALYZED"
          : "NEW";
    const recommendation = analysis?.recommendation ?? (coverage
      ? `Possible existing coverage: “${coverage.title}”. Review the matching article before generating.`
      : opportunityRecommendation(scoreBreakdown.score));
    const relatedQueries = [...new Set([...(existing?.relatedQueries ?? []), ...item.relatedQueries])].slice(0, 12);

    await prisma.trend.upsert({
      where: { country_normalizedQuery: { country, normalizedQuery: item.normalizedQuery } },
      create: {
        query: item.query,
        normalizedQuery: item.normalizedQuery,
        searchVolume: item.searchVolume,
        searchGrowth: growth,
        searchGrowthIsEstimate: growthIsEstimate,
        startedAt,
        isActive: item.isActive,
        relatedQueries,
        country,
        category: analysis?.category ?? item.category ?? inferTrendCategory(item.query),
        source,
        opportunityScore: scoreBreakdown.score,
        scoreBreakdown: serializeJson(scoreBreakdown),
        recommendation,
        status: coverage ? "ANALYZED" : "NEW",
        firstSeenAt,
        lastSeenAt: now,
        ...(analysis ? { analysisData: serializeJson(analysis) } : {}),
        ...(analysis ? { lastAnalyzedAt: existing?.lastAnalyzedAt ?? now } : {}),
      },
      update: {
        query: item.query,
        searchVolume: item.searchVolume,
        searchGrowth: growth,
        searchGrowthIsEstimate: growthIsEstimate,
        startedAt,
        isActive: item.isActive,
        relatedQueries,
        category: analysis?.category ?? item.category ?? existing?.category ?? inferTrendCategory(item.query),
        source,
        opportunityScore: scoreBreakdown.score,
        scoreBreakdown: serializeJson(scoreBreakdown),
        recommendation,
        status,
        lastSeenAt: now,
        ...(analysis ? { analysisData: serializeJson(analysis) } : {}),
      },
    });
    saved += 1;
  }
  return saved;
}

async function expireOldTrends(country: string): Promise<void> {
  const now = new Date();
  const cutoff = new Date(now.getTime() - TREND_EXPIRY_HOURS * 3_600_000);
  const stale = await prisma.trend.findMany({
    where: { country, isActive: true, lastSeenAt: { lt: cutoff }, status: { notIn: ["IGNORED", "ARTICLE_GENERATED", "GENERATING"] } },
    take: 500,
  });
  const expired = stale.filter((trend) => isTrendExpired(trend.lastSeenAt, now, TREND_EXPIRY_HOURS));
  await Promise.all(expired.map(async (trend) => {
    const analysis = trendAnalysisData(trend.analysisData);
    const score = calculateOpportunityScore({
      query: trend.query,
      searchVolume: trend.searchVolume,
      searchGrowth: trend.searchGrowth,
      startedAt: trend.startedAt,
      firstSeenAt: trend.firstSeenAt,
      isActive: false,
      relatedQueries: trend.relatedQueries,
      searchIntentClarity: analysis?.searchIntentClarity,
      newsworthiness: analysis?.newsworthiness,
      articleUsefulness: analysis?.articleUsefulness,
      credibleSourceCount: credibleResearchSourceCount(trend.researchData),
    }, now);
    await prisma.trend.update({
      where: { id: trend.id },
      data: {
        status: "EXPIRED",
        isActive: false,
        opportunityScore: score.score,
        scoreBreakdown: serializeJson(score),
      },
    });
  }));
}

async function analyzeShortlist(country: string): Promise<number> {
  if (!hasAIProviderConfiguration()) return 0;
  const rows = await prisma.trend.findMany({
    where: {
      country,
      isActive: true,
      status: { in: ["NEW", "ANALYZED"] },
      OR: [
        { lastAnalyzedAt: null },
        { lastAnalyzedAt: { lt: new Date(Date.now() - ANALYSIS_REFRESH_MS) } },
      ],
    },
    orderBy: [{ opportunityScore: "desc" }, { firstSeenAt: "desc" }],
    take: 30,
  });
  if (rows.length === 0) return 0;

  const recentPosts = await recentCoverageQueries();
  const eligible = rows
    .map((row) => ({ row, coverage: findCoverage(row.query, recentPosts) }))
    .filter(({ row, coverage }) => isGoodAnalysisCandidate({
      query: row.query,
      normalizedQuery: row.normalizedQuery,
      searchVolume: row.searchVolume,
      searchGrowth: row.searchGrowth,
      startedAt: row.startedAt?.toISOString() ?? null,
      isActive: row.isActive,
      relatedQueries: row.relatedQueries,
      country: row.country,
      category: row.category,
      source: row.source,
    }, row.opportunityScore, coverage))
    .slice(0, MAX_ANALYSES_PER_REFRESH);

  if (!eligible.length) return 0;
  const ai = createAIProvider();
  const categories = await prisma.category.findMany({ select: { name: true }, orderBy: { name: "asc" } });
  let analyzed = 0;
  for (const { row } of eligible) {
    const startedAt = Date.now();
    try {
      const analysis = await ai.analyzeTrend({
        query: row.query,
        searchVolume: row.searchVolume,
        searchGrowth: row.searchGrowth,
        startedAt: row.startedAt?.toISOString() ?? null,
        relatedQueries: row.relatedQueries,
        country: row.country,
        existingCategories: categories.map((category) => category.name),
      });
      const score = calculateOpportunityScore({
        query: row.query,
        searchVolume: row.searchVolume,
        searchGrowth: row.searchGrowth,
        startedAt: row.startedAt,
        firstSeenAt: row.firstSeenAt,
        isActive: row.isActive,
        relatedQueries: row.relatedQueries,
        searchIntentClarity: analysis.searchIntentClarity,
        newsworthiness: analysis.newsworthiness,
        articleUsefulness: analysis.articleUsefulness,
      });
      await prisma.trend.update({
        where: { id: row.id },
        data: {
          category: categories.find((category) => category.name.toLowerCase() === analysis.category.toLowerCase())?.name
            ?? analysis.category.slice(0, 80),
          recommendation: opportunityRecommendation(score.score, analysis.recommendation),
          opportunityScore: score.score,
          scoreBreakdown: serializeJson(score),
          analysisData: serializeJson(analysis),
          lastAnalyzedAt: new Date(),
          status: "ANALYZED",
        },
      });
      analyzed += 1;
      console.info(`[ai-news] trend-analysis query=${row.id} durationMs=${Date.now() - startedAt} score=${score.score}`);
    } catch (error) {
      console.error(`[ai-news] trend-analysis failed id=${row.id} durationMs=${Date.now() - startedAt}:`, error instanceof Error ? error.message : "unknown error");
    }
  }
  return analyzed;
}

async function performRefresh(countryInput?: string): Promise<TrendRefreshResult> {
  requirePersistentDatabase();
  const country = normalizeCountry(countryInput ?? process.env.TRENDS_DEFAULT_COUNTRY);
  const cache = await prisma.trendProviderCache.findUnique({ where: { country } });
  const age = cache ? Date.now() - cache.fetchedAt.getTime() : Number.POSITIVE_INFINITY;
  let items = age < PROVIDER_CACHE_TTL_MS ? providerPayload(cache?.payload, country) : null;
  let source = cache?.source ?? "google-trends-rss";
  let cached = Boolean(items);
  let warning: string | null = null;

  if (!items) {
    try {
      const provider = createTrendProvider();
      source = provider.id;
      const startedAt = Date.now();
      items = await provider.getTrendingTopics({ country, limit: 60 });
      console.info(`[ai-news] trend-fetch country=${country} source=${source} count=${items.length} durationMs=${Date.now() - startedAt}`);
      await prisma.trendProviderCache.upsert({
        where: { country },
        create: { country, source, payload: serializeJson(items), fetchedAt: new Date() },
        update: { source, payload: serializeJson(items), fetchedAt: new Date() },
      });
      cached = false;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Trend provider failed.";
      console.error(`[ai-news] trend-fetch failed country=${country}:`, message);
      const rows = await listTrendsForAdmin({ country, range: "all", status: "ALL" });
      if (rows.length === 0) {
        throw new ProviderUnavailableError("trends", message, 502, { cause: error });
      }
      warning = `Google Trends could not be refreshed. Showing the latest saved topics. ${message}`;
      return {
        country,
        source,
        cached: true,
        stale: true,
        fetched: 0,
        analyzed: 0,
        trends: rows,
        warning,
      };
    }
  }

  const normalizedItems = deduplicateProviderTrends(items.map((item) => providerTrendSchemaValue({ ...item, country })));
  const fetched = await upsertProviderTrends(country, normalizedItems, source);
  await expireOldTrends(country);
  const analyzed = await analyzeShortlist(country);
  const trends = await listTrendsForAdmin({ country, range: "all", status: "ALL" });

  return {
    country,
    source,
    cached,
    stale: false,
    fetched,
    analyzed,
    trends,
    warning,
  };
}

export function refreshTrendingTopics(country?: string): Promise<TrendRefreshResult> {
  const normalizedCountry = normalizeCountry(country ?? process.env.TRENDS_DEFAULT_COUNTRY);
  const pending = refreshesInFlight.get(normalizedCountry);
  if (pending) return pending;
  const task = performRefresh(normalizedCountry).finally(() => refreshesInFlight.delete(normalizedCountry));
  refreshesInFlight.set(normalizedCountry, task);
  return task;
}

export function getTrendProviderCacheTtlMinutes(): number {
  return Math.round(PROVIDER_CACHE_TTL_MS / 60_000);
}
