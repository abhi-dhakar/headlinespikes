import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { sanitizeArticleHtml } from "@/lib/sanitize";

import { buildSourcesSection } from "./article-draft";
import { createAIProvider } from "./openai-compatible-provider";
import { ResearchUnavailableError, NewsroomServiceError, NotFoundServiceError } from "./errors";
import { calculateOpportunityScore, opportunityRecommendation } from "./opportunity-score";
import { isHighRiskTopic, isSensitiveNewsTopic } from "./normalization";
import { createSearchProvider } from "./search-provider";
import { hasMultiplePublishers, hasPrimarySource, vetWebSearchResults } from "./source-quality";
import { researchResultSchema } from "./schemas";
import { validateResearchSynthesis, assertResearchSourceReferences } from "./validation";
import type { ResearchResult, ResearchSource, TrendAnalysis } from "./types";

const RESEARCH_CACHE_TTL_MS = 60 * 60_000;

type ArticleSourceSummary = {
  title: string;
  url: string;
  publisher: string | null;
  publishedAt: string | null;
  sourceType: string;
  priority: number | null;
};

type ResearchRunResult = ResearchResult & {
  articleContent?: string;
  articleSources?: ArticleSourceSummary[];
};

function requirePersistentDatabase(): void {
  if (process.env.MOCK_DB === "1") {
    throw new NewsroomServiceError(
      "Research needs the configured PostgreSQL database. The MOCK_DB preview is read-only for newsroom trends.",
      "database_unavailable",
      503,
    );
  }
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function validCachedResearch(value: Prisma.JsonValue | null): ResearchResult | null {
  const parsed = researchResultSchema.safeParse(value);
  if (!parsed.success) return null;
  try {
    const refs = [
      ...parsed.data.confirmedFacts,
      ...parsed.data.reportedClaims,
      ...parsed.data.unconfirmedClaims,
      ...parsed.data.latestDevelopments,
    ].flatMap((fact) => fact.sourceUrls);
    for (const conflict of parsed.data.conflicts) {
      refs.push(...conflict.versions.flatMap((version) => version.sourceUrls));
    }
    refs.push(...parsed.data.quotes.map((quote) => quote.sourceUrl));
    assertResearchSourceReferences(refs, parsed.data.sources);
    return parsed.data as ResearchResult;
  } catch {
    return null;
  }
}

function analysisFromJson(value: Prisma.JsonValue | null): TrendAnalysis | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.searchIntentClarity === "number" &&
    typeof candidate.newsworthiness === "number" &&
    typeof candidate.articleUsefulness === "number" &&
    typeof candidate.recommendation === "string" &&
    typeof candidate.category === "string" &&
    typeof candidate.rationale === "string"
  ) return candidate as unknown as TrendAnalysis;
  return undefined;
}

function requiredSourceCount(sensitive: boolean): number {
  return sensitive ? 3 : 2;
}

function checkResearchSources(topic: string, sources: ResearchSource[]): void {
  const required = requiredSourceCount(isSensitiveNewsTopic(topic));
  if (sources.length < required || !hasMultiplePublishers(sources, required)) {
    throw new ResearchUnavailableError(
      `Research could not be completed because fewer than ${required} independent, vetted publishers were available. No article was generated.`,
    );
  }
  if (isHighRiskTopic(topic) && !hasPrimarySource(sources)) {
    throw new ResearchUnavailableError(
      "Research could not find a primary or official source for this sensitive topic. No article was generated.",
    );
  }
  if (sources.filter((source) => source.excerpt.trim().length >= 30).length < required) {
    throw new ResearchUnavailableError("Research results did not include enough source detail to verify the topic. No article was generated.");
  }
}

