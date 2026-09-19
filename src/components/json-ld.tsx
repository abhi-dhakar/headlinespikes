interface JsonLdProps {
  /** Fully-built schema.org object (see `src/lib/seo.ts`). */
  data: Record<string, unknown>;
}

/**
 * Injects a JSON-LD <script> block. Server-only by construction — `data` is
 * built in RSC land and serialised once at render time.
 */
export function JsonLd({ data }: JsonLdProps) {
  return (
    <script
      type="application/ld+json"
      // JSON.stringify output is safe inside <script> once "</" is escaped.
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
