import Link from "next/link";
import { Newspaper, PenSquare } from "lucide-react";

import { ArticlesTable } from "@/components/admin/articles-table";
import { buttonVariants } from "@/components/ui/button";
import { getCategories } from "@/server/categories";
import { listArticles } from "@/server/admin";
import type { StoryStatus } from "@prisma/client";

export const metadata = { title: "Articles" };

const VALID_STATUSES = new Set(["DRAFT", "SCHEDULED", "PUBLISHED", "REJECTED"]);

interface ArticlesPageProps {
  searchParams: Promise<{
    q?: string;
    cat?: string;
    status?: string;
    page?: string;
  }>;
}

/**
 * Article Management — server-driven data table.
 * Filters and pagination live in the URL (deep-linkable); the client table
 * handles sorting, selection and bulk actions.
 */
export default async function ArticlesPage({ searchParams }: ArticlesPageProps) {
  const params = await searchParams;

  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const cat = typeof params.cat === "string" ? params.cat.slice(0, 100) : "";
  const statusRaw = typeof params.status === "string" ? params.status.toUpperCase() : "";
  const status = (VALID_STATUSES.has(statusRaw) ? statusRaw : "ALL") as
    | StoryStatus
    | "ALL";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const [result, categories] = await Promise.all([
    listArticles({ search: q, categorySlug: cat, status, page, pageSize: 10 }),
    getCategories(),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
            <Newspaper className="size-6 text-primary" aria-hidden="true" />
            Articles
          </h1>
          <p className="text-sm text-muted-foreground">
            {result.total} stories across every lifecycle stage.
          </p>
        </div>
        <Link href="/admin/articles/new" className={buttonVariants({ size: "sm" })}>
          <PenSquare className="size-4" aria-hidden="true" />
          New Article
        </Link>
      </header>

      <ArticlesTable
        rows={result.rows}
        total={result.total}
        page={result.page}
        pageSize={result.pageSize}
        pageCount={result.pageCount}
        categories={categories.map((category) => ({
          name: category.name,
          slug: category.slug,
        }))}
        query={{ q, cat, status: status === "ALL" ? "" : status }}
      />
    </div>
  );
}
