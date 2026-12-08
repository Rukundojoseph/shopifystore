// Which build of the app this is.
//
// On the platform this file is exactly as below. When a store is exported as
// code, the export replaces it with STANDALONE = true, the chosen EDITION and
// the store's slug, turning the same codebase into a single-store site.
// Edge-safe: imported by middleware.

export type Edition = "platform" | "site" | "editor";

export const STANDALONE: boolean = false;
/** "site" = storefront + orders dashboard; "editor" = also the visual editor. */
export const EDITION: Edition = "platform";
/** The one store an exported app serves. */
export const STORE_SLUG: string = "";
