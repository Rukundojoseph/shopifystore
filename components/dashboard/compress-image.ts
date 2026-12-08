"use client";

// Shrinks photos in the browser before upload: faster on mobile data, and
// keeps requests under Vercel's 4.5 MB limit. The server re-encodes to WebP
// anyway, so this only needs to be "small enough", not perfect.

const MAX_SIDE = 2000;
const SKIP_BELOW = 400 * 1024; // small files go up untouched
const COMPRESSIBLE = new Set(["image/jpeg", "image/png", "image/webp"]);

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressImageForUpload(file: File): Promise<File> {
  // GIFs may be animated (a canvas would keep only the first frame); PDFs etc. pass through.
  if (!COMPRESSIBLE.has(file.type) || typeof createImageBitmap !== "function") return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file; // the server will report a clear error if it's not a real image
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < SKIP_BELOW) { bitmap.close(); return file; }

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) { bitmap.close(); return file; }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  // WebP where the browser can encode it (Safari falls back to PNG, so use JPEG
  // there unless the image needs transparency).
  let blob = await encode(canvas, "image/webp", 0.85);
  if (!blob || blob.type !== "image/webp") blob = await encode(canvas, file.type === "image/png" ? "image/png" : "image/jpeg", 0.85);
  if (!blob || blob.size >= file.size) return file;
  const ext = blob.type === "image/webp" ? "webp" : blob.type === "image/png" ? "png" : "jpg";
  return new File([blob], file.name.replace(/\.[a-z0-9]+$/i, "") + `.${ext}`, { type: blob.type });
}
