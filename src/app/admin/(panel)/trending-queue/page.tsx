import { Flame } from "lucide-react";

import { QueueTable } from "@/components/admin/queue-table";
import { getQueueDrafts } from "@/server/admin";

export const metadata = { title: "Trending Queue" };

/**
 * Draft Ingestion Queue — every DRAFT the content pipeline has fetched,
 * newest first, with one-click Approve & Edit / Auto-Generate via AI / Reject.
 */
export default async function TrendingQueuePage() {
  const drafts = await getQueueDrafts(100);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
            <Flame className="size-6 text-primary" aria-hidden="true" />
            Trending Queue
          </h1>
          <p className="text-sm text-muted-foreground">
            {drafts.length} wire {drafts.length === 1 ? "story" : "stories"} ingested by the
            pipeline, awaiting editorial review or AI rewriting.
          </p>
        </div>
      </header>

      <QueueTable initialRows={drafts} />
    </div>
  );
}
