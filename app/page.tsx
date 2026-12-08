import Link from "next/link";
import type { CSSProperties } from "react";
import {
  ArrowRight, Boxes, Check, ChevronDown, Code2, Globe, LayoutTemplate, MousePointerClick, PackageCheck,
  ShieldCheck, Smartphone, Truck, Wallet,
} from "lucide-react";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import { formatMoney } from "@/lib/money";
import { LinkButton, cn } from "@/components/ui";
import { MarketingHeader } from "@/components/marketing/header";
import { MarketingFooter } from "@/components/marketing/footer";
import { HeroMock } from "@/components/marketing/hero-mock";
import { Reveal } from "@/components/marketing/reveal";

const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

const FACTS = [
  { icon: Wallet, label: "Prices in RWF" },
  { icon: Smartphone, label: "MTN MoMo checkout" },
  { icon: Truck, label: "Pay on delivery" },
  { icon: Globe, label: "Your own .rw domain" },
];

const FEATURES = [
  { icon: MousePointerClick, title: "Visual editor", text: "Click any text to change it, drag sections into place, and preview on phone, tablet and desktop." },
  { icon: LayoutTemplate, title: "Templates that fit", text: "Start from designs made for fashion, electronics, beauty, groceries, furniture and more." },
  { icon: Boxes, title: "Products & stock", text: "Sizes, colours and variants, with stock that updates itself as orders come in." },
  { icon: Smartphone, title: "MoMo checkout", text: "Customers approve the payment on their phone. No card needed, no app to install." },
  { icon: PackageCheck, title: "Orders in one place", text: "Track every order from payment to delivery, and update customers as it moves." },
  { icon: Code2, title: "Yours to take", text: "Export your store as a complete website you can host anywhere — and bring it back any time." },
];

const STEPS = [
  { title: "Create your store", text: "Tell us about your business and choose how you'll get paid. It takes about two minutes." },
  { title: "Make it yours", text: "Pick a template, add your logo, photos and products. Everything is editable without code." },
  { title: "Start selling", text: "Publish and share your link. Orders and payments arrive in your dashboard." },
];

const FAQ = [
  { q: "Do I need a website or any technical skills?", a: "No. You pick a template, then change text, photos, colours and products in a visual editor. If you can use WhatsApp, you can build your store." },
  { q: "How do MTN MoMo payments work?", a: "At checkout your customer enters their MTN number and approves the payment on their phone. The order is only marked as paid once MTN confirms it, so there's no guesswork. MoMo checkout is included from the Business plan." },
  { q: "Can customers pay on delivery?", a: "Yes. You can accept pay on delivery on every plan — customers pay your rider in cash or MoMo, and you mark the order as collected." },
  { q: "Can I use my own domain?", a: "Every store gets a free address straight away. On paid plans you can connect your own domain, such as yourshop.rw." },
  { q: "What if I want to leave?", a: "Your store is yours. Export it as a complete website (with or without the editor) and host it wherever you like, or download its content as a backup." },
  { q: "Is there a contract?", a: "No. Start on the free plan and upgrade or downgrade month to month." },
];

