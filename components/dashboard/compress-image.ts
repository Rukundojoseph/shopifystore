"use client";

// Converts photos to WebP in the browser before upload:
//   - resized so the longest side is at most 2000 px
//   - re-encoded as WebP (quality 0.82), which also drops camera metadata
//     such as GPS location
// The server stores WebP files like this as they are (no slow re-encoding).
// GIFs (may be animated) and browsers that can't encode WebP fall back to the
// server's conversion.

const MAX_SIDE = 2000;
const QUALITY = 0.82;
const CONVERTIBLE = new Set(["image/jpeg", "image/png", "image/webp"]);

let webpSupport: Promise<boolean> | null = null;

/** Whether this browser's canvas can produce WebP (older Safari returns PNG). */
function canEncodeWebp(): Promise<boolean> {
  webpSupport ??= new Promise((resolve) => {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    c.toBlob((b) => resolve(!!b && b.type === "image/webp"), "image/webp", 0.8);
  });
  return webpSupport;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

const rename = (name: string, ext: string) => `${name.replace(/\.[a-z0-9]+$/i, "") || "image"}.${ext}`;

export async function compressImageForUpload(file: File): Promise<File> {
  if (!CONVERTIBLE.has(file.type) || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file; // the server reports a clear error if it isn't a real image
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const webp = await canEncodeWebp();
  // Already a right-sized WebP: send as is.
  if (file.type === "image/webp" && scale === 1) { bitmap.close(); return file; }

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) { bitmap.close(); return file; }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  if (webp) {
    const blob = await encode(canvas, "image/webp", QUALITY);
    // Always prefer the WebP: even if slightly larger than a tiny original,
    // it skips the server's re-encoding.
    if (blob && blob.type === "image/webp") return new File([blob], rename(file.name, "webp"), { type: "image/webp" });
  }
  // No WebP encoder: shrink as JPEG (PNG keeps transparency); the server converts.
  if (scale === 1 && file.size < 400 * 1024) return file;
  const fallbackType = file.type === "image/png" ? "image/png" : "image/jpeg";
  const blob = await encode(canvas, fallbackType, QUALITY);
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], rename(file.name, fallbackType === "image/png" ? "png" : "jpg"), { type: blob.type });
}
