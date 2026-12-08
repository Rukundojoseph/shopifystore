"use server";

import { ROOT_HOST } from "@/lib/urls";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertStorePermission } from "@/lib/tenants";
import { parseBusinessPhone, parseMomoPhone } from "@/lib/phone";
import { getStorePlan } from "@/lib/plans";
import { audit } from "@/lib/audit";
import type { FormState } from "@/components/ui/form-message";

export async function saveStoreDetailsAction(_: FormState, form: FormData): Promise<FormState> {
  const { store, user } = await assertStorePermission("store.settings");
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(80),
      businessName: z.string().trim().min(2).max(120),
      description: z.string().trim().max(500),
      phone: z.string().trim().max(30).optional(),
      email: z.string().trim().email(),
      location: z.string().trim().min(2).max(200),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const phone = parseBusinessPhone(parsed.data.phone);
  if (!phone.ok) return { error: phone.error };
  await db.store.update({ where: { id: store.id }, data: { ...parsed.data, phone: phone.value } });
  await audit({ action: "store.update", userId: user.id, storeId: store.id });
  revalidatePath("/dashboard", "layout");
  return { success: "Store details saved." };
}

export async function saveCommerceSettingsAction(_: FormState, form: FormData): Promise<FormState> {
  const { store, user } = await assertStorePermission("store.settings");
  const deliveryFee = Math.max(0, Math.round(Number(form.get("deliveryFee") || 0)));
  const freeRaw = String(form.get("freeDeliveryOver") ?? "").trim();
  const freeDeliveryOver = freeRaw === "" ? null : Math.max(0, Math.round(Number(freeRaw)));
  const acceptMomo = form.get("acceptMomo") === "on";
  const acceptCashOnDelivery = form.get("acceptCashOnDelivery") === "on";
  const payoutRaw = String(form.get("momoPayoutPhone") ?? "").trim();
  let momoPayoutPhone: string | null = null;
  if (payoutRaw || acceptMomo) {
    const p = parseMomoPhone(payoutRaw);
    if (!p.ok) return { error: "Please fix the highlighted field.", fieldErrors: { momoPayoutPhone: p.error } };
    momoPayoutPhone = p.value;
  }
  if (!Number.isFinite(deliveryFee) || (freeDeliveryOver !== null && !Number.isFinite(freeDeliveryOver))) return { error: "Enter amounts as whole RWF" };
  if (!acceptMomo && !acceptCashOnDelivery) return { error: "Enable at least one payment method so customers can order." };
  if (acceptMomo) {
    const { plan } = await getStorePlan(store.id);
    if (!plan?.allowMomo) {
      // Keep the payout number so MoMo is ready once the store upgrades.
      await db.storeSettings.upsert({ where: { storeId: store.id }, create: { storeId: store.id, momoPayoutPhone }, update: { momoPayoutPhone } });
      return { error: `MTN MoMo checkout is available on the Business plan and above. Your plan: ${plan?.name ?? "Starter"}. Your payout number was saved.` };
    }
  }
  await db.storeSettings.upsert({
    where: { storeId: store.id },
    create: { storeId: store.id, deliveryFee, freeDeliveryOver, acceptMomo, acceptCashOnDelivery, momoPayoutPhone },
    update: { deliveryFee, freeDeliveryOver, acceptMomo, acceptCashOnDelivery, momoPayoutPhone },
  });
  await audit({ action: "store.commerce_settings", userId: user.id, storeId: store.id, metadata: { deliveryFee, freeDeliveryOver, acceptMomo, acceptCashOnDelivery } });
  revalidatePath("/dashboard/settings");
  return { success: "Delivery and payment settings saved." };
}

const domainRe = /^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;

export async function addDomainAction(_: FormState, form: FormData): Promise<FormState> {
  const { store, user } = await assertStorePermission("store.settings");
  const domain = String(form.get("domain") ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  if (!domainRe.test(domain)) return { error: "Enter a domain like mystore.rw" };
  const root = ROOT_HOST;
  if (domain === root || domain.endsWith(`.${root}`)) return { error: "Use your own domain, not a platform subdomain." };
  const { plan } = await getStorePlan(store.id);
  if (!plan?.allowCustomDomain) return { error: "Custom domains are available on the Business plan and above." };
  if (await db.storeDomain.findUnique({ where: { domain } })) return { error: "This domain is already connected to a store." };
  await db.storeDomain.create({ data: { storeId: store.id, domain, type: "CUSTOM" } });
  await audit({ action: "domain.add", userId: user.id, storeId: store.id, metadata: { domain } });
  revalidatePath("/dashboard/settings");
  return { success: "Domain added. Point its DNS at the platform, then a platform admin will verify it." };
}

export async function removeDomainAction(form: FormData) {
  const { store, user } = await assertStorePermission("store.settings");
  const id = String(form.get("id"));
  const { count } = await db.storeDomain.deleteMany({ where: { id, storeId: store.id, type: "CUSTOM" } });
  if (count) await audit({ action: "domain.remove", userId: user.id, storeId: store.id, metadata: { id } });
  revalidatePath("/dashboard/settings");
}
