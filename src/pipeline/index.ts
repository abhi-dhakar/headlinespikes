import { FEED_SOURCES, loadConfig } from "./config";
import {
  createIngestionContext,
  persistDrafts,
  type IngestCandidate,
} from "./ingest";
import { loadTrendingKeywords } from "./keywords";
import { createLogger, setLogLevel, sleep } from "./logger";
import { findKeywordMatches } from "./matcher";
import { fetchFeed } from "./rss";
import { prisma } from "../lib/prisma";

/**
 * HeadlineSpikes content pipeline — entry point.
 *
 *   npm run pipeline            # full run (writes DRAFT rows)
 *   npm run pipeline:dry        # read-only simulation
 *   npm run pipeline:drafts     # list the editorial draft queue
 *
 * Flow per run:
 *   1. Load trending spike keywords (Google Trends RSS + custom tags).
 *   2. Fetch each configured outlet feed sequentially — 5 s timeout,
 *      exponential-backoff retries, Retry-After honoured, politeness delay
 *      between requests. A failing feed is logged and skipped; the run only
 *      exits non-zero if EVERY feed fails (cron alert signal).
 *   3. Match item titles against the keyword set (whole-phrase, case-folded).
 *   4. De-duplicate against Postgres (sourceUrl unique + title insensitive)
 *      and across feeds within the run.
 *   5. Persist survivors as status=DRAFT under "Newsroom Wire".
 */

interface RunStats {
  feedsOk: number;
  feedsFailed: number;
  itemsFetched: number;
  matched: number;
  duplicates: number;
  created: number;
  errors: number;
}

async function main(): Promise<number> {
  const config = loadConfig();
  setLogLevel(config.LOG_LEVEL);
  const logger = createLogger("main");

  logger.info(
    `pipeline run starting (dryRun=${config.dryRun}, timeout=${config.FEED_TIMEOUT_MS}ms, retries=${config.FEED_MAX_RETRIES}, feeds=${FEED_SOURCES.filter((f) => f.enabled !== false).length})`,
  );

  // 1 ── Trending spike keywords ─────────────────────────────────────────────
  const keywordSet = await loadTrendingKeywords(config, createLogger("keywords"));
  if (keywordSet.keywords.length === 0) {
    logger.error("no keywords available — aborting run");
    return 1;
  }

  // 2–5 ── Feed loop (sequential: polite to outlets, simple rate limiting) ──
  const context = createIngestionContext();
  const stats: RunStats = {
    feedsOk: 0,
    feedsFailed: 0,
    itemsFetched: 0,
    matched: 0,
    duplicates: 0,
    created: 0,
    errors: 0,
  };
  const createdTitles: string[] = [];
  const enabledFeeds = FEED_SOURCES.filter((feed) => feed.enabled !== false);

  for (const [index, feed] of enabledFeeds.entries()) {
    const feedLogger = createLogger(`feed:${feed.name}`);
    try {
      const items = await fetchFeed(feed, config, feedLogger);
      stats.feedsOk += 1;
      stats.itemsFetched += items.length;

      const candidates: IngestCandidate[] = [];
      for (const item of items) {
        const matched = findKeywordMatches(item.title, keywordSet.keywords);
        if (matched.length > 0) {
          candidates.push({ item, feed, matchedKeywords: matched });
        }
      }
      stats.matched += candidates.length;
      feedLogger.info(
        `${items.length} items fetched → ${candidates.length} keyword match(es)`,
      );

      const result = await persistDrafts(candidates, context, config, feedLogger);
      stats.duplicates += result.duplicates;
      stats.created += result.created;
      stats.errors += result.errors;
      createdTitles.push(...result.createdTitles);
    } catch (error) {
      stats.feedsFailed += 1;
      feedLogger.error(
        `skipping feed after retries: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    // Politeness delay between external hosts (skip after the last feed).
    if (index < enabledFeeds.length - 1 && config.FEED_MIN_DELAY_MS > 0) {
      await sleep(config.FEED_MIN_DELAY_MS);
    }
  }

  // ── Report ────────────────────────────────────────────────────────────────
  logger.info("─".repeat(64));
  logger.info(
    `run complete: feeds ${stats.feedsOk} ok / ${stats.feedsFailed} failed · items ${stats.itemsFetched} · matched ${stats.matched} · duplicates ${stats.duplicates} · drafts created ${stats.created} · errors ${stats.errors}`,
  );
  if (createdTitles.length > 0 && !config.dryRun) {
    logger.info("new drafts:", createdTitles.slice(0, 20));
  }
  if (stats.feedsOk === 0) {
    logger.error("all feeds failed — check network/DNS and feed URLs");
    return 1;
  }
  if (stats.errors > 0) {
    logger.warn(`${stats.errors} draft insert(s) failed — see logs above`);
  }
  return 0;
}

main()
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  })
  .catch(async (error) => {
    console.error("[pipeline] fatal:", error);
    try {
      await prisma.$disconnect();
    } catch {
      /* ignore */
    }
    process.exit(1);
  });
