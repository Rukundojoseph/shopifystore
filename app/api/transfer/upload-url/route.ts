import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/security/rate-limit";
import { signedTransferUploadUrl, transferViaStorage } from "@/lib/storage";
import { hasStepUp } from "@/lib/auth/step-up";

export const runtime = "nodejs";

// Where the browser should send an import zip. With Supabase storage the zip
// goes straight to a private bucket (bypassing the 4.5 MB function limit);
// otherwise it is posted directly to /api/transfer/import.
export async function POST() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!(await hasStepUp(user.id))) return NextResponse.json({ error: "Confirm your password to import a store.", locked: true }, { status: 403 });
  if (!rateLimit(`import-url:${user.id}`, 20, 10 * 60_000).ok) return NextResponse.json({ error: "Too many uploads — try again later" }, { status: 429 });
  if (!transferViaStorage()) return NextResponse.json({ direct: true });
  const path = `imports/${user.id}/${randomUUID()}.zip`;
  try {
    return NextResponse.json({ path, uploadUrl: await signedTransferUploadUrl(path) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
