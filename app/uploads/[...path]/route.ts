import { readObject } from "@/lib/storage";

// Serves uploads that aren't on Supabase: local dev files, and files stored
// in the database by exported stores (STORAGE_DRIVER=database). Files bundled
// with an exported store are in public/uploads and served statically first.
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  if (parts.length !== 2 || !/^[0-9a-f-]{36}$/.test(parts[0]) || !/^[0-9a-f-]{36}\.(jpg|png|webp|gif|pdf)$/.test(parts[1])) {
    return new Response("Not found", { status: 404 });
  }
  const obj = await readObject(`${parts[0]}/${parts[1]}`);
  if (!obj) return new Response("Not found", { status: 404 });
  const pdf = obj.mime === "application/pdf";
  return new Response(new Uint8Array(obj.buf), {
    headers: {
      "content-type": obj.mime,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
      // PDFs open in the browser's viewer (type is checked by magic bytes on upload).
      ...(pdf ? { "content-disposition": "inline" } : {}),
    },
  });
}
