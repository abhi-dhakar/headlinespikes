import { NextRequest } from "next/server";

import { timingSafeEqualStr } from "@/lib/secure";
import { noStoreJson, newsroomError } from "@/server/ai-news/api-utils";
import { refreshTrendingTopics } from "@/server/ai-news/trend-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

async function runScheduledRefresh(request: NextRequest) {
  const expectedSecret = process.env.TRENDS_CRON_SECRET || process.env.CRON_SECRET;
  if (!expectedSecret) {
    return noStoreJson({
      ok: false,
      error: { code: "cron_disabled", message: "Scheduled trend refresh is disabled until TRENDS_CRON_SECRET or CRON_SECRET is configured." },
    }, 503);
  }
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!provided || !timingSafeEqualStr(provided, expectedSecret)) {
    return noStoreJson({ ok: false, error: { code: "unauthorized", message: "Invalid cron authorization." } }, 401);
  }

  try {
    const result = await refreshTrendingTopics(process.env.TRENDS_DEFAULT_COUNTRY);
    console.info(`[ai-news] scheduled-refresh country=${result.country} fetched=${result.fetched} analyzed=${result.analyzed} cached=${result.cached} stale=${result.stale}`);
    return noStoreJson({
      ok: true,
      data: {
        country: result.country,
        source: result.source,
        fetched: result.fetched,
        analyzed: result.analyzed,
        cached: result.cached,
        stale: result.stale,
        warning: result.warning,
        articleGenerationEnabled: false,
      },
    });
  } catch (error) {
    return newsroomError(error, "scheduled trend refresh");
  }
}

/** Vercel Cron calls GET; external schedulers may use either GET or POST. */
export async function GET(request: NextRequest) {
  return runScheduledRefresh(request);
}

export async function POST(request: NextRequest) {
  return runScheduledRefresh(request);
}
