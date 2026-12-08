import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/lib/db";
import { readSessionUserId, requireUser, type CurrentUser } from "@/lib/auth/session";
import { can, type Permission } from "./permissions";
import { storeKeyFromHost } from "./host";
import { resolveStore } from "./resolve";

export const ACTIVE_STORE_COOKIE = "sh_store";

/** Every store the user belongs to, with their role. */
export const getMemberships = cache(async (userId: string) =>
  db.storeMember.findMany({
    where: { userId },
    include: { store: { select: { id: true, name: true, slug: true, status: true } } },
    orderBy: { createdAt: "asc" },
  }),
);

/**
 * Resolves the store the dashboard is working on and asserts the user may
 * perform `permission` on it. All tenant data access in the dashboard must be
 * scoped with the returned `store.id` — never with an id taken from the client.
 */
/**
 * The store whose own domain (<slug>.<root domain> or a verified custom
 * domain) this request arrived on, or null on the platform domain.
 */
export const getHostStore = cache(async () => {
  const key = storeKeyFromHost((await headers()).get("host"));
  if (!key) return null;
  return (await resolveStore(key)) ?? notFound();
});

export const requireStore = cache(async (permission?: Permission) => {
  // One round trip instead of four: the user, their memberships, the host's
  // store and the store the switcher cookie points at are fetched together.
  // The session token is verified first (no database), and membership is
  // still checked before any store is used.
  const uid = await readSessionUserId();
  if (!uid) redirect("/login");
  const preferred = (await cookies()).get(ACTIVE_STORE_COOKIE)?.value;
  const hostKey = storeKeyFromHost((await headers()).get("host"));
  const storePromise = !hostKey && preferred && /^[0-9a-f-]{36}$/.test(preferred)
    ? db.store.findUnique({ where: { id: preferred }, include: { settings: true } }).catch(() => null)
    : Promise.resolve(null);
  const [user, memberships, hostStore] = await Promise.all([requireUser(), getMemberships(uid), getHostStore()]);
  let membership;
  if (hostStore) {
    // On a store's own domain the dashboard is locked to that store; the
    // store-switcher cookie is ignored. Non-members get a 404, not a hint.
    membership = memberships.find((m) => m.storeId === hostStore.id);
    if (!membership) notFound();
  } else {
    if (memberships.length === 0) redirect("/onboarding");
    membership = memberships.find((m) => m.storeId === preferred) ?? memberships[0];
  }

  // Usually already loaded in the batch above.
  const prefetched = hostStore ?? (await storePromise);
  const store = prefetched?.id === membership.storeId
    ? prefetched
    : await db.store.findUniqueOrThrow({ where: { id: membership.storeId }, include: { settings: true } });
  if (store.status === "SUSPENDED" && user.role !== "PLATFORM_ADMIN") redirect("/suspended");
  if (permission && !can(membership.role, permission)) redirect("/dashboard?denied=1");

  return { user, store, role: membership.role, memberships, onStoreDomain: !!hostStore };
});

export type StoreContext = Awaited<ReturnType<typeof requireStore>>;

/** For server actions: same as requireStore but throws instead of redirecting on permission failure. */
export async function assertStorePermission(permission: Permission): Promise<StoreContext> {
  const ctx = await requireStore();
  if (!can(ctx.role, permission)) throw new Error("You do not have permission to do that.");
  return ctx;
}

export type { CurrentUser };
