import { slugify } from "@/lib/utils";

import { claimVerificationSchema, duplicateAssessmentSchema, generatedArticleSchema, researchSynthesisSchema, seoFieldsSchema, trendAnalysisSchema } from "./schemas";
import { hasMultiplePublishers, hasPrimarySource } from "./source-quality";
import type { ResearchSource } from "./types";

export class InvalidAIResponseError extends Error {
  readonly code = "invalid_ai_response";
  readonly status = 502;

  constructor(message = "The AI provider returned an invalid response. Retry or review the topic manually.") {
    super(message);
    this.name = "InvalidAIResponseError";
  }
}

/** Extract JSON from plain responses and the common ```json fenced variant. */
export function parseJsonObject(content: string): unknown {
  const cleaned = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned) as unknown;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as unknown;
      } catch {
        // Fall through to the typed error below.
      }
    }
  }
  throw new InvalidAIResponseError("AI response was not valid JSON. No draft was created.");
}

function canonicalSourceUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function assertResearchSourceReferences(
  references: string[],
  sources: ResearchSource[],
): void {
  const allowed = new Set(sources.map((source) => canonicalSourceUrl(source.url)).filter(Boolean));
  for (const reference of references) {
    const canonical = canonicalSourceUrl(reference);
    if (!canonical || !allowed.has(canonical)) {
      throw new InvalidAIResponseError("AI returned a source URL that was not present in the research results. No draft was created.");
    }
  }
}

export function validateTrendAnalysis(value: unknown) {
  const parsed = trendAnalysisSchema.safeParse(value);
  if (!parsed.success) throw new InvalidAIResponseError("AI trend analysis did not match the required schema.");
  return parsed.data;
}

export function validateResearchSynthesis(value: unknown, sources: ResearchSource[]) {
  const parsed = researchSynthesisSchema.safeParse(value);
  if (!parsed.success) throw new InvalidAIResponseError("AI research output did not match the required schema.");
  const references = [
    ...parsed.data.confirmedFacts,
    ...parsed.data.reportedClaims,
    ...parsed.data.unconfirmedClaims,
    ...parsed.data.latestDevelopments,
  ].flatMap((fact) => fact.sourceUrls);
  for (const conflict of parsed.data.conflicts) {
    references.push(...conflict.versions.flatMap((version) => version.sourceUrls));
  }
  references.push(...parsed.data.quotes.map((quote) => quote.sourceUrl));
  assertResearchSourceReferences(references, sources);

  const byUrl = new Map(sources.map((source) => [canonicalSourceUrl(source.url), source]));
  for (const fact of parsed.data.confirmedFacts) {
    if (fact.status !== "CONFIRMED") continue;
    const citedSources = fact.sourceUrls
      .map((url) => byUrl.get(canonicalSourceUrl(url)))
      .filter((source): source is ResearchSource => Boolean(source));
    if (!hasPrimarySource(citedSources) && !hasMultiplePublishers(citedSources, 2)) {
      throw new InvalidAIResponseError("A fact was marked CONFIRMED without a primary source or two independent publishers. No draft was created.");
    }
  }
  for (const quote of parsed.data.quotes) {
    const source = byUrl.get(canonicalSourceUrl(quote.sourceUrl));
    if (!source || !source.excerpt.includes(quote.quote)) {
      throw new InvalidAIResponseError("A quoted passage could not be matched to the source excerpt. No draft was created.");
    }
  }
  return parsed.data;
}

export function validateGeneratedArticle(value: unknown, sources: ResearchSource[]) {
  const parsed = generatedArticleSchema.safeParse(value);
  if (!parsed.success) throw new InvalidAIResponseError("AI article output did not match the required schema. No draft was created.");
  if (!parsed.data.title.trim() || !parsed.data.content.trim()) {
    throw new InvalidAIResponseError("AI article title or body was empty. No draft was created.");
  }
  if (parsed.data.tldr.length > 3) {
    throw new InvalidAIResponseError("AI article included more than three TL;DR bullets.");
  }
  assertResearchSourceReferences(parsed.data.sourceUrls, sources);
  const uniqueUrls = new Set(parsed.data.sourceUrls.map(canonicalSourceUrl));
  if (uniqueUrls.size < 2) {
    throw new InvalidAIResponseError("Generated article must cite at least two distinct verified sources.");
  }
  return parsed.data;
}

export function validateSEOFields(value: unknown) {
  const parsed = seoFieldsSchema.safeParse(value);
  if (!parsed.success) throw new InvalidAIResponseError("AI SEO metadata did not match the required schema.");
  return parsed.data;
}

export function validateClaimVerification(value: unknown, sources: ResearchSource[]) {
  const parsed = claimVerificationSchema.safeParse(value);
  if (!parsed.success) throw new InvalidAIResponseError("AI claim verification did not match the required schema.");
  assertResearchSourceReferences(parsed.data.checks.flatMap((check) => check.sourceUrls), sources);
  return parsed.data;
}

export function validateDuplicateAssessment(value: unknown, candidateIds: string[]) {
  const parsed = duplicateAssessmentSchema.safeParse(value);
  if (!parsed.success) throw new InvalidAIResponseError("AI duplicate check did not match the required schema.");
  if (parsed.data.candidateId && !candidateIds.includes(parsed.data.candidateId)) {
    throw new InvalidAIResponseError("AI duplicate check referred to an unknown article.");
  }
  if (!parsed.data.duplicate && parsed.data.candidateId) {
    throw new InvalidAIResponseError("AI duplicate check returned an inconsistent candidate.");
  }
  return parsed.data;
}

function truncateAtWord(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const cut = value.slice(0, maxLength + 1);
  const wordBoundary = cut.lastIndexOf(" ");
  return (wordBoundary > Math.floor(maxLength * 0.7) ? cut.slice(0, wordBoundary) : value.slice(0, maxLength)).trim();
}

export function createSEOFallbacks(input: {
  title: string;
  summary: string;
  seoTitle?: string | null;
  metaDescription?: string | null;
  slug?: string | null;
}): { seoTitle: string; metaDescription: string; slug: string } {
  const title = input.title.trim().replace(/\s+/g, " ");
  const seoTitle = truncateAtWord((input.seoTitle?.trim() || title).replace(/\s+/g, " "), 60);
  const descriptionSource = (input.metaDescription?.trim() || input.summary.trim()).replace(/\s+/g, " ");
  const metaDescription = truncateAtWord(descriptionSource, 160).slice(0, 180);
  const slug = (input.slug?.trim() && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.slug.trim())
    ? input.slug.trim()
    : slugify(title)
  ).slice(0, 100).replace(/-+$/g, "");
  return { seoTitle, metaDescription, slug: slug || "article" };
}
