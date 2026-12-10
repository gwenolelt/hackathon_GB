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
  const [latency, setLatency] = useState<number>();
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
      const t0 = performance.now();
      try {
        const sp = new URLSearchParams({ kind, q });
        if (location.trim()) sp.set("location", location.trim());
        const r = await fetch(`/api/entities/search?${sp}`).then((x) => x.json());
        if (id !== reqId.current) return;
        setResults(r.results ?? []);
        setLatency(Math.round(performance.now() - t0));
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
            <div className="eyebrow">Étape 2 · Identification</div>
            <h1 className="mt-1 text-[34px] md:text-[40px] font-extrabold">{manual ? "Décrivez votre projet" : "Quelle structure créons-nous ?"}</h1>
          </div>
          <div role="tablist" aria-label="Profil" className="flex bg-white rounded-full p-1 shadow-soft">
            {(["enterprise", "association", "public_body", "custom"] as EntityKind[]).map((k) => (
              <button
                key={k}
                role="tab"
                aria-selected={k === kind}
                onClick={() => onKindChange(k)}
                className={cx("h-9 px-3.5 rounded-full text-[13px] font-display font-bold transition cursor-pointer flex items-center gap-1.5", k === kind ? "bg-ink-850 text-white" : "text-ink-710 hover:bg-ink-50")}
              >
                <Icon name={KIND_META[k].icon} size={15} /> {KIND_META[k].label}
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
                {loading && <Spinner className="text-cerulean-600" />}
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
                      className={cx("w-full text-left rounded-m px-4 py-3.5 flex gap-4 items-start transition cursor-pointer", i === active ? "bg-cerulean-40" : "hover:bg-mist")}
                    >
                      <span className={cx("grid place-items-center size-11 rounded-m shrink-0", r.activeStatus === "closed" ? "bg-ink-50 text-ink-500" : "bg-white text-cerulean-700 shadow-soft")}>
                        <Icon name={meta.icon} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-extrabold text-[16px] text-ink-850">{r.displayName}</span>
                          {r.activeStatus === "closed" && <Badge tone="red">Fermée</Badge>}
                          {r.collectivityLevel && <Badge tone="purple">{r.collectivityLevel}</Badge>}
                        </span>
                        {r.legalName && r.legalName.toLowerCase() !== r.displayName.toLowerCase() && <span className="block text-[13px] text-ink-600">{r.legalName}</span>}
                        <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-ink-710">
                          {(r.city || r.postalCode) && (
                            <span className="inline-flex items-center gap-1">
                              <Icon name="pin" size={14} /> {[r.postalCode, r.city].filter(Boolean).join(" ")}
                            </span>
                          )}
                          {r.nafLabel && <span>{r.nafLabel}</span>}
                          {r.population ? <span>{r.population.toLocaleString("fr-FR")} hab.</span> : null}
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          {r.siren && <Badge>SIREN {r.siren}</Badge>}
                          {r.rna && <Badge>RNA {r.rna}</Badge>}
                          {r.inseeCode && !r.siren && <Badge>INSEE {r.inseeCode}</Badge>}
                          {r.openEstablishmentsCount > 1 && <Badge tone="blue">{r.openEstablishmentsCount.toLocaleString("fr-FR")} établissements</Badge>}
                          {r.officialLabels.slice(0, 3).map((l) => (
                            <Badge key={l} tone="green">
                              {l}
                            </Badge>
                          ))}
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
            {latency !== undefined && results.length > 0 && (
              <div className="px-4 pt-1 pb-2 text-[12px] text-ink-600 flex items-center gap-1.5">
                <Icon name="bolt" size={13} /> {results.length} résultats · bases publiques en {latency} ms · ↑↓ puis Entrée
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
              <span className="grid place-items-center size-14 rounded-l bg-cerulean-40 text-cerulean-700 shrink-0">
                <Icon name={meta.icon} size={28} />
              </span>
              <div className="flex-1 min-w-0">
                <div className="eyebrow flex items-center gap-1.5">
                  <Icon name="shield" size={13} /> Fiche d&apos;identité officielle {enriching && <Spinner className="ml-1 size-3" />}
                </div>
                <h2 className="text-[24px] font-extrabold">{selected.displayName}</h2>
                <p className="text-ink-710">{[selected.address, selected.nafLabel].filter(Boolean).join(" · ")}</p>
              </div>
              <Button variant="ghost" size="s" onClick={() => setSelected(undefined)}>
                Changer
              </Button>
            </div>
            <dl className="mt-5 grid sm:grid-cols-3 gap-3 text-[14px]">
              {[
                ["Identifiant", selected.siren ? `SIREN ${selected.siren}` : selected.rna ? `RNA ${selected.rna}` : selected.inseeCode ? `INSEE ${selected.inseeCode}` : "—"],
                ["Établissements ouverts", String(selected.openEstablishmentsCount || 1)],
                ["Statut", selected.activeStatus === "active" ? "En activité" : selected.activeStatus === "closed" ? "Fermée" : "Inconnu"],
                ...(selected.population ? [["Population", `${selected.population.toLocaleString("fr-FR")} hab.`]] : []),
                ...(selected.officialWebsite ? [["Site officiel", selected.officialWebsite.replace(/^https?:\/\//, "")]] : []),
                ...(selected.officialPhone ? [["Téléphone", selected.officialPhone]] : []),
                ...(selected.electedOfficials?.[0] ? [["Exécutif", `${selected.electedOfficials[0].name} (${selected.electedOfficials[0].role})`]] : []),
                ...(selected.creationDate ? [["Création", new Date(selected.creationDate).toLocaleDateString("fr-FR")]] : []),
              ].map(([k, v]) => (
                <div key={k} className="rounded-m bg-mist px-4 py-3">
                  <dt className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">{k}</dt>
                  <dd className="font-bold text-ink-850 truncate" title={v}>
                    {v}
                  </dd>
                </div>
              ))}
            </dl>
            {selected.officialLabels.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5">
                {selected.officialLabels.map((l) => (
                  <Badge key={l} tone="green">
                    <Icon name="check" size={12} strokeWidth={3} /> {l}
                  </Badge>
                ))}
              </div>
            )}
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
            <span className="grid place-items-center size-9 rounded-full bg-begonia-50 text-begonia-700">
              <Icon name="bolt" size={18} />
            </span>
            <span className="flex-1">
              <span className="block font-display font-bold text-ink-850">Boostez le robot {kind === "custom" ? "" : "(facultatif)"}</span>
              <span className="block text-[13.5px] text-ink-600">Site, Instagram, Facebook, menu PDF, description libre : chaque indice améliore le score de personnalisation.</span>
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
          <p className="text-[13.5px] text-ink-600 flex items-center gap-2 max-w-[460px]">
            <Icon name="shield" size={16} className="text-emerald-600 shrink-0" /> Aucune donnée inventée : chaque information sera sourcée et marquée de son niveau de confiance.
          </p>
          <Button
            size="l"
            disabled={manual ? !manualName.trim() : !selected || enriching}
            onClick={() => (manual ? launchManual() : selected && onLaunch(selected, hints()))}
          >
            <Icon name="radar" /> Lancer l&apos;enquête
          </Button>
        </div>
      </div>
    </section>
  );
}
