// Edge-safe session token helpers (used by proxy.ts and session.ts).
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** `v` is the user's session version when the cookie was issued (absent on cookies from before it existed: 0). */
export type SessionPayload = { userId: string; v?: number };

// Fail with a readable message instead of jose's "Zero-length key" when the variable is missing.
// Checked on use rather than at import so a missing value can't break builds or unrelated pages.
function getKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set. Generate one with `openssl rand -base64 32` and add it to the environment.");
  return new TextEncoder().encode(secret);
}

export async function encrypt(payload: SessionPayload) {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getKey());
}

export async function decrypt(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify<SessionPayload>(token, getKey(), {
      algorithms: ["HS256"],
    });
    return payload;
  } catch {
    return null;
  }
}
