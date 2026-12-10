import { NextResponse } from "next/server";
import { connectionStatus, revoke, SESSION_COOKIE } from "@/lib/goodbarber/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const sidOf = (req: Request) => req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];

export async function GET(req: Request) {
  return NextResponse.json(await connectionStatus(sidOf(req)));
}

/** Déconnexion : révocation du refresh token + suppression de la session chiffrée. */
export async function DELETE(req: Request) {
  await revoke(sidOf(req));
  const res = NextResponse.json({ connected: false });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
