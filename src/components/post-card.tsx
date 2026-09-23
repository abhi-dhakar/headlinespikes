import Image from "next/image";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { siteConfig } from "@/lib/site";
import { formatCount, formatTimeAgo } from "@/lib/utils";
import type { PostCardDTO } from "@/types";

interface PostCardProps {
  post: PostCardDTO;
  /** Render rank number (used by the trending board). */
  rank?: number;
  /** Compact horizontal layout (rails, lists). */
  compact?: boolean;
}

/**
 * Universal article card. Pure server component — zero client JS.
 * Cover art renders inside a fixed aspect-ratio frame (zero CLS) via
 * next/image with AVIF/WebP negotiation.
 */
export function PostCard({ post, rank, compact = false }: PostCardProps) {
  const href = `/news/${post.slug}`;

  if (compact) {
    return (
      <Card className="gap-3 py-3">
        <CardContent className="flex items-start gap-3">
          {rank !== undefined && (
            <span
              aria-hidden="true"
              className="font-serif text-2xl font-black leading-none text-primary/40"
            >
              {rank}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <Link href={href} className="group block">
              <h3 className="line-clamp-2 text-sm font-semibold leading-snug group-hover:text-primary">
                {post.title}
              </h3>
            </Link>
            <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">{post.category.name}</Badge>
              <span aria-label={`${post.viewCount} views`}>
                {formatCount(post.viewCount)} views
              </span>
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="group h-full overflow-hidden py-0 transition-shadow hover:shadow-md">
      <Link
        href={href}
        aria-label={post.title}
        className="relative block aspect-[16/9] w-full overflow-hidden bg-muted"
      >
        <Image
          src={post.coverImage ?? siteConfig.defaultCoverImage}
          alt={post.title}
          fill
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <span className="absolute top-3 left-3 flex gap-2">
          <Badge className="shadow-sm">{post.category.name}</Badge>
          {post.viewCount > 20_000 && (
            <Badge variant="trending" className="bg-background/90 backdrop-blur-sm">
              🔥 Trending
            </Badge>
          )}
        </span>
      </Link>

      <CardHeader className="pt-1">
        <CardTitle className="text-lg leading-snug">
          <Link href={href} className="hover:text-primary">
            <span className="line-clamp-3">{post.title}</span>
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1">
        <p className="line-clamp-2 text-sm text-muted-foreground">
          {post.summary}
        </p>
      </CardContent>
      <CardFooter className="justify-between pb-4 text-xs text-muted-foreground">
        <span className="flex min-w-0 items-center gap-1.5">
          {post.author.avatar ? (
            <Image
              src={post.author.avatar}
              alt=""
              width={20}
              height={20}
              className="size-5 shrink-0 rounded-full object-cover"
              loading="lazy"
            />
          ) : null}
          <span className="truncate">{post.author.name}</span>
        </span>
        <span className="shrink-0">
          <time dateTime={post.publishedAt.toISOString()}>
            {formatTimeAgo(post.publishedAt)}
          </time>{" "}
          · {formatCount(post.viewCount)} views
        </span>
      </CardFooter>
    </Card>
  );
}
