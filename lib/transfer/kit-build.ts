// Builds the code kit: the repo's source minus platform-only parts, as one
// zip (.export-kit/kit.zip). Run at build time (scripts/build-export-kit.ts)
// so the export route can ship it without reading the source tree at runtime.
// Node-only; no "server-only" import so the build script can use it.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { strToU8, zipSync, type Zippable } from "fflate";
import { EDITOR_ONLY, EXCLUDE, INCLUDE, OVERLAY_DIR } from "@/export-kit/manifest";

export const KIT_DIR = ".export-kit";
export const KIT_FILE = "kit.zip";
/** Inside the kit: JSON list of the paths only the "editor" edition gets. */
export const KIT_EDITOR_LIST = "__editor-only.json";

const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".vercel", KIT_DIR]);
/** Skipped only at the repo root (e.g. ./storage holds local uploads, but lib/storage is code). */
const SKIP_ROOT = new Set(["storage", "public/uploads"]);
const under = (p: string, list: string[]) => list.some((x) => (x.endsWith("/") ? p.startsWith(x) : p === x));

async function walk(root: string, rel: string, out: string[]) {
  const abs = path.join(root, rel);
  let entries;
  try {
    entries = await readdir(abs, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name) && !SKIP_ROOT.has(r)) await walk(root, r, out);
    } else if (e.isFile() && e.name !== ".DS_Store" && !/^\.env(?!\.example$)/.test(e.name)) {
      out.push(r);
    }
  }
}

export async function collectKitFiles(root = process.cwd()): Promise<{ files: Record<string, Uint8Array>; editorOnly: string[] }> {
  const files: Record<string, Uint8Array> = {};
  for (const inc of INCLUDE) {
    const list: string[] = [];
    if (inc.endsWith("/")) await walk(root, inc.slice(0, -1), list);
    else list.push(inc);
    for (const rel of list) {
      if (under(rel, EXCLUDE)) continue;
      try {
        files[rel] = new Uint8Array(await readFile(path.join(root, rel)));
      } catch {
        // optional file missing (e.g. no public/ folder)
      }
    }
  }
  const overlay: string[] = [];
  await walk(root, OVERLAY_DIR, overlay);
  for (const rel of overlay) files[rel.slice(OVERLAY_DIR.length + 1)] = new Uint8Array(await readFile(path.join(root, rel)));
  const editorOnly = Object.keys(files).filter((p) => under(p, EDITOR_ONLY));
  return { files, editorOnly };
}

export async function buildKitZip(root = process.cwd()): Promise<Uint8Array> {
  const { files, editorOnly } = await collectKitFiles(root);
  const z: Zippable = {};
  for (const [p, data] of Object.entries(files)) z[p] = [data, { level: 6 }];
  z[KIT_EDITOR_LIST] = strToU8(JSON.stringify(editorOnly));
  return zipSync(z);
}

export async function writeKit(root = process.cwd()): Promise<{ path: string; bytes: number }> {
  const zip = await buildKitZip(root);
  const dir = path.join(root, KIT_DIR);
  await mkdir(dir, { recursive: true });
  const out = path.join(dir, KIT_FILE);
  await writeFile(out, zip);
  return { path: out, bytes: zip.length };
}
