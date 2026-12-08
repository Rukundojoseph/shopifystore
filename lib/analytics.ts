// Store dashboard analytics: pure helpers (no database) so they can be tested.

/** Rwanda is UTC+2 all year (no daylight saving). */
export const KIGALI_OFFSET_MIN = 120;

const DAY = 86_400_000;
const dayKey = (t: number, offsetMin: number) => new Date(t + offsetMin * 60_000).toISOString().slice(0, 10);

export type DayBucket = { date: string; label: string; value: number; orders: number };

/**
 * Buckets orders into the last `days` local days (oldest first, today last),
 * filling days without orders with zero.
 */
export function dailySeries(orders: { createdAt: Date; total: number }[], days: number, now = new Date(), offsetMin = KIGALI_OFFSET_MIN): DayBucket[] {
  const buckets = new Map<string, DayBucket>();
  for (let i = days - 1; i >= 0; i--) {
    const t = now.getTime() - i * DAY;
    const key = dayKey(t, offsetMin);
    const label = new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    buckets.set(key, { date: key, label, value: 0, orders: 0 });
  }
  for (const o of orders) {
    const b = buckets.get(dayKey(o.createdAt.getTime(), offsetMin));
    if (b) {
      b.value += o.total;
      b.orders += 1;
    }
  }
  return [...buckets.values()];
}

/** Percent change from `before` to `now`, or null when there's no baseline. */
export function percentChange(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}
