import { randomUUID } from "node:crypto";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";
import { test, expect, type Page } from "@playwright/test";
import { SignJWT } from "jose";
import { Pool } from "pg";

setDefaultAutoSelectFamilyAttemptTimeout(5000);

const dbUrl = (process.env.DATABASE_URL ?? process.env.POSTGRES_URL ?? "").replace(
  /([?&])sslmode=(?:require|prefer|verify-ca)(?=&|$)/,
  "$1sslmode=verify-full",
);

let pool: Pool | null = null;
let testUserId = "";
let sessionToken = "";

async function signTestSession(userId: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET missing");
  return new SignJWT({ userId, v: 0 })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("1d")
    .sign(new TextEncoder().encode(secret));
}

async function authenticate(page: Page) {
  await page.context().addCookies([
    {
      name: "session",
      value: sessionToken,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}

test.describe("Mobile & Tablet Touch QA", () => {
  test.beforeAll(async () => {
    if (!dbUrl) throw new Error("DATABASE_URL missing for E2E tests");
    pool = new Pool({ connectionString: dbUrl, max: 2, connectionTimeoutMillis: 30_000 });
    const id = randomUUID();
    testUserId = id;
    const email = `e2e-touch-${id}@example.com`;
    await pool.query(
      `insert into users (id, name, email, password_hash, role, settings) values ($1, $2, $3, $4, 'member', $5::jsonb)`,
      [id, "Touch QA", email, "not-used", JSON.stringify({ theme: "light", currency: "INR", units: "kg" })],
    );
    // Give the disposable user one active habit so Today's Habits & Chatbot have live data.
    await pool.query(
      `insert into habits (id, user_id, name, type, target, frequency, start_date, position) values ($1, $2, $3, 'check', 1, '{"kind":"daily"}'::jsonb, '2026-12-01', 0)`,
      [randomUUID(), id, "Morning Stretch"],
    );
    sessionToken = await signTestSession(id);
  });

  test.afterAll(async () => {
    if (pool && testUserId) {
      await pool.query(`delete from users where id = $1`, [testUserId]);
      await pool.end();
    }
  });

  test("unauthenticated /login fits touch viewport with zero horizontal overflow", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    expect(overflow).toBe(false);
  });

  test("dashboard canvas, movable Chatbot popup (Chat/Track/Graphs), and navigation work cleanly on touch", async ({ page }, testInfo) => {
    const isPhone = testInfo.project.name === "phone-touch";
    await authenticate(page);
    await page.goto("/");

    // Greeting & canvas toolbar render without horizontal viewport overflow on phone
    await expect(page.getByRole("heading", { name: /Touch/ })).toBeVisible();
    if (isPhone) {
      const mobileDock = page.getByRole("navigation", { name: "Mobile navigation" });
      await expect(mobileDock).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      expect(overflow).toBe(false);
    } else {
      // Tablet shows the floating SidebarRail and canvas Lock/Zoom controls
      await expect(page.getByRole("navigation", { name: "Sidebar navigation" }).or(page.locator("aside[aria-label='Sidebar navigation']"))).toBeVisible();
      await expect(page.getByRole("button", { name: "Zoom in" })).toBeVisible();
      // Toggle canvas lock pill
      const lockBtn = page.getByTitle(/canvas/i).first();
      await lockBtn.tap();
    }

    // Floating bottom-left Chatbot launcher opens smoothly
    const launcher = page.getByRole("button", { name: "Open Track assistant" });
    await expect(launcher).toBeVisible();
    const launcherBox = await launcher.boundingBox();
    expect(launcherBox).not.toBeNull();
    // Verify it sits in the bottom-left quadrant and doesn't overlap the mobile Dock
    expect(launcherBox!.x).toBeLessThan(120);
    if (isPhone) {
      const dockBox = await page.getByRole("navigation", { name: "Mobile navigation" }).boundingBox();
      expect(launcherBox!.y + launcherBox!.height).toBeLessThanOrEqual(dockBox!.y + 2);
    }

    await launcher.tap();
    const dialog = page.getByRole("dialog", { name: "Track Assistant" });
    await expect(dialog).toBeVisible();

    // Verify no developer badges ("BUILT-IN") appear
    await expect(dialog.getByText("BUILT-IN")).toHaveCount(0);

    // Ask the chatbot a quick question via tap chip
    await dialog.getByRole("button", { name: "What habits are left?" }).tap();
    await expect(dialog.getByText(/0\/1 habits done today.*Morning Stretch/i)).toBeVisible({ timeout: 15_000 });

    // Switch to Track & Graphs tabs inside the mini-app popup
    await dialog.getByRole("button", { name: "Track" }).tap();
    await expect(dialog.getByText("Morning Stretch")).toBeVisible({ timeout: 15_000 });

    await dialog.getByRole("button", { name: "Graphs" }).tap();
    await expect(dialog.getByText("7-DAY HABITS")).toBeVisible({ timeout: 15_000 });
    await expect(dialog.getByText(/7-DAY SPEND/i)).toBeVisible();

    await dialog.getByRole("button", { name: "Close popup" }).tap();
    await expect(dialog).toBeHidden();
  });

  test("settings notification preview toast and reset dialog work on touch", async ({ page }, testInfo) => {
    const isPhone = testInfo.project.name === "phone-touch";
    await authenticate(page);
    await page.goto("/settings");

    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    if (isPhone) {
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
      expect(overflow).toBe(false);
    }

    // Switch to one of the new themes and confirm <html> class + toast update
    await page.getByRole("radio", { name: "Neon Cyber" }).tap();
    await expect(page.locator("html")).toHaveClass(/cyber/);
    await expect(page.getByText("Theme updated", { exact: true })).toBeVisible();

    // Clear device history triggers Track-themed notification toast
    await page.getByRole("button", { name: "Clear history" }).tap();
    await expect(page.getByText("History cleared", { exact: true })).toBeVisible();

    // Open Reset app sheet/dialog and verify options + safety confirmation
    await page.getByRole("button", { name: "Reset app" }).tap();
    await expect(page.getByRole("heading", { name: "Reset & start fresh" })).toBeVisible();
    const clearBtn = page.getByRole("button", { name: "Clear selected" });
    await expect(clearBtn).toBeDisabled();
    await page.getByRole("button", { name: "Cancel" }).tap();
  });
});
