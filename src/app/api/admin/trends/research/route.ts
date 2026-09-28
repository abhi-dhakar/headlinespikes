import { NextRequest } from "next/server";

import { authorizeStaffApi, noStoreJson, newsroomError, readJsonBody, validationError } from "@/server/ai-news/api-utils";
import { researchBodySchema } from "@/server/ai-news/schemas";
import { researchTrend } from "@/server/ai-news/research-service";
import { newsroomRateLimitResponse } from "@/server/ai-news/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 90;

export async function POST(request: NextRequest) {
  const authorization = await authorizeStaffApi();
  if (authorization.response) return authorization.response;
  const rateLimitResponse = newsroomRateLimitResponse(authorization.user.id, "research");
  if (rateLimitResponse) return rateLimitResponse;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = researchBodySchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const research = await researchTrend(parsed.data.trendId, {
      refresh: parsed.data.refresh,
      articleId: parsed.data.articleId,
    });
    return noStoreJson({ ok: true, data: research });
  } catch (error) {
    return newsroomError(error, "trend research");
  }
}
