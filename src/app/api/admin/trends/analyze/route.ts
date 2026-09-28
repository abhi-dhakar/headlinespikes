import { NextResponse, type NextRequest } from "next/server";

import { authorizeStaffApi, newsroomError, readJsonBody, validationError } from "@/server/ai-news/api-utils";
import { trendRefreshBodySchema } from "@/server/ai-news/schemas";
import { refreshTrendingTopics } from "@/server/ai-news/trend-service";
import { newsroomRateLimitResponse } from "@/server/ai-news/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(request: NextRequest) {
  const authorization = await authorizeStaffApi();
  if (authorization.response) return authorization.response;
  const rateLimitResponse = newsroomRateLimitResponse(authorization.user.id, "trend-refresh");
  if (rateLimitResponse) return rateLimitResponse;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = trendRefreshBodySchema.safeParse(body.value ?? {});
  if (!parsed.success) return validationError(parsed.error);

  try {
    const result = await refreshTrendingTopics(parsed.data.country);
    return NextResponse.json({
      ok: true,
      data: {
        country: result.country,
        source: result.source,
        cached: result.cached,
        stale: result.stale,
        fetched: result.fetched,
        analyzed: result.analyzed,
        count: result.trends.length,
        warning: result.warning,
      },
      ...(result.warning ? { warning: result.warning } : {}),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return newsroomError(error, "trend refresh");
  }
}
