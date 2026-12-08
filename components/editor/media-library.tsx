/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Loader2, Upload, X } from "lucide-react";
import { listMediaAction } from "@/app/dashboard/storage/actions";
import { cn } from "@/components/ui";
import { compressImageForUpload } from "@/components/dashboard/compress-image";

type Item = Awaited<ReturnType<typeof listMediaAction>>[number];

/** Upload a file of any allowed kind (images, PDFs); returns its URL. */
export async function uploadFile(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", await compressImageForUpload(file));
  fd.append("accept", "any");
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Upload failed");
  return data.url as string;
}

/**
 * Inline picker of the store's uploaded files ("Choose from library"), so a
 * file already uploaded is reused instead of uploaded again.
 */
export function MediaLibrary({ kind, onPick, onClose }: { kind: "image" | "document"; onPick: (url: string) => void; onClose: () => void }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    listMediaAction(kind).then((r) => live && setItems(r)).catch(() => live && setError("Couldn't load your files"));
    return () => { live = false; };
  }, [kind]);

  return (
    <div className="rounded-md border border-zinc-200 bg-white p-2 shadow-sm">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-600">{kind === "image" ? "Your images" : "Your documents"}</span>
        <button type="button" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100" aria-label="Close"><X className="h-3.5 w-3.5" /></button>
      </div>
      {kind === "document" && (
        <>
          <input ref={input} type="file" hidden accept="application/pdf" onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true); setError(null);
            try { onPick(await uploadFile(f)); } catch (err) { setError((err as Error).message); }
            setBusy(false);
          }} />
          <button type="button" onClick={() => input.current?.click()} className="mb-2 flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-zinc-300 py-1.5 text-xs text-zinc-600 hover:border-brand-500">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Upload a PDF
          </button>
        </>
      )}
      {error && <p className="mb-1 text-xs text-red-600">{error}</p>}
      {!items ? (
        <div className="flex justify-center py-4"><Loader2 className="h-4 w-4 animate-spin text-zinc-400" /></div>
      ) : !items.length ? (
        <p className="py-3 text-center text-xs text-zinc-500">Nothing uploaded yet.</p>
      ) : kind === "image" ? (
        <div className="grid max-h-56 grid-cols-3 gap-1 overflow-y-auto">
          {items.map((m) => (
            <button key={m.id} type="button" title={m.filename} onClick={() => onPick(m.url)} className="aspect-square overflow-hidden rounded border border-zinc-200 hover:ring-2 hover:ring-brand-500">
              <img src={m.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
          {items.map((m) => (
            <button key={m.id} type="button" onClick={() => onPick(m.url)} className={cn("flex items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-zinc-100")}>
              <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-400" /><span className="truncate">{m.filename}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
