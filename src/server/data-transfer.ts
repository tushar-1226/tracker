import "server-only";
import { eq, getTableColumns, getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db";
import * as t from "@/db/schema";
import { EXPORT_VERSION, type ExportFile, type ExportRow, TABLES, parseExportFile } from "@/server/export-format";

export async function exportUserData(userId: string): Promise<ExportFile> {
  const user = await db.query.users.findFirst({ where: eq(t.users.id, userId) });
  if (!user) throw new Error("User not found");
  const tables: ExportFile["tables"] = {};
  for (const table of TABLES) {
    tables[getTableName(table)] = await db.select().from(table).where(eq(table.userId, userId));
  }
  return {
    app: "track",
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    // Never export the password hash.
    user: { name: user.name, settings: { ...user.settings, timeZone: undefined }, xp: user.xp },
    tables,
  };
}

/** Converts JSON values back into what each column expects (timestamps were serialised as ISO strings). */
function revive(table: PgTable, row: ExportRow, userId: string) {
  const out: Record<string, unknown> = {};
  for (const [key, col] of Object.entries(getTableColumns(table))) {
    if (!(key in row)) continue;
    const v = row[key];
    out[key] = col.columnType === "PgTimestamp" && typeof v === "string" ? new Date(v) : v;
  }
  out.userId = userId; // always import into the signed-in account
  if ("workspaceId" in out) out.workspaceId = null;
  if ("paidByUserId" in out && out.paidByUserId != null) out.paidByUserId = userId;
  return out;
}

/**
 * Replaces all of the user's data with the contents of an export. The file is checked first
 * (see parseExportFile), so a bad file is refused before anything is deleted.
 */
export async function importUserData(userId: string, input: unknown) {
  const file = parseExportFile(input);
  const counts: Record<string, number> = {};
  await db.transaction(async (tx) => {
    for (const table of [...TABLES].reverse()) await tx.delete(table).where(eq(table.userId, userId));
    for (const table of TABLES) {
      const name = getTableName(table);
      const rows = file.tables[name];
      counts[name] = rows.length;
      for (let i = 0; i < rows.length; i += 50) {
        const chunk = rows.slice(i, i + 50).map((r) => revive(table, r, userId));
        if (chunk.length) await tx.insert(table).values(chunk as never);
      }
    }
    const current = await tx.query.users.findFirst({ where: eq(t.users.id, userId) });
    await tx
      .update(t.users)
      .set({
        xp: file.user.xp,
        settings: { ...file.user.settings, timeZone: current?.settings.timeZone },
        progressChangedAt: new Date(),
      })
      .where(eq(t.users.id, userId));
  });
  return counts;
}
