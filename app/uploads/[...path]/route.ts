import { readFile } from "node:fs/promises";
import path from "node:path";
import { LOCAL_ROOT } from "@/lib/storage";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", pdf: "application/pdf" };

// Serves locally stored uploads (dev / single-server deployments).
export async function GET(_: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const parts = (await params).path;
  if (parts.length !== 2 || !/^[0-9a-f-]{36}$/.test(parts[0]) || !/^[0-9a-f-]{36}\.(jpg|png|webp|gif|pdf)$/.test(parts[1])) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const buf = await readFile(path.join(LOCAL_ROOT, parts[0], parts[1]));
    const ext = parts[1].split(".").pop()!;
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": TYPES[ext],
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
        // PDFs open in the browser's viewer (type is checked by magic bytes on upload).
        ...(ext === "pdf" ? { "content-disposition": "inline" } : {}),
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
