import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PostCard } from "@/components/post-card";
import { JsonLd } from "@/components/json-ld";
import { buildBreadcrumbJsonLd } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { getCategories, getCategoryBySlug } from "@/server/categories";
import { getPostsByCategory } from "@/server/posts";

interface CategoryPageProps {
  params: Promise<{ slug: string }>;
}

/** Category archive — ISR with `category:<slug>` + `categories` tags. */
// Time-based ISR floor; mirrors REVALIDATE_INTERVALS.posts (segment config must be a literal).
export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const categories = await getCategories();
  return categories.map((category) => ({ slug: category.slug }));
}

export async function generateMetadata({
  params,
}: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) return { title: "Category not found", robots: { index: false } };

  const title = `${category.name} News`;
  const description = `Latest ${category.name} headlines, breaking stories and analysis on HeadlineSpikes.`;

  return {
    title,
    description,
    alternates: { canonical: absoluteUrl(`/category/${category.slug}`) },
    openGraph: {
      type: "website",
      title,
      description,
      url: absoluteUrl(`/category/${category.slug}`),
    },
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;

  const [category, posts] = await Promise.all([
    getCategoryBySlug(slug),
    getPostsByCategory(slug, 24),
  ]);

  if (!category) notFound();

  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: category.name, path: `/category/${category.slug}` },
        ])}
      />

      <header className="mb-8 border-b pb-4">
        <h1 className="font-serif text-4xl font-black">{category.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {posts.length} {posts.length === 1 ? "story" : "stories"} · newest
          first
        </p>
      </header>

      {posts.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((post) => (
            <PostCard key={post.slug} post={post} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          No stories in {category.name} yet.
        </p>
      )}
    </>
  );
}
