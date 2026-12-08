"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { assertStorePermission } from "@/lib/tenants";
import { restoreBackup } from "@/lib/transfer/import";
import { ImportError } from "@/lib/transfer/format";
import { audit } from "@/lib/audit";
import { verifyPassword } from "@/lib/auth/password";
import { grantStepUp, hasStepUp, revokeStepUp } from "@/lib/auth/step-up";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { requireUser } from "@/lib/auth/session";

const LOCKED = "Confirm your password to continue.";

/** Unlocks export and import for a few minutes after re-entering the password. */
// Needs only a signed-in user: onboarding uses it to import a first store.
export async function confirmPasswordAction(password: string): Promise<{ ok?: true; until?: string; error?: string }> {
  const user = await requireUser();
  const ip = await clientIp();
  if (!rateLimit(`stepup:${user.id}`, 5, 15 * 60_000).ok) return { error: "Too many attempts. Wait 15 minutes and try again." };
  const record = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!(await verifyPassword(String(password ?? ""), record.passwordHash))) {
    await audit({ action: "store.transfer_unlock_failed", userId: user.id, ip });
    return { error: "That password isn't right." };
  }
  const until = await grantStepUp(user.id);
  await audit({ action: "store.transfer_unlock", userId: user.id, ip });
  return { ok: true, until: until.toISOString() };
}

export async function lockTransferAction(): Promise<void> {
  await requireUser();
  await revokeStepUp();
  revalidatePath("/dashboard/transfer");
}

export async function restoreBackupAction(id: string): Promise<{ ok?: true; error?: string; warnings?: string[]; locked?: true }> {
  const { store, user } = await assertStorePermission("store.transfer");
  if (!(await hasStepUp(user.id))) return { error: LOCKED, locked: true };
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

export async function deleteBackupAction(id: string): Promise<{ locked?: true }> {
  const { store, user } = await assertStorePermission("store.transfer");
  if (!(await hasStepUp(user.id))) return { locked: true };
  await db.storeBackup.deleteMany({ where: { id: String(id), storeId: store.id } });
  revalidatePath("/dashboard/transfer");
  return {};
}
