"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { EntityCandidate, EntityKind, UserHints } from "@/schemas/entity";
import type { DiscoveryEvent, DiscoveryEvidence } from "@/schemas/evidence";
import type { AppBlueprint } from "@/schemas/blueprint";
import { streamSse } from "@/lib/client/sse";
import { Badge, Button, cx, Icon } from "./ui";
import { EntityTypeSelector } from "./EntityTypeSelector";
import { EntityAutocomplete } from "./EntityAutocomplete";
import { GlassBoxTimeline } from "./GlassBoxTimeline";
import { BlueprintStudio } from "./BlueprintStudio";
import { ProvisioningView } from "./ProvisioningView";

type Step = 1 | 2 | 3 | 4 | 5;
const STEPS: Array<{ n: Step; label: string }> = [
  { n: 1, label: "Profil" },
  { n: 2, label: "Identification" },
  { n: 3, label: "Enquête" },
  { n: 4, label: "Dossier" },
  { n: 5, label: "Création" },
];

export interface GbStatus {
  connected: boolean;
  connectedAt?: string;
}

export function Wizard() {
  const router = useRouter();
  const params = useSearchParams();
  const [step, setStep] = useState<Step>(1);
  const [kind, setKind] = useState<EntityKind>("enterprise");
  const [entity, setEntity] = useState<EntityCandidate>();
  const [events, setEvents] = useState<DiscoveryEvent[]>([]);
  const [evidence, setEvidence] = useState<DiscoveryEvidence>();
  const [blueprint, setBlueprint] = useState<AppBlueprint>();
  const [runId, setRunId] = useState<string>();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string>();
  const [gb, setGb] = useState<GbStatus>({ connected: false });
  const [toast, setToast] = useState<string>();
  const abortRef = useRef<AbortController | null>(null);

  const refreshGb = useCallback(async () => {
    const r = await fetch("/api/goodbarber/status", { cache: "no-store" }).then((x) => x.json()).catch(() => ({ connected: false }));
    setGb(r);
  }, []);

  // Retour d'OAuth (?run=…&gb_connected=1) : restauration du dossier
  useEffect(() => {
    refreshGb();
    const run = params.get("run");
    const gbErr = params.get("gb_error");
    if (gbErr) setToast(`Connexion GoodBarber : ${gbErr}`);
    if (params.get("gb_connected")) setToast("Compte GoodBarber connecté ✓ (OAuth 2.1 + PKCE)");
    if (run) {
      fetch(`/api/runs/${encodeURIComponent(run)}`)
        .then((r) => (r.ok ? r.json() : undefined))
        .then((rec) => {
          if (rec?.blueprint && rec?.evidence) {
            setRunId(rec.runId);
            setEvidence(rec.evidence);
            setBlueprint(rec.blueprint);
            setEntity(rec.evidence.entity);
            setKind(rec.evidence.entity.kind);
            setStep(params.get("provision") ? 5 : 4);
          }
        })
        .catch(() => undefined);
    }
    if (run || gbErr || params.get("gb_connected")) router.replace("/", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(undefined), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const launch = useCallback(async (e: EntityCandidate, hints?: UserHints) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setEntity(e);
    setEvents([]);
    setEvidence(undefined);
    setBlueprint(undefined);
    setError(undefined);
    setRunning(true);
    setStep(3);
    try {
      await streamSse<DiscoveryEvent | { type: "run"; runId: string }>(
        "/api/discover",
        { entity: e, hints },
        (ev) => {
          if (ev.type === "run") return setRunId(ev.runId);
          setEvents((prev) => [...prev, ev]);
          if (ev.type === "evidence") setEvidence(ev.evidence);
          if (ev.type === "blueprint") setBlueprint(ev.blueprint as AppBlueprint);
          if (ev.type === "error") setError(ev.message);
        },
        ac.signal,
      );
    } catch (err) {
      if ((err as Error).name !== "AbortError") setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  }, []);

  const connectGb = useCallback(
    (afterRun?: string, provision?: boolean) => {
      const returnTo = afterRun ? `/?run=${encodeURIComponent(afterRun)}${provision ? "&provision=1" : ""}` : "/";
      window.location.href = `/api/goodbarber/oauth/start?returnTo=${encodeURIComponent(returnTo)}`;
    },
    [],
  );

  const disconnectGb = useCallback(async () => {
    await fetch("/api/goodbarber/status", { method: "DELETE" });
    refreshGb();
  }, [refreshGb]);

  const restart = () => {
    abortRef.current?.abort();
    setStep(1);
    setEntity(undefined);
    setEvents([]);
    setEvidence(undefined);
    setBlueprint(undefined);
    setRunId(undefined);
  };

  const canGo = (n: Step) => n <= 2 || (n === 3 && events.length > 0) || (n === 4 && !!blueprint) || (n === 5 && !!blueprint && gb.connected);

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 bg-white/85 backdrop-blur-md border-b border-ink-100">
        <div className="mx-auto max-w-[1320px] px-5 lg:px-8 h-[68px] flex items-center gap-6">
          <button onClick={restart} className="flex items-center gap-2.5 shrink-0 cursor-pointer" aria-label="Recommencer">
            <Logo />
            <span className="leading-tight text-left">
              <span className="block font-display font-extrabold text-[17px] text-ink-850">Éclaireur</span>
              <span className="block text-[11.5px] text-ink-600 font-bold tracking-wide">pour GoodBarber</span>
            </span>
          </button>
          <nav aria-label="Étapes" className="hidden md:flex items-center gap-1 mx-auto">
            {STEPS.map((s, i) => {
              const active = s.n === step;
              const done = s.n < step;
              return (
                <div key={s.n} className="flex items-center">
                  <button
                    disabled={!canGo(s.n)}
                    onClick={() => setStep(s.n)}
                    aria-current={active ? "step" : undefined}
                    className={cx(
                      "flex items-center gap-2 rounded-full pl-1.5 pr-3.5 h-9 text-[13.5px] font-display font-bold transition cursor-pointer disabled:cursor-default",
                      active ? "bg-ink-850 text-white" : done ? "text-ink-850 hover:bg-ink-50" : "text-ink-600",
                    )}
                  >
                    <span className={cx("grid place-items-center size-6 rounded-full text-[12px]", active ? "bg-cerulean-500 text-white" : done ? "bg-cerulean-40 text-cerulean-700" : "bg-ink-50 text-ink-600")}>
                      {done ? <Icon name="check" size={13} strokeWidth={3} /> : s.n}
                    </span>
                    {s.label}
                  </button>
                  {i < STEPS.length - 1 && <span className="w-5 h-px bg-ink-200 mx-0.5" />}
                </div>
              );
            })}
          </nav>
          <div className="ml-auto md:ml-0 shrink-0">
            {gb.connected ? (
              <div className="flex items-center gap-2">
                <Badge tone="green" className="h-8 px-3">
                  <span className="size-2 rounded-full bg-leaf-500" /> GoodBarber connecté
                </Badge>
                <button onClick={disconnectGb} className="text-ink-600 hover:text-begonia-700 p-1.5 cursor-pointer" title="Se déconnecter de GoodBarber" aria-label="Se déconnecter de GoodBarber">
                  <Icon name="logout" size={18} />
                </button>
              </div>
            ) : (
              <Button variant="secondary" size="s" onClick={() => connectGb(runId)}>
                <Icon name="plug" size={16} /> Connecter GoodBarber
              </Button>
            )}
          </div>
        </div>
      </header>

      {toast && (
        <div role="status" className="fixed top-20 left-1/2 -translate-x-1/2 z-40 bg-ink-850 text-white rounded-full px-5 py-2.5 text-[14px] font-bold shadow-lift animate-fade-up">
          {toast}
        </div>
      )}

      <main className="flex-1">
        {step === 1 && (
          <EntityTypeSelector
            onSelect={(k) => {
              setKind(k);
              setStep(2);
            }}
          />
        )}
        {step === 2 && <EntityAutocomplete kind={kind} onKindChange={setKind} onBack={() => setStep(1)} onLaunch={launch} />}
        {step === 3 && (
          <GlassBoxTimeline
            entity={entity}
            events={events}
            running={running}
            error={error}
            hasBlueprint={!!blueprint}
            onOpenBlueprint={() => setStep(4)}
            onRetry={() => entity && launch(entity)}
          />
        )}
        {step === 4 && blueprint && evidence && (
          <BlueprintStudio
            blueprint={blueprint}
            evidence={evidence}
            onBlueprintChange={setBlueprint}
            gbConnected={gb.connected}
            onCreate={() => (gb.connected ? setStep(5) : connectGb(blueprint.runId, true))}
            onBack={() => setStep(3)}
          />
        )}
        {step === 5 && blueprint && <ProvisioningView blueprint={blueprint} onBack={() => setStep(4)} onReconnect={() => connectGb(blueprint.runId, true)} />}
      </main>

      <footer className="border-t border-ink-100 bg-white">
        <div className="mx-auto max-w-[1320px] px-5 lg:px-8 py-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-ink-600">
          <span>Données : Annuaire des Entreprises (INSEE/SIRENE, RNA), API Géo, Annuaire Service-Public, OpenAgenda, OpenStreetMap, Wikipédia.</span>
          <span className="ml-auto">Création réelle via le serveur MCP officiel GoodBarber v2 · OAuth 2.1 + PKCE</span>
        </div>
      </footer>
    </div>
  );
}

function Logo() {
  return (
    <svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true">
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#15A0DA" />
          <stop offset="1" stopColor="#006792" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill="url(#lg)" />
      <circle cx="18" cy="18" r="8.5" fill="none" stroke="#fff" strokeWidth="3" />
      <path d="M24.5 24.5 30 30" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="18" cy="18" r="3" fill="#FE6C75" />
    </svg>
  );
}
