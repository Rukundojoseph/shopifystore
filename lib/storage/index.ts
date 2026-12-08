import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

// Storage abstraction with three drivers, picked by STORAGE_DRIVER:
//   supabase  — Supabase Storage (default when its URL + service key are set)
//   database  — bytes in the stored_files table (exported stores on Neon)
//   local     — ./storage/uploads (dev / single server; default otherwise)
// Exported stores also ship their existing files in public/uploads/<key>.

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
/**
 * If the server can't re-encode an image (e.g. the image library fails to load
 * on the host), images up to this size are stored as uploaded instead of being
 * refused. Browsers already shrink photos before uploading them.
 */
export const MAX_UNOPTIMIZED_BYTES = 4 * 1024 * 1024;
/**
 * WebP files the browser already shrank (≤ MAX_IMAGE_DIMENSION px and this
 * size) are stored without re-encoding, which keeps uploads fast.
 */
export const MAX_READY_WEBP_BYTES = 2 * 1024 * 1024;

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

/**
 * Width and height of a WebP image, read from its header (no decoding).
 * Handles lossy (VP8), lossless (VP8L) and extended (VP8X) files.
 */
export function webpDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 30 || buf.subarray(0, 4).toString("ascii") !== "RIFF" || buf.subarray(8, 12).toString("ascii") !== "WEBP") return null;
  const chunk = buf.subarray(12, 16).toString("ascii");
  if (chunk === "VP8 ") {
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  }
  if (chunk === "VP8L") {
    if (buf[20] !== 0x2f) return null;
    const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
    return { width: 1 + (((b1 & 0x3f) << 8) | b0), height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)) };
  }
  if (chunk === "VP8X") {
    return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
  }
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

export const PUBLIC_UPLOADS = path.join(process.cwd(), "public", "uploads");

function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

export type StorageDriver = "supabase" | "database" | "local";

export function storageDriver(): StorageDriver {
  const d = process.env.STORAGE_DRIVER;
  if (d === "database" || d === "local") return d;
  if (d === "supabase" || supabaseEnv()) return "supabase";
  return "local";
}

function supabase() {
  return storageDriver() === "supabase" ? supabaseEnv() : null;
}

async function database() {
  return (await import("@/lib/db")).db;
}

const MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf" };
export const mimeForKey = (key: string) => MIME[key.split(".").pop() ?? ""] ?? "application/octet-stream";

export type PreparedFile = { buf: Buffer; mime: string; ext: string; kind: FileKind; originalSize: number };

/**
 * Re-encodes an image as WebP: fixes EXIF rotation, scales it to at most
 * MAX_IMAGE_DIMENSION px, strips metadata (GPS, camera) and keeps animation
 * (GIF/WebP). If an input WebP would only grow, the original is kept.
 */
type SharpFn = typeof import("sharp").default;

/** Loads sharp whether the bundler hands back the module or its default export. */
async function loadSharp(): Promise<SharpFn> {
  const mod = (await import("sharp")) as unknown as { default?: SharpFn };
  return (mod.default ?? (mod as unknown as SharpFn));
}