export default async function Home() {
  const [user, plans] = await Promise.all([getCurrentUser(), db.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { position: "asc" } })]);
  const start = user ? "/dashboard" : "/register";

  return (
    <div className="bg-white text-zinc-900">
      <MarketingHeader signedIn={!!user} />

      {/* Hero */}
      <section className="relative -mt-16 overflow-hidden pt-16">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_70%_-10%,rgba(16,163,108,0.10),transparent),radial-gradient(40rem_24rem_at_0%_10%,rgba(250,210,1,0.08),transparent)]" />
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-20">
          <div className="sh-hero">
            <p className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-medium text-zinc-600 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-500" /> Built for businesses in Rwanda
            </p>
            <h1 className="mt-6 text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
              Your shop, online.<br /><span className="text-brand-600">Ready this afternoon.</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-zinc-600">
              Build a professional online store without code. Sell in RWF, get paid with MTN Mobile Money, and manage every order from your phone.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <LinkButton href={start} size="lg" className="sh-lift">Create your free store <ArrowRight className="h-4 w-4" /></LinkButton>
              <LinkButton href="/s/kigalifashion" size="lg" variant="outline" className="sh-lift">See a demo store</LinkButton>
            </div>
            <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-zinc-500">
              {["Free plan", "No card needed", "Cancel any time"].map((t) => <span key={t} className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-brand-600" />{t}</span>)}
            </p>
          </div>
          <div className="sh-hero" style={delay(150)}>
            <HeroMock />
          </div>
        </div>
      </section>

      {/* Facts strip */}
      <section className="border-y border-zinc-100 bg-zinc-50/60">
        <Reveal as="ul" className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 sm:px-6 md:grid-cols-4">
          {FACTS.map((f, i) => (
            <li key={f.label} className="flex items-center justify-center gap-2.5 text-sm font-medium text-zinc-700" style={delay(i * 70)}>
              <f.icon className="h-4 w-4 text-brand-600" /> {f.label}
            </li>
          ))}
        </Reveal>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20 py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-brand-700">Everything you need</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">One place to build, sell and get paid</h2>
            <p className="mt-4 text-zinc-600">No plugins to install and nothing to stitch together. Your website, products, checkout and orders work together from day one.</p>
          </Reveal>
          <Reveal className="mt-14 grid gap-px overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-200 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <div key={f.title} className="group bg-white p-7 transition-colors hover:bg-zinc-50/80" style={delay(i * 60)}>
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100 transition-transform duration-300 group-hover:-translate-y-0.5">
                  <f.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{f.text}</p>
              </div>
            ))}
          </Reveal>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="scroll-mt-20 bg-zinc-50/60 py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-brand-700">How it works</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">From idea to first order in three steps</h2>
          </Reveal>
          <Reveal as="ul" className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
            <span className="absolute left-[16.7%] right-[16.7%] top-5 hidden h-px bg-gradient-to-r from-brand-200 via-brand-400 to-brand-200 md:block" aria-hidden />
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative text-center" style={delay(i * 120)}>
                <span className="relative mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm font-semibold text-brand-700 shadow-sm ring-1 ring-brand-200">{i + 1}</span>
                <h3 className="mt-5 font-semibold">{s.title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-sm leading-relaxed text-zinc-600">{s.text}</p>
              </li>
            ))}
          </Reveal>
        </div>
      </section>

      {/* Payments highlight */}
      <section className="py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 sm:px-6 lg:grid-cols-2">
          <Reveal>
            <p className="text-sm font-semibold text-brand-700">Payments</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Get paid the way your customers already pay</h2>
            <p className="mt-4 text-zinc-600">Customers check out with MTN Mobile Money in seconds, or choose to pay on delivery. You decide which methods your store accepts.</p>
            <ul className="mt-8 space-y-5">
              {[
                { icon: Smartphone, t: "Approve on the phone", d: "The customer gets a prompt from MTN and confirms with their PIN. No card, no app." },
                { icon: ShieldCheck, t: "Paid means paid", d: "An order is only marked as paid after MTN confirms the transaction." },
                { icon: Truck, t: "Pay on delivery too", d: "Accept cash or MoMo at the door and mark the order as collected." },
              ].map((x, i) => (
                <li key={x.t} className="flex gap-4" style={delay(i * 90)}>
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white"><x.icon className="h-4 w-4" /></span>
                  <span><span className="block font-medium">{x.t}</span><span className="mt-1 block text-sm leading-relaxed text-zinc-600">{x.d}</span></span>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal className="relative">
            <div className="mx-auto max-w-sm rounded-[2rem] border border-zinc-200 bg-zinc-50 p-3 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.35)]">
              <div className="rounded-[1.5rem] bg-white p-5">
                <p className="text-xs text-zinc-500">Checkout · Kigali Fashion</p>
                <div className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-zinc-600">Kitenge dress × 1</span><span>RF 25,000</span></div>
                  <div className="flex justify-between"><span className="text-zinc-600">Delivery · Gasabo</span><span>RF 2,000</span></div>
                  <div className="flex justify-between border-t border-zinc-100 pt-2 font-semibold"><span>Total</span><span>RF 27,000</span></div>
                </div>
                <div className="mt-5 space-y-2">
                  <div className="flex items-center gap-3 rounded-xl border-2 border-brand-600 bg-brand-50/60 px-3 py-2.5 text-sm font-medium"><span className="h-3.5 w-3.5 rounded-full border-4 border-brand-600" /> MTN Mobile Money</div>
                  <div className="flex items-center gap-3 rounded-xl border border-zinc-200 px-3 py-2.5 text-sm text-zinc-600"><span className="h-3.5 w-3.5 rounded-full border border-zinc-300" /> Pay on delivery</div>
                </div>
                <div className="mt-5 rounded-xl bg-brand-600 py-3 text-center text-sm font-semibold text-white">Pay RF 27,000</div>
                <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-zinc-500"><span className="sh-pulse h-1.5 w-1.5 rounded-full bg-brand-500" /> Waiting for approval on 078•••4567</p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="scroll-mt-20 border-t border-zinc-100 bg-zinc-50/60 py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <Reveal className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold text-brand-700">Pricing</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Simple plans that grow with you</h2>
            <p className="mt-4 text-zinc-600">Start free. Upgrade when you need MoMo checkout, more products or your own domain.</p>
          </Reveal>
          <Reveal className="mt-14 grid gap-5 md:grid-cols-3">
            {plans.map((p, i) => {
              const featured = p.key === "business";
              return (
                <div key={p.id} style={delay(i * 90)} className={cn("relative flex flex-col rounded-2xl p-7 transition-shadow duration-300", featured ? "bg-zinc-900 text-white shadow-xl" : "border border-zinc-200 bg-white hover:shadow-lg")}>
                  {featured && <span className="absolute -top-3 left-7 rounded-full bg-brand-500 px-3 py-1 text-xs font-semibold text-white">Most popular</span>}
                  <h3 className="font-semibold">{p.name}</h3>
                  <p className={cn("mt-1 text-sm", featured ? "text-zinc-400" : "text-zinc-500")}>{p.description}</p>
                  <p className="mt-6 text-4xl font-semibold tracking-tight">
                    {p.priceMonthly ? formatMoney(p.priceMonthly) : "Free"}
                    {p.priceMonthly > 0 && <span className={cn("text-sm font-normal", featured ? "text-zinc-400" : "text-zinc-500")}> /month</span>}
                  </p>
                  <ul className="mt-6 flex flex-1 flex-col gap-2.5 text-sm">
                    {p.features.map((f) => <li key={f} className="flex gap-2.5"><Check className={cn("mt-0.5 h-4 w-4 shrink-0", featured ? "text-brand-400" : "text-brand-600")} />{f}</li>)}
                  </ul>
                  <Link href={start} className={cn("sh-lift mt-8 rounded-lg py-2.5 text-center text-sm font-semibold", featured ? "bg-white text-zinc-900" : "bg-zinc-900 text-white")}>Get started</Link>
                </div>
              );
            })}
          </Reveal>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-20 py-24">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 sm:px-6 lg:grid-cols-[1fr_1.6fr]">
          <Reveal>
            <p className="text-sm font-semibold text-brand-700">FAQ</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Questions, answered</h2>
            <p className="mt-4 text-zinc-600">Something else on your mind? Create a free store and look around — there&apos;s nothing to lose.</p>
          </Reveal>
          <Reveal className="divide-y divide-zinc-200 border-y border-zinc-200">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-300 group-open:rotate-180" />
                </summary>
                <p className="mt-3 pr-8 text-sm leading-relaxed text-zinc-600">{f.a}</p>
              </details>
            ))}
          </Reveal>
        </div>
      </section>

      {/* Final call to action */}
      <section className="px-4 pb-24 sm:px-6">
        <Reveal className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-zinc-900 px-6 py-16 text-center text-white sm:px-12">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_20rem_at_50%_120%,rgba(16,163,108,0.45),transparent)]" />
          <h2 className="relative text-3xl font-semibold tracking-tight sm:text-4xl">Open your online shop today</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-zinc-300">Free to start, ready in minutes, and built for the way Rwanda shops.</p>
          <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={start} className="sh-lift inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-white px-6 text-base font-semibold text-zinc-900 hover:bg-zinc-100">Create your free store <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </Reveal>
      </section>

      <MarketingFooter />
    </div>
  );
}
