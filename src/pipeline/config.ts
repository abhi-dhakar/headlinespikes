import { z } from "zod";

/**
 * Pipeline configuration.
 *
 * Feed registry lives in code (versioned, reviewable); runtime knobs come
 * from env with safe defaults. All values are Zod-validated at startup so a
 * typo fails fast with a readable message instead of mid-run.
 */

export interface FeedSource {
  /** Human label used in logs and `sourceName` fallback. */
  name: string;
  /** RSS/Atom endpoint. */
  url: string;
  /** Category drafts from this feed are filed under (upserted if missing). */
  categorySlug: string;
  categoryName: string;
  enabled?: boolean;
}

/**
 * Configured breaking-news outlets. Add/remove freely — every entry must be
 * reachable within FEED_TIMEOUT_MS or it will be skipped gracefully.
 */
export const FEED_SOURCES: FeedSource[] = [
  {
    name: "Times of India — Top Stories",
    url: "https://timesofindia.indiatimes.com/rssfeedstopstories.cms",
    categorySlug: "top-stories",
    categoryName: "Top Stories",
  },
  {
    name: "Hindustan Times — India News",
    url: "https://www.hindustantimes.com/feeds/rss/india-news/rssfeed.xml",
    categorySlug: "top-stories",
    categoryName: "Top Stories",
  },
  {
    name: "NDTV — Top Stories",
    url: "https://feeds.feedburner.com/ndtvnews-top-stories",
    categorySlug: "top-stories",
    categoryName: "Top Stories",
  },
  {
    name: "BBC News — World",
    url: "https://feeds.bbci.co.uk/news/world/rss.xml",
    categorySlug: "top-stories",
    categoryName: "Top Stories",
  },
  {
    name: "The Verge",
    url: "https://www.theverge.com/rss/index.xml",
    categorySlug: "technology",
    categoryName: "Technology",
  },
  {
    name: "TechCrunch",
    url: "https://techcrunch.com/feed/",
    categorySlug: "technology",
    categoryName: "Technology",
  },
];

/** Conservative fallback/custom tags used when Google Trends is unreachable. */
export const DEFAULT_CUSTOM_KEYWORDS = [
  "isro",
  "sensex",
  "nifty",
  "supreme court",
  "election commission",
  "ai mission",
  "data protection",
  "monsoon",
  "budget",
  "india",
];

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL must point at PostgreSQL"),

  /** Hard per-request timeout for every external fetch (spec: 5 s). */
  FEED_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(5000),
  /** Exponential-backoff retry budget per URL. */
  FEED_MAX_RETRIES: z.coerce.number().int().min(0).max(6).default(3),
  FEED_BACKOFF_BASE_MS: z.coerce.number().int().min(100).max(10000).default(500),
  FEED_BACKOFF_MAX_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  /** Politeness delay between consecutive external feed requests. */
  FEED_MIN_DELAY_MS: z.coerce.number().int().min(0).max(10000).default(750),

  /** Google Trends daily-trending RSS (keyword spike source). */
  TRENDS_ENABLED: z.enum(["true", "false"]).default("true"),
  TRENDS_GEO: z.string().min(2).max(8).default("IN"),
  TRENDS_MAX_KEYWORDS: z.coerce.number().int().min(1).max(100).default(40),

  /** Extra/override spike tags, comma-separated (merged with Trends). */
  TRENDING_KEYWORDS: z.string().default(""),

  /** Max feed items inspected per source per run. */
  PIPELINE_MAX_ITEMS_PER_FEED: z.coerce.number().int().min(1).max(100).default(40),

  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
});

export interface PipelineConfig extends z.infer<typeof envSchema> {
  /** Custom spike tags (from TRENDING_KEYWORDS, else conservative defaults). */
  customKeywords: string[];
  /** CLI `--dry-run`: read-only — match & de-dupe, but write nothing. */
  dryRun: boolean;
}

export function loadConfig(argv: string[] = process.argv.slice(2)): PipelineConfig {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(env)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid pipeline environment:\n${details}`);
  }

  const customKeywords = (parsed.data.TRENDING_KEYWORDS || "")
    .split(",")
    .map((keyword) => keyword.trim())
    .filter(Boolean);

  return {
    ...parsed.data,
    customKeywords:
      customKeywords.length > 0 ? customKeywords : DEFAULT_CUSTOM_KEYWORDS,
    dryRun: argv.includes("--dry-run") || process.env.DRY_RUN === "true",
  };
}
