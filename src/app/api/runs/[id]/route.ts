import { NextResponse } from "next/server";
import { loadRun } from "@/lib/storage/runs";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const run = await loadRun(id);
  if (!run) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json(run);
}
