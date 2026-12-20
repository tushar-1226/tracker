import "server-only";
import { and, desc, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { loginFailures } from "@/db/schema";

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
/** Failures allowed per window from one IP address. */
export const IP_LIMIT = 10;
/**
 * Failures allowed per window for one email, from anywhere. This caps guessing from many IPs (and
 * spoofed X-Forwarded-For on self-hosted servers without a proxy). It means a distributed attack can
 * lock the owner out of new sign-ins for a while; devices already signed in keep working.
 */
export const EMAIL_LIMIT = 30;

export const throttleKeys = (ip: string, email: string) => [`ip:${ip}`, `email:${email}`];

const LIMITS: Record<string, number> = { ip: IP_LIMIT, email: EMAIL_LIMIT };
const limitOf = (key: string) => LIMITS[key.slice(0, key.indexOf(":"))] ?? IP_LIMIT;

/** Returns when a blocked key frees up, or null if every key may try again now. */
export async function loginBlockedUntil(keys: string[], now = new Date()): Promise<Date | null> {
  const since = new Date(now.getTime() - LOGIN_WINDOW_MS);
  const rows = await db
    .select({ key: loginFailures.key, at: loginFailures.at })
    .from(loginFailures)
    .where(and(inArray(loginFailures.key, keys), gt(loginFailures.at, since)))
    .orderBy(desc(loginFailures.at));

  let until: Date | null = null;
  for (const key of keys) {
    const times = rows.filter((r) => r.key === key).map((r) => r.at);
    const limit = limitOf(key);
    if (times.length < limit) continue;
    // Allowed again once the limit-th most recent failure leaves the window.
    const free = new Date(times[limit - 1].getTime() + LOGIN_WINDOW_MS);
    if (!until || free > until) until = free;
  }
  return until;
}

export async function recordLoginFailure(keys: string[], now = new Date()) {
  await db.insert(loginFailures).values(keys.map((key) => ({ key, at: now })));
  await db.delete(loginFailures).where(lt(loginFailures.at, new Date(now.getTime() - 24 * 60 * 60 * 1000)));
}

export async function clearLoginFailures(keys: string[]) {
  await db.delete(loginFailures).where(inArray(loginFailures.key, keys));
}

/**
 * The caller's IP. Vercel and most reverse proxies overwrite X-Forwarded-For, so its first entry is the
 * client. Without a proxy a client can set it to anything; the per-email limit still applies then.
 */
export function clientIp(headers: Headers) {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip")?.trim() || "unknown";
}
