import { NextResponse } from "next/server";
import { buildAuthorizationUrl, newSessionId, SESSION_COOKIE } from "@/lib/goodbarber/oauth";
import { appOrigin } from "@/lib/sse";

export const runtime = "nodejs";

/** Démarre OAuth 2.1 + PKCE (S256) avec le serveur d'autorisation GoodBarber MCP v2. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const returnTo = url.searchParams.get("returnTo") ?? "/";
  const cookieSid = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  const sid = cookieSid ?? newSessionId();
  const redirectUri = `${appOrigin(req)}/api/goodbarber/oauth/callback`;
  try {
    const authUrl = await buildAuthorizationUrl(sid, redirectUri, returnTo.startsWith("/") ? returnTo : "/");
    const res = NextResponse.redirect(authUrl);
    res.cookies.set(SESSION_COOKIE, sid, { httpOnly: true, sameSite: "lax", secure: redirectUri.startsWith("https://"), path: "/", maxAge: 60 * 60 * 24 * 30 });
    return res;
  } catch (e) {
    return NextResponse.redirect(new URL(`/?gb_error=${encodeURIComponent((e as Error).message)}`, appOrigin(req)));
  }
}
