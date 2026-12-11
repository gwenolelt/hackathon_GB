/**
 * Orchestrateur OSINT asynchrone (5 cercles) — collecteurs isolés, parallèles,
 * bornés par timeout, dégradation gracieuse, événements Glass-Box à chaque étape.
 */
import type { EntityCandidate, UserHints } from "@/schemas/entity";
import type { DiscoveryEvent, DiscoveryEvidence, DiscoveryStage, Provenance } from "@/schemas/evidence";
import { nowIso, withTimeout } from "@/lib/http";
import { enrichCandidate } from "@/lib/public-db/search";
import { fetchEstablishments } from "@/lib/public-db/sirene";
import { getCommune } from "@/lib/public-db/geo";
import { detectBusinessCategory, getProfile } from "@/lib/synthesis/profiles";
import { discoverWebPresence, hasWebSearchProvider, searchableName } from "./web-search";
import { crawlSite, type CrawlResult } from "./web-crawler";
import { extractPdf, type PdfExtract } from "./pdf-extractor";
import { fetchNearbyPois, fetchOpenAgendaEvents, fetchOsmPlace, fetchWikidataPlaces, fetchWikipediaSummary, type HeritagePlace, type LocalEvent, type OsmPlace, type Poi, type WikiSummary } from "./local-context";
import { extractBrandSignals } from "./vision-brand";
import { BADGE_OR_PARTNER_LOGO, curateAssets } from "./asset-curator";
import { logoColorsFromUrl } from "./brand-color";
import { analyzeTone } from "./tone-of-voice";

type Emit = (e: DiscoveryEvent) => void;

interface CollectorCtx {
  emit: Emit;
  log: DiscoveryEvidence["sourcesLog"];
}

async function collect<T>(
  ctx: CollectorCtx,
  opts: { source: string; stage: DiscoveryStage; circle: number; timeoutMs: number; url?: string },
  fn: () => Promise<T | undefined>,
  summarize: (v: T) => string,
  isEmpty: (v: T) => boolean = () => false,
): Promise<T | undefined> {
  const start = Date.now();
  ctx.emit({ type: "source", stage: opts.stage, source: opts.source, status: "running", summary: "Exploration…", url: opts.url });
  let value: T | undefined;
  let error: string | undefined;
  try {
    value = await withTimeout(
      fn().catch((e: Error) => {
        error = e.message;
        return undefined;
      }),
      opts.timeoutMs,
      undefined,
    );
    if (value === undefined && !error) error = `délai dépassé (${Math.round(opts.timeoutMs / 1000)} s)`;
  } catch (e) {
    error = (e as Error).message;
  }
  const durationMs = Date.now() - start;
  if (value === undefined || isEmpty(value)) {
    const summary = error ? `Indisponible : ${error.slice(0, 140)}` : "Aucune donnée exploitable";
    ctx.log.push({ source: opts.source, circle: opts.circle, status: error ? "error" : "empty", durationMs, summary });
    ctx.emit({ type: "source", stage: opts.stage, source: opts.source, status: error ? "unavailable" : "ignored", summary, durationMs, url: opts.url });
    return value === undefined ? undefined : value;
  }
  const summary = summarize(value);
  ctx.log.push({ source: opts.source, circle: opts.circle, status: "ok", durationMs, summary });
  ctx.emit({ type: "source", stage: opts.stage, source: opts.source, status: "found", summary, durationMs, url: opts.url });
  return value;
}

const prov = (sourceType: string, sourceLabel: string, confidence: Provenance["confidence"], sourceUrl?: string): Provenance => ({
  sourceType,
  sourceLabel,
  confidence,
  sourceUrl,
  extractedAt: nowIso(),
});

export function computePresenceLevel(args: { siteOk: boolean; siteRich: boolean; socials: number; hasCommunity: boolean }): 0 | 1 | 2 | 3 {
  if (args.siteOk && args.siteRich && args.socials >= 1) return 3;
  if (args.siteOk) return 2;
  if (args.socials > 0 || args.hasCommunity) return 1;
  return 0;
}

