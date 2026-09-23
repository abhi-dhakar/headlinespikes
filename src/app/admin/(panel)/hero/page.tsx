import { Sparkles } from "lucide-react";

import { HeroManager, type HeroItem } from "@/components/admin/hero-manager";
import { getHeroSelection, listHeroCandidates, type HeroRow } from "@/server/admin";

export const metadata = { title: "Hero Stories" };

interface HeroPageProps {
  searchParams: Promise<{ q?: string; page?: string }>;
}

const toItem = (row: HeroRow): HeroItem => ({
  id: row.id,
  title: row.title,
  slug: row.slug,
  coverImage: row.coverImage,
  categoryName: row.categoryName,
  viewCount: row.viewCount,
  publishedAt: row.publishedAt.toISOString(),
});

/**
 * Hero Stories — curate the homepage hero carousel.
 *
 * Editors switch published stories on/off here; the public homepage renders
 * ONLY this selection (falling back to top trending when nothing is picked).
 */
export default async function HeroStoriesPage({ searchParams }: HeroPageProps) {
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.slice(0, 100) : "";
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  const [selection, candidates] = await Promise.all([
    getHeroSelection(),
    listHeroCandidates({ search: q, page, pageSize: 8 }),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
            <Sparkles className="size-6 text-primary" aria-hidden="true" />
            Hero Stories
          </h1>
          <p className="text-sm text-muted-foreground">
            Pick the stories that rotate through the homepage hero carousel.
          </p>
        </div>
      </header>

      <HeroManager
        selection={selection.map(toItem)}
        rows={candidates.rows.map(toItem)}
        selectedIds={candidates.rows.filter((row) => row.showInHero).map((row) => row.id)}
        total={candidates.total}
        page={candidates.page}
        pageSize={candidates.pageSize}
        pageCount={candidates.pageCount}
        query={{ q }}
      />
    </div>
  );
}
