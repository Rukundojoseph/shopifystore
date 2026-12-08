"use client";

import { useState } from "react";
import { FileArchive } from "lucide-react";
import { ImportZip } from "@/components/dashboard/import-zip";
import { UnlockGate } from "@/components/dashboard/unlock-gate";

/** "Already have a store zip?" — create the store from an export instead. */
export function ImportStoreCard() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-8 rounded-xl border border-zinc-200 bg-white p-5">
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-3 text-left">
          <FileArchive className="h-5 w-5 text-zinc-400" />
          <span>
            <span className="block text-sm font-semibold">Already have a store zip?</span>
            <span className="block text-xs text-zinc-500">Import a store exported from StoreHub (code or data export) instead of starting from scratch.</span>
          </span>
        </button>
      ) : (
        <>
          <h2 className="mb-1 text-sm font-semibold">Import a store</h2>
          <p className="mb-4 text-xs text-zinc-500">Its design, pages, products, categories, settings and files are loaded into a new store. Code inside the zip is ignored.</p>
          <UnlockGate until={null} title="Confirm it's you" description="Enter your password to import a store.">
            <ImportZip mode="new" label="Import store" onDone={() => { window.location.href = "/dashboard?imported=1"; }} />
          </UnlockGate>
        </>
      )}
    </div>
  );
}
