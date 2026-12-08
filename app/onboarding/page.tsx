import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { getMemberships } from "@/lib/tenants";
import { db } from "@/lib/db";
import { logoutAction } from "@/app/(auth)/actions";
import { Logo } from "@/components/ui";
import { OnboardingWizard } from "./wizard";
import { ImportStoreCard } from "./import-card";

export const metadata = { title: "Create your store" };

export default async function OnboardingPage() {
  const user = await requireUser();
  const [memberships, starter] = await Promise.all([getMemberships(user.id), db.subscriptionPlan.findUnique({ where: { key: "starter" }, select: { allowMomo: true } })]);
  // No way around onboarding without a store: the dashboard needs one.
  const hasStore = memberships.length > 0;
  return (
    <div className="min-h-screen bg-zinc-50">
      <header className="flex items-center justify-between px-6 py-5">
        <Link href="/"><Logo /></Link>
        <div className="flex items-center gap-4 text-sm text-zinc-500">
          {hasStore && <Link href="/dashboard" className="hover:text-zinc-800">Back to dashboard</Link>}
          <form action={logoutAction}><button className="hover:text-zinc-800">Sign out</button></form>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-4">
        <h1 className="text-3xl font-semibold tracking-tight">Let&apos;s set up your store, {user.name.split(" ")[0]}</h1>
        <p className="mt-2 text-zinc-500">Four quick steps. You can change everything later.</p>
        <OnboardingWizard defaultEmail={user.email} momoOnStarter={!!starter?.allowMomo} />
        <ImportStoreCard />
      </main>
    </div>
  );
}
