// Upgrades a stored site config to the current schema version before it is
// validated. Stores keep their design as JSON, and exported zips can be
// imported long after they were made, so every future schema change adds a
// step here instead of letting older designs fail validation (which would
// silently fall back to the template).

export const CONFIG_VERSION = 1;

type Step = (config: Record<string, unknown>) => Record<string, unknown>;

/** STEPS[n] upgrades a version-n config to version n + 1. */
const STEPS: Record<number, Step> = {};

export function migrateConfig(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  let config = raw as Record<string, unknown>;
  let version = typeof config.version === "number" ? config.version : CONFIG_VERSION;
  while (version < CONFIG_VERSION) {
    const step = STEPS[version];
    if (!step) break;
    config = { ...step(config), version: version + 1 };
    version += 1;
  }
  return config;
}
