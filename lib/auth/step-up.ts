import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

// "Confirm your password" for sensitive actions (exporting or importing a
// store). Signing in isn't enough: if someone walks up to an unlocked
// computer, they still need the password. A confirmation lasts a few minutes
// and is bound to the user who gave it.

const COOKIE = "sh_stepup";
export const STEP_UP_MINUTES = 10;
const AUDIENCE = "storehub:step-up";

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ chars)");
  return new TextEncoder().encode(s);
}

export async function grantStepUp(userId: string): Promise<Date> {
  const expires = new Date(Date.now() + STEP_UP_MINUTES * 60_000);
  const token = await new SignJWT({ uid: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(expires.getTime() / 1000))
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: STEP_UP_MINUTES * 60,
  });
  return expires;
}

/** When the user's password confirmation expires, or null if there isn't a valid one. */
export async function stepUpExpiry(userId: string): Promise<Date | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { audience: AUDIENCE });
    return payload.uid === userId && payload.exp ? new Date(payload.exp * 1000) : null;
  } catch {
    return null;
  }
}

export async function hasStepUp(userId: string): Promise<boolean> {
  return (await stepUpExpiry(userId)) !== null;
}

export async function revokeStepUp() {
  (await cookies()).delete({ name: COOKIE, path: "/" });
}
