"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Code2, Copy, Database, Download, History, KeyRound, Loader2, PenTool, RefreshCw, Store, Trash2 } from "lucide-react";
import { Alert, Button, Card, CardHeader, Field, Input, buttonClass, cn } from "@/components/ui";
import { ImportZip, type ImportResult } from "@/components/dashboard/import-zip";
import { deleteBackupAction, restoreBackupAction } from "./actions";
import { useRelock } from "@/components/dashboard/unlock-gate";

type Backup = { id: string; label: string; createdAt: string };

function Choice<T extends string>({ value, current, onPick, icon: Icon, title, text }: { value: T; current: T; onPick: (v: T) => void; icon: typeof Code2; title: string; text: string }) {
  const on = value === current;
  return (
    <button type="button" onClick={() => onPick(value)} aria-pressed={on} className={cn("flex flex-1 items-start gap-3 rounded-lg border p-3 text-left transition", on ? "border-brand-600 bg-brand-50 ring-1 ring-brand-600" : "border-zinc-200 hover:border-zinc-300")}>
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", on ? "text-brand-700" : "text-zinc-400")} />
      <span>
        <span className="block text-sm font-semibold">{title}</span>
        <span className="block text-xs text-zinc-500">{text}</span>
      </span>
    </button>
  );
}

/**
 * Builds the zip on the server and downloads it. Small zips come back
 * directly; large ones are stored and returned as a signed link.
 */
