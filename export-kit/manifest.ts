// Which parts of this repo go into an exported store's code.
// Paths are repo-relative with "/" separators; a trailing "/" means a folder.

/** Top-level entries copied into the kit. */
export const INCLUDE = [
  "app/", "components/", "lib/", "templates/", "prisma/", "public/",
  "middleware.ts", "next.config.ts", "tsconfig.json", "postcss.config.mjs", "eslint.config.mjs", ".gitignore",
  "package.json", "package-lock.json", "export-kit/manifest.ts",
];

/** Platform-only parts left out of every export. */
export const EXCLUDE = [
  "app/admin/",
  "app/onboarding/",
  "app/dashboard/billing/",
  "app/(auth)/register/",
  "app/(auth)/verify-email/",
  "prisma/seed.ts",
  "public/uploads/",
];

/** Left out of the "site" edition (no visual editor). */
export const EDITOR_ONLY = ["app/store-builder/", "components/editor/"];

/** Files from export-kit/files/ added on top (they win over repo files). */
export const OVERLAY_DIR = "export-kit/files";
