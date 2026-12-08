// First-run setup for an exported store (run by `npm run setup` and on every
// Vercel build; does nothing once the store exists):
//   1. creates the owner account — from store-export/admin.json (the email and
//      temporary password chosen at export; must be changed on first sign-in),
//      or from ADMIN_EMAIL / ADMIN_PASSWORD when both are set
//   2. loads store-export/store.json into the database
//   3. with Supabase storage, makes sure the public "media" bucket exists
import { readFile } from "node:fs/promises";
import path from "node:path";
import { db } from "@/lib/db";
import { STORE_SLUG } from "@/lib/edition";
import { hashPassword } from "@/lib/auth/password";
import { storageDriver } from "@/lib/storage";
import { adminSeedSchema, storeDataSchema, type AdminSeed } from "@/lib/transfer/format";
import { importStoreData } from "@/lib/transfer/import";

async function ensureMediaBucket() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (storageDriver() !== "supabase" || !url || !key) return;
  const res = await fetch(`${url}/storage/v1/bucket`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: "media", name: "media", public: true }),
  });
  if (res.ok) console.log("[setup] created the public 'media' storage bucket");
}

/** Who the owner is: env vars win; otherwise the seeder written at export. */
async function ownerSeed(storeName: string): Promise<AdminSeed> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (email && password) {
    if (password.length < 8) throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
    return { email, name: storeName, passwordHash: await hashPassword(password), mustChangePassword: false };
  }
  try {
    const raw = JSON.parse(await readFile(path.join(process.cwd(), "store-export", "admin.json"), "utf8"));
    return adminSeedSchema.parse(raw);
  } catch {
    throw new Error("No admin account to create: store-export/admin.json is missing or invalid. Set ADMIN_EMAIL and ADMIN_PASSWORD.");
  }
}

async function main() {
  await ensureMediaBucket();

  if (await db.store.findUnique({ where: { slug: STORE_SLUG }, select: { id: true } })) {
    console.log(`[setup] store "${STORE_SLUG}" is already set up — nothing to do`);
    return;
  }

  const raw = JSON.parse(await readFile(path.join(process.cwd(), "store-export", "store.json"), "utf8"));
  const data = storeDataSchema.parse(raw);
  const seed = await ownerSeed(data.store.businessName);
  const email = seed.email;

  const owner =
    (await db.user.findUnique({ where: { email } })) ??
    (await db.user.create({
      data: { email, name: seed.name, passwordHash: seed.passwordHash, mustChangePassword: seed.mustChangePassword, emailVerifiedAt: new Date() },
    }));

  const result = await importStoreData(data, { mode: "new", ownerId: owner.id, slug: STORE_SLUG }, { mode: "keep" });
  // An exported site is meant to be live.
  await db.store.update({ where: { id: result.storeId }, data: { status: "PUBLISHED", publishedAt: new Date() } });
  for (const w of result.warnings) console.warn(`[setup] ${w}`);
  console.log(`[setup] loaded "${data.store.name}" — sign in at /login as ${email}${seed.mustChangePassword ? " with the temporary password from the export (you'll choose a new one)" : ""}`);
}

main()
  .then(() => db.$disconnect())
  .catch(async (e) => {
    console.error("[setup] failed:", e instanceof Error ? e.message : e);
    await db.$disconnect();
    process.exit(1);
  });
