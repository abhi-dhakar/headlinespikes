import { Node, mergeAttributes } from "@tiptap/core";

/**
 * Custom Tiptap nodes for the HeadlineSpikes editor.
 *
 *  - CalloutNode  → <div data-callout="tldr"> — the TL;DR / key-facts box.
 *  - XEmbedNode   → <blockquote data-x-embed="URL"> — embedded X/Twitter post
 *                   (rendered as a quote card link on the public site; no
 *                   third-party JS is loaded on reader pages).
 *
 * Both survive the sanitiser allow-list (see `lib/sanitize.ts`).
 */

export const CalloutNode = Node.create({
  name: "callout",
  group: "block",
  content: "paragraph+",
  defining: true,

  parseHTML() {
    return [{ tag: 'div[data-callout]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-callout": "tldr",
        class: "hs-callout",
      }),
      0,
    ];
  },

  addCommands() {
    return {
      insertCallout:
        () =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            content: [{ type: "paragraph", content: [{ type: "text", text: "Key point — replace with a TL;DR bullet." }] }],
          }),
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Shift-c": () => this.editor.commands.insertCallout(),
    };
  },
});

export const XEmbedNode = Node.create({
  name: "xEmbed",
  group: "block",
  atom: true,
  draggable: true,

  addAttributes() {
    return {
      url: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-x-embed"),
        renderHTML: (attributes) => ({ "data-x-embed": attributes.url }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "blockquote[data-x-embed]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const url = String(HTMLAttributes["data-x-embed"] ?? "");
    return [
      "blockquote",
      mergeAttributes(HTMLAttributes, { class: "hs-x-embed" }),
      ["a", { href: url, target: "_blank", rel: "noopener noreferrer nofollow" }, `Embedded X post — ${url}`],
    ];
  },

  addCommands() {
    return {
      insertXEmbed:
        (url: string) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { url } }),
    };
  },
});

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    callout: { insertCallout: () => ReturnType };
    xEmbed: { insertXEmbed: (url: string) => ReturnType };
  }
}
