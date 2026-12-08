import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { requireStore } from "@/lib/tenants";
import { can } from "@/lib/tenants/permissions";
import { MAX_FILE_BYTES, MAX_UPLOAD_BYTES, storeFile } from "@/lib/storage";
import { assertStorageAvailable } from "@/lib/storage/quota";
import { rateLimit } from "@/lib/security/rate-limit";

// Uploads one file. Image fields send only "file"; the Storage page also
// sends accept=any to allow PDF documents.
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
  if (file.size > max) return NextResponse.json({ error: accept === "any" ? "Files must be 10 MB or smaller (images 5 MB)" : "Images must be 5 MB or smaller" }, { status: 413 });

  try {
    await assertStorageAvailable(store.id, file.size);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 413 });
  }

  try {
    const { url, key, mime, kind } = await storeFile(store.id, Buffer.from(await file.arrayBuffer()), accept);
    const media = await db.media.create({ data: { storeId: store.id, url, key, kind, filename: file.name.slice(0, 200), mimeType: mime, size: file.size } });
    return NextResponse.json({ url, id: media.id, kind });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }
}
