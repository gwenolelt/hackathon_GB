/**
 * Compositeur Éditorial Mobile-First (Étape 4) :
 * Transforme les preuves brutes (`DiscoveryEvidence`) en fiches structurées multi-blocs
 * (encadrés `quote`, sous-titres `##`, listes à puces, liens cliquables, provenance exacte)
 * adaptées à la lecture smartphone et à l'injection dans GoodBarber (`content_add`).
 *
 * Invariant anti-hallucination (AGENTS.md §3.3) :
 *  - Jamais d'invention d'horaires, de téléphones, d'adresses, de prix ou de noms d'élus.
 *  - Chaque fiche porte sa `Provenance` exacte ; les guides pratiques généraux sont
 *    tagués `inferred_ai` / à valider.
 */
import type { ContentBlockSpec, SectionItem } from "@/schemas/blueprint";
import type { DiscoveryEvidence, Provenance } from "@/schemas/evidence";
import { foldText, nowIso } from "@/lib/http";
import type { BusinessCategory, BusinessProfile } from "./profiles";
import { pickVariant } from "./personalization-engine";

const P = (sourceType: string, sourceLabel: string, confidence: Provenance["confidence"], sourceUrl?: string): Provenance => ({
  sourceType,
  sourceLabel,
  confidence,
  sourceUrl,
  extractedAt: nowIso(),
});

function cleanExcerpt(text: string, max = 1400): string {
  return text
    .replace(/\uFFFD/g, "")
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, max);
}

/**
 * Nettoie le bruit HTML d'un extrait de page web (en-tête téléphone/email, fil d'Ariane,
 * menus latéraux répétés, boutons isolés « Contactez-nous » / « En savoir plus »).
 */
export function sanitizeWebText(raw: string, appName?: string): string {
  const ctaLine = /^(contactez-nous|nous contacter|en savoir plus|plus d'informations|accueil|home|nos activit[eé]s|nos services|nos prestations|formulaire de contact|informations de contact|voir plus|lire la suite|menu|navigation)$/i;
  const contactTopLine = /^[-•*\s]*(?:[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}|(?:\+33|0)[1-9](?:[\s.-]?\d{2}){4})$/i;
  const appHeadingRe = appName ? new RegExp(`^${appName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s*[:\\-–|]\\s*à propos)?$`, "i") : undefined;

  const rawLines = raw.replace(/\uFFFD/g, "").split("\n");
  const filtered: string[] = [];
  let inLead = true;
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i].trim();
    if (!line || /^[-•*–—]+$/.test(line)) continue;
    if (ctaLine.test(line)) continue;
    if (inLead && (contactTopLine.test(line) || (appHeadingRe && appHeadingRe.test(line)))) continue;
    // Supprime les puces de menu latéral au tout début (lignes `- Rubrique` courtes sans `:`)
    if (inLead && i < 16 && /^[-•*]\s+[^:\n]{2,55}$/.test(line) && !/[.!?]/.test(line)) {
      const next = rawLines.slice(i + 1, i + 4).some((l) => l.trim().length > 65);
      if (next || /^[-•*]\s+/.test(rawLines[i + 1]?.trim() ?? "")) continue;
    }
    inLead = false;
    if (filtered.at(-1)?.toLowerCase() === line.toLowerCase()) continue;
    filtered.push(line);
  }
  return filtered.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

function humanizeSlug(pageUrl: string): string | undefined {
  try {
    const segs = new URL(pageUrl).pathname.split("/").filter((s) => s && !/^\d+$/.test(s));
    const last = segs.at(-1);
    if (!last || last.length < 3) return undefined;
    const words = decodeURIComponent(last)
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/\bdeau\b/gi, "d'eau")
      .replace(/\bdair\b/gi, "d'air")
      .replace(/\benergies\b/gi, "énergies")
      .replace(/\belectricite\b/gi, "électricité")
      .replace(/\bcreation\b/gi, "création")
      .replace(/\brenovation\b/gi, "rénovation")
      .replace(/\bamenagement\b/gi, "aménagement")
      .replace(/\bbatiment\b/gi, "bâtiment")
      .replace(/\bchaudiere\b/gi, "chaudière")
      .replace(/\bdepannage\b/gi, "dépannage")
      .replace(/\breparation\b/gi, "réparation")
      .replace(/\bequipement\b/gi, "équipement")
      .trim();
    if (!words || words.length < 3) return undefined;
    return words.charAt(0).toUpperCase() + words.slice(1);
  } catch {
    return undefined;
  }
}

/**
 * Déduit un titre métier fidèle pour une sous-page :
 * - ne coupe jamais sur un trait d'union interne (ex. « Contactez-nous »),
 * - si le `<title>` est identique au titre de l'accueil, retrouve le vrai titre dans le slug ou le texte.
 */
