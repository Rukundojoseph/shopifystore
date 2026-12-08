import { CheckCircle2, ShoppingBag } from "lucide-react";

/** A lightweight, image-free preview of a store with live-feeling notifications. */
export function HeroMock() {
  const products = [
    { name: "Linen shirt", price: "18,000", tone: "from-amber-100 to-orange-200" },
    { name: "Kitenge dress", price: "25,000", tone: "from-emerald-100 to-teal-200" },
    { name: "Leather sandals", price: "15,500", tone: "from-stone-200 to-stone-300" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-xl" aria-hidden>
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-tr from-brand-100/70 via-white to-amber-50 blur-2xl" />
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-[0_24px_60px_-24px_rgba(6,59,40,0.35)]">
        <div className="flex items-center gap-1.5 border-b border-zinc-100 bg-zinc-50 px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" /><span className="h-2.5 w-2.5 rounded-full bg-zinc-300" /><span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
          <span className="ml-3 flex-1 truncate rounded-md bg-white px-3 py-1 text-[11px] text-zinc-400 ring-1 ring-zinc-200">kigalifashion.storehub.rw</span>
        </div>
        <div className="px-5 pb-5 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold tracking-tight">KIGALI FASHION</span>
            <span className="flex gap-3 text-[11px] text-zinc-500"><span>Shop</span><span>About</span><ShoppingBag className="h-3.5 w-3.5" /></span>
          </div>
          <div className="mt-4 rounded-xl bg-gradient-to-br from-zinc-900 to-zinc-700 px-5 py-6 text-white">
            <p className="text-[10px] uppercase tracking-[0.2em] text-white/60">New season</p>
            <p className="mt-1 text-lg font-semibold leading-tight">Made in Kigali,<br />delivered today.</p>
            <span className="mt-3 inline-block rounded-md bg-white px-3 py-1.5 text-[11px] font-semibold text-zinc-900">Shop now</span>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-3">
            {products.map((p) => (
              <div key={p.name}>
                <div className={`aspect-[4/5] rounded-lg bg-gradient-to-br ${p.tone}`} />
                <p className="mt-1.5 truncate text-[11px] font-medium">{p.name}</p>
                <p className="text-[11px] text-zinc-500">RF {p.price}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="sh-float absolute -left-4 top-[58%] hidden rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-lg sm:block lg:-left-10">
        <p className="text-[11px] text-zinc-500">New order #1042</p>
        <p className="text-sm font-semibold">RF 25,000</p>
      </div>
      <div className="sh-float absolute -right-3 bottom-10 hidden items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 shadow-lg sm:flex lg:-right-8" style={{ animationDelay: "-3s" }}>
        <CheckCircle2 className="h-5 w-5 text-brand-600" />
        <span>
          <span className="block text-[11px] text-zinc-500">MTN MoMo</span>
          <span className="block text-sm font-semibold">Payment confirmed</span>
        </span>
      </div>
    </div>
  );
}
