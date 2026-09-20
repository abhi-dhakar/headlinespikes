import { prisma } from "@/lib/prisma";
import { checkDatabase, formatDatabaseReport } from "@/lib/db-diagnostics";

/**
 * `npm run db:check` — one command that explains why the site has no
 * articles: unset DATABASE_URL, unreachable server, unapplied migrations,
 * nothing published, posts dated in the future, …
 *
 * Exits 1 when the public pages have nothing to serve, so it also works in
 * CI / deploy pipelines.
 */
async function main(): Promise<void> {
  const report = await checkDatabase();
  console.log(formatDatabaseReport(report));
  await prisma.$disconnect();
  process.exitCode = report.healthy ? 0 : 1;
}

void main().catch(async (error) => {
  console.error("❌ db:check failed:", error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
