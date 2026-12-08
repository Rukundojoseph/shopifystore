import type { LayoutNode, ListItem, ResponsiveStyle, Section, SettingValue, Style } from "./schema";
import { SECTION_MAP } from "./sections";
import { createNode, productGridToCustom } from "./nodes";

// "Customise this section": turns a ready-made template section (hero,
// selling points, testimonials…) into a custom layout that looks the same but
// is made of ordinary elements, so the merchant can add, move, restyle and
// delete anything inside it. The editor commits it as one undoable step.

/** Store details some sections read at render time (contact info). */
export type StoreInfo = { phone?: string | null; email?: string | null; location?: string | null };

type Conv = (section: Section, store: StoreInfo) => LayoutNode[];

const ZERO = { t: 0, r: 0, b: 0, l: 0, u: "px" as const };
const box = (y: number, x: number) => ({ t: y, r: x, b: y, l: x, u: "px" as const });
/** Desktop / mobile vertical padding matching components/storefront/theme.ts PAD. */
const PAD: Record<string, [number, number]> = { none: [0, 0], sm: [24, 24], md: [56, 40], lg: [80, 56] };

const str = (s: Section, k: string) => {
  const v = s.settings[k] ?? SECTION_MAP[s.type]?.defaults[k];
  return typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
};
const bool = (s: Section, k: string) => (s.settings[k] ?? SECTION_MAP[s.type]?.defaults[k]) === true;
const list = (s: Section, k: string): ListItem[] => {
  const v: SettingValue | undefined = s.settings[k] ?? SECTION_MAP[s.type]?.defaults[k];
  return Array.isArray(v) ? v : [];
};
const hex = (v: string) => (/^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined);
const t = (v: unknown) => (v == null ? "" : String(v));

function alignStyle(a: string): Style {
  if (a === "left") return { align: "start", textAlign: "left" };
  if (a === "right") return { align: "end", textAlign: "right" };
  return { align: "center", textAlign: "center" };
}

/** The section's outer box: boxed content, its spacing and colours. */
function root(s: Section, children: LayoutNode[], extra: Style = {}, mobile: Style = {}, opts: { full?: boolean; pad?: string } = {}): LayoutNode {
  const [py, pyM] = PAD[opts.pad ?? str(s, "paddingY")] ?? PAD.md;
  const bg = hex(str(s, "backgroundColor"));
  const fg = hex(str(s, "textColor"));
  const style: ResponsiveStyle = {
    desktop: { direction: "column", gap: 32, padding: box(py, 16), ...(bg ? { bg } : {}), ...(fg ? { color: fg } : {}), ...extra },
    mobile: { padding: box(pyM, 16), ...mobile },
  };
  return createNode("container", { props: { contentWidth: opts.full ? "full" : "boxed" }, style, children });
}

const col = (children: LayoutNode[], desktop: Style = {}, mobile?: Style): LayoutNode =>
  createNode("container", { style: { desktop: { direction: "column", gap: 16, padding: ZERO, ...desktop }, ...(mobile ? { mobile } : {}) }, children });

/** A row that stacks into a column on phones. */
const row = (children: LayoutNode[], desktop: Style = {}, mobile: Style = {}): LayoutNode =>
  createNode("container", { style: { desktop: { direction: "row", gap: 24, align: "stretch", padding: ZERO, ...desktop }, mobile: { direction: "column", ...mobile } }, children });

const heading = (text: string, desktop: Style = {}, mobile: Style = { fontSize: 24 }, tag = "h2") =>
  createNode("heading", { props: { text, tag }, style: { desktop: { font: "heading", fontSize: 30, fontWeight: "600", lineHeight: 1.2, ...desktop }, mobile } });

const text = (value: string, desktop: Style = {}) => createNode("text", { props: { text: value }, style: { desktop: { lineHeight: 1.6, ...desktop } } });

