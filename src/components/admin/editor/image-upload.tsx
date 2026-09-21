"use client";

import * as React from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";

import { createUploadSignature } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Featured-image field.
 *
 * Uploads go **direct from the browser to Cloudinary** using a signature
 * minted by a server action (the API secret never reaches the client). When
 * Cloudinary env vars are absent it degrades to a plain URL input so the
 * editor remains fully usable in development.
 */
export function ImageUpload({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [urlInput, setUrlInput] = React.useState(value ?? "");

  React.useEffect(() => setUrlInput(value ?? ""), [value]);

  async function handleFile(file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("Only image files can be uploaded.");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error("Image is larger than 5 MB.");
      return;
    }

    setUploading(true);
    try {
      const result = await createUploadSignature();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (!result.data) {
        toast.info("Cloudinary is not configured — paste an image URL instead.");
        return;
      }
      const { cloudName, apiKey, signedParams, signature } = result.data;

      // Echo back exactly the parameters covered by `signature` — appending
      // anything else here without signing it server-side invalidates it.
      const form = new FormData();
      form.append("file", file);
      for (const [key, val] of Object.entries(signedParams)) {
        form.append(key, val);
      }
      form.append("api_key", apiKey);
      form.append("signature", signature);

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        { method: "POST", body: form },
      );
      const payload = (await response.json().catch(() => null)) as {
        secure_url?: string;
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        throw new Error(
          payload?.error?.message ?? `Cloudinary responded ${response.status}`,
        );
      }
      if (payload?.secure_url) {
        onChange(payload.secure_url);
        toast.success("Image uploaded to Cloudinary.");
      } else {
        toast.error("Cloudinary response had no image URL.");
      }
    } catch (error) {
      console.error("[admin] image upload failed:", error);
      const detail = error instanceof Error ? error.message : null;
      toast.error(
        detail
          ? `Upload failed — ${detail}`
          : "Upload failed — you can paste an image URL instead.",
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {value ? (
        <div className="group relative overflow-hidden rounded-lg border">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={value} alt="Featured image preview" className="aspect-video w-full object-cover" />
          <div className="absolute right-2 top-2 flex gap-1.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
            <Button
              type="button"
              size="icon"
              variant="destructive"
              className="size-7"
              aria-label="Remove image"
              onClick={() => onChange(null)}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        aria-label="Upload featured image"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void handleFile(file);
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={uploading}
        onClick={() => fileInputRef.current?.click()}
      >
        {uploading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <ImagePlus className="size-4" aria-hidden="true" />
        )}
        {uploading ? "Uploading…" : "Upload image"}
      </Button>

      <div className="flex items-center gap-1.5">
        <Label htmlFor="image-url" className="sr-only">
          Image URL
        </Label>
        <Input
          id="image-url"
          type="url"
          placeholder="…or paste an image URL"
          value={urlInput}
          onChange={(event) => setUrlInput(event.target.value)}
          className="h-8 text-xs"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 shrink-0 text-xs"
          onClick={() => onChange(urlInput.trim() || null)}
        >
          Set
        </Button>
      </div>
    </div>
  );
}
