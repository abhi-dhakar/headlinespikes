import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

import type { AdminUser } from "@/auth";
import { prisma } from "@/lib/prisma";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { slugify } from "@/lib/utils";

import { createAIProvider, hasAIProviderConfiguration } from "./openai-compatible-provider";
import { buildDraftPostFields } from "./article-draft";
import { DuplicateStoryError, GenerationConflictError, NewsroomServiceError, NotFoundServiceError, ResearchUnavailableError } from "./errors";
import { isTrendExpired, normalizeTrendQuery, topicSimilarity } from "./normalization";
import { researchTrend } from "./research-service";
import { researchResultSchema } from "./schemas";
import { validateClaimVerification, validateGeneratedArticle } from "./validation";
import type { DuplicateCandidate, ResearchResult, ResearchSource, TrendAnalysis } from "./types";

interface DraftRequestOptions {
  user: Pick<AdminUser, "email" | "name">;
  desiredLength?: "short" | "standard" | "long";
  categoryId?: string;
  allowDuplicate?: boolean;
}

export interface CreatedDraft {
  id: string;
  slug: string;
  title: string;
  status: string;
  duplicateOverrideUsed: boolean;
}

function requirePersistentDatabase(): void {
  if (process.env.MOCK_DB === "1") {
    throw new NewsroomServiceError(
      "Article generation needs the configured PostgreSQL database. The MOCK_DB preview is read-only for newsroom trends.",
      "database_unavailable",
      503,
    );
  }
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function cachedResearch(value: Prisma.JsonValue | null): ResearchResult | null {
  const parsed = researchResultSchema.safeParse(value);
  return parsed.success ? parsed.data as ResearchResult : null;
}

function analysisFromJson(value: Prisma.JsonValue | null): TrendAnalysis | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const candidate = value as Record<string, unknown>;
  if (
    typeof candidate.category === "string" &&
    typeof candidate.recommendation === "string" &&
    typeof candidate.rationale === "string" &&
    typeof candidate.searchIntentClarity === "number" &&
    typeof candidate.newsworthiness === "number" &&
    typeof candidate.articleUsefulness === "number"
  ) return candidate as unknown as TrendAnalysis;
  return undefined;
}

async function findPossibleDuplicate(topic: string): Promise<{ candidate: DuplicateCandidate; confidence: number } | null> {
  const posts = await prisma.post.findMany({
    where: {
      status: { not: "REJECTED" },
      publishedAt: { gte: new Date(Date.now() - 365 * 24 * 60 * 60 * 1_000) },
    },
    orderBy: [{ updatedAt: "desc" }],
    take: 500,
    select: { id: true, title: true, slug: true, status: true, summary: true },
  });
  if (posts.length === 0) return null;

  const candidates = posts
    .map((post) => ({
      candidate: post,
      similarity: topicSimilarity(topic, `${post.title} ${post.summary}`),
    }))
    .sort((a, b) => b.similarity - a.similarity);
  const deterministic = candidates.find((entry) => entry.similarity >= 0.72);
  if (deterministic) return { candidate: deterministic.candidate, confidence: deterministic.similarity };

  // Only run a semantic AI comparison when generation is explicitly requested.
  // Bound the context to a small candidate list to keep cost predictable.
  if (!hasAIProviderConfiguration()) return null;
  const relevant = candidates
    .filter((entry) => entry.similarity > 0 || normalizeTrendQuery(topic).split(" ").length < 3)
    .slice(0, 16)
    .map((entry) => entry.candidate);
  if (relevant.length === 0) return null;

  try {
    const assessment = await createAIProvider().assessDuplicate({
      topic,
      candidates: relevant.map((post) => ({
        id: post.id,
        title: post.title,
        slug: post.slug,
        status: post.status,
        summary: post.summary.slice(0, 300),
      })),
    });
    if (assessment.duplicate && assessment.candidateId && assessment.confidence >= 0.7) {
      const candidate = relevant.find((post) => post.id === assessment.candidateId);
      if (candidate) return { candidate, confidence: assessment.confidence };
    }
  } catch (error) {
    // Lexical matching still runs if the optional semantic comparison is down.
    console.error("[ai-news] semantic duplicate check failed:", error instanceof Error ? error.message : "unknown error");
  }
  return null;
}

