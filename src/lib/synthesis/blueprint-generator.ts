/**
 * DiscoveryEvidence → AppBlueprint (synthèse déterministe + enrichissement LLM optionnel).
 * - Mutation Web-to-Mobile : rubriques typées issues des profils métier, jamais le menu du site recopié.
 * - Provenance sur chaque item (aucune donnée factuelle inventée).
 * - Palette WCAG auto-corrigée, Tone of Voice, Shadow Personas, Score + Smart Gap Prompts.
 */
import { z } from "zod";
import type { AppBlueprint, BlueprintSection, HomeBlock, SectionItem } from "@/schemas/blueprint";
import type { DiscoveryEvidence, Provenance } from "@/schemas/evidence";
import { foldText, nowIso, titleCase } from "@/lib/http";
import { buildAccessiblePalette, isNearlyNeutral, normalizeHex, paletteFromSeed, pickBrandColor } from "@/lib/discovery/wcag-palette";
import { chooseFonts, toGbRegister } from "@/lib/discovery/vision-brand";
import { monogramInitials, monogramSvg } from "@/lib/discovery/asset-curator";
import { describeTone } from "@/lib/discovery/tone-of-voice";
import { extractPlainEmail, extractPlainPhone } from "@/lib/discovery/web-crawler";
import { hostGeneratedAsset } from "@/lib/goodbarber/asset-host";
import { generateCustomCode } from "@/lib/goodbarber/studio-generator";
import {
  composeAboutItems,
  composeBusinessOfferItems,
  composeCouncilItems,
  composeMunicipalityServices,
  composeNewsItems,
  composeRichFaq,
} from "./editorial-composer";
import { illustrateBlueprint, isTerritorialEntity } from "./royalty-free-images";
import { attachTopicalImages } from "./topical-images";
import { consolidateStaticSections } from "./page-layout";
import { detectBusinessCategory, getProfile, resolveCopy, type BusinessProfile, type SectionTemplate } from "./profiles";
import { runShadowAudit } from "./shadow-ux-audit";
import { computeScore } from "./personalization-score";
import { isLlmEnabled, llmStructured } from "./llm";
import { composeCrawledPageItems, composePdfItems, defaultContentMode, mergeCrawledFirst, type ContentMode } from "./crawled-content";

type Emit = (label: string, value?: string) => void;

const P = (sourceType: string, sourceLabel: string, confidence: Provenance["confidence"], sourceUrl?: string): Provenance => ({ sourceType, sourceLabel, confidence, sourceUrl, extractedAt: nowIso() });
const AI = (label = "Proposé par l'IA — à valider") => P("ai", label, "inferred_ai");

export function shortAppName(name: string): string {
  let n = name.replace(/\b(SARL|SAS|SASU|EURL|SA|SCI|SNC|SCOP)\b\.?/gi, "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  n = n.replace(/^Commune (de |d')/i, "").trim();
  if (n === n.toUpperCase()) n = titleCase(n);
  if (n.length <= 30) return n;
  const cut = n.slice(0, 30);
  return cut.slice(0, cut.lastIndexOf(" ") > 12 ? cut.lastIndexOf(" ") : 30).trim();
}

function firstSentence(text?: string, max = 110): string | undefined {
  if (!text) return undefined;
  const s = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s/)[0];
  if (s.length <= max) return s;
  // Coupe à la dernière virgule ou au dernier mot entier, jamais au milieu d'un mot
  const cut = s.slice(0, max - 1);
  const comma = cut.lastIndexOf(", ");
  const space = cut.lastIndexOf(" ");
  return `${cut.slice(0, comma > max * 0.6 ? comma : space > 0 ? space : cut.length).replace(/[\s,;:–-]+$/, "")}…`;
}

/**
 * Les registres publics sont souvent sans accents ni tirets (« CROIX ROUGE FRANCAISE »).
 * Si le site ou Wikipédia contiennent la même suite de mots, on reprend leur graphie (« Croix-Rouge française »).
 */
export function restoreSpelling(name: string, texts: Array<string | undefined>): string {
  const target = foldText(name);
  const n = target.split(" ").length;
  if (!target || n > 6) return name;
  for (const t of texts) {
    if (!t) continue;
    const tokens = t.match(/[\p{L}\p{N}'’]+(?:[-‑][\p{L}\p{N}'’]+)*|[^\s]/gu) ?? [];
    for (let i = 0; i < tokens.length; i++) {
      for (let len = 1; len <= n + 2 && i + len <= tokens.length; len++) {
        const chunk = tokens.slice(i, i + len).join(" ");
        if (foldText(chunk) === target) {
          // On reprend le texte original entre le premier et le dernier jeton (tirets inclus)
          const re = new RegExp(tokens.slice(i, i + len).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s*"), "u");
          const found = t.match(re)?.[0];
          if (found) return found.charAt(0).toUpperCase() + found.slice(1);
        }
      }
    }
  }
  return name;
}

/** Palette brute à partir des preuves visuelles (identique à vision-brand, rejouable hors crawl). */
export function rawPaletteFromEvidence(ev: DiscoveryEvidence, sectorSeed: string) {
  const theme = ev.visualRaw.themeColor && !isNearlyNeutral(ev.visualRaw.themeColor) ? normalizeHex(ev.visualRaw.themeColor) : undefined;
  const picked = theme ?? pickBrandColor(ev.visualRaw.extractedColorsHex);
  return { raw: paletteFromSeed(picked ?? sectorSeed), isNoBrandRescue: !picked };
}

