import "server-only";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, types } from "pg";
import * as schema from "./schema";

// Postgres returns bigint (sum/count) and numeric as strings; every one of ours fits a JS number.
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.NUMERIC, Number);

// Node tries each of a host's addresses for only 250ms by default. A database an ocean away (Neon in
// us-east from India, say) answers slower than that, so every attempt was dropped and queries failed.
setDefaultAutoSelectFamilyAttemptTimeout(5000);

// pg currently treats sslmode=require/prefer/verify-ca as verify-full, warns about it, and will weaken
// them in v9. Say verify-full outright: same behaviour today, no warning, no surprise on upgrade.
const verifyFull = (url: string) => url.replace(/([?&])sslmode=(?:require|prefer|verify-ca)(?=&|$)/, "$1sslmode=verify-full");

function connect() {
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!url) throw new Error("DATABASE_URL is not set — see .env.example (a postgres:// URL, e.g. from Neon).");
  // Serverless functions each hold their own pool, so keep it small.
  // Cross-region Neon cold starts can take ~10s+, so allow 30s to connect and enable TCP keepalive.
  const pool = new Pool({
    connectionString: verifyFull(url),
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: process.env.VERCEL ? 10_000 : 30_000,
    connectionTimeoutMillis: 30_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
  // Idle sockets closed by Neon/PgBouncer emit 'error' on the pool; handle so Node doesn't crash.
  pool.on("error", (err) => {
    console.error("db pool error:", err.message);
  });
  return drizzle(pool, { schema });
}

type Db = ReturnType<typeof connect>;
// Survives dev-server hot reloads so each reload doesn't leak a pool.
const globalForDb = globalThis as unknown as { __trackDb?: Db };

/** Connects on first use, so `next build` never needs a database. */
export const db = new Proxy({} as Db, {
  get(_, prop) {
    globalForDb.__trackDb ??= connect();
    const instance = globalForDb.__trackDb;
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
