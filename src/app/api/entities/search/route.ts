import { NextResponse } from "next/server";
import { z } from "zod";
import { EntityKindSchema } from "@/schemas/entity";
import { searchEntities } from "@/lib/public-db/search";

export const runtime = "nodejs";

const QuerySchema = z.object({ kind: EntityKindSchema.exclude(["custom"]), q: z.string().trim().min(2).max(120), location: z.string().trim().max(80).optional() });

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const parsed = QuerySchema.safeParse({ kind: sp.get("kind"), q: sp.get("q"), location: sp.get("location") || undefined });
  if (!parsed.success) return NextResponse.json({ results: [], error: "Paramètres invalides" }, { status: 400 });
  const t0 = Date.now();
  try {
    const results = await searchEntities(parsed.data.kind, parsed.data.q, parsed.data.location);
    return NextResponse.json({ results, durationMs: Date.now() - t0 });
  } catch (e) {
    // Zero-crash : l'UI propose la saisie libre si les bases publiques ne répondent pas
    return NextResponse.json({ results: [], durationMs: Date.now() - t0, error: (e as Error).message }, { status: 200 });
  }
}