function sectionRequirementMet(t: SectionTemplate, ev: DiscoveryEvidence, galleryCount: number, factsFaqCount: number): boolean {
  switch (t.requires) {
    case undefined:
      return true;
    case "events":
      return ev.localContext.upcomingEvents.length > 0 || ev.webData.liveFeeds.some((f) => f.kind === "ics");
    case "gallery":
      return galleryCount >= 3;
    case "faq":
      return ev.webData.faq.length > 0 || factsFaqCount >= 1 || Boolean(ev.webData.description);
    case "feed_articles":
      return ev.webData.liveFeeds.some((f) => (f.kind === "wordpress" || f.kind === "rss") && f.samples.length > 0);
    case "officials":
      return Boolean(ev.officialData.electedOfficials?.length);
    case "pois":
      return ev.localContext.nearbyPois.length > 0 || (ev.localContext.heritagePlaces?.length ?? 0) > 0;
    case "video":
      return ev.webData.liveFeeds.some((f) => f.kind === "youtube" && f.samples.length > 0);
    case "pdf_or_products":
      return ev.webData.liveFeeds.some((f) => f.kind === "shopify") || ev.webData.pdfExtracts.some((p) => p.structuredItems.some((i) => i.price));
    case "establishments_multi":
      return ev.officialData.establishments.length > 1;
    default:
      return true;
  }
}

/** Date de publication dans les `months` derniers mois (date absente ou illisible : considérée récente). */
export function isRecent(date: string | undefined, months: number, now = Date.now()): boolean {
  if (!date) return true;
  const t = Date.parse(date);
  if (Number.isNaN(t)) return true;
  return now - t <= months * 30.44 * 86_400_000;
}

/** Meilleure source d'horaires / de téléphone : officiel > site > OpenStreetMap (provenance exacte conservée). */
export function bestHours(ev: DiscoveryEvidence): { lines: string[]; prov: Provenance } | undefined {
  if (ev.officialData.openingHours?.length) return { lines: ev.officialData.openingHours, prov: P("service_public", "Annuaire Service Public", "verified_official") };
  if (ev.webData.openingHoursWeb.length) return { lines: ev.webData.openingHoursWeb, prov: P("website", "Site officiel (Schema.org)", "extracted_web", ev.webData.officialUrl) };
  const osm = ev.communityData.osmPlace;
  if (osm?.openingHours.length) return { lines: osm.openingHours, prov: P("osm", "OpenStreetMap", "extracted_community", osm.osmUrl) };
  return undefined;
}

export function bestPhone(ev: DiscoveryEvidence): { value: string; prov: Provenance } | undefined {
  if (ev.officialData.phone) return { value: ev.officialData.phone, prov: P("service_public", "Annuaire Service Public", "verified_official") };
  if (ev.webData.phoneWeb) return { value: ev.webData.phoneWeb, prov: P("website", "Site officiel", "extracted_web", ev.webData.officialUrl) };
  const osm = ev.communityData.osmPlace;
  if (osm?.phone) return { value: osm.phone, prov: P("osm", "OpenStreetMap", "extracted_community", osm.osmUrl) };
  const ordered = [...ev.webData.pagesSummary].sort((a, b) => Number(b.role === "contact") - Number(a.role === "contact"));
  for (const p of ordered) {
    const ph = extractPlainPhone(p.textExcerpt);
    if (ph) return { value: ph, prov: P("website", "Site officiel", "extracted_web", p.url) };
  }
  return undefined;
}

export function bestEmail(ev: DiscoveryEvidence): string | undefined {
  if (ev.officialData.email) return ev.officialData.email;
  if (ev.webData.emailWeb) return ev.webData.emailWeb;
  if (ev.communityData.osmPlace?.email) return ev.communityData.osmPlace.email;
  const ordered = [...ev.webData.pagesSummary].sort((a, b) => Number(b.role === "contact") - Number(a.role === "contact"));
  for (const p of ordered) {
    const m = extractPlainEmail(p.textExcerpt);
    if (m) return m;
  }
  return undefined;
}

function factsFaq(ev: DiscoveryEvidence, addressForm: "vous" | "tu" | "neutral"): Array<{ q: string; a: string; prov: Provenance }> {
  const out: Array<{ q: string; a: string; prov: Provenance }> = [];
  const e = ev.entity;
  const yourHours = addressForm === "tu" ? "vos horaires" : "vos horaires";
  const hours = bestHours(ev);
  if (hours) out.push({ q: `Quels sont ${yourHours} d'ouverture ?`, a: hours.lines.join(" · "), prov: hours.prov });
  if (e.address) out.push({ q: "Où se trouve l'adresse exacte ?", a: e.address, prov: P("sirene", "Registre SIRENE", "verified_official") });
  const phone = bestPhone(ev);
  if (phone) out.push({ q: "Comment joindre quelqu'un par téléphone ?", a: phone.value, prov: phone.prov });
  if (ev.communityData.osmPlace?.wheelchair) {
    const w = ev.communityData.osmPlace.wheelchair;
    out.push({ q: "Le lieu est-il accessible en fauteuil roulant ?", a: w === "yes" ? "Oui, accès de plain-pied." : w === "limited" ? "Accès partiel." : w === "no" ? "Non, pas d'accès adapté signalé." : w, prov: P("osm", "OpenStreetMap", "extracted_community", ev.communityData.osmPlace.osmUrl) });
  }
  const parkings = ev.localContext.nearbyPois.filter((p) => p.category === "Parking").slice(0, 3);
  if (parkings.length) out.push({ q: "Où se garer à proximité ?", a: parkings.map((p) => p.name).join(", "), prov: P("osm", "OpenStreetMap", "extracted_community", parkings[0].osmUrl) });
  return out;
}

