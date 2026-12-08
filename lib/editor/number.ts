// Parsing for the editor's number fields. Values are only committed live while
// they are complete and in range, so typing "24" into a field with min 6 is not
// snapped to 6 after the first keystroke; out-of-range values clamp on blur.

export type DraftResult =
  | { kind: "empty" }
  | { kind: "incomplete" } // "-", ".", "1e" … still being typed
  | { kind: "value"; value: number; inRange: boolean };

export function parseNumberDraft(raw: string, min = -Infinity, max = Infinity): DraftResult {
  const s = raw.trim();
  if (s === "") return { kind: "empty" };
  const n = Number(s);
  if (!Number.isFinite(n) || /[.eE+-]$/.test(s)) return { kind: "incomplete" };
  return { kind: "value", value: n, inRange: n >= min && n <= max };
}

export function clampNumber(n: number, min = -Infinity, max = Infinity): number {
  return Math.min(max, Math.max(min, n));
}

/** The value to commit when the field loses focus (undefined clears it; null keeps the old value). */
export function commitNumberDraft(raw: string, min?: number, max?: number): number | undefined | null {
  const r = parseNumberDraft(raw, min, max);
  if (r.kind === "empty") return undefined;
  if (r.kind === "incomplete") {
    const n = parseFloat(raw);
    return Number.isFinite(n) ? clampNumber(n, min, max) : null;
  }
  return clampNumber(r.value, min, max);
}
