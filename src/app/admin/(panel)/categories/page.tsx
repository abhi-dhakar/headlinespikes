import { FolderTree } from "lucide-react";

import { CategoryManager } from "@/components/admin/category-manager";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const categories = await prisma.category.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { posts: true } } },
  });

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-black">
          <FolderTree className="size-6 text-primary" aria-hidden="true" />
          Categories
        </h1>
        <p className="text-sm text-muted-foreground">
          {categories.length} sections organising the newsroom.
        </p>
      </header>

      <CategoryManager
        categories={categories.map((category) => ({
          id: category.id,
          name: category.name,
          slug: category.slug,
          postCount: category._count.posts,
        }))}
      />
    </div>
  );
}
