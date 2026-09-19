import { z } from "zod";

import { deriveTldrPoints } from "@/lib/utils";

/**
 * "Auto-Generate Article via AI" backend.
 *
 * If `OPENAI_API_KEY` is set, calls the Chat Completions API for a real
 * rewrite (JSON mode, 20 s timeout, Zod-validated response). Otherwise — or
 * on any API failure — falls back to a deterministic template composer that
 * expands the wire snippet into a structured, editable article body.
 * Either way the queue action gets valid Tiptap-ready HTML.
 */

export interface GeneratedArticle {
  title: string;
  summary: string;
  tldr: string[];
  contentHtml: string;
  generator: "openai" | "template";
}

export interface GenerationSource {
  title: string;
  snippet: string;
  keywords: string[];
  sourceName?: string | null;
  sourceUrl?: string | null;
}

const aiResponseSchema = z.object({
  title: z.string().min(3).max(300),
  summary: z.string().max(500),
  tldr: z.array(z.string().max(200)).min(1).max(3),
  content_html: z.string().min(50).max(100_000),
});

async function generateWithOpenAI(
  source: GenerationSource,
  apiKey: string,
): Promise<GeneratedArticle | null> {
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0.6,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a newsroom writer for HeadlineSpikes.com. Rewrite wire copy into an original, neutral, well-structured news article. Respond ONLY with JSON: {\"title\": string, \"summary\": string (<=500 chars), \"tldr\": string[3] (<=200 chars each), \"content_html\": string}. content_html uses only <h2>, <h3>, <p>, <ul>, <li>, <blockquote> tags, 4-7 paragraphs, no links, no fabrication beyond the provided facts.",
          },
          {
            role: "user",
            content: [
              `Headline: ${source.title}`,
              `Wire snippet: ${source.snippet}`,
              source.keywords.length ? `Trending keywords: ${source.keywords.join(", ")}` : "",
              source.sourceName ? `Original outlet: ${source.sourceName}` : "",
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ],
      }),
      signal: AbortSignal.timeout(20_000),
    });

    if (!response.ok) {
      console.warn(`[ai-writer] OpenAI HTTP ${response.status} — using template fallback`);
      return null;
    }

    const body = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = body.choices?.[0]?.message?.content;
    if (!raw) return null;

    const parsed = aiResponseSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      console.warn("[ai-writer] OpenAI response failed validation — using template fallback");
      return null;
    }

    return {
      title: parsed.data.title,
      summary: parsed.data.summary,
      tldr: parsed.data.tldr.slice(0, 3),
      contentHtml: parsed.data.content_html,
      generator: "openai",
    };
  } catch (error) {
    console.warn(
      "[ai-writer] OpenAI call failed — using template fallback:",
      error instanceof Error ? error.message : error,
    );
    return null;
  }
}

/** Deterministic template composer — always available, zero external calls. */
export function generateWithTemplate(source: GenerationSource): GeneratedArticle {
  const snippet = source.snippet.trim();
  const sentences = snippet
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  const lead = sentences[0] ?? source.title;
  const detail = sentences.slice(1).join(" ");
  const keywordLine = source.keywords.length
    ? `The story is trending around: ${source.keywords.join(", ")}.`
    : "";

  const contentHtml = [
    `<h2>What happened</h2>`,
    `<p>${escapeHtml(lead)}</p>`,
    detail ? `<p>${escapeHtml(detail)}</p>` : "",
    `<h2>Why it matters</h2>`,
    `<p>${escapeHtml(
      `Developments like this carry wide-reaching impact for readers following ${
        source.keywords[0] ?? "this story"
      }. ${keywordLine} HeadlineSpikes will update this article as more information becomes available from official sources.`,
    )}</p>`,
    `<blockquote>Editor's note: auto-generated from a wire snippet${
      source.sourceName ? ` (${escapeHtml(source.sourceName)})` : ""
    }. Review, expand and add original reporting before publishing.</blockquote>`,
    `<h2>What's next</h2>`,
    `<p>${escapeHtml(
      "Editors should verify claims against primary sources, add quotes and context, and update the TL;DR bullets to reflect the final story.",
    )}</p>`,
  ]
    .filter(Boolean)
    .join("\n");

  return {
    title: source.title,
    summary: snippet.slice(0, 500) || source.title,
    tldr: deriveTldrPoints([], snippet).length > 0
      ? deriveTldrPoints([], snippet)
      : [source.title],
    contentHtml,
    generator: "template",
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function generateArticleFromSource(
  source: GenerationSource,
): Promise<GeneratedArticle> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (apiKey) {
    const result = await generateWithOpenAI(source, apiKey);
    if (result) return result;
  }
  return generateWithTemplate(source);
}
