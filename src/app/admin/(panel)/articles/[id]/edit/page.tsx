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
        summary: article.summary,
        tldr: article.tldr,
        coverImage: article.coverImage,
        status: article.status,
        scheduledAt: article.scheduledAt ? article.scheduledAt.toISOString() : null,
        isTrending: article.isTrending,
        targetKeywords: article.targetKeywords,
        categoryId: article.categoryId,
        sourceUrl: article.sourceUrl,
        sourceName: article.sourceName,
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
