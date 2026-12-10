"use client";
import { useState } from "react";
import type { AppBlueprint, BlueprintSection, GapPrompt } from "@/schemas/blueprint";
import type { DiscoveryEvidence } from "@/schemas/evidence";
import { Badge, Button, cx, Icon, PRESENCE_DESC, PRESENCE_LABELS, ProvenanceBadge, SectionTitle, Spinner } from "./ui";
import { PhoneMockup } from "./PhoneMockup";

const TYPE_META: Record<BlueprintSection["goodbarberType"], { label: string; icon: string }> = {
  article: { label: "Articles", icon: "file" },
  map: { label: "Carte (Map)", icon: "pin" },
  event: { label: "Agenda", icon: "calendar" },
  photo: { label: "Galerie photos", icon: "image" },
  video: { label: "Vidéos", icon: "video" },
  shop: { label: "Boutique / Catalogue", icon: "shop" },
  about: { label: "À propos", icon: "info" },
  form: { label: "Formulaire", icon: "form" },
  custom_code: { label: "Custom Code", icon: "code" },
};

const SCORE_PARTS: Array<{ key: keyof AppBlueprint["personalizationScore"]["breakdown"]; label: string }> = [
  { key: "official", label: "Données officielles" },
  { key: "brandVisual", label: "Identité visuelle" },
  { key: "mobileStructure", label: "Structure mobile" },
  { key: "realContent", label: "Contenus réels" },
  { key: "localAndLive", label: "Local & flux vivants" },
];

const COPILOT_SUGGESTIONS = ["Passe en tutoiement", "Mets une couleur principale verte", "Ajoute une rubrique Galerie", "Mode sombre", "Retire le custom code"];

function blueprintImageUrls(bp: AppBlueprint): string[] {
  return [...new Set([
    bp.brandDna.heroImageUrl,
    ...bp.brandDna.galleryUrls,
    ...bp.sections.flatMap((section) => section.items.flatMap((item) => [
      item.imageUrl,
      ...(item.blocks ?? []).filter((block) => block.kind === "photo").map((block) => block.image),
    ])),
  ].filter((url): url is string => Boolean(url)))];
}