export interface GenerateOptions {
  emit?: Emit;
  useLlm?: boolean;
  /** Permet de désactiver la recherche Wikimedia en direct pendant les tests unitaires hors ligne. */
  allowRemoteLookup?: boolean;
  /** `crawled_first` (défaut) : l'app reprend d'abord les contenus publiés par la structure ; `curated` : guides rédigés. */
  contentMode?: ContentMode;
  /** `false` : garde toutes les rubriques en listes d'articles (par défaut, les infos stables deviennent des pages à blocs). */
  pageLayout?: boolean;
}

export async function generateBlueprint(ev: DiscoveryEvidence, opts: GenerateOptions = {}): Promise<AppBlueprint> {
  const emit = opts.emit ?? (() => undefined);
  const e = ev.entity;
  const category = detectBusinessCategory(e, ev.userHints?.description ?? ev.webData.description ?? "");
  const profile: BusinessProfile = getProfile(category);
  const tone = ev.toneOfVoice;
  const af = tone.addressForm;

  /* ---------- Brand DNA ---------- */
  const { raw, isNoBrandRescue } = rawPaletteFromEvidence(ev, profile.sectorSeed);
  const palette = buildAccessiblePalette(raw, "light");
  emit("Palette WCAG", palette.wasAutoHealed ? `${palette.healLog.length} correction(s) : ${palette.healLog[0]}` : "Conforme AA sans correction");
  const fonts = chooseFonts(ev.visualRaw.detectedFonts, profile.defaultFontHeading, profile.defaultFontBody);
  const territorial = isTerritorialEntity(ev, category);
  const assets = ev.visualRaw.candidateAssets;
  const logo = assets.find((a) => a.roleHint === "logo") ?? assets.find((a) => a.roleHint === "app_icon");
  const icon = assets.find((a) => a.roleHint === "app_icon");
  const hero = assets.find((a) => a.roleHint === "hero_banner") ?? assets.find((a) => a.roleHint === "section_cover");
  const siteGallery = assets.filter((a) => a.roleHint === "gallery_item" || (a.roleHint === "hero_banner" && a !== hero)).slice(0, 8);
  // Photos libres des lieux remarquables (Wikimedia Commons via Wikidata) : réservées aux entités territoriales
  const heritageGallery = territorial
    ? (ev.localContext.heritagePlaces ?? []).map((h) => ({ url: h.imageUrl, alt: h.name, roleHint: "gallery_item", provenance: P("wikidata", `Wikimedia Commons — ${h.commonsFile}`, "extracted_community", `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(h.commonsFile.replace(/ /g, "_"))}`) }))
    : [];
  // Lieux remarquables d'abord (photos libres, légendées par le nom du lieu) ; photos du site pour compléter
  const gallery = [...heritageGallery, ...siteGallery.filter((g) => !heritageGallery.some((h) => h.url === g.url))].slice(0, 12) as typeof siteGallery;
  const appName = shortAppName(
    restoreSpelling(shortAppName(e.kind === "public_body" && e.city ? e.city : e.displayName), [
      ev.communityData.wikipediaSummary,
      ev.webData.description,
      ...ev.webData.pagesSummary.slice(0, 3).map((p) => `${p.title} ${p.textExcerpt.slice(0, 600)}`),
    ]),
  );
  const initials = monogramInitials(appName);
  let logoUrl = logo?.url;
  let logoProvenance = logo?.provenance;
  let iconUrl = icon?.url;
  if (!logoUrl) {
    const hosted = await hostGeneratedAsset(monogramSvg(initials, palette.primary, palette.textOnPrimary), "svg");
    logoUrl = hosted.publicUrl ?? hosted.localUrl;
    iconUrl = iconUrl ?? logoUrl;
    logoProvenance = P("ai", hosted.publicUrl ? `Monogramme généré (hébergé ${hosted.host})` : "Monogramme généré (aperçu local — hébergement HTTPS requis pour GoodBarber)", "inferred_ai");
    emit("No-Brand Rescue", `Monogramme « ${initials} » généré aux couleurs WCAG`);
  }

  /* ---------- Rubriques typées (Web-to-Mobile) ---------- */
  const facts = factsFaq(ev, af);
  const sections: BlueprintSection[] = [];
  for (const t of profile.sections) {
    if (!sectionRequirementMet(t, ev, gallery.length, facts.length)) continue;
    if (sections.some((s) => s.key === t.key)) continue;
    const base: BlueprintSection = { key: t.key, title: resolveCopy(t.title, af), goodbarberType: t.type, inMainMenu: t.inMainMenu, iconHint: t.icon, rationale: t.rationale, items: [] };
    switch (t.type) {
      case "event": {
        // Un événement récurrent (ex. « Apéro des randonneurs ») n'apparaît qu'une fois : prochaine date seulement
        const seenEvents = new Set<string>();
        const upcoming = [...ev.localContext.upcomingEvents]
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
          .filter((x) => {
            const k = foldText(x.title);
            if (seenEvents.has(k)) return false;
            seenEvents.add(k);
            return true;
          });
        base.items = upcoming.slice(0, 10).map((x) => ({
          title: x.title,
          summary: firstSentence(x.description, 160),
          bodyMarkdown: x.description,
          imageUrl: x.imageUrl,
          metadata: { startsAt: x.startsAt, endsAt: x.endsAt ?? x.startsAt, location: x.location, eventUrl: x.sourceUrl },
          provenance: x.sourceUrl?.includes("openagenda") ? P("openagenda", "OpenAgenda", "extracted_community", x.sourceUrl) : P("website", "Site officiel (Schema.org Event)", "extracted_web", x.sourceUrl),
        }));
        const ics = ev.webData.liveFeeds.find((f) => f.kind === "ics");
        if (ics) base.liveFeedUrl = ics.url;
        break;
      }
      case "map": {
        const places: SectionItem[] = [];
        for (const est of ev.officialData.establishments) {
          if (est.lat === undefined || est.lng === undefined) continue; // jamais de coordonnées inventées
          places.push({
            title: est.name,
            summary: est.address,
            imageUrl: places.length === 0 ? hero?.url ?? (territorial ? ev.communityData.wikipediaImage : undefined) : undefined, // la même photo sur chaque lieu serait sans rapport avec lui
            metadata: {
              address: est.address,
              latitude: est.lat,
              longitude: est.lng,
              category: e.kind === "public_body" ? "Services municipaux" : "Établissements",
              phone: bestPhone(ev)?.value,
              email: bestEmail(ev),
              website: ev.webData.officialUrl,
              openingHours: bestHours(ev)?.lines,
            },
            provenance: P("sirene", "Registre SIRENE (géocodage INSEE)", "verified_official"),
          });
        }
        if (!places.length && e.coordinates) {
          const hLines = e.officialOpeningHours ?? bestHours(ev)?.lines;
          const ph = e.officialPhone ?? bestPhone(ev)?.value;
          const descMd = [
            e.address ? `**Adresse** : ${e.address}` : undefined,
            ph ? `**Téléphone** : [${ph}](tel:${ph.replace(/\s+/g, "")})` : undefined,
            e.officialEmail ? `**Courriel** : ${e.officialEmail}` : undefined,
            hLines?.length ? `\n**Horaires d'ouverture**\n${hLines.map((l) => `- ${l}`).join("\n")}` : undefined,
          ]
            .filter(Boolean)
            .join("\n");
          places.push({
            title: e.kind === "public_body" ? `Mairie de ${e.city ?? appName}` : e.displayName,
            summary: e.address ?? `Point d'accueil principal de ${appName}`,
            bodyMarkdown: descMd || undefined,
            imageUrl: hero?.url ?? (territorial ? ev.communityData.wikipediaImage : undefined),
            metadata: {
              address: e.address ?? e.city ?? "",
              latitude: e.coordinates.lat,
              longitude: e.coordinates.lng,
              category: e.kind === "public_body" ? "Services municipaux" : "Accueil",
              phone: ph,
              email: e.officialEmail ?? bestEmail(ev),
              website: ev.webData.officialUrl,
              openingHours: hLines,
            },
            provenance: P(e.rawSource === "geo_api" ? "geo_api" : "sirene", e.rawSource === "geo_api" ? "Geo API (centre de la commune)" : "Registre officiel", "verified_official"),
          });
        }
        if (t.key === "around" || category === "municipality" || category === "hotel_tourism" || category === "public_institution") {
          for (const h of (ev.localContext.heritagePlaces ?? []).slice(0, 14)) {
            const descText = h.description ? `${h.description.charAt(0).toUpperCase() + h.description.slice(1)}.` : `${h.category} situé à ${e.city ?? appName}.`;
            const bodyMd = [
              descText,
              `Situé sur le territoire de ${e.city ?? appName}, ce site fait partie du patrimoine répertorié dans la catégorie « ${h.category} ».`,
              h.wikipediaUrl ? `[Consulter la fiche complète sur Wikipédia](${h.wikipediaUrl})` : undefined,
            ]
              .filter(Boolean)
              .join("\n\n");
            places.push({
              title: h.name,
              summary: descText,
              imageUrl: h.imageUrl,
              bodyMarkdown: bodyMd,
              metadata: { address: h.name, latitude: h.lat, longitude: h.lng, category: h.category, website: h.wikipediaUrl },
              provenance: P("wikidata", "Wikidata (coordonnées) · Wikimedia Commons (photo)", "extracted_community", h.wikidataUrl),
            });
          }
          for (const poi of ev.localContext.nearbyPois.slice(0, 16)) {
            places.push({
              title: poi.name,
              summary: poi.category,
              bodyMarkdown: `Équipement local répertorié sur OpenStreetMap (${poi.category})${poi.address ? ` — ${poi.address}` : ""}.`,
              metadata: { address: poi.address ?? poi.category, latitude: poi.lat, longitude: poi.lng, category: poi.category },
              provenance: P("osm", "OpenStreetMap", "extracted_community", poi.osmUrl),
            });
          }
          base.categories = [
            ...(places[0]?.metadata?.category ? [String(places[0].metadata.category)] : []),
            ...(ev.localContext.heritagePlaces ?? []).map((h) => h.category),
            ...ev.localContext.nearbyPois.map((p) => p.category),
          ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx).slice(0, 6);
        }
        base.items = places;
        if (!places.length) continue; // pas de carte sans coordonnées réelles
        break;
      }
      case "about": {
        if (t.key === "council") {
          base.items = composeCouncilItems(ev, appName);
          break;
        }
        base.items = composeAboutItems(ev, appName, { territorial }).slice(0, 6);
        break;
      }
      case "photo": {
        base.items = gallery.map((g) => ({ title: g.alt?.slice(0, 80) || appName, imageUrl: g.url, provenance: g.provenance }));
        break;
      }
      case "video": {
        const yt = ev.webData.liveFeeds.find((f) => f.kind === "youtube");
        base.items = (yt?.samples ?? []).slice(0, 8).map((v) => ({ title: v.title, summary: v.summary, metadata: { url: v.url }, provenance: P("youtube", "Chaîne YouTube (flux RSS)", "extracted_web", yt?.url) }));
        base.liveFeedUrl = yt?.url;
        break;
      }
      case "form": {
        base.formFields = profile.formFields;
        const ph = bestPhone(ev);
        const mail = bestEmail(ev);
        const fieldsList = profile.formFields.map((f) => `- **${f.label}**${f.required ? " (obligatoire)" : ""}`).join("\n");
        const directLine = [
          ph ? `- **Téléphone** : [${ph.value}](tel:${ph.value.replace(/\s+/g, "")})` : undefined,
          mail ? `- **Courriel** : [${mail}](mailto:${mail})` : undefined,
          e.address ? `- **Adresse** : ${e.address}` : undefined,
        ]
          .filter(Boolean)
          .join("\n");
        const formMd = [
          `## ${resolveCopy(profile.formTitle, af)}`,
          ev.webData.description ? ev.webData.description : undefined,
          `### Éléments à préciser\n${fieldsList}`,
          directLine ? `### Contact direct\n${directLine}` : undefined,
        ]
          .filter(Boolean)
          .join("\n\n");
        base.items = [
          {
            title: resolveCopy(profile.formTitle, af),
            summary: af === "tu" ? "Remplis le formulaire, on te répond vite." : "Remplissez le formulaire, nous vous répondons rapidement.",
            bodyMarkdown: formMd,
            blocks: [
              { kind: "quote", text: ph ? `Besoin d'une réponse rapide ? Appelez le ${ph.value}.` : "Précisez votre besoin et vos coordonnées ci-dessous." },
              { kind: "text", text: formMd },
            ],
            provenance: ph?.prov ?? AI("Formulaire métier proposé — à valider"),
          },
        ];
        break;
      }
      case "shop": {
        const shop = ev.webData.liveFeeds.find((f) => f.kind === "shopify");
        if (shop) {
          base.items = shop.samples.map((s) => ({ title: s.title, summary: s.summary, imageUrl: s.imageUrl, metadata: { price: s.price, url: s.url }, provenance: P("shopify", "Boutique Shopify (products.json)", "extracted_web", shop.url) }));
          base.liveFeedUrl = shop.url;
        } else {
          base.items = ev.webData.pdfExtracts.flatMap((p) => p.structuredItems.filter((i) => i.price).map((i) => ({ title: i.title, summary: i.detail, metadata: { price: i.price }, provenance: P("pdf", `PDF « ${p.fileName} »`, "extracted_web", p.url) }))).slice(0, 24);
        }
        break;
      }
      case "article":
      default: {
        if (t.key === "faq") {
          const offerTitles = sections.find((s) => s.goodbarberType === "article" && s.key !== "faq" && s.key !== "news")?.items.map((i) => i.title);
          base.items = composeRichFaq({ ev, appName, category, hours: bestHours(ev), phone: bestPhone(ev), email: bestEmail(ev), offerTitles });
          break;
        }
        if (["news", "blog"].includes(t.key)) {
          const feed = ev.webData.liveFeeds.find((f) => (f.kind === "wordpress" || f.kind === "rss") && f.samples.length);
          const freshFeed = feed ? { ...feed, samples: feed.samples.filter((x) => isRecent(x.date, 24)) } : undefined;
          if (feed && freshFeed && freshFeed.samples.length < feed.samples.length) {
            emit("Fraîcheur", `${feed.samples.length - freshFeed.samples.length} actualité(s) de plus de 2 ans écartée(s) du flux`);
          }
          const evFresh = freshFeed
            ? { ...ev, webData: { ...ev.webData, liveFeeds: ev.webData.liveFeeds.map((f) => (f === feed ? freshFeed : f)) } }
            : ev;
          base.items = composeNewsItems(evFresh, appName);
          if (freshFeed?.samples.length) base.liveFeedUrl = freshFeed.url;
          break;
        }
        const composed =
          t.key === "services" && e.kind === "public_body"
            ? composeMunicipalityServices({ ev, appName, hours: bestHours(ev), phone: bestPhone(ev), addressForm: af })
            : composeBusinessOfferItems({ ev, appName, profile, hours: bestHours(ev), phone: bestPhone(ev), email: bestEmail(ev) });
        if ((opts.contentMode ?? defaultContentMode()) === "crawled_first") {
          // Contenus réels d'abord : pages du site et PDF repris tels quels (un doute sera visible dans l'aperçu)
          const crawled = [
            ...composeCrawledPageItems(ev, { siteNames: [appName, e.displayName, e.legalName ?? ""], excludeRoles: ["news", "events", "faq", "contact", "about"] }),
            ...composePdfItems(ev),
          ];
          base.items = mergeCrawledFirst(crawled, composed);
          if (crawled.length) emit("Contenus du site", `${crawled.length} page(s)/document(s) du site repris tels quels dans « ${base.title} »`);
        } else {
          base.items = composed;
        }
      }
    }
    // Pas de rubrique vide dans l'app : une liste sans contenu sourcé (ex. flux d'actualités périmé) n'est pas créée
    if (["article", "event", "map", "photo", "video"].includes(base.goodbarberType) && base.items.length === 0) {
      emit("Rubrique écartée", `« ${base.title} » : aucun contenu sourcé et récent`);
      continue;
    }
    sections.push(base);
  }

  // Rubriques d'informations stables → pages à blocs (texte + image dessous) plutôt que listes d'articles
  const layout = opts.pageLayout === false ? { sections, converted: [] as string[] } : consolidateStaticSections(sections);
  if (layout.converted.length) {
    sections.splice(0, sections.length, ...layout.sections);
    emit("Mise en page", `${layout.converted.length} rubrique(s) en page à blocs plutôt qu'en liste d'articles : ${layout.converted.join(", ")}`);
  }

  /* ---------- Home ---------- */
  // Accroche : la méta-description du site parle souvent « du site » (« …sur notre site officiel… ») → inutilisable dans une app
  const siteSentence = firstSentence(ev.webData.description, 90);
  const webOnly = /\b(site|portail|page|internet|web|cliquez|naviguez|cookies?)\b/i;
  const tagline = siteSentence && !webOnly.test(siteSentence) ? siteSentence : resolveCopy(profile.heroPromise, af);
  const homeBlocks: HomeBlock[] = [{ order: 1, kind: "hero", title: appName, subtitle: tagline }];
  const shortcutTargets = sections.filter((s) => s.inMainMenu && s.goodbarberType !== "about").slice(0, 6);
  homeBlocks.push({ order: 2, kind: "shortcuts_grid", title: "Accès rapide", subtitle: shortcutTargets.map((s) => s.title).join(" · ") });
  const primaryOffer = sections.find((s) => s.goodbarberType === "article" && s.key !== "faq" && s.items.length);
  if (primaryOffer) homeBlocks.push({ order: 3, kind: "content_carousel", title: primaryOffer.title, targetSectionKey: primaryOffer.key });
  const news = sections.find((s) => s.goodbarberType === "article" && s.key !== primaryOffer?.key && s.key !== "faq" && s.items.length);
  if (news) homeBlocks.push({ order: 4, kind: "content_carousel", title: news.title, targetSectionKey: news.key });
  const agenda = sections.find((s) => s.goodbarberType === "event" && s.items.length);
  if (agenda) homeBlocks.push({ order: 5, kind: "events_preview", title: "À ne pas manquer", targetSectionKey: agenda.key });
  const shop = sections.find((s) => s.goodbarberType === "shop" && s.items.length);
  if (shop) homeBlocks.push({ order: 6, kind: "shop_featured", title: "Sélection du moment", targetSectionKey: shop.key });
  const gallerySec = sections.find((s) => s.goodbarberType === "photo" && s.items.length);
  if (gallerySec) homeBlocks.push({ order: 7, kind: "gallery_strip", title: gallerySec.title, targetSectionKey: gallerySec.key });
  const map = sections.find((s) => s.goodbarberType === "map");
  if (map) homeBlocks.push({ order: 8, kind: "map_preview", title: map.title, targetSectionKey: map.key });

  /* ---------- Shadow Personas ---------- */
  const audited = runShadowAudit({ sections, homeBlocks, personas: profile.personas });
  emit("Audit Shadow Personas", audited.audit.summary);

  /* ---------- Custom Code (P2) ---------- */
  const mayor = ev.officialData.electedOfficials?.find((x) => /^maire$/i.test(x.role.trim()))?.name;
  const custom = generateCustomCode({
    category,
    appName,
    city: e.city,
    palette,
    fontBody: fonts.body,
    title: profile.customCode.title,
    purpose: profile.customCode.purpose,
    sections: audited.sections,
    context: {
      phone: bestPhone(ev)?.value,
      email: bestEmail(ev),
      address: e.address,
      openingHours: bestHours(ev)?.lines,
      officialUrl: ev.webData.officialUrl,
      mayorName: mayor,
      officialLabels: e.officialLabels,
      landmarks: (ev.localContext.heritagePlaces ?? []).slice(0, 6).map((h) => ({ name: h.name, category: h.category })),
      events: ev.localContext.upcomingEvents.slice(0, 4).map((x) => ({ title: x.title, date: x.startsAt })),
      services: audited.sections.find((s) => (s.goodbarberType === "article" || layout.converted.includes(s.title)) && s.key !== "faq")?.items.slice(0, 6).map((i) => ({ title: i.title, summary: i.summary })),
    },
  });

  /* ---------- Pack de rétention ---------- */
  const coords = ev.officialData.establishments.find((x) => x.lat !== undefined)?.lat !== undefined
    ? { lat: ev.officialData.establishments.find((x) => x.lat !== undefined)!.lat!, lng: ev.officialData.establishments.find((x) => x.lng !== undefined)!.lng! }
    : e.coordinates;
  const retentionPack: AppBlueprint["retentionPack"] = {
    suggestedPushes: profile.pushes.map((p) => ({ title: resolveCopy(p.title, af), message: resolveCopy(p.message, af), timingHint: p.timingHint })),
    geofenceZone: coords
      ? { lat: coords.lat, lng: coords.lng, radiusMeters: category === "municipality" ? 2000 : category === "hotel_tourism" ? 500 : 250, welcomeMessage: af === "tu" ? `Tu es près de chez ${appName} : passe nous voir !` : `Vous êtes à deux pas de ${appName} : passez nous voir !` }
      : undefined,
  };

  // Secteurs « sérieux » (public, solidaire, santé, conseil) : la vivacité des couleurs ne doit pas rendre l'app « playful »
  const detected = toGbRegister(ev.visualRaw.aestheticRegister ?? profile.register, profile.register);
  const serious = e.kind === "public_body" || ["municipality", "public_institution", "association_social", "health", "professional_services", "education"].includes(category);
  const register = (serious && !["institutional", "editorial", "elegant", "neutral", profile.register].includes(detected) ? profile.register : detected) as AppBlueprint["goodbarberTarget"]["register"];
  const presenceStrategy = [
    "Niveau 0 — Présence minimale : exploitation maximale de l'Open Data, No-Brand Rescue (palette sectorielle WCAG + monogramme), rubriques métier pré-remplies à valider.",
    "Niveau 1 — Présence fragmentée : agrégation des réseaux, annuaires et contexte local, Smart Gap Prompts ciblés.",
    "Niveau 2 — Site vitrine : crawl intelligent, extraction PDF, Brand DNA CSS, mutation Web-to-Mobile de l'arborescence.",
    "Niveau 3 — Présence riche : flux vivants détectés, structuration multi-formats complète, Custom Code sur-mesure.",
  ][ev.onlinePresenceLevel];

  const draft: Omit<AppBlueprint, "personalizationScore"> = {
    runId: ev.runId,
    version: 1,
    appName,
    tagline,
    locale: "fr",
    businessCategory: category,
    businessLabel: profile.label,
    onlinePresenceLevel: ev.onlinePresenceLevel,
    presenceStrategy,
    goodbarberTarget: {
      appType: audited.sections.some((s) => s.goodbarberType === "shop" && s.items.length) ? "ecommerce" : profile.appType === "ecommerce" && !audited.sections.some((s) => s.goodbarberType === "shop") ? "content" : profile.appType,
      starter: profile.starter,
      register,
      recommendedMenuType: profile.menuType,
      proposeRequest: buildProposeRequest(appName, profile, ev, audited.sections),
      dropPagesHint: [],
    },
    brandDna: {
      palette,
      fontHeading: fonts.heading,
      fontBody: fonts.body,
      logoUrl,
      logoProvenance,
      iconUrl,
      heroImageUrl: hero?.url ?? (territorial ? ev.communityData.wikipediaImage : undefined),
      heroProvenance: hero?.provenance ?? (territorial && ev.communityData.wikipediaImage ? P("wikipedia", "Wikimedia Commons", "extracted_community", ev.communityData.wikipediaUrl) : undefined),
      galleryUrls: gallery.map((g) => g.url),
      monogramText: initials,
      isNoBrandRescue: isNoBrandRescue && !logo,
      aestheticRegister: ev.visualRaw.aestheticRegister ?? profile.register,
    },
    toneOfVoice: tone,
    homeBlocks: audited.homeBlocks,
    sections: audited.sections,
    liveFeeds: ev.webData.liveFeeds,
    customCodeIdea: { enabled: true, ...custom },
    retentionPack,
    shadowUxAudit: audited.audit,
    copilotLog: [],
    synthesisMode: "deterministic",
  };

  let bp: AppBlueprint = { ...draft, personalizationScore: computeScore(draft, ev) };
  emit("Illustration libre de droits", "Assignation d'images HD par rubrique et par fiche");
  bp = await illustrateBlueprint(bp, ev, { allowRemoteLookup: opts.allowRemoteLookup });
  // Images adaptées au sujet de chaque rubrique (la ville elle-même, ou le domaine d'activité) pour les fiches restées sans photo
  bp = await attachTopicalImages(bp, ev, { allowRemoteLookup: opts.allowRemoteLookup });
  bp = { ...bp, personalizationScore: computeScore(bp, ev) };

  if (opts.useLlm !== false && isLlmEnabled()) {
    emit("Enrichissement IA", "Micro-copie, FAQ et ton de marque (sorties structurées + sources)");
    bp = await llmEnrich(bp, ev, emit);
  }
  emit("Score de personnalisation", `${bp.personalizationScore.total}/100`);
  return bp;
}

