"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EntityCandidate } from "@/schemas/entity";
import type { DiscoveryEvent, DiscoveryStage } from "@/schemas/evidence";
import { Badge, Button, cx, Icon, Spinner } from "./ui";

const STAGES: Array<{ id: DiscoveryStage; circle: string; title: string; icon: string; desc: string }> = [
  { id: "official", circle: "Cercle 1", title: "Base officielle", icon: "shield", desc: "SIRENE · RNA · Service-Public · API Géo" },
  { id: "web_search", circle: "Cercle 2", title: "Présence web", icon: "globe", desc: "Site officiel, réseaux, annuaires" },
  { id: "crawl", circle: "Cercle 3", title: "Exploration du site", icon: "file", desc: "Pages clés, JSON-LD, flux vivants, PDF" },
  { id: "local", circle: "Cercle 4", title: "Contexte local", icon: "pin", desc: "OpenStreetMap, OpenAgenda, Wikipédia" },
  { id: "visual", circle: "Cercle 5", title: "Brand DNA", icon: "palette", desc: "Couleurs, polices, médias, ton" },
  { id: "synthesis", circle: "Synthèse", title: "Dossier d'app", icon: "wand", desc: "Structure, WCAG, audit UX, score" },
];

const CONF_DOT: Record<string, string> = {
  verified_official: "bg-leaf-500",
  extracted_web: "bg-cerulean-500",
  extracted_community: "bg-iris-400",
  inferred_ai: "bg-sun-400",
};

type SourceEv = Extract<DiscoveryEvent, { type: "source" }>;
type SignalEv = Extract<DiscoveryEvent, { type: "signal" }>;

