import { NextResponse } from "next/server";

import { checkDatabase } from "@/lib/db-diagnostics";

/**
 * GET /api/health — is the site actually able to serve stories?
 *
 * 200 when the database is reachable, migrated and has at least one article
 * visible to the public; 503 otherwise. Handy for uptime monitors, deploy
 * smoke tests and "why is my homepage empty?".
 *
 * Error strings are only included outside production (they can contain
 * connection details); production callers get the boolean flags.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  const report = await checkDatabase();
  const isProduction = process.env.NODE_ENV === "production";

  const body = {
    ok: report.healthy,
    database: {
      configured: report.databaseUrlConfigured,
      reachable: report.reachable,
      migrationsApplied: report.missingTables.length === 0,
      missingTables: report.missingTables,
      posts: report.posts,
      categories: report.categories,
      authors: report.authors,
    },
    problems: report.problems,
    ...(isProduction
      ? {}
      : { target: report.target, connectionError: report.connectionError }),
    checkedAt: new Date().toISOString(),
  };

  return NextResponse.json(body, {
    status: report.healthy ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
