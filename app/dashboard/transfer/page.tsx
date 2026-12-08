import { db } from "@/lib/db";
import { requireStore } from "@/lib/tenants";
import { PageHeader } from "@/components/ui";
import { STANDALONE } from "@/lib/edition";
import { TransferPanel } from "./transfer-panel";

export const metadata = { title: "Export & import" };

export default async function TransferPage() {
  const { store, user } = await requireStore("store.transfer");
  const backups = await db.storeBackup.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, select: { id: true, label: true, createdAt: true } });
  return (
    <>
      <PageHeader
        title="Export & import"
        description={STANDALONE ? "Download this store's content to bring it back to StoreHub, or load content from a store zip." : "Take your store anywhere as code, keep a copy of its content, or bring a store back from a zip."}
      />
      <TransferPanel
        standalone={STANDALONE}
        storeName={store.name}
        defaultAdminEmail={user.email}
        backups={backups.map((b) => ({ id: b.id, label: b.label, createdAt: b.createdAt.toISOString() }))}
      />
    </>
  );
}
