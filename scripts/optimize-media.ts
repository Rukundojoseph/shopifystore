// Converts images uploaded before WebP compression existed: re-encodes each
// one, stores it under a new key, points every reference (products,
// categories, website draft + published, saved blocks) at the new URL, then
// deletes the old file.
//
//   npm run media:optimize -- --dry-run     # report only
//   npm run media:optimize                  # convert
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { LOCAL_ROOT, deleteObject, keyFromUrl, prepareFile, putFile } from "@/lib/storage";

const dryRun = process.argv.includes("--dry-run");

function swap<T>(value: T, from: string, to: string): T {
  if (value == null) return value;
  const json = JSON.stringify(value);
  return json.includes(from) ? (JSON.parse(json.split(from).join(to)) as T) : value;
}

async function readOriginal(url: string, key: string | null): Promise<Buffer> {
  if (url.startsWith("/uploads/") && key) return readFile(path.join(LOCAL_ROOT, key));
  const res = await fetch(url);
  if (!res.ok) throw new Error(`download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  const media = await db.media.findMany({ where: { kind: "image", NOT: { mimeType: "image/webp" } }, orderBy: { createdAt: "asc" } });
  console.log(`${media.length} image(s) to optimise${dryRun ? " (dry run)" : ""}`);
  let before = 0, after = 0, done = 0, skipped = 0;

  for (const m of media) {
    const oldKey = m.key ?? keyFromUrl(m.url);
    try {
      const original = await readOriginal(m.url, oldKey);
      const prepared = await prepareFile(original, "image");
      if (prepared.buf.length >= original.length) { skipped++; console.log(`= ${m.filename}: already small`); continue; }
      console.log(`${dryRun ? "~" : "✓"} ${m.filename}: ${(original.length / 1024).toFixed(0)} KB → ${(prepared.buf.length / 1024).toFixed(0)} KB`);
      before += original.length; after += prepared.buf.length;
      if (dryRun) continue;

      const { url, key } = await putFile(m.storeId, prepared);
      const [store, products, categories, saved] = await Promise.all([
        db.store.findUnique({ where: { id: m.storeId }, select: { draftConfig: true, publishedConfig: true } }),
        db.product.findMany({ where: { storeId: m.storeId, images: { has: m.url } }, select: { id: true, images: true } }),
        db.category.findMany({ where: { storeId: m.storeId, imageUrl: m.url }, select: { id: true } }),
        db.savedTemplate.findMany({ where: { storeId: m.storeId }, select: { id: true, data: true } }),
      ]);
      await db.$transaction([
        db.store.update({
          where: { id: m.storeId },
          data: {
            draftConfig: swap(store?.draftConfig, m.url, url) as Prisma.InputJsonValue ?? undefined,
            publishedConfig: swap(store?.publishedConfig, m.url, url) as Prisma.InputJsonValue ?? undefined,
          },
        }),
        ...products.map((p) => db.product.update({ where: { id: p.id }, data: { images: p.images.map((i) => (i === m.url ? url : i)) } })),
        ...categories.map((c) => db.category.update({ where: { id: c.id }, data: { imageUrl: url } })),
        ...saved.filter((t) => JSON.stringify(t.data).includes(m.url)).map((t) => db.savedTemplate.update({ where: { id: t.id }, data: { data: swap(t.data, m.url, url) as Prisma.InputJsonValue } })),
        db.media.update({
          where: { id: m.id },
          data: { url, key, mimeType: prepared.mime, size: prepared.buf.length, filename: m.filename.replace(/\.[a-z0-9]+$/i, "") + ".webp" },
        }),
      ]);
      if (oldKey) await deleteObject(oldKey).catch((e) => console.warn(`  (old file not deleted: ${(e as Error).message})`));
      done++;
    } catch (e) {
      skipped++;
      console.warn(`! ${m.filename}: ${(e as Error).message}`);
    }
  }
  const saved = before - after;
  console.log(`\n${dryRun ? "Would convert" : "Converted"} ${dryRun ? media.length - skipped : done}, skipped ${skipped}. ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB (saves ${(saved / 1048576).toFixed(1)} MB)`);
}

main().finally(() => db.$disconnect());
