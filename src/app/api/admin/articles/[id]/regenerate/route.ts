import { NextRequest } from "next/server";

import { authorizeStaffApi, noStoreJson, newsroomError, readJsonBody, validationError } from "@/server/ai-news/api-utils";
import { regenerateBodySchema } from "@/server/ai-news/schemas";
import { regenerateArticleFields } from "@/server/ai-news/article-regeneration";
import { newsroomRateLimitResponse } from "@/server/ai-news/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 120;

interface RegenerateRouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RegenerateRouteContext) {
  const authorization = await authorizeStaffApi();
  if (authorization.response) return authorization.response;
  const rateLimitResponse = newsroomRateLimitResponse(authorization.user.id, "regeneration");
  if (rateLimitResponse) return rateLimitResponse;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = regenerateBodySchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);
  const { id } = await context.params;

  try {
    const result = await regenerateArticleFields(id, {
      section: parsed.data.section,
      paragraphIndex: parsed.data.paragraphIndex,
    });
    return noStoreJson({ ok: true, data: result });
  } catch (error) {
    return newsroomError(error, "article regeneration");
  }
}