async function recoverStaleGeneration(trend: {
  id: string;
  status: string;
  generationStartedAt: Date | null;
  researchedAt: Date | null;
  lastAnalyzedAt: Date | null;
}): Promise<void> {
  if (trend.status !== "GENERATING") return;
  const stuckBefore = new Date(Date.now() - 15 * 60_000);
  if (trend.generationStartedAt && trend.generationStartedAt > stuckBefore) {
    throw new GenerationConflictError();
  }
  await prisma.trend.updateMany({
    where: { id: trend.id, status: "GENERATING", generationStartedAt: { lt: stuckBefore } },
    data: {
      status: trend.researchedAt ? "RESEARCHED" : trend.lastAnalyzedAt ? "ANALYZED" : "NEW",
      generationStartedAt: null,
    },
  });
}

async function acquireGenerationLock(trend: {
  id: string;
  status: string;
  generationStartedAt: Date | null;
  researchedAt: Date | null;
  lastAnalyzedAt: Date | null;
}): Promise<void> {
  await recoverStaleGeneration(trend);
  const updated = await prisma.trend.updateMany({
    where: { id: trend.id, status: { in: ["NEW", "ANALYZED", "RESEARCHED"] } },
    data: { status: "GENERATING", generationStartedAt: new Date() },
  });
  if (updated.count !== 1) throw new GenerationConflictError();
}

async function resolveCategoryId(categoryName: string, selectedCategoryId?: string): Promise<string> {
  if (selectedCategoryId) {
    const selected = await prisma.category.findUnique({ where: { id: selectedCategoryId }, select: { id: true } });
    if (!selected) throw new NewsroomServiceError("Selected article category no longer exists. Refresh the page and try again.", "invalid_category", 400);
    return selected.id;
  }
  const categories = await prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, slug: true } });
  if (!categories.length) throw new NewsroomServiceError("Create at least one article category before generating a draft.", "missing_category", 409);
  const normalized = categoryName.trim().toLowerCase();
  const match = categories.find((category) => category.name.toLowerCase() === normalized || category.slug.toLowerCase() === normalized);
  if (!match) {
    throw new NewsroomServiceError(
      "The AI response selected an unavailable category. Add that category or retry after adjusting the newsroom category list.",
      "invalid_ai_response",
      502,
    );
  }
  return match.id;
}

async function resolveAuthorId(emailInput: string | null, nameInput: string | null): Promise<string> {
  const email = emailInput?.trim().toLowerCase() || "newsroom@headlinespikes.com";
  const author = await prisma.author.upsert({
    where: { email },
    update: {},
    create: {
      email,
      name: nameInput?.trim() || "HeadlineSpikes Newsroom",
      bio: "AI-assisted newsroom draft — reviewed by an editor before publication.",
      avatar: null,
    },
    select: { id: true },
  });
  return author.id;
}

