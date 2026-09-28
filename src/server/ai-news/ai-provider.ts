import type {
  ClaimVerification,
  DuplicateAssessment,
  DuplicateCandidate,
  GeneratedArticle,
  ResearchSource,
  ResearchSynthesis,
  TrendAnalysis,
} from "./types";

export interface TrendAnalysisInput {
  query: string;
  searchVolume: number | null;
  searchGrowth: number | null;
  startedAt: string | null;
  relatedQueries: string[];
  country: string;
  existingCategories: string[];
}

export interface ResearchTopicInput {
  topic: string;
  country: string;
  sensitive: boolean;
  sources: ResearchSource[];
}

export interface GenerateArticleInput {
  topic: string;
  country: string;
  research: ResearchSynthesis;
  sources: ResearchSource[];
  categories: string[];
  desiredLength: "short" | "standard" | "long";
}

export interface VerifyClaimsInput {
  title: string;
  content: string;
  research: ResearchSynthesis;
  sources: ResearchSource[];
}

export interface SEOInput {
  title: string;
  subtitle: string;
  summary: string;
  content: string;
}

export interface RegenerateSectionInput {
  section: "headline" | "summary" | "tldr" | "introduction" | "paragraph";
  topic: string;
  currentText: string;
  research: ResearchSynthesis;
  sources: ResearchSource[];
  paragraphIndex?: number;
}

export interface AIProvider {
  readonly id: string;
  analyzeTrend(input: TrendAnalysisInput): Promise<TrendAnalysis>;
  researchTopic(input: ResearchTopicInput): Promise<ResearchSynthesis>;
  generateArticle(input: GenerateArticleInput): Promise<GeneratedArticle>;
  generateSEO(input: SEOInput): Promise<{ seoTitle: string; metaDescription: string; slug: string }>;
  verifyClaims(input: VerifyClaimsInput): Promise<ClaimVerification>;
  assessDuplicate(input: { topic: string; candidates: DuplicateCandidate[] }): Promise<DuplicateAssessment>;
  regenerateSection(input: RegenerateSectionInput): Promise<{ text: string; bullets?: string[] }>;
}

export function hasAIProviderConfiguration(): boolean {
  return Boolean(process.env.AI_API_KEY?.trim());
}
