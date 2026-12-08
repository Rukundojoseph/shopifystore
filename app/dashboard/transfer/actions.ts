"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertStorePermission } from "@/lib/tenants";
import { restoreBackup } from "@/lib/transfer/import";
import { ImportError } from "@/lib/transfer/format";
import { audit } from "@/lib/audit";

export async function restoreBackupAction(id: string): Promise<{ ok?: true; error?: string; warnings?: string[] }> {
  const { store, user } = await assertStorePermission("store.transfer");
  try {
    const r = await restoreBackup(store.id, String(id), user.id);
    await audit({ action: "store.restore", userId: user.id, storeId: store.id, metadata: { backupId: String(id) } });
    revalidatePath(`/s/${store.slug}`, "layout");
    revalidatePath("/dashboard/transfer");
    return { ok: true, warnings: r.warnings };
  } catch (e) {
    if (!(e instanceof ImportError)) console.error("[restore] failed", e);
    return { error: e instanceof ImportError ? e.message : "The restore failed. Nothing was changed." };
  }
}

export async function deleteBackupAction(id: string): Promise<void> {
  const { store } = await assertStorePermission("store.transfer");
  await db.storeBackup.deleteMany({ where: { id: String(id), storeId: store.id } });
  revalidatePath("/dashboard/transfer");
}
