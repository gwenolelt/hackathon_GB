"use client";
import { useEffect, useRef, useState } from "react";
import type { AppBlueprint } from "@/schemas/blueprint";
import { PHASE_LABELS, type McpCallLog, type ProvisioningEvent, type ProvisioningPhase, type ProvisioningReport } from "@/schemas/provisioning";
import { streamSse } from "@/lib/client/sse";
import { Badge, Button, cx, Icon, Spinner } from "./ui";

const PHASES = Object.keys(PHASE_LABELS) as ProvisioningPhase[];
type PhaseState = { status: "pending" | "running" | "done" | "error" | "skipped"; detail?: string };

export function ProvisioningView({ blueprint: bp, onBack, onReconnect }: { blueprint: AppBlueprint; onBack: () => void; onReconnect: () => void }) {
  const [phases, setPhases] = useState<Record<string, PhaseState>>({});
  const [calls, setCalls] = useState<McpCallLog[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [needsUser, setNeedsUser] = useState<{ message: string; url?: string; action?: "reconnect" }>();
  const [report, setReport] = useState<ProvisioningReport>();
  const [error, setError] = useState<string>();
  const [running, setRunning] = useState(false);
  const [openCall, setOpenCall] = useState<string>();
  const started = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);

  async function run() {
    setPhases({});
    setCalls([]);
    setWarnings([]);
    setNeedsUser(undefined);
    setReport(undefined);
    setError(undefined);
    setRunning(true);
    try {
      await streamSse<ProvisioningEvent>("/api/goodbarber/provision", { runId: bp.runId }, (e) => {
        if (e.type === "phase") setPhases((p) => ({ ...p, [e.phase]: { status: e.status, detail: e.detail } }));
        else if (e.type === "call") setCalls((c) => [...c, e.call]);
        else if (e.type === "warning") setWarnings((w) => [...w, e.message]);
        else if (e.type === "needs_user") setNeedsUser({ message: e.message, url: e.url, action: e.action });
        else if (e.type === "report") setReport(e.report);
        else if (e.type === "error") setError(e.message);
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [calls.length]);

  const p = bp.brandDna.palette;
  const failed = calls.filter((c) => !c.ok).length;

  return (
    <section className="mx-auto max-w-[1320px] px-5 lg:px-8 pt-8 pb-20">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-ink-600 hover:text-ink-850 cursor-pointer">
        <Icon name="arrowLeft" size={16} /> Retour au dossier
      </button>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Étape 5 · Création réelle dans GoodBarber</div>
          <h1 className="mt-1 text-[32px] md:text-[38px] font-extrabold flex items-center gap-3">
            <span className="size-9 rounded-s" style={{ background: p.primary }} aria-hidden="true" />
            {bp.appName}
          </h1>
          <p className="text-ink-710">Serveur MCP officiel · https://mcp.goodbarber.dev/v2/mcp</p>
        </div>
        <div className="flex gap-3 text-center">
          <Stat label="Appels MCP" value={calls.length} />
          <Stat label="Refus gérés" value={failed} tone={failed ? "orange" : undefined} />
          <Stat label="Auto-réparés" value={calls.filter((c) => c.repaired).length} />
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-5 rounded-l bg-begonia-50 text-begonia-700 px-5 py-4 flex flex-wrap items-center gap-3 font-bold">
          <Icon name="alert" /> {error}
          <span className="ml-auto flex gap-2">
            {/connect|401|oauth/i.test(error) && (
              <Button variant="danger" size="s" onClick={onReconnect}>
                <Icon name="plug" size={16} /> Reconnecter GoodBarber
              </Button>
            )}
            <Button variant="danger" size="s" onClick={run} disabled={running}>
              <Icon name="refresh" size={16} /> Réessayer
            </Button>
          </span>
        </div>
      )}
      {needsUser && (
        <div className="mt-5 rounded-l bg-sun-50 text-sun-800 px-5 py-4 flex flex-wrap items-center gap-3">
          <Icon name="info" /> <span className="font-bold flex-1">{needsUser.message}</span>
          {needsUser.url && (
            <a href={needsUser.url} target="_blank" rel="noreferrer noopener" className="font-bold underline">
              Ouvrir GoodBarber
            </a>
          )}
          {needsUser.action === "reconnect" && (
            <Button
              size="s"
              onClick={async () => {
                // Révocation du jeton lié à l'ancienne app, puis nouveau consentement GoodBarber
                await fetch("/api/goodbarber/status", { method: "DELETE" }).catch(() => undefined);
                onReconnect();
              }}
            >
              Se reconnecter à GoodBarber
            </Button>
          )}
        </div>
      )}

      <div className="mt-7 grid grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)] gap-6 items-start">
        <ol className="card p-3">
          {PHASES.map((ph, i) => {
            const st = phases[ph]?.status ?? "pending";
            return (
              <li key={ph} className={cx("flex gap-3 items-start rounded-m px-3 py-3", st === "running" && "bg-cerulean-40")}>
                <span
                  className={cx(
                    "grid place-items-center size-9 rounded-full shrink-0 font-display font-extrabold text-[13px]",
                    st === "done" ? "bg-cerulean-700 text-white" : st === "running" ? "bg-white text-cerulean-700 shadow-glow" : st === "error" ? "bg-begonia-50 text-begonia-700" : st === "skipped" ? "bg-ink-50 text-ink-600" : "bg-ink-50 text-ink-600",
                  )}
                >
                  {st === "done" ? <Icon name="check" size={17} strokeWidth={2.6} /> : st === "running" ? <Spinner /> : st === "error" ? <Icon name="x" size={16} /> : i + 1}
                </span>
                <div className="min-w-0">
                  <div className={cx("font-display font-bold", st === "skipped" ? "text-ink-600" : "text-ink-850")}>{PHASE_LABELS[ph]}</div>
                  {phases[ph]?.detail && <div className="text-[13px] text-ink-600">{phases[ph]!.detail}</div>}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 min-w-0">
          {report?.previewUrl || report?.qrCodeDataUrl ? (
            <div className="card p-6 md:p-7 grid md:grid-cols-[260px_1fr] gap-7 items-center animate-fade-up">
              {report.qrCodeDataUrl && (
                <div className="rounded-l bg-white p-3 border border-ink-100 shadow-soft">
                  <img src={report.qrCodeDataUrl} alt={`QR code de l'aperçu de ${bp.appName}`} className="w-full" />
                </div>
              )}
              <div>
                <Badge tone="green">
                  <Icon name="check" size={12} strokeWidth={3} /> {report.isDraft ? "Draft créé (72 h)" : "App créée dans votre compte"}
                </Badge>
                <h2 className="mt-3 text-[26px] font-extrabold">Scannez pour tester l&apos;app sur votre smartphone</h2>
                <p className="mt-1 text-ink-710">Aperçu réel généré par GoodBarber (lien valable 1 h). Les changements de design apparaissent après « Publier » dans le back-office ; les contenus sont visibles immédiatement.</p>
                <div className="mt-4 flex flex-wrap gap-3">
                  {report.previewUrl && (
                    <a href={report.previewUrl} target="_blank" rel="noreferrer noopener">
                      <Button size="m">
                        <Icon name="eye" /> Ouvrir l&apos;aperçu
                      </Button>
                    </a>
                  )}
                  <a href={report.backOfficeUrl ?? "https://www.goodbarber.com/"} target="_blank" rel="noreferrer noopener">
                    <Button variant="secondary" size="m">
                      <Icon name="external" /> Back-office GoodBarber
                    </Button>
                  </a>
                </div>
                <dl className="mt-5 grid grid-cols-3 sm:grid-cols-5 gap-2 text-center">
                  {[
                    ["Pages", report.counts.pagesAdded],
                    ["Blocs Home", report.counts.homeBlocksAdded],
                    ["Design", report.counts.designChanges],
                    ["Contenus", report.counts.contentItems],
                    ["Produits", report.counts.products],
                  ].map(([k, v]) => (
                    <div key={k as string} className="rounded-m bg-mist py-2">
                      <dd className="font-display font-extrabold text-[20px] text-ink-850">{v}</dd>
                      <dt className="text-[11.5px] font-bold text-ink-600">{k}</dt>
                    </div>
                  ))}
                </dl>
              </div>
            </div>
          ) : (
            report && (
              <div className="card p-6 text-ink-710">
                <div className="font-display font-bold text-ink-850">Création terminée sans lien d&apos;aperçu</div>
                <p className="mt-1 text-[14px]">Consultez le journal ci-dessous : chaque refus de l&apos;outil MCP est tracé et expliqué.</p>
              </div>
            )
          )}

          {/* Journal des appels MCP */}
          <div className="rounded-l bg-ink-900 text-ink-100 overflow-hidden shadow-lift">
            <div className="flex items-center gap-2 px-5 py-3 border-b border-white/10">
              <Icon name="plug" size={16} className="text-cerulean-300" />
              <span className="font-mono text-[12.5px] text-ink-300">journal des appels MCP — cliquez pour le détail</span>
              {running && (
                <span className="ml-auto text-[12px] font-mono text-cerulean-300 flex items-center gap-2">
                  <span className="size-2 rounded-full bg-cerulean-300 animate-pulse-dot" /> en cours
                </span>
              )}
            </div>
            <div ref={logRef} className="console-scroll max-h-[460px] overflow-auto py-2 font-mono text-[12.5px]">
              {calls.length === 0 && <div className="px-5 py-3 text-ink-300">Connexion au serveur MCP…</div>}
              {calls.map((c) => (
                <div key={c.id} className="border-b border-white/5 last:border-0">
                  <button onClick={() => setOpenCall(openCall === c.id ? undefined : c.id)} className="w-full text-left px-5 py-1.5 flex items-center gap-3 hover:bg-white/5 cursor-pointer">
                    <span className={cx("size-2 rounded-full shrink-0", c.ok ? "bg-leaf-500" : "bg-begonia-400")} />
                    <span className="text-ink-300 w-[74px] shrink-0">{c.phase}</span>
                    <span className="text-cerulean-300 font-bold">{c.tool}</span>
                    {c.repaired && <span className="text-sun-400">↻ réparé</span>}
                    {c.changeId && <span className="text-ink-300 truncate">#{c.changeId}</span>}
                    <span className="ml-auto text-ink-300 tabular-nums shrink-0">{c.durationMs} ms</span>
                  </button>
                  {openCall === c.id && (
                    <div className="px-5 pb-3 grid gap-2 text-[11.5px]">
                      <pre className="whitespace-pre-wrap break-all bg-white/5 rounded-s p-2.5 text-ink-200">{JSON.stringify(c.args, null, 2)}</pre>
                      <pre className={cx("whitespace-pre-wrap break-all rounded-s p-2.5", c.ok ? "bg-white/5 text-ink-300" : "bg-begonia-500/15 text-begonia-100")}>{c.error ?? c.responsePreview}</pre>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {warnings.length > 0 && (
            <div className="card p-5">
              <div className="font-display font-bold text-ink-850 flex items-center gap-2">
                <Icon name="alert" size={18} className="text-sun-800" /> Points d&apos;attention ({warnings.length})
              </div>
              <ul className="mt-2 grid gap-1.5 text-[13.5px] text-ink-710 list-disc pl-5">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "orange" }) {
  return (
    <div className="card px-4 py-2.5 min-w-[96px]">
      <div className={cx("font-display font-extrabold text-[24px] tabular-nums", tone === "orange" ? "text-sun-800" : "text-ink-850")}>{value}</div>
      <div className="text-[12px] font-bold text-ink-600">{label}</div>
    </div>
  );
}