export function GlassBoxTimeline({
  entity,
  events,
  running,
  error,
  hasBlueprint,
  onOpenBlueprint,
  onRetry,
}: {
  entity?: EntityCandidate;
  events: DiscoveryEvent[];
  running: boolean;
  error?: string;
  hasBlueprint: boolean;
  onOpenBlueprint: () => void;
  onRetry: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const start = useRef(Date.now());
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!running) return;
    start.current = Date.now();
    const t = setInterval(() => setElapsed(Date.now() - start.current), 200);
    return () => clearInterval(t);
  }, [running]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [events.length]);

  const stageStatus = useMemo(() => {
    const m = new Map<DiscoveryStage, { status: "pending" | "running" | "done" | "error"; detail?: string }>();
    for (const e of events) if (e.type === "stage") m.set(e.stage, { status: e.status, detail: e.detail });
    return m;
  }, [events]);

  // Une source = dernière version (running → found/unavailable)
  const sources = useMemo(() => {
    const m = new Map<string, SourceEv>();
    for (const e of events) if (e.type === "source") m.set(`${e.stage}:${e.source}`, e);
    return [...m.values()];
  }, [events]);
  const signals = events.filter((e): e is SignalEv => e.type === "signal");
  const doneEv = events.find((e) => e.type === "done") as Extract<DiscoveryEvent, { type: "done" }> | undefined;
  const found = sources.filter((s) => s.status === "found").length;
  const finished = stageStatus.get("synthesis")?.status === "done" || !!doneEv;

  return (
    <section className="mx-auto max-w-[1320px] px-5 lg:px-8 pt-8 pb-16">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="eyebrow">Étape 3 · Enquête Glass-Box en temps réel</div>
          <h1 className="mt-1 text-[32px] md:text-[38px] font-extrabold">{entity?.displayName ?? "Enquête"}</h1>
          <p className="text-ink-710">{[entity?.city, entity?.nafLabel ?? entity?.collectivityLevel].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="font-display font-extrabold text-[28px] tabular-nums text-ink-850">{((doneEv?.durationMs ?? elapsed) / 1000).toFixed(1)} s</div>
            <div className="text-[13px] text-ink-600">
              {found} sources exploitées · {signals.length} signaux
            </div>
          </div>
          {hasBlueprint && (
            <Button size="l" onClick={onOpenBlueprint} className="animate-fade-up">
              Voir le dossier <Icon name="arrowRight" />
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="mt-5 rounded-l bg-begonia-50 text-begonia-700 px-5 py-4 flex flex-wrap items-center gap-3 font-bold">
          <Icon name="alert" /> {error}
          <Button variant="danger" size="s" onClick={onRetry} className="ml-auto">
            <Icon name="refresh" size={16} /> Relancer
          </Button>
        </div>
      )}

      <div className="mt-7 grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-6">
        {/* Les cercles du robot */}
        <ol className="card p-3 self-start">
          {STAGES.map((s) => {
            const st = stageStatus.get(s.id)?.status ?? "pending";
            const count = sources.filter((x) => x.stage === s.id && x.status === "found").length;
            return (
              <li key={s.id} className={cx("flex gap-3.5 items-start rounded-m px-3 py-3 transition", st === "running" && "bg-cerulean-40")}>
                <span
                  className={cx(
                    "relative grid place-items-center size-10 rounded-full shrink-0 transition",
                    st === "done" ? "bg-cerulean-700 text-white" : st === "running" ? "bg-white text-cerulean-700 shadow-glow" : st === "error" ? "bg-begonia-50 text-begonia-700" : "bg-ink-50 text-ink-500",
                  )}
                >
                  {st === "done" ? <Icon name="check" size={18} strokeWidth={2.6} /> : st === "running" ? <Spinner className="size-[18px]" /> : <Icon name={s.icon} size={18} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[11.5px] font-display font-extrabold uppercase tracking-wider text-ink-600">{s.circle}</span>
                    {count > 0 && <Badge tone="blue">{count}</Badge>}
                  </div>
                  <div className="font-display font-bold text-ink-850">{s.title}</div>
                  <div className="text-[13px] text-ink-600 truncate" title={stageStatus.get(s.id)?.detail ?? s.desc}>
                    {stageStatus.get(s.id)?.detail ?? s.desc}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 min-w-0">
          {/* Sources explorées */}
          <div>
            <h2 className="text-[17px] font-bold mb-3 flex items-center gap-2">
              <Icon name="radar" className="text-cerulean-600" size={18} /> Sources explorées
            </h2>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {sources.map((s) => (
                <div key={`${s.stage}:${s.source}`} className={cx("card px-4 py-3.5 animate-fade-up", s.status === "running" && "border-cerulean-300")}>
                  <div className="flex items-center gap-2">
                    <span
                      className={cx(
                        "size-2.5 rounded-full shrink-0",
                        s.status === "found" ? "bg-leaf-500" : s.status === "running" ? "bg-cerulean-500 animate-pulse-dot" : s.status === "unavailable" ? "bg-ink-300" : "bg-sun-400",
                      )}
                    />
                    <span className="font-display font-bold text-[14px] text-ink-850 truncate">{s.source}</span>
                    {s.durationMs !== undefined && <span className="ml-auto text-[12px] text-ink-600 tabular-nums">{(s.durationMs / 1000).toFixed(1)} s</span>}
                  </div>
                  <p className={cx("mt-1 text-[13px] leading-snug line-clamp-2", s.status === "unavailable" ? "text-ink-600" : "text-ink-710")}>{s.summary}</p>
                  {s.url && (
                    <a href={s.url} target="_blank" rel="noreferrer noopener" className="mt-1 text-[12px] text-cerulean-700 font-bold truncate block hover:underline">
                      {s.url.replace(/^https?:\/\//, "")}
                    </a>
                  )}
                </div>
              ))}
              {running &&
                sources.length < 3 &&
                Array.from({ length: 3 - sources.length }).map((_, i) => <div key={i} className="h-[86px] rounded-l skeleton" />)}
            </div>
          </div>

          {/* Console Glass-Box */}
          <div className="rounded-l bg-ink-900 text-ink-100 overflow-hidden shadow-lift">
            <div className="flex items-center gap-2 px-5 py-3 border-b border-white/10">
              <span className="size-2.5 rounded-full bg-begonia-400" />
              <span className="size-2.5 rounded-full bg-sun-400" />
              <span className="size-2.5 rounded-full bg-leaf-500" />
              <span className="ml-3 font-mono text-[12.5px] text-ink-300">signaux détectés — flux SSE</span>
              {running && !finished && <span className="ml-auto text-[12px] font-mono text-cerulean-300 flex items-center gap-2"><span className="size-2 rounded-full bg-cerulean-300 animate-pulse-dot" /> en direct</span>}
            </div>
            <div ref={logRef} className="console-scroll max-h-[380px] overflow-auto px-5 py-4 font-mono text-[13px] leading-relaxed space-y-1.5">
              {signals.length === 0 && <div className="text-ink-300">Initialisation du robot…</div>}
              {signals.map((s, i) => (
                <div key={i} className="flex gap-3 animate-fade-up">
                  <span className={cx("mt-[7px] size-2 rounded-full shrink-0", CONF_DOT[s.confidence ?? "inferred_ai"])} title={s.confidence} />
                  <span>
                    <span className="text-cerulean-300">{s.label}</span>
                    {s.value && <span className="text-ink-100"> → {s.value}</span>}
                  </span>
                </div>
              ))}
            </div>
            <div className="px-5 py-2.5 border-t border-white/10 flex flex-wrap gap-4 text-[11.5px] text-ink-300 font-mono">
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-leaf-500" /> officiel vérifié</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-cerulean-500" /> extrait du web</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-iris-400" /> communautaire</span>
              <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-sun-400" /> déduit / IA</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
