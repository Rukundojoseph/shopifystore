// The store export format, shared by the platform and exported stores.
// Pure code (no server-only imports) so it can be unit tested.
//
// Zip layout (an optional single root folder is allowed):
//   store-export/manifest.json   what this zip is
//   store-export/store.json      the store's content
//   public/uploads/<key>         the store's files
//   …app source…                 code exports only; never read on import

import { strToU8, strFromU8, unzipSync, zipSync, type Zippable } from "fflate";
import { z } from "zod";
import { CONFIG_VERSION } from "@/lib/editor/migrate";

export const EXPORT_FORMAT = "storehub-store";
export const EXPORT_FORMAT_VERSION = 1;

/** Largest zip accepted for import, and the most entries it may hold. */
export const MAX_IMPORT_ZIP_BYTES = 50 * 1024 * 1024;
export const MAX_IMPORT_ENTRIES = 1000;
/** Largest single file inside an import zip (and all files together). */
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_TOTAL_BYTES = 200 * 1024 * 1024;

const FILE_KEY_RE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|gif|pdf)$/;

export const manifestSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  formatVersion: z.number().int().min(1),
  configVersion: z.number().int().min(1),
  /** "data" = content only; "code" = a deployable app with the content. */
  kind: z.enum(["data", "code"]),
  edition: z.enum(["site", "editor"]).nullable(),
  provider: z.enum(["supabase", "neon"]).nullable(),
  source: z.enum(["platform", "standalone"]),
  exportedAt: z.string(),
  store: z.object({ name: z.string(), slug: z.string() }),
});
export type ExportManifest = z.infer<typeof manifestSchema>;

const str = (max: number) => z.string().max(max);
const optStr = (max: number) => z.string().max(max).nullable().optional().transform((v) => v ?? null);
const int = z.number().int();

export const storeDataSchema = z.object({
  store: z.object({
    name: str(80).min(1),
    businessName: str(120).min(1),
    slug: str(60).min(1),
    category: str(60),
    description: optStr(2000),
    phone: optStr(30),
    email: optStr(200),
    location: optStr(200),
    currency: str(8).default("RWF"),
    templateKey: optStr(60),
    published: z.boolean().default(false),
  }),
  settings: z
    .object({
      deliveryFee: int.min(0),
      freeDeliveryOver: int.min(0).nullable(),
      acceptMomo: z.boolean(),
      acceptCashOnDelivery: z.boolean(),
    })
    .nullable(),
  categories: z
    .array(z.object({ id: str(64), name: str(120).min(1), slug: str(120).min(1), imageUrl: optStr(2000), position: int }))
    .max(500),
  products: z
    .array(
      z.object({
        id: str(64),
        categoryId: optStr(64),
        name: str(200).min(1),
        slug: str(200).min(1),
        description: optStr(20_000),
        price: int.min(0),
        compareAtPrice: int.min(0).nullable().optional().transform((v) => v ?? null),
        currency: str(8).default("RWF"),
        sku: optStr(100),
        stockQuantity: int,
        trackInventory: z.boolean(),
        status: z.enum(["DRAFT", "ACTIVE"]),
        featured: z.boolean(),
        images: z.array(str(2000)).max(20),
        options: z.unknown().optional(),
        seoTitle: optStr(300),
        seoDescription: optStr(1000),
        variants: z
          .array(
            z.object({
              id: str(64),
              title: str(200),
              optionValues: z.unknown(),
              sku: optStr(100),
              price: int.min(0).nullable().optional().transform((v) => v ?? null),
              stockQuantity: int,
              position: int,
            }),
          )
          .max(200),
      }),
    )
    .max(5000),
  savedTemplates: z.array(z.object({ kind: z.enum(["BLOCK", "PAGE"]), name: str(120).min(1), data: z.unknown() })).max(200),
  draftConfig: z.unknown().nullable(),
  publishedConfig: z.unknown().nullable(),
  media: z
    .array(z.object({ key: z.string().regex(FILE_KEY_RE), kind: z.enum(["image", "document"]), filename: str(255), mimeType: str(100), size: int.min(0) }))
    .max(MAX_IMPORT_ENTRIES),
});
export type StoreData = z.infer<typeof storeDataSchema>;
export type StoreDataInput = z.input<typeof storeDataSchema>;

