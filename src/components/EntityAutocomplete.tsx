"use client";
import { useEffect, useRef, useState } from "react";
import type { EntityCandidate, EntityKind, UserHints } from "@/schemas/entity";
import { Badge, Button, cx, Icon, Spinner } from "./ui";

const KIND_META: Record<EntityKind, { label: string; placeholder: string; icon: string; idLabel: string }> = {
  enterprise: { label: "Entreprise", placeholder: "Nom de l'entreprise, enseigne ou SIREN…", icon: "building", idLabel: "SIREN" },
  association: { label: "Association", placeholder: "Nom de l'association ou numéro RNA (W…)", icon: "heart", idLabel: "RNA" },
  public_body: { label: "Organisme public", placeholder: "Commune, code postal, intercommunalité…", icon: "landmark", idLabel: "INSEE" },
  custom: { label: "Autre projet", placeholder: "", icon: "sparkles", idLabel: "" },
};

export function EntityAutocomplete({
  kind,
  onKindChange,
  onBack,
  onLaunch,
}: {
  kind: EntityKind;
  onKindChange: (k: EntityKind) => void;
  onBack: () => void;
  onLaunch: (e: EntityCandidate, hints?: UserHints) => void;
}) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [results, setResults] = useState<EntityCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [active, setActive] = useState(0);
  const [selected, setSelected] = useState<EntityCandidate>();
  const [enriching, setEnriching] = useState(false);
  const [manual, setManual] = useState(kind === "custom");
  const [boostOpen, setBoostOpen] = useState(kind === "custom");
  const [urls, setUrls] = useState("");
  const [description, setDescription] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualCity, setManualCity] = useState("");
  const reqId = useRef(0);

  useEffect(() => {
    setManual(kind === "custom");
    if (kind === "custom") setBoostOpen(true);
    setResults([]);
    setSelected(undefined);
    setSearched(false);
  }, [kind]);

  // Auto-complétion : debounce 250 ms, ≥ 2 caractères, réponses périmées ignorées
  useEffect(() => {
    if (manual || kind === "custom") return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setSearched(false);
      return;
    }
    const id = ++reqId.current;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const sp = new URLSearchParams({ kind, q });
        if (location.trim()) sp.set("location", location.trim());
        const r = await fetch(`/api/entities/search?${sp}`).then((x) => x.json());
        if (id !== reqId.current) return;
        setResults(r.results ?? []);
        setActive(0);
        setSearched(true);
      } catch {
        if (id === reqId.current) setResults([]);
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query, location, kind, manual]);

  async function select(c: EntityCandidate) {
    setSelected(c);
    setResults([]);
    setEnriching(true);
    try {
      const r = await fetch("/api/entities/enrich", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(c) }).then((x) => x.json());
      if (r.entity) setSelected(r.entity);
    } finally {
      setEnriching(false);
    }
  }

  function hints(): UserHints {
    const list = urls
      .split(/[\s,;]+/)
      .map((u) => u.trim())
      .filter(Boolean)
      .map((u) => (/^https?:\/\//.test(u) ? u : `https://${u}`));
    if (pdfUrl.trim()) list.push(/^https?:\/\//.test(pdfUrl.trim()) ? pdfUrl.trim() : `https://${pdfUrl.trim()}`);
    return { urls: list, description: description.trim() || undefined, uploadedPdfNames: [] };
  }

  function launchManual() {
    const name = manualName.trim();
    if (!name) return;
    const e: EntityCandidate = {
      id: `manual:${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      kind,
      displayName: name,
      city: manualCity.trim() || undefined,
      activeStatus: "unknown",
      openEstablishmentsCount: 0,
      officialLabels: [],
      rawSource: "manual",
    };
    onLaunch(e, hints());
  }

  const meta = KIND_META[kind];

  return (
    <section className="hero-grid">
      <div className="mx-auto max-w-[920px] px-5 lg:px-8 pt-10 pb-20">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-ink-600 hover:text-ink-850 cursor-pointer">
          <Icon name="arrowLeft" size={16} /> Changer de profil
        </button>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[32px] md:text-[36px] font-extrabold">{manual ? "Décrivez votre projet" : "Quelle structure créons-nous ?"}</h1>
          </div>
          <div role="tablist" aria-label="Profil" className="flex bg-white border border-ink-100 rounded-full p-1">
            {(["enterprise", "association", "public_body", "custom"] as EntityKind[]).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={k === kind}
                onClick={() => onKindChange(k)}
                className={cx("h-9 px-3.5 rounded-full text-[13px] font-display font-bold transition cursor-pointer flex items-center gap-1.5", k === kind ? "bg-ink-850 text-white" : "text-ink-710 hover:bg-ink-50")}
              >
                {KIND_META[k].label}
              </button>
            ))}
          </div>
        </div>

        {!manual && !selected && (
          <div className="mt-7 card p-2 relative">
            <div className="flex flex-col sm:flex-row gap-2">
              <label className="flex-1 flex items-center gap-3 px-4 h-14 rounded-m bg-mist focus-within:bg-white focus-within:shadow-glow transition">
                <Icon name="search" className="text-ink-500" />
                <span className="sr-only">Recherche</span>
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
                    if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
                    if (e.key === "Enter" && results[active]) select(results[active]);
                  }}
                  placeholder={meta.placeholder}
                  role="combobox"
                  aria-expanded={results.length > 0}
                  aria-controls="entity-results"
                  aria-autocomplete="list"
                  className="flex-1 bg-transparent outline-none text-[17px] font-bold font-display placeholder:font-sans placeholder:font-normal placeholder:text-ink-600"
                />
                {loading && <Spinner className="text-ink-500" />}
              </label>
              <label className="sm:w-[220px] flex items-center gap-2.5 px-4 h-14 rounded-m bg-mist focus-within:bg-white focus-within:shadow-glow transition">
                <Icon name="pin" size={18} className="text-ink-500" />
                <span className="sr-only">Ville ou code postal</span>
                <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Ville ou CP (option.)" className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-ink-600" />
              </label>
            </div>

            {results.length > 0 && (
              <ul id="entity-results" role="listbox" className="mt-2 max-h-[460px] overflow-auto">
                {results.map((r, i) => (
                  <li key={r.id} role="option" aria-selected={i === active}>
                    <button
                      onMouseEnter={() => setActive(i)}
                      onClick={() => select(r)}
                      className={cx("w-full text-left rounded-m px-4 py-3 transition cursor-pointer", i === active ? "bg-ink-50" : "hover:bg-mist")}
                    >
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-[16px] text-ink-850">{r.displayName}</span>
                          {r.activeStatus === "closed" && <Badge tone="red">Fermée</Badge>}
                        </span>
                        <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13.5px] text-ink-600">
                          {(r.city || r.postalCode) && <span>{[r.postalCode, r.city].filter(Boolean).join(" ")}</span>}
                          {r.nafLabel && <span>{r.nafLabel}</span>}
                          {r.siren && <span>SIREN {r.siren}</span>}
                          {r.rna && <span>RNA {r.rna}</span>}
                          {r.inseeCode && !r.siren && <span>INSEE {r.inseeCode}</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {searched && !loading && results.length === 0 && (
              <div className="px-4 py-5 text-ink-710 flex flex-wrap items-center gap-3">
                <Icon name="info" className="text-cerulean-600" /> Aucun résultat dans les bases publiques.
                <button onClick={() => { setManual(true); setManualName(query); setBoostOpen(true); }} className="font-bold text-cerulean-700 hover:underline cursor-pointer">
                  Continuer en saisie libre →
                </button>
              </div>
            )}
          </div>
        )}

        {manual && (
          <div className="mt-7 card p-6 grid sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-[13px] font-bold text-ink-710">Nom du projet *</span>
              <input value={manualName} onChange={(e) => setManualName(e.target.value)} placeholder="Ex. Festival Jazz in Aiacciu" className="mt-1.5 w-full h-12 px-4 rounded-m bg-mist outline-none focus:bg-white focus:shadow-glow font-bold" />
            </label>
            <label className="block">
              <span className="text-[13px] font-bold text-ink-710">Ville</span>
              <input value={manualCity} onChange={(e) => setManualCity(e.target.value)} placeholder="Ex. Ajaccio" className="mt-1.5 w-full h-12 px-4 rounded-m bg-mist outline-none focus:bg-white focus:shadow-glow" />
            </label>
            {kind !== "custom" && (
              <button onClick={() => setManual(false)} className="sm:col-span-2 text-left text-[14px] font-bold text-cerulean-700 hover:underline cursor-pointer">
                ← Revenir à la recherche dans les bases publiques
              </button>
            )}
          </div>
        )}

        {selected && (
          <div className="mt-7 card p-6 animate-fade-up">
            <div className="flex items-start gap-4">
              <div className="flex-1 min-w-0">
                <h2 className="text-[24px] font-extrabold">
                  {selected.displayName} {enriching && <Spinner className="ml-1 size-3" />}
                </h2>
                <p className="text-ink-710">{[selected.address, selected.nafLabel].filter(Boolean).join(" · ")}</p>
                <p className="mt-1 text-[13.5px] text-ink-600">
                  {[selected.siren ? `SIREN ${selected.siren}` : selected.rna ? `RNA ${selected.rna}` : selected.inseeCode ? `INSEE ${selected.inseeCode}` : undefined, selected.officialWebsite?.replace(/^https?:\/\//, "")].filter(Boolean).join(" · ")}
                </p>
              </div>
              <Button variant="ghost" size="s" onClick={() => setSelected(undefined)}>
                Changer
              </Button>
            </div>
            {selected.activeStatus === "closed" && (
              <p className="mt-4 rounded-m bg-begonia-50 text-begonia-700 px-4 py-3 text-[14px] font-bold flex gap-2 items-center">
                <Icon name="alert" size={18} /> Cette structure est déclarée fermée : vérifiez qu&apos;il s&apos;agit bien de la bonne fiche.
              </p>
            )}
          </div>
        )}

        {/* Boostez le robot : indices facultatifs */}
        <div className="mt-5 card overflow-hidden">
          <button onClick={() => setBoostOpen((o) => !o)} aria-expanded={boostOpen} className="w-full flex items-center gap-3 px-6 py-4 text-left cursor-pointer hover:bg-mist/60">
            <span className="flex-1">
              <span className="block font-display font-bold text-ink-850">Ajouter des liens {kind === "custom" ? "" : "(facultatif)"}</span>
              <span className="block text-[13.5px] text-ink-600">Site, réseaux sociaux, PDF, description.</span>
            </span>
            <Icon name="chevronDown" className={cx("text-ink-500 transition", boostOpen && "rotate-180")} />
          </button>
          {boostOpen && (
            <div className="px-6 pb-6 grid gap-4">
              <label className="block">
                <span className="text-[13px] font-bold text-ink-710">Liens connus (site, réseaux sociaux, billetterie…)</span>
                <textarea value={urls} onChange={(e) => setUrls(e.target.value)} rows={2} placeholder="https://… ; instagram.com/…" className="mt-1.5 w-full px-4 py-3 rounded-m bg-mist outline-none focus:bg-white focus:shadow-glow resize-none" />
              </label>
              <div className="grid sm:grid-cols-2 gap-4">
                <label className="block">
                  <span className="text-[13px] font-bold text-ink-710">Lien d&apos;un PDF (menu, tarifs, programme)</span>
                  <input value={pdfUrl} onChange={(e) => setPdfUrl(e.target.value)} placeholder="https://…/carte.pdf" className="mt-1.5 w-full h-12 px-4 rounded-m bg-mist outline-none focus:bg-white focus:shadow-glow" />
                </label>
                <label className="block">
                  <span className="text-[13px] font-bold text-ink-710">Décrivez l&apos;activité en une phrase</span>
                  <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex. Pâtisserie corse artisanale, canistrelli & fiadone" className="mt-1.5 w-full h-12 px-4 rounded-m bg-mist outline-none focus:bg-white focus:shadow-glow" />
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <span />
          <Button
            size="l"
            disabled={manual ? !manualName.trim() : !selected || enriching}
            onClick={() => (manual ? launchManual() : selected && onLaunch(selected, hints()))}
          >
            Lancer l&apos;enquête
          </Button>
        </div>
      </div>
    </section>
  );
}
