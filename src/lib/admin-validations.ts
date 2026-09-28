import { z } from "zod";

/** Zod schemas for every admin mutation — shared by UI and server actions. */

export const ARTICLE_STATUSES = ["DRAFT", "SCHEDULED", "PUBLISHED", "REJECTED"] as const;

export const articleFormSchema = z
  .object({
    id: z.string().min(1).optional(),
    title: z.string().trim().min(3, "Title is too short").max(300),
    subtitle: z.string().trim().max(300).default(""),
    slug: z
      .string()
      .trim()
      .max(320)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Lowercase letters, numbers and hyphens only")
      .optional()
      .or(z.literal("")),
    /** Tiptap HTML (sanitised server-side before persistence). */
    content: z.string().max(200_000).default(""),
    summary: z.string().trim().max(500).default(""),
    seoTitle: z.string().trim().max(70).nullable().optional(),
    metaDescription: z.string().trim().max(180).nullable().optional(),
    tldr: z.array(z.string().trim().max(200)).max(3).default([]),
    categoryId: z.string().min(1, "Choose a category"),
    coverImage: z.string().trim().max(2048).nullable().optional(),
    status: z.enum(ARTICLE_STATUSES).default("DRAFT"),
    /** ISO date string required when status = SCHEDULED. */
    scheduledAt: z.string().nullable().optional(),
    isTrending: z.boolean().default(false),
    /** Feature this story in the homepage hero carousel (admin → Hero Stories). */
    showInHero: z.boolean().default(false),
    targetKeywords: z.array(z.string().trim().max(60)).max(10).default([]),
    tags: z.array(z.string().trim().max(40)).max(10).default([]),
  })
  .superRefine((data, ctx) => {
    if (data.status === "SCHEDULED") {
      const when = data.scheduledAt ? new Date(data.scheduledAt) : null;
      if (!when || Number.isNaN(when.getTime())) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["scheduledAt"],
          message: "Scheduling requires a valid date/time.",
        });
      }
    }
  });

export type ArticleFormInput = z.input<typeof articleFormSchema>;

export const categoryFormSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .optional()
    .or(z.literal("")),
});

export const storyIdSchema = z.object({ id: z.string().min(1) });

export const bulkIdsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(100),
});

export const bulkStatusSchema = bulkIdsSchema.extend({
  status: z.enum(["DRAFT", "SCHEDULED", "PUBLISHED"]),
});

/** Toggle one story in / out of the homepage hero carousel. */
export const heroToggleSchema = storyIdSchema.extend({
  showInHero: z.boolean(),
});

/** Move a curated hero slide one position earlier / later. */
export const heroReorderSchema = storyIdSchema.extend({
  direction: z.enum(["up", "down"]),
});

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string };
