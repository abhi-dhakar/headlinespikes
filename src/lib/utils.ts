import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge Tailwind class names with conflict resolution (shadcn/ui standard). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * `unstable_cache` serialises values to JSON, so `Date` fields come back as
 * ISO strings on cache hits but as real `Date`s on the first (uncached) call.
 * This normaliser guarantees a `Date` regardless of which path served the data.
 */
export function toDate(value: Date | string | number | null | undefined): Date {
  return value instanceof Date ? value : new Date(value ?? Date.now());
}

/** Human-readable absolute date, e.g. "19 Sep 2026". */
export function formatDate(
  date: Date | string,
  opts: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    year: "numeric",
  },
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    ...opts,
  }).format(toDate(date));
}

/** Relative "time ago" string, e.g. "3 hours ago". */
export function formatTimeAgo(date: Date | string): string {
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const diffMs = toDate(date).getTime() - Date.now();
  const diffMin = Math.round(diffMs / 60_000);
  const diffHr = Math.round(diffMin / 60);
  const diffDay = Math.round(diffHr / 24);

  if (Math.abs(diffMin) < 60) return rtf.format(diffMin, "minute");
  if (Math.abs(diffHr) < 24) return rtf.format(diffHr, "hour");
  if (Math.abs(diffDay) < 30) return rtf.format(diffDay, "day");
  return formatDate(date);
}

/** Compact view-count formatting, e.g. 48210 → "48.2K". */
export function formatCount(count: number): string {
  return new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
}

/** Approximate reading time from raw content length (~200 wpm).
 *  Handles both plain-text (pipeline) and HTML (Tiptap editor) content. */
export function readingTime(content: string): number {
  const text = content.trimStart().startsWith("<") ? stripHtmlTags(content) : content;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/** Rough tag/entity stripper for word counts — NOT a sanitiser. */
export function stripHtmlTags(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ");
}

/**
 * Resolve the TL;DR bullet points for an article callout.
 * Prefers curated `tldr` entries; falls back to splitting the summary into
 * up to 3 sentences (stripping a leading "TL;DR — " prefix if present).
 */
export function deriveTldrPoints(tldr: string[], summary: string): string[] {
  if (tldr.length > 0) return tldr.slice(0, 3);
  const cleaned = summary.replace(/^TL;DR\s*[—-]\s*/i, "").trim();
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return sentences.slice(0, 3);
}

/** Deterministic slug generator (also used by the seed / admin tooling). */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Hard-truncate to a column limit (no ellipsis — DB-safe). */
export function truncateTo(input: string, max: number): string {
  return input.length <= max ? input : input.slice(0, max);
}
