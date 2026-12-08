import "server-only";
import { db } from "@/lib/db";
import { getStorePlan } from "@/lib/plans";
import { STANDALONE } from "@/lib/edition";

// Storage limits: each plan has a default (SubscriptionPlan.storageLimitMb);
// the platform admin can override it per store (Store.storageLimitMb).

const MB = 1024 * 1024;
export const DEFAULT_STORAGE_LIMIT_MB = 100;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < MB) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * MB) return `${(bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0)} MB`;
  return `${(bytes / (1024 * MB)).toFixed(1)} GB`;
}

export async function getStorageUsedBytes(storeId: string): Promise<number> {
  const agg = await db.media.aggregate({ where: { storeId }, _sum: { size: true } });
  return agg._sum.size ?? 0;
}

/** Exported stores: optional STORAGE_LIMIT_MB, otherwise effectively unlimited. */
const STANDALONE_LIMIT_MB = Number(process.env.STORAGE_LIMIT_MB) || 1024 * 1024;

export async function getStorageLimit(storeId: string): Promise<{ limitMb: number; source: "store" | "plan" | "default"; planName: string | null }> {
  if (STANDALONE) return { limitMb: STANDALONE_LIMIT_MB, source: "default", planName: null };
  const store = await db.store.findUnique({ where: { id: storeId }, select: { storageLimitMb: true } });
  const { plan } = await getStorePlan(storeId);
  if (store?.storageLimitMb != null) return { limitMb: store.storageLimitMb, source: "store", planName: plan?.name ?? null };
  if (plan) return { limitMb: plan.storageLimitMb, source: "plan", planName: plan.name };
  return { limitMb: DEFAULT_STORAGE_LIMIT_MB, source: "default", planName: null };
}

export async function getStorageSummary(storeId: string) {
  const [used, limit] = await Promise.all([getStorageUsedBytes(storeId), getStorageLimit(storeId)]);
  const limitBytes = limit.limitMb * MB;
  return { usedBytes: used, limitBytes, ...limit, percent: limitBytes ? Math.min(100, Math.round((used / limitBytes) * 100)) : 100 };
}

export async function assertStorageAvailable(storeId: string, incomingBytes: number): Promise<void> {
  const s = await getStorageSummary(storeId);
  if (s.usedBytes + incomingBytes > s.limitBytes) {
    throw new Error(`Storage full — ${formatBytes(s.usedBytes)} of ${formatBytes(s.limitBytes)} used. Delete files you no longer need in Storage, or upgrade your plan.`);
  }
}
