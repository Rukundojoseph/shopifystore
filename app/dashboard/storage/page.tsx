import { db } from "@/lib/db";
import { requireStore } from "@/lib/tenants";
import { PageHeader } from "@/components/ui";
import { formatBytes, getStorageSummary } from "@/lib/storage/quota";
import { findMediaUsage } from "@/lib/storage/usage";
import { StorageManager, type StorageFile } from "./storage-manager";

export const metadata = { title: "Storage" };

export default async function StoragePage() {
  const { store } = await requireStore("products.manage");
  const [summary, media] = await Promise.all([
    getStorageSummary(store.id),
    db.media.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 1000 }),
  ]);
  const usage = await findMediaUsage(store.id, media.map((m) => m.url));
  const files: StorageFile[] = media.map((m) => ({
    id: m.id, url: m.url, filename: m.filename, kind: m.kind === "document" ? "document" : "image",
    size: m.size, createdAt: m.createdAt.toISOString(), usedIn: usage.get(m.url) ?? [],
  }));
  const limitLabel = summary.source === "store" ? "custom limit set by StoreHub" : summary.planName ? `${summary.planName} plan` : "default limit";

  return (
    <>
      <PageHeader title="Storage" description="Images and documents you uploaded. Delete files you no longer need to free up space." />
      <StorageManager
        files={files}
        usedBytes={summary.usedBytes}
        limitBytes={summary.limitBytes}
        usedLabel={formatBytes(summary.usedBytes)}
        limitLabel={`${formatBytes(summary.limitBytes)} (${limitLabel})`}
      />
    </>
  );
}
