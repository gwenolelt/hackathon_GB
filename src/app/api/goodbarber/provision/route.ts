import { NextResponse } from "next/server";
import { z } from "zod";
import type { ProvisioningEvent } from "@/schemas/provisioning";
import { loadRun, saveRun } from "@/lib/storage/runs";
import { compileBlueprint, DryRunCaller } from "@/lib/goodbarber/compiler";
import { createGoodBarberMcp, listToolDefinitions } from "@/lib/goodbarber/mcp-client";
import { connectionStatus, SESSION_COOKIE } from "@/lib/goodbarber/oauth";
import { verifyRemoteImage } from "@/lib/goodbarber/asset-host";
import { sseResponse } from "@/lib/sse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const BodySchema = z.object({ runId: z.string().min(4), dryRun: z.boolean().optional() });
const inFlightProvisioning = new Set<string>();

/** Injection réelle dans GoodBarber via le serveur MCP v2 (dryRun explicite réservé aux tests). */
export async function POST(req: Request) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const run = await loadRun(parsed.data.runId);
  if (!run?.blueprint) return NextResponse.json({ error: "Blueprint introuvable" }, { status: 404 });
  const dryRun = parsed.data.dryRun === true && process.env.ALLOW_DRY_RUN === "1";
  const sid = req.headers.get("cookie")?.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  if (!dryRun && !(await connectionStatus(sid)).connected) return NextResponse.json({ error: "Connectez d'abord votre compte GoodBarber (OAuth)." }, { status: 401 });

  const lockKey = dryRun ? null : (sid ?? parsed.data.runId);
  if (lockKey) {
    if (inFlightProvisioning.has(lockKey)) {
      return NextResponse.json({ error: "Une injection GoodBarber est déjà en cours — patientez quelques secondes." }, { status: 409 });
    }
    inFlightProvisioning.add(lockKey);
  }

  const blueprint = run.blueprint;
  try {
    return sseResponse(async (send) => {
      const caller = dryRun ? new DryRunCaller() : createGoodBarberMcp(sid!);
      const emit = (e: ProvisioningEvent) => send(e);
      try {
        // Le jeu d'outils dépend du type de connexion (création d'app ou app existante) : on le lit avant de compiler.
        const toolDefs = dryRun ? undefined : await listToolDefinitions(sid!).catch(() => undefined);
        const report = await compileBlueprint(blueprint, caller, { dryRun, emit, verifyImage: verifyRemoteImage, toolDefs });
        await saveRun({ runId: run.runId, provisioning: [...(run.provisioning ?? []), report], goodbarberAppId: report.appId ?? run.goodbarberAppId });
        emit({ type: "report", report });
      } catch (e) {
        emit({ type: "error", message: (e as Error).message });
      } finally {
        await caller.close().catch(() => undefined);
        if (lockKey) inFlightProvisioning.delete(lockKey);
      }
    }, req.signal);
  } catch (e) {
    if (lockKey) inFlightProvisioning.delete(lockKey);
    throw e;
  }
}
