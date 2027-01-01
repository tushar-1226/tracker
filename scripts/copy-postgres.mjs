// Copies schema + all data from the current Neon/Postgres DB in .env.local to a new target DB URL
// (for example, a Neon project created in AWS Mumbai ap-south-1 or Singapore ap-southeast-1),
// then benchmarks warm query latency on both so you can see the speedup before updating .env.local.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

setDefaultAutoSelectFamilyAttemptTimeout(5000);
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const NAMES = ["DATABASE_URL_UNPOOLED", "POSTGRES_URL_NON_POOLING", "DATABASE_URL", "POSTGRES_URL"];
const srcName = NAMES.find((n) => process.env[n]);
const targetUrl = process.argv[2];

if (!srcName) {
  console.error("Missing source DATABASE_URL in .env.local");
  process.exit(1);
}
if (!targetUrl || !/^postgres(ql)?:\/\//.test(targetUrl)) {
  console.error('Usage: pnpm db:copy "postgresql://user:pass@ep-...ap-southeast-1.aws.neon.tech/neondb?sslmode=require"');
  process.exit(1);
}

const sourceUrl = process.env[srcName];
const srcHost = new URL(sourceUrl).host;
const dstHost = new URL(targetUrl).host;
if (srcHost === dstHost) {
  console.error("Target host matches source host — aborting to avoid overwriting source.");
  process.exit(1);
}

const verifyFull = (u) => u.replace(/([?&])sslmode=(?:require|prefer|verify-ca)(?=&|$)/, "$1sslmode=verify-full");

async function bench(label, url) {
  const pool = new pg.Pool({ connectionString: verifyFull(url), max: 1, connectionTimeoutMillis: 30_000 });
  try {
    await pool.query("select 1"); // warm handshake
    const samples = [];
    for (let i = 0; i < 3; i++) {
      const t = Date.now();
      await pool.query("select 1");
      samples.push(Date.now() - t);
    }
    const avg = Math.round(samples.reduce((a, b) => a + b, 0) / samples.length);
    console.log(`${label} (${new URL(url).host}): ~${avg} ms warm round-trip`);
    return avg;
  } finally {
    await pool.end();
  }
}

console.log(`1/4 Applying schema migrations to ${dstHost}…`);
const dstPool = new pg.Pool({ connectionString: verifyFull(targetUrl), max: 1, connectionTimeoutMillis: 30_000 });
try {
  await migrate(drizzle(dstPool), { migrationsFolder: "./drizzle" });
} finally {
  await dstPool.end();
}

console.log(`2/4 Dumping data from ${srcHost}…`);
const dump = spawnSync(
  "pg_dump",
  ["--data-only", "--no-owner", "--no-privileges", "--disable-triggers", "--exclude-table=__drizzle_migrations", sourceUrl],
  { encoding: "utf8", maxBuffer: 50 * 1024 * 1024 },
);
if (dump.status !== 0) {
  console.error("pg_dump failed:", dump.stderr);
  process.exit(1);
}

console.log(`3/4 Restoring data into ${dstHost}…`);
const restore = spawnSync("psql", [targetUrl, "-v", "ON_ERROR_STOP=1"], {
  input: dump.stdout,
  encoding: "utf8",
});
if (restore.status !== 0) {
  console.error("psql restore failed:", restore.stderr);
  process.exit(1);
}

console.log("4/4 Measuring round-trip latency…");
const oldMs = await bench("Old DB", sourceUrl);
const newMs = await bench("New DB", targetUrl);
console.log(`\nDone! Speedup: ${oldMs} ms -> ${newMs} ms per query.`);
console.log("Next: update DATABASE_URL (and DATABASE_URL_UNPOOLED if set) in .env.local and Vercel to the new URL.");
