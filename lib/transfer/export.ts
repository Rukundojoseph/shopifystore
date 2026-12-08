import "server-only";
import { db } from "@/lib/db";
import { readObject } from "@/lib/storage";
import { STANDALONE } from "@/lib/edition";
import {
  buildZip, jsonBytes, makeManifest, mapStrings, portableUrls, referencedKeys,
  type AdminSeed, type StoreData, type StoreDataInput, type ZipFiles,
} from "./format";
import { kitFiles, type ExportEdition, type ExportProvider } from "./kit";

/**
 * The store's content in export format. With `portable` (zips), media URLs
 * become "/uploads/<key>"; without it (backups) they're kept as stored.
 */
export async function buildStoreData(storeId: string, { portable = true } = {}): Promise<{ data: StoreData; keys: string[] }> {
  const store = await db.store.findUniqueOrThrow({
    where: { id: storeId },
    include: {
      settings: true,
      categories: { orderBy: [{ position: "asc" }, { name: "asc" }] },
      products: { orderBy: { createdAt: "asc" }, include: { variants: { orderBy: { position: "asc" } } } },
      savedTemplates: { orderBy: { createdAt: "asc" } },
      media: { orderBy: { createdAt: "asc" } },
    },
  });

  const raw: StoreDataInput = {
    store: {
      name: store.name, businessName: store.businessName, slug: store.slug, category: store.category,
      description: store.description, phone: store.phone, email: store.email, location: store.location,
      currency: store.currency, templateKey: store.templateKey, published: store.status === "PUBLISHED",
    },
    // Payment credentials never leave the platform.
    settings: store.settings
      ? { deliveryFee: store.settings.deliveryFee, freeDeliveryOver: store.settings.freeDeliveryOver, acceptMomo: store.settings.acceptMomo, acceptCashOnDelivery: store.settings.acceptCashOnDelivery }
      : null,
    categories: store.categories.map((c) => ({ id: c.id, name: c.name, slug: c.slug, imageUrl: c.imageUrl, position: c.position })),
    products: store.products.map((p) => ({
      id: p.id, categoryId: p.categoryId, name: p.name, slug: p.slug, description: p.description, price: p.price,
      compareAtPrice: p.compareAtPrice, currency: p.currency, sku: p.sku, stockQuantity: p.stockQuantity,
      trackInventory: p.trackInventory, status: p.status, featured: p.featured, images: p.images,
      options: p.options ?? undefined, seoTitle: p.seoTitle, seoDescription: p.seoDescription,
      variants: p.variants.map((v) => ({ id: v.id, title: v.title, optionValues: v.optionValues, sku: v.sku, price: v.price, stockQuantity: v.stockQuantity, position: v.position })),
    })),
    savedTemplates: store.savedTemplates.map((t) => ({ kind: t.kind, name: t.name, data: t.data })),
    draftConfig: store.draftConfig ?? null,
    publishedConfig: store.publishedConfig ?? null,
    media: store.media
      .filter((m) => m.key)
      .map((m) => ({ key: m.key!, kind: m.kind === "document" ? "document" : "image", filename: m.filename.slice(0, 255), mimeType: m.mimeType, size: m.size })),
  };
  const data = (portable ? mapStrings(raw, portableUrls) : raw) as StoreData;

  // Every file in the media library plus any this store's content points at.
  const keys = new Set(data.media.map((m) => m.key));
  for (const k of referencedKeys(data)) if (k.startsWith(`${storeId}/`)) keys.add(k);
  return { data, keys: [...keys] };
}

export type ExportOptions =
  | { kind: "data" }
  | { kind: "code"; edition: ExportEdition; provider: ExportProvider; admin: AdminSeed };

/** Builds the export zip. Returns its bytes and a download filename. */
export async function writeExportZip(storeId: string, opts: ExportOptions): Promise<{ zip: Uint8Array; filename: string; missing: number }> {
  const { data, keys } = await buildStoreData(storeId);
  const root = `${data.store.slug}-${opts.kind === "code" ? "site" : "data"}`;
  const files: ZipFiles = {};

  const manifest = makeManifest({
    kind: opts.kind,
    edition: opts.kind === "code" ? opts.edition : null,
    provider: opts.kind === "code" ? opts.provider : null,
    source: STANDALONE ? "standalone" : "platform",
    store: { name: data.store.name, slug: data.store.slug },
  });
  files[`${root}/store-export/manifest.json`] = jsonBytes(manifest);
  files[`${root}/store-export/store.json`] = jsonBytes(data);

  let missing = 0;
  const present = new Set<string>();
  for (let i = 0; i < keys.length; i += 8) {
    const batch = await Promise.all(keys.slice(i, i + 8).map(async (k) => [k, await readObject(k)] as const));
    for (const [k, obj] of batch) {
      if (!obj) { missing += 1; continue; }
      files[`${root}/public/uploads/${k}`] = new Uint8Array(obj.buf);
      present.add(k);
    }
  }
  // Library entries whose file is gone would only show as broken images.
  if (missing) {
    data.media = data.media.filter((m) => present.has(m.key));
    files[`${root}/store-export/store.json`] = jsonBytes(data);
  }

  if (opts.kind === "code") {
    files[`${root}/store-export/admin.json`] = jsonBytes(opts.admin);
    for (const [p, bytes] of Object.entries(await kitFiles({ edition: opts.edition, provider: opts.provider, store: data.store }))) {
      files[`${root}/${p}`] = bytes;
    }
  }
  return { zip: buildZip(files), filename: `${root}.zip`, missing };
}
