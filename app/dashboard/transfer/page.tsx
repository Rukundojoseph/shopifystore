import { db } from "@/lib/db";
import { requireStore } from "@/lib/tenants";
import { PageHeader } from "@/components/ui";
import { STANDALONE } from "@/lib/edition";
import { TransferPanel } from "./transfer-panel";
import { UnlockGate } from "@/components/dashboard/unlock-gate";
import { stepUpExpiry } from "@/lib/auth/step-up";

export const metadata = { title: "Export & import" };

export default async function TransferPage() {
  const { store, user } = await requireStore("store.transfer");
  const unlockedUntil = await stepUpExpiry(user.id);
  const backups = await db.storeBackup.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, select: { id: true, label: true, createdAt: true } });
  return (
    <>
      <PageHeader
        title="Export & import"
        description={STANDALONE ? "Download this store's content to bring it back to StoreHub, or load content from a store zip." : "Take your store anywhere as code, keep a copy of its content, or bring a store back from a zip."}
      />
      <UnlockGate
        until={unlockedUntil?.toISOString() ?? null}
        title="Confirm it's you"
        description="Exporting or importing a store gives access to all of its content, so we ask for your password again. This keeps your store safe if someone else uses this computer."
      >
      <TransferPanel
        standalone={STANDALONE}
        storeName={store.name}
        defaultAdminEmail={user.email}
        backups={backups.map((b) => ({ id: b.id, label: b.label, createdAt: b.createdAt.toISOString() }))}
      />
      </UnlockGate>
    </>
  );
}
