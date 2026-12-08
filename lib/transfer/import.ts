import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { prepareFile, putFile, deleteObject, type PreparedFile } from "@/lib/storage";
import { assertStorageAvailable } from "@/lib/storage/quota";
import { getStorePlan } from "@/lib/plans";
import { validateSiteConfig } from "@/lib/editor/validate";
import { parseSavedTemplate } from "@/lib/editor/schema";
import { isValidStoreSlug, slugify } from "@/lib/slug";
import { ROOT_HOST } from "@/lib/urls";
import { STANDALONE } from "@/lib/edition";
import { ImportError, remapProductIds, replaceUploadUrls, type StoreData } from "./format";
import { buildStoreData } from "./export";

/**
 * How files are handled:
 *  - "upload": files come from the zip; each is re-checked, compressed and
 *    stored for the target store, and URLs are rewritten to the new location.
 *  - "keep":   URLs are kept as they are (a backup being restored, or an
 *    exported store whose files already sit in public/uploads).
 */
export type FileMode = { mode: "upload"; files: Map<string, Uint8Array> } | { mode: "keep" };

export type ImportTarget =
  | { mode: "new"; ownerId: string; slug?: string }
  | { mode: "replace"; storeId: string; userId: string | null; backupLabel?: string };

export type ImportResult = { storeId: string; slug: string; warnings: string[]; backupId?: string };

const BACKUPS_KEPT = 10;

/** Makes slugs unique within one import (duplicates get -2, -3…). */
function uniqueSlugs<T extends { slug: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.map((it) => {
    let s = slugify(it.slug) || "item";
    const base = s;
    for (let i = 2; seen.has(s); i++) s = `${base}-${i}`.slice(0, 120);
    seen.add(s);
    return { ...it, slug: s };
  });
}

async function freeStoreSlug(wanted: string, name: string): Promise<string> {
  let base = slugify(wanted);
  if (!isValidStoreSlug(base)) base = slugify(name);
  if (!isValidStoreSlug(base)) base = "store";
  base = base.slice(0, 34).replace(/-+$/, "");
  for (let i = 1; i < 200; i++) {
    const s = i === 1 ? base : `${base}-${i}`;
    if (!isValidStoreSlug(s)) continue;
    if (!(await db.store.findUnique({ where: { slug: s }, select: { id: true } }))) return s;
  }
  return `${base}-${randomUUID().slice(0, 6)}`;
}

/** Validates the designs before anything is written. */
function checkConfigs(data: StoreData): { draft: unknown; published: unknown | null; warnings: string[] } {
  const warnings: string[] = [];
  let draft: unknown = null;
  let published: unknown | null = null;
  if (data.draftConfig != null) {
    const r = validateSiteConfig(data.draftConfig);
    if (!r.config) throw new ImportError(`The website design can't be imported. ${r.error}`);
    draft = r.config;
  }
  if (data.publishedConfig != null) {
    const r = validateSiteConfig(data.publishedConfig);
    if (r.config) published = r.config;
    else warnings.push("The published version of the website was invalid and was skipped; the draft was imported.");
  }
  return { draft: draft ?? published, published, warnings };
}

async function assertProductLimit(storeId: string | null, incoming: number) {
  if (STANDALONE) return;
  const plan = storeId ? (await getStorePlan(storeId)).plan : await db.subscriptionPlan.findUnique({ where: { key: "starter" } });
  if (plan?.maxProducts && incoming > plan.maxProducts) {
    throw new ImportError(`This store has ${incoming} products, but the ${plan.name} plan allows ${plan.maxProducts}. Upgrade the plan first, or remove products from the export.`);
  }
}

/** Compresses and checks every file first, so nothing is stored if one is bad. */
async function prepareFiles(data: StoreData, files: Map<string, Uint8Array>, warnings: string[]) {
  const wanted = new Map(data.media.map((m) => [m.key, m]));
  const prepared: { oldKey: string; file: PreparedFile; filename: string }[] = [];
  for (const [oldKey, bytes] of files) {
    try {
      const file = await prepareFile(Buffer.from(bytes), "any");
      const name = wanted.get(oldKey)?.filename ?? oldKey.split("/")[1];
      prepared.push({ oldKey, file, filename: file.kind === "image" ? name.replace(/\.(jpe?g|png|gif)$/i, ".webp") : name });
    } catch (e) {
      warnings.push(`Skipped ${wanted.get(oldKey)?.filename ?? oldKey}: ${(e as Error).message}`);
    }
  }
  return prepared;
}

/**
 * Writes an export's content into a new store or over an existing one.
 * The zip has already been read and validated by readExportZip.
 */
