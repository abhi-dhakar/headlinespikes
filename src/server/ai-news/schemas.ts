import { z } from "zod";

const externalUrl = z
  .string()
  .url()
  .max(2_048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
    } catch {
      return false;
    }
  }, "Must be an absolute HTTP(S) URL");

const boundedText = (max: number) => z.string().trim().min(1).max(max);

export const trendAnalysisSchema = z.object({
  searchIntentClarity: z.number().int().min(0).max(100),
  newsworthiness: z.number().int().min(0).max(100),
  articleUsefulness: z.number().int().min(0).max(100),
  category: boundedText(80),
  recommendation: boundedText(300),
  rationale: boundedText(500),
});

export const sourcedFactSchema = z.object({
  text: boundedText(700),
  status: z.enum(["CONFIRMED", "REPORTED", "UNCONFIRMED", "CONTESTED"]),
  sourceUrls: z.array(externalUrl).max(8),
}).superRefine((fact, context) => {
  if ((fact.status === "CONFIRMED" || fact.status === "REPORTED") && fact.sourceUrls.length === 0) {
    context.addIssue({ code: "custom", path: ["sourceUrls"], message: "Confirmed/reported facts need at least one source." });
  }
});

export const researchSynthesisSchema = z.object({
  whatHappened: z.string().trim().max(1_200),
  when: z.string().trim().max(500),
  where: z.string().trim().max(500),
  entities: z.array(boundedText(160)).max(20),
  confirmedFacts: z.array(sourcedFactSchema).max(20),
  reportedClaims: z.array(sourcedFactSchema).max(20),
  unconfirmedClaims: z.array(sourcedFactSchema).max(20),
  conflicts: z.array(z.object({
    issue: boundedText(400),
    versions: z.array(z.object({
      account: boundedText(600),
      sourceUrls: z.array(externalUrl).min(1).max(8),
    })).min(2).max(6),
  })).max(12),
  latestDevelopments: z.array(sourcedFactSchema).max(12),
  quotes: z.array(z.object({
    quote: boundedText(500),
    speaker: boundedText(160),
    sourceUrl: externalUrl,
  })).max(8),
});

export const researchResultSchema = researchSynthesisSchema.extend({
  topic: boundedText(300),
  researchedAt: z.string().datetime(),
  sources: z.array(z.object({
    title: boundedText(500),
    url: externalUrl,
    publisher: boundedText(200),
    publishedAt: z.string().datetime().nullable(),
    accessedAt: z.string().datetime(),
    excerpt: z.string().max(2_000),
    relevance: z.number().min(0).max(1),
    sourceType: z.enum(["OFFICIAL", "NEWS"]),
    priority: z.number().int().min(1).max(10),
  })).min(2).max(12),
});

export const generatedArticleSchema = z.object({
  title: boundedText(240),
  subtitle: boundedText(300),
  summary: boundedText(500),
  content: z.string().trim().min(200).max(40_000),
  tldr: z.array(boundedText(180)).min(1).max(3),
  keywords: z.array(boundedText(60)).min(1).max(10),
  tags: z.array(boundedText(40)).max(10),
  seoTitle: boundedText(70),
  metaDescription: boundedText(180),
  slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  category: boundedText(80),
  sourceUrls: z.array(externalUrl).min(2).max(8),
});

export const seoFieldsSchema = z.object({
  seoTitle: boundedText(70),
  metaDescription: boundedText(180),
  slug: z.string().trim().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

export const claimVerificationSchema = z.object({
  safeToDraft: z.boolean(),
  checks: z.array(z.object({
    claim: boundedText(700),
    status: z.enum(["CONFIRMED", "REPORTED", "UNCONFIRMED", "CONTESTED"]),
    sourceUrls: z.array(externalUrl).max(8),
    explanation: z.string().trim().max(500),
  }).superRefine((check, context) => {
    if (["CONFIRMED", "REPORTED", "CONTESTED"].includes(check.status) && check.sourceUrls.length === 0) {
      context.addIssue({ code: "custom", path: ["sourceUrls"], message: "Verified, reported or contested claims need citations." });
    }
  })).min(1).max(30),
  unresolvedIssues: z.array(boundedText(400)).max(20),
});

export const duplicateAssessmentSchema = z.object({
  duplicate: z.boolean(),
  candidateId: z.string().min(1).max(100).nullable(),
  confidence: z.number().min(0).max(1),
  rationale: boundedText(400),
});

export const regeneratedSectionSchema = z.object({
  text: z.string().trim().min(1).max(8_000),
  bullets: z.array(boundedText(180)).max(3).optional(),
});

export const trendListQuerySchema = z.object({
  country: z.string().trim().regex(/^[A-Za-z]{2}$/).optional(),
  range: z.enum(["24h", "7d", "30d", "all"]).optional(),
  category: z.string().trim().max(80).optional(),
  minVolume: z.coerce.number().int().min(0).max(2_000_000_000).optional(),
  status: z.enum(["NEW", "ANALYZED", "RESEARCHED", "GENERATING", "ARTICLE_GENERATED", "IGNORED", "EXPIRED", "ALL"]).optional(),
  sort: z.enum(["score", "volume", "freshness", "momentum"]).optional(),
});

export const trendRefreshBodySchema = z.object({
  country: z.string().trim().regex(/^[A-Za-z]{2}$/).optional(),
});

export const trendIdBodySchema = z.object({
  trendId: z.string().trim().min(1).max(100),
});

export const researchBodySchema = trendIdBodySchema.extend({
  refresh: z.boolean().optional(),
  articleId: z.string().trim().min(1).max(100).optional(),
});

export const generateBodySchema = trendIdBodySchema.extend({
  categoryId: z.string().trim().min(1).max(100).optional(),
  desiredLength: z.enum(["short", "standard", "long"]).optional(),
  allowDuplicate: z.boolean().optional(),
});

export const regenerateBodySchema = z.object({
  section: z.enum(["article", "headline", "summary", "tldr", "introduction", "paragraph", "seo"]),
  paragraphIndex: z.number().int().min(0).max(100).optional(),
}).superRefine((value, context) => {
  if (value.section === "paragraph" && value.paragraphIndex === undefined) {
    context.addIssue({ code: "custom", path: ["paragraphIndex"], message: "Select a paragraph to regenerate." });
  }
});

export type TrendAnalysisInput = z.infer<typeof trendAnalysisSchema>;
export type ResearchSynthesisInput = z.infer<typeof researchSynthesisSchema>;
export type GeneratedArticleInput = z.infer<typeof generatedArticleSchema>;
export type SEOFieldsInput = z.infer<typeof seoFieldsSchema>;
export type ClaimVerificationInput = z.infer<typeof claimVerificationSchema>;
export type DuplicateAssessmentInput = z.infer<typeof duplicateAssessmentSchema>;
