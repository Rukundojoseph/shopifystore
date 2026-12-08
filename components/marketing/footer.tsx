import Link from "next/link";
import { Logo } from "@/components/ui";

export function MarketingFooter() {
  return (
    <footer className="border-t border-zinc-100 bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-zinc-500">The online store builder for Rwandan businesses. Prices in RWF, payments with MTN Mobile Money.</p>
        </div>
        <div>
          <p className="text-sm font-semibold text-zinc-900">Product</p>
          <ul className="mt-3 space-y-2 text-sm text-zinc-500">
            <li><Link href="/#features" className="hover:text-zinc-900">Features</Link></li>
            <li><Link href="/#pricing" className="hover:text-zinc-900">Pricing</Link></li>
            <li><Link href="/s/kigalifashion" className="hover:text-zinc-900">Demo store</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-zinc-900">Get started</p>
          <ul className="mt-3 space-y-2 text-sm text-zinc-500">
            <li><Link href="/register" className="hover:text-zinc-900">Create a store</Link></li>
            <li><Link href="/login" className="hover:text-zinc-900">Sign in</Link></li>
            <li><Link href="/#faq" className="hover:text-zinc-900">FAQ</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold text-zinc-900">Legal</p>
          <ul className="mt-3 space-y-2 text-sm text-zinc-500">
            <li><Link href="/legal/privacy" className="hover:text-zinc-900">Privacy</Link></li>
            <li><Link href="/legal/terms" className="hover:text-zinc-900">Terms</Link></li>
            <li><Link href="/legal/cookies" className="hover:text-zinc-900">Cookies</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-zinc-100">
        <p className="mx-auto max-w-6xl px-4 py-6 text-xs text-zinc-400 sm:px-6">© {new Date().getFullYear()} StoreHub Rwanda · Kigali</p>
      </div>
    </footer>
  );
}
