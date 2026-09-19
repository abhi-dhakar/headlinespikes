import { prisma } from "../lib/prisma";
import { createLogger, setLogLevel } from "./logger";

/**
 * Editorial draft-queue viewer — `npm run pipeline:drafts`.
 *
 * Prints every DRAFT story the pipeline has ingested, newest first, with the
 * provenance an editor needs: source outlet, original URL, matched spike
 * keywords and feed publish date.
 */
async function main(): Promise<void> {
  setLogLevel("error"); // quiet mode — this tool's output is the table
  const logger = createLogger("drafts");

  const drafts = await prisma.post.findMany({
    where: { status: "DRAFT" },
    orderBy: { updatedAt: "desc" },
    take: 100,
    select: {
      id: true,
      title: true,
      slug: true,
      sourceName: true,
      sourceUrl: true,
      matchedKeywords: true,
      publishedAt: true,
      updatedAt: true,
      category: { select: { name: true } },
    },
  });

  const total = await prisma.post.count({ where: { status: "DRAFT" } });

  if (drafts.length === 0) {
    console.log("Draft queue is empty. Run `npm run pipeline` to ingest stories.");
    return;
  }

  console.log(`\n📝 ${total} draft(s) awaiting review (showing up to 100):\n`);
  for (const [index, draft] of drafts.entries()) {
    console.log(`${String(index + 1).padStart(3)}. ${draft.title}`);
    console.log(`     slug:      ${draft.slug}`);
    console.log(`     category:  ${draft.category.name}`);
    console.log(`     source:    ${draft.sourceName ?? "?"} — ${draft.sourceUrl ?? "n/a"}`);
    console.log(`     keywords:  ${draft.matchedKeywords.join(", ") || "—"}`);
    console.log(`     published: ${draft.publishedAt.toISOString()}  (ingested: ${draft.updatedAt.toISOString()})`);
    console.log("");
  }
  logger.debug("done");
}

main()
  .catch((error) => {
    console.error("[pipeline:drafts] fatal:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
