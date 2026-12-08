"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Loader2, Lock, LockOpen, ShieldCheck } from "lucide-react";
import { Alert, Button, Card, Input } from "@/components/ui";
import { confirmPasswordAction, lockTransferAction } from "@/app/dashboard/transfer/actions";

const RelockContext = createContext<() => void>(() => {});
/** Call when the server answers `locked: true` (the confirmation ran out). */
export const useRelock = () => useContext(RelockContext);

/**
 * Hides sensitive tools (store export / import) until the user re-enters their
 * password. The server checks the same confirmation on every request; this
 * only decides what to show.
 */
export function UnlockGate({ until: initial, title, description, children }: { until: string | null; title: string; description: string; children: ReactNode }) {
  const [until, setUntil] = useState<number | null>(initial ? Date.parse(initial) : null);
  const [now, setNow] = useState(() => Date.now());
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const unlocked = until !== null && until > now;

  // Tick while unlocked so the gate closes by itself when time is up.
  useEffect(() => {
    if (until === null) return;
    const t = setInterval(() => setNow(Date.now()), 15_000);
    const end = setTimeout(() => setNow(Date.now()), Math.max(0, until - Date.now()) + 50);
    return () => { clearInterval(t); clearTimeout(end); };
  }, [until]);

  const relock = useCallback(() => setUntil(null), []);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await confirmPasswordAction(password);
    setBusy(false);
    setPassword("");
    if (r.error || !r.until) return setError(r.error ?? "Couldn't confirm your password");
    setNow(Date.now());
    setUntil(Date.parse(r.until));
  }

  if (!unlocked) {
    return (
      <Card className="mx-auto max-w-md p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><Lock className="h-5 w-5" /></span>
          <div>
            <h2 className="font-semibold text-zinc-900">{title}</h2>
            <p className="mt-1 text-sm text-zinc-500">{description}</p>
          </div>
        </div>
        <form onSubmit={unlock} className="mt-5 space-y-3">
          <label className="block">
            <span className="text-sm font-medium text-zinc-800">Your password</span>
            <Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5" autoFocus />
          </label>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" className="w-full" disabled={busy || !password}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockOpen className="h-4 w-4" />} Unlock for 10 minutes
          </Button>
        </form>
      </Card>
    );
  }

  const mins = Math.max(1, Math.ceil((until! - now) / 60_000));
  return (
    <RelockContext.Provider value={relock}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-brand-100 bg-brand-50/60 px-4 py-2.5 text-sm">
        <span className="flex items-center gap-2 text-brand-800"><ShieldCheck className="h-4 w-4" /> Unlocked for about {mins} more {mins === 1 ? "minute" : "minutes"}. It locks again by itself.</span>
        <button
          type="button"
          onClick={async () => { await lockTransferAction(); relock(); }}
          className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline"
        >
          <Lock className="h-3.5 w-3.5" /> Lock now
        </button>
      </div>
      {children}
    </RelockContext.Provider>
  );
}
