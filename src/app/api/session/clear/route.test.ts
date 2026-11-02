import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { GET } from "./route";

it("clears the session cookie and sends the user to /login", () => {
  const res = GET(new NextRequest("http://localhost:3000/api/session/clear", { headers: { cookie: "session=stale" } }));
  expect(res.status).toBe(307);
  expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  const setCookie = res.headers.get("set-cookie")!;
  expect(setCookie).toMatch(/^session=;/);
  expect(setCookie).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
});
