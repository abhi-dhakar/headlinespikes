"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  Loader2,
  MoreHorizontal,
  Pencil,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { bulkDelete, bulkSetStatus, setHeroStory, setStoryStatus } from "@/app/admin/actions";
import { StoryStatusBadge } from "@/components/admin/story-status-badge";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCount, formatTimeAgo } from "@/lib/utils";
import type { ArticleRow } from "@/server/admin";

/**
 * Article Management data table (@tanstack/react-table).
 *
 * - Search / category / status filters + pagination are URL-driven and
 *   executed server-side (deep-linkable, works without JS state sync).
 * - Column sorting + row selection run client-side on the current page.
 * - Bulk Publish / Delete use `useOptimistic` for instant feedback and
 *   roll back via `router.refresh()` if the action fails.
 */

export interface ArticlesTableProps {
  rows: ArticleRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  categories: Array<{ name: string; slug: string }>;
  query: { q: string; cat: string; status: string };
}

const ALL = "all";

export function ArticlesTable({
  rows,
  total,
  page,
  pageSize,
  pageCount,
  categories,
  query,
}: ArticlesTableProps) {
  const router = useRouter();
  const [sorting, setSorting] = React.useState<SortingState>([
    { id: "updatedAt", desc: true },
  ]);
  const [rowSelection, setRowSelection] = React.useState<Record<string, boolean>>({});
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [bulkPending, setBulkPending] = React.useState<"publish" | "delete" | null>(null);
  const [searchText, setSearchText] = React.useState(query.q);
  const [heroPendingId, setHeroPendingId] = React.useState<string | null>(null);

  const [optimisticRows, patchRows] = React.useOptimistic(
    rows,
    (
      state: ArticleRow[],
      patch: {
        ids: string[];
        status?: ArticleRow["status"];
        remove?: boolean;
        showInHero?: boolean;
      },
    ) =>
      patch.remove
        ? state.filter((row) => !patch.ids.includes(row.id))
        : state.map((row) =>
            patch.ids.includes(row.id)
              ? {
                  ...row,
                  ...(patch.status ? { status: patch.status } : {}),
                  ...(patch.showInHero !== undefined
                    ? { showInHero: patch.showInHero }
                    : {}),
                }
              : row,
          ),
  );

  // Debounced search → URL.
  React.useEffect(() => {
    if (searchText === query.q) return;
    const timer = setTimeout(() => pushUrl({ q: searchText, page: 1 }), 400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  // Clear selection when the page data changes.
  React.useEffect(() => setRowSelection({}), [rows]);

  function pushUrl(changes: Partial<{ q: string; cat: string; status: string; page: number }>) {
    const next = {
      q: changes.q ?? query.q,
      cat: changes.cat ?? query.cat,
      status: changes.status ?? query.status,
      page: changes.page ?? page,
    };
    const params = new URLSearchParams();
    if (next.q) params.set("q", next.q);
    if (next.cat && next.cat !== ALL) params.set("cat", next.cat);
    if (next.status && next.status !== ALL) params.set("status", next.status);
    if (next.page > 1) params.set("page", String(next.page));
    router.push(`/admin/articles${params.size > 0 ? `?${params}` : ""}`);
  }

  const selectedIds = Object.keys(rowSelection)
    .filter((key) => rowSelection[key])
    .map((key) => optimisticRows[Number(key)]?.id)
    .filter((id): id is string => Boolean(id));

  async function handleBulk(kind: "publish" | "delete") {
    if (selectedIds.length === 0) return;
    setBulkPending(kind);

    React.startTransition(async () => {
      if (kind === "publish") patchRows({ ids: selectedIds, status: "PUBLISHED" });
      else patchRows({ ids: selectedIds, remove: true });

      try {
        const result =
          kind === "publish"
            ? await bulkSetStatus({ ids: selectedIds, status: "PUBLISHED" })
            : await bulkDelete({ ids: selectedIds });

        if (result.ok) {
          toast.success(
            kind === "publish"
              ? `Published ${result.data.count} article(s)`
              : `Deleted ${result.data.count} article(s)`,
          );
        } else {
          toast.error(result.error);
        }
      } catch {
        toast.error("Network error — please retry");
      } finally {
        setBulkPending(null);
        setConfirmDeleteOpen(false);
        router.refresh();
      }
    });
  }

  /** Feature / un-feature a story in the homepage hero carousel. */
  async function handleHeroToggle(row: ArticleRow, value: boolean) {
    setHeroPendingId(row.id);
    React.startTransition(() => patchRows({ ids: [row.id], showInHero: value }));

    try {
      const result = await setHeroStory({ id: row.id, showInHero: value });
      if (result.ok) {
        toast.success(
          value
            ? `“${row.title}” added to the hero carousel`
            : `“${row.title}” removed from the hero carousel`,
        );
      } else {
        toast.error(result.error);
      }
    } catch {
      toast.error("Network error — please retry");
    } finally {
      setHeroPendingId(null);
      router.refresh();
    }
  }

  async function handleRowStatus(row: ArticleRow, status: "DRAFT" | "PUBLISHED") {
    const result = await setStoryStatus({ id: row.id, status });
    if (result.ok) {
      toast.success(`"${row.title}" → ${status.toLowerCase()}`);
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  const columns = React.useMemo<ColumnDef<ArticleRow>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <Checkbox
            aria-label="Select all"
            checked={
              table.getIsAllPageRowsSelected() ||
              (table.getIsSomePageRowsSelected() && "indeterminate")
            }
            onCheckedChange={(value) => table.toggleAllPageRowsSelected(Boolean(value))}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label="Select row"
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(Boolean(value))}
          />
        ),
        size: 36,
      },
      {
        accessorKey: "title",
        header: "Article",
        cell: ({ row }) => {
          const article = row.original;
          return (
            <div className="max-w-md min-w-40">
              <Link
                href={`/admin/articles/${article.id}/edit`}
                className="line-clamp-1 font-medium hover:text-primary"
              >
                {article.title}
              </Link>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <code className="truncate">/news/{article.slug}</code>
                {article.isTrending && (
                  <Flame className="size-3 shrink-0 text-primary" aria-label="Trending" />
                )}
              </p>
            </div>
          );
        },
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StoryStatusBadge status={row.original.status} />,
        size: 110,
      },
      {
        accessorKey: "categoryName",
        header: "Category",
        cell: ({ row }) => (
          <Badge variant="secondary" className="font-normal">
            {row.original.categoryName}
          </Badge>
        ),
        size: 120,
      },
      {
        accessorKey: "viewCount",
        header: ({ column }) => (
          <SortHeader label="Views" columnId={column.id} />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums">
            {formatCount(row.original.viewCount)}
          </span>
        ),
        size: 90,
      },
      {
        accessorKey: "updatedAt",
        header: ({ column }) => (
          <SortHeader label="Updated" columnId={column.id} />
        ),
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs text-muted-foreground">
            {formatTimeAgo(row.original.updatedAt)}
          </span>
        ),
        size: 110,
      },
      {
        id: "hero",
        header: "Hero",
        cell: ({ row }) => {
          const article = row.original;
          return (
            <div className="flex justify-center">
              <Switch
                checked={article.showInHero}
                disabled={heroPendingId === article.id}
                onCheckedChange={(value) => void handleHeroToggle(article, value)}
                aria-label={`Show “${article.title}” in the hero carousel`}
              />
            </div>
          );
        },
        size: 64,
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const article = row.original;
          return (
            <div className="flex justify-end">
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="rounded-md p-1.5 text-muted-foreground hover:bg-accent"
                  aria-label={`Actions for ${article.title}`}
                >
                  <MoreHorizontal className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem asChild>
                    <Link href={`/admin/articles/${article.id}/edit`}>
                      <Pencil className="size-4" aria-hidden="true" />
                      Edit
                    </Link>
                  </DropdownMenuItem>
                  {article.status === "PUBLISHED" && (
                    <DropdownMenuItem asChild>
                      <a href={`/news/${article.slug}`} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="size-4" aria-hidden="true" />
                        View on site
                      </a>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuSeparator />
                  {article.status === "PUBLISHED" ? (
                    <DropdownMenuItem onSelect={() => handleRowStatus(article, "DRAFT")}>
                      <X className="size-4" aria-hidden="true" />
                      Unpublish
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem
                      disabled={article.status === "REJECTED"}
                      onSelect={() => handleRowStatus(article, "PUBLISHED")}
                    >
                      <Send className="size-4" aria-hidden="true" />
                      Publish now
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => {
                      setRowSelection({ [String(row.index)]: true });
                      setConfirmDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Delete…
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          );
        },
        size: 50,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const table = useReactTable({
    data: optimisticRows,
    columns,
    state: { sorting, rowSelection },
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row, index) => String(index),
  });

  return (
    <div className="flex flex-col gap-4">
      {/* ── Filter bar ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search titles & summaries…"
            aria-label="Search articles"
            className="h-9"
          />
        </div>
        <Select
          value={query.cat || ALL}
          onValueChange={(value) => pushUrl({ cat: value, page: 1 })}
        >
          <SelectTrigger className="w-44" aria-label="Filter by category">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All categories</SelectItem>
            {categories.map((category) => (
              <SelectItem key={category.slug} value={category.slug}>
                {category.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={query.status || ALL}
          onValueChange={(value) => pushUrl({ status: value, page: 1 })}
        >
          <SelectTrigger className="w-40" aria-label="Filter by status">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All statuses</SelectItem>
            <SelectItem value="DRAFT">Draft</SelectItem>
            <SelectItem value="SCHEDULED">Scheduled</SelectItem>
            <SelectItem value="PUBLISHED">Published</SelectItem>
            <SelectItem value="REJECTED">Rejected</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ── Bulk action bar ─────────────────────────────────────────── */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2">
          <span className="text-sm font-medium">
            {selectedIds.length} selected
          </span>
          <div className="flex-1" />
          <button
            type="button"
            disabled={bulkPending !== null}
            onClick={() => handleBulk("publish")}
            className={buttonVariants({ size: "sm" })}
          >
            {bulkPending === "publish" ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-3.5" aria-hidden="true" />
            )}
            Publish
          </button>
          <button
            type="button"
            disabled={bulkPending !== null}
            onClick={() => setConfirmDeleteOpen(true)}
            className={buttonVariants({ size: "sm", variant: "destructive" })}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => setRowSelection({})}
            className={buttonVariants({ size: "sm", variant: "ghost" })}
          >
            Clear
          </button>
        </div>
      )}

      {/* ── Table ───────────────────────────────────────────────────── */}
      <div className="rounded-xl border bg-card shadow-sm">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-32 text-center text-muted-foreground">
                  No articles match the current filters.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} data-state={row.getIsSelected() && "selected"}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      {/* ── Pagination ──────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-muted-foreground">
          {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of{" "}
          <span className="font-medium text-foreground">{total}</span> articles
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => pushUrl({ page: page - 1 })}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Prev
          </button>
          <span className="tabular-nums text-muted-foreground">
            Page {page} / {pageCount}
          </span>
          <button
            type="button"
            disabled={page >= pageCount}
            onClick={() => pushUrl({ page: page + 1 })}
            className={buttonVariants({ size: "sm", variant: "outline" })}
          >
            Next
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* ── Delete confirmation ─────────────────────────────────────── */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete {selectedIds.length} article(s)?</DialogTitle>
            <DialogDescription>
              This permanently removes the stories, their view events and
              purges them from the public site. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setConfirmDeleteOpen(false)}
              className={buttonVariants({ variant: "outline" })}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={bulkPending !== null}
              onClick={() => handleBulk("delete")}
              className={cn(buttonVariants({ variant: "destructive" }), "gap-2")}
            >
              {bulkPending === "delete" && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              Delete permanently
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SortHeader({ label, columnId }: { label: string; columnId: string }) {
  return (
    <span className="flex items-center gap-1">
      {label}
      <ArrowUpDown className="size-3 opacity-50" aria-hidden="true" />
      <span className="sr-only">Sort by {label} (column {columnId})</span>
    </span>
  );
}