function buildProposeRequest(appName: string, profile: BusinessProfile, ev: DiscoveryEvidence, sections: BlueprintSection[]): string {
  const e = ev.entity;
  return [
    `Une application pour « ${appName} »${e.city ? ` à ${e.city}` : ""} : ${profile.label.toLowerCase()}${e.nafLabel ? ` (${e.nafLabel})` : ""}.`,
    ev.webData.description ? `Présentation : ${firstSentence(ev.webData.description, 200)}` : "",
    `Rubriques souhaitées : ${sections.map((s) => s.title).join(", ")}.`,
    `Ton : ${describeTone(ev.toneOfVoice)}.`,
  ].filter(Boolean).join(" ").slice(0, 3900);
}

/* ---------------- Enrichissement LLM (optionnel, structuré, sourcé) ---------------- */
const EnrichSchema = z.object({
  tagline: z.string().describe("Accroche Home, 90 caractères max, dans le ton de la marque"),
  sectionIntros: z.array(z.object({ key: z.string(), intro: z.string() })).describe("Une phrase d'introduction par rubrique (clé existante)"),
  praisedStrengths: z.array(z.string()).describe("3 à 5 points forts réellement présents dans les sources, sinon vide"),
  extraFaq: z.array(z.object({ question: z.string(), answer: z.string(), sourceIndex: z.number().describe("Index de la source utilisée (0..n-1)") })).describe("Questions utiles dont la réponse est dans les sources fournies uniquement"),
  pushes: z.array(z.object({ title: z.string(), message: z.string(), timingHint: z.string() })),
});

