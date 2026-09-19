import Image from "next/image";
import { Clock3, Eye } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { formatCount, formatDate, readingTime } from "@/lib/utils";
import type { AuthorDTO, CategoryDTO } from "@/types";

interface AuthorBadgeProps {
  author: AuthorDTO;
  category: CategoryDTO;
  publishedAt: Date;
  viewCount: number;
  content: string;
  isTrending: boolean;
}

/**
 * Byline cluster under the headline: category + trending chips, avatar-backed
 * author badge, publish date, reading time and live view count.
 */
export function AuthorBadge({
  author,
  category,
  publishedAt,
  viewCount,
  content,
  isTrending,
}: AuthorBadgeProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>{category.name}</Badge>
        {isTrending && <Badge variant="trending">🔥 Trending</Badge>}
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
        <span className="flex items-center gap-2.5">
          {author.avatar ? (
            <Image
              src={author.avatar}
              alt=""
              width={40}
              height={40}
              className="size-10 rounded-full object-cover ring-2 ring-primary/20"
              priority
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex size-10 items-center justify-center rounded-full bg-primary/15 font-serif text-base font-bold text-primary"
            >
              {author.name.charAt(0)}
            </span>
          )}
          <span className="leading-tight">
            <span className="block font-semibold text-foreground">
              {author.name}
            </span>
            <span className="block text-xs">
              <time dateTime={publishedAt.toISOString()}>
                {formatDate(publishedAt, {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </time>
            </span>
          </span>
        </span>

        <span className="flex items-center gap-1.5">
          <Clock3 className="size-4" aria-hidden="true" />
          {readingTime(content)} min read
        </span>
        <span className="flex items-center gap-1.5">
          <Eye className="size-4" aria-hidden="true" />
          {formatCount(viewCount)} views
        </span>
      </div>
    </div>
  );
}
