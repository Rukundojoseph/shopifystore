import Link from "next/link";
import { Logo } from "@/components/ui";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Link href="/"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">{children}</div>
      </div>
      <div className="relative hidden overflow-hidden bg-brand-950 lg:block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="https://images.unsplash.com/photo-1556905055-8f358a7a47b2?w=1400&q=70&auto=format&fit=crop" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-950/90 via-brand-950/40 to-brand-950/10" />
        <div className="relative flex h-full flex-col justify-end p-12 text-white">
          <p className="max-w-md text-3xl font-semibold leading-tight tracking-tight">Sell online in RWF, get paid with MTN Mobile Money.</p>
          <ul className="mt-6 space-y-2 text-sm text-white/80">
            <li>· Your store ready in minutes, no code</li>
            <li>· Orders, stock and payments in one dashboard</li>
            <li>· Free plan to start, upgrade any time</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