const button = (label: string, link: string, variant = "solid", extra: LayoutNode["props"] = {}) =>
  createNode("button", { props: { text: label, link: link || "/products", variant, ...extra } });

const HERO_H: Record<string, { v: number; u: "px" | "vh" }> = { sm: { v: 280, u: "px" }, md: { v: 420, u: "px" }, lg: { v: 560, u: "px" }, full: { v: 88, u: "vh" } };

const CONVERTERS: Record<string, Conv> = {
  hero(s) {
    const image = str(s, "backgroundImage");
    const a = alignStyle(str(s, "align"));
    const fg = hex(str(s, "textColor"));
    const bg = hex(str(s, "backgroundColor"));
    const content = [
      heading(str(s, "heading"), { fontSize: 56, fontWeight: "700", lineHeight: 1.1, maxWidth: { v: 768, u: "px" } }, { fontSize: 36 }, "h1"),
      ...(str(s, "subheading") ? [text(str(s, "subheading"), { fontSize: 18, opacity: 90, maxWidth: { v: 576, u: "px" } })] : []),
      ...(str(s, "buttonText") ? [button(str(s, "buttonText"), str(s, "buttonLink"), image && str(s, "layout") !== "split" ? "light" : "solid")] : []),
    ];
    if (str(s, "layout") === "split") {
      const left = col(content, { gap: 20, grow: 1, justify: "center", ...a });
      const right = image
        ? createNode("image", { props: { src: image, alt: "", link: "", fit: "cover" }, style: { desktop: { grow: 1, radius: 12, height: { v: 380, u: "px" } }, mobile: { height: { v: 240, u: "px" } } } })
        : createNode("container", { style: { desktop: { grow: 1, bg: "#e4e4e7", radius: 12, minHeight: { v: 320, u: "px" }, padding: ZERO } } });
      return [root(s, [row([left, right], { gap: 32, align: "center" })], { bg: bg ?? "secondary", color: fg ?? "text", padding: box(64, 16) }, { padding: box(40, 16) })];
    }
    return [root(s, content, {
      gap: 20, justify: "center", ...a,
      minHeight: HERO_H[str(s, "height")] ?? HERO_H.lg,
      bg: bg ?? "#27272a", color: fg ?? "#ffffff", padding: box(64, 16),
      ...(image ? { bgImage: image, bgSize: "cover", bgPosition: "center", overlay: Math.min(90, Math.max(0, Number(str(s, "overlay")) || 0)) } : {}),
    }, { padding: box(48, 16) })];
  },

  features(s) {
    const icons = ["truck", "smartphone", "shield"];
    const items = list(s, "items").map((it, i) =>
      createNode("container", {
        style: { desktop: { direction: "row", align: "center", gap: 16, grow: 1, padding: ZERO } },
        children: [
          createNode("icon", { props: { icon: icons[i % icons.length], size: 20 }, style: { desktop: { color: "primary", bg: "secondary", radius: 8, padding: box(12, 12) } } }),
          col([text(t(it.title), { fontWeight: "600" }), text(t(it.text), { fontSize: 14, opacity: 70 })], { gap: 2 }),
        ],
      }),
    );
    return [root(s, [row(items, { gap: 24 })])];
  },

  text(s) {
    const a = alignStyle(str(s, "align"));
    return [root(s, [
      ...(str(s, "heading") ? [heading(str(s, "heading"))] : []),
      text(str(s, "body"), { fontSize: 16, lineHeight: 1.7, opacity: 80 }),
    ], { gap: 16, ...a, maxWidth: { v: 768, u: "px" } })];
  },

  image(s) {
    const full = bool(s, "fullWidth");
    const img = createNode("image", { props: { src: str(s, "image"), alt: str(s, "alt"), link: str(s, "link"), fit: "cover" }, style: { desktop: { radius: full ? 0 : 12, alignSelf: "stretch" } } });
    const cap = str(s, "caption") ? [text(str(s, "caption"), { fontSize: 14, opacity: 70, textAlign: "center" })] : [];
    return [root(s, [img, ...cap], { gap: 12, ...(full ? { padding: box(PAD[str(s, "paddingY")]?.[0] ?? 56, 0) } : {}) }, full ? { padding: box(PAD[str(s, "paddingY")]?.[1] ?? 40, 0) } : {}, { full })];
  },

  gallery(s) {
    const cols = Number(str(s, "columns")) || 3;
    const width = Math.floor(100 / cols) - 2;
    const images = list(s, "images").filter((it) => t(it.image)).map((it) => {
      const img = createNode("image", { props: { src: t(it.image), alt: t(it.caption), link: "", fit: "cover" }, style: { desktop: { radius: 12, height: { v: 260, u: "px" }, alignSelf: "stretch" }, mobile: { height: { v: 160, u: "px" } } } });
      return col(it.caption ? [img, text(t(it.caption), { fontSize: 14, opacity: 70 })] : [img], { gap: 8, width: { v: width, u: "%" }, grow: 1 }, { width: { v: 46, u: "%" } });
    });
    return [root(s, [
      ...(str(s, "heading") ? [heading(str(s, "heading"), { textAlign: "center" })] : []),
      createNode("container", { style: { desktop: { direction: "row", wrap: true, gap: 12, padding: ZERO }, mobile: { direction: "row" } }, children: images }),
    ])];
  },

  "promo-banner"(s) {
    const image = str(s, "image");
    const hasBg = !!hex(str(s, "backgroundColor"));
    const body = col([
      ...(str(s, "heading") ? [heading(str(s, "heading"))] : []),
      ...(str(s, "text") ? [text(str(s, "text"), { opacity: 80 })] : []),
      ...(str(s, "buttonText") ? [button(str(s, "buttonText"), str(s, "buttonLink"))] : []),
    ], { align: "start", justify: "center", grow: 1, padding: box(48, 48) }, { padding: box(32, 24) });
    const pic = image ? [createNode("image", { props: { src: image, alt: "", link: "", fit: "cover" }, style: { desktop: { grow: 1, minHeight: { v: 240, u: "px" }, alignSelf: "stretch" } } })] : [];
    const card = row([body, ...pic], { gap: 0, radius: 12, overflow: "hidden", ...(hasBg ? {} : { bg: "secondary" }) });
    return [root(s, [card])];
  },

  announcement(s) {
    const msg = createNode("heading", {
      props: { text: str(s, "text"), tag: "p", link: str(s, "link") },
      style: { desktop: { font: "body", fontSize: 14, fontWeight: "500", textAlign: "center" }, mobile: { fontSize: 12 } },
    });
    const bg = hex(str(s, "backgroundColor"));
    const fg = hex(str(s, "textColor"));
    return [root(s, [msg], { align: "center", gap: 0, padding: box(8, 16), bg: bg ?? "primary", color: fg ?? "#ffffff" }, { padding: box(8, 16) })];
  },

  button(s) {
    return [root(s, [button(str(s, "text"), str(s, "link"), str(s, "style") === "outline" ? "outline" : "solid")], { ...alignStyle(str(s, "align")) })];
  },

  spacer(s) {
    const h = Math.min(400, Math.max(0, Number(str(s, "height")) || 48));
    const bg = hex(str(s, "backgroundColor"));
    return [createNode("container", { props: { contentWidth: "full" }, style: { desktop: { padding: ZERO, height: { v: h, u: "px" }, ...(bg ? { bg } : {}) } } })];
  },

  testimonials(s) {
    const cards = list(s, "items").map((it) =>
      col([
        text(`“${t(it.quote)}”`, { fontSize: 16, lineHeight: 1.6 }),
        text(it.role ? `${t(it.author)} · ${t(it.role)}` : t(it.author), { fontSize: 14, fontWeight: "600" }),
      ], { grow: 1, padding: box(24, 24), radius: 12, borderWidth: 1, borderStyle: "solid", borderColor: "#e4e4e7" }),
    );
    return [root(s, [
      ...(str(s, "heading") ? [heading(str(s, "heading"), { textAlign: "center" })] : []),
      row(cards, { gap: 16 }),
    ])];
  },

  newsletter(s) {
    const hasBg = !!hex(str(s, "backgroundColor"));
    const form = createNode("form", {
      props: { formName: "Newsletter", successMessage: "Thank you — you are subscribed." },
      style: { desktop: { direction: "row", gap: 8, align: "end", alignSelf: "stretch" }, mobile: { direction: "column", align: "stretch" } },
      children: [
        createNode("input", { props: { label: "", name: "email", inputType: "email", placeholder: "you@example.com", required: true }, style: { desktop: { grow: 1 } } }),
        createNode("button", { props: { text: str(s, "buttonText") || "Subscribe", action: "submit", variant: "solid" } }),
      ],
    });
    return [root(s, [
      ...(str(s, "heading") ? [heading(str(s, "heading"))] : []),
      ...(str(s, "text") ? [text(str(s, "text"), { opacity: 80 })] : []),
      form,
    ], { gap: 16, align: "center", textAlign: "center", maxWidth: { v: 608, u: "px" }, ...(hasBg ? {} : { bg: "secondary" }) })];
  },

  contact(s, store) {
    const phone = store.phone?.trim() ?? "";
    const wa = phone.replace(/[^\d]/g, "");
    const left = col([
      ...(str(s, "heading") ? [heading(str(s, "heading"))] : []),
      ...(str(s, "text") ? [text(str(s, "text"), { opacity: 80 })] : []),
      ...(bool(s, "showWhatsApp") && wa
        ? [createNode("button", { props: { text: "Chat on WhatsApp", link: `https://wa.me/${wa}`, variant: "solid", iconLeft: "chat" }, style: { desktop: { bg: "#25D366", color: "#ffffff" } } })]
        : []),
    ], { grow: 1, align: "start" });
    const line = (icon: string, label: string, value: string, link = "") =>
      createNode("container", {
        style: { desktop: { direction: "row", align: "start", gap: 12, padding: ZERO } },
        children: [
          createNode("icon", { props: { icon, size: 20 }, style: { desktop: { color: "primary" } } }),
          col([
            text(label, { fontSize: 12, textTransform: "uppercase", letterSpacing: 1, opacity: 60 }),
            createNode("heading", { props: { text: value, tag: "p", link }, style: { desktop: { font: "body", fontSize: 16, fontWeight: "500" } } }),
          ], { gap: 2 }),
        ],
      });
    const rows: LayoutNode[] = [];
    if (bool(s, "showPhone") && phone) rows.push(line("phone", "Phone", phone, `tel:${phone.replace(/\s/g, "")}`));
    if (bool(s, "showEmail") && store.email) rows.push(line("mail", "Email", store.email, `mailto:${store.email}`));
    if (bool(s, "showLocation") && store.location) rows.push(line("map-pin", "Location", store.location));
    if (str(s, "hours")) rows.push(line("clock", "Opening hours", str(s, "hours")));
    return [root(s, [row([left, col(rows, { grow: 1 })], { gap: 40 })])];
  },
};

/** Section types that can be turned into a custom layout. */
export function canCustomise(type: string): boolean {
  return type === "product-grid" || type in CONVERTERS;
}

/** The custom-layout copy of `section`, or null if its type can't be converted. */
export function sectionToCustom(section: Section, id: string, store: StoreInfo = {}): Section | null {
  if (section.type === "product-grid") return productGridToCustom(section, id);
  const conv = CONVERTERS[section.type];
  if (!conv) return null;
  return {
    id,
    type: "custom",
    settings: {},
    nodes: conv(section, store),
    ...(section.style ? { style: section.style } : {}),
    ...(section.tw ? { tw: section.tw } : {}),
    ...(section.hidden ? { hidden: true } : {}),
  };
}

