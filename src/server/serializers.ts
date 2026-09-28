import type { Prisma } from "@prisma/client";
import { toDate } from "@/lib/utils";
import type {
  AuthorDTO,
  CategoryDTO,
  PostCardDTO,
  PostDTO,
  PostWithCategoryDTO,
  PostWithRelationsDTO,
} from "@/types";

/**
 * Serialisers: Prisma row → plain DTO.
 *
 * Two jobs:
 *  1. Strip fields the read path never needs (least-privilege data shaping).
 *  2. Revive dates that `unstable_cache`'s JSON round-trip turned into strings.
 */

export function serializeCategory(
  category: Prisma.CategoryGetPayload<object>,
): CategoryDTO {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
  };
}

export function serializeAuthor(
  author: Prisma.AuthorGetPayload<object>,
): AuthorDTO {
  return {
    id: author.id,
    name: author.name,
    bio: author.bio,
    avatar: author.avatar,
    email: author.email,
  };
}

export function serializePost(
  post: Prisma.PostGetPayload<object>,
): PostDTO {
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    content: post.content,
    subtitle: post.subtitle,
    summary: post.summary,
    seoTitle: post.seoTitle,
    metaDescription: post.metaDescription,
    tldr: post.tldr ?? [],
    coverImage: post.coverImage,
    viewCount: post.viewCount,
    isTrending: post.isTrending,
    publishedAt: toDate(post.publishedAt),
    updatedAt: toDate(post.updatedAt),
    categoryId: post.categoryId,
    authorId: post.authorId,
  };
}

export function serializePostWithCategory(
  post: Prisma.PostGetPayload<{ include: { category: true } }>,
): PostWithCategoryDTO {
  return {
    ...serializePost(post),
    category: serializeCategory(post.category),
  };
}

export function serializePostWithRelations(
  post: Prisma.PostGetPayload<{
    include: { category: true; author: true };
  }>,
): PostWithRelationsDTO {
  return {
    ...serializePostWithCategory(post),
    author: serializeAuthor(post.author),
  };
}

/**
 * Row shape produced by the card queries:
 * `include: { category: true, author: { select: { name, avatar } } }`.
 */
export type PostCardRow = Prisma.PostGetPayload<{
  include: {
    category: true;
    author: { select: { name: true; avatar: true } };
  };
}>;

/** Projection for cards and the trending API payload. */
export function serializePostCard(post: PostCardRow): PostCardDTO {
  return {
    title: post.title,
    slug: post.slug,
    summary: post.summary,
    coverImage: post.coverImage,
    viewCount: post.viewCount,
    isTrending: post.isTrending,
    publishedAt: toDate(post.publishedAt),
    category: serializeCategory(post.category),
    author: { name: post.author.name, avatar: post.author.avatar },
  };
}

// ── Cache-hit date revival ──────────────────────────────────────────────────
//
// `unstable_cache` JSON-serialises its return value, so on a cache HIT the
// `Date` fields above arrive as ISO strings even though the TS type says
// `Date`. These revivers run OUTSIDE the cached function (in the exported
// wrappers) so consumers always receive real `Date` objects.

export function revivePostCard(post: PostCardDTO): PostCardDTO {
  return { ...post, publishedAt: toDate(post.publishedAt as Date | string) };
}

export function revivePostWithRelations(
  post: PostWithRelationsDTO,
): PostWithRelationsDTO {
  return {
    ...post,
    publishedAt: toDate(post.publishedAt as Date | string),
    updatedAt: toDate(post.updatedAt as Date | string),
  };
}
