import Image from "next/image";
import Link from "next/link";
import { Clock3, Eye } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { siteConfig } from "@/lib/site";
import { formatCount, formatTimeAgo } from "@/lib/utils";
import type { PostCardDTO } from "@/types";

interface HeroStoryProps {
  post: PostCardDTO;
  /**
   * Load the cover image eagerly. Only the FIRST slide of the carousel should
   * set this — every other slide stays lazy so the LCP budget is untouched.
   */
  priority?: boolean;
  /** 1-based slide position, rendered as a "1 / 5" counter when > 0. */
  slideIndex?: number;
  /** Total number of slides (paired with `slideIndex`). */
  slideCount?: number;
}

/**
 * Homepage hero slide — full-bleed image with gradient scrim, overlaid
 * headline, author and timestamp.
 *
 * CLS/perf: fixed aspect-ratio frame + `priority` LCP image on the first slide
 * + `sizes` tuned to the responsive layout. Text sits on a strong scrim for
 * WCAG contrast in both themes.
 */
export function HeroStory({ post, priority = false, slideIndex, slideCount }: HeroStoryProps) {
  const href = `/news/${post.slug}`;
  const image = post.coverImage ?? siteConfig.defaultCoverImage;

  return (
    <article className="group relative overflow-hidden rounded-2xl border bg-card">
      <Link href={href} aria-label={post.title}>
        <div className="relative aspect-[16/10] w-full sm:aspect-[16/8] lg:aspect-[16/7]">
          <Image
            src={image}
            alt={post.title}
            fill
            priority={priority}
            sizes="(max-width: 1024px) 100vw, 640px"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
          {/* Scrim for contrast */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
          />

          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-3 p-5 sm:p-7">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-primary text-primary-foreground">
                {post.category.name}
              </Badge>
              <Badge className="bg-white/15 text-white ring-1 ring-white/30 backdrop-blur-sm">
                {post.isTrending ? "🔥 Trending" : "⭐ Editor’s pick"}
              </Badge>
              {slideIndex && slideCount && slideCount > 1 ? (
                <Badge className="bg-black/35 text-white ring-1 ring-white/30 backdrop-blur-sm tabular-nums">
                  {slideIndex} / {slideCount}
                </Badge>
              ) : null}
            </div>

            <h2 className="max-w-3xl font-serif text-2xl font-black leading-tight text-white sm:text-3xl lg:text-4xl">
              {post.title}
            </h2>

            <p className="line-clamp-2 max-w-2xl text-sm text-white/85 sm:text-base">
              {post.summary}
            </p>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80 sm:text-sm">
              <span className="flex items-center gap-1.5 font-medium text-white">
                {post.author.avatar ? (
                  <Image
                    src={post.author.avatar}
                    alt=""
                    width={24}
                    height={24}
                    className="size-6 rounded-full object-cover ring-1 ring-white/40"
                  />
                ) : null}
                {post.author.name}
              </span>
              <span className="flex items-center gap-1">
                <Clock3 className="size-3.5" aria-hidden="true" />
                <time dateTime={post.publishedAt.toISOString()}>
                  {formatTimeAgo(post.publishedAt)}
                </time>
              </span>
              <span className="flex items-center gap-1">
                <Eye className="size-3.5" aria-hidden="true" />
                {formatCount(post.viewCount)} views
              </span>
            </div>
          </div>
        </div>
      </Link>
    </article>
  );
}
