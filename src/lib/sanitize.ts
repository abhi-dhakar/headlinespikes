import sanitizeHtml from "sanitize-html";

/**
 * Single sanitisation policy for article HTML (Tiptap output).
 *
 * Applied TWICE by design:
 *  1. at write time in the `saveArticle` server action, and
 *  2. at render time on the public article page (defence in depth — the DB
 *     may also contain pipeline-ingested or legacy content).
 *
 * Allow-list covers the Tiptap schema: headings, lists, quotes, links,
 * inline markup, images, TL;DR callout divs and X-embed blockquotes.
 * No iframes / scripts / styles / event handlers, ever.
 */
export const ARTICLE_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    "h2",
    "h3",
    "h4",
    "p",
    "ul",
    "ol",
    "li",
    "blockquote",
    "a",
    "strong",
    "b",
    "em",
    "i",
    "code",
    "pre",
    "br",
    "hr",
    "img",
    "figure",
    "figcaption",
    "div",
    "span",
  ],
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height", "class"],
    div: ["class", "data-callout"],
    blockquote: ["class", "data-url", "data-author", "data-x-embed"],
    span: ["class"],
    figcaption: ["class"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  allowProtocolRelative: false,
  disallowedTagsMode: "discard",
  transformTags: {
    a: sanitizeHtml.simpleTransform("a", {
      rel: "noopener noreferrer nofollow",
      target: "_blank",
    }),
  },
};

export function sanitizeArticleHtml(html: string): string {
  return sanitizeHtml(html, ARTICLE_SANITIZE_OPTIONS);
}

/** Plain-text length for word counts / reading time (tags stripped). */
export function htmlToTextLength(html: string): number {
  const text = html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return text.split(" ").filter(Boolean).length;
}
