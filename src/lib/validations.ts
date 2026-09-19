import { z } from "zod";

/**
 * Request-body schema for `POST /api/revalidate`.
 *
 * The caller must provide at least one of `tags` or `paths`; each entry is
 * validated so a typo cannot revalidate the entire cache namespace.
 */
export const revalidateRequestSchema = z
  .object({
    /** Cache tags to purge, e.g. ["posts", "post:my-article", "trending"]. */
    tags: z.array(z.string().min(1).max(128)).max(50).optional(),
    /** Route paths to revalidate, e.g. ["/", "/news/my-article"]. */
    paths: z.array(z.string().startsWith("/").max(512)).max(50).optional(),
  })
  .refine((body) => (body.tags?.length ?? 0) + (body.paths?.length ?? 0) > 0, {
    message: "Provide at least one of `tags` or `paths`.",
  });

export type RevalidateRequest = z.infer<typeof revalidateRequestSchema>;

/** Query params for `GET /api/trending`. */
export const trendingQuerySchema = z.object({
  /** Optional override; clamped server-side to 1..10 (default 5). */
  limit: z.coerce.number().int().min(1).max(10).optional(),
  /** When true, only rows flagged `isTrending` are considered. */
  flaggedOnly: z.enum(["true", "false"]).optional(),
});

export type TrendingQuery = z.infer<typeof trendingQuerySchema>;

/** Body for the view-counter endpoint `POST /api/posts/[slug]/view`. */
export const viewEventSchema = z.object({
  slug: z.string().min(1).max(320),
});

/** Body for the newsletter endpoint `POST /api/newsletter`. */
export const newsletterSchema = z.object({
  email: z.string().trim().email("Enter a valid email address.").max(255),
});

/** Query params for the `/search` page. */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(100).optional(),
});
