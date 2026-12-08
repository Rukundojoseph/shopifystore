"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Banknote, Check, Loader2, Smartphone } from "lucide-react";
import { Button, Card, Field, Input, Select, Textarea, cn } from "@/components/ui";
import { SubmitButton } from "@/components/ui/submit-button";
import { FormMessage } from "@/components/ui/form-message";
import { BUSINESS_CATEGORIES } from "@/lib/categories";
import { slugify } from "@/lib/slug";
import { isMtnNumber, normalizeRwandaPhone } from "@/lib/phone";
import { checkSlugAction, createStoreAction } from "./actions";

import { APP_URL, ROOT_HOST, STORE_SUBDOMAINS } from "@/lib/urls";

const STEPS = ["Business", "Contact", "Payments", "Store address"];
const LAST = STEPS.length - 1;

export function OnboardingWizard({ defaultEmail, momoOnStarter }: { defaultEmail: string; momoOnStarter: boolean }) {
  const [state, action] = useActionState(createStoreAction, undefined);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugStatus, setSlugStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const [phone, setPhone] = useState("");
  const [payments, setPayments] = useState<"momo" | "cod" | null>(null);
  const [momoPhone, setMomoPhone] = useState("");
  const [momoTouched, setMomoTouched] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const fe = state?.fieldErrors ?? {};

  useEffect(() => {
    if (!slugTouched) setSlug(slugify(name));
  }, [name, slugTouched]);

  // Suggest the business phone as the MoMo number when it's an MTN mobile.
  useEffect(() => {
    if (momoTouched) return;
    const msisdn = normalizeRwandaPhone(phone);
    setMomoPhone(msisdn && isMtnNumber(msisdn) ? phone : "");
  }, [phone, momoTouched]);

  useEffect(() => {
    if (!slug) return setSlugStatus(null);
    setChecking(true);
    const t = setTimeout(async () => {
      setSlugStatus(await checkSlugAction(slug));
      setChecking(false);
    }, 400);
    return () => clearTimeout(t);
  }, [slug]);

  // Jump back to the step containing the first server-side error.
  useEffect(() => {
    if (!state?.fieldErrors) return;
    const keys = Object.keys(state.fieldErrors);
    if (keys.some((k) => ["businessName", "name", "category", "description"].includes(k))) setStep(0);
    else if (keys.some((k) => ["phone", "email", "location"].includes(k))) setStep(1);
    else if (keys.some((k) => ["payments", "momoPhone"].includes(k))) setStep(2);
    else setStep(LAST);
  }, [state]);

  function next() {
    const form = formRef.current!;
    const fields = form.querySelectorAll<HTMLInputElement>(`[data-step="${step}"] [required]`);
    for (const f of fields) if (!f.reportValidity()) return;
    if (step === 2 && payments === "momo") {
      const msisdn = normalizeRwandaPhone(momoPhone);
      const input = form.querySelector<HTMLInputElement>('input[name="momoPhone"]');
      const msg = !msisdn ? "Enter a Rwandan mobile number, e.g. 078 123 4567" : !isMtnNumber(msisdn) ? "MoMo payouts need an MTN number (078 or 079)" : "";
      input?.setCustomValidity(msg);
      if (msg) return void input?.reportValidity();
    }
    setStep((s) => s + 1);
  }

  return (
    <form ref={formRef} action={action} className="mt-8">
      <ol className="mb-6 flex items-center gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 items-center gap-2">
            <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold", i < step ? "bg-brand-600 text-white" : i === step ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-500")}>
              {i < step ? <Check className="h-4 w-4" /> : i + 1}
            </span>
            <span className={cn("hidden text-sm sm:inline", i === step ? "font-medium" : "text-zinc-500")}>{s}</span>
            {i < STEPS.length - 1 && <span className="h-px flex-1 bg-zinc-200" />}
          </li>
        ))}
      </ol>

      <Card className="p-6">
        <div className="mb-4"><FormMessage state={state} /></div>

        <div data-step="0" className={cn("flex flex-col gap-4", step !== 0 && "hidden")}>
          <Field label="Business name" hint="Your registered or trading name" error={fe.businessName}><Input name="businessName" required placeholder="e.g. Kigali Fashion Ltd" /></Field>
          <Field label="Store name" hint="Shown to customers on your website" error={fe.name}><Input name="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Kigali Fashion" /></Field>
          <Field label="What do you sell?" error={fe.category}>
            <Select name="category" required defaultValue="">
              <option value="" disabled>Choose a category</option>
              {BUSINESS_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Short description" hint="Optional — used for your homepage and search engines" error={fe.description}><Textarea name="description" rows={3} maxLength={500} /></Field>
        </div>

        <div data-step="1" className={cn("flex flex-col gap-4", step !== 1 && "hidden")}>
          <Field label="Business phone (optional)" hint="Rwandan mobile or landline, e.g. 078 123 4567" error={fe.phone}><Input name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="078 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Business email" error={fe.email}><Input name="email" type="email" required defaultValue={defaultEmail} /></Field>
          <Field label="Location" hint="District / neighbourhood" error={fe.location}><Input name="location" required placeholder="e.g. Kimironko, Gasabo, Kigali" /></Field>
          <Field label="Currency" hint="More currencies will be available when international selling launches">
            <Select name="currency" defaultValue="RWF"><option value="RWF">Rwandan franc (RWF)</option></Select>
          </Field>
        </div>

        <div data-step="2" className={cn("flex flex-col gap-4", step !== 2 && "hidden")}>
          <div>
            <p className="text-sm font-medium">How will customers pay?</p>
            <p className="text-sm text-zinc-500">You can change this any time in Settings.</p>
          </div>
          <div role="radiogroup" aria-label="Payment methods" className="grid gap-3">
            <label className={cn("flex cursor-pointer gap-3 rounded-xl border p-4 transition", payments === "momo" ? "border-brand-600 bg-brand-50/60 ring-1 ring-brand-600" : "border-zinc-200 hover:border-zinc-300")}>
              <input type="radio" name="payments" value="momo" required checked={payments === "momo"} onChange={() => setPayments("momo")} className="mt-1 accent-brand-600" />
              <span className="flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4 text-brand-700" /> MTN MoMo + pay on delivery
                  {!momoOnStarter && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Activates on the Business plan — we&apos;ll save your choice</span>}
                </span>
                <span className="mt-1 block text-sm text-zinc-500">Customers approve the payment on their phone. Orders are marked paid only after MTN confirms.</span>
              </span>
            </label>
            {payments === "momo" && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <Field label="MTN MoMo number for payouts" hint="The MTN number (078 / 079) that should receive your sales" error={fe.momoPhone}>
                  <Input name="momoPhone" type="tel" inputMode="tel" required maxLength={30} placeholder="078 123 4567" value={momoPhone} onChange={(e) => { e.target.setCustomValidity(""); setMomoTouched(true); setMomoPhone(e.target.value); }} />
                </Field>
              </div>
            )}
            <label className={cn("flex cursor-pointer gap-3 rounded-xl border p-4 transition", payments === "cod" ? "border-brand-600 bg-brand-50/60 ring-1 ring-brand-600" : "border-zinc-200 hover:border-zinc-300")}>
              <input type="radio" name="payments" value="cod" required checked={payments === "cod"} onChange={() => setPayments("cod")} className="mt-1 accent-brand-600" />
              <span className="flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold"><Banknote className="h-4 w-4 text-zinc-600" /> Pay on delivery only</span>
                <span className="mt-1 block text-sm text-zinc-500">Customers pay cash or MoMo to your rider when the order arrives. You can add MoMo checkout later.</span>
              </span>
            </label>
          </div>
          {fe.payments && <p className="text-sm text-red-600">{fe.payments}</p>}
        </div>

        <div data-step="3" className={cn("flex flex-col gap-4", step !== 3 && "hidden")}>
          <Field label="Store address" error={fe.slug ?? (slugStatus && !slugStatus.ok ? slugStatus.message : null)} hint={slugStatus?.ok ? <span className="text-green-700">✓ {slugStatus.message}</span> : "You can connect your own domain later"}>
            <div className="flex items-center rounded-lg border border-zinc-300 bg-white shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20">
              {!STORE_SUBDOMAINS && <span className="pl-3 text-sm text-zinc-500">{new URL(APP_URL).host}/s/</span>}
              <input
                name="slug"
                required
                value={slug}
                onChange={(e) => { setSlugTouched(true); setSlug(slugify(e.target.value)); }}
                className="h-10 min-w-0 flex-1 rounded-l-lg bg-transparent px-3 text-sm outline-none"
              />
              <span className="flex items-center gap-2 pr-3 text-sm text-zinc-500">{checking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{STORE_SUBDOMAINS ? `.${ROOT_HOST}` : ""}</span>
            </div>
          </Field>
          <p className="text-sm text-zinc-500">Next you&apos;ll pick a design template. Your store stays private until you publish it.</p>
        </div>

        <div className="mt-6 flex justify-between">
          <Button type="button" variant="ghost" onClick={() => setStep((s) => s - 1)} className={step === 0 ? "invisible" : ""}>Back</Button>
          {step < LAST ? (
            <Button type="button" onClick={next}>Continue</Button>
          ) : (
            <SubmitButton disabled={!slugStatus?.ok} pendingText="Creating store…">Create my store</SubmitButton>
          )}
        </div>
      </Card>
    </form>
  );
}
