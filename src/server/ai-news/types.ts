export type TrendLifecycleStatus =
  | "NEW"
  | "ANALYZED"
  | "RESEARCHED"
  | "GENERATING"
  | "ARTICLE_GENERATED"
  | "IGNORED"
  | "EXPIRED";

export interface ProviderTrend {
  query: string;
  normalizedQuery: string;
  searchVolume: number | null;
  /** Provider-reported percentage, or a marked snapshot estimate. */
  searchGrowth: number | null;
  searchGrowthIsEstimate?: boolean;
  startedAt: string | null;
  isActive: boolean;
  relatedQueries: string[];
  country: string;
  category: string | null;
  source: string;
}

export interface TrendScoreFactor {
  score: number;
  weight: number;
  contribution: number;
  explanation: string;
}

export interface TrendScoreBreakdown {
  factors: {
    searchVolume: TrendScoreFactor;
    freshness: TrendScoreFactor;
    momentum: TrendScoreFactor;
    searchIntent: TrendScoreFactor;
    newsworthiness: TrendScoreFactor;
    sourceAvailability: TrendScoreFactor;
  };
  articleUsefulness: number;
  adjustments: Array<{ label: string; points: number; explanation: string }>;
  score: number;
  confidence: "PRELIMINARY" | "RESEARCHED";
}

export interface TrendAnalysis {
  searchIntentClarity: number;
  newsworthiness: number;
  articleUsefulness: number;
  category: string;
  recommendation: string;
  rationale: string;
}

export type ClaimStatus = "CONFIRMED" | "REPORTED" | "UNCONFIRMED" | "CONTESTED";

export interface SourcedFact {
  text: string;
  status: ClaimStatus;
  sourceUrls: string[];
}

export interface ResearchConflict {
  issue: string;
  versions: Array<{ account: string; sourceUrls: string[] }>;
}

export interface ResearchQuote {
  quote: string;
  speaker: string;
  sourceUrl: string;
}

export type TrustedSourceType = "OFFICIAL" | "NEWS";

export interface ResearchSource {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string | null;
  accessedAt: string;
  excerpt: string;
  relevance: number;
  sourceType: TrustedSourceType;
  priority: number;
}

export interface ResearchSynthesis {
  whatHappened: string;
  when: string;
  where: string;
  entities: string[];
  confirmedFacts: SourcedFact[];
  reportedClaims: SourcedFact[];
  unconfirmedClaims: SourcedFact[];
  conflicts: ResearchConflict[];
  latestDevelopments: SourcedFact[];
  quotes: ResearchQuote[];
}

export interface ResearchResult extends ResearchSynthesis {
  topic: string;
  researchedAt: string;
  sources: ResearchSource[];
}

export interface GeneratedArticle {
  title: string;
  subtitle: string;
  summary: string;
  content: string;
  tldr: string[];
  keywords: string[];
  tags: string[];
  seoTitle: string;
  metaDescription: string;
  slug: string;
  category: string;
  sourceUrls: string[];
}

export interface SEOFields {
  seoTitle: string;
  metaDescription: string;
  slug: string;
}

export interface ClaimCheck {
  claim: string;
  status: ClaimStatus;
  sourceUrls: string[];
  explanation: string;
}

export interface ClaimVerification {
  safeToDraft: boolean;
  checks: ClaimCheck[];
  unresolvedIssues: string[];
}

export interface DuplicateCandidate {
  id: string;
  title: string;
  slug: string;
  status: string;
  summary: string;
}

export interface DuplicateAssessment {
  duplicate: boolean;
  candidateId: string | null;
  confidence: number;
  rationale: string;
}

export interface TrendRecord extends ProviderTrend {
  id: string;
  opportunityScore: number;
  scoreBreakdown: TrendScoreBreakdown;
  recommendation: string | null;
  status: TrendLifecycleStatus;
  firstSeenAt: string;
  lastSeenAt: string;
  lastAnalyzedAt: string | null;
  researchedAt: string | null;
  generatedArticle: { id: string; title: string; slug: string } | null;
}

export interface TrendListFilters {
  country?: string;
  range?: "24h" | "7d" | "30d" | "all";
  category?: string;
  minVolume?: number;
  status?: TrendLifecycleStatus | "ALL";
  sort?: "score" | "volume" | "freshness" | "momentum";
}

export interface WebSearchResult {
  title: string;
  url: string;
  publisher: string;
  publishedAt: string | null;
  excerpt: string;
  relevance: number;
  sourceType?: TrustedSourceType | "OTHER";
  priority?: number;
}