/** Checks that the image library loads and works here (used by admin diagnostics). */
export async function imageProcessingStatus(): Promise<{ ok: boolean; error?: string; versions?: Record<string, string | undefined> }> {
  try {
    const sharp = await loadSharp();
    await sharp({ create: { width: 4, height: 4, channels: 3, background: "#ffffff" } }).webp().toBuffer();
    return { ok: true, versions: sharp.versions as Record<string, string | undefined> };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

export async function optimizeImage(buf: Buffer, ext: string): Promise<{ buf: Buffer; mime: string; ext: string }> {
  const sharp = await loadSharp();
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
  // Fast path: the browser already converted and resized it (see
  // components/dashboard/compress-image.ts), so there's nothing to gain here.
  if (kind.ext === "webp" && buf.length <= MAX_READY_WEBP_BYTES) {
    const dim = webpDimensions(buf);
    if (dim && dim.width > 0 && dim.height > 0 && dim.width <= MAX_IMAGE_DIMENSION && dim.height <= MAX_IMAGE_DIMENSION) {
      return { buf, mime: "image/webp", ext: "webp", kind: "image", originalSize: buf.length };
    }
  }
  try {
    const out = await optimizeImage(buf, kind.ext);
    return { ...out, kind: "image", originalSize: buf.length };
  } catch (e) {
    // The file type was already verified from its bytes, so a processing
    // failure (often the image library itself failing to load on the host)
    // shouldn't block the upload: keep the original if it's a sensible size.
    console.error("[storage] image optimisation failed — storing the original", { ext: kind.ext, bytes: buf.length, error: e instanceof Error ? e.message : e });
    if (buf.length <= MAX_UNOPTIMIZED_BYTES) return { buf, mime: kind.mime, ext: kind.ext, kind: "image", originalSize: buf.length };
    throw new Error("This image is too large to upload right now. Try a smaller photo (under 4 MB).");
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
  if (storageDriver() === "database") {
    const db = await database();
    await db.storedFile.create({ data: { storeId, key, mimeType: file.mime, size: file.buf.length, data: new Uint8Array(file.buf) } });
    return { url: `/uploads/${key}`, key };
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
  if (storageDriver() === "database") {
    const db = await database();
    await db.storedFile.deleteMany({ where: { key } });
    return;
  }
  await unlink(path.join(LOCAL_ROOT, key)).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "ENOENT") throw e;
  });
}

/**
 * Reads a stored file by key, wherever it lives: the active driver, files
 * bundled with an exported store (public/uploads), or local dev uploads.
 */
export async function readObject(key: string): Promise<{ buf: Buffer; mime: string } | null> {
  if (!isValidKey(key)) return null;
  const supa = supabase();
  if (supa) {
    const res = await fetch(`${supa.url}/storage/v1/object/public/${BUCKET}/${key}`);
    if (res.ok) return { buf: Buffer.from(await res.arrayBuffer()), mime: mimeForKey(key) };
  }
  if (storageDriver() === "database") {
    const db = await database();
    const row = await db.storedFile.findUnique({ where: { key }, select: { data: true, mimeType: true } });
    if (row) return { buf: Buffer.from(row.data), mime: row.mimeType };
  }
  for (const root of [PUBLIC_UPLOADS, LOCAL_ROOT]) {
    try {
      return { buf: await readFile(path.join(root, key)), mime: mimeForKey(key) };
    } catch {
      // try the next location
    }
  }
  return null;
}

/** Reads a file by its stored URL (Supabase public URL or /uploads/<key>). */
export async function readObjectByUrl(url: string): Promise<{ buf: Buffer; mime: string; key: string } | null> {
  const key = keyFromUrl(url);
  if (!key) return null;
  const obj = await readObject(key);
  return obj ? { ...obj, key } : null;
}

// ─── Transfer zips (store export / import) ──────────────────────────────────
// Large zips can't pass through a Vercel function body (4.5 MB), so with
// Supabase they go through a private bucket and signed URLs instead.

const TRANSFER_BUCKET = "transfers";
export const TRANSFER_PATH_RE = /^(exports|imports)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.zip$/;

export const transferViaStorage = () => supabase() !== null;

let transferBucketReady = false;

/** Creates the private "transfers" bucket once. It uses the project's own file-size limit. */
async function ensureTransferBucket(supa: { url: string; key: string }) {
  if (transferBucketReady) return;
  const h = { Authorization: `Bearer ${supa.key}`, "Content-Type": "application/json" };
  const existing = await fetch(`${supa.url}/storage/v1/bucket/${TRANSFER_BUCKET}`, { headers: h });
  if (!existing.ok) {
    const res = await fetch(`${supa.url}/storage/v1/bucket`, {
      method: "POST",
      headers: h,
      body: JSON.stringify({ id: TRANSFER_BUCKET, name: TRANSFER_BUCKET, public: false }),
    });
    const body = res.ok ? "" : await res.text();
    if (!res.ok && !/already exists|Duplicate/i.test(body)) throw new Error(`Could not prepare transfer storage (${res.status}): ${body.slice(0, 200)}`);
  }
  transferBucketReady = true;
}

async function storageError(res: Response, what: string): Promise<Error> {
  const body = await res.text().catch(() => "");
  if (res.status === 413 || /EntityTooLarge|exceeded the maximum/i.test(body)) {
    return new Error(`${what}: the zip is larger than your Supabase project's upload limit. Raise it in Supabase → Storage → Settings, or delete unused files first.`);
  }
  return new Error(`${what} (${res.status}): ${body.slice(0, 200)}`);
}

function transferSupa(p: string) {
  if (!TRANSFER_PATH_RE.test(p)) throw new Error("Invalid transfer path");
  const supa = supabase();
  if (!supa) throw new Error("Transfer storage needs Supabase");
  return supa;
}

export async function putTransferObject(p: string, buf: Uint8Array): Promise<void> {
  const supa = transferSupa(p);
  await ensureTransferBucket(supa);
  const res = await fetch(`${supa.url}/storage/v1/object/${TRANSFER_BUCKET}/${p}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": "application/zip", "x-upsert": "true" },
    body: new Uint8Array(buf),
  });
  if (!res.ok) throw await storageError(res, "Saving the zip failed");
}

/** A URL the browser can download the zip from for `expiresIn` seconds. */
export async function signedTransferDownloadUrl(p: string, filename: string, expiresIn = 3600): Promise<string> {
  const supa = transferSupa(p);
  const res = await fetch(`${supa.url}/storage/v1/object/sign/${TRANSFER_BUCKET}/${p}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn }),
  });
  if (!res.ok) throw await storageError(res, "Could not prepare the download");
  const { signedURL } = (await res.json()) as { signedURL: string };
  return `${supa.url}/storage/v1${signedURL}&download=${encodeURIComponent(filename)}`;
}

