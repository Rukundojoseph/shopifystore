import Link from "next/link";
import { db } from "@/lib/db";
import { Badge, Card, PageHeader, Table, Td, Th } from "@/components/ui";
import { DEFAULT_STORAGE_LIMIT_MB, formatBytes } from "@/lib/storage/quota";
import { StorageLimitForm, UsageBar } from "./limit-form";

export const metadata = { title: "Storage" };

const MB = 1024 * 1024;

export default async function AdminStorage() {
  const [usage, stores, starter] = await Promise.all([
    db.media.groupBy({ by: ["storeId"], _sum: { size: true }, _count: true }),
    db.store.findMany({
      select: {
        id: true, name: true, slug: true, storageLimitMb: true,
        subscriptions: { where: { status: { in: ["ACTIVE", "TRIALING"] } }, include: { plan: true }, take: 1, orderBy: { createdAt: "desc" } },
      },
    }),
    db.subscriptionPlan.findUnique({ where: { key: "starter" } }),
  ]);
  const used = new Map(usage.map((u) => [u.storeId, { bytes: u._sum.size ?? 0, files: u._count }]));
  const rows = stores
    .map((s) => {
      const plan = s.subscriptions[0]?.plan ?? starter;
      const planLimitMb = plan?.storageLimitMb ?? DEFAULT_STORAGE_LIMIT_MB;
      const limitMb = s.storageLimitMb ?? planLimitMb;
      const u = used.get(s.id) ?? { bytes: 0, files: 0 };
      return { ...s, planName: plan?.name ?? "—", planLimitMb, limitMb, ...u, ratio: u.bytes / (limitMb * MB) };
    })
    .sort((a, b) => b.ratio - a.ratio || b.bytes - a.bytes);
  const total = rows.reduce((s, r) => s + r.bytes, 0);

  return (
    <>
      <PageHeader title="Storage" description={`${formatBytes(total)} stored across ${rows.length} stores. Plan defaults are set under Plans; set a number here to override one store.`} />
      <Card className="overflow-x-auto p-0">
        <Table>
          <thead><tr><Th>Store</Th><Th>Plan</Th><Th>Files</Th><Th className="w-64">Used</Th><Th>Limit</Th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <Td><p className="font-medium">{r.name}</p><p className="text-xs text-zinc-500">{r.slug}</p></Td>
                <Td>{r.planName}</Td>
                <Td>{r.files}</Td>
                <Td>
                  <p className="mb-1 text-sm">{formatBytes(r.bytes)} <span className="text-zinc-500">/ {formatBytes(r.limitMb * MB)}</span> {r.ratio >= 0.9 && <Badge color="red">{r.ratio >= 1 ? "Full" : "Nearly full"}</Badge>}</p>
                  <UsageBar used={r.bytes} limit={r.limitMb * MB} />
                </Td>
                <Td>
                  <StorageLimitForm storeId={r.id} override={r.storageLimitMb} planLimitMb={r.planLimitMb} />
                  {r.storageLimitMb != null && <p className="mt-1 text-[11px] text-zinc-500">Custom limit · plan default {r.planLimitMb} MB</p>}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-zinc-500"><Link href="/admin/plans" className="text-brand-700 underline">Edit plan storage defaults</Link></p>
    </>
  );
}
