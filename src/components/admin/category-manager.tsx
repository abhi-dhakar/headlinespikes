"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { toast } from "sonner";
import { FolderPlus, Loader2, Plus, Trash2 } from "lucide-react";

import { createCategory, deleteCategory } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  postCount: number;
}

/** `useFormStatus` lives in its own component so it can read the form context. */
function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
      Create category
    </Button>
  );
}

export function CategoryManager({ categories }: { categories: CategoryRow[] }) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const [confirmId, setConfirmId] = React.useState<CategoryRow | null>(null);

  const [state, formAction] = useActionState(
    async (_previous: { error?: string } | null, formData: FormData) => {
      const result = await createCategory({
        name: String(formData.get("name") ?? ""),
      });
      if (result.ok) {
        toast.success(`Category “${result.data.name}” created.`);
        setDialogOpen(false);
        router.refresh();
        return null;
      }
      toast.error(result.error);
      return { error: result.error };
    },
    null,
  );

  async function handleDelete(category: CategoryRow) {
    setDeletingId(category.id);
    const result = await deleteCategory({ id: category.id });
    setDeletingId(null);
    setConfirmId(null);
    if (result.ok) {
      toast.success(`Category “${category.name}” deleted.`);
      router.refresh();
    } else {
      toast.error(result.error);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Categories power navigation, filtering and the RSS keyword matcher.
        </p>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <FolderPlus className="size-4" aria-hidden="true" />
              New Category
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Create category</DialogTitle>
              <DialogDescription>
                The slug is generated from the name and stays stable forever.
              </DialogDescription>
            </DialogHeader>
            <form action={formAction} className="flex flex-col gap-3">
              <Label htmlFor="category-name">Name</Label>
              <Input
                id="category-name"
                name="name"
                required
                minLength={2}
                maxLength={60}
                placeholder="e.g. Artificial Intelligence"
                autoFocus
              />
              {state?.error && <p className="text-xs text-destructive">{state.error}</p>}
              <DialogFooter>
                <SubmitButton />
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Slug</TableHead>
              <TableHead className="text-right">Articles</TableHead>
              <TableHead className="w-16" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {categories.map((category) => (
              <TableRow key={category.id}>
                <TableCell className="font-medium">{category.name}</TableCell>
                <TableCell>
                  <code className="text-xs text-muted-foreground">{category.slug}</code>
                </TableCell>
                <TableCell className="text-right tabular-nums">{category.postCount}</TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    aria-label={`Delete ${category.name}`}
                    disabled={deletingId === category.id}
                    onClick={() => setConfirmId(category)}
                  >
                    {deletingId === category.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {categories.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center text-sm text-muted-foreground">
                  No categories yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={confirmId !== null} onOpenChange={(open) => !open && setConfirmId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{confirmId?.name}”?</DialogTitle>
            <DialogDescription>
              {confirmId && confirmId.postCount > 0
                ? `This category still has ${confirmId.postCount} article(s). Delete them or move them first — the database will refuse this action.`
                : "This removes the category from navigation and filtering. This cannot be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deletingId !== null}
              onClick={() => confirmId && void handleDelete(confirmId)}
            >
              {deletingId !== null ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Delete category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
