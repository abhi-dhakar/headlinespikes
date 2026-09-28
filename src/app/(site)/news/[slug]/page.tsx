import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { AuthorBadge } from "@/components/author-badge";
import { JsonLd } from "@/components/json-ld";
import { ReadingProgress } from "@/components/reading-progress";
import { SocialShareBar } from "@/components/social-share-bar";
import { TldrCallout } from "@/components/tldr-callout";
import { ViewTracker } from "@/components/view-tracker";
import {
  buildBreadcrumbJsonLd,
  buildNewsArticleJsonLd,
  buildPostMetadata,
} from "@/lib/seo";
import { absoluteUrl, siteConfig } from "@/lib/site";
import { sanitizeArticleHtml } from "@/lib/sanitize";
import { deriveTldrPoints } from "@/lib/utils";
import { getAllPublishedSlugs, getPostBySlug } from "@/server/posts";

interface ArticlePageProps {
  params: Promise<{ slug: string }>;
}

/**
 * Article reading experience — `/news/[slug]`.
 *
 * ISR: statically generated per slug (`generateStaticParams`), data served
 * from `cachedData()` tagged `post:<slug>` / `posts`, refreshed instantly
 * by `POST /api/revalidate` and floored at 300 s.
 *
 * UX layers (client JS kept to three tiny islands):
 *  - <ReadingProgress/>  — rAF-throttled transform-only scroll bar
 *  - <SocialShareBar/>   — clipboard copy state
 *  - <ViewTracker/>      — one sendBeacon per visit
 */
export const revalidate = 300; // mirrors REVALIDATE_INTERVALS.post (segment config must be literal)
export const dynamicParams = true;

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  const posts = await getAllPublishedSlugs();
  return posts.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: ArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return { title: "Article not found", robots: { index: false } };
  return buildPostMetadata(post);
}

export default async function ArticlePage({ params }: ArticlePageProps) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) notFound();

  const canonicalUrl = absoluteUrl(`/news/${post.slug}`);
  const tldrPoints = deriveTldrPoints(post.tldr, post.summary);
  // Tiptap HTML stories are sanitised; plain-text bodies are rendered as paragraphs.
  const isHtmlContent = post.content.trimStart().startsWith("<");
  const safeHtml = isHtmlContent ? sanitizeArticleHtml(post.content) : "";
  const paragraphs = isHtmlContent
    ? []
    : post.content.split(/\n\n+/).filter(Boolean);

  return (
    <>
      {/* Dynamic NewsArticle + Breadcrumb structured data */}
      <JsonLd data={buildNewsArticleJsonLd(post)} />
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: post.category.name, path: `/category/${post.category.slug}` },
          { name: post.title, path: `/news/${post.slug}` },
        ])}
      />

      <ReadingProgress />
      <ViewTracker slug={post.slug} />
      <SocialShareBar url={canonicalUrl} title={post.title} />

      <article className="mx-auto max-w-3xl pb-20 lg:pb-8">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to latest
        </Link>

        <header className="mb-6">
          <h1 className="font-serif text-3xl leading-[1.15] font-black md:text-5xl">
            {post.title}
          </h1>

          {/* One-line deck under the headline */}
          <p className="mt-4 text-lg text-muted-foreground">{(post.subtitle || post.summary).replace(/^TL;DR\s*[—-]\s*/i, "")}</p>

          <div className="mt-6">
            <AuthorBadge
              author={post.author}
              category={post.category}
              publishedAt={post.publishedAt}
              viewCount={post.viewCount}
              content={post.content}
              isTrending={post.isTrending}
            />
          </div>
        </header>

        {/* TL;DR — 3 bullet points above the fold */}
        <TldrCallout points={tldrPoints} />

        {/* Hero image — fixed aspect frame, priority LCP image, zero CLS */}
        <figure className="relative mb-8 aspect-[16/9] w-full overflow-hidden rounded-xl bg-muted">
          <Image
            src={post.coverImage ?? siteConfig.defaultCoverImage}
            alt={post.title}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 768px"
            className="object-cover"
          />
        </figure>

        {/* Article body — @tailwindcss/typography prose, dark-mode aware.
            HTML bodies are sanitised at render time (defence in depth). */}
        <div className="prose prose-lg max-w-none prose-headings:font-serif prose-a:text-primary prose-a:underline-offset-4">
          {isHtmlContent ? (
            <div dangerouslySetInnerHTML={{ __html: safeHtml }} />
          ) : (
            paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)
          )}
        </div>
      </article>
    </>
  );
}