/** A readable random password (no look-alike characters). */
function generatePassword(length = 14): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint32Array(length));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function DownloadButton({ href, body, disabled, variant, icon: Icon, children }: { href: string; body?: unknown; disabled?: boolean; variant: "primary" | "secondary"; icon: typeof Code2; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const relock = useRelock();
  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = body === undefined
        ? await fetch(`${href}${href.includes("?") ? "&" : "?"}respond=json`)
        : await fetch(href, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const type = res.headers.get("content-type") ?? "";
      if (type.includes("application/json")) {
        const body = (await res.json()) as { url?: string; error?: string; locked?: boolean };
        if (body.locked) return relock();
        if (!res.ok || !body.url) throw new Error(body.error ?? "The export failed");
        window.location.href = body.url;
        return;
      }
      if (!res.ok) throw new Error("The export failed");
      const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "store.zip";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <button type="button" onClick={run} disabled={busy || disabled} className={buttonClass(variant)}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
        {busy ? "Preparing your zip… this can take a minute" : children}
      </button>
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export function TransferPanel({ standalone, storeName, defaultAdminEmail, backups }: { standalone: boolean; storeName: string; defaultAdminEmail: string; backups: Backup[] }) {
  const router = useRouter();
  const relock = useRelock();
  const [edition, setEdition] = useState<"site" | "editor">("editor");
  const [provider, setProvider] = useState<"supabase" | "neon">("supabase");
  const [done, setDone] = useState<{ tone: "success" | "error"; text: string; warnings?: string[] } | null>(null);
  const [pending, start] = useTransition();

  const [adminEmail, setAdminEmail] = useState(defaultAdminEmail);
  // Generated in the browser after mount (random values would differ from the server render).
  const [adminPassword, setAdminPassword] = useState("");
  useEffect(() => { setAdminPassword((p) => p || generatePassword()); }, []);
  const [copied, setCopied] = useState(false);
  const adminOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim()) && adminPassword.length >= 10;

  function imported(r: ImportResult, mode: "new" | "replace") {
    if (mode === "new") {
      window.location.href = "/dashboard?imported=1";
      return;
    }
    setDone({ tone: "success", text: "Imported. The previous content was saved as a backup below.", warnings: r.warnings });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {done && (
        <Alert tone={done.tone}>
          <p>{done.text}</p>
          {!!done.warnings?.length && <ul className="mt-2 list-disc pl-5 text-xs">{done.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
        </Alert>
      )}

      {!standalone && (
        <Card>
          <CardHeader title="Export as code" description="A complete Next.js app for just this store. Host it on Vercel or any Node server, with your own database." />
          <div className="space-y-5 p-5 pt-0">
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Version</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Choice value="editor" current={edition} onPick={setEdition} icon={PenTool} title="Site + editor" text="Storefront, checkout, dashboard and the visual website editor." />
                <Choice value="site" current={edition} onPick={setEdition} icon={Store} title="Site only" text="The finished storefront and checkout, plus orders and products. No editor." />
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-500">Database & storage</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Choice value="supabase" current={provider} onPick={setProvider} icon={Database} title="Supabase" text="Postgres database, and a Supabase Storage bucket for new uploads." />
                <Choice value="neon" current={provider} onPick={setProvider} icon={Database} title="Neon" text="Postgres database. Your files ship inside the zip; new uploads are kept in the database." />
              </div>
            </div>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
              <p className="mb-1 flex items-center gap-2 text-sm font-semibold"><KeyRound className="h-4 w-4 text-zinc-500" /> Admin sign-in for the exported site</p>
              <p className="mb-3 text-xs text-zinc-500">The exported site creates this account on first launch. Sign in at <code>/login</code> with it — you&apos;ll be asked to choose a new password straight away.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Email">
                  <Input type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} autoComplete="off" />
                </Field>
                <Field label="Temporary password" hint="At least 10 characters. Only a scrambled copy (hash) goes into the zip.">
                  <div className="flex gap-1.5">
                    <Input value={adminPassword} onChange={(e) => { setAdminPassword(e.target.value); setCopied(false); }} className="font-mono" autoComplete="off" spellCheck={false} />
                    <Button type="button" variant="secondary" aria-label="Copy password" title="Copy" onClick={async () => { await navigator.clipboard.writeText(adminPassword); setCopied(true); }}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}</Button>
                    <Button type="button" variant="secondary" aria-label="Generate a new password" title="New password" onClick={() => { setAdminPassword(generatePassword()); setCopied(false); }}><RefreshCw className="h-4 w-4" /></Button>
                  </div>
                </Field>
              </div>
              <p className="mt-3 text-xs font-medium text-amber-700">Copy this password before downloading — it isn&apos;t shown again and isn&apos;t written in the zip.</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <DownloadButton href="/api/transfer/export" body={{ edition, provider, adminEmail: adminEmail.trim(), adminPassword }} disabled={!adminOk} variant="primary" icon={Code2}>Download code (.zip)</DownloadButton>
              <span className="text-xs text-zinc-500">Setup steps are in the README inside the zip.</span>
            </div>
            <p className="text-xs text-zinc-500">Includes your design, pages, products, categories, settings and files. Orders, customers, payment history, custom domains and MoMo credentials stay here.</p>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader title="Download store data" description={standalone ? "Your design, pages, products, categories, settings and files as a zip. Import it on StoreHub to bring this store back." : "Your content as a zip, without code: a backup you can import later, here or as a new store."} />
        <div className="p-5 pt-0">
          <DownloadButton href="/api/transfer/export?kind=data" variant="secondary" icon={Download}>Download store data (.zip)</DownloadButton>
        </div>
      </Card>

      <Card>
        <CardHeader title="Import a store zip" description={`Load a code or data export into ${storeName}. Code in the zip is ignored — only content is imported.`} />
        <div className="grid gap-6 p-5 pt-0 md:grid-cols-2">
          <div>
            <h3 className="mb-1 text-sm font-semibold">Replace this store&apos;s content</h3>
            <p className="mb-3 text-xs text-zinc-500">The design, pages, products, categories and settings are replaced. Products not in the zip are hidden as drafts, orders are kept, and a backup is taken first.</p>
            <ImportZip mode="replace" label="Import and replace" confirmText={`Replace ${storeName}'s design, products and settings with the zip's content? A backup is taken first.`} onDone={(r) => imported(r, "replace")} />
          </div>
          {!standalone && (
            <div>
              <h3 className="mb-1 text-sm font-semibold">Create a new store from it</h3>
              <p className="mb-3 text-xs text-zinc-500">Makes a separate store owned by you. If its address is taken, a number is added.</p>
              <ImportZip mode="new" label="Import as new store" onDone={(r) => imported(r, "new")} />
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Backups" description="Saved automatically before each import or restore. The last 10 are kept." />
        <div className="p-5 pt-0">
          {backups.length === 0 ? (
            <p className="text-sm text-zinc-500">No backups yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {backups.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="flex items-center gap-2 text-sm"><History className="h-4 w-4 text-zinc-400" /> {b.label}<span className="text-xs text-zinc-400">{new Date(b.createdAt).toLocaleString()}</span></span>
                  <span className="flex gap-2">
                    <Button
                      size="sm" variant="secondary" disabled={pending}
                      onClick={() => {
                        if (!confirm(`Restore “${b.label}”? The current content is backed up first.`)) return;
                        start(async () => {
                          const r = await restoreBackupAction(b.id);
                          if (r.locked) return relock();
                          setDone(r.error ? { tone: "error", text: r.error } : { tone: "success", text: "Backup restored.", warnings: r.warnings });
                          router.refresh();
                        });
                      }}
                    >Restore</Button>
                    <Button size="sm" variant="ghost" disabled={pending} aria-label="Delete backup" onClick={() => { if (confirm("Delete this backup?")) start(async () => { if ((await deleteBackupAction(b.id)).locked) relock(); }); }}><Trash2 className="h-4 w-4" /></Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}
