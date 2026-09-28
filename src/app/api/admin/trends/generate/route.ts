import { NextRequest } from "next/server";

import { authorizeStaffApi, noStoreJson, newsroomError, readJsonBody, validationError } from "@/server/ai-news/api-utils";
import { generateBodySchema } from "@/server/ai-news/schemas";
import { generateDraftFromTrend } from "@/server/ai-news/article-generation";
import { newsroomRateLimitResponse } from "@/server/ai-news/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 180;

export async function POST(request: NextRequest) {
  const authorization = await authorizeStaffApi();
  if (authorization.response) return authorization.response;
  const rateLimitResponse = newsroomRateLimitResponse(authorization.user.id, "generation");
  if (rateLimitResponse) return rateLimitResponse;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = generateBodySchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  try {
    const draft = await generateDraftFromTrend(parsed.data.trendId, {
      user: authorization.user,
      desiredLength: parsed.data.desiredLength,
      categoryId: parsed.data.categoryId,
      allowDuplicate: parsed.data.allowDuplicate,
    });
    return noStoreJson({
      ok: true,
      data: {
        ...draft,
        editorUrl: `/admin/articles/${encodeURIComponent(draft.id)}/edit?source=ai`,
      },
    });
  } catch (error) {
    return newsroomError(error, "article generation");
  }
}
