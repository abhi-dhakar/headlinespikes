import { notFound } from "next/navigation";

import { EditorForm } from "@/components/admin/editor/editor-form";
import { getArticleForEditor } from "@/server/admin";
import { getCategories } from "@/server/categories";

export const metadata = { title: "Edit Article" };

interface EditArticlePageProps {
  params: Promise<{ id: string }>;
}

export default async function EditArticlePage({ params }: EditArticlePageProps) {
  const { id } = await params;
  if (!id) notFound();

  const [article, categories] = await Promise.all([
    getArticleForEditor(id),
    getCategories(),
  ]);
  if (!article) notFound();

  return (
    <EditorForm
      article={{
        id: article.id,
        title: article.title,
        slug: article.slug,
        content: article.content,
        subtitle: article.subtitle,
        summary: article.summary,
        seoTitle: article.seoTitle,
        metaDescription: article.metaDescription,
        tldr: article.tldr,
        coverImage: article.coverImage,
        status: article.status,
        scheduledAt: article.scheduledAt ? article.scheduledAt.toISOString() : null,
        isTrending: article.isTrending,
        showInHero: article.showInHero,
        targetKeywords: article.targetKeywords,
        tags: article.tags,
        categoryId: article.categoryId,
        sourceTrendId: article.sourceTrendId,
        sources: article.sources.map((source) => ({
          ...source,
          publishedAt: source.publishedAt?.toISOString() ?? null,
        })),
        updatedAt: article.updatedAt.toISOString(),
      }}
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
      }))}
    />
  );
}
