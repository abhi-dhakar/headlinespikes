"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import {
  autoGenerateArticle,
  rejectDraft,
} from "@/app/admin/actions";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatTimeAgo } from "@/lib/utils";
import type { QueueRow } from "@/server/admin";

/**
 * Draft Ingestion Queue — wire stories fetched by the pipeline.
 *
 * One-click actions:
 *  - Approve & Edit → opens the rich-text editor
 *  - Auto-Generate Article via AI → server action (OpenAI when configured,
 *    deterministic template fallback), then refreshes the row
 *  - Reject → status REJECTED, row removed with `useOptimistic`
 *
 * Pending states come from `useTransition` per action; the reject path is
 * optimistic (instant row removal, restored on failure).
 */
export function QueueTable({ initialRows }: { initialRows: QueueRow[] }) {
  const router = useRouter();
  const [rows, setRows] = React.useState(initialRows);
  const [optimisticRows, removeRow] = React.useOptimistic(
    rows,
    (state: QueueRow[], id: string) => state.filter((row) => row.id !== id),
  );
  const [pending, setPending] = React.useState<Record<string, "ai" | "reject">>({});

  // Re-sync when the server re-renders with fresh data.
  React.useEffect(() => setRows(initialRows), [initialRows]);

  const runAction = React.useCallback(
    async (
      id: string,
      kind: "ai" | "reject",
      action: () => Promise<{ ok: boolean; error?: string }>,
    ) => {
      setPending((p) => ({ ...p, [id]: kind }));
      try {
        const result = await action();
        if (!result.ok) {
          toast.error(result.error ?? "Action failed");
          return false;
        }
        return true;
      } catch {
        toast.error("Network error — please retry");
        return false;
      } finally {
        setPending((p) => {
          const next = { ...p };
          delete next[id];
          return next;
        });
      }
    },
    [],
  );

  async function handleAutoGenerate(row: QueueRow) {
    const ok = await runAction(row.id, "ai", async () => {
      const result = await autoGenerateArticle({ id: row.id });
      return result;
    });
    if (ok) {
      toast.success("Article generated — open the editor to review", {
        description: row.title,
        action: {
          label: "Edit",
          onClick: () => router.push(`/admin/articles/${row.id}/edit`),
        },
      });
      router.refresh();
    }
  }

  async function handleReject(row: QueueRow) {
    React.startTransition(async () => {
      removeRow(row.id); // optimistic — instant
      const ok = await runAction(row.id, "reject", () => rejectDraft({ id: row.id }));
      if (ok) {
        setRows((current) => current.filter((r) => r.id !== row.id));
        toast.success("Draft rejected", { description: row.title });
        router.refresh();
      } else {
        router.refresh(); // restore the row from the server state
      }
    });
  }

  if (optimisticRows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-12 text-center">
        <p className="font-serif text-lg font-bold">Queue is clear 🎉</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          No drafts awaiting review. Run <code>npm run pipeline</code> (or your
          cron) to ingest fresh wire stories.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Story</TableHead>
            <TableHead className="hidden md:table-cell">Spike keywords</TableHead>
            <TableHead className="hidden lg:table-cell">Source</TableHead>
            <TableHead className="hidden sm:table-cell">Ingested</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {optimisticRows.map((row) => {
            const busy = pending[row.id];
            return (
              <TableRow
                key={row.id}
                className={cn(busy && "opacity-60")}
                data-pending={busy ?? undefined}
              >
                <TableCell className="max-w-md">
                  <Link
                    href={`/admin/articles/${row.id}/edit`}
                    className="line-clamp-2 font-medium hover:text-primary"
                  >
                    {row.title}
                  </Link>
                  <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                    {row.summary}
                  </p>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <div className="flex max-w-40 flex-wrap gap-1">
                    {row.matchedKeywords.slice(0, 3).map((keyword) => (
                      <Badge key={keyword} variant="trending" className="text-[10px]">
                        {keyword}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  <span className="text-xs text-muted-foreground">{row.sourceName ?? "—"}</span>
                  {row.sourceUrl && (
                    <a
                      href={row.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ml-1 inline-flex text-muted-foreground hover:text-primary"
                      aria-label="Open original article"
                    >
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-xs text-muted-foreground sm:table-cell">
                  {formatTimeAgo(row.ingestedAt)}
                </TableCell>
                <TableCell>
                  <div className="flex items-center justify-end gap-1.5">
                    <Link
                      href={`/admin/articles/${row.id}/edit`}
                      className={buttonVariants({ size: "sm" })}
                    >
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      Approve &amp; Edit
                    </Link>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => handleAutoGenerate(row)}
                      className={buttonVariants({ size: "sm", variant: "outline" })}
                      title="Auto-Generate Article via AI"
                    >
                      {busy === "ai" ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles className="size-3.5" aria-hidden="true" />
                      )}
                      <span className="hidden xl:inline">Auto-Generate</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => handleReject(row)}
                      className={buttonVariants({ size: "sm", variant: "ghost" })}
                      title="Reject draft"
                      aria-label={`Reject ${row.title}`}
                    >
                      {busy === "reject" ? (
                        <Loader2 className="size-3.5 animate-spin text-destructive" aria-hidden="true" />
                      ) : (
                        <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
