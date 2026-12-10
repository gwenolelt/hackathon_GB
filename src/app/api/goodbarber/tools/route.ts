import { promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { listToolDefinitions } from "@/lib/goodbarber/mcp-client";
import { SESSION_COOKIE } from "@/lib/goodbarber/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Outils exposés par le serveur MCP GoodBarber v2 pour CETTE connexion (`?full=1` : descriptions et schémas). */
export async function GET(req: Request) {
  const sid = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  if (!sid) return NextResponse.json({ error: "Non connecté à GoodBarber" }, { status: 401 });
  try {
    const defs = await listToolDefinitions(sid);
    const full = new URL(req.url).searchParams.get("full") === "1";
    // Dev : instantané local du contrat réellement exposé (sert de fixture au compilateur)
    if (full && process.env.NODE_ENV !== "production") {
      await fs.mkdir(path.join(process.cwd(), ".data"), { recursive: true });
      await fs.writeFile(path.join(process.cwd(), ".data", "mcp-tools.json"), JSON.stringify(defs, null, 2));
    }
    return NextResponse.json({ count: defs.length, tools: full ? defs : defs.map((d) => d.name) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
