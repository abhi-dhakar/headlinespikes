import { NextResponse, type NextRequest } from "next/server";

import { authorizeStaffApi, noStoreJson } from "@/server/ai-news/api-utils";
import { listTrendsForAdmin } from "@/server/ai-news/trend-repository";
import { trendListQuerySchema } from "@/server/ai-news/schemas";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const authorization = await authorizeStaffApi();
  if (authorization.response) return authorization.response;

  const parsed = trendListQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: { code: "validation_error", message: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ") } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const trends = await listTrendsForAdmin(parsed.data);
    return noStoreJson({ ok: true, count: trends.length, data: trends });
  } catch (error) {
    console.error("[api/admin/trends] list failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json(
      { ok: false, error: { code: "database_unavailable", message: "Trends could not be loaded. Check the database migration and connection." } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
