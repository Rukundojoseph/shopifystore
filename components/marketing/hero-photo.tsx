import { CheckCircle2 } from "lucide-react";

/** Hero image: a real shop, with one order notification as it appears in StoreHub. */
export function HeroPhoto() {
  return (
    <div className="relative mx-auto w-full max-w-xl lg:max-w-none">
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 shadow-[0_30px_70px_-30px_rgba(21,32,78,0.45)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1400&q=75&auto=format&fit=crop"
          srcSet="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=800&q=75&auto=format&fit=crop 800w, https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1400&q=75&auto=format&fit=crop 1400w"
          sizes="(min-width: 1024px) 560px, 100vw"
          alt="A clothing shop with shelves of shirts, shoes and bags"
          width={1400}
          height={933}
          fetchPriority="high"
          className="aspect-[4/3] h-auto w-full object-cover"
        />
      </div>
      <div className="sh-float absolute -bottom-6 left-4 flex items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-xl sm:left-[-1.5rem]">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><CheckCircle2 className="h-5 w-5" /></span>
        <span>
          <span className="block text-xs text-zinc-500">Order #1042 · paid with MTN MoMo</span>
          <span className="block text-sm font-semibold text-zinc-900">RF 25,000</span>
        </span>
      </div>
    </div>
  );
}
