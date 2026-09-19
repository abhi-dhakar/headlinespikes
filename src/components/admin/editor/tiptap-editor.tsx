"use client";

import * as React from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import TiptapImage from "@tiptap/extension-image";
import {
  Bold,
  Code,
  Heading2,
  Heading3,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Redo2,
  Undo2,
  Zap,
  ImageIcon,
} from "lucide-react";

/** X (Twitter) logo — lucide ships no brand icons. */
function XLogoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { CalloutNode, XEmbedNode } from "./extensions";

/**
 * Rich-text editor (Tiptap v3).
 *
 * Schema: StarterKit (paragraphs, H2/H3, lists, blockquote, bold/italic/code,
 * undo history) + Image + the two custom nodes — TL;DR Callout and X/Twitter
 * embed. Loaded with `next/dynamic { ssr: false }` from the editor form.
 */

interface TiptapEditorProps {
  content: string;
  onChange: (html: string) => void;
}

export function TiptapEditor({ content, onChange }: TiptapEditorProps) {
  const [dialog, setDialog] = React.useState<null | "link" | "image" | "xembed">(null);
  const [dialogValue, setDialogValue] = React.useState("");

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Placeholder.configure({
        placeholder: "Write the story… (H2/H3 subheadings, quotes, callouts)",
      }),
      TiptapImage.configure({ allowBase64: false }),
      CalloutNode,
      XEmbedNode,
    ],
    content,
    editorProps: {
      attributes: {
        class:
          "tiptap prose prose-base dark:prose-invert max-w-none min-h-[55vh] focus:outline-none px-5 py-4",
      },
    },
    onUpdate: ({ editor: instance }) => onChange(instance.getHTML()),
  });

  // External content changes (e.g. after AI generation + refresh) sync in.
  React.useEffect(() => {
    if (editor && content !== editor.getHTML()) {
      editor.commands.setContent(content, { emitUpdate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, content]);

  function applyDialog() {
    if (!editor) return;
    const value = dialogValue.trim();
    if (!value) return;

    if (dialog === "link") {
      const url = /^https?:\/\//.test(value) ? value : `https://${value}`;
      editor.chain().focus().setLink({ href: url, target: "_blank", rel: "noopener noreferrer nofollow" }).run();
    } else if (dialog === "image") {
      const url = /^https?:\/\//.test(value) ? value : `https://${value}`;
      editor.chain().focus().setImage({ src: url }).run();
    } else if (dialog === "xembed") {
      const url = /^https?:\/\//.test(value) ? value : `https://${value}`;
      editor.chain().focus().insertXEmbed(url).run();
    }
    setDialog(null);
    setDialogValue("");
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      {editor && (
        <Toolbar
          editor={editor}
          onLink={() => {
            setDialogValue(editor.getAttributes("link").href ?? "");
            setDialog("link");
          }}
          onImage={() => {
            setDialogValue("");
            setDialog("image");
          }}
          onXEmbed={() => {
            setDialogValue("");
            setDialog("xembed");
          }}
        />
      )}
      <EditorContent editor={editor} />

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialog === "link" && "Insert link"}
              {dialog === "image" && "Insert image (URL)"}
              {dialog === "xembed" && "Embed X (Twitter) post"}
            </DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            type="url"
            value={dialogValue}
            onChange={(event) => setDialogValue(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && applyDialog()}
            placeholder={
              dialog === "xembed"
                ? "https://x.com/user/status/123…"
                : "https://…"
            }
          />
          <DialogFooter>
            <Button variant="outline" type="button" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button type="button" onClick={applyDialog}>
              Insert
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Toolbar ─────────────────────────────────────────────────────────────────

function ToolbarButton({
  onClick,
  active,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40",
        active && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px bg-border" />;
}

function Toolbar({
  editor,
  onLink,
  onImage,
  onXEmbed,
}: {
  editor: Editor;
  onLink: () => void;
  onImage: () => void;
  onXEmbed: () => void;
}) {
  return (
    <div
      className="flex flex-wrap items-center gap-0.5 border-b bg-muted/40 px-2 py-1.5"
      role="toolbar"
      aria-label="Text formatting"
    >
      <ToolbarButton
        label="Bold (Ctrl+B)"
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Italic (Ctrl+I)"
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Inline code"
        active={editor.isActive("code")}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton
        label="Heading 2"
        active={editor.isActive("heading", { level: 2 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      >
        <Heading2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Heading 3"
        active={editor.isActive("heading", { level: 3 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
      >
        <Heading3 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Bullet list"
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Blockquote"
        active={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton
        label="TL;DR callout (Ctrl+Shift+C)"
        active={editor.isActive("callout")}
        onClick={() => editor.chain().focus().insertCallout().run()}
      >
        <Zap className="size-4" />
      </ToolbarButton>
      <ToolbarButton label="Embed X post" onClick={onXEmbed}>
        <XLogoIcon className="size-3.5" />
      </ToolbarButton>
      <ToolbarButton label="Insert image URL" onClick={onImage}>
        <ImageIcon className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Insert link"
        active={editor.isActive("link")}
        onClick={onLink}
      >
        <Link2 className="size-4" />
      </ToolbarButton>

      <ToolbarDivider />

      <ToolbarButton
        label="Undo"
        disabled={!editor.can().undo()}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 className="size-4" />
      </ToolbarButton>
      <ToolbarButton
        label="Redo"
        disabled={!editor.can().redo()}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 className="size-4" />
      </ToolbarButton>
    </div>
  );
}
