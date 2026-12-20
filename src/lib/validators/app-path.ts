import { z } from "zod";

const BASE = "https://app.invalid";

/**
 * True for a link to a page of this app ("/habits", "/money?add=expense"). Checked by resolving it the
 * way a browser will, since "starts with /" isn't enough: "//evil.example", "/\evil.example" and
 * "/<tab>/evil.example" all start with "/" and all open another site.
 */
export function isAppPath(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("/")) return false;
  try {
    return new URL(value, BASE).origin === BASE;
  } catch {
    return false;
  }
}

export const appPathSchema = z.string().max(200).refine(isAppPath, { error: "expected a path in the app, like /habits" });
