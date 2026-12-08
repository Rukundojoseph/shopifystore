import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// Storage abstraction. Uses Supabase Storage when SUPABASE_URL and the service
// role key are configured; otherwise writes to ./storage/uploads (dev).

/** Largest image accepted before compression (they are shrunk to WebP on upload). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
/**
 * PDFs are stored as-is. Kept under Vercel's 4.5 MB request-body limit for
 * serverless functions, so uploads don't fail at the platform edge.
 */
export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
/** Largest file of any kind (checked before reading the body). */
export const MAX_FILE_BYTES = Math.max(MAX_UPLOAD_BYTES, MAX_DOCUMENT_BYTES);
export const LOCAL_ROOT = path.join(process.cwd(), "storage", "uploads");
const BUCKET = "media";
/** Longest side of a stored image; larger photos are scaled down. */
export const MAX_IMAGE_DIMENSION = 2000;
const WEBP_QUALITY = 80;

export type FileKind = "image" | "document";
export type Sniffed = { mime: string; ext: string; kind: FileKind };

/** Detects the real file type from magic bytes — the browser-supplied type is not trusted. */
export function sniffImage(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { mime: "image/png", ext: "png" };
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (buf.subarray(0, 6).toString("ascii") === "GIF87a" || buf.subarray(0, 6).toString("ascii") === "GIF89a") return { mime: "image/gif", ext: "gif" };
  return null;
}

/** Images, or a PDF document. */
export function sniffFile(buf: Buffer): Sniffed | null {
  const img = sniffImage(buf);
  if (img) return { ...img, kind: "image" };
  if (buf.length >= 8 && buf.subarray(0, 5).toString("ascii") === "%PDF-") return { mime: "application/pdf", ext: "pdf", kind: "document" };
  return null;
}

/** Object keys are always "<store uuid>/<random uuid>.<ext>" — anything else is refused. */
export const KEY_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif|pdf)$/;
export const isValidKey = (key: string) => KEY_RE.test(key);

function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

export type PreparedFile = { buf: Buffer; mime: string; ext: string; kind: FileKind; originalSize: number };

/**
 * Re-encodes an image as WebP: fixes EXIF rotation, scales it to at most
 * MAX_IMAGE_DIMENSION px, strips metadata (GPS, camera) and keeps animation
 * (GIF/WebP). If an input WebP would only grow, the original is kept.
 */
export async function optimizeImage(buf: Buffer, ext: string): Promise<{ buf: Buffer; mime: string; ext: string }> {
  const sharp = (await import("sharp")).default;
  const animated = ext === "gif" || ext === "webp";
  let pipeline = sharp(buf, { animated, limitInputPixels: 80_000_000 });
  if (!animated) pipeline = pipeline.rotate();
  const out = await pipeline
    .resize({ width: MAX_IMAGE_DIMENSION, height: MAX_IMAGE_DIMENSION, fit: "inside", withoutEnlargement: true })
    .webp({ quality: WEBP_QUALITY, alphaQuality: 90, effort: 4, smartSubsample: true })
    .toBuffer();
  if (ext === "webp" && out.length >= buf.length) return { buf, mime: "image/webp", ext: "webp" };
  return { buf: out, mime: "image/webp", ext: "webp" };
}

/** Validates the file type and size, and compresses images. Nothing is stored yet. */
export async function prepareFile(buf: Buffer, accept: "image" | "any" = "image"): Promise<PreparedFile> {
  const kind = sniffFile(buf);
  if (!kind || (accept === "image" && kind.kind !== "image")) {
    throw new Error(accept === "image" ? "Only JPG, PNG, WebP or GIF images are allowed" : "Only images (JPG, PNG, WebP, GIF) or PDF documents are allowed");
  }
  if (kind.kind === "document") {
    if (buf.length > MAX_DOCUMENT_BYTES) throw new Error("Documents must be 4 MB or smaller");
    return { buf, mime: kind.mime, ext: kind.ext, kind: "document", originalSize: buf.length };
  }
  if (buf.length > MAX_UPLOAD_BYTES) throw new Error("Images must be 10 MB or smaller");
  try {
    const out = await optimizeImage(buf, kind.ext);
    return { ...out, kind: "image", originalSize: buf.length };
  } catch (e) {
    console.error("[storage] image optimisation failed", e);
    throw new Error("This image couldn't be processed. Try saving it as JPG or PNG and upload again.");
  }
}

/** Stores a prepared file under a fresh, immutable key. */
export async function putFile(storeId: string, file: PreparedFile): Promise<{ url: string; key: string }> {
  const key = `${storeId}/${randomUUID()}.${file.ext}`;
  const supa = supabase();
  if (supa) {
    const res = await fetch(`${supa.url}/storage/v1/object/${BUCKET}/${key}`, {
      method: "POST",
      // Keys never change, so browsers and the CDN may cache files for a year.
      headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": file.mime, "x-upsert": "false", "cache-control": "max-age=31536000" },
      body: new Uint8Array(file.buf),
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    return { url: `${supa.url}/storage/v1/object/public/${BUCKET}/${key}`, key };
  }
  const dest = path.join(LOCAL_ROOT, key);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, file.buf);
  return { url: `/uploads/${key}`, key };
}

export async function storeFile(storeId: string, buf: Buffer, accept: "image" | "any" = "image"): Promise<{ url: string; key: string; mime: string; kind: FileKind; size: number }> {
  const file = await prepareFile(buf, accept);
  const { url, key } = await putFile(storeId, file);
  return { url, key, mime: file.mime, kind: file.kind, size: file.buf.length };
}

export async function storeImage(storeId: string, buf: Buffer): Promise<{ url: string; mime: string }> {
  const { url, mime } = await storeFile(storeId, buf, "image");
  return { url, mime };
}

/** The object key behind a stored URL (for rows saved before keys were recorded). */
export function keyFromUrl(url: string): string | null {
  const m = /^\/uploads\/(.+)$/.exec(url) ?? /\/storage\/v1\/object\/public\/media\/(.+)$/.exec(url);
  return m && isValidKey(m[1]) ? m[1] : null;
}

/** Removes a stored object. Missing objects count as deleted. */
export async function deleteObject(key: string): Promise<void> {
  if (!isValidKey(key)) throw new Error("Invalid file key");
  const supa = supabase();
  if (supa) {
    const res = await fetch(`${supa.url}/storage/v1/object/${BUCKET}/${key}`, { method: "DELETE", headers: { Authorization: `Bearer ${supa.key}` } });
    if (!res.ok && res.status !== 404 && res.status !== 400) throw new Error(`Delete failed (${res.status})`);
    return;
  }
  await unlink(path.join(LOCAL_ROOT, key)).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
  });
}
