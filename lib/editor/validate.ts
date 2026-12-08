import { siteConfigSchema, type SiteConfig } from "@/lib/editor/schema";
import { SECTION_MAP } from "@/lib/editor/sections";
import { migrateConfig } from "@/lib/editor/migrate";

/** Pages a store can't use as its own page addresses. */
export const RESERVED_PAGE_SLUGS = ["/products", "/collections", "/cart", "/checkout", "/orders", "/sitemap.xml", "/robots.txt", "/dashboard", "/store-builder", "/login", "/forgot-password", "/reset-password", "/change-password"];

/**
 * Full check of a website design: the schema plus the rules the editor relies
 * on. Used when saving/publishing in the editor and when importing a store.
 */
export function validateSiteConfig(raw: unknown): { config?: SiteConfig; error?: string } {
  const parsed = siteConfigSchema.safeParse(migrateConfig(raw));
  if (!parsed.success) return { error: `Invalid design: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` };
  const c = parsed.data;
  if (c.header.type !== "header" || c.footer.type !== "footer") return { error: "Invalid header/footer" };
  if (!c.pages.some((p) => p.slug === "/")) return { error: "A home page is required" };
  const slugs = new Set<string>();
  for (const p of c.pages) {
    if (slugs.has(p.slug)) return { error: `Two pages use the address ${p.slug}` };
    if (RESERVED_PAGE_SLUGS.includes(p.slug)) return { error: `${p.slug} is reserved` };
    slugs.add(p.slug);
    for (const s of p.sections) if (!SECTION_MAP[s.type] || SECTION_MAP[s.type].global || SECTION_MAP[s.type].system) return { error: `Unknown section type ${s.type}` };
  }
  // Built-in shop pages: exactly one main block of their own kind, plus ordinary sections.
  for (const [kind, sections] of Object.entries(c.systemPages ?? {})) {
    if (!sections) continue;
    const main = `${kind}-main`;
    if (sections.filter((s) => s.type === main).length !== 1) return { error: `The ${kind} page must keep its main content block` };
    for (const s of sections) {
      const def = SECTION_MAP[s.type];
      if (!def || def.global || (def.system && s.type !== main)) return { error: `Unknown section type ${s.type}` };
    }
  }
  const ids = new Set<string>();
  for (const w of c.workflows ?? []) {
    if (ids.has(w.id)) return { error: "Two workflows share an id" };
    ids.add(w.id);
  }
  return { config: c };
}
