-- AI-assisted newsroom: trend discovery, explainable analysis, research cache,
-- generated draft metadata, and durable article citations.
CREATE TYPE "trend_status" AS ENUM (
  'NEW',
  'ANALYZED',
  'RESEARCHED',
  'GENERATING',
  'ARTICLE_GENERATED',
  'IGNORED',
  'EXPIRED'
);

ALTER TABLE "posts"
  ADD COLUMN "subtitle" VARCHAR(300),
  ADD COLUMN "seoTitle" VARCHAR(70),
  ADD COLUMN "metaDescription" VARCHAR(180),
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "trendId" TEXT;

CREATE TABLE "trends" (
  "id" TEXT NOT NULL,
  "query" VARCHAR(300) NOT NULL,
  "normalizedQuery" VARCHAR(300) NOT NULL,
  "searchVolume" INTEGER,
  "searchGrowth" DOUBLE PRECISION,
  "searchGrowthIsEstimate" BOOLEAN NOT NULL DEFAULT false,
  "startedAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "relatedQueries" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "country" VARCHAR(2) NOT NULL DEFAULT 'IN',
  "category" VARCHAR(80),
  "source" VARCHAR(100) NOT NULL DEFAULT 'google-trends-rss',
  "opportunityScore" INTEGER NOT NULL DEFAULT 0,
  "scoreBreakdown" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "recommendation" TEXT,
  "analysisData" JSONB,
  "researchData" JSONB,
  "verificationData" JSONB,
  "status" "trend_status" NOT NULL DEFAULT 'NEW',
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastAnalyzedAt" TIMESTAMP(3),
  "researchedAt" TIMESTAMP(3),
  "generationStartedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "trends_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "trend_provider_cache" (
  "country" VARCHAR(2) NOT NULL,
  "payload" JSONB NOT NULL,
  "source" VARCHAR(100) NOT NULL,
  "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "trend_provider_cache_pkey" PRIMARY KEY ("country")
);

CREATE TABLE "article_sources" (
  "id" TEXT NOT NULL,
  "articleId" TEXT NOT NULL,
  "title" VARCHAR(500) NOT NULL,
  "url" VARCHAR(2048) NOT NULL,
  "urlHash" VARCHAR(64) NOT NULL,
  "publisher" VARCHAR(200),
  "publishedAt" TIMESTAMP(3),
  "accessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sourceType" VARCHAR(40) NOT NULL DEFAULT 'NEWS',
  "priority" INTEGER,
  CONSTRAINT "article_sources_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "posts_trendId_key" ON "posts"("trendId");
CREATE UNIQUE INDEX "trends_country_normalizedQuery_key" ON "trends"("country", "normalizedQuery");
CREATE INDEX "trend_country_seen_idx" ON "trends"("country", "lastSeenAt" DESC);
CREATE INDEX "trend_opportunity_idx" ON "trends"("status", "opportunityScore" DESC, "lastSeenAt" DESC);
CREATE INDEX "trend_status_updated_idx" ON "trends"("status", "updatedAt" DESC);
CREATE UNIQUE INDEX "article_sources_articleId_urlHash_key" ON "article_sources"("articleId", "urlHash");
CREATE INDEX "article_source_date_idx" ON "article_sources"("articleId", "publishedAt" DESC);

ALTER TABLE "posts"
  ADD CONSTRAINT "posts_trendId_fkey"
  FOREIGN KEY ("trendId") REFERENCES "trends"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "article_sources"
  ADD CONSTRAINT "article_sources_articleId_fkey"
  FOREIGN KEY ("articleId") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
