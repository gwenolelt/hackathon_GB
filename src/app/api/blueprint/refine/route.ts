import { NextResponse } from "next/server";
import { z } from "zod";
import { loadRun, saveRun } from "@/lib/storage/runs";
import { withTimeout } from "@/lib/http";
import { crawlSite } from "@/lib/discovery/web-crawler";
import { curateAssets } from "@/lib/discovery/asset-curator";
import { generateBlueprint } from "@/lib/synthesis/blueprint-generator";
import { applyOps, planOps, resolveGap } from "@/lib/synthesis/copilot";

export const runtime = "nodejs";

const BodySchema = z.union([
  z.object({ runId: z.string().min(4), regenerate: z.literal(true) }),
  z.object({ runId: z.string().min(4), instruction: z.string().trim().min(2).max(600) }),
  z.object({ runId: z.string().min(4), gapId: z.string().min(1), value: z.string().trim().min(1).max(2000) }),
]);

/** Co-pilote conversationnel + Smart Gap Prompts + régénération enrichie du Blueprint. */
export async function POST(req: Request) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const run = await loadRun(parsed.data.runId);
  if (!run?.blueprint || !run.evidence) return NextResponse.json({ error: "Dossier introuvable — relancez l'enquête." }, { status: 404 });

  if ("regenerate" in parsed.data) {
    let evidence = run.evidence;
    const hasSitePhoto = evidence.visualRaw.candidateAssets.some((a) => a.roleHint !== "logo" && a.roleHint !== "app_icon");
    if (evidence.webData.officialUrl && !hasSitePhoto) {
      const refreshed = await withTimeout(
        (async () => {
          const crawl = await crawlSite(evidence.webData.officialUrl!);
          if (!crawl.ok) return undefined;
          const assets = await curateAssets(crawl.images);
          return { crawl, assets };
        })().catch(() => undefined),
        15_000,
        undefined,
      );
      if (refreshed) {
        evidence = {
          ...evidence,
          webData: {
            ...evidence.webData,
            pagesSummary: refreshed.crawl.pages.length ? refreshed.crawl.pages : evidence.webData.pagesSummary,
            phoneWeb: refreshed.crawl.phone ?? evidence.webData.phoneWeb,
            emailWeb: refreshed.crawl.email ?? evidence.webData.emailWeb,
            description: refreshed.crawl.description ?? evidence.webData.description,
          },
          visualRaw: {
            ...evidence.visualRaw,
            candidateAssets: refreshed.assets.length ? refreshed.assets : evidence.visualRaw.candidateAssets,
          },
        };
      }
    }
    const regenerated = await generateBlueprint(evidence);
    const blueprint = { ...regenerated, version: run.blueprint.version + 1, copilotLog: run.blueprint.copilotLog };
    await saveRun({ runId: run.runId, evidence, blueprint });
    return NextResponse.json({ blueprint, message: `Dossier régénéré et illustré (v${blueprint.version}, score ${blueprint.personalizationScore.total}/100).` });
  }

  if ("instruction" in parsed.data) {
    const { ops, via } = await planOps(parsed.data.instruction, run.blueprint);
    if (!ops.length) return NextResponse.json({ blueprint: run.blueprint, message: "Je n'ai pas compris cette demande. Essayez : « passe en tutoiement », « mets du vert », « ajoute une rubrique Galerie », « mode sombre »…", ops: [], via });
    const blueprint = applyOps(run.blueprint, run.evidence, ops, parsed.data.instruction);
    await saveRun({ runId: run.runId, blueprint });
    return NextResponse.json({ blueprint, ops, via, message: `${ops.length} modification${ops.length > 1 ? "s" : ""} appliquée${ops.length > 1 ? "s" : ""} (contraste WCAG et audit UX recalculés).` });
  }
  const { blueprint, evidence, message, ok } = await resolveGap(run.blueprint, run.evidence, parsed.data.gapId, parsed.data.value);
  if (ok) await saveRun({ runId: run.runId, blueprint, evidence });
  return NextResponse.json({ blueprint: ok ? blueprint : run.blueprint, message, ok }, { status: ok ? 200 : 422 });
}