export function deriveOfferPageTitle(
  page: { url: string; title: string; textExcerpt: string },
  opts: { homeTitle?: string; appName: string; fallback: string; cleanedText?: string },
): string {
  const { homeTitle, appName, fallback, cleanedText } = opts;
  const rawHead = page.title.split(/\s+[|–—-]\s+/)[0].trim();
  const isGenericOrHome =
    !rawHead ||
    foldText(rawHead) === foldText(appName) ||
    (homeTitle ? foldText(page.title) === foldText(homeTitle) || foldText(rawHead) === foldText(homeTitle.split(/\s+[|–—-]\s+/)[0]) : false) ||
    /^(accueil|home|nos activit|nos services|prestations|bienvenue)/.test(foldText(rawHead));

  if (!isGenericOrHome && rawHead.length >= 3) return rawHead.slice(0, 90);

  const slugTitle = humanizeSlug(page.url);
  const textLines = (cleanedText ?? sanitizeWebText(page.textExcerpt, appName))
    .split("\n")
    .map((l) => l.replace(/^#+\s*/, "").trim())
    .filter((l) => l.length >= 3 && l.length <= 80);

  if (slugTitle) {
    const slugFold = foldText(slugTitle);
    // Privilégier la graphie exacte trouvée dans les titres de la page si elle correspond au slug
    const exactInPage = textLines.find((l) => {
      const f = foldText(l);
      return f === slugFold || (slugFold.length >= 8 && f.includes(slugFold.slice(0, 12)));
    });
    if (exactInPage) return exactInPage;
    return slugTitle.slice(0, 90);
  }

  const firstShortHeading = textLines.find((l) => !/[.!?]$/.test(l) && foldText(l) !== foldText(appName));
  return firstShortHeading ?? fallback;
}

function buildArticleBlocks(opts: { quote?: string; bodyMarkdown: string; imageUrl?: string; caption?: string }): ContentBlockSpec[] {
  const blocks: ContentBlockSpec[] = [];
  if (opts.imageUrl) {
    blocks.push({ kind: "photo", image: opts.imageUrl, caption: opts.caption, isThumbnail: true });
  }
  if (opts.quote) {
    blocks.push({ kind: "quote", text: opts.quote.slice(0, 260) });
  }
  blocks.push({ kind: "text", text: opts.bodyMarkdown });
  return blocks;
}

function findCrawledPage(ev: DiscoveryEvidence, pattern: RegExp) {
  return ev.webData.pagesSummary.find((p) => p.role !== "home" && pattern.test(`${p.title} ${p.url} ${p.textExcerpt.slice(0, 250)}`) && p.textExcerpt.length > 80);
}

/**
 * Construit les dossiers complets de `Démarches & services` pour une commune / mairie.
 */
export function composeMunicipalityServices(args: {
  ev: DiscoveryEvidence;
  appName: string;
  hours?: { lines: string[]; prov: Provenance };
  phone?: { value: string; prov: Provenance };
  addressForm: "vous" | "tu" | "neutral";
  seed?: number;
}): SectionItem[] {
  const { ev, appName, hours, phone, addressForm } = args;
  const seed = args.seed ?? 0;
  const e = ev.entity;
  const city = e.city ?? appName;
  const siteUrl = ev.webData.officialUrl;
  const email = ev.officialData.email ?? ev.webData.emailWeb;
  const items: SectionItem[] = [];
  const tu = addressForm === "tu";

  // 1. Accueil & horaires officiels (épinglé en tête)
  const accueilMd = [
    `## Coordonnées et accueil du public`,
    e.address ? `- **Adresse** : ${e.address}` : undefined,
    phone ? `- **Téléphone** : [${phone.value}](tel:${phone.value.replace(/\s+/g, "")})` : undefined,
    email ? `- **Courriel** : ${email}` : undefined,
    siteUrl ? `- **Site officiel** : [Consulter le portail](${siteUrl})` : undefined,
    e.population ? `- **Commune** : ${city} (${e.population.toLocaleString("fr-FR")} habitants)` : undefined,
    hours?.lines.length ? `\n## Horaires d'ouverture\n${hours.lines.map((h) => `- ${h}`).join("\n")}` : undefined,
    `\n## Conseils pratiques\n- ${tu ? "Prépare tes pièces justificatives avant de passer au guichet." : "Préparez vos pièces justificatives avant de vous présenter au guichet."}\n- Pour les titres d'identité (CNI / passeport), effectuez d'abord votre pré-demande en ligne sur ANTS.`,
  ]
    .filter(Boolean)
    .join("\n");

  const accueilQuote = [
    hours?.lines[0] ? `Horaires : ${hours.lines[0]}` : undefined,
    phone ? `Tél. ${phone.value}` : undefined,
    e.address,
  ]
    .filter(Boolean)
    .join(" · ");

  const accueilTitle = pickVariant(
    [
      `Accueil, horaires & contacts — ${city}`,
      `Guichet de la mairie & horaires (${city})`,
      `Contacter la mairie de ${city}`,
      `Horaires et accueil du public — ${city}`,
    ] as const,
    seed,
    1,
  );

  items.push({
    title: accueilTitle,
    summary: accueilQuote || `Informations officielles d'accueil de la mairie de ${city}.`,
    bodyMarkdown: accueilMd,
    pinned: true,
    blocks: buildArticleBlocks({ quote: accueilQuote || undefined, bodyMarkdown: accueilMd }),
    metadata: { openingHours: hours?.lines, phone: phone?.value, email, address: e.address },
    provenance: hours?.prov ?? phone?.prov ?? P("service_public", "Annuaire Service Public", "verified_official", "https://lannuaire.service-public.fr"),
  });

  // 2. Pages réellement crawlées sur le site de la mairie (hors thèmes déjà couverts ci-dessous)
  const homeTitle = ev.webData.pagesSummary.find((p) => p.role === "home")?.title;
  const coveredUrls = new Set<string>();
  const cniPage = findCrawledPage(ev, /carte.?d.?identit|passeport|titre|cni/i);
  const civilPage = findCrawledPage(ev, /etat.?civil|naissance|mariage|pacs|deces|demarche/i);
  const pluPage = findCrawledPage(ev, /\bplu\b|urbanisme|permis|cadastre|travaux|amenagement/i);
  const partPage = findCrawledPage(ev, /participati|election|vote|citoyen|jeune|ecole|scolaire/i);
  const marchesPage = findCrawledPage(ev, /marche|public|subvention|association|salle|economi/i);
  for (const p of [cniPage, civilPage, pluPage, partPage, marchesPage]) if (p) coveredUrls.add(p.url);

  const extraLocalPages = ev.webData.pagesSummary.filter(
    (p) =>
      p.role !== "home" &&
      p.role !== "contact" &&
      p.role !== "about" &&
      !coveredUrls.has(p.url) &&
      p.textExcerpt.length > 120 &&
      !/mentions|cookies|confidentialite|plan-du-site/i.test(p.url),
  );
  for (const p of extraLocalPages.slice(0, 2)) {
    const cleaned = cleanExcerpt(sanitizeWebText(p.textExcerpt, appName), 1100);
    const title = deriveOfferPageTitle(p, { homeTitle, appName, fallback: `Service de ${city}`, cleanedText: cleaned });
    const first = cleaned.split(/(?<=[.!?])\s/)[0] ?? "";
    const bodyMd = [`## ${title}`, cleaned, `[Consulter sur le site de ${city}](${p.url})`].join("\n\n");
    items.push({
      title,
      summary: first.slice(0, 150) || title,
      bodyMarkdown: bodyMd,
      blocks: buildArticleBlocks({ quote: first.length >= 25 ? first.slice(0, 180) : undefined, bodyMarkdown: bodyMd }),
      provenance: P("website", `Site officiel de ${city}`, "extracted_web", p.url),
    });
  }

  // 3. Carte d'identité & Passeport (fusionne la page crawlée si présente)
  const cniMd = [
    cniPage ? `## Informations locales de ${city}\n${cleanExcerpt(sanitizeWebText(cniPage.textExcerpt, appName), 900)}` : undefined,
    `## Étapes de la démarche\n- **1. Pré-demande en ligne** : créez votre dossier sur [ants.gouv.fr](https://ants.gouv.fr) pour gagner du temps au guichet.\n- **2. Pièces à préparer** : photo d'identité récente (< 6 mois, norme ISO), justificatif de domicile de moins d'un an, ancien titre (ou déclaration de perte/vol) et timbre fiscal (gratuit pour une 1re CNI ou un renouvellement, 86 € pour un passeport majeur).\n- **3. Dépôt & prise d'empreintes** : présentez-vous en mairie avec votre numéro de pré-demande.`,
    phone ? `\n## Prendre rendez-vous\nContactez le standard de ${city} au **${phone.value}** avant votre déplacement.` : undefined,
  ]
    .filter(Boolean)
    .join("\n\n");

  items.push({
    title: pickVariant(["Carte d'identité & passeport biométrique", "Titres d'identité (CNI & passeport)", `Renouveler sa CNI ou son passeport à ${city}`] as const, seed, 2),
    summary: "Pré-demande ANTS, pièces justificatives et prise de rendez-vous en mairie.",
    bodyMarkdown: cniMd,
    blocks: buildArticleBlocks({
      quote: pickVariant(
        [
          "Gagnez du temps au guichet en préparant votre pré-demande sur ants.gouv.fr avant votre passage.",
          `Pensez au rendez-vous préalable en mairie de ${city} après votre pré-demande ANTS.`,
        ] as const,
        seed,
        3,
      ),
      bodyMarkdown: cniMd,
    }),
    provenance: cniPage ? P("website", "Site officiel de la mairie", "extracted_web", cniPage.url) : P("service_public", "Service-Public.fr", "verified_official", "https://www.service-public.fr/particuliers/vosdroits/N358"),
  });

  // 4. État civil
  const civilMd = [
    civilPage ? `## Service État civil de ${city}\n${cleanExcerpt(sanitizeWebText(civilPage.textExcerpt, appName), 900)}` : undefined,
    `## Actes et démarches courantes\n- **Acte de naissance, mariage ou décès** : demande gratuite en ligne sur service-public.fr ou directement au guichet.\n- **Mariage & PACS** : retrait du dossier en mairie au moins 1 à 2 mois avant la date souhaitée.\n- **Livret de famille & parrainage civil** : mise à jour gratuite sur présentation des pièces justificatives.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  items.push({
    title: pickVariant(["État civil : actes, mariage & PACS", "Actes d'état civil & livret de famille", `État civil à ${city}`] as const, seed, 4),
    summary: "Actes de naissance, mariage, PACS, livret de famille et démarches gratuites.",
    bodyMarkdown: civilMd,
    blocks: buildArticleBlocks({
      quote: "Les demandes d'actes d'état civil sont entièrement gratuites auprès de votre mairie.",
      bodyMarkdown: civilMd,
    }),
    provenance: civilPage ? P("website", "Site officiel de la mairie", "extracted_web", civilPage.url) : P("service_public", "Service-Public.fr", "verified_official", "https://www.service-public.fr/particuliers/vosdroits/N359"),
  });

  // 5. Urbanisme & PLU (fusionne la page PLU crawlée si trouvée)
  const pluMd = [
    pluPage ? `## Plan Local d'Urbanisme (PLU) — ${city}\n${cleanExcerpt(sanitizeWebText(pluPage.textExcerpt, appName), 1000)}` : undefined,
    `## Autorisations de travaux\n- **Déclaration préalable (DP)** : ravalement, clôture, abri de jardin > 5 m², modification de façade ou toiture.\n- **Permis de construire** : construction neuve ou extension importante.\n- **Certificat d'urbanisme** : vérifier la constructibilité et les règles applicables à une parcelle avant un achat.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  items.push({
    title: pickVariant(["Urbanisme, PLU & autorisations de travaux", `Urbanisme & travaux à ${city}`, "Permis de construire, DP & PLU"] as const, seed, 5),
    summary: "Règles d'urbanisme, Plan Local d'Urbanisme, déclaration préalable et permis de construire.",
    bodyMarkdown: pluMd,
    blocks: buildArticleBlocks({
      quote: `Vérifiez le zonage du PLU de ${city} et déposez votre dossier d'urbanisme avant tout début de chantier.`,
      bodyMarkdown: pluMd,
    }),
    provenance: pluPage ? P("website", "Site officiel (Urbanisme / PLU)", "extracted_web", pluPage.url) : P("service_public", "Service-Public.fr", "verified_official", "https://www.service-public.fr/particuliers/vosdroits/N319"),
  });

  // 6. Citoyenneté, élections & jeunesse
  const citoyenMd = [
    partPage ? `## Vie citoyenne à ${city}\n${cleanExcerpt(sanitizeWebText(partPage.textExcerpt, appName), 900)}` : undefined,
    `## Vos démarches citoyennes\n- **Inscription sur les listes électorales** : possible toute l'année en mairie ou sur service-public.fr (pièce d'identité + justificatif de domicile).\n- **Recensement citoyen (16 ans)** : obligatoire dans les 3 mois suivant le 16e anniversaire, indispensable pour la JDC et le baccalauréat.\n- **Vie scolaire & périscolaire** : inscriptions, cantine et accueil de loisirs auprès du guichet famille.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  items.push({
    title: pickVariant(["Citoyenneté, élections & vie scolaire", `Élections, école & jeunesse à ${city}`, "Inscriptions scolaires & citoyenneté"] as const, seed, 6),
    summary: "Listes électorales, recensement citoyen à 16 ans, inscriptions scolaires et participation.",
    bodyMarkdown: citoyenMd,
    blocks: buildArticleBlocks({
      quote: "Le recensement citoyen dès 16 ans est obligatoire et s'effectue rapidement en mairie.",
      bodyMarkdown: citoyenMd,
    }),
    provenance: partPage ? P("website", "Site officiel de la mairie", "extracted_web", partPage.url) : P("service_public", "Service-Public.fr", "verified_official", "https://www.service-public.fr/particuliers/vosdroits/N19810"),
  });

  // 7. Marchés publics / vie économique & associative
  const assocMd = [
    marchesPage ? `## Informations de la commune\n${cleanExcerpt(sanitizeWebText(marchesPage.textExcerpt, appName), 950)}` : undefined,
    `## Vie associative & marchés publics\n- **Associations locales** : demande de subvention annuelle, réservation d'équipement municipal ou autorisation de buvette.\n- **Entreprises & fournisseurs** : consultation des avis d'appels publics à la concurrence et dossiers de consultation.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  items.push({
    title: marchesPage ? "Marchés publics & vie associative" : pickVariant(["Associations, salles & démarches pro", `Vie associative & salles à ${city}`] as const, seed, 7),
    summary: "Subventions, réservations de salles municipales et consultation des marchés publics.",
    bodyMarkdown: assocMd,
    blocks: buildArticleBlocks({ bodyMarkdown: assocMd }),
    provenance: marchesPage ? P("website", "Site officiel de la mairie", "extracted_web", marchesPage.url) : P("ai", "Guide pratique municipal — à valider", "inferred_ai"),
  });

  return items;
}

/**
 * Construit les actualités & vie locale même en l'absence de flux RSS récent
 * (à partir des flux vivants, des pages culture/agenda du site et des événements OpenAgenda).
 */
export function composeNewsItems(ev: DiscoveryEvidence, appName: string): SectionItem[] {
  const items: SectionItem[] = [];
  const seenTitles = new Set<string>();
  const addUnique = (item: SectionItem) => {
    const k = foldText(item.title);
    if (!k || seenTitles.has(k)) return;
    seenTitles.add(k);
    items.push(item);
  };

  // 1. Flux WordPress / RSS récent
  const feed = ev.webData.liveFeeds.find((f) => (f.kind === "wordpress" || f.kind === "rss") && f.samples.length);
  if (feed) {
    for (const s of feed.samples.slice(0, 6)) {
      const body = s.summary ? `${s.summary}\n\n[Lire l'article complet](${s.url ?? feed.url})` : `Consultez l'actualité sur le portail de ${appName}.`;
      addUnique({
        title: s.title,
        summary: s.summary?.slice(0, 160),
        bodyMarkdown: body,
        imageUrl: s.imageUrl,
        blocks: buildArticleBlocks({ bodyMarkdown: body, imageUrl: s.imageUrl }),
        metadata: { url: s.url, date: s.date },
        provenance: P(feed.kind, feed.kind === "wordpress" ? "Site (API WordPress)" : "Flux RSS du site", "extracted_web", s.url ?? feed.url),
      });
    }
  }

  // 2. Pages éditoriales crawlées (hors contact/mentions/a-propos)
  const homeTitle = ev.webData.pagesSummary.find((p) => p.role === "home")?.title;
  const editorialPages = ev.webData.pagesSummary.filter(
    (p) =>
      p.role !== "home" &&
      p.role !== "contact" &&
      p.role !== "about" &&
      p.textExcerpt.length > 100 &&
      !/mentions|cookies|politique-de-confidentialite|\/(contact|a-propos|about)(\/|$)/i.test(p.url),
  );
  for (const p of editorialPages.slice(0, 6)) {
    const cleaned = sanitizeWebText(p.textExcerpt, appName);
    const title = deriveOfferPageTitle(p, { homeTitle, appName, fallback: appName, cleanedText: cleaned });
    const excerpt = cleanExcerpt(cleaned, 1200);
    const body = `${excerpt}\n\n[Consulter la page d'origine](${p.url})`;
    addUnique({
      title,
      summary: excerpt.split(/(?<=[.!?])\s/)[0]?.slice(0, 160),
      bodyMarkdown: body,
      blocks: buildArticleBlocks({ bodyMarkdown: body }),
      provenance: P("website", "Site officiel", "extracted_web", p.url),
    });
  }

  // 3. Points forts issus des événements à venir si peu d'actus
  if (items.length < 3 && ev.localContext.upcomingEvents.length) {
    for (const evItem of ev.localContext.upcomingEvents.slice(0, 3)) {
      const body = [
        evItem.description ? cleanExcerpt(evItem.description, 800) : `Événement programmé à ${evItem.location ?? appName}.`,
        evItem.location ? `- **Lieu** : ${evItem.location}` : undefined,
        `- **Date** : ${evItem.startsAt.slice(0, 10)}`,
        evItem.sourceUrl ? `\n[Détails de l'événement](${evItem.sourceUrl})` : undefined,
      ]
        .filter(Boolean)
        .join("\n");
      addUnique({
        title: `À l'agenda : ${evItem.title}`,
        summary: evItem.location ?? evItem.description?.slice(0, 150),
        bodyMarkdown: body,
        imageUrl: evItem.imageUrl,
        blocks: buildArticleBlocks({ bodyMarkdown: body, imageUrl: evItem.imageUrl }),
        provenance: P("openagenda", "OpenAgenda", "extracted_community", evItem.sourceUrl),
      });
    }
  }

  return items.slice(0, 8);
}

/**
 * Construit une FAQ riche et illustrable (400–800 caractères par réponse) pour n'importe quel profil.
 */
export function composeRichFaq(args: {
  ev: DiscoveryEvidence;
  appName: string;
  category: BusinessCategory;
  hours?: { lines: string[]; prov: Provenance };
  phone?: { value: string; prov: Provenance };
  email?: string;
  offerTitles?: string[];
  seed?: number;
  addressForm?: "vous" | "tu" | "neutral";
  specialtyLabel?: string;
}): SectionItem[] {
  const { ev, appName, category, hours, phone, email, offerTitles } = args;
  const seed = args.seed ?? 0;
  const tu = args.addressForm === "tu";
  const e = ev.entity;
  const items: SectionItem[] = [];

  for (const f of ev.webData.faq.slice(0, 6)) {
    const body = cleanExcerpt(f.answer, 900);
    items.push({
      title: f.question,
      summary: body.slice(0, 150),
      bodyMarkdown: body,
      blocks: buildArticleBlocks({ quote: body.slice(0, 180), bodyMarkdown: body }),
      provenance: P("website", "FAQ du site (Schema.org FAQPage)", "extracted_web", f.sourceUrl),
    });
  }

  if (hours) {
    const body = [
      `## Horaires d'ouverture de ${appName}`,
      hours.lines.map((l) => `- ${l}`).join("\n"),
      phone ? `\n${tu ? `Avant de passer, vérifie une disponibilité au **${phone.value}**.` : `Avant de vous déplacer, vous pouvez vérifier une disponibilité ou prendre rendez-vous au **${phone.value}**.`}` : "",
      e.address ? `\n**Adresse d'accueil** : ${e.address}.` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const qHours = pickVariant(
      [
        `À quels horaires ${appName} est-il ouvert ?`,
        `Quels sont les créneaux d'accueil de ${appName} ?`,
        "Quels sont les horaires d'ouverture ?",
        `Quand se rendre chez ${appName} ?`,
      ] as const,
      seed,
      10,
    );
    items.push({
      title: qHours,
      summary: hours.lines.join(" · ").slice(0, 150),
      bodyMarkdown: body,
      blocks: buildArticleBlocks({ quote: hours.lines[0], bodyMarkdown: body }),
      provenance: hours.prov,
    });
  }

  if (e.address) {
    const parkings = ev.localContext.nearbyPois.filter((p) => p.category === "Parking").slice(0, 4);
    const body = [
      `## Localisation et accès`,
      `**Adresse** : ${e.address}.`,
      e.coordinates ? `${tu ? "Ouvre" : "Utilisez"} l'onglet carte de l'application pour lancer l'itinéraire GPS en un tap.` : "",
      parkings.length ? `\n## Stationnement à proximité\n${parkings.map((p) => `- ${p.name}${p.address ? ` (${p.address})` : ""}`).join("\n")}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    const qPlace = pickVariant(
      [
        `Où se situe ${appName} et comment y accéder ?`,
        `Comment se rendre chez ${appName}${e.city ? ` (${e.city})` : ""} ?`,
        `Quelle est l'adresse exacte de ${appName} ?`,
      ] as const,
      seed,
      11,
    );
    items.push({
      title: qPlace,
      summary: e.address,
      bodyMarkdown: body,
      blocks: buildArticleBlocks({ quote: e.address, bodyMarkdown: body }),
      provenance: P("sirene", "Registre SIRENE (INSEE)", "verified_official"),
    });
  }

  const mail = email ?? ev.officialData.email ?? ev.webData.emailWeb;
  if (phone || mail) {
    const body = [
      `## Canaux de contact directs`,
      phone ? `- **Par téléphone** : [${phone.value}](tel:${phone.value.replace(/\s+/g, "")})` : undefined,
      mail ? `- **Par courriel** : [${mail}](mailto:${mail})` : undefined,
      ev.webData.officialUrl ? `- **Site internet** : [${ev.webData.officialUrl}](${ev.webData.officialUrl})` : undefined,
      `\n${tu ? "Tu peux aussi passer" : "Vous pouvez également utiliser"} le formulaire dédié dans l'application pour adresser une demande structurée.`,
    ]
      .filter(Boolean)
      .join("\n");
    const qContact = pickVariant(
      [
        `Comment joindre ${appName} directement ?`,
        `Quel est le moyen le plus rapide pour contacter ${appName} ?`,
        `Comment contacter l'équipe de ${appName} ?`,
      ] as const,
      seed,
      12,
    );
    items.push({
      title: qContact,
      summary: [phone?.value, mail].filter(Boolean).join(" · "),
      bodyMarkdown: body,
      blocks: buildArticleBlocks({ quote: phone ? `Téléphone : ${phone.value}` : mail, bodyMarkdown: body }),
      provenance: phone?.prov ?? P("website", "Site officiel", "extracted_web", ev.webData.officialUrl),
    });
  }

  if (category === "municipality") {
    items.push(
      {
        title: pickVariant(["Comment demander une carte d'identité ou un passeport ?", `Où faire sa carte d'identité à ${e.city ?? appName} ?`] as const, seed, 13),
        summary: "Pré-demande ANTS, pièces justificatives et dépôt en mairie.",
        bodyMarkdown:
          "## Étapes à suivre\n- Réalisez votre pré-demande gratuite sur **ants.gouv.fr**.\n- Rassemblez votre justificatif de domicile (< 1 an), une photo d'identité conforme et l'ancien titre.\n- Déposez votre dossier au guichet de la mairie aux horaires d'ouverture.",
        blocks: buildArticleBlocks({
          quote: "La pré-demande sur ants.gouv.fr accélère votre passage au guichet.",
          bodyMarkdown:
            "## Étapes à suivre\n- Réalisez votre pré-demande gratuite sur **ants.gouv.fr**.\n- Rassemblez votre justificatif de domicile (< 1 an), une photo d'identité conforme et l'ancien titre.\n- Déposez votre dossier au guichet de la mairie aux horaires d'ouverture.",
        }),
        provenance: P("service_public", "Service-Public.fr", "verified_official", "https://www.service-public.fr"),
      },
      {
        title: pickVariant([`Comment signaler un problème à ${e.city ?? appName} ?`, "Voirie, éclairage, propreté : comment alerter la mairie ?"] as const, seed, 14),
        summary: "Voirie, éclairage public, propreté ou espaces verts directement depuis l'app.",
        bodyMarkdown:
          "## Signalement citoyen en 1 minute\nOuvrez la rubrique de signalement dans le menu ou depuis l'écran d'accueil, précisez la catégorie (voirie, éclairage, propreté, eau), indiquez l'adresse exacte et décrivez la situation pour que les services techniques interviennent rapidement.",
        blocks: buildArticleBlocks({
          quote: "Transmettez un incident aux services municipaux en quelques secondes depuis l'app.",
          bodyMarkdown:
            "## Signalement citoyen en 1 minute\nOuvrez la rubrique de signalement dans le menu ou depuis l'écran d'accueil, précisez la catégorie (voirie, éclairage, propreté, eau), indiquez l'adresse exacte et décrivez la situation pour que les services techniques interviennent rapidement.",
        }),
        provenance: P("ai", "Guide pratique citoyen — à valider", "inferred_ai"),
      },
    );
  } else {
    const cleanOffers = (offerTitles ?? []).filter((t) => !/qualifications|présentation/i.test(t)).slice(0, 6);
    if (cleanOffers.length || ev.webData.description) {
      const offerBody = [
        ev.webData.description ? `${ev.webData.description}\n` : undefined,
        cleanOffers.length ? `## Domaines pris en charge\n${cleanOffers.map((o) => `- **${o}**`).join("\n")}` : undefined,
        e.nafLabel ? `\n- **Activité principale enregistrée** : ${e.nafLabel}` : undefined,
        e.city ? `- **Secteur principal** : ${e.city}${e.department ? ` (${e.department})` : ""}` : undefined,
      ]
        .filter(Boolean)
        .join("\n");
      const qOffer = pickVariant(
        [
          `Que propose ${appName}${args.specialtyLabel ? ` (${args.specialtyLabel.toLowerCase()})` : ""} ?`,
          `Quels sont les services et spécialités de ${appName} ?`,
          `Dans quels domaines ${appName} intervient-il ?`,
        ] as const,
        seed,
        15,
      );
      items.push({
        title: qOffer,
        summary: cleanOffers.slice(0, 3).join(" · ") || ev.webData.description?.slice(0, 140),
        bodyMarkdown: offerBody,
        blocks: buildArticleBlocks({ quote: ev.webData.description?.slice(0, 180) ?? cleanOffers.join(" · "), bodyMarkdown: offerBody }),
        provenance: ev.webData.officialUrl ? P("website", "Site officiel", "extracted_web", ev.webData.officialUrl) : P("sirene", "Registre SIRENE (INSEE)", "verified_official"),
      });
    }

    if (e.officialLabels.some((l) => /rge/i.test(l))) {
      const rgeBody = [
        `## Une qualification officielle reconnue`,
        `**${appName}** dispose de la certification **RGE (Reconnu Garant de l'Environnement)** enregistrée dans les bases publiques françaises.`,
        `\n## Pourquoi c'est important pour votre projet`,
        `- Elle atteste du respect de critères de qualification et de savoir-faire pour les travaux d'efficacité énergétique et d'énergies renouvelables.`,
        `- Le recours à une entreprise RGE fait partie des conditions généralement requises pour étudier l'éligibilité aux dispositifs d'aides publiques (selon les critères en vigueur au moment du devis).`,
      ].join("\n");
      items.push({
        title: `Que garantit la certification RGE de ${appName} ?`,
        summary: "Qualification Reconnu Garant de l'Environnement pour les travaux énergétiques.",
        bodyMarkdown: rgeBody,
        blocks: buildArticleBlocks({ quote: "Qualification RGE vérifiée au registre officiel des entreprises.", bodyMarkdown: rgeBody }),
        provenance: P("sirene", "Registre officiel (label RGE)", "verified_official", e.siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${e.siren}` : undefined),
      });
    }

    const isBookingSector = ["restaurant", "hotel_tourism", "beauty_wellness", "health"].includes(category);
    const quoteBody = [
      `## Préparer votre demande efficacement`,
      `- Précisez la nature du besoin (${cleanOffers.slice(0, 3).join(", ") || e.nafLabel || args.specialtyLabel || "votre demande"}).`,
      e.city ? `- Secteur principal : **${e.city}**${e.department ? ` (${e.department})` : ""} et alentours.` : undefined,
      phone ? `\nPour une réponse immédiate, joignez directement le standard au **${phone.value}**.` : undefined,
    ]
      .filter(Boolean)
      .join("\n");
    items.push({
      title: isBookingSector
        ? `Comment réserver ou prendre rendez-vous chez ${appName} ?`
        : pickVariant([`Comment obtenir un devis auprès de ${appName} ?`, `Comment préparer votre projet avec ${appName} ?`] as const, seed, 16),
      summary: isBookingSector ? "Réservation et prise de rendez-vous en quelques instants." : "Étapes pour préparer votre demande de devis ou d'intervention.",
      bodyMarkdown: quoteBody,
      blocks: buildArticleBlocks({
        quote: isBookingSector ? `Réservez facilement depuis l'app ${appName}.` : `Décrivez votre besoin${e.city ? ` à ${e.city}` : ""} pour une réponse adaptée.`,
        bodyMarkdown: quoteBody,
      }),
      provenance: P("ai", "Guide pratique client — à valider", "inferred_ai"),
    });
  }

  return items.slice(0, 10);
}

/**
 * Construit la rubrique `Conseil municipal` hiérarchisée (Maire, Adjoints triés, Conseillers).
 */
export function composeCouncilItems(ev: DiscoveryEvidence, appName: string): SectionItem[] {
  const elus = ev.officialData.electedOfficials ?? [];
  const e = ev.entity;
  const maire = elus.find((x) => /^maire$/i.test(x.role.trim()));
  const adjoints = elus
    .filter((x) => /adjoint/i.test(x.role))
    .sort((a, b) => {
      const na = parseInt(a.role.match(/\d+/)?.[0] ?? "99", 10);
      const nb = parseInt(b.role.match(/\d+/)?.[0] ?? "99", 10);
      return na - nb;
    });
  const conseillers = elus.filter((x) => x !== maire && !/adjoint/i.test(x.role));

  const sections: string[] = [];
  if (maire) sections.push(`## Le Maire\n- **${maire.name}** — ${maire.role}`);
  if (adjoints.length) {
    sections.push(`## Les Adjoints au Maire (${adjoints.length})\n${adjoints.map((a) => `- **${a.name}** — ${a.role}`).join("\n")}`);
  }
  if (conseillers.length) {
    sections.push(`## Les Conseillers municipaux (${conseillers.length})\n${conseillers.map((c) => `- **${c.name}**`).join("\n")}`);
  }
  sections.push(
    `## Fonctionnement du Conseil\nLe conseil municipal règle par ses délibérations les affaires de la commune de ${e.city ?? appName} (budget, urbanisme, services publics locaux, vie associative et culturelle).`,
  );

  const md = sections.join("\n\n");
  const quote = maire
    ? `Maire de ${e.city ?? appName} : ${maire.name} · ${elus.length} élus au conseil municipal.`
    : `${elus.length} élus au conseil municipal de ${e.city ?? appName}.`;

  return [
    {
      title: `Le conseil municipal de ${e.city ?? appName}`,
      summary: `${elus.length} élus enregistrés`,
      bodyMarkdown: md,
      blocks: buildArticleBlocks({ quote, bodyMarkdown: md }),
      provenance: P("sirene", "Répertoire national des élus (API Recherche d'entreprises)", "verified_official", e.siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${e.siren}` : undefined),
    },
  ];
}

/**
 * Construit les fiches enrichies pour la page `À propos`.
 */
export function composeAboutItems(ev: DiscoveryEvidence, appName: string, opts: { territorial?: boolean; seed?: number } = {}): SectionItem[] {
  const e = ev.entity;
  const seed = opts.seed ?? 0;
  const items: SectionItem[] = [];
  const aboutPage = ev.webData.pagesSummary.find((p) => p.role === "about" || /\/(a-propos|about|qui-sommes)/i.test(p.url));
  const cleanedAbout = aboutPage ? cleanExcerpt(sanitizeWebText(aboutPage.textExcerpt, appName), 1400) : undefined;
  const territorial = opts.territorial ?? e.kind === "public_body";
  const wikiText =
    ev.communityData.wikipediaSummary &&
    (territorial || (ev.communityData.wikipediaUrl && foldText(ev.communityData.wikipediaUrl).includes(foldText(appName).split(" ")[0] ?? "__")))
      ? cleanExcerpt(ev.communityData.wikipediaSummary, 1400)
      : undefined;

  const introParts = [ev.webData.description, cleanedAbout, wikiText].filter(Boolean) as string[];
  const dedupParts: string[] = [];
  for (const part of introParts) {
    if (!dedupParts.some((p) => foldText(p) === foldText(part) || p.includes(part.slice(0, 60)))) dedupParts.push(part);
  }
  const introText = dedupParts.join("\n\n");

  if (introText) {
    const firstSentence = (ev.webData.description ?? introText).split(/(?<=[.!?])\s/)[0] ?? "";
    const bodyWithoutDuplicateLead =
      cleanedAbout && ev.webData.description && firstSentence && foldText(cleanedAbout).includes(foldText(firstSentence))
        ? cleanedAbout
        : introText;
    const provSource =
      wikiText && !ev.webData.description && !cleanedAbout
        ? P("wikipedia", "Wikipédia", "extracted_community", ev.communityData.wikipediaUrl)
        : wikiText
          ? P("website", "Site officiel & Wikipédia", "extracted_web", ev.webData.officialUrl ?? ev.communityData.wikipediaUrl)
          : P("website", "Site officiel", "extracted_web", aboutPage?.url ?? ev.webData.officialUrl);

    const city = e.city ?? appName;
    const introTitle =
      e.kind === "public_body"
        ? pickVariant([`Bienvenue à ${city}`, `${city} en un coup d'œil`, `À la découverte de ${city}`] as const, seed, 20)
        : pickVariant([`Découvrir ${appName}`, `À la rencontre de ${appName}`, `L'histoire de ${appName}`] as const, seed, 20);

    items.push({
      title: introTitle,
      summary: firstSentence.slice(0, 160),
      bodyMarkdown: bodyWithoutDuplicateLead,
      blocks: buildArticleBlocks({ quote: firstSentence, bodyMarkdown: bodyWithoutDuplicateLead }),
      provenance: provSource,
    });
  }

  const factsMd = [
    e.legalName && `- **Dénomination officielle** : ${e.legalName}`,
    e.siren && `- **SIREN** : ${e.siren.replace(/(\d{3})(?=\d)/g, "$1 ")}`,
    e.rna && `- **N° RNA** : ${e.rna}`,
    e.nafLabel && `- **Activité (NAF)** : ${e.nafLabel}`,
    e.creationDate && `- **Création / immatriculation** : ${new Date(e.creationDate).getFullYear()}`,
    e.population && `- **Population** : ${e.population.toLocaleString("fr-FR")} habitants`,
    e.postalCode && e.city && `- **Territoire** : ${e.postalCode} ${e.city}${e.department ? ` (${e.department})` : ""}`,
    e.officialLabels.length && `- **Labels & distinctions** : ${e.officialLabels.join(", ")}`,
    e.address && `- **Adresse** : ${e.address}`,
  ]
    .filter(Boolean)
    .join("\n");

  if (factsMd) {
    items.push({
      title: pickVariant(["Fiche d'identité officielle", "Repères officiels", `L'essentiel sur ${appName}`] as const, seed, 21),
      summary: [e.legalName, e.city, e.population ? `${e.population.toLocaleString("fr-FR")} hab.` : undefined].filter(Boolean).join(" · "),
      bodyMarkdown: factsMd,
      blocks: buildArticleBlocks({ bodyMarkdown: factsMd }),
      provenance: P("sirene", "Registre SIRENE / RNE (INSEE)", "verified_official", e.siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${e.siren}` : undefined),
    });
  }

  return items;
}

/**
 * Extrait d'éventuels blocs services depuis la page d'accueil lorsque peu de sous-pages dédiées ont été crawlées.
 */
function extractHomeOfferBlocks(homeExcerpt: string, appName: string): Array<{ title: string; body: string }> {
  const cleaned = sanitizeWebText(homeExcerpt, appName);
  const paras = cleaned.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const blocks: Array<{ title: string; body: string }> = [];
  for (let i = 0; i < paras.length - 1; i++) {
    const head = paras[i];
    const body = paras[i + 1];
    if (
      head.length >= 5 &&
      head.length <= 65 &&
      !head.includes("\n") &&
      !/[.!?]$/.test(head) &&
      !/^(nos activit|a propos|bienvenue|accueil|aquathis)/i.test(foldText(head)) &&
      body.length >= 60 &&
      foldText(head) !== foldText(appName)
    ) {
      blocks.push({ title: head, body });
      i++;
    }
  }
  return blocks;
}

/**
 * Construit les articles métier riches pour les entreprises et associations
 * à partir des pages de prestations (sans jamais inclure /contact ni /a-propos),
 * des PDF/produits et des labels officiels.
 */
export function composeBusinessOfferItems(args: {
  ev: DiscoveryEvidence;
  appName: string;
  profile: BusinessProfile;
  hours?: { lines: string[]; prov: Provenance };
  phone?: { value: string; prov: Provenance };
  email?: string;
}): SectionItem[] {
  const { ev, appName, profile, hours, phone, email } = args;
  const e = ev.entity;
  const items: SectionItem[] = [];
  const seenTitles = new Set<string>();
  const pushUnique = (item: SectionItem) => {
    const key = foldText(item.title);
    if (!key || seenTitles.has(key)) return;
    seenTitles.add(key);
    items.push(item);
  };

  // 1. PDF structurés (menus, tarifs, brochures)
  for (const pdf of ev.webData.pdfExtracts) {
    const priced = pdf.structuredItems.filter((i) => i.title);
    if (!priced.length) continue;
    const isSchema = pdf.fileName.startsWith("Produits Schema.org");
    const md = priced
      .slice(0, 30)
      .map((i) => `- **${i.title}**${i.price ? ` — ${i.price}` : ""}${i.detail ? ` · ${i.detail}` : ""}`)
      .join("\n");
    pushUnique({
      title: isSchema ? "Nos produits & tarifs" : pdf.kind === "menu" ? "Notre carte" : pdf.fileName.replace(/\.pdf$/i, ""),
      summary: `${priced.length} éléments extraits ${isSchema ? "du site" : "du PDF"}`,
      bodyMarkdown: md,
      pinned: items.length === 0,
      blocks: buildArticleBlocks({ bodyMarkdown: md }),
      metadata: { items: priced.slice(0, 30) },
      provenance: P(isSchema ? "website" : "pdf", isSchema ? "Site officiel (Schema.org Product)" : `PDF « ${pdf.fileName} »`, "extracted_web", pdf.url),
    });
  }

  // 2. Pages métier crawlées (strictement hors /contact, /a-propos, /faq, /mentions)
  const homePage = ev.webData.pagesSummary.find((p) => p.role === "home");
  const offerPages = ev.webData.pagesSummary.filter(
    (p) =>
      p.role !== "home" &&
      p.role !== "contact" &&
      p.role !== "about" &&
      p.role !== "faq" &&
      p.role !== "events" &&
      !/\/(contact|nous-contacter|a-propos|about|qui-sommes|faq|mentions|politique|confidentialite|cgv|cgu|cookies)(\/|$|\?)/i.test(p.url) &&
      p.textExcerpt.length > 100,
  );
  for (const p of offerPages.slice(0, 8)) {
    const cleaned = sanitizeWebText(p.textExcerpt, appName);
    if (cleaned.length < 60) continue;
    const cleanTitle = deriveOfferPageTitle(p, {
      homeTitle: homePage?.title,
      appName,
      fallback: profile.label,
      cleanedText: cleaned,
    });
    const excerpt = cleanExcerpt(cleaned, 1400);
    // Si la 1re ligne du corps répète exactement le titre, la convertir en sous-titre propre ou retirer la redite
    const lines = excerpt.split(/\n{2,}/);
    const bodyBody = lines.length > 1 && foldText(lines[0]) === foldText(cleanTitle) ? lines.slice(1).join("\n\n") : excerpt;
    const firstSentence = bodyBody.split(/(?<=[.!?])\s/)[0] ?? "";
    const contactLine = [
      e.officialLabels.length ? `**Certifications** : ${e.officialLabels.join(", ")}` : undefined,
      phone ? `**Devis & renseignements** : [${phone.value}](tel:${phone.value.replace(/\s+/g, "")})` : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
    const fullMd = [`## ${cleanTitle}`, bodyBody, contactLine, `[Voir sur le site officiel](${p.url})`].filter(Boolean).join("\n\n");
    pushUnique({
      title: cleanTitle,
      summary: firstSentence.slice(0, 150) || bodyBody.slice(0, 150),
      bodyMarkdown: fullMd,
      pinned: items.length === 0,
      blocks: buildArticleBlocks({ quote: firstSentence.length >= 30 ? firstSentence.slice(0, 180) : undefined, bodyMarkdown: fullMd }),
      provenance: P("website", "Site officiel", "extracted_web", p.url),
    });
  }

  // 3. Complément depuis la page d'accueil si peu de sous-pages métier
  if (items.length < 3 && homePage?.textExcerpt) {
    for (const blk of extractHomeOfferBlocks(homePage.textExcerpt, appName).slice(0, 4)) {
      const fullMd = `## ${blk.title}\n\n${blk.body}\n\n[En savoir plus sur le site](${homePage.url})`;
      pushUnique({
        title: blk.title,
        summary: blk.body.slice(0, 150),
        bodyMarkdown: fullMd,
        pinned: items.length === 0,
        blocks: buildArticleBlocks({ quote: blk.body.split(/(?<=[.!?])\s/)[0]?.slice(0, 160), bodyMarkdown: fullMd }),
        provenance: P("website", "Site officiel", "extracted_web", homePage.url),
      });
    }
  }

  // 4. Fiche Qualifications, garanties & zone d'intervention (RGE, historique, contact réel)
  if (e.officialLabels.length > 0 || items.length < 2) {
    const mail = email ?? ev.officialData.email ?? ev.webData.emailWeb;
    const infosMd = [
      `## ${appName} — ${profile.label}`,
      e.nafLabel ? `- **Activité principale** : ${e.nafLabel}` : undefined,
      e.officialLabels.length ? `- **Labels & certifications officiels** : ${e.officialLabels.join(", ")}` : undefined,
      e.creationDate ? `- **Expérience & immatriculation** : depuis ${new Date(e.creationDate).getFullYear()}` : undefined,
      e.city ? `- **Secteur d'intervention** : ${e.city}${e.department ? ` (${e.department})` : ""}` : undefined,
      e.address ? `- **Adresse** : ${e.address}` : undefined,
      phone ? `- **Téléphone** : [${phone.value}](tel:${phone.value.replace(/\s+/g, "")})` : undefined,
      mail ? `- **Courriel** : [${mail}](mailto:${mail})` : undefined,
      hours?.lines.length ? `\n## Horaires\n${hours.lines.map((l) => `- ${l}`).join("\n")}` : undefined,
    ]
      .filter(Boolean)
      .join("\n");
    pushUnique({
      title: e.officialLabels.length ? `Qualifications (${e.officialLabels.join(", ")}) & infos pratiques` : "Présentation & informations pratiques",
      summary: [profile.label, e.city, e.officialLabels[0]].filter(Boolean).join(" · "),
      bodyMarkdown: infosMd,
      pinned: items.length === 0,
      blocks: buildArticleBlocks({ quote: `${appName} · ${[profile.label, ...e.officialLabels].join(" · ")}`, bodyMarkdown: infosMd }),
      provenance: P("sirene", "Registre SIRENE / RNE (INSEE)", "verified_official", e.siren ? `https://annuaire-entreprises.data.gouv.fr/entreprise/${e.siren}` : undefined),
      toValidate: !ev.webData.officialUrl,
    });
  }

  return items;
}