export async function importStoreData(input: StoreData, target: ImportTarget, files: FileMode): Promise<ImportResult> {
  const warnings: string[] = [];
  const configs = checkConfigs(input);
  warnings.push(...configs.warnings);
  const categoriesIn = uniqueSlugs(input.categories);
  const productsIn = uniqueSlugs(input.products);
  const parseTemplates = (list: StoreData["savedTemplates"]) =>
    list.map((t) => parseSavedTemplate({ id: "", kind: t.kind, name: t.name, data: t.data })).filter((t): t is NonNullable<typeof t> => !!t);
  const validTemplates = parseTemplates(input.savedTemplates).length;
  if (validTemplates < input.savedTemplates.length) warnings.push(`${input.savedTemplates.length - validTemplates} saved block(s) didn't match the editor and were skipped.`);

  // 1. Target store.
  let storeId: string;
  let slug: string;
  let created = false;
  let backupId: string | undefined;
  if (target.mode === "new") {
    await assertProductLimit(null, productsIn.length);
    slug = target.slug ?? (await freeStoreSlug(input.store.slug, input.store.name));
    const starter = STANDALONE ? null : await db.subscriptionPlan.findUnique({ where: { key: "starter" } });
    const store = await db.$transaction(async (tx) => {
      const s = await tx.store.create({
        data: {
          ownerId: target.ownerId,
          businessName: input.store.businessName,
          name: input.store.name,
          slug,
          category: input.store.category,
          description: input.store.description,
          phone: input.store.phone,
          email: input.store.email,
          location: input.store.location,
          currency: input.store.currency,
          templateKey: input.store.templateKey,
          members: { create: { userId: target.ownerId, role: "OWNER" } },
          ...(STANDALONE ? {} : { domains: { create: { domain: `${slug}.${ROOT_HOST}`, type: "SUBDOMAIN" as const, verifiedAt: new Date(), isPrimary: true } } }),
        },
      });
      if (starter) await tx.subscription.create({ data: { storeId: s.id, planId: starter.id, status: "ACTIVE" } });
      return s;
    });
    storeId = store.id;
    created = true;
  } else {
    const store = await db.store.findUniqueOrThrow({ where: { id: target.storeId }, select: { id: true, slug: true } });
    storeId = store.id;
    slug = store.slug;
    const existingSlugs = new Set((await db.product.findMany({ where: { storeId }, select: { slug: true } })).map((p) => p.slug));
    // Products missing from the zip are kept (as drafts), so they still count.
    await assertProductLimit(storeId, new Set([...existingSlugs, ...productsIn.map((p) => p.slug)]).size);
  }

  const storedKeys: string[] = [];
  try {
    // 2. Files.
    let data: StoreData = { ...input, categories: categoriesIn, products: productsIn };
    if (files.mode === "upload") {
      const prepared = await prepareFiles(input, files.files, warnings);
      await assertStorageAvailable(storeId, prepared.reduce((n, p) => n + p.file.buf.length, 0));
      const urls = new Map<string, string>();
      for (const p of prepared) {
        const { url, key } = await putFile(storeId, p.file);
        storedKeys.push(key);
        urls.set(p.oldKey, url);
        await db.media.create({ data: { storeId, url, key, kind: p.file.kind, filename: p.filename.slice(0, 255), mimeType: p.file.mime, size: p.file.buf.length } });
      }
      data = replaceUploadUrls(data, urls);
      configs.draft = replaceUploadUrls(configs.draft, urls);
      configs.published = replaceUploadUrls(configs.published, urls);
    } else if (target.mode === "new") {
      // Files already in place (exported store's public/uploads): just list them.
      await db.media.createMany({
        data: input.media.map((m) => ({ storeId, url: `/uploads/${m.key}`, key: m.key, kind: m.kind, filename: m.filename, mimeType: m.mimeType, size: m.size })),
      });
    }

    // 3. Snapshot before replacing anything.
    if (target.mode === "replace") {
      const { data: snapshot } = await buildStoreData(storeId, { portable: false });
      const b = await db.storeBackup.create({
        data: { storeId, label: target.backupLabel ?? `Before import · ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`, data: snapshot as unknown as Prisma.InputJsonValue },
        select: { id: true },
      });
      backupId = b.id;
      const old = await db.storeBackup.findMany({ where: { storeId }, orderBy: { createdAt: "desc" }, skip: BACKUPS_KEPT, select: { id: true } });
      if (old.length) await db.storeBackup.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
    }

    // 4. Content, in one transaction.
    const existingCats = target.mode === "replace" ? await db.category.findMany({ where: { storeId }, select: { id: true, slug: true } }) : [];
    const existingProds = target.mode === "replace" ? await db.product.findMany({ where: { storeId }, select: { id: true, slug: true } }) : [];
    const catBySlug = new Map(existingCats.map((c) => [c.slug, c.id]));
    const prodBySlug = new Map(existingProds.map((p) => [p.slug, p.id]));
    const catIds = new Map<string, string>();
    const prodIds = new Map<string, string>();
    for (const c of data.categories) catIds.set(c.id, catBySlug.get(c.slug) ?? randomUUID());
    for (const p of data.products) prodIds.set(p.id, prodBySlug.get(p.slug) ?? randomUUID());

    const templates = parseTemplates(data.savedTemplates);
    const draft = remapProductIds(configs.draft, prodIds);
    const published = remapProductIds(configs.published, prodIds);
    const json = (v: unknown) => (v == null ? undefined : (v as Prisma.InputJsonValue));

    await db.$transaction(
      async (tx) => {
        // Categories
        const keepCats = new Set<string>();
        const newCats: Prisma.CategoryCreateManyInput[] = [];
        for (const c of data.categories) {
          const id = catIds.get(c.id)!;
          keepCats.add(id);
          const fields = { name: c.name, imageUrl: c.imageUrl, position: c.position };
          if (catBySlug.has(c.slug)) await tx.category.update({ where: { id }, data: fields });
          else newCats.push({ id, storeId, slug: c.slug, ...fields });
        }
        if (newCats.length) await tx.category.createMany({ data: newCats });
        if (target.mode === "replace") await tx.category.deleteMany({ where: { storeId, id: { notIn: [...keepCats] } } });

        // Products + variants
        const newProds: Prisma.ProductCreateManyInput[] = [];
        for (const p of data.products) {
          const id = prodIds.get(p.id)!;
          const fields = {
            categoryId: p.categoryId ? (catIds.get(p.categoryId) ?? null) : null,
            name: p.name, description: p.description, price: p.price, compareAtPrice: p.compareAtPrice,
            currency: p.currency, sku: p.sku, stockQuantity: p.stockQuantity, trackInventory: p.trackInventory,
            status: p.status, featured: p.featured, images: p.images, options: json(p.options),
            seoTitle: p.seoTitle, seoDescription: p.seoDescription,
          };
          if (prodBySlug.has(p.slug)) await tx.product.update({ where: { id }, data: fields });
          else newProds.push({ id, storeId, slug: p.slug, ...fields });
        }
        if (newProds.length) await tx.product.createMany({ data: newProds });
        const imported = [...prodIds.values()];
        if (target.mode === "replace") {
          // Products not in the zip are hidden, not deleted, so order history keeps its links.
          await tx.product.updateMany({ where: { storeId, id: { notIn: imported } }, data: { status: "DRAFT" } });
          await tx.productVariant.deleteMany({ where: { storeId, productId: { in: imported } } });
        }
        const variants: Prisma.ProductVariantCreateManyInput[] = data.products.flatMap((p) =>
          p.variants.map((v) => ({
            storeId, productId: prodIds.get(p.id)!, title: v.title, optionValues: (v.optionValues ?? {}) as Prisma.InputJsonValue,
            sku: v.sku, price: v.price, stockQuantity: v.stockQuantity, position: v.position,
          })),
        );
        if (variants.length) await tx.productVariant.createMany({ data: variants });

        // Saved blocks and pages
        if (target.mode === "replace") await tx.savedTemplate.deleteMany({ where: { storeId } });
        if (templates.length) {
          await tx.savedTemplate.createMany({
            data: templates.map((t) => ({ storeId, kind: t.kind, name: t.name, data: remapProductIds(t.data, prodIds) as Prisma.InputJsonValue })),
          });
        }

        // Store, design and settings (payment credentials are never touched)
        await tx.store.update({
          where: { id: storeId },
          data: {
            name: input.store.name,
            businessName: input.store.businessName,
            category: input.store.category,
            description: input.store.description,
            phone: input.store.phone,
            email: input.store.email,
            location: input.store.location,
            templateKey: input.store.templateKey,
            draftConfig: json(draft),
            publishedConfig: published == null ? undefined : json(published),
            ...(published != null ? { publishedAt: new Date() } : {}),
            ...(created ? { status: input.store.published && published != null ? "PUBLISHED" : "DRAFT" } : {}),
          },
        });
        const s = input.settings ?? { deliveryFee: 0, freeDeliveryOver: null, acceptMomo: true, acceptCashOnDelivery: true };
        await tx.storeSettings.upsert({ where: { storeId }, create: { storeId, ...s }, update: s });
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  } catch (e) {
    // Undo what can be undone: a half-created store, and files just stored.
    await Promise.all(storedKeys.map((k) => deleteObject(k).catch(() => undefined)));
    if (created) await db.store.delete({ where: { id: storeId } }).catch(() => undefined);
    else if (storedKeys.length) await db.media.deleteMany({ where: { storeId, key: { in: storedKeys } } }).catch(() => undefined);
    throw e;
  }
  return { storeId, slug, warnings, backupId };
}

/** Restores a backup over the store (taking a fresh backup first). */
export async function restoreBackup(storeId: string, backupId: string, userId: string | null): Promise<ImportResult> {
  const backup = await db.storeBackup.findFirst({ where: { id: backupId, storeId } });
  if (!backup) throw new ImportError("That backup no longer exists");
  const { storeDataSchema } = await import("./format");
  const parsed = storeDataSchema.safeParse(backup.data);
  if (!parsed.success) throw new ImportError("That backup can't be read anymore");
  return importStoreData(parsed.data, { mode: "replace", storeId, userId, backupLabel: `Before restoring “${backup.label}”` }, { mode: "keep" });
}
