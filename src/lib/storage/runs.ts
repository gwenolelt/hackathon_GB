/**
 * Persistance légère (fichier JSON par run dans .data/runs/<runId>.json) :
 * DiscoveryEvidence, AppBlueprint, rapports de provisioning — support du Mode Delta.
 */
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";
import type { DiscoveryEvidence } from "@/schemas/evidence";
import type { AppBlueprint } from "@/schemas/blueprint";
import type { ProvisioningReport } from "@/schemas/provisioning";

const ROOT = path.join(process.cwd(), ".data");
const RUNS = path.join(ROOT, "runs");
const ASSETS = path.join(ROOT, "assets");

export interface RunRecord {
  runId: string;
  createdAt: string;
  updatedAt: string;
  evidence?: DiscoveryEvidence;
  blueprint?: AppBlueprint;
  provisioning?: ProvisioningReport[];
  goodbarberAppId?: string;
}

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, "");

export function newRunId(): string {
  return `run_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

export async function saveRun(partial: Partial<RunRecord> & { runId: string }): Promise<RunRecord> {
  await fs.mkdir(RUNS, { recursive: true });
  const existing = await loadRun(partial.runId);
  const now = new Date().toISOString();
  const record: RunRecord = { ...(existing ?? { createdAt: now }), ...partial, updatedAt: now } as RunRecord;
  await fs.writeFile(path.join(RUNS, `${safeId(partial.runId)}.json`), JSON.stringify(record, null, 2), "utf8");
  return record;
}

export async function loadRun(runId: string): Promise<RunRecord | undefined> {
  try {
    return JSON.parse(await fs.readFile(path.join(RUNS, `${safeId(runId)}.json`), "utf8")) as RunRecord;
  } catch {
    return undefined;
  }
}

export async function listRuns(limit = 20): Promise<Array<Pick<RunRecord, "runId" | "updatedAt"> & { name?: string; appId?: string }>> {
  try {
    const files = (await fs.readdir(RUNS)).filter((f) => f.endsWith(".json"));
    const records = await Promise.all(files.map((f) => loadRun(f.replace(/\.json$/, ""))));
    return records
      .filter((r): r is RunRecord => Boolean(r))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit)
      .map((r) => ({ runId: r.runId, updatedAt: r.updatedAt, name: r.blueprint?.appName ?? r.evidence?.entity.displayName, appId: r.goodbarberAppId }));
  } catch {
    return [];
  }
}

/* -------- Assets générés (monogrammes…) servis par /api/assets/[id] -------- */
export async function saveAsset(content: string | Buffer, ext: "svg" | "png" | "jpg"): Promise<string> {
  await fs.mkdir(ASSETS, { recursive: true });
  const id = crypto.createHash("sha1").update(content).digest("hex").slice(0, 16);
  await fs.writeFile(path.join(ASSETS, `${id}.${ext}`), content);
  return `${id}.${ext}`;
}

export async function readAsset(file: string): Promise<{ data: Buffer; contentType: string } | undefined> {
  const name = file.replace(/[^a-zA-Z0-9.]/g, "");
  if (!/^[a-f0-9]{16}\.(svg|png|jpg)$/.test(name)) return undefined;
  try {
    const data = await fs.readFile(path.join(ASSETS, name));
    const ext = name.split(".").pop();
    return { data, contentType: ext === "svg" ? "image/svg+xml" : ext === "png" ? "image/png" : "image/jpeg" };
  } catch {
    return undefined;
  }
}

export const DATA_ROOT = ROOT;
