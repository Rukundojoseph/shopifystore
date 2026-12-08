// Packs the source used for "Export code" into .export-kit/kit.zip.
// Runs before `next build` (see package.json).
import { writeKit } from "@/lib/transfer/kit-build";

writeKit()
  .then(({ path, bytes }) => console.log(`[export-kit] ${path} (${(bytes / 1024).toFixed(0)} KB)`))
  .catch((e) => {
    console.error("[export-kit] failed", e);
    process.exit(1);
  });
