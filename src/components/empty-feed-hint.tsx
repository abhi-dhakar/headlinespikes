import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Shown wherever a public feed comes back empty.
 *
 * "No articles" has four very different causes — nothing seeded, migrations
 * not applied, database unreachable, or stories that are still drafts — and
 * the read path deliberately degrades to an empty list instead of throwing,
 * so the UI has to say what to check next.
 */
export function EmptyFeedHint({
  title = "No published articles to show yet.",
  className,
}: {
  title?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      <p className="font-medium text-foreground">{title}</p>
      <p className="mx-auto mt-2 max-w-md">
        Fresh install? Apply the migrations and seed sample content, then verify
        the database with the built-in check:
      </p>
      <p className="mt-3 font-mono text-xs text-foreground">
        npm run db:migrate &amp;&amp; npm run db:seed
        <br />
        npm run db:check
      </p>
      <p className="mt-3">
        <Link href="/api/health" className="text-primary hover:underline">
          /api/health
        </Link>{" "}
        reports the same thing in the browser · drafts live in the{" "}
        <Link href="/admin" className="text-primary hover:underline">
          admin panel
        </Link>
        .
      </p>
    </div>
  );
}
