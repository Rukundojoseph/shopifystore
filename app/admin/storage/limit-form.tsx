import { Button, Input } from "@/components/ui";
import { setStoreStorageLimitAction } from "../actions";

/** Admin control for one store's storage limit (empty = plan default). */
export function StorageLimitForm({ storeId, override, planLimitMb }: { storeId: string; override: number | null; planLimitMb: number }) {
  return (
    <form action={setStoreStorageLimitAction} className="flex items-center gap-2">
      <input type="hidden" name="storeId" value={storeId} />
      <Input name="limitMb" type="number" min={1} max={1000000} defaultValue={override ?? ""} placeholder={`${planLimitMb} (plan)`} className="h-8 w-32 text-xs" title="Storage limit in MB — leave empty to use the plan's limit" />
      <span className="text-xs text-zinc-500">MB</span>
      <Button size="sm" variant="outline">Set limit</Button>
    </form>
  );
}

export function UsageBar({ used, limit }: { used: number; limit: number }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
      <div className={pct >= 90 ? "h-full bg-red-500" : pct >= 70 ? "h-full bg-amber-500" : "h-full bg-brand-600"} style={{ width: `${Math.max(pct, used ? 1 : 0)}%` }} />
    </div>
  );
}
