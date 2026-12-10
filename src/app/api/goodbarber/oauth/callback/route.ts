import { NextResponse } from "next/server";
import { handleCallback, SESSION_COOKIE } from "@/lib/goodbarber/oauth";
import { appOrigin } from "@/lib/sse";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const sid = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  const origin = appOrigin(req);
  if (!sid) return NextResponse.redirect(new URL(`/?gb_error=${encodeURIComponent("Session OAuth absente (cookie bloqué ?)")}`, origin));
  try {
    const { returnTo } = await handleCallback(sid, url.searchParams);
    const target = new URL(returnTo ?? "/", origin);
    target.searchParams.set("gb_connected", "1");
    return NextResponse.redirect(target);
  } catch (e) {
    return NextResponse.redirect(new URL(`/?gb_error=${encodeURIComponent((e as Error).message)}`, origin));
  }
}
