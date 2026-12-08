/* eslint-disable @next/next/no-img-element */
"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, FileText, Loader2, Trash2, Upload } from "lucide-react";
import { Alert, Badge, Button, Card, EmptyState, cn } from "@/components/ui";
import { deleteMediaAction, type DeleteResult } from "./actions";
import { compressImageForUpload } from "@/components/dashboard/compress-image";

export type StorageFile = { id: string; url: string; filename: string; kind: "image" | "document"; size: number; createdAt: string; usedIn: string[] };

type Filter = "all" | "image" | "document" | "unused";

function fmt(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StorageManager({ files, usedBytes, limitBytes, usedLabel, limitLabel }: { files: StorageFile[]; usedBytes: number; limitBytes: number; usedLabel: string; limitLabel: string }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ ids: string[]; inUse: NonNullable<DeleteResult["inUse"]> } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const shown = useMemo(() => files.filter((f) => (filter === "all" ? true : filter === "unused" ? !f.usedIn.length : f.kind === filter)), [files, filter]);
  const unused = files.filter((f) => !f.usedIn.length);
  const percent = limitBytes ? Math.min(100, Math.round((usedBytes / limitBytes) * 100)) : 100;

  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  function remove(ids: string[], confirmInUse = false) {
    if (!ids.length) return;
    setMessage(null);
    start(async () => {
      const res = await deleteMediaAction({ ids, confirmInUse });
      if (res.inUse?.length) { setConfirm({ ids, inUse: res.inUse }); return; }
      setConfirm(null);
      setSelected(new Set());
      if (res.error) setMessage({ tone: "error", text: res.error });
      else setMessage({ tone: "success", text: `Deleted ${res.deleted} file${res.deleted === 1 ? "" : "s"} · freed ${fmt(res.freedBytes ?? 0)}` });
      router.refresh();
    });
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    setMessage(null);
    let ok = 0;
    for (const f of Array.from(list)) {
      const fd = new FormData();
      fd.append("file", await compressImageForUpload(f));
      fd.append("accept", "any");
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setMessage({ tone: "error", text: `${f.name}: ${data.error ?? "Upload failed"}` }); break; }
      ok++;
    }
    if (ok) setMessage((m) => m ?? { tone: "success", text: `Uploaded ${ok} file${ok === 1 ? "" : "s"}` });
    setUploading(false);
    if (input.current) input.current.value = "";
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      <Card className="p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-zinc-500">Storage used</p>
            <p className="text-2xl font-semibold">{usedLabel} <span className="text-base font-normal text-zinc-500">of {limitLabel}</span></p>
          </div>
          <div className="flex gap-2">
            <input ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp,image/gif,application/pdf" onChange={(e) => upload(e.target.files)} />
            <Button variant="outline" onClick={() => input.current?.click()} disabled={uploading}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload files
            </Button>
          </div>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-zinc-100">
          <div className={cn("h-full rounded-full transition-all", percent >= 90 ? "bg-red-500" : percent >= 70 ? "bg-amber-500" : "bg-brand-600")} style={{ width: `${Math.max(percent, usedBytes ? 1 : 0)}%` }} />
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          {percent}% used · {files.length} file{files.length === 1 ? "" : "s"} · {unused.length} unused ({fmt(unused.reduce((s, f) => s + f.size, 0))}). Images up to 10 MB (compressed to WebP automatically), PDF documents up to 4 MB.
        </p>
      </Card>

      {message && <Alert tone={message.tone}>{message.text}</Alert>}

      {confirm && (
        <Card className="border-amber-300 bg-amber-50 p-5">
          <p className="font-semibold text-amber-900">{confirm.inUse.length === 1 ? "This file is" : `${confirm.inUse.length} of these files are`} still in use</p>
          <p className="mt-1 text-sm text-amber-900">If you delete {confirm.inUse.length === 1 ? "it" : "them"}, the image or link will disappear from these places:</p>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {confirm.inUse.map((f) => (
              <li key={f.id}><span className="font-medium">{f.filename}</span><span className="text-amber-800"> — {f.where.join(" · ")}</span></li>
            ))}
          </ul>
          <div className="mt-4 flex gap-2">
            <Button variant="danger" size="sm" disabled={pending} onClick={() => remove(confirm.ids, true)}>{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />} Delete anyway</Button>
            <Button variant="outline" size="sm" onClick={() => remove(confirm.ids.filter((id) => !confirm.inUse.some((f) => f.id === id)))} disabled={pending || confirm.ids.length === confirm.inUse.length}>Only delete unused ones</Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>Cancel</Button>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {([["all", `All (${files.length})`], ["image", "Images"], ["document", "Documents"], ["unused", `Unused (${unused.length})`]] as [Filter, string][]).map(([v, label]) => (
          <button key={v} type="button" onClick={() => setFilter(v)} className={cn("rounded-full border px-3 py-1 text-sm", filter === v ? "border-brand-600 bg-brand-50 text-brand-700" : "border-zinc-200 bg-white")}>{label}</button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          {shown.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setSelected(selected.size === shown.length ? new Set() : new Set(shown.map((f) => f.id)))}>
              {selected.size === shown.length ? "Clear selection" : "Select all"}
            </Button>
          )}
          {selected.size > 0 && (
            <Button variant="danger" size="sm" disabled={pending} onClick={() => remove([...selected])}>
              <Trash2 className="h-4 w-4" /> Delete {selected.size} selected
            </Button>
          )}
          {unused.length > 0 && (
            <Button variant="outline" size="sm" disabled={pending} onClick={() => { if (window.confirm(`Delete all ${unused.length} unused files? This can't be undone.`)) remove(unused.map((f) => f.id)); }}>
              Delete all unused
            </Button>
          )}
        </div>
      </div>

      {shown.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((f) => {
            const on = selected.has(f.id);
            return (
              <Card key={f.id} className={cn("group relative overflow-hidden p-0", on && "ring-2 ring-brand-500")}>
                <button type="button" onClick={() => toggle(f.id)} className="block w-full text-left" aria-pressed={on} aria-label={`Select ${f.filename}`}>
                  <div className="relative flex aspect-square items-center justify-center bg-zinc-50">
                    {f.kind === "image" ? <img src={f.url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <FileText className="h-12 w-12 text-zinc-400" />}
                    <span className={cn("absolute left-2 top-2 flex h-5 w-5 items-center justify-center rounded border bg-white", on ? "border-brand-600 bg-brand-600 text-white" : "border-zinc-300 opacity-0 group-hover:opacity-100")}>
                      {on && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                </button>
                <div className="flex flex-col gap-1 p-3">
                  <p className="truncate text-sm font-medium" title={f.filename}>{f.filename}</p>
                  <p className="text-xs text-zinc-500">{fmt(f.size)} · {new Date(f.createdAt).toLocaleDateString()}</p>
                  <div className="flex items-center justify-between gap-2">
                    {f.usedIn.length ? (
                      <span title={f.usedIn.join("\n")}><Badge color="green">In use ({f.usedIn.length})</Badge></span>
                    ) : (
                      <Badge color="gray">Unused</Badge>
                    )}
                    <span className="flex gap-1">
                      <button type="button" title="Copy link" className="rounded p-1 text-zinc-500 hover:bg-zinc-100" onClick={() => { navigator.clipboard.writeText(new URL(f.url, location.href).href); setCopied(f.id); setTimeout(() => setCopied(null), 1200); }}>
                        {copied === f.id ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                      </button>
                      <button type="button" title="Delete" className="rounded p-1 text-zinc-500 hover:bg-red-50 hover:text-red-600" disabled={pending} onClick={() => remove([f.id])}>
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </span>
                  </div>
                  {f.usedIn.length > 0 && <p className="line-clamp-2 text-[11px] text-zinc-500" title={f.usedIn.join("\n")}>{f.usedIn.join(" · ")}</p>}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState title={filter === "unused" ? "No unused files" : "No files yet"} description={filter === "unused" ? "Every file you uploaded is used somewhere." : "Images you upload for products, categories and your website appear here."} />
      )}
    </div>
  );
}