/** A URL the browser can PUT the import zip to directly. */
export async function signedTransferUploadUrl(p: string): Promise<string> {
  const supa = transferSupa(p);
  await ensureTransferBucket(supa);
  const res = await fetch(`${supa.url}/storage/v1/object/upload/sign/${TRANSFER_BUCKET}/${p}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": "application/json", "x-upsert": "true" },
    body: "{}",
  });
  if (!res.ok) throw await storageError(res, "Could not prepare the upload");
  const { url } = (await res.json()) as { url: string };
  return `${supa.url}/storage/v1${url}`;
}

export async function readTransferObject(p: string, maxBytes: number): Promise<Buffer> {
  const supa = transferSupa(p);
  const res = await fetch(`${supa.url}/storage/v1/object/${TRANSFER_BUCKET}/${p}`, { headers: { Authorization: `Bearer ${supa.key}` } });
  if (!res.ok) throw new Error("The uploaded zip could not be found. Upload it again.");
  const len = Number(res.headers.get("content-length") || 0);
  if (len > maxBytes) throw new Error("The zip is too large");
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error("The zip is too large");
  return buf;
}

export async function deleteTransferObjects(paths: string[]): Promise<void> {
  if (!paths.length) return;
  const supa = supabase();
  if (!supa) return;
  await fetch(`${supa.url}/storage/v1/object/${TRANSFER_BUCKET}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: paths.filter((x) => TRANSFER_PATH_RE.test(x)) }),
  }).catch(() => undefined);
}

/** Lists transfer zips older than `olderThanMs` (for the daily cleanup). */
export async function staleTransferObjects(olderThanMs: number): Promise<string[]> {
  const supa = supabase();
  if (!supa) return [];
  const out: string[] = [];
  for (const prefix of ["exports", "imports"]) {
    const dirs = await listTransfer(supa, prefix);
    for (const d of dirs) {
      for (const f of await listTransfer(supa, `${prefix}/${d.name}`)) {
        const at = Date.parse(f.created_at ?? "");
        if (at && Date.now() - at > olderThanMs) out.push(`${prefix}/${d.name}/${f.name}`);
      }
    }
  }
  return out;
}

async function listTransfer(supa: { url: string; key: string }, prefix: string): Promise<{ name: string; created_at?: string }[]> {
  const res = await fetch(`${supa.url}/storage/v1/object/list/${TRANSFER_BUCKET}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${supa.key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix, limit: 1000 }),
  });
  return res.ok ? ((await res.json()) as { name: string; created_at?: string }[]) : [];
}
