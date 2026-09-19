import { PenSquare } from "lucide-react";

import { EditorForm } from "@/components/admin/editor/editor-form";
import { getCategories } from "@/server/categories";

export const metadata = { title: "New Article" };

export default async function NewArticlePage() {
  const categories = await getCategories();

  return (
    <div className="flex flex-col gap-5">
      <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
        <PenSquare className="size-6 text-primary" aria-hidden="true" />
        New Article
      </h1>
      <EditorForm
        article={null}
        categories={categories.map((category) => ({
          id: category.id,
          name: category.name,
          slug: category.slug,
        }))}
      />
    </div>
  );
}
