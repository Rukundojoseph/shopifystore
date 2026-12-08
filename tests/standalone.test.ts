import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/edition", () => ({ STANDALONE: true, EDITION: "site", STORE_SLUG: "kigali-shop" }));

describe("exported single-store mode", () => {
  it("serves the one store on every host", async () => {
    const { storeKeyFromHost, sharedCookieDomain } = await import("@/lib/tenants/host");
    for (const h of ["localhost:3000", "my-store.vercel.app", "shop.example.com", "127.0.0.1"]) expect(storeKeyFromHost(h)).toBe("kigali-shop");
    expect(sharedCookieDomain()).toBeUndefined();
  });
  it("links to the site root", async () => {
    const { storeUrl, STORE_SUBDOMAINS } = await import("@/lib/urls");
    expect(STORE_SUBDOMAINS).toBe(false);
    expect(storeUrl("kigali-shop", "/products")).toMatch(/^https?:\/\/[^/]+\/products$/);
  });
});