export function BlueprintStudio({
  blueprint: bp,
  evidence: ev,
  onBlueprintChange,
  gbConnected,
  onCreate,
  onBack,
}: {
  blueprint: AppBlueprint;
  evidence: DiscoveryEvidence;
  onBlueprintChange: (bp: AppBlueprint) => void;
  gbConnected: boolean;
  onCreate: () => void;
  onBack: () => void;
}) {
  const [copilotInput, setCopilotInput] = useState("");
  const [copilotBusy, setCopilotBusy] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [copilotMsg, setCopilotMsg] = useState<string>();

  async function refine(body: Record<string, unknown>): Promise<{ ok: boolean; message?: string }> {
    const r = await fetch("/api/blueprint/refine", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ runId: bp.runId, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (j.blueprint) onBlueprintChange(j.blueprint);
    return { ok: r.ok, message: j.message ?? j.error };
  }

  async function sendCopilot(text: string) {
    if (!text.trim()) return;
    setCopilotBusy(true);
    setCopilotMsg(undefined);
    const r = await refine({ instruction: text.trim() });
    setCopilotMsg(r.message);
    setCopilotBusy(false);
    if (r.ok) setCopilotInput("");
  }

  const score = bp.personalizationScore;
  const p = bp.brandDna.palette;
  const imageUrls = blueprintImageUrls(bp);

  function moveGalleryImage(url: string, direction: -1 | 1) {
    const gallery = [...bp.brandDna.galleryUrls];
    const index = gallery.indexOf(url);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= gallery.length) return;
    [gallery[index], gallery[nextIndex]] = [gallery[nextIndex], gallery[index]];
    onBlueprintChange({ ...bp, brandDna: { ...bp.brandDna, galleryUrls: gallery } });
  }

  function removeImage(url: string) {
    const heroWasRemoved = bp.brandDna.heroImageUrl === url;
    onBlueprintChange({
      ...bp,
      brandDna: {
        ...bp.brandDna,
        heroImageUrl: heroWasRemoved ? undefined : bp.brandDna.heroImageUrl,
        heroProvenance: heroWasRemoved ? undefined : bp.brandDna.heroProvenance,
        galleryUrls: bp.brandDna.galleryUrls.filter((image) => image !== url),
      },
      sections: bp.sections.map((section) => ({
        ...section,
        items: section.items.map((item) => ({
          ...item,
          imageUrl: item.imageUrl === url ? undefined : item.imageUrl,
          blocks: item.blocks?.filter((block) => !(block.kind === "photo" && block.image === url)),
        })),
      })),
    });
  }

  function setHeroImage(url: string) {
    const asset = ev.visualRaw.candidateAssets.find((candidate) => candidate.url === url);
    onBlueprintChange({
      ...bp,
      brandDna: {
        ...bp.brandDna,
        heroImageUrl: url,
        heroProvenance: asset?.provenance,
      },
    });
  }

  function addToGallery(url: string) {
    if (bp.brandDna.galleryUrls.includes(url)) return;
    onBlueprintChange({
      ...bp,
      brandDna: { ...bp.brandDna, galleryUrls: [...bp.brandDna.galleryUrls, url] },
    });
  }

  return (
    <section className="mx-auto max-w-[1320px] px-5 lg:px-8 pt-8 pb-20">
      <button onClick={onBack} className="inline-flex items-center gap-1.5 text-[14px] font-bold text-ink-600 hover:text-ink-850 cursor-pointer">
        <Icon name="arrowLeft" size={16} /> Revoir l&apos;enquête
      </button>

      <div className="mt-3 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_360px] gap-7 items-start">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 min-w-0">
          {/* En-tête du dossier */}
          <div className="card p-6 md:p-7 relative overflow-hidden">
            <div className="absolute -right-16 -top-16 size-56 rounded-full opacity-[0.12]" style={{ background: p.primary }} />
            <div className="eyebrow">Étape 4 · Dossier d&apos;hyper-personnalisation · v{bp.version}</div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <h1 className="text-[32px] md:text-[38px] font-extrabold">{bp.appName}</h1>
              <Badge tone="dark">{bp.businessLabel}</Badge>
              <Badge tone={bp.synthesisMode === "llm" ? "purple" : "neutral"} title={bp.synthesisMode === "llm" ? "Rédaction assistée par Claude, sources citées" : "Règles métier déterministes"}>
                <Icon name={bp.synthesisMode === "llm" ? "sparkles" : "layers"} size={12} /> {bp.synthesisMode === "llm" ? "Synthèse Claude" : "Synthèse déterministe"}
              </Badge>
            </div>
            <p className="mt-1.5 text-[17px] text-ink-710">{bp.tagline}</p>
            <div className="mt-5 grid md:grid-cols-[auto_1fr] gap-5 items-center">
              <PresenceMeter level={bp.onlinePresenceLevel} />
              <p className="text-[14.5px] text-ink-710 leading-relaxed">
                <span className="font-display font-bold text-ink-850">Stratégie : </span>
                {bp.presenceStrategy}
              </p>
            </div>
            <div className="mt-5 flex flex-wrap gap-2 text-[13px]">
              <Badge tone="blue">Starter GoodBarber : {bp.goodbarberTarget.starter}</Badge>
              <Badge tone="blue">Registre : {bp.goodbarberTarget.register}</Badge>
              <Badge tone="blue">Navigation : {bp.goodbarberTarget.recommendedMenuType.replace(/_/g, " ")}</Badge>
              <Badge tone="blue">{bp.goodbarberTarget.appType === "ecommerce" ? "App e-commerce" : "App de contenu"}</Badge>
            </div>
          </div>

          {/* Score + Smart Gap Prompts */}
          <div className="card p-6 md:p-7">
            <SectionTitle icon="star" eyebrow="Score de personnalisation" title="Ce que nous savons vraiment de cette structure" />
            <div className="grid md:grid-cols-[180px_1fr] gap-7 items-center">
              <ScoreRing value={score.total} />
              <div className="grid gap-3">
                {SCORE_PARTS.map((s) => (
                  <div key={s.key}>
                    <div className="flex justify-between text-[13.5px] font-bold">
                      <span className="text-ink-710">{s.label}</span>
                      <span className="tabular-nums text-ink-850">{score.breakdown[s.key]}/20</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-ink-50 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-r from-cerulean-500 to-cerulean-700 transition-all duration-700" style={{ width: `${(score.breakdown[s.key] / 20) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            {score.gapPrompts.length > 0 && (
              <div className="mt-6 pt-5 border-t border-ink-100">
                <h4 className="font-display font-bold text-ink-850 flex items-center gap-2">
                  <Icon name="bolt" size={18} className="text-begonia-500" /> Smart Gap Prompts — 3 actions pour gagner des points
                </h4>
                <div className="mt-3 grid gap-3">
                  {score.gapPrompts.map((g) => (
                    <GapPromptRow key={g.id} gap={g} onSubmit={(value) => refine({ gapId: g.id, value })} />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Brand DNA */}
          <div className="card p-6 md:p-7">
            <SectionTitle
              icon="palette"
              eyebrow="Brand DNA"
              title={bp.brandDna.isNoBrandRescue ? "Identité générée (No-Brand Rescue)" : "Identité visuelle extraite"}
              right={p.wasAutoHealed ? <Badge tone="green"><Icon name="shield" size={12} /> Auto-corrigée WCAG AA</Badge> : <Badge tone="green"><Icon name="check" size={12} /> Conforme WCAG AA</Badge>}
            />
            <div className="grid lg:grid-cols-2 gap-6">
              <div>
                <div className="text-[13px] font-bold text-ink-600 uppercase tracking-wide mb-2">Palette accessible ({p.mode === "dark" ? "sombre" : "claire"})</div>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    ["Primaire", p.primary],
                    ["Secondaire", p.secondary],
                    ["Accent", p.accent],
                    ["Fond", p.background],
                    ["Surface", p.surface],
                    ["Texte", p.textPrimary],
                    ["Texte 2", p.textSecondary],
                    ["Sur primaire", p.textOnPrimary],
                  ].map(([label, hex]) => (
                    <div key={label}>
                      <div className="h-14 rounded-m border border-ink-100" style={{ background: hex }} />
                      <div className="mt-1 text-[11.5px] font-bold text-ink-710 leading-tight">{label}</div>
                      <div className="text-[11px] font-mono text-ink-600 uppercase">{hex}</div>
                    </div>
                  ))}
                </div>
                {p.rawExtractedPrimary && p.rawExtractedPrimary.toLowerCase() !== p.primary.toLowerCase() && (
                  <div className="mt-4 flex items-center gap-3 rounded-m bg-mist px-4 py-3 text-[13.5px]">
                    <span className="size-8 rounded-s border border-ink-100" style={{ background: p.rawExtractedPrimary }} title={p.rawExtractedPrimary} />
                    <Icon name="arrowRight" size={16} className="text-ink-500" />
                    <span className="size-8 rounded-s border border-ink-100" style={{ background: p.primary }} title={p.primary} />
                    <span className="text-ink-710">Teinte d&apos;origine conservée, luminosité ajustée (OKLCH) pour le contraste.</span>
                  </div>
                )}
              </div>
              <div>
                <div className="text-[13px] font-bold text-ink-600 uppercase tracking-wide mb-2">Contrastes vérifiés</div>
                <ul className="grid gap-1.5 text-[13.5px]">
                  {[
                    ["Texte / fond", p.contrastRatios.textOnBackground, 4.5],
                    ["Texte / surface", p.contrastRatios.textOnSurface, 4.5],
                    ["Texte sur primaire", p.contrastRatios.textOnPrimary, 4.5],
                    ["Primaire / fond (UI)", p.contrastRatios.primaryOnBackground, 3],
                    ["Texte secondaire / fond", p.contrastRatios.textSecondaryOnBackground, 4.5],
                  ].map(([label, ratio, min]) => (
                    <li key={label as string} className="flex items-center justify-between rounded-s bg-mist px-3 py-2">
                      <span className="text-ink-710">{label}</span>
                      <span className="flex items-center gap-2">
                        <span className="font-mono font-bold tabular-nums">{(ratio as number).toFixed(2)}:1</span>
                        {(ratio as number) >= (min as number) ? <Badge tone="green">AA</Badge> : <Badge tone="red">Échec</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
                {p.healLog.length > 0 && (
                  <details className="mt-3 text-[13px] text-ink-710">
                    <summary className="cursor-pointer font-bold text-cerulean-700">Journal d&apos;auto-correction ({p.healLog.length})</summary>
                    <ul className="mt-2 list-disc pl-5 space-y-0.5">
                      {p.healLog.map((l, i) => (
                        <li key={i}>{l}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </div>
            <div className="mt-6 grid md:grid-cols-3 gap-4">
              <div className="rounded-m bg-mist p-4">
                <div className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">Typographies</div>
                <div className="mt-1 text-[22px] font-bold" style={{ fontFamily: `"${bp.brandDna.fontHeading}"` }}>
                  {bp.brandDna.fontHeading}
                </div>
                <div className="text-[14px] text-ink-710" style={{ fontFamily: `"${bp.brandDna.fontBody}"` }}>
                  {bp.brandDna.fontBody} — texte courant lisible
                </div>
              </div>
              <div className="rounded-m bg-mist p-4 flex items-center gap-3">
                {bp.brandDna.logoUrl ? (
                  <img src={bp.brandDna.logoUrl} alt="Logo retenu" className="size-16 rounded-m object-contain bg-white p-1" />
                ) : (
                  <span className="grid place-items-center size-16 rounded-m font-display font-extrabold text-[22px]" style={{ background: p.primary, color: p.textOnPrimary }}>
                    {bp.brandDna.monogramText}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">Logo / icône</div>
                  <div className="mt-1">{bp.brandDna.logoProvenance ? <ProvenanceBadge p={bp.brandDna.logoProvenance} compact /> : <Badge tone="orange">Monogramme généré</Badge>}</div>
                </div>
              </div>
              <div className="rounded-m bg-mist p-4">
                <div className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">Ton de la marque</div>
                <div className="mt-1 font-bold text-ink-850">
                  {bp.toneOfVoice.addressForm === "tu" ? "Tutoiement" : bp.toneOfVoice.addressForm === "vous" ? "Vouvoiement" : "Neutre"} ·{" "}
                  {{ formal: "formel", warm_professional: "chaleureux & pro", casual: "décontracté", enthusiastic: "enthousiaste" }[bp.toneOfVoice.formality]}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  {bp.toneOfVoice.signatureKeywords.slice(0, 5).map((k) => (
                    <Badge key={k}>{k}</Badge>
                  ))}
                </div>
              </div>
            </div>
            {imageUrls.length > 0 && (
              <div className="mt-5">
                <div className="mb-3">
                  <div className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">Images du site officiel prévues dans l&apos;app</div>
                  <p className="mt-1 text-[13px] text-ink-600">Seules les images du domaine officiel sont proposées. Réordonne la galerie, choisis le Hero et retire les images que tu ne veux pas envoyer à GoodBarber.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {imageUrls.map((url) => {
                    const galleryIndex = bp.brandDna.galleryUrls.indexOf(url);
                    const asset = ev.visualRaw.candidateAssets.find((candidate) => candidate.url === url);
                    let host = url;
                    try {
                      host = new URL(url).hostname;
                    } catch {
                      // Keep the original URL visible if it is not absolute.
                    }
                    return (
                      <div key={url} className="min-w-0 overflow-hidden rounded-m border border-ink-100 bg-white">
                        <img src={url} alt={asset?.alt ?? ""} className="h-32 w-full object-cover bg-ink-50" loading="lazy" />
                        <div className="p-3">
                          <div className="mb-2 flex items-center justify-between gap-2">
                            <span className="truncate text-[12px] font-semibold text-ink-710" title={asset?.provenance.sourceLabel ?? host}>
                              {asset?.provenance.sourceLabel ?? host}
                            </span>
                            {bp.brandDna.heroImageUrl === url && <Badge tone="blue">Hero</Badge>}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {bp.brandDna.heroImageUrl !== url && (
                              <Button type="button" variant="secondary" size="s" onClick={() => setHeroImage(url)}>Choisir Hero</Button>
                            )}
                            {galleryIndex >= 0 ? (
                              <>
                                <Button type="button" variant="secondary" size="s" disabled={galleryIndex === 0} aria-label="Monter dans la galerie" onClick={() => moveGalleryImage(url, -1)}>↑</Button>
                                <Button type="button" variant="secondary" size="s" disabled={galleryIndex === bp.brandDna.galleryUrls.length - 1} aria-label="Descendre dans la galerie" onClick={() => moveGalleryImage(url, 1)}>↓</Button>
                              </>
                            ) : (
                              <Button type="button" variant="secondary" size="s" onClick={() => addToGallery(url)}>Ajouter à la galerie</Button>
                            )}
                            <Button type="button" variant="danger" size="s" onClick={() => removeImage(url)}>Retirer</Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Architecture */}
          <div className="card p-6 md:p-7">
            <SectionTitle icon="layers" eyebrow="Architecture mobile-first" title={`${bp.sections.length} rubriques typées GoodBarber`} />
            <div className="grid gap-3">
              {bp.sections.map((s) => (
                <SectionRow key={s.key} s={s} />
              ))}
            </div>
            <div className="mt-5 rounded-m bg-mist p-4">
              <div className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">Blocs de la Home (dans l&apos;ordre)</div>
              <ol className="mt-2 flex flex-wrap gap-2">
                {[...bp.homeBlocks].sort((a, b) => a.order - b.order).map((b) => (
                  <li key={b.order} className="rounded-full bg-white px-3 py-1 text-[13px] font-bold text-ink-710 shadow-soft">
                    {b.order}. {b.title}
                  </li>
                ))}
              </ol>
            </div>
            {bp.liveFeeds.length > 0 && (
              <div className="mt-4 rounded-m bg-cerulean-40 p-4">
                <div className="text-[12px] font-bold text-cerulean-800 uppercase tracking-wide flex items-center gap-1.5">
                  <Icon name="rss" size={14} /> Flux vivants branchés (contenus mis à jour automatiquement)
                </div>
                <ul className="mt-2 grid gap-1 text-[13.5px]">
                  {bp.liveFeeds.map((f) => (
                    <li key={f.url} className="flex gap-2 items-center">
                      <Badge tone="blue">{f.kind}</Badge>
                      <a href={f.url} target="_blank" rel="noreferrer noopener" className="truncate text-cerulean-800 hover:underline">
                        {f.url}
                      </a>
                      <span className="text-ink-600 shrink-0">{f.sampleCount} éléments</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Shadow UX audit */}
          <div className="card p-6 md:p-7">
            <SectionTitle icon="users" eyebrow="Audit UX « Shadow Personas »" title="3 usagers simulés testent l'app avant vous" />
            <div className="grid md:grid-cols-3 gap-3">
              {bp.shadowUxAudit.personas.map((pp) => (
                <div key={pp.name} className={cx("rounded-m p-4 border", pp.passed ? "bg-white border-ink-100" : "bg-begonia-50 border-begonia-100")}>
                  <div className="flex items-center gap-2.5">
                    <span className="grid place-items-center size-10 rounded-full bg-mist text-[20px]">{pp.avatar}</span>
                    <div>
                      <div className="font-display font-bold text-ink-850">{pp.name}</div>
                      <div className="text-[12.5px] text-ink-600">
                        {pp.tapsRequired} tap{pp.tapsRequired > 1 ? "s" : ""} · {pp.passed ? "✓ réussi" : "à améliorer"}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-[13.5px] text-ink-710">« {pp.goal} »</p>
                  <div className="mt-2 text-[12px] font-mono text-ink-600">{pp.path.join(" → ")}</div>
                  {pp.adjustmentMade && (
                    <div className="mt-2 text-[12.5px] font-bold text-emerald-700 flex gap-1.5">
                      <Icon name="wand" size={14} className="shrink-0 mt-0.5" /> {pp.adjustmentMade}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <p className="mt-3 text-[13.5px] text-ink-710">{bp.shadowUxAudit.summary}</p>
          </div>

          {/* Rétention + Custom code */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="card p-6">
              <SectionTitle icon="bell" eyebrow="Pack rétention" title="Notifications & géofencing" />
              <ul className="grid gap-2.5">
                {bp.retentionPack.suggestedPushes.map((push, i) => (
                  <li key={i} className="rounded-m bg-mist p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-[14px] text-ink-850">{push.title}</span>
                      <Badge>{push.timingHint}</Badge>
                    </div>
                    <p className="text-[13.5px] text-ink-710 mt-0.5">{push.message}</p>
                  </li>
                ))}
              </ul>
              {bp.retentionPack.geofenceZone && (
                <p className="mt-3 text-[13.5px] text-ink-710 flex gap-2">
                  <Icon name="pin" size={16} className="text-cerulean-600 shrink-0 mt-0.5" /> Zone de {bp.retentionPack.geofenceZone.radiusMeters} m : « {bp.retentionPack.geofenceZone.welcomeMessage} »
                </p>
              )}
            </div>
            {bp.customCodeIdea && (
              <div className="card p-6">
                <SectionTitle
                  icon="code"
                  eyebrow="Section Custom Code (Studio)"
                  title={bp.customCodeIdea.title}
                  right={<Badge tone={bp.customCodeIdea.enabled ? "green" : "neutral"}>{bp.customCodeIdea.enabled ? "Activée" : "Désactivée"}</Badge>}
                />
                <p className="text-[13.5px] text-ink-710">{bp.customCodeIdea.purpose}</p>
                {bp.customCodeIdea.html && bp.customCodeIdea.enabled && (
                  <iframe
                    title={`Aperçu : ${bp.customCodeIdea.title}`}
                    sandbox="allow-scripts"
                    className="mt-3 w-full h-[260px] rounded-m border border-ink-100 bg-white"
                    srcDoc={`<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${bp.customCodeIdea.css ?? ""}</style></head><body>${bp.customCodeIdea.html}<script>${bp.customCodeIdea.js ?? ""}<\/script></body></html>`}
                  />
                )}
              </div>
            )}
          </div>

          {/* Journal des sources */}
          <details className="card p-6">
            <summary className="cursor-pointer font-display font-bold text-ink-850 flex items-center gap-2">
              <Icon name="shield" size={18} className="text-emerald-600" /> Journal des sources ({ev.sourcesLog.length}) — traçabilité complète
            </summary>
            <div className="mt-4 overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-ink-600">
                  <th className="py-1.5 font-bold">Cercle</th>
                  <th className="font-bold">Source</th>
                  <th className="font-bold">Statut</th>
                  <th className="font-bold">Résumé</th>
                  <th className="font-bold text-right">Durée</th>
                </tr>
              </thead>
              <tbody>
                {ev.sourcesLog.map((s, i) => (
                  <tr key={i} className="border-t border-ink-100 align-top">
                    <td className="py-2 pr-2 tabular-nums">{s.circle}</td>
                    <td className="pr-3 font-bold text-ink-850">{s.source}</td>
                    <td className="pr-3">
                      <Badge tone={s.status === "ok" ? "green" : s.status === "error" ? "red" : "neutral"}>{s.status}</Badge>
                    </td>
                    <td className="pr-3 text-ink-710">{s.summary}</td>
                    <td className="text-right tabular-nums text-ink-600">{(s.durationMs / 1000).toFixed(1)} s</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </details>
        </div>

        {/* Colonne droite : aperçu + co-pilote + CTA */}
        <aside className="xl:sticky xl:top-[88px] grid gap-5">
          <PhoneMockup bp={bp} />
          <div className="card p-4">
            <div className="font-display font-bold text-ink-850 flex items-center gap-2">
              <Icon name="wand" size={18} className="text-iris-600" /> Co-pilote
            </div>
            <p className="text-[12.5px] text-ink-600">Modifiez le dossier en langage naturel — WCAG et audit UX recalculés.</p>
            <form
              className="mt-2.5 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                sendCopilot(copilotInput);
              }}
            >
              <label className="sr-only" htmlFor="copilot">
                Instruction au co-pilote
              </label>
              <input
                id="copilot"
                value={copilotInput}
                onChange={(e) => setCopilotInput(e.target.value)}
                placeholder="Ex. passe en tutoiement…"
                className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-mist outline-none focus:bg-white focus:shadow-glow text-[14px]"
              />
              <button type="submit" disabled={copilotBusy} aria-label="Envoyer au co-pilote" className="grid place-items-center size-10 rounded-full bg-ink-850 text-white hover:bg-ink-900 disabled:opacity-50 cursor-pointer">
                {copilotBusy ? <Spinner /> : <Icon name="send" size={17} />}
              </button>
            </form>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {COPILOT_SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => sendCopilot(s)} disabled={copilotBusy} className="rounded-full border border-ink-200 px-2.5 py-1 text-[12px] font-bold text-ink-710 hover:border-cerulean-500 hover:text-cerulean-700 cursor-pointer">
                  {s}
                </button>
              ))}
            </div>
            {copilotMsg && <p className="mt-2 text-[13px] font-bold text-ink-710" role="status">{copilotMsg}</p>}
            {bp.copilotLog.length > 0 && (
              <ul className="mt-2 grid gap-1 text-[12px] text-ink-600 max-h-24 overflow-auto">
                {bp.copilotLog.slice(-4).reverse().map((l, i) => (
                  <li key={i}>
                    « {l.instruction} » → {l.applied.join(", ")}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <Button size="l" onClick={onCreate} className="w-full">
            <Icon name="phone" /> {gbConnected ? "Créer mon app dans GoodBarber" : "Connecter GoodBarber & créer"}
          </Button>
          <Button
            variant="secondary"
            size="s"
            className="w-full"
            disabled={regenBusy || copilotBusy}
            onClick={async () => {
              setRegenBusy(true);
              setCopilotMsg(undefined);
              const r = await refine({ regenerate: true });
              setCopilotMsg(r.message);
              setRegenBusy(false);
            }}
          >
            {regenBusy ? <Spinner /> : <Icon name="refresh" size={15} />} Régénérer &amp; enrichir les contenus
          </Button>
          <p className="text-[12px] text-ink-600 text-center -mt-2">Création réelle via le serveur MCP GoodBarber v2 — rien n&apos;est simulé.</p>
        </aside>
      </div>
    </section>
  );
}

function PresenceMeter({ level }: { level: number }) {
  return (
    <div className="rounded-m bg-mist px-4 py-3 min-w-[230px]">
      <div className="text-[12px] font-bold text-ink-600 uppercase tracking-wide">Présence en ligne</div>
      <div className="mt-1.5 flex gap-1">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx("h-2 flex-1 rounded-full", i <= level ? "bg-cerulean-600" : "bg-ink-100")} />
        ))}
      </div>
      <div className="mt-1.5 font-display font-bold text-ink-850" title={PRESENCE_DESC[level]}>
        Niveau {level} · {PRESENCE_LABELS[level] ?? "—"}
      </div>
    </div>
  );
}

function ScoreRing({ value }: { value: number }) {
  const r = 70;
  const c = 2 * Math.PI * r;
  const color = value >= 75 ? "#009872" : value >= 50 ? "#0089C2" : "#E1545D";
  return (
    <div className="relative size-[180px] mx-auto" role="img" aria-label={`Score de personnalisation ${value} sur 100`}>
      <svg viewBox="0 0 180 180" className="-rotate-90">
        <circle cx="90" cy="90" r={r} fill="none" stroke="#EAF4FB" strokeWidth="14" />
        <circle cx="90" cy="90" r={r} fill="none" stroke={color} strokeWidth="14" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} style={{ transition: "stroke-dashoffset 0.9s cubic-bezier(.2,.8,.2,1)" }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="font-display font-extrabold text-[44px] leading-none text-ink-850 tabular-nums">{value}</div>
          <div className="text-[13px] font-bold text-ink-600">/ 100</div>
        </div>
      </div>
    </div>
  );
}

function GapPromptRow({ gap, onSubmit }: { gap: GapPrompt; onSubmit: (value: string) => Promise<{ ok: boolean; message?: string }> }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text?: string }>();
  return (
    <form
      className="rounded-m border border-ink-100 p-3.5 grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.trim()) return;
        setBusy(true);
        const r = await onSubmit(value);
        setMsg({ ok: r.ok, text: r.message });
        setBusy(false);
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={`gap-${gap.id}`} className="text-[14px] text-ink-850 font-bold">
          {gap.label}
        </label>
        <Badge tone="orange">+{gap.impactPoints} pts</Badge>
      </div>
      <div className="flex gap-2">
        <input
          id={`gap-${gap.id}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={gap.placeholder}
          type={gap.fieldType === "url" || gap.fieldType === "image" ? "url" : "text"}
          className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-mist outline-none focus:bg-white focus:shadow-glow text-[14px]"
        />
        <Button size="s" type="submit" disabled={busy || !value.trim()}>
          {busy ? <Spinner /> : "Ajouter"}
        </Button>
      </div>
      {msg?.text && <p className={cx("text-[12.5px] font-bold", msg.ok ? "text-emerald-700" : "text-begonia-700")}>{msg.text}</p>}
    </form>
  );
}

function SectionRow({ s }: { s: BlueprintSection }) {
  const [open, setOpen] = useState(false);
  const meta = TYPE_META[s.goodbarberType];
  const toValidate = s.items.filter((i) => i.toValidate).length;
  return (
    <div className="rounded-m border border-ink-100 overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="w-full flex items-center gap-3.5 p-3.5 text-left hover:bg-mist/70 cursor-pointer">
        <span className="grid place-items-center size-10 rounded-m bg-cerulean-40 text-cerulean-700 shrink-0">
          <Icon name={meta.icon} size={19} />
        </span>
        <span className="flex-1 min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-display font-bold text-ink-850">{s.title}</span>
            <Badge>{meta.label}</Badge>
            {s.inMainMenu && <Badge tone="blue">Tab bar</Badge>}
            {s.liveFeedUrl && <Badge tone="purple"><Icon name="rss" size={11} /> Flux</Badge>}
            {toValidate > 0 && <Badge tone="orange">{toValidate} à valider</Badge>}
          </span>
          <span className="block text-[13px] text-ink-600 truncate">{s.rationale}</span>
        </span>
        <span className="text-[13px] font-bold text-ink-600 shrink-0">{s.items.length} élém.</span>
        <Icon name="chevronDown" size={18} className={cx("text-ink-500 transition shrink-0", open && "rotate-180")} />
      </button>
      {open && (
        <div className="px-4 pb-4 grid gap-2">
          {s.items.length === 0 && <p className="text-[13.5px] text-ink-600">Rubrique structurelle (aucun contenu pré-rempli).</p>}
          {s.items.slice(0, 12).map((it, i) => (
            <div key={i} className="rounded-s bg-mist p-3 flex gap-3">
              {it.imageUrl && <img src={it.imageUrl} alt="" className="size-14 rounded-s object-cover shrink-0" loading="lazy" />}
              <div className="min-w-0 flex-1">
                <div className="font-bold text-[14px] text-ink-850">{it.title}</div>
                {it.summary && <p className="text-[13px] text-ink-710 line-clamp-2">{it.summary}</p>}
                <div className="mt-1.5">
                  <ProvenanceBadge p={it.provenance} />
                </div>
              </div>
            </div>
          ))}
          {s.formFields && s.formFields.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {s.formFields.map((f) => (
                <Badge key={f.label}>
                  {f.label}
                  {f.required ? " *" : ""}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
