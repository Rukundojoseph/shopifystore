import { NextResponse } from "next/server";
import { sweepPayments } from "@/lib/payments/service";
import { deleteTransferObjects, staleTransferObjects } from "@/lib/storage";

// Fallback for missing callbacks. Call every 2–5 minutes, e.g. Vercel Cron or
// GitHub Actions:  curl -H "Authorization: Bearer $CRON_SECRET" https://.../api/cron/payments
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await sweepPayments();
  // Once a day (the 03:00 run): remove export/import zips older than a day.
  const now = new Date();
  let transfersDeleted = 0;
  if (now.getUTCHours() === 3 && now.getUTCMinutes() < 10) {
    const stale = await staleTransferObjects(24 * 60 * 60 * 1000).catch(() => []);
    await deleteTransferObjects(stale);
    transfersDeleted = stale.length;
  }
  return NextResponse.json({ ...result, transfersDeleted });
}
