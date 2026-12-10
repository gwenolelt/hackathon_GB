import { NextResponse } from "next/server";
import { z } from "zod";
import { createGoodBarberMcp } from "@/lib/goodbarber/mcp-client";
import { SESSION_COOKIE } from "@/lib/goodbarber/oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Diagnostic en LECTURE SEULE (dev) : appelle un outil de lecture MCP et renvoie la réponse brute. */
// studio_open_page / studio_close : ouvrir puis fermer une session Studio ne modifie rien (lecture des règles de la page)
const READ_TOOLS = ["myapp_get_app", "myapp_get_preview", "content_get", "studio_get", "studio_open_page", "studio_close"] as const;
const Body = z.object({ tool: z.enum(READ_TOOLS), args: z.record(z.string(), z.unknown()).default({}) });

export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "Indisponible" }, { status: 404 });
  const sid = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  if (!sid) return NextResponse.json({ error: "Non connecté à GoodBarber" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  const mcp = createGoodBarberMcp(sid);
  try {
    const r = await mcp.callTool(parsed.data.tool, parsed.data.args);
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  } finally {
    await mcp.close();
  }
}
