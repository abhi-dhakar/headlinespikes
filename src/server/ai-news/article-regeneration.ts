import "server-only";

import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { slugify } from "@/lib/utils";

import type { RegenerateSectionInput } from "./ai-provider";
import { createAIProvider, hasAIProviderConfiguration } from "./openai-compatible-provider";
import { buildSourcesSection, renderGeneratedArticleBody } from "./article-draft";
import { NewsroomServiceError, NotFoundServiceError, ResearchUnavailableError } from "./errors";
import { researchResultSchema } from "./schemas";
import { researchTrend } from "./research-service";
import { validateClaimVerification, validateGeneratedArticle, validateSEOFields } from "./validation";
import type { ResearchResult, ResearchSource } from "./types";

export interface RegeneratedArticleFields {
  title?: string;
  subtitle?: string;
  summary?: string;
  content?: string;
  tldr?: string[];
  seoTitle?: string | null;
  metaDescription?: string | null;
  slug?: string;
  targetKeywords?: string[];
  tags?: string[];
  sources?: Array<{
    title: string;
    url: string;
    publisher: string | null;
    publishedAt: string | null;
    sourceType: string;
    priority: number | null;
  }>;
}

function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function cachedResearch(value: Prisma.JsonValue | null): ResearchResult | null {
  const parsed = researchResultSchema.safeParse(value);
  return parsed.success ? parsed.data as ResearchResult : null;
}

function bodyParagraphText(html: string, paragraphIndex: number): string {
  const sourcesStart = html.search(/<h2(?:\s[^>]*)?>\s*Sources\s*<\/h2>/i);
  const body = sourcesStart >= 0 ? html.slice(0, sourcesStart) : html;
  const paragraphs = [...body.matchAll(/<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi)];
  const value = paragraphs[paragraphIndex]?.[1];
  if (!value) throw new NewsroomServiceError("The selected paragraph could not be found in this draft.", "paragraph_not_found", 400);
  return value.replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function replaceBodyParagraph(html: string, paragraphIndex: number, replacement: string): string {
  const sourcesStart = html.search(/<h2(?:\s[^>]*)?>\s*Sources\s*<\/h2>/i);
  const body = sourcesStart >= 0 ? html.slice(0, sourcesStart) : html;
  const sourceSection = sourcesStart >= 0 ? html.slice(sourcesStart) : "";
  const paragraphExpression = /<p(?:\s[^>]*)?>[\s\S]*?<\/p>/gi;
  const paragraphs = [...body.matchAll(paragraphExpression)];
  const selected = paragraphs[paragraphIndex];
  if (!selected || selected.index === undefined) {
    throw new NewsroomServiceError("The selected paragraph could not be found in this draft.", "paragraph_not_found", 400);
  }
  const replacementHtml = renderGeneratedArticleBody(replacement);
  const replacementParagraph = replacementHtml.match(/<p(?:\s[^>]*)?>[\s\S]*?<\/p>/i)?.[0]
    ?? `<p>${escapeHtml(replacement)}</p>`;
  const position = selected.index;
  const current = selected[0];
  return `${body.slice(0, position)}${replacementParagraph}${body.slice(position + current.length)}${sourceSection}`;
}

async function uniqueSlug(value: string, postId: string): Promise<string> {
  const base = slugify(value).slice(0, 280) || "news-story";
  for (let suffix = 1; suffix <= 30; suffix += 1) {
    const candidate = suffix === 1 ? base : `${base}-${suffix}`;
    const existing = await prisma.post.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!existing || existing.id === postId) return candidate;
  }
  return `${base.slice(0, 250)}-${Date.now().toString(36)}`;
}

function chooseSources(urls: string[], sources: ResearchSource[]): ResearchSource[] {
  const byUrl = new Map(sources.map((source) => [source.url, source]));
  const chosen = [...new Set(urls)].map((url) => byUrl.get(url)).filter((source): source is ResearchSource => Boolean(source));
  if (chosen.length < 2) throw new ResearchUnavailableError("The regenerated draft did not retain two verified citations.");
  return chosen;
}

function sourceRows(sources: ResearchSource[]) {
  return sources.map((source) => ({
    title: source.title.slice(0, 500),
    url: source.url,
    urlHash: createHash("sha256").update(source.url).digest("hex"),
    publisher: source.publisher,
    publishedAt: source.publishedAt ? new Date(source.publishedAt) : null,
    accessedAt: new Date(source.accessedAt),
    sourceType: source.sourceType,
    priority: source.priority,
  }));
}

function editorSourceRows(rows: Array<{ title: string; url: string; publisher: string | null; publishedAt: Date | null; sourceType: string; priority: number | null }>) {
  return rows.map((source) => ({
    title: source.title,
    url: source.url,
    publisher: source.publisher,
    publishedAt: source.publishedAt?.toISOString() ?? null,
    sourceType: source.sourceType,
    priority: source.priority,
  }));
}

