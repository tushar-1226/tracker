import { type NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/jwt";

/**
 * Drops the session cookie and goes to the login screen. Used when the cookie is valid but its user no
 * longer exists (database replaced, account deleted). A page can't delete cookies while it renders, and
 * without this the proxy ("signed in, so leave /login") and the layout ("no such user, go to /login")
 * redirect to each other forever.
 */
export function GET(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/login", request.nextUrl));
  response.cookies.delete(SESSION_COOKIE);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
