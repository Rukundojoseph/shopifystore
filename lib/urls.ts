// Absolute URLs of the platform and of stores. Edge- and client-safe (used by
// middleware and client components), so only NEXT_PUBLIC_* env vars here.
//
// Platform URL, first match wins:
//   1. NEXT_PUBLIC_APP_URL                         (set this in production)
//   2. NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL   (Vercel: the production domain)
//   3. NEXT_PUBLIC_VERCEL_URL                      (Vercel: this deployment, e.g. previews)
//   4. http://localhost:3000                       (local development)
// A localhost value left over from a copied .env is ignored on Vercel.

import { STANDALONE } from "@/lib/edition";

const onVercel = !!process.env.NEXT_PUBLIC_VERCEL_ENV;
const usable = (v: string | undefined) => (v && !(onVercel && /localhost|127\.0\.0\.1/.test(v)) ? v.trim() : "");
const https = (host: string | undefined) => (host ? `https://${host.replace(/^https?:\/\//, "")}` : "");

export const APP_URL = (
  usable(process.env.NEXT_PUBLIC_APP_URL) ||
  https(process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL) ||
  https(process.env.NEXT_PUBLIC_VERCEL_URL) ||
  "http://localhost:3000"
).replace(/\/+$/, "");

/** Root domain stores get subdomains of ("example.rw", or "localhost:3000" in dev). */
export const ROOT_DOMAIN = (usable(process.env.NEXT_PUBLIC_ROOT_DOMAIN) || new URL(APP_URL).host).toLowerCase();
export const ROOT_HOST = ROOT_DOMAIN.split(":")[0];

/**
 * Whether stores are reachable on <slug>.<root domain>. Needs wildcard DNS,
 * which *.vercel.app domains don't have; there stores use /s/<slug> instead.
 * Set NEXT_PUBLIC_STORE_SUBDOMAINS=false to force path URLs on other domains.
 */
export const STORE_SUBDOMAINS = !STANDALONE && !ROOT_HOST.endsWith(".vercel.app") && process.env.NEXT_PUBLIC_STORE_SUBDOMAINS !== "false";

/** Absolute URL on the platform, e.g. appUrl("/reset-password?token=…"). */
export function appUrl(path = ""): string {
  return APP_URL + path;
}

/** Public URL of a store: its subdomain, or the platform's /s/<slug> path. */
export function storeUrl(slug: string, path = ""): string {
  if (STANDALONE) return `${APP_URL}${path}`; // an exported store lives at its own root
  if (!STORE_SUBDOMAINS) return `${APP_URL}/s/${slug}${path}`;
  const proto = APP_URL.startsWith("https") ? "https" : "http";
  return `${proto}://${slug}.${ROOT_DOMAIN}${path}`;
}

/** A store's owner dashboard: on its subdomain when available, otherwise the platform's. */
export function storeDashboardUrl(slug: string): string {
  return STORE_SUBDOMAINS ? storeUrl(slug, "/dashboard") : appUrl("/dashboard");
}

/** Same store served from the platform domain — works without wildcard DNS. */
export function storePathUrl(slug: string, path = ""): string {
  return `/s/${slug}${path}`;
}