export async function regenerateArticleFields(
  postId: string,
  options: { section: RegenerateSectionInput["section"] | "article" | "seo"; paragraphIndex?: number },
): Promise<RegeneratedArticleFields> {
  if (process.env.MOCK_DB === "1") {
    throw new NewsroomServiceError("Article regeneration needs a configured PostgreSQL database.", "database_unavailable", 503);
  }
  if (!hasAIProviderConfiguration()) {
    throw new NewsroomServiceError("AI writing is not configured. Set AI_API_KEY on the server.", "ai_not_configured", 503);
  }

  const post = await prisma.post.findUnique({
    where: { id: postId },
    include: {
      articleSources: { orderBy: [{ priority: "asc" }, { publishedAt: "desc" }] },
      trend: true,
    },
  });
  if (!post) throw new NotFoundServiceError("Article not found.");
  if (post.status !== "DRAFT") {
    throw new NewsroomServiceError("AI regeneration is only available for unpublished drafts.", "draft_only", 409);
  }
  if (!post.trend) {
    throw new NewsroomServiceError("This article is not linked to an AI trend; use the regular editor instead.", "not_ai_draft", 409);
  }

  const research = cachedResearch(post.trend.researchData) ?? await researchTrend(post.trend.id);
  const sources = research.sources;
  const ai = createAIProvider();
  let changes: Record<string, unknown> = {};

  if (options.section === "seo") {
    const seo = validateSEOFields(await ai.generateSEO({
      title: post.title,
      subtitle: post.subtitle ?? "",
      summary: post.summary,
      content: post.content,
    }));
    const slug = await uniqueSlug(seo.slug, post.id);
    changes = { seoTitle: seo.seoTitle, metaDescription: seo.metaDescription, slug };
  } else if (options.section === "article") {
    const categories = await prisma.category.findMany({ orderBy: { name: "asc" }, select: { name: true } });
    const generated = validateGeneratedArticle(await ai.generateArticle({
      topic: post.trend.query,
      country: post.trend.country,
      research,
      sources,
      categories: categories.map((category) => category.name),
      desiredLength: "standard",
    }), sources);
    const citations = chooseSources(generated.sourceUrls, sources);
    const verification = validateClaimVerification(await ai.verifyClaims({
      title: generated.title,
      content: generated.content,
      research,
      sources,
    }), sources);
    await prisma.trend.update({ where: { id: post.trend.id }, data: { verificationData: jsonValue(verification) } });
    if (!verification.safeToDraft || verification.unresolvedIssues.length > 0) {
      throw new ResearchUnavailableError("Claim verification did not approve the regenerated article. The existing draft was left unchanged.");
    }
    const content = sanitizeArticleHtml([
      renderGeneratedArticleBody(generated.content),
      buildSourcesSection(citations),
    ].filter(Boolean).join("\n"));
    changes = {
      title: generated.title,
      subtitle: generated.subtitle,
      summary: generated.summary,
      content,
      tldr: generated.tldr.slice(0, 3),
      matchedKeywords: generated.keywords,
      tags: generated.tags,
      seoTitle: generated.seoTitle,
      metaDescription: generated.metaDescription,
      slug: await uniqueSlug(generated.slug, post.id),
      articleSources: { deleteMany: {}, create: sourceRows(citations) },
    };
  } else {
    const input: RegenerateSectionInput = {
      section: options.section,
      topic: post.trend.query,
      currentText: options.section === "headline"
        ? post.title
        : options.section === "summary"
          ? post.summary
          : options.section === "tldr"
            ? post.tldr.join("\n")
            : options.section === "introduction"
              ? bodyParagraphText(post.content, 0)
              : options.section === "paragraph"
                ? bodyParagraphText(post.content, options.paragraphIndex ?? 0)
                : post.content,
      research,
      sources,
      paragraphIndex: options.paragraphIndex,
    };
    const regenerated = await ai.regenerateSection(input);

    if (options.section === "headline") {
      changes = { title: regenerated.text.trim().slice(0, 300) };
    } else if (options.section === "summary") {
      changes = { summary: regenerated.text.trim().slice(0, 500), subtitle: regenerated.text.trim().slice(0, 300) };
    } else if (options.section === "tldr") {
      const bullets = (regenerated.bullets?.length ? regenerated.bullets : [regenerated.text])
        .map((item) => item.trim()).filter(Boolean).slice(0, 3);
      if (bullets.length === 0) throw new NewsroomServiceError("AI returned no TL;DR bullets.", "invalid_ai_response", 502);
      changes = { tldr: bullets };
    } else if (options.section === "introduction") {
      changes = { content: sanitizeArticleHtml(replaceBodyParagraph(post.content, 0, regenerated.text)) };
    } else if (options.section === "paragraph") {
      changes = { content: sanitizeArticleHtml(replaceBodyParagraph(post.content, options.paragraphIndex ?? 0, regenerated.text)) };
    }
  }

  if (options.section !== "seo" && options.section !== "article") {
    const candidateTitle = typeof changes.title === "string" ? changes.title : post.title;
    const candidateContent = typeof changes.content === "string" ? changes.content : post.content;
    const candidateSummary = typeof changes.summary === "string" ? changes.summary : post.summary;
    const candidateTldr = Array.isArray(changes.tldr) ? changes.tldr as string[] : post.tldr;
    const verification = validateClaimVerification(await ai.verifyClaims({
      title: candidateTitle,
      content: `${candidateContent}\n\nSummary: ${candidateSummary}\nTL;DR: ${candidateTldr.join("; ")}`,
      research,
      sources,
    }), sources);
    await prisma.trend.update({ where: { id: post.trend.id }, data: { verificationData: jsonValue(verification) } });
    if (!verification.safeToDraft || verification.unresolvedIssues.length > 0) {
      throw new ResearchUnavailableError("Claim verification did not approve this section. The existing draft was left unchanged.");
    }
  }

  const updated = await prisma.post.update({
    where: { id: post.id },
    data: changes as Prisma.PostUpdateInput,
    include: { articleSources: { orderBy: [{ priority: "asc" }, { publishedAt: "desc" }] } },
  });
  console.info(`[ai-news] regenerate section=${options.section} postId=${post.id} status=${updated.status}`);

  return {
    title: updated.title,
    subtitle: updated.subtitle ?? "",
    summary: updated.summary,
    content: updated.content,
    tldr: updated.tldr,
    seoTitle: updated.seoTitle,
    metaDescription: updated.metaDescription,
    slug: updated.slug,
    targetKeywords: updated.matchedKeywords,
    tags: updated.tags,
    sources: editorSourceRows(updated.articleSources),
  };
}
