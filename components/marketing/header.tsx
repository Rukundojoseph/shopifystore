"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { LinkButton, Logo, cn } from "@/components/ui";

const LINKS = [
  { href: "/#features", label: "Features" },
  { href: "/#how", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

export function MarketingHeader({ signedIn }: { signedIn: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header className={cn("sticky top-0 z-40 transition-[background-color,box-shadow,border-color] duration-300", scrolled || open ? "border-b border-zinc-200/70 bg-white/85 shadow-[0_1px_12px_-6px_rgba(0,0,0,0.12)] backdrop-blur-md" : "border-b border-transparent bg-white/0")}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" aria-label="StoreHub home"><Logo /></Link>
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="rounded-md px-3 py-2 text-sm text-zinc-600 transition-colors hover:text-zinc-900">{l.label}</Link>)}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {signedIn ? <LinkButton href="/dashboard">Dashboard</LinkButton> : <><LinkButton href="/login" variant="ghost">Sign in</LinkButton><LinkButton href="/register">Start free</LinkButton></>}
        </div>
        <button className="rounded-md p-2 text-zinc-700 md:hidden" onClick={() => setOpen((o) => !o)} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="border-t border-zinc-100 px-4 pb-4 md:hidden">
          <nav className="flex flex-col py-2">
            {LINKS.map((l) => <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-md px-2 py-2.5 text-sm text-zinc-700">{l.label}</Link>)}
          </nav>
          <div className="flex gap-2">
            {signedIn ? <LinkButton href="/dashboard" className="flex-1">Dashboard</LinkButton> : <><LinkButton href="/login" variant="outline" className="flex-1">Sign in</LinkButton><LinkButton href="/register" className="flex-1">Start free</LinkButton></>}
          </div>
        </div>
      )}
    </header>
  );
}
