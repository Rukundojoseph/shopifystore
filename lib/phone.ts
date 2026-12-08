// Rwandan numbers: 9 national digits after the 0 / +250 prefix.
//   Mobile:   07X XXX XXXX, X = 2/3 (Airtel) or 8/9 (MTN)  → 2507XXXXXXXX
//   Landline: 025X XXX XXX                                  → 25025XXXXXXX
// People type these many ways: "078 123 4567", "+250 788 123 456",
// "00250788123456", "+250 (0)788 123 456", "788123456".

/** Reduces any of the accepted spellings to the 9 national digits (no leading 0). */
function nationalDigits(raw: string): string {
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00250")) d = d.slice(5);
  else if (d.startsWith("250") && d.length >= 12) d = d.slice(3);
  if (d.startsWith("0")) d = d.slice(1);
  return d;
}

const MOBILE = /^7[2389]\d{7}$/;
const LANDLINE = /^25\d{7}$/;

/** Normalise to MSISDN form (2507XXXXXXXX) or return null if not a Rwandan mobile. */
export function normalizeRwandaPhone(raw: string): string | null {
  const n = nationalDigits(raw);
  return MOBILE.test(n) ? "250" + n : null;
}

export type BusinessPhoneResult = { ok: true; value: string | null } | { ok: false; error: string };

/**
 * Validates an optional store contact number. Empty input is allowed (value null).
 * Accepts Rwandan mobiles and landlines; returns E.164 form, e.g. "+250788123456".
 */
export function parseBusinessPhone(raw: string | null | undefined): BusinessPhoneResult {
  const s = (raw ?? "").trim();
  if (!s) return { ok: true, value: null };
  if (/[^\d\s()+.\-]/.test(s)) return { ok: false, error: "Use digits only, e.g. 078 123 4567" };
  const n = nationalDigits(s);
  if (MOBILE.test(n) || LANDLINE.test(n)) return { ok: true, value: "+250" + n };
  if (n.length !== 9) return { ok: false, error: "Rwandan numbers have 10 digits, e.g. 078 123 4567" };
  return { ok: false, error: "Enter a Rwandan mobile (072, 073, 078, 079) or landline (025) number" };
}

export function isMtnNumber(msisdn: string): boolean {
  return /^2507[89]\d{7}$/.test(msisdn);
}

export type MomoPhoneResult = { ok: true; value: string } | { ok: false; error: string };

/** A store's MTN MoMo payout number: required, must be an MTN mobile. Returns MSISDN (2507XXXXXXXX). */
export function parseMomoPhone(raw: string | null | undefined): MomoPhoneResult {
  const s = (raw ?? "").trim();
  if (!s) return { ok: false, error: "Enter the MTN MoMo number that should receive payments" };
  const msisdn = normalizeRwandaPhone(s);
  if (!msisdn) return { ok: false, error: "Enter a Rwandan mobile number, e.g. 078 123 4567" };
  if (!isMtnNumber(msisdn)) return { ok: false, error: "MoMo payouts need an MTN number (078 or 079)" };
  return { ok: true, value: msisdn };
}

/** "250788123456" or "+250788123456" → "0788 123 456"; other input is returned unchanged. */
export function formatRwandaPhone(msisdn: string): string {
  const m = msisdn.replace(/^\+/, "").match(/^250([27]\d{2})(\d{3})(\d{3})$/);
  return m ? `0${m[1]} ${m[2]} ${m[3]}` : msisdn;
}
