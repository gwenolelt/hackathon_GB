import { NextResponse } from "next/server";
import { EntityCandidateSchema } from "@/schemas/entity";
import { enrichCandidate } from "@/lib/public-db/search";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const parsed = EntityCandidateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Entité invalide" }, { status: 400 });
  try {
    return NextResponse.json({ entity: await enrichCandidate(parsed.data) });
  } catch {
    return NextResponse.json({ entity: parsed.data });
  }
}
