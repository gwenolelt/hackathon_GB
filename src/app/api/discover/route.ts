import { NextResponse } from "next/server";
import { DiscoverRequestSchema } from "@/schemas/entity";
import type { DiscoveryEvent } from "@/schemas/evidence";
import { runDiscovery } from "@/lib/discovery/orchestrator";
import { generateBlueprint } from "@/lib/synthesis/blueprint-generator";
import { isLlmEnabled } from "@/lib/synthesis/llm";
import { newRunId, saveRun } from "@/lib/storage/runs";
import { sseResponse } from "@/lib/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Robot OSINT 5 cercles + synthèse du Blueprint, diffusés en direct (SSE Glass-Box). */
export async function POST(req: Request) {
  const parsed = DiscoverRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide", issues: parsed.error.issues.slice(0, 5) }, { status: 400 });
  const { entity, hints } = parsed.data;
  return sseResponse(async (send) => {
    const t0 = Date.now();
    const runId = newRunId();
    const emit = (e: DiscoveryEvent) => send(e);
    send({ type: "run", runId });
    const evidence = await runDiscovery(runId, entity, hints, emit);
    await saveRun({ runId, evidence });
    emit({ type: "evidence", evidence });

    emit({ type: "stage", stage: "synthesis", status: "running", label: "Synthèse du dossier d'hyper-personnalisation", detail: isLlmEnabled() ? "Claude + règles métier" : "Règles métier déterministes" });
    try {
      const blueprint = await generateBlueprint(evidence, {
        useLlm: isLlmEnabled(),
        emit: (label, value) => emit({ type: "signal", stage: "synthesis", label, value }),
      });
      await saveRun({ runId, blueprint });
      emit({ type: "stage", stage: "synthesis", status: "done", label: "Blueprint prêt", detail: `Score ${blueprint.personalizationScore.total}/100` });
      emit({ type: "blueprint", blueprint });
    } catch (e) {
      emit({ type: "stage", stage: "synthesis", status: "error", label: "Synthèse interrompue", detail: (e as Error).message });
      emit({ type: "error", message: `Synthèse impossible : ${(e as Error).message}` });
    }
    emit({ type: "done", runId, durationMs: Date.now() - t0 });
  }, req.signal);
}
