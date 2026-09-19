import Parser from "rss-parser";

import type { PipelineConfig } from "./config";
import { fetchWithRetry } from "./http";
import type { Logger } from "./logger";

/**
 * Keyword spike source.
 *
 * Primary: Google Trends "daily trending searches" RSS for the configured
 * geo — real-time signal, same format as any other feed, fetched through the
 * same timeout/backoff layer.
 *
 * Fallback/override: custom tags from `TRENDING_KEYWORDS` (comma-separated)
 * or a conservative built-in list. The two sets are MERGED — Trends adds
 * real-time spikes, custom tags guarantee the pipeline still matches when
 * Google is unreachable (degrades gracefully, never hard-fails).
 */

export interface KeywordSet {
  /** Normalised (lower-cased) unique keywords. */
  keywords: string[];
  trendsCount: number;
  customCount: number;
  trendsOk: boolean;
}

const trendsParser = new Parser({});

function normalizeKeyword(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
}

export async function fetchGoogleTrendsKeywords(
  config: PipelineConfig,
  logger: Logger,
): Promise<string[]> {
  const url = `https://trends.google.com/trending/rss?geo=${encodeURIComponent(config.TRENDS_GEO)}`;
  const response = await fetchWithRetry(url, {
    timeoutMs: config.FEED_TIMEOUT_MS,
    maxRetries: 1, // Trends is a bonus signal; don't slow the run down.
    baseDelayMs: config.FEED_BACKOFF_BASE_MS,
    maxDelayMs: config.FEED_BACKOFF_MAX_MS,
    logger,
  });

  const xml = await response.text();
  const feed = await trendsParser.parseString(xml);

  const keywords = feed.items
    .map((item) => normalizeKeyword(item.title ?? ""))
    .filter((keyword) => keyword.length >= 2 && keyword.length <= 60);

  return [...new Set(keywords)].slice(0, config.TRENDS_MAX_KEYWORDS);
}

export async function loadTrendingKeywords(
  config: PipelineConfig,
  logger: Logger,
): Promise<KeywordSet> {
  const custom = config.customKeywords.map(normalizeKeyword).filter((keyword) => keyword.length >= 2);

  let trends: string[] = [];
  let trendsOk = false;

  if (config.TRENDS_ENABLED === "true") {
    try {
      trends = await fetchGoogleTrendsKeywords(config, logger);
      trendsOk = true;
      logger.info(
        `google trends (${config.TRENDS_GEO}) delivered ${trends.length} spike keywords`,
        trends.slice(0, 10),
      );
    } catch (error) {
      logger.warn(
        `google trends unavailable (${error instanceof Error ? error.message : "unknown"}) — falling back to custom tags`,
      );
    }
  } else {
    logger.info("google trends disabled by config — using custom tags only");
  }

  const keywords = [...new Set([...trends, ...custom])];
  logger.info(`active keyword set: ${keywords.length} unique (${trends.length} trends + ${custom.length} custom)`);

  return { keywords, trendsCount: trends.length, customCount: custom.length, trendsOk };
}
