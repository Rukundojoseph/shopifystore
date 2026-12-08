import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// Storage abstraction. Uses Supabase Storage when SUPABASE_URL and the service
// role key are configured; otherwise writes to ./storage/uploads (dev).

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
/** Largest file of any kind (checked before reading the body). */
export const MAX_FILE_BYTES = Math.max(MAX_UPLOAD_BYTES, MAX_DOCUMENT_BYTES);
export const LOCAL_ROOT = path.join(process.cwd(), "storage", "uploads");
const BUCKET = "media";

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

export async function storeFile(storeId: string, buf: Buffer, accept: "image" | "any" = "image"): Promise<{ url: string; key: string; mime: string; kind: FileKind }> {
  const kind = sniffFile(buf);
  if (!kind || (accept === "image" && kind.kind !== "image")) {
    throw new Error(accept === "image" ? "Only JPG, PNG, WebP or GIF images are allowed" : "Only images (JPG, PNG, WebP, GIF) or PDF documents are allowed");
  }
  if (kind.kind === "image" && buf.length > MAX_UPLOAD_BYTES) throw new Error("Images must be 5 MB or smaller");
  if (kind.kind === "document" && buf.length > MAX_DOCUMENT_BYTES) throw new Error("Documents must be 10 MB or smaller");
  const key = `${storeId}/${randomUUID()}.${kind.ext}`;

  const supa = supabase();
  if (supa) {
    const res = await fetch(`${supa.url}/storage/v1/object/${BUCKET}/${key}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": kind.mime, "x-upsert": "false" },
      body: new Uint8Array(buf),
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    return { url: `${supa.url}/storage/v1/object/public/${BUCKET}/${key}`, key, mime: kind.mime, kind: kind.kind };
  }

  const dest = path.join(LOCAL_ROOT, key);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, buf);
  return { url: `/uploads/${key}`, key, mime: kind.mime, kind: kind.kind };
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