/**
 * store-export/admin.json in code exports: the owner account the exported
 * site creates on first setup. Only a bcrypt hash is stored — the password is
 * shown once in the export dialog and must be changed on first sign-in.
 */
export const adminSeedSchema = z.object({
  email: z.string().email().max(200),
  name: z.string().min(1).max(120),
  passwordHash: z.string().regex(/^\$2[aby]\$\d{2}\$/, "not a bcrypt hash"),
  mustChangePassword: z.boolean().default(true),
});
export type AdminSeed = z.infer<typeof adminSeedSchema>;

// ─── Deep rewriting ─────────────────────────────────────────────────────────

/** Returns a copy of `value` with every string passed through `fn`. */
export function mapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = mapStrings(v, fn);
    return out as T;
  }
  return value;
}

/** Every string inside `value`. */
export function collectStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectStrings(v, out));
  return out;
}

/** Supabase public media URLs and /uploads paths → the portable "/uploads/<key>". */
const SUPABASE_MEDIA_RE = /https?:\/\/[^\s"'()<>]+?\/storage\/v1\/object\/public\/media\/([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|gif|pdf))/g;
export const portableUrls = (s: string) => (s.includes("/storage/v1/object/public/media/") ? s.replace(SUPABASE_MEDIA_RE, "/uploads/$1") : s);

const UPLOAD_KEY_RE = /\/uploads\/([0-9a-f-]{36}\/[0-9a-f-]{36}\.(?:jpg|png|webp|gif|pdf))/g;

/** The file keys a value refers to through "/uploads/<key>" URLs. */
export function referencedKeys(value: unknown): Set<string> {
  const keys = new Set<string>();
  for (const s of collectStrings(value)) for (const m of s.matchAll(UPLOAD_KEY_RE)) keys.add(m[1]);
  return keys;
}

/** Replaces "/uploads/<old key>" with the URL each file got after re-upload. */
export function replaceUploadUrls<T>(value: T, urls: Map<string, string>): T {
  if (!urls.size) return value;
  return mapStrings(value, (s) => (s.includes("/uploads/") ? s.replace(UPLOAD_KEY_RE, (whole, key: string) => urls.get(key) ?? whole) : s));
}

/** Points workflow "add to cart" actions at the new product ids. */
export function remapProductIds<T>(value: T, ids: Map<string, string>): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(o)) out[k] = walk(x);
      if (o.type === "addToCart" && typeof o.productId === "string" && ids.has(o.productId)) out.productId = ids.get(o.productId);
      return out;
    }
    return v;
  };
  return walk(value) as T;
}

// ─── Zip ────────────────────────────────────────────────────────────────────

export type ZipFiles = Record<string, Uint8Array>;

/** Images and PDFs are already compressed; text is deflated. */
export function buildZip(files: ZipFiles): Uint8Array {
  const z: Zippable = {};
  for (const [name, data] of Object.entries(files)) z[name] = [data, { level: /\.(webp|jpg|png|gif|pdf|zip)$/.test(name) ? 0 : 6 }];
  return zipSync(z);
}

export const jsonBytes = (v: unknown) => strToU8(JSON.stringify(v, null, 2));

export type ReadExport = { manifest: ExportManifest; data: StoreData; files: Map<string, Uint8Array> };

export class ImportError extends Error {}

/**
 * Reads an export zip safely: only the two JSON files and public/uploads/<key>
 * entries are ever decompressed; code and anything else is ignored, so nothing
 * from the zip is executed or written to arbitrary paths.
 */
