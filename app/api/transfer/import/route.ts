import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { ACTIVE_STORE_COOKIE, requireStore } from "@/lib/tenants";
import { can } from "@/lib/tenants/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { deleteTransferObjects, readTransferObject, TRANSFER_PATH_RE } from "@/lib/storage";
import { ImportError, MAX_IMPORT_ZIP_BYTES, readExportZip } from "@/lib/transfer/format";
import { importStoreData } from "@/lib/transfer/import";
import { STANDALONE } from "@/lib/edition";
import { audit } from "@/lib/audit";
import { hasStepUp } from "@/lib/auth/step-up";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_OWNED_STORES = 5;

// Imports a store export zip.
//   multipart: file=<zip>, mode=new|replace       (no Supabase storage)
//   JSON:      { path: "imports/<user>/<id>.zip", mode }  (zip already uploaded)
// mode=new creates a store owned by the user; mode=replace overwrites the
// current store's content after taking a backup.
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!(await hasStepUp(user.id))) return NextResponse.json({ error: "Confirm your password to import a store.", locked: true }, { status: 403 });
  if (!rateLimit(`import:${user.id}`, 5, 10 * 60_000).ok) return NextResponse.json({ error: "Too many imports — try again in a few minutes" }, { status: 429 });

  let mode: string | null = null;
  let buf: Buffer | null = null;
  let uploadedPath: string | null = null;
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const body = (await req.json().catch(() => null)) as { path?: unknown; mode?: unknown } | null;
      mode = typeof body?.mode === "string" ? body.mode : null;
      const p = typeof body?.path === "string" ? body.path : "";
      if (!TRANSFER_PATH_RE.test(p) || !p.startsWith(`imports/${user.id}/`)) return NextResponse.json({ error: "Invalid upload" }, { status: 400 });
      uploadedPath = p;
      buf = await readTransferObject(p, MAX_IMPORT_ZIP_BYTES);
    } else {
      const form = await req.formData().catch(() => null);
      mode = typeof form?.get("mode") === "string" ? String(form?.get("mode")) : null;
      const file = form?.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Choose a zip file" }, { status: 400 });
      if (file.size > MAX_IMPORT_ZIP_BYTES) return NextResponse.json({ error: "The zip is larger than 50 MB" }, { status: 413 });
      buf = Buffer.from(await file.arrayBuffer());
    }
    if (mode !== "new" && mode !== "replace") return NextResponse.json({ error: "Choose how to import" }, { status: 400 });
    if (STANDALONE && mode === "new") return NextResponse.json({ error: "This site holds a single store — import to replace its content instead" }, { status: 400 });

    const zip = readExportZip(new Uint8Array(buf));
    buf = null;

    if (mode === "new") {
      const owned = await db.store.count({ where: { ownerId: user.id } });
      if (owned >= MAX_OWNED_STORES) return NextResponse.json({ error: `You can own up to ${MAX_OWNED_STORES} stores` }, { status: 400 });
      const result = await importStoreData(zip.data, { mode: "new", ownerId: user.id }, { mode: "upload", files: zip.files });
      (await cookies()).set(ACTIVE_STORE_COOKIE, result.storeId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
      await audit({ action: "store.import", userId: user.id, storeId: result.storeId, metadata: { mode, from: zip.manifest.store.slug, source: zip.manifest.source } });
      return NextResponse.json({ ok: true, storeId: result.storeId, slug: result.slug, warnings: result.warnings });
    }

    const { store, role } = await requireStore();
    if (!can(role, "store.transfer")) return NextResponse.json({ error: "Only the store owner can replace the store's content" }, { status: 403 });
    const result = await importStoreData(zip.data, { mode: "replace", storeId: store.id, userId: user.id }, { mode: "upload", files: zip.files });
    await audit({ action: "store.import", userId: user.id, storeId: store.id, metadata: { mode, from: zip.manifest.store.slug, source: zip.manifest.source, backupId: result.backupId ?? null } });
    revalidatePath(`/s/${store.slug}`, "layout");
    return NextResponse.json({ ok: true, storeId: store.id, slug: store.slug, warnings: result.warnings, backupId: result.backupId });
  } catch (e) {
    const known = e instanceof ImportError || (e instanceof Error && /^(Storage full|This store has|The zip|Only images)/.test(e.message));
    if (!known) console.error("[import] failed", e);
    return NextResponse.json({ error: known ? (e as Error).message : "The import failed. Nothing was changed." }, { status: known ? 400 : 500 });
  } finally {
    if (uploadedPath) await deleteTransferObjects([uploadedPath]);
  }
}
