import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * Every update/delete on a per-user table must filter on userId in its own `where`, even right after an
 * ownership check: the check alone leaves the write safe only for as long as nobody edits it away.
 * This scans server code for writes whose `where` doesn't mention userId.
 */
const ALLOWED = [
  /\.(update|delete)\(users\)[\s\S]*\.where\(eq\(users\.id, (user\.id|userId)\)\)/, // a user's own row
  /\.delete\(loginFailures\)/, // not per-user
  /\.delete\(table\)\.where\(eq\(table\.userId, userId\)\)/, // data-transfer, generic over tables
  /\.update\(invites\)[\s\S]*\.where\(eq\(invites\.id, inv\.id\)\)/, // atomic invite acceptance during signup
  /\.update\(invites\)[\s\S]*\.where\(and\(eq\(invites\.id, inv\.id\), eq\(invites\.invitedBy, inv\.invitedBy\)\)\)/, // workspace invite acceptance
];

function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path;
  }
}

it("scopes every update and delete to the user", () => {
  const unscoped: string[] = [];
  for (const file of [...sourceFiles("src/server"), ...sourceFiles("src/app")]) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/\b(?:tx|db)\s*\.\s*(?:update|delete)\(\s*\w+\s*\)/g)) {
      const end = src.indexOf(";", m.index);
      const stmt = src.slice(m.index, end).replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
      const where = stmt.split(".where(").slice(1).join(".where(");
      if (/userId|workspaceId/.test(where) || ALLOWED.some((re) => re.test(stmt.replace(/ \./g, ".")))) continue;
      unscoped.push(`${file}:${src.slice(0, m.index).split("\n").length}: ${stmt.slice(0, 120)}`);
    }
  }
  expect(unscoped).toEqual([]);
});
