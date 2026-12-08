"use client";

import { useRef, useState } from "react";
import { FileArchive, Loader2, Upload } from "lucide-react";
import { Alert, Button, cn } from "@/components/ui";
import { useRelock } from "./unlock-gate";

export type ImportResult = { ok: true; storeId: string; slug: string; warnings: string[]; backupId?: string };

const MAX_BYTES = 50 * 1024 * 1024;

/** The password confirmation ran out (or never happened). */
export class LockedError extends Error {}

/** Sends a zip to /api/transfer/import, through storage when it is large. */
export async function uploadImportZip(file: File, mode: "new" | "replace", onStage?: (s: string) => void): Promise<ImportResult> {
  if (!/\.zip$/i.test(file.name)) throw new Error("Choose a .zip file exported from a store");
  if (file.size > MAX_BYTES) throw new Error("The zip is larger than 50 MB");
  onStage?.("Uploading…");
  const target = (await fetch("/api/transfer/upload-url", { method: "POST" }).then((r) => r.json())) as { direct?: true; path?: string; uploadUrl?: string; error?: string; locked?: boolean };
  if (target.locked) throw new LockedError(target.error ?? "Confirm your password first");
  if (target.error) throw new Error(target.error);
  let res: Response;
  if (target.direct) {
    const form = new FormData();
    form.set("file", file);
    form.set("mode", mode);
    onStage?.("Importing…");
    res = await fetch("/api/transfer/import", { method: "POST", body: form });
  } else {
    const put = await fetch(target.uploadUrl!, { method: "PUT", headers: { "content-type": "application/zip", "x-upsert": "true" }, body: file });
    if (!put.ok) throw new Error("The upload failed. Check your connection and try again.");
    onStage?.("Importing…");
    res = await fetch("/api/transfer/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path: target.path, mode }) });
  }
  const body = (await res.json().catch(() => ({ error: "The import failed" }))) as ImportResult | { error: string; locked?: boolean };
  if ("locked" in body && body.locked) throw new LockedError(body.error);
  if (!res.ok || "error" in body) throw new Error("error" in body ? body.error : "The import failed");
  return body;
}

/** File picker + import button. `confirmText` asks before importing. */
export function ImportZip({ mode, label, confirmText, onDone }: { mode: "new" | "replace"; label: string; confirmText?: string; onDone: (r: ImportResult) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const relock = useRelock();

  async function run() {
    if (!file) return;
    if (confirmText && !confirm(confirmText)) return;
    setError(null);
    try {
      const r = await uploadImportZip(file, mode, setStage);
      onDone(r);
    } catch (e) {
      if (e instanceof LockedError) return relock();
      setError((e as Error).message);
    } finally {
      setStage(null);
    }
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) setFile(f); }}
        className={cn("flex w-full flex-col items-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-sm transition", drag ? "border-brand-500 bg-brand-50" : "border-zinc-300 hover:border-zinc-400")}
      >
        {file ? <FileArchive className="h-6 w-6 text-zinc-500" /> : <Upload className="h-6 w-6 text-zinc-400" />}
        <span className="font-medium">{file ? file.name : "Choose or drop a store zip"}</span>
        <span className="text-xs text-zinc-500">{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB` : "A code or data export, up to 50 MB"}</span>
      </button>
      <input ref={input} type="file" accept=".zip,application/zip" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="button" onClick={run} disabled={!file || !!stage}>
        {stage ? <><Loader2 className="h-4 w-4 animate-spin" /> {stage}</> : label}
      </Button>
    </div>
  );
}