export function readExportZip(buf: Uint8Array): ReadExport {
  if (buf.length > MAX_IMPORT_ZIP_BYTES) throw new ImportError(`The zip is larger than ${MAX_IMPORT_ZIP_BYTES / 1024 / 1024} MB`);
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new ImportError("This isn't a zip file");

  let entries = 0;
  let total = 0;
  let root: string | null = null;
  const wanted = (name: string) => {
    const i = name.indexOf("store-export/manifest.json");
    if (i >= 0 && name.endsWith("store-export/manifest.json")) root = name.slice(0, i);
    return true;
  };
  // First pass: names only (filter returning false skips decompression).
  const names: string[] = [];
  try {
    unzipSync(buf, {
      filter: (f) => {
        entries += 1;
        if (entries > MAX_IMPORT_ENTRIES * 20) throw new ImportError("The zip holds too many files");
        names.push(f.name);
        wanted(f.name);
        return false;
      },
    });
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError("The zip file is damaged or unreadable");
  }
  if (root === null) throw new ImportError("This zip isn't a store export (store-export/manifest.json is missing)");
  const prefix: string = root;
  if (prefix.includes("..") || prefix.startsWith("/") || prefix.split("/").length > 2) throw new ImportError("Unexpected folder layout in the zip");

  const keyOf = (name: string): string | null => {
    if (!name.startsWith(`${prefix}public/uploads/`)) return null;
    const key = name.slice(`${prefix}public/uploads/`.length);
    return FILE_KEY_RE.test(key) ? key : null;
  };
  let fileCount = 0;
  let out: Record<string, Uint8Array>;
  try {
    out = unzipSync(buf, {
      filter: (f) => {
        const json = f.name === `${prefix}store-export/manifest.json` || f.name === `${prefix}store-export/store.json`;
        const key = keyOf(f.name);
        if (!json && !key) return false;
        if (key && ++fileCount > MAX_IMPORT_ENTRIES) throw new ImportError("The zip holds too many files");
        const limit = json ? 5 * 1024 * 1024 : MAX_IMPORT_FILE_BYTES;
        if (f.originalSize > limit) throw new ImportError(`${f.name.slice(prefix.length)} is too large`);
        total += f.originalSize;
        if (total > MAX_IMPORT_TOTAL_BYTES) throw new ImportError("The files in the zip are too large in total");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ImportError) throw e;
    throw new ImportError("The zip file is damaged or unreadable");
  }

  const parse = (name: string): unknown => {
    const raw = out[`${prefix}store-export/${name}`];
    if (!raw) throw new ImportError(`store-export/${name} is missing`);
    try {
      return JSON.parse(strFromU8(raw));
    } catch {
      throw new ImportError(`store-export/${name} isn't valid JSON`);
    }
  };
  const m = manifestSchema.safeParse(parse("manifest.json"));
  if (!m.success) throw new ImportError("This zip isn't a store export this platform understands");
  if (m.data.formatVersion > EXPORT_FORMAT_VERSION || m.data.configVersion > CONFIG_VERSION) {
    throw new ImportError("This export was made by a newer version. Update the platform and try again.");
  }
  const d = storeDataSchema.safeParse(parse("store.json"));
  if (!d.success) {
    const i = d.error.issues[0];
    throw new ImportError(`store.json is invalid: ${i?.path.join(".")} ${i?.message}`);
  }

  const files = new Map<string, Uint8Array>();
  for (const [name, data] of Object.entries(out)) {
    const key = keyOf(name);
    if (key) files.set(key, data);
  }
  return { manifest: m.data, data: d.data, files };
}

export function makeManifest(p: Omit<ExportManifest, "format" | "formatVersion" | "configVersion" | "exportedAt">): ExportManifest {
  return { format: EXPORT_FORMAT, formatVersion: EXPORT_FORMAT_VERSION, configVersion: CONFIG_VERSION, exportedAt: new Date().toISOString(), ...p };
}
