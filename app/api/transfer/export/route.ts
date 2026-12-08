import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, type CurrentUser } from "@/lib/auth/session";
import { hashPassword } from "@/lib/auth/password";
import { requireStore } from "@/lib/tenants";
import { can } from "@/lib/tenants/permissions";
import { rateLimit } from "@/lib/security/rate-limit";
import { putTransferObject, signedTransferDownloadUrl, transferViaStorage } from "@/lib/storage";
import { writeExportZip, type ExportOptions } from "@/lib/transfer/export";
import { STANDALONE } from "@/lib/edition";
import { audit } from "@/lib/audit";
import { hasStepUp } from "@/lib/auth/step-up";
import { sendMail } from "@/lib/mail";
import { clientIp } from "@/lib/security/request";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Vercel functions can't return bodies over ~4.5 MB; bigger zips go via storage. */
const DIRECT_LIMIT = 4 * 1024 * 1024;

const codeExportSchema = z.object({
  edition: z.enum(["site", "editor"]),
  provider: z.enum(["supabase", "neon"]),
  adminEmail: z.string().trim().toLowerCase().email("Enter a valid admin email").max(200),
  adminPassword: z.string().min(10, "The admin password needs at least 10 characters").max(200),
});

type Ctx = { user: CurrentUser; store: { id: string; name: string } };

async function authorize(): Promise<Ctx | NextResponse> {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { store, role } = await requireStore();
  if (!can(role, "store.transfer")) return NextResponse.json({ error: "Only the store owner can export the store" }, { status: 403 });
  // Signed in isn't enough: the password must have been confirmed recently.
  if (!(await hasStepUp(user.id))) return NextResponse.json({ error: "Confirm your password to export the store.", locked: true }, { status: 403 });
  if (!rateLimit(`export:${user.id}`, 10, 10 * 60_000).ok) return NextResponse.json({ error: "Too many exports — try again in a few minutes" }, { status: 429 });
  return { user, store };
}

async function respond(ctx: Ctx, opts: ExportOptions, json: boolean) {
  let result;
  try {
    result = await writeExportZip(ctx.store.id, opts);
  } catch (e) {
    console.error("[export] failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 500 });
  }
  const meta = opts.kind === "code" ? { kind: "code", edition: opts.edition, provider: opts.provider, adminEmail: opts.admin.email } : { kind: "data" };
  const ip = await clientIp();
  await audit({ action: "store.export", userId: ctx.user.id, storeId: ctx.store.id, ip, metadata: { ...meta, bytes: result.zip.length, missingFiles: result.missing } });
  // Tell the account owner, so an export they didn't make doesn't go unnoticed.
  await sendMail(
    ctx.user.email,
    `${ctx.store.name} was exported`,
    `Your store "${ctx.store.name}" was exported ${opts.kind === "code" ? "as code" : "as a data backup"} on ${new Date().toUTCString()} from IP ${ip}.\n\nIf this wasn't you, change your password now and review Export & import → Backups.`,
  ).catch((e) => console.error("[export] notification email failed", e));

  if (result.zip.length > DIRECT_LIMIT && transferViaStorage()) {
    try {
      const p = `exports/${ctx.store.id}/${randomUUID()}.zip`;
      await putTransferObject(p, result.zip);
      const url = await signedTransferDownloadUrl(p, result.filename);
      // The dashboard asks for JSON and starts the download itself.
      if (json) return NextResponse.json({ url, filename: result.filename, bytes: result.zip.length });
      return NextResponse.redirect(url, 303);
    } catch (e) {
      console.error("[export] storing the zip failed", e);
      return NextResponse.json({ error: e instanceof Error ? e.message : "Export failed" }, { status: 500 });
    }
  }
  return new Response(new Uint8Array(result.zip), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${result.filename}"`,
      "cache-control": "no-store",
    },
  });
}

// GET /api/transfer/export?kind=data — the store's content, no code.
export async function GET(req: Request) {
  const ctx = await authorize();
  if (ctx instanceof NextResponse) return ctx;
  return respond(ctx, { kind: "data" }, new URL(req.url).searchParams.get("respond") === "json");
}

// POST /api/transfer/export  { edition, provider, adminEmail, adminPassword }
// A deployable app. The admin password arrives in the body (never the URL)
// and only its bcrypt hash goes into the zip.
export async function POST(req: Request) {
  if (STANDALONE) return NextResponse.json({ error: "Code export is only available on StoreHub" }, { status: 400 });
  const ctx = await authorize();
  if (ctx instanceof NextResponse) return ctx;
  const parsed = codeExportSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid export options" }, { status: 400 });
  const d = parsed.data;
  return respond(
    ctx,
    {
      kind: "code",
      edition: d.edition,
      provider: d.provider,
      admin: { email: d.adminEmail, name: ctx.store.name, passwordHash: await hashPassword(d.adminPassword), mustChangePassword: true },
    },
    true,
  );
}