async function llmEnrich(bp: AppBlueprint, ev: DiscoveryEvidence, emit: Emit): Promise<AppBlueprint> {
  const sources: Array<{ label: string; url?: string; text: string }> = [];
  if (ev.webData.description) sources.push({ label: "Meta description du site", url: ev.webData.officialUrl, text: ev.webData.description });
  for (const p of ev.webData.pagesSummary.slice(0, 6)) sources.push({ label: `Page « ${p.title} »`, url: p.url, text: p.textExcerpt });
  if (ev.communityData.wikipediaSummary) sources.push({ label: "Wikipédia", url: ev.communityData.wikipediaUrl, text: ev.communityData.wikipediaSummary.slice(0, 1200) });
  if (ev.officialData.openingHours?.length) sources.push({ label: "Horaires officiels (Service Public)", text: ev.officialData.openingHours.join(" ; ") });
  if (ev.userHints?.description) sources.push({ label: "Description fournie par l'utilisateur", text: ev.userHints.description });
  for (const p of ev.webData.pdfExtracts.slice(0, 2)) sources.push({ label: `PDF « ${p.fileName} »`, url: p.url, text: p.textExcerpt.slice(0, 1500) });

  const system = [
    "Tu es le rédacteur mobile d'un générateur d'applications GoodBarber.",
    "Règles absolues : n'invente JAMAIS d'horaires, de téléphones, d'adresses, de prix, de dates ou de noms d'élus. N'utilise que les sources fournies.",
    `Ton de marque : ${describeTone(ev.toneOfVoice)}. ${ev.toneOfVoice.addressForm === "tu" ? "Tutoie." : "Vouvoie."} Emojis : ${ev.toneOfVoice.emojiUsage}.`,
    "Écris en français, phrases courtes adaptées au mobile.",
  ].join("\n");
  const user = JSON.stringify({
    app: bp.appName,
    activite: bp.businessLabel,
    ville: ev.entity.city,
    rubriques: bp.sections.map((s) => ({ key: s.key, title: s.title, type: s.goodbarberType })),
    sources: sources.map((s, i) => ({ index: i, label: s.label, text: s.text })),
  });
  const res = await llmStructured({ schema: EnrichSchema, system, user, effort: "low", maxTokens: 6000 });
  if (!res.ok || !res.data) {
    emit("Enrichissement IA", `Ignoré (${res.error}) — synthèse déterministe conservée`);
    return bp;
  }
  const d = res.data;
  const sections = bp.sections.map((s) => {
    const intro = d.sectionIntros.find((x) => x.key === s.key)?.intro;
    if (s.key === "faq" && d.extraFaq.length) {
      const extra = d.extraFaq
        .filter((f) => sources[f.sourceIndex])
        .slice(0, 5)
        .map((f, idx) => {
          const img = s.items[idx % Math.max(1, s.items.length)]?.imageUrl ?? bp.brandDna.heroImageUrl;
          const blocks = [
            ...(img ? [{ kind: "photo" as const, image: img, altText: f.question.slice(0, 200), isThumbnail: true }] : []),
            { kind: "quote" as const, text: f.answer.slice(0, 180) },
            { kind: "text" as const, text: f.answer },
          ];
          return {
            title: f.question,
            summary: f.answer.slice(0, 150),
            bodyMarkdown: f.answer,
            imageUrl: img,
            blocks,
            provenance: P("ai", `Reformulé par l'IA depuis : ${sources[f.sourceIndex].label}`, "inferred_ai" as const, sources[f.sourceIndex].url),
          };
        });
      return { ...s, items: [...s.items, ...extra].slice(0, 12), rationale: intro ? `${s.rationale} — ${intro}` : s.rationale };
    }
    return intro ? { ...s, rationale: `${s.rationale}`, items: s.items, intro } : s;
  });
  const updated: AppBlueprint = {
    ...bp,
    tagline: d.tagline.slice(0, 110) || bp.tagline,
    sections: sections.map((s) => {
      const { intro, ...rest } = s as BlueprintSection & { intro?: string };
      if (intro && rest.items[0] && !rest.items[0].summary) rest.items[0] = { ...rest.items[0], summary: intro };
      return rest;
    }),
    homeBlocks: bp.homeBlocks.map((b) => (b.kind === "hero" ? { ...b, subtitle: d.tagline.slice(0, 110) || b.subtitle } : b)),
    retentionPack: { ...bp.retentionPack, suggestedPushes: d.pushes.length ? d.pushes.slice(0, 3) : bp.retentionPack.suggestedPushes },
    synthesisMode: "llm",
  };
  ev.communityData.praisedStrengths = d.praisedStrengths;
  return { ...updated, personalizationScore: computeScore(updated, ev) };
}
