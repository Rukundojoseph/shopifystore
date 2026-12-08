"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertStorePermission } from "@/lib/tenants";
import { deleteObject, keyFromUrl } from "@/lib/storage";
import { findMediaUsage } from "@/lib/storage/usage";
import { audit } from "@/lib/audit";

const input = z.object({ ids: z.array(z.string().uuid()).min(1).max(500), confirmInUse: z.boolean().optional() });

export type DeleteResult = { deleted?: number; freedBytes?: number; inUse?: { id: string; filename: string; where: string[] }[]; error?: string };

/**
 * Deletes files. Files still used somewhere are only deleted with
 * confirmInUse; otherwise their usage is returned so the page can ask first.
 */
export async function deleteMediaAction(raw: z.input<typeof input>): Promise<DeleteResult> {
  const { store, user } = await assertStorePermission("products.manage");
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: "Choose the files to delete" };
  const media = await db.media.findMany({ where: { storeId: store.id, id: { in: parsed.data.ids } } });
  if (!media.length) return { deleted: 0, freedBytes: 0 };

  if (!parsed.data.confirmInUse) {
    const usage = await findMediaUsage(store.id, media.map((m) => m.url));
    const inUse = media.filter((m) => usage.has(m.url)).map((m) => ({ id: m.id, filename: m.filename, where: usage.get(m.url)! }));
    if (inUse.length) return { inUse };
  }

  let deleted = 0;
  let freed = 0;
  const failed: string[] = [];
  for (const m of media) {
    const key = m.key ?? keyFromUrl(m.url);
    try {
      // Rows without a recognisable key point at files we can't reach (e.g. an
      // old bucket); dropping the row still frees the quota.
      if (key && key.startsWith(`${store.id}/`)) await deleteObject(key);
      await db.media.delete({ where: { id: m.id } });
      deleted++;
      freed += m.size;
    } catch (e) {
      console.error("[storage] delete failed", m.id, e);
      failed.push(m.filename);
    }
  }
  await audit({ action: "media.delete", userId: user.id, storeId: store.id, metadata: { count: deleted, bytes: freed, files: media.slice(0, 50).map((m) => m.filename) } });
  revalidatePath("/dashboard/storage");
  return { deleted, freedBytes: freed, ...(failed.length ? { error: `Couldn't delete: ${failed.slice(0, 5).join(", ")}${failed.length > 5 ? "…" : ""}` } : {}) };
}

/** Every unused file of the store (for "Delete all unused"). */
export async function unusedMediaIdsAction(): Promise<string[]> {
  const { store } = await assertStorePermission("products.manage");
  const media = await db.media.findMany({ where: { storeId: store.id }, select: { id: true, url: true } });
  const usage = await findMediaUsage(store.id, media.map((m) => m.url));
  return media.filter((m) => !usage.has(m.url)).map((m) => m.id);
}

/** The store's files for the editor's "Choose from library" picker. */
export async function listMediaAction(kind: "image" | "document" | "all" = "image"): Promise<{ id: string; url: string; filename: string; kind: string; size: number }[]> {
  const { store } = await assertStorePermission("products.manage").catch(() => assertStorePermission("store.design"));
  return db.media.findMany({
    where: { storeId: store.id, ...(kind === "all" ? {} : { kind }) },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, url: true, filename: true, kind: true, size: true },
  });
}
