import "server-only";
import { db } from "@/lib/db";
import { SECTION_MAP } from "@/lib/editor/sections";

// Where each uploaded file is used: products, categories, the website (draft
// and published layouts) and saved blocks/templates. Drives the "In use"
// badges and the delete warning on the Storage page.

export type MediaUsage = Map<string, string[]>;

function add(usage: MediaUsage, url: string, where: string) {
  const list = usage.get(url);
  if (!list) usage.set(url, [where]);
  else if (!list.includes(where)) list.push(where);
}

function sectionLabel(s: unknown): string | null {
  if (!s || typeof s !== "object") return null;
  const type = (s as { type?: unknown }).type;
  return typeof type === "string" ? (SECTION_MAP[type]?.label ?? type) : null;
}

/** Visits every string in a site config, with a readable location. */
function walkConfig(config: unknown, visit: (value: string, where: string) => void) {
  if (!config || typeof config !== "object") return;
  const c = config as Record<string, unknown>;
  const deep = (v: unknown, where: string) => {
    if (typeof v === "string") visit(v, where);
    else if (Array.isArray(v)) v.forEach((x) => deep(x, where));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => deep(x, where));
  };
  const sections = (list: unknown, page: string) => {
    if (!Array.isArray(list)) return deep(list, page);
    for (const s of list) deep(s, `${page} › ${sectionLabel(s) ?? "Section"}`);
  };
  if (c.header) deep(c.header, "Header");
  if (c.footer) deep(c.footer, "Footer");
  if (c.theme) deep(c.theme, "Theme");
  if (c.seo) deep(c.seo, "SEO settings");
  if (Array.isArray(c.pages)) {
    for (const p of c.pages as Record<string, unknown>[]) sections(p?.sections, `Page “${String(p?.name ?? "Untitled")}”`);
  }
  if (c.systemPages && typeof c.systemPages === "object") {
    for (const [kind, list] of Object.entries(c.systemPages as Record<string, unknown>)) sections(list, `Shop page “${kind}”`);
  }
}

export async function findMediaUsage(storeId: string, urls: string[]): Promise<MediaUsage> {
  const usage: MediaUsage = new Map();
  if (!urls.length) return usage;
  const known = new Set(urls);
  // Also match URLs embedded inside longer strings (e.g. CSS or rich text).
  const contains = (value: string) => (known.has(value) ? [value] : value.length > 20 ? urls.filter((u) => value.includes(u)) : []);

  const [store, products, categories, saved] = await Promise.all([
    db.store.findUnique({ where: { id: storeId }, select: { draftConfig: true, publishedConfig: true } }),
    db.product.findMany({ where: { storeId }, select: { name: true, images: true } }),
    db.category.findMany({ where: { storeId, imageUrl: { not: null } }, select: { name: true, imageUrl: true } }),
    db.savedTemplate.findMany({ where: { storeId }, select: { name: true, kind: true, data: true } }),
  ]);

  for (const p of products) for (const img of p.images) if (known.has(img)) add(usage, img, `Product “${p.name}”`);
  for (const c of categories) if (c.imageUrl && known.has(c.imageUrl)) add(usage, c.imageUrl, `Category “${c.name}”`);
  walkConfig(store?.draftConfig, (v, where) => contains(v).forEach((u) => add(usage, u, `Website: ${where}`)));
  walkConfig(store?.publishedConfig, (v, where) => contains(v).forEach((u) => add(usage, u, `Website: ${where}`)));
  const deep = (v: unknown, where: string) => {
    if (typeof v === "string") contains(v).forEach((u) => add(usage, u, where));
    else if (Array.isArray(v)) v.forEach((x) => deep(x, where));
    else if (v && typeof v === "object") Object.values(v).forEach((x) => deep(x, where));
  };
  for (const t of saved) deep(t.data, `Saved ${t.kind === "PAGE" ? "page" : "block"} “${t.name}”`);
  return usage;
}
