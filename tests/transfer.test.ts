import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import {
  ImportError, adminSeedSchema, buildZip, jsonBytes, makeManifest, portableUrls, readExportZip, referencedKeys,
  remapProductIds, replaceUploadUrls, storeDataSchema, type StoreDataInput,
} from "@/lib/transfer/format";
import { CONFIG_VERSION, migrateConfig } from "@/lib/editor/migrate";
import { validateSiteConfig } from "@/lib/editor/validate";
import { buildSiteConfig } from "@/templates";
import { collectKitFiles } from "@/lib/transfer/kit-build";
import { editionFile, envExample, kitFiles } from "@/lib/transfer/kit";
import { strFromU8 } from "fflate";

const S = "11111111-1111-4111-8111-111111111111";
const KEY = `${S}/22222222-2222-4222-8222-222222222222.webp`;
const PRODUCT = "33333333-3333-4333-8333-333333333333";
// A 1×1 WebP.
const WEBP = Uint8Array.from(Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64"));

function sampleData(): StoreDataInput {
  const config = buildSiteConfig("general", "Kigali Shop", null);
  const url = `https://abc.supabase.co/storage/v1/object/public/media/${KEY}`;
  (config.pages[0].sections[0].settings as Record<string, unknown>).image = url;
  (config as { workflows?: unknown[] }).workflows = [{ id: "w1", name: "Buy", trigger: { type: "click", nodeId: "n1" }, actions: [{ id: "a1", type: "addToCart", productId: PRODUCT, quantity: 1 }] }];
  return {
    store: { name: "Kigali Shop", businessName: "Kigali Shop Ltd", slug: "kigali-shop", category: "fashion", currency: "RWF", published: true },
    settings: { deliveryFee: 2000, freeDeliveryOver: null, acceptMomo: true, acceptCashOnDelivery: true },
    categories: [{ id: "c1", name: "Shirts", slug: "shirts", imageUrl: url, position: 0 }],
    products: [{
      id: PRODUCT, categoryId: "c1", name: "Shirt", slug: "shirt", price: 5000, stockQuantity: 3, trackInventory: true,
      status: "ACTIVE", featured: false, images: [url], variants: [{ id: "v1", title: "M", optionValues: { Size: "M" }, stockQuantity: 1, position: 0 }],
    }],
    savedTemplates: [],
    draftConfig: config,
    publishedConfig: config,
    media: [{ key: KEY, kind: "image", filename: "hero.webp", mimeType: "image/webp", size: WEBP.length }],
  };
}

function exportZip(data: unknown, extra: Record<string, Uint8Array> = {}, root = "kigali-shop-data/") {
  const manifest = makeManifest({ kind: "data", edition: null, provider: null, source: "platform", store: { name: "Kigali Shop", slug: "kigali-shop" } });
  return buildZip({
    [`${root}store-export/manifest.json`]: jsonBytes(manifest),
    [`${root}store-export/store.json`]: jsonBytes(data),
    [`${root}public/uploads/${KEY}`]: WEBP,
    ...extra,
  });
}

describe("store export format", () => {
  it("rewrites platform file URLs to portable /uploads paths", () => {
    const portable = JSON.parse(portableUrls(JSON.stringify(sampleData())));
    expect(JSON.stringify(portable)).not.toContain("supabase.co");
    expect(portable.products[0].images[0]).toBe(`/uploads/${KEY}`);
    expect([...referencedKeys(portable)]).toEqual([KEY]);
  });

  it("round-trips through a zip", () => {
    const data = JSON.parse(portableUrls(JSON.stringify(sampleData())));
    const read = readExportZip(exportZip(data));
    expect(read.manifest.store.slug).toBe("kigali-shop");
    expect(read.data.products[0].variants).toHaveLength(1);
    expect(read.files.get(KEY)).toEqual(WEBP);
    expect(validateSiteConfig(read.data.draftConfig).config).toBeTruthy();
  });

  it("accepts a zip without a root folder", () => {
    const read = readExportZip(exportZip(sampleData(), {}, ""));
    expect(read.files.size).toBe(1);
  });

  it("remaps uploaded file URLs and product ids for the new store", () => {
    const data = storeDataSchema.parse(JSON.parse(portableUrls(JSON.stringify(sampleData()))));
    const moved = replaceUploadUrls(data, new Map([[KEY, "https://new/x.webp"]]));
    expect(moved.products[0].images[0]).toBe("https://new/x.webp");
    expect(moved.categories[0].imageUrl).toBe("https://new/x.webp");
    const remapped = remapProductIds(moved.draftConfig, new Map([[PRODUCT, "new-id"]])) as { workflows: { actions: { productId: string }[] }[] };
    expect(remapped.workflows[0].actions[0].productId).toBe("new-id");
  });

  it("ignores code and unsafe paths, reading only content and files", () => {
    const read = readExportZip(exportZip(sampleData(), {
      "kigali-shop-data/app/page.tsx": strToU8("export default 1"),
      "kigali-shop-data/public/uploads/../../etc/passwd": strToU8("x"),
      "kigali-shop-data/public/uploads/not-a-key.js": strToU8("x"),
    }));
    expect([...read.files.keys()]).toEqual([KEY]);
  });

  it("rejects things that aren't store exports", () => {
    expect(() => readExportZip(strToU8("hello world"))).toThrow(ImportError);
    expect(() => readExportZip(zipSync({ "readme.txt": strToU8("hi") }))).toThrow(/manifest/);
    const bad = sampleData() as unknown as Record<string, unknown>;
    bad.products = [{ id: "x" }];
    expect(() => readExportZip(exportZip(bad))).toThrow(/store.json is invalid/);
  });

  it("rejects oversized files inside the zip", () => {
    const big = new Uint8Array(11 * 1024 * 1024);
    expect(() => readExportZip(exportZip(sampleData(), { [`kigali-shop-data/public/uploads/${S}/44444444-4444-4444-8444-444444444444.png`]: big }))).toThrow(/too large/);
  });

  it("refuses exports from a newer version", () => {
    const manifest = { ...makeManifest({ kind: "data", edition: null, provider: null, source: "platform", store: { name: "a", slug: "a" } }), configVersion: CONFIG_VERSION + 1 };
    const zip = buildZip({ "store-export/manifest.json": jsonBytes(manifest), "store-export/store.json": jsonBytes(sampleData()) });
    expect(() => readExportZip(zip)).toThrow(/newer version/);
  });
});

describe("admin seeder", () => {
  it("accepts a bcrypt hash and defaults to a forced password change", () => {
    const seed = adminSeedSchema.parse({ email: "a@b.rw", name: "Shop", passwordHash: "$2b$12$abcdefghijklmnopqrstuuJ0q3Z0lW8m5mQe9w1c3bS2b1Yy6a2a" });
    expect(seed.mustChangePassword).toBe(true);
  });
  it("refuses a plain-text password in the seeder", () => {
    expect(() => adminSeedSchema.parse({ email: "a@b.rw", name: "Shop", passwordHash: "hunter22" })).toThrow();
  });
});

describe("config migration", () => {
  it("leaves current configs unchanged", () => {
    const c = buildSiteConfig("general", "Shop", null);
    expect(migrateConfig(c)).toEqual(c);
    expect(migrateConfig(null)).toBeNull();
  });
});

describe("code kit", () => {
  it("leaves platform-only parts out and adds the setup script", async () => {
    const { files, editorOnly } = await collectKitFiles();
    const paths = Object.keys(files);
    expect(paths).toContain("scripts/setup-store.ts");
    expect(paths).toContain("app/s/[store]/page.tsx");
    expect(paths).toContain("prisma/schema.prisma");
    expect(paths).toContain("lib/storage/index.ts");
    expect(paths.some((p) => p.startsWith("app/admin/"))).toBe(false);
    expect(paths.some((p) => p.startsWith("app/onboarding/"))).toBe(false);
    expect(paths.some((p) => p.startsWith("node_modules/") || p.startsWith(".next/") || p.startsWith("tests/"))).toBe(false);
    expect(paths.some((p) => /(^|\/)\.env(?!\.example)/.test(p))).toBe(false);
    expect(editorOnly).toContain("components/editor/editor.tsx");
    expect(editorOnly.every((p) => p.startsWith("app/store-builder/") || p.startsWith("components/editor/"))).toBe(true);
  });

  it("ships a package.json with the platform's dependencies and the local runner", async () => {
    const files = await kitFiles({ edition: "editor", provider: "neon", store: { name: "T", slug: "t-shop" } });
    const pkg = JSON.parse(strFromU8(files["package.json"]));
    expect(pkg.dependencies.next).toBeTruthy();
    expect(pkg.dependencies["@prisma/client"]).toBeTruthy();
    expect(pkg.devDependencies.prisma).toBeTruthy();
    expect(pkg.devDependencies.tsx).toBeTruthy();
    expect(pkg.scripts.dev).toBe("tsx scripts/dev.ts");
    expect(files["scripts/dev.ts"]).toBeTruthy();
    expect(files["scripts/reset-admin.ts"]).toBeTruthy();
    expect(pkg.scripts["admin:reset"]).toContain("--reset-admin");
    expect(files["package-lock.json"]).toBeTruthy();
  });

  it("generates the edition flag and provider env", () => {
    expect(editionFile("site", "kigali-shop")).toContain('STORE_SLUG: string = "kigali-shop"');
    expect(editionFile("site", "kigali-shop")).toContain("STANDALONE: boolean = true");
    expect(envExample("neon")).toContain('STORAGE_DRIVER="database"');
    expect(envExample("supabase")).toContain("SUPABASE_SERVICE_ROLE_KEY");
  });
});
