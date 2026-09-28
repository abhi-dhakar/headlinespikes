import { NextRequest } from "next/server";

import { prisma } from "@/lib/prisma";
import { authorizeStaffApi, noStoreJson, newsroomError, readJsonBody, validationError } from "@/server/ai-news/api-utils";
import { NewsroomServiceError, NotFoundServiceError } from "@/server/ai-news/errors";
import { trendIdBodySchema } from "@/server/ai-news/schemas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const authorization = await authorizeStaffApi();
  if (authorization.response) return authorization.response;
  const body = await readJsonBody(request);
  if (body.response) return body.response;
  const parsed = trendIdBodySchema.safeParse(body.value);
  if (!parsed.success) return validationError(parsed.error);

  try {
    if (process.env.MOCK_DB === "1") {
      throw new NewsroomServiceError("Ignoring trends needs the configured PostgreSQL database.", "database_unavailable", 503);
    }
    const trend = await prisma.trend.findUnique({
      where: { id: parsed.data.trendId },
      include: { generatedPost: { select: { id: true } } },
    });
    if (!trend) throw new NotFoundServiceError("Trend not found.");
    if (trend.status === "GENERATING") {
      throw new NewsroomServiceError("This topic is being generated. Try again after generation finishes.", "generation_conflict", 409);
    }
    await prisma.trend.update({
      where: { id: trend.id },
      data: { status: "IGNORED", recommendation: "Ignored by the newsroom. Revisit from the Ignored filter if priorities change." },
    });
    return noStoreJson({ ok: true, data: { id: trend.id, status: "IGNORED" } });
  } catch (error) {
    return newsroomError(error, "ignore trend");
  }
}