export async function runDiscovery(runId: string, inputEntity: EntityCandidate, hints: UserHints | undefined, emit: Emit): Promise<DiscoveryEvidence> {
  const ctx: CollectorCtx = { emit, log: [] };
  const userUrls = (hints?.urls ?? []).map((u) => u.trim()).filter((u) => /^https?:\/\//.test(u));
  const pdfHintUrls = userUrls.filter((u) => /\.pdf(\?|$)/i.test(u));
  const webHintUrls = userUrls.filter((u) => !/\.pdf(\?|$)/i.test(u));

  /* ---------------- Cercle 1 : consolidation officielle ---------------- */
  emit({ type: "stage", stage: "official", status: "running", label: "Base officielle", detail: "SIRENE · Annuaire Service Public · Geo API" });
  let entity = inputEntity;
  const officialProv: Provenance[] = [];
  if (entity.rawSource !== "manual") officialProv.push(prov("sirene", "Registre SIRENE / RNE (INSEE)", "verified_official", entity.siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${entity.siren}` : undefined));

  const [enriched, estabList, commune] = await Promise.all([
    entity.kind === "public_body" && entity.inseeCode
      ? collect(ctx, { source: "Annuaire Service Public", stage: "official", circle: 1, timeoutMs: 8000 }, () => enrichCandidate(entity), (e) =>
          [e.officialWebsite && "site officiel", e.officialPhone && "téléphone", e.officialOpeningHours?.length && `${e.officialOpeningHours.length} plages horaires`].filter(Boolean).join(", ") || "fiche trouvée",
        (e) => !e.officialWebsite && !e.officialPhone)
      : Promise.resolve(undefined),
    entity.siren && entity.openEstablishmentsCount > 1
      ? collect(ctx, { source: "SIRENE — établissements", stage: "official", circle: 1, timeoutMs: 8000 }, () => fetchEstablishments(entity.siren!, searchableName(entity)), (l) => `${l.length} établissements ouverts géolocalisés`, (l) => l.length === 0)
      : Promise.resolve(undefined),
    entity.kind === "public_body" && entity.inseeCode && !entity.population
      ? collect(ctx, { source: "Geo API (population)", stage: "official", circle: 1, timeoutMs: 5000 }, () => getCommune(entity.inseeCode!), (c) => `${c.population?.toLocaleString("fr-FR")} habitants`)
      : Promise.resolve(undefined),
  ]);
  if (enriched) {
    entity = enriched;
    officialProv.push(prov("service_public", "Annuaire de l'administration (Service Public)", "verified_official", "https://lannuaire.service-public.fr"));
  }
  if (commune?.population) entity = { ...entity, population: commune.population, coordinates: entity.coordinates ?? (commune.centre ? { lat: commune.centre.coordinates[1], lng: commune.centre.coordinates[0] } : undefined) };

  if (entity.officialLabels.length) emit({ type: "signal", stage: "official", label: "Labels officiels", value: entity.officialLabels.join(" · "), confidence: "verified_official" });
  if (entity.openEstablishmentsCount > 1) emit({ type: "signal", stage: "official", label: "Multi-établissements", value: `${entity.openEstablishmentsCount} établissements ouverts`, confidence: "verified_official" });
  if (entity.electedOfficials?.length) emit({ type: "signal", stage: "official", label: "Élus", value: `${entity.electedOfficials.length} élus (dont ${entity.electedOfficials[0].role} : ${entity.electedOfficials[0].name})`, confidence: "verified_official" });
  if (entity.population) emit({ type: "signal", stage: "official", label: "Population", value: `${entity.population.toLocaleString("fr-FR")} habitants`, confidence: "verified_official" });
  const category = detectBusinessCategory(entity, hints?.description ?? "");
  const profile = getProfile(category);
  emit({ type: "signal", stage: "official", label: "Profil métier détecté", value: `${profile.label} → starter GoodBarber « ${profile.starter} »`, confidence: entity.nafCode ? "verified_official" : "inferred_ai" });
  emit({ type: "stage", stage: "official", status: "done", label: "Base officielle" });

  const coords = entity.coordinates;
  const poiFlavour: "municipality" | "tourism" | "local" = category === "municipality" ? "municipality" : category === "hotel_tourism" || category === "public_institution" ? "tourism" : "local";
  const wantsPois = ["municipality", "hotel_tourism", "public_institution", "association_club", "association_culture", "event"].includes(category);
  const wantsEvents = ["municipality", "public_institution", "association_culture", "association_club", "association_social", "event", "hotel_tourism"].includes(category);

  const wikiTitle = searchableName(entity);
  // Cercle 4 lancé dès maintenant : ne dépend pas du site web, et évite la contention avec le crawl
  emit({ type: "stage", stage: "local", status: "running", label: "Contexte local & voix du public", detail: "OpenStreetMap · OpenAgenda · Wikipédia" });
  const wikiTask: Promise<WikiSummary | undefined> =
    entity.kind !== "enterprise" || entity.openEstablishmentsCount >= 5
      ? collect<WikiSummary>(ctx, { source: "Wikipédia", stage: "local", circle: 4, timeoutMs: 9000 }, () => fetchWikipediaSummary(wikiTitle, { city: entity.openEstablishmentsCount >= 5 ? undefined : entity.city, kind: entity.kind }), (w) => `« ${w.title} » — résumé et image libre de droits`)
      : Promise.resolve(undefined);
  const poisTask: Promise<Poi[] | undefined> =
    wantsPois && coords
      ? collect<Poi[]>(ctx, { source: "OpenStreetMap (Overpass)", stage: "local", circle: 4, timeoutMs: 16_000 }, () => fetchNearbyPois(coords.lat, coords.lng, poiFlavour), (p) => `${p.length} lieux utiles autour (${[...new Set(p.map((x) => x.category))].slice(0, 4).join(", ")})`, (p) => p.length === 0)
      : Promise.resolve(undefined);
  // Patrimoine & lieux illustrés (Wikidata P625 + P18) : contenus visuels sourcés pour la carte et la galerie
  const wantsHeritage = ["municipality", "hotel_tourism", "public_institution", "association_culture"].includes(category);
  const heritageTask: Promise<HeritagePlace[] | undefined> =
    wantsHeritage && coords
      ? collect<HeritagePlace[]>(ctx, { source: "Wikidata — patrimoine & lieux", stage: "local", circle: 4, timeoutMs: 20_000 }, async () => {
          // Centre = coordonnées de l'article Wikipédia (le bourg) si disponibles : le centroïde d'une commune
          // étendue peut tomber en pleine montagne, à plusieurs kilomètres des monuments.
          const w = await wikiTask;
          const c = w?.coordinates ?? coords;
          return fetchWikidataPlaces(c.lat, c.lng, { radiusKm: category === "municipality" ? 2.5 : 1.5, exclude: entity.city });
        }, (p) => `${p.length} lieux illustrés (${[...new Set(p.map((x) => x.category))].slice(0, 3).join(", ")})`, (p) => p.length === 0)
      : Promise.resolve(undefined);
  const agendaTask: Promise<LocalEvent[] | undefined> =
    wantsEvents && (entity.inseeCode || entity.city)
      ? collect<LocalEvent[]>(ctx, { source: "OpenAgenda (événements publics)", stage: "local", circle: 4, timeoutMs: 10_000 }, () =>
          fetchOpenAgendaEvents(entity.kind === "public_body" ? { inseeCode: entity.inseeCode, city: entity.city } : { city: entity.city, keyword: entity.displayName.split(" ").slice(0, 3).join(" ") }),
        (e) => `${e.length} événements à venir`, (e) => e.length === 0)
      : Promise.resolve(undefined);

  /* ---------------- Cercle 2 : découverte web ---------------- */
  emit({ type: "stage", stage: "web_search", status: "running", label: "Recherche web & présence locale", detail: hasWebSearchProvider() ? "DuckDuckGo + moteur configuré éventuel + Wikidata" : "Wikidata + vérification de domaines (aucune clé de recherche configurée)" });
  // Fiche OpenStreetMap de l'entité elle-même : site, téléphone, horaires, réseaux saisis par la communauté
  const osmPlace =
    entity.coordinates && entity.kind !== "public_body"
      ? await collect<OsmPlace>(
          ctx,
          { source: "OpenStreetMap — fiche du lieu", stage: "web_search", circle: 2, timeoutMs: 15_000 },
          () => fetchOsmPlace(searchableName(entity), entity.coordinates!.lat, entity.coordinates!.lng),
          (o) => [`« ${o.name} »`, o.website && "site", o.phone && "téléphone", o.openingHours.length && "horaires", Object.keys(o.socials).length && "réseaux"].filter(Boolean).join(" · "),
        )
      : undefined;
  if (osmPlace?.openingHours.length) emit({ type: "signal", stage: "web_search", label: "Horaires (OpenStreetMap)", value: osmPlace.openingHours.join(" · "), confidence: "extracted_community" });
  if (osmPlace?.phone) emit({ type: "signal", stage: "web_search", label: "Téléphone (OpenStreetMap)", value: osmPlace.phone, confidence: "extracted_community" });
  const osmUrls = [osmPlace?.website, ...Object.values(osmPlace?.socials ?? {})].filter((u): u is string => Boolean(u));

  const web = await collect(
    ctx,
    { source: "Découverte du site officiel & des réseaux", stage: "web_search", circle: 2, timeoutMs: 18_000 },
    () => discoverWebPresence(entity, [...webHintUrls, ...osmUrls.filter((u) => !webHintUrls.includes(u))]),
    (w) => [w.officialUrl ? `site : ${new URL(w.officialUrl).hostname}` : "pas de site officiel", Object.keys(w.socialLinks).length ? `réseaux : ${Object.keys(w.socialLinks).join(", ")}` : ""].filter(Boolean).join(" · "),
  );
  if (web?.officialUrl) emit({ type: "signal", stage: "web_search", label: "Site officiel", value: `${web.officialUrl} (${web.officialUrlSource})`, confidence: web.officialUrlSource?.includes("Service Public") ? "verified_official" : "extracted_web" });
  emit({ type: "stage", stage: "web_search", status: "done", label: "Recherche web & présence locale" });

  /* ---------------- Cercles 2 (crawl) & 4 (contexte local) en parallèle ---------------- */
  emit({ type: "stage", stage: "crawl", status: "running", label: "Exploration approfondie du site", detail: web?.officialUrl ?? "Aucun site : stratégie Zero-URL" });

  const crawlTask: Promise<CrawlResult | undefined> = web?.officialUrl
    ? collect(
        ctx,
        { source: "Crawl du site officiel", stage: "crawl", circle: 2, timeoutMs: 30_000, url: web.officialUrl },
        () => crawlSite(web.officialUrl!),
        (c) => `${c.pages.length} pages · ${c.jsonLd.length} objets Schema.org · ${c.images.length} images · ${c.liveFeeds.length} flux vivants${c.pdfLinks.length ? ` · ${c.pdfLinks.length} PDF` : ""}`,
        (c) => !c.ok,
      )
    : Promise.resolve(undefined);

  const [crawl, wiki, pois, agenda, heritage] = await Promise.all([crawlTask, wikiTask, poisTask, agendaTask, heritageTask]);

  if (crawl?.liveFeeds.length) for (const f of crawl.liveFeeds) emit({ type: "signal", stage: "crawl", label: `Flux vivant ${f.kind}`, value: `${f.url} (${f.sampleCount} éléments)`, confidence: "extracted_web" });
  if (crawl?.isJsOnly) emit({ type: "signal", stage: "crawl", label: "Site JS-only", value: "Contenu rendu côté client : extraction limitée aux métadonnées", confidence: "extracted_web" });

  // PDF (max 2)
  const pdfCandidates = [...pdfHintUrls.map((u) => ({ url: u, label: decodeURIComponent(u.split("/").pop() ?? "PDF") })), ...(crawl?.pdfLinks ?? [])].slice(0, 2);
  const pdfExtracts: PdfExtract[] = [];
  for (const p of pdfCandidates) {
    const r = await collect<PdfExtract>(ctx, { source: `PDF « ${p.label.slice(0, 40)} »`, stage: "crawl", circle: 2, timeoutMs: 15_000, url: p.url }, () => extractPdf(p.url, p.label), (x) => `${x.kind} · ${x.structuredItems.length} éléments structurés`);
    if (r) pdfExtracts.push(r);
  }
  emit({ type: "stage", stage: "crawl", status: "done", label: "Exploration approfondie du site" });
  emit({ type: "stage", stage: "local", status: "done", label: "Contexte local & voix du public" });

  /* ---------------- Cercle 5 : Brand DNA, assets, ton ---------------- */
  emit({ type: "stage", stage: "visual", status: "running", label: "Analyse visuelle & Brand DNA", detail: "Palette CSS/manifest · curation des médias · Tone of Voice" });
  // Couleurs du logo : le signal le plus fiable de l'identité visuelle (recoupé avec les CSS du site)
  const logoCandidates = (crawl?.images ?? [])
    .filter((i) => (i.context === "logo" || i.context === "icon" || i.context === "manifest_icon") && !BADGE_OR_PARTNER_LOGO.test(i.url))
    .sort((a, b) => (a.context === "logo" ? 0 : 1) - (b.context === "logo" ? 0 : 1) || (b.width ?? 0) - (a.width ?? 0))
    .slice(0, 3);
  const logoColors = (
    await Promise.all(logoCandidates.map((l) => withTimeout(logoColorsFromUrl(l.url), 8000, [] as string[])))
  ).flat();
  const brand = extractBrandSignals(crawl, profile.sectorSeed, profile.register, { logoColors });
  emit({ type: "signal", stage: "visual", label: brand.isNoBrandRescue ? "No-Brand Rescue" : "Couleur de marque", value: `${brand.rawPalette.primary} — ${brand.primarySource}`, confidence: brand.isNoBrandRescue ? "inferred_ai" : "extracted_web" });
  if (brand.fonts.length) emit({ type: "signal", stage: "visual", label: "Typographies détectées", value: brand.fonts.slice(0, 3).join(", "), confidence: "extracted_web" });

  const extraAssets: Array<{ url: string; role: "gallery_item" | "hero_banner"; provenance: Provenance }> = [];
  if (wiki?.imageUrl) extraAssets.push({ url: wiki.imageUrl, role: entity.kind === "public_body" ? "hero_banner" : "gallery_item", provenance: prov("wikipedia", "Wikimedia Commons (licence libre)", "extracted_community", wiki.url) });
  for (const ev of (agenda ?? []).slice(0, 2)) if (ev.imageUrl) extraAssets.push({ url: ev.imageUrl, role: "gallery_item", provenance: prov("openagenda", "OpenAgenda", "extracted_community", ev.sourceUrl) });
  const assets =
    (await collect(ctx, { source: "Curation des médias", stage: "visual", circle: 5, timeoutMs: 15_000 }, () => curateAssets(crawl?.images ?? [], extraAssets), (a) => {
      const roles = a.reduce<Record<string, number>>((acc, x) => ((acc[x.roleHint] = (acc[x.roleHint] ?? 0) + 1), acc), {});
      return Object.entries(roles).map(([k, v]) => `${v} ${k}`).join(" · ") || "aucune image exploitable";
    })) ?? [];

  const toneSample = [hints?.description, crawl?.description, crawl?.textSample, ...(web?.snippets ?? [])].filter(Boolean).join("\n");
  const defaultTone = category === "association_club" || category === "event" || category === "media_creator" ? { addressForm: "tu" as const } : {};
  const tone = analyzeTone(toneSample, entity.kind === "public_body" ? { addressForm: "vous", formality: "formal" } : defaultTone);
  emit({ type: "signal", stage: "visual", label: "Tone of Voice", value: `${tone.addressForm === "tu" ? "Tutoiement" : "Vouvoiement"} · ${tone.formality} · ${tone.languages.join("/")}`, confidence: toneSample.length > 400 ? "extracted_web" : "inferred_ai" });
  emit({ type: "stage", stage: "visual", status: "done", label: "Analyse visuelle & Brand DNA" });

  /* ---------------- Assemblage DiscoveryEvidence ---------------- */
  const socialLinks = { ...(web?.socialLinks ?? {}), ...(crawl?.socialLinks ?? {}) };
  const siteRich = Boolean(crawl?.ok && ((crawl.liveFeeds.length ?? 0) > 0 || (crawl.products.length ?? 0) > 0 || (crawl.events.length ?? 0) > 0 || pdfExtracts.length > 0));
  const level = computePresenceLevel({ siteOk: Boolean(crawl?.ok && !crawl.isJsOnly) || Boolean(crawl?.ok && crawl.description), siteRich, socials: Object.keys(socialLinks).length, hasCommunity: Boolean(wiki) || Boolean(osmPlace) || (web?.directoryHits.length ?? 0) > 0 });

  const events = [
    ...(crawl?.events ?? []),
    ...(agenda ?? []),
  ];
  const establishments = (estabList ?? []).length
    ? estabList!
    : entity.address
      ? [{ name: entity.displayName, address: entity.address, lat: entity.coordinates?.lat, lng: entity.coordinates?.lng, siret: entity.siret }]
      : [];

  const evidence: DiscoveryEvidence = {
    runId,
    entity,
    onlinePresenceLevel: level,
    userHints: hints,
    officialData: {
      establishments,
      electedOfficials: entity.electedOfficials,
      openingHours: entity.officialOpeningHours,
      phone: entity.officialPhone,
      email: entity.officialEmail,
      provenance: officialProv,
    },
    webData: {
      officialUrl: web?.officialUrl,
      officialUrlProvenance: web?.officialUrl ? prov(web.officialUrlSource?.includes("Service Public") ? "service_public" : "website", web.officialUrlSource ?? "Recherche web", web.officialUrlSource?.includes("Service Public") ? "verified_official" : "extracted_web", web.officialUrl) : undefined,
      socialLinks,
      bookingLink: crawl?.bookingLink,
      pagesSummary: crawl?.pages ?? [],
      schemaOrgObjects: (crawl?.jsonLd ?? []).slice(0, 20),
      liveFeeds: crawl?.liveFeeds ?? [],
      pdfExtracts,
      faq: crawl?.faq ?? [],
      description: crawl?.description ?? hints?.description,
      openingHoursWeb: crawl?.openingHours ?? [],
      phoneWeb: crawl?.phone,
      emailWeb: crawl?.email,
    },
    communityData: {
      osmPlace,
      praisedStrengths: [],
      recurringQuestions: [],
      wikipediaSummary: wiki?.extract,
      wikipediaUrl: wiki?.url,
      wikipediaImage: wiki?.imageUrl,
    },
    localContext: {
      nearbyPois: pois ?? [],
      heritagePlaces: heritage ?? [],
      upcomingEvents: events.slice(0, 12),
    },
    visualRaw: {
      extractedColorsHex: brand.extractedColors,
      themeColor: crawl?.manifest?.theme_color ?? crawl?.themeColor,
      detectedFonts: brand.fonts,
      aestheticRegister: brand.aestheticRegister,
      candidateAssets: assets,
    },
    toneOfVoice: tone,
    sourcesLog: ctx.log,
  };
  // Produits structurés (JSON-LD) conservés comme "pdfExtracts" de type pricing pour la synthèse
  if (crawl?.products.length) {
    evidence.webData.pdfExtracts.push({
      fileName: "Produits Schema.org du site",
      url: crawl.homeUrl,
      kind: "pricing",
      textExcerpt: "",
      structuredItems: crawl.products.slice(0, 20).map((p) => ({ title: p.title, price: p.price, detail: p.description })),
    });
  }
  emit({ type: "signal", stage: "synthesis", label: "Niveau de présence en ligne", value: `Niveau ${level}`, confidence: "inferred_ai" });
  return evidence;
}
