import { createHash, randomUUID } from "node:crypto";
import type { SubtitleFormat } from "@prisma/client";
import { CatalogueError, uploadMetadata } from "@/lib/admin-api";

const maxFileBytes = 4 * 1024 * 1024;
const maxBodyBytes = maxFileBytes + 64 * 1024;
const fileTypes = {
  SRT: ["application/x-subrip", "text/srt", "text/x-srt"],
  ASS: ["text/x-ssa", "text/x-ass", "application/x-ass", "application/x-ssa"],
  VTT: ["text/vtt"],
};

async function readForm(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new CatalogueError("Missing upload");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBodyBytes) {
      await reader.cancel();
      throw new CatalogueError("Subtitle upload is too large", 413);
    }
    chunks.push(new Uint8Array(value));
  }

  try {
    return await new Response(new Blob(chunks), { headers: request.headers }).formData();
  } catch {
    throw new CatalogueError("Malformed multipart request");
  }
}

function containsCues(text: string, format: SubtitleFormat) {
  if (format === "ASS") {
    return /^\[Script Info\]\s*$/im.test(text) && /^\[Events\]\s*$/im.test(text) &&
      /^Dialogue:\s*\d+,\d+:\d{2}:\d{2}\.\d{2},\d+:\d{2}:\d{2}\.\d{2},(?:[^,\n]*,){6}.+$/im.test(text);
  }
  if (format === "VTT") {
    return /^WEBVTT(?:[ \t].*)?\n/.test(text) &&
      /^(?:\d+:)?\d{2}:\d{2}\.\d{3}[ \t]+-->[ \t]+(?:\d+:)?\d{2}:\d{2}\.\d{3}.*\n[^\n]+/m.test(text);
  }
  return /^\d+\n\d{2,}:\d{2}:\d{2},\d{3}[ \t]+-->[ \t]+\d{2,}:\d{2}:\d{2},\d{3}.*\n[^\n]+/m.test(text);
}

export async function readSubtitleUpload(request: Request) {
  const form = await readForm(request);
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new CatalogueError("One non-empty file is required");
  if (file.size > maxFileBytes) throw new CatalogueError("File exceeds 4 MiB", 413);
  if (!/^[^/\\\x00-\x1f]{1,200}\.(srt|ass|vtt)$/i.test(file.name)) {
    throw new CatalogueError("Expected an SRT, ASS or VTT file");
  }
  const format = file.name.split(".").pop()!.toUpperCase() as SubtitleFormat;
  if (!["", "text/plain", "application/octet-stream", ...fileTypes[format]].includes(file.type)) {
    throw new CatalogueError("File type does not match the subtitle format");
  }

  if (Array.from(form.keys()).length > 12) throw new CatalogueError("Too many upload fields");
  const fields: Record<string, unknown> = Object.create(null);
  for (const [key, value] of form.entries()) {
    if (form.getAll(key).length !== 1) throw new CatalogueError("Duplicate upload field");
    if (key === "file") continue;
    if (typeof value !== "string") throw new CatalogueError("Unexpected file");
    const flag = key === "isPublished" || key === "isVerified";
    fields[key] = flag && (value === "true" || value === "false") ? value === "true" : value;
  }
  const metadata = uploadMetadata.safeParse(fields);
  if (!metadata.success || (metadata.data.format && metadata.data.format !== format)) {
    throw new CatalogueError("Invalid subtitle metadata");
  }

  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new CatalogueError("Expected UTF-8 subtitle text");
  }
  if (text.includes("\0") || !containsCues(text.replace(/\r\n?/g, "\n").trim(), format)) {
    throw new CatalogueError("Invalid subtitle content");
  }
  return { file, data: { ...metadata.data, format, fileSizeKb: Math.ceil(file.size / 1024) } };
}

function cloudConfig() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !/^[a-zA-Z0-9_-]+$/.test(cloud) || !key || !secret) {
    throw new CatalogueError("Subtitle storage is not configured", 503);
  }
  return { cloud, key, secret };
}

export async function uploadSubtitle(file: File, format: SubtitleFormat) {
  const { cloud, key, secret } = cloudConfig();
  const publicId = "admin_upload/subtitles/" + randomUUID() + "." + format.toLowerCase();
  const params = {
    overwrite: "false",
    public_id: publicId,
    timestamp: String(Math.floor(Date.now() / 1000)),
    type: "authenticated",
  };
  // Cloudinary signs sorted upload fields, excluding file, resource type and API key.
  const signed = Object.entries(params).map(([name, value]) => name + "=" + value).join("&");
  const body = new FormData();
  for (const [name, value] of Object.entries(params)) body.set(name, value);
  body.set("api_key", key);
  body.set("signature", createHash("sha256").update(signed + secret).digest("hex"));
  body.set("file", file, publicId.split("/").pop());

  try {
    const response = await fetch("https://api.cloudinary.com/v1_1/" + cloud + "/raw/upload", {
      method: "POST", body, redirect: "error", signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (result.public_id !== publicId || result.resource_type !== "raw" ||
        result.type !== "authenticated" || result.bytes !== file.size) throw new Error();
    return "https://res.cloudinary.com/" + cloud + "/raw/authenticated/" + publicId;
  } catch {
    throw new CatalogueError("Subtitle storage upload failed", 502);
  }
}

export async function removeSubtitleUpload(stored: string) {
  const { cloud, key, secret } = cloudConfig();
  const prefix = `https://res.cloudinary.com/${cloud}/raw/authenticated/`;
  if (!stored.startsWith(prefix)) throw new CatalogueError("Unknown storage path");
  const publicId = stored.slice(prefix.length);
  if (!/^admin_upload\/subtitles\/[a-f0-9-]{36}\.(srt|ass|vtt)$/.test(publicId)) throw new CatalogueError("Unknown storage path");
  const timestamp = String(Math.floor(Date.now() / 1000));
  const params = { public_id: publicId, timestamp, type: "authenticated" };
  const signed = Object.entries(params).map(([name, value]) => name + "=" + value).join("&");
  const body = new FormData();
  for (const [name, value] of Object.entries(params)) body.set(name, value);
  body.set("api_key", key);
  body.set("signature", createHash("sha256").update(signed + secret).digest("hex"));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/raw/destroy`, {
    method: "POST", body, redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Cloudinary cleanup failed");
  const result = await response.json();
  if (result.result !== "ok" && result.result !== "not found") throw new Error("Cloudinary cleanup failed");
}

// Only sign server-generated subtitle paths, after the public publication checks.
export function subtitleDeliveryUrl(stored: string) {
  const { cloud, secret } = cloudConfig();
  const prefix = "https://res.cloudinary.com/" + cloud + "/raw/authenticated/";
  const path = stored.slice(prefix.length);
  if (!stored.startsWith(prefix) || !/^admin_upload\/subtitles\/[a-f0-9-]{36}\.(srt|ass|vtt)$/.test(path)) {
    throw new CatalogueError("Unknown storage path");
  }
  const signature = createHash("sha256").update(path + secret).digest("base64url").slice(0, 8);
  return prefix + "s--" + signature + "--/" + path;
}