export async function researchTrend(
  trendId: string,
  options: { refresh?: boolean; articleId?: string } = {},
): Promise<ResearchRunResult> {
  requirePersistentDatabase();
  const trend = await prisma.trend.findUnique({ where: { id: trendId } });
  if (!trend) throw new NotFoundServiceError("Trend not found.");
  if (trend.status === "IGNORED" || trend.status === "EXPIRED") {
    throw new NewsroomServiceError("This trend is ignored or expired and cannot be researched. Refresh trends to reactivate it.", "trend_not_active", 409);
  }

  if (options.articleId) {
    const article = await prisma.post.findUnique({ where: { id: options.articleId }, select: { id: true, trendId: true, status: true } });
    if (!article || article.trendId !== trend.id || article.status !== "DRAFT") {
      throw new NewsroomServiceError("Sources can only be added to the matching AI-generated draft.", "invalid_article", 400);
    }
  }

  const cached = validCachedResearch(trend.researchData);
  const cacheIsFresh = trend.researchedAt && Date.now() - trend.researchedAt.getTime() < RESEARCH_CACHE_TTL_MS;
  if (cached && cacheIsFresh && !options.refresh) {
    const articleUpdate = options.articleId ? await saveArticleSources(options.articleId, cached.sources) : null;
    return { ...cached, ...(articleUpdate ?? {}) };
  }

  const startedAt = Date.now();
  try {
    const sensitive = isSensitiveNewsTopic(trend.query);
    const searchProvider = createSearchProvider();
    const searchQuery = [
      `"${trend.query}"`,
      "latest news",
      sensitive ? "official statement verified" : "reliable sources",
      new Date().getUTCFullYear(),
      ...(trend.relatedQueries.slice(0, 2).map((query) => `"${query}"`)),
    ].join(" ");
    const webResults = await searchProvider.search({
      query: searchQuery,
      country: trend.country,
      days: 14,
      maxResults: 12,
    });
    const sources = vetWebSearchResults(webResults, new Date(), 10);
    checkResearchSources(trend.query, sources);

    const ai = createAIProvider();
    const synthesis = validateResearchSynthesis(
      await ai.researchTopic({ topic: trend.query, country: trend.country, sensitive, sources }),
      sources,
    );
    const supportedFacts = synthesis.confirmedFacts.length + synthesis.reportedClaims.length;
    if (!synthesis.whatHappened.trim() || supportedFacts === 0) {
      throw new ResearchUnavailableError("Research did not produce any source-backed facts. No article was generated.");
    }

    const result: ResearchResult = {
      ...synthesis,
      topic: trend.query,
      researchedAt: new Date().toISOString(),
      sources,
    };
    const parsed = researchResultSchema.safeParse(result);
    if (!parsed.success) throw new ResearchUnavailableError("Research returned incomplete source metadata. No article was generated.");

    const analysis = analysisFromJson(trend.analysisData);
    const score = calculateOpportunityScore({
      query: trend.query,
      searchVolume: trend.searchVolume,
      searchGrowth: trend.searchGrowth,
      startedAt: trend.startedAt,
      firstSeenAt: trend.firstSeenAt,
      isActive: trend.isActive,
      relatedQueries: trend.relatedQueries,
      searchIntentClarity: analysis?.searchIntentClarity,
      newsworthiness: analysis?.newsworthiness,
      articleUsefulness: analysis?.articleUsefulness,
      credibleSourceCount: sources.length,
    });

    await prisma.trend.update({
      where: { id: trend.id },
      data: {
        researchData: jsonValue(result),
        researchedAt: new Date(result.researchedAt),
        opportunityScore: score.score,
        scoreBreakdown: jsonValue(score),
        recommendation: opportunityRecommendation(score.score, analysis?.recommendation),
        ...(trend.status === "IGNORED" || trend.status === "ARTICLE_GENERATED" || trend.status === "GENERATING"
          ? {}
          : { status: "RESEARCHED" }),
      },
    });

    const articleUpdate = options.articleId ? await saveArticleSources(options.articleId, sources) : null;
    console.info(`[ai-news] research trendId=${trend.id} sourceCount=${sources.length} durationMs=${Date.now() - startedAt}`);
    return { ...result, ...(articleUpdate ?? {}) };
  } catch (error) {
    console.error(`[ai-news] research failed trendId=${trend.id} durationMs=${Date.now() - startedAt}:`, error instanceof Error ? error.message : "unknown error");
    if (error instanceof ResearchUnavailableError || error instanceof NewsroomServiceError) throw error;
    throw error;
  }
}

export async function saveArticleSources(articleId: string, sources: ResearchSource[]): Promise<{ articleContent: string; articleSources: ArticleSourceSummary[] }> {
  const records = sources.map((source) => ({
    articleId,
    title: source.title.slice(0, 500),
    url: source.url,
    urlHash: createHash("sha256").update(source.url).digest("hex"),
    publisher: source.publisher.slice(0, 200),
    publishedAt: source.publishedAt ? new Date(source.publishedAt) : null,
    accessedAt: new Date(source.accessedAt),
    sourceType: source.sourceType,
    priority: source.priority,
  }));
  if (records.length) {
    await prisma.articleSource.createMany({ data: records, skipDuplicates: true });
  }
  const [article, storedSources] = await Promise.all([
    prisma.post.findUnique({ where: { id: articleId }, select: { id: true, status: true, content: true } }),
    prisma.articleSource.findMany({
      where: { articleId },
      orderBy: [{ priority: "asc" }, { publishedAt: "desc" }],
      select: { title: true, url: true, publisher: true, publishedAt: true, sourceType: true, priority: true, accessedAt: true },
    }),
  ]);
  if (!article || article.status !== "DRAFT") {
    throw new NewsroomServiceError("The AI draft is no longer available for source updates.", "invalid_article", 409);
  }

  const sourcesForBody: ResearchSource[] = storedSources.map((source) => ({
    title: source.title,
    url: source.url,
    publisher: source.publisher ?? "Unknown publisher",
    publishedAt: source.publishedAt?.toISOString() ?? null,
    accessedAt: source.accessedAt.toISOString(),
    excerpt: "",
    relevance: 0,
    sourceType: source.sourceType === "OFFICIAL" ? "OFFICIAL" : "NEWS",
    priority: source.priority ?? 2,
  }));
  const sourceHeading = article.content.search(/<h2(?:\s[^>]*)?>\s*Sources\s*<\/h2>/i);
  const articleBody = sourceHeading >= 0 ? article.content.slice(0, sourceHeading).trimEnd() : article.content.trimEnd();
  const updatedContent = sanitizeArticleHtml(`${articleBody}\n${buildSourcesSection(sourcesForBody)}`);
  const updated = await prisma.post.update({ where: { id: articleId }, data: { content: updatedContent }, select: { content: true } });

  return {
    articleContent: updated.content,
    articleSources: storedSources.map((source) => ({
      title: source.title,
      url: source.url,
      publisher: source.publisher,
      publishedAt: source.publishedAt?.toISOString() ?? null,
      sourceType: source.sourceType,
      priority: source.priority,
    })),
  };
}
