import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { requireStore } from "@/lib/tenants";
import { can } from "@/lib/tenants/permissions";
import { MAX_FILE_BYTES, MAX_UPLOAD_BYTES, prepareFile, putFile } from "@/lib/storage";
import { assertStorageAvailable } from "@/lib/storage/quota";
import { rateLimit } from "@/lib/security/rate-limit";

export const runtime = "nodejs"; // sharp (image compression) needs Node

// Uploads one file. Images are compressed to WebP before they are stored and
// counted against the quota. Image fields send only "file"; the Storage page
// also sends accept=any to allow PDF documents.
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { store, role } = await requireStore();
  if (!can(role, "products.manage") && !can(role, "store.design")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!rateLimit(`upload:${user.id}`, 60, 60_000).ok) return NextResponse.json({ error: "Too many uploads" }, { status: 429 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const accept = form?.get("accept") === "any" ? "any" : "image";
  if (!(file instanceof File)) return NextResponse.json({ error: "No file" }, { status: 400 });
  const max = accept === "any" ? MAX_FILE_BYTES : MAX_UPLOAD_BYTES;
  if (file.size > max) return NextResponse.json({ error: accept === "any" ? "Images must be 10 MB or smaller, documents 4 MB" : "Images must be 10 MB or smaller" }, { status: 413 });

  let prepared;
  try {
    prepared = await prepareFile(Buffer.from(await file.arrayBuffer()), accept);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }

  try {
    await assertStorageAvailable(store.id, prepared.buf.length);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 413 });
  }

  try {
    const { url, key } = await putFile(store.id, prepared);
    const name = prepared.kind === "image" ? file.name.replace(/\.[a-z0-9]+$/i, "") + ".webp" : file.name;
    const media = await db.media.create({
      data: { storeId: store.id, url, key, kind: prepared.kind, filename: name.slice(0, 200), mimeType: prepared.mime, size: prepared.buf.length },
    });
    return NextResponse.json({ url, id: media.id, kind: prepared.kind, size: prepared.buf.length, originalSize: prepared.originalSize });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }
}