async function resolveUniqueSlug(desired: string): Promise<string> {
  const base = slugify(desired).slice(0, 280) || "news-story";
  for (let suffix = 1; suffix <= 30; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`;
    const existing = await prisma.post.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing) return candidate;
  }
  return `${base.slice(0, 250)}-${Date.now().toString(36)}`;
}

function selectedSources(articleUrls: string[], sources: ResearchSource[]): ResearchSource[] {
  const byUrl = new Map(sources.map((source) => [source.url, source]));
  const selected = [...new Set(articleUrls)].map((url) => byUrl.get(url)).filter((source): source is ResearchSource => Boolean(source));
  if (selected.length < 2) {
    throw new ResearchUnavailableError("The draft could not retain two verified citations. No article was generated.");
  }
  return selected;
}

export async function generateDraftFromTrend(
  trendId: string,
  options: DraftRequestOptions,
): Promise<CreatedDraft> {
  requirePersistentDatabase();
  const trend = await prisma.trend.findUnique({ where: { id: trendId } });
  if (!trend) throw new NotFoundServiceError("Trend not found.");
  if (trend.status === "IGNORED") throw new NewsroomServiceError("This trend was ignored. Restore it in the status filter before generating.", "trend_ignored", 409);
  if (trend.status === "EXPIRED" || !trend.isActive || isTrendExpired(trend.lastSeenAt)) {
    throw new NewsroomServiceError("This trend is no longer active. Refresh trends before generating an article.", "trend_expired", 409);
  }

  const existingDraft = await prisma.post.findUnique({
    where: { trendId },
    select: { id: true, slug: true, title: true, status: true },
  });
  if (existingDraft) {
    await prisma.trend.update({ where: { id: trendId }, data: { status: "ARTICLE_GENERATED", generationStartedAt: null } });
    return { id: existingDraft.id, slug: existingDraft.slug, title: existingDraft.title, status: existingDraft.status, duplicateOverrideUsed: false };
  }

  const duplicate = await findPossibleDuplicate(trend.query);
  if (duplicate && !options.allowDuplicate) {
    throw new DuplicateStoryError(duplicate.candidate, duplicate.confidence);
  }

  if (!hasAIProviderConfiguration()) {
    throw new NewsroomServiceError("AI writing is not configured. Set AI_API_KEY on the server before generating an article.", "ai_not_configured", 503);
  }

  await acquireGenerationLock(trend);
  const startedAt = Date.now();
  let draftCreated = false;
  let researchCompleted = Boolean(trend.researchedAt);
  try {
    const research = cachedResearch(trend.researchData) ?? await researchTrend(trend.id);
    researchCompleted = true;
    const categories = await prisma.category.findMany({ orderBy: { name: "asc" }, select: { name: true } });
    const ai = createAIProvider();
    const generated = validateGeneratedArticle(
      await ai.generateArticle({
        topic: trend.query,
        country: trend.country,
        research,
        sources: research.sources,
        categories: categories.map((category) => category.name),
        desiredLength: options.desiredLength ?? "standard",
      }),
      research.sources,
    );
    const citations = selectedSources(generated.sourceUrls, research.sources);

    const verification = validateClaimVerification(
      await ai.verifyClaims({
        title: generated.title,
        content: generated.content,
        research,
        sources: research.sources,
      }),
      research.sources,
    );
    await prisma.trend.update({ where: { id: trend.id }, data: { verificationData: jsonValue(verification) } });
    if (!verification.safeToDraft || verification.unresolvedIssues.length > 0) {
      throw new ResearchUnavailableError("AI claim verification found unsupported or unresolved factual claims. No article was generated; review the research and retry after stronger sourcing.");
    }

    const categoryId = await resolveCategoryId(generated.category || trend.category || "", options.categoryId);
    const authorId = await resolveAuthorId(options.user.email, options.user.name);
    const uniqueSlug = await resolveUniqueSlug(generated.slug || generated.title);
    const sourceHashes = citations.map((source) => createHash("sha256").update(source.url).digest("hex"));
    const draftFields = buildDraftPostFields({
      article: generated,
      selectedSources: citations,
      categoryId,
      authorId,
      trendId,
      uniqueSlug,
      sourceHashes,
    });

    const created = await prisma.post.create({
      data: {
        title: draftFields.title,
        slug: draftFields.slug,
        subtitle: draftFields.subtitle,
        summary: draftFields.summary,
        content: sanitizeArticleHtml(draftFields.content),
        tldr: draftFields.tldr,
        matchedKeywords: draftFields.matchedKeywords,
        tags: draftFields.tags,
        seoTitle: draftFields.seoTitle,
        metaDescription: draftFields.metaDescription,
        categoryId: draftFields.categoryId,
        authorId: draftFields.authorId,
        trendId: draftFields.trendId,
        status: "DRAFT",
        isTrending: false,
        showInHero: false,
        viewCount: 0,
        articleSources: { create: draftFields.articleSources },
      },
      select: { id: true, slug: true, title: true, status: true },
    });
    draftCreated = true;

    await prisma.trend.update({
      where: { id: trend.id },
      data: { status: "ARTICLE_GENERATED", generationStartedAt: null },
    });

    console.info(`[ai-news] article-draft id=${created.id} trendId=${trend.id} sourceCount=${citations.length} durationMs=${Date.now() - startedAt} status=${created.status}`);
    return {
      id: created.id,
      slug: created.slug,
      title: created.title,
      status: "DRAFT",
      duplicateOverrideUsed: Boolean(duplicate && options.allowDuplicate),
    };
  } catch (error) {
    if (draftCreated) {
      const saved = await prisma.post.findUnique({ where: { trendId }, select: { id: true, slug: true, title: true } }).catch(() => null);
      if (saved) {
        await prisma.trend.updateMany({ where: { id: trendId }, data: { status: "ARTICLE_GENERATED", generationStartedAt: null } }).catch(() => undefined);
        return { id: saved.id, slug: saved.slug, title: saved.title, status: "DRAFT", duplicateOverrideUsed: Boolean(duplicate && options.allowDuplicate) };
      }
    }
    const nextStatus = researchCompleted ? "RESEARCHED" : trend.lastAnalyzedAt ? "ANALYZED" : "NEW";
    await prisma.trend.updateMany({
      where: { id: trendId, status: "GENERATING" },
      data: { status: nextStatus, generationStartedAt: null },
    }).catch((recoveryError) => {
      console.error(`[ai-news] generation-lock-recovery failed trendId=${trendId}:`, recoveryError instanceof Error ? recoveryError.message : "unknown error");
    });
    console.error(`[ai-news] article-generation failed trendId=${trendId} durationMs=${Date.now() - startedAt}:`, error instanceof Error ? error.message : "unknown error");
    throw error;
  }
}
