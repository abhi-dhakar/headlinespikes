/**
 * Domain types for the read path.
 *
 * These are the shapes that leave the data-access layer (`src/server/*`) and
 * reach RSC pages, API routes, sitemaps and JSON-LD builders. They are plain,
 * JSON-serialisable objects — safe to cross the `unstable_cache` boundary.
 */

export interface AuthorDTO {
  id: string;
  name: string;
  bio: string | null;
  avatar: string | null;
  email: string;
}

export interface CategoryDTO {
  id: string;
  name: string;
  slug: string;
}

export interface PostDTO {
  id: string;
  title: string;
  slug: string;
  /** Full article body. Deliberately excluded from card projections. */
  content: string;
  subtitle: string | null;
  summary: string;
  seoTitle: string | null;
  metaDescription: string | null;
  /** Up to 3 TL;DR bullets for the article callout box (may be empty). */
  tldr: string[];
  coverImage: string | null;
  viewCount: number;
  isTrending: boolean;
  publishedAt: Date;
  updatedAt: Date;
  categoryId: string;
  authorId: string;
}

/** Post + related category (used on cards / archives). */
export interface PostWithCategoryDTO extends PostDTO {
  category: CategoryDTO;
}

/** Post + related category and author (used on the article route). */
export interface PostWithRelationsDTO extends PostWithCategoryDTO {
  author: AuthorDTO;
}

/** Card-level projection — everything a `PostCard` needs and nothing more. */
export interface PostCardDTO {
  title: string;
  slug: string;
  summary: string;
  coverImage: string | null;
  viewCount: number;
  /** Editorial "force trending" flag — drives the card/hero trending badge. */
  isTrending: boolean;
  publishedAt: Date;
  category: CategoryDTO;
  author: Pick<AuthorDTO, "name" | "avatar">;
}

/** Shape returned by `GET /api/trending`. */
export interface TrendingResponse {
  ok: true;
  count: number;
  generatedAt: string;
  data: PostCardDTO[];
}

/** Shape returned by API routes on failure. */
export interface ApiErrorResponse {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}
