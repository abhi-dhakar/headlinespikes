import type { Metadata } from "next";
import { SearchX } from "lucide-react";

import { PostCard } from "@/components/post-card";
import { SearchBox } from "@/components/search-box";
import { absoluteUrl } from "@/lib/site";
import { searchQuerySchema } from "@/lib/validations";
import { searchPosts } from "@/server/posts";

interface SearchPageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

/** Search results are query-driven → rendered on demand, never indexed. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search",
  alternates: { canonical: absoluteUrl("/search") },
  robots: { index: false, follow: true },
};

export default async function SearchPage({ searchParams }: SearchPageProps) {
  const raw = await searchParams;
  const parsed = searchQuerySchema.safeParse({
    q: Array.isArray(raw.q) ? (raw.q[0] ?? "") : raw.q,
  });

  const query = parsed.success ? (parsed.data.q ?? "").trim() : "";
  const results = query ? await searchPosts(query, 24) : null;

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6">
        <h1 className="mb-4 font-serif text-3xl font-black">Search</h1>
        <SearchBox defaultValue={query} />
      </header>

      {!query ? (
        <EmptyPanel
          icon={<SearchX className="size-6" aria-hidden="true" />}
          title="Find your next story"
          body="Search across every headline, summary and section on HeadlineSpikes."
        />
      ) : results !== null && results.length === 0 ? (
        <EmptyPanel
          icon={<SearchX className="size-6" aria-hidden="true" />}
          title={`No results for "${query}"`}
          body="Try different keywords, or browse the trending board for what everyone is reading right now."
        />
      ) : results ? (
        <>
          <p className="mb-4 text-sm text-muted-foreground" role="status">
            {results.length} {results.length === 1 ? "result" : "results"} for{" "}
            <span className="font-semibold text-foreground">“{query}”</span>
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            {results.map((post) => (
              <PostCard key={post.slug} post={post} />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function EmptyPanel({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-12 text-center">
      <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        {icon}
      </span>
      <h2 className="font-serif text-lg font-bold">{title}</h2>
      <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
