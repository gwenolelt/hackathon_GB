/**
 * Moteur d'images libres de droits & secours visuel (Étape 3).
 *
 * Hiérarchie de sélection par item/rôle :
 *  1. Image du site officiel déjà vérifiée (`ev.visualRaw.candidateAssets`), en priorisant la photo issue de la même sous-page,
 *  2. Photo libre géolocalisée / patrimoniale UNIQUEMENT pour les entités territoriales (`isTerritorialEntity`),
 *  3. Recherche Wikimedia Commons sectorielle (jamais par nom de ville pour une entreprise privée),
 *  4. Catalogue sectoriel vérifié libre de droits (`SECTOR_STOCK_CATALOG`) sans mélange inter-métiers.
 *
 * Aucune carte administrative, archive microforme, statue religieuse ni photo d'un autre métier
 * ne peut contaminer une entreprise ou une association.
 */
import type { AppBlueprint, BlueprintSection, SectionItem } from "@/schemas/blueprint";
import type { DiscoveryEvidence, Provenance } from "@/schemas/evidence";
import type { BusinessCategory } from "@/lib/synthesis/profiles";
import { foldText, isPublicHttps, nowIso, wikimediaJson } from "@/lib/http";

export interface StockPhoto {
  url: string;
  caption: string;
  provenance: Provenance;
  pageUrl?: string;
}

export const EXCLUDED_COMMONS = /map|carte|blason|coat[_ -]?of[_ -]?arms|armoiries|flag|drapeau|logo|diagram|\bplan\b|signature|texte|pdf|scan|chart|graph|icon|microform|btv1b|pill[_ -]?organizer|hanging[_ -]?organizer|vitamins?|medicines?|reisenberg|\bsols\b|\bhydro\b|occupation|geol|ortho|cadastre|insee|^\d{5}[-_]|recensement|population|pyramide|election|statisti|querelle|inventaires|cimetiere|cemetery|tombe|grave|crucifix|calvaire|vierge|madone|saint[-_ ]|sainte[-_ ]|chapelle|retable|autel|statue/i;

function cleanWikimediaUrl(raw: string): string {
  try {
    const u = new URL(raw);
    for (const k of [...u.searchParams.keys()]) if (k.startsWith("utm_")) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return raw;
  }
}

function stockProv(label: string, sourceUrl?: string): Provenance {
  return {
    sourceType: "wikimedia_commons",
    sourceLabel: label,
    sourceUrl,
    confidence: "extracted_community",
    extractedAt: nowIso(),
  };
}

/**
 * Catalogue libre de droits vérifié (Wikimedia Commons 1280px HTTPS, HTTP 200 vérifié)
 * strictement cloisonné par métier / secteur.
 */
export const SECTOR_STOCK_CATALOG: Record<string, StockPhoto[]> = {
  mairie: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7f/Corte_Palais_National.jpg/1280px-Corte_Palais_National.jpg",
      caption: "Patrimoine civique et édifice public",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Corte_Palais_National.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/80/Corte_maisons_autour_du_campanile.jpg/1280px-Corte_maisons_autour_du_campanile.jpg",
      caption: "Centre-ville et vie municipale",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Corte_maisons_autour_du_campanile.jpg"),
    },
  ],
  patrimoine: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Citadelle_of_Corte_001.jpg/1280px-Citadelle_of_Corte_001.jpg",
      caption: "Patrimoine historique et architectural",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Citadelle_of_Corte_001.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/da/Site_Citadelle_-_Corte_%28FR2B%29_-_2021-09-08_-_3.jpg/1280px-Site_Citadelle_-_Corte_%28FR2B%29_-_2021-09-08_-_3.jpg",
      caption: "Vue panoramique et patrimoine",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Site_Citadelle_-_Corte_(FR2B)_-_2021-09-08_-_3.jpg"),
    },
  ],
  plomberie_chauffage: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a7/Small_Bathroom_Renovation_in_Wellington.jpg/1280px-Small_Bathroom_Renovation_in_Wellington.jpg",
      caption: "Création et rénovation de salle de bain",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Small_Bathroom_Renovation_in_Wellington.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/1/10/20190425-BSU_Heat-Pump-04.jpg/1280px-20190425-BSU_Heat-Pump-04.jpg",
      caption: "Pompe à chaleur et chauffage performant",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:20190425-BSU_Heat-Pump-04.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Businesswoman_operates_valve_in_a_utility_room_to_manage_plumbing_system_for_heat_pump_in_a_residential_building.jpg/1280px-Businesswoman_operates_valve_in_a_utility_room_to_manage_plumbing_system_for_heat_pump_in_a_residential_building.jpg",
      caption: "Réseau hydraulique, plomberie et chaufferie",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Businesswoman_operates_valve_in_a_utility_room_to_manage_plumbing_system_for_heat_pump_in_a_residential_building.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e0/Col%C2%B7lector_terra_radiant_i_tubs.JPG/1280px-Col%C2%B7lector_terra_radiant_i_tubs.JPG",
      caption: "Collecteur et plancher chauffant hydraulique",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Col%C2%B7lector_terra_radiant_i_tubs.JPG"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Thermosiphon_solar_water_heating_system.JPG/1280px-Thermosiphon_solar_water_heating_system.JPG",
      caption: "Production d'eau chaude sanitaire et énergie solaire",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Thermosiphon_solar_water_heating_system.JPG"),
    },
  ],
  electricite_habitat: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c7/Small_house_distribution_panel_1.jpg/1280px-Small_house_distribution_panel_1.jpg",
      caption: "Tableau électrique et mise aux normes",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Small_house_distribution_panel_1.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f3/2-room_apartment_rewiring_in_brick_14-storey_house.JPG/1280px-2-room_apartment_rewiring_in_brick_14-storey_house.JPG",
      caption: "Installation électrique, domotique et ventilation",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:2-room_apartment_rewiring_in_brick_14-storey_house.JPG"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/Thermosiphon_solar_water_heating_system.JPG/1280px-Thermosiphon_solar_water_heating_system.JPG",
      caption: "Énergies renouvelables et équipements techniques",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Thermosiphon_solar_water_heating_system.JPG"),
    },
  ],
  menuiserie_artisanat: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/A_man_manufacturing_wooden_chairs_in_community_workshop_in_Olympia%2CWindhoek_03.jpg/1280px-A_man_manufacturing_wooden_chairs_in_community_workshop_in_Olympia%2CWindhoek_03.jpg",
      caption: "Savoir-faire et atelier artisanal",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:A_man_manufacturing_wooden_chairs_in_community_workshop_in_Olympia,Windhoek_03.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/3_part_portable_folding_table.jpg/1280px-3_part_portable_folding_table.jpg",
      caption: "Réalisation artisanale sur mesure",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:3_part_portable_folding_table.jpg"),
    },
  ],
  boulangerie: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/21/BOULANGERIE_P%C3%82TISSERIE_AU_BON_PAIN_DU_PRE.jpg/1280px-BOULANGERIE_P%C3%82TISSERIE_AU_BON_PAIN_DU_PRE.jpg",
      caption: "Boulangerie artisanale",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:BOULANGERIE_P%C3%82TISSERIE_AU_BON_PAIN_DU_PRE.jpg"),
    },
  ],
  restaurant: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3d/Gfp-dining-tables.jpg/1280px-Gfp-dining-tables.jpg",
      caption: "Salle de restaurant et accueil",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Gfp-dining-tables.jpg"),
    },
  ],
  commerce: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a0/Former_Katrina_Boutique%3B_Playground_Pier_Shops%3B_Atlantic_City_NJ.jpg/1280px-Former_Katrina_Boutique%3B_Playground_Pier_Shops%3B_Atlantic_City_NJ.jpg",
      caption: "Boutique et espace commercial",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Former_Katrina_Boutique;_Playground_Pier_Shops;_Atlantic_City_NJ.jpg"),
    },
  ],
  bureau_pro: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/13DesignStreet_Office.jpg/1280px-13DesignStreet_Office.jpg",
      caption: "Bureaux et accueil client",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:13DesignStreet_Office.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg/1280px-Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg",
      caption: "Espace de travail et études techniques",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg"),
    },
  ],
  sport: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7e/4_sports_photo.jpg/1280px-4_sports_photo.jpg",
      caption: "Activités sportives et vie de club",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:4_sports_photo.jpg"),
    },
  ],
  culture: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/04/Gustav_Klimt_012.jpg/1280px-Gustav_Klimt_012.jpg",
      caption: "Vie culturelle et expositions",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Gustav_Klimt_012.jpg"),
    },
  ],
  tech: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg/1280px-Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg",
      caption: "Espace numérique et services en ligne",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg"),
    },
  ],
  general: [
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d1/13DesignStreet_Office.jpg/1280px-13DesignStreet_Office.jpg",
      caption: "Accueil et présentation de l'activité",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:13DesignStreet_Office.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/20/Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg/1280px-Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg",
      caption: "Études, gestion et rendez-vous client",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:Salle_informatique_de_la_biblioth%C3%A8que_d%27Art_et_d%27Arch%C3%A9ologie_de_Gen%C3%A8ve.jpg"),
    },
    {
      url: "https://thumb.wikimedia.org/wikipedia/commons/thumb/8/85/3_part_portable_folding_table.jpg/1280px-3_part_portable_folding_table.jpg",
      caption: "Atelier et savoir-faire technique",
      provenance: stockProv("Photo libre de droits (Wikimedia Commons)", "https://commons.wikimedia.org/wiki/File:3_part_portable_folding_table.jpg"),
    },
  ],
};

/** Vrai uniquement pour les entités publiques / touristiques où le patrimoine local fait partie du contenu légitime. */
export function isTerritorialEntity(ev: DiscoveryEvidence, category: BusinessCategory): boolean {
  return ev.entity.kind === "public_body" || ["municipality", "public_institution", "hotel_tourism"].includes(category);
}

/** Clés du catalogue stock en fonction du profil ET du NAF / métier précis. */
export function resolveSectorCatalogKeys(category: BusinessCategory, ev: DiscoveryEvidence): string[] {
  const tradeHay = foldText(`${ev.entity.nafCode ?? ""} ${ev.entity.nafLabel ?? ""} ${ev.entity.displayName} ${ev.webData.description ?? ""}`);
  if (/^43\.22|plomb|chauffag|sanitaire|salle de bain|pompe a chaleur|thermique|climatisation/.test(tradeHay)) {
    return ["plomberie_chauffage", "electricite_habitat", "menuiserie_artisanat"];
  }
  if (/^43\.21|electri|domotique|ventilation|vmc|photovoltai/.test(tradeHay)) {
    return ["electricite_habitat", "plomberie_chauffage", "bureau_pro"];
  }
  switch (category) {
    case "municipality":
    case "public_institution":
      return ["mairie", "patrimoine", "tech", "culture"];
    case "hotel_tourism":
      return ["patrimoine", "restaurant", "general"];
    case "bakery":
      return ["boulangerie", "restaurant"];
    case "restaurant":
    case "food_shop":
      return ["restaurant", "boulangerie", "commerce"];
    case "association_club":
      return ["sport", "culture", "general"];
    case "association_culture":
    case "event":
      return ["culture", "patrimoine", "general"];
    case "service_artisan":
      return ["menuiserie_artisanat", "plomberie_chauffage", "electricite_habitat", "bureau_pro"];
    case "retail_shop":
    case "ecommerce":
    case "beauty_wellness":
      return ["commerce", "bureau_pro", "general"];
    case "tech_digital":
    case "professional_services":
    case "education":
    case "health":
      return ["bureau_pro", "tech", "general"];
    default:
      return ["bureau_pro", "general"];
  }
}

/** Métiers pour lesquels le catalogue contient des photos réellement spécifiques (choisies par code NAF). */
const SPECIFIC_TRADE_KEYS = new Set(["plomberie_chauffage", "electricite_habitat", "menuiserie_artisanat", "boulangerie", "restaurant", "sport"]);

/**
 * Une photo du catalogue n'entre dans l'app que si elle correspond à CETTE structure :
 *  - photo d'un lieu précis (ex. « Corte_Palais_National ») : uniquement si la ville de l'entité figure dans son nom,
 *  - photo d'un métier précis : jamais pour une collectivité,
 *  - photos « génériques » (bureau, tableau, salle informatique) : jamais — mieux vaut aucune image qu'une image sans rapport.
 */
export function isCatalogPhotoRelevant(key: string, photo: StockPhoto, ev: DiscoveryEvidence, territorial: boolean): boolean {
  const city = foldText(ev.entity.city ?? "").replace(/\s+/g, "");
  const hay = foldText(`${photo.url} ${photo.provenance.sourceUrl ?? ""}`).replace(/[\s_%-]+/g, "");
  if (city.length >= 3 && hay.includes(city)) return true;
  return !territorial && SPECIFIC_TRADE_KEYS.has(key);
}

/**
 * Interroge Wikimedia Commons (max 2 requêtes, cachées 30 min) pour récupérer des photos
 * libres de droits adaptées au territoire ou au secteur d'activité.
 */
export async function searchWikimediaPhotos(queries: string[], limit = 10): Promise<StockPhoto[]> {
  const out: StockPhoto[] = [];
  const seen = new Set<string>();
  for (const rawQ of queries.slice(0, 2)) {
    const q = rawQ.trim();
    if (!q) continue;
    try {
      const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(`filetype:bitmap ${q}`)}&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&format=json`;
      const data = await wikimediaJson<{
        query?: {
          pages?: Record<string, { title?: string; imageinfo?: Array<{ thumburl?: string; url?: string; width?: number; height?: number; mime?: string }> }>;
        };
      }>(url, 4500);
      for (const page of Object.values(data.query?.pages ?? {})) {
        const ii = page.imageinfo?.[0];
        const candidateUrl = cleanWikimediaUrl(ii?.thumburl || ii?.url || "");
        if (!isPublicHttps(candidateUrl)) continue;
        if (!ii?.mime || !/^image\/(jpeg|png|webp)$/i.test(ii.mime)) continue;
        if ((ii.width ?? 0) < 800 || (ii.height ?? 0) < 420) continue;
        const ratio = (ii.width ?? 1) / Math.max(1, ii.height ?? 1);
        if (ratio < 0.65 || ratio > 2.6) continue;
        const title = (page.title ?? "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "");
        if (EXCLUDED_COMMONS.test(`${title} ${candidateUrl}`)) continue;
        if (seen.has(candidateUrl)) continue;
        seen.add(candidateUrl);
        out.push({
          url: candidateUrl,
          caption: title.replace(/_/g, " ").slice(0, 120),
          provenance: stockProv(`Photo libre de droits (Wikimedia Commons) — ${title.replace(/_/g, " ")}`, `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title ?? "")}`),
        });
        if (out.length >= limit) return out;
      }
    } catch {
      /* Tolérant aux 429 / timeouts : le catalogue vérifié prend le relais */
    }
  }
  return out;
}

/** Construit le réservoir ordonné de photos HTTPS pour illustrer l'application. */
export function buildEvidencePhotoPool(ev: DiscoveryEvidence, category: BusinessCategory, commonsExtra: StockPhoto[] = []): StockPhoto[] {
  const pool: StockPhoto[] = [];
  const seen = new Set<string>();
  const territorial = isTerritorialEntity(ev, category);
  const push = (url: string | undefined, caption: string, provenance: Provenance, pageUrl?: string) => {
    if (!url || !isPublicHttps(url)) return;
    const clean = cleanWikimediaUrl(url);
    if (seen.has(clean)) return;
    seen.add(clean);
    pool.push({ url: clean, caption, provenance, pageUrl });
  };

  // 1. Photos réelles du site officiel (hors logos / icônes)
  for (const a of ev.visualRaw.candidateAssets) {
    if (a.roleHint === "logo" || a.roleHint === "app_icon") continue;
    push(a.url, a.alt || ev.entity.displayName, a.provenance, a.provenance.sourceUrl);
  }
  // 2. Photos Wikipédia / OpenAgenda / Wikidata : uniquement pour entités territoriales (ou page propre à l'entité)
  const wikiImg = ev.communityData.wikipediaImage;
  if (wikiImg && !EXCLUDED_COMMONS.test(wikiImg)) {
    const firstWord = foldText(ev.entity.displayName).split(" ").find((w) => w.length >= 4);
    const isOwnEntityWiki = Boolean(firstWord && ev.communityData.wikipediaUrl && foldText(ev.communityData.wikipediaUrl).includes(firstWord));
    if (territorial || isOwnEntityWiki) {
      push(wikiImg, ev.entity.city || ev.entity.displayName, stockProv("Photo libre de droits (Wikimedia Commons)", ev.communityData.wikipediaUrl));
    }
  }
  if (territorial) {
    for (const evItem of ev.localContext.upcomingEvents) {
      if (evItem.imageUrl && !EXCLUDED_COMMONS.test(evItem.imageUrl)) {
        push(evItem.imageUrl, evItem.title, stockProv("OpenAgenda", evItem.sourceUrl));
      }
    }
    for (const h of ev.localContext.heritagePlaces ?? []) {
      if (EXCLUDED_COMMONS.test(`${h.name} ${h.imageUrl}`)) continue;
      push(h.imageUrl, h.name, stockProv(`Wikimedia Commons — ${h.commonsFile}`, `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(h.commonsFile.replace(/ /g, "_"))}`));
    }
  }
  // 3. Recherche Wikimedia Commons sectorielle
  for (const c of commonsExtra) push(c.url, c.caption, c.provenance);
  // 4. Catalogue libre de droits sectoriel : uniquement des photos dont on est sûr qu'elles correspondent
  for (const key of resolveSectorCatalogKeys(category, ev)) {
    for (const s of SECTOR_STOCK_CATALOG[key] ?? []) if (isCatalogPhotoRelevant(key, s, ev, territorial)) push(s.url, s.caption, s.provenance);
  }
  return pool;
}

/** Vrai si une image existante doit être remplacée (carte, chapelle, boulangerie ou hors secteur). */
function isStaleOrOffTopicImage(url: string | undefined, territorial: boolean): boolean {
  if (!url || !isPublicHttps(url)) return true;
  if (EXCLUDED_COMMONS.test(url)) return true;
  if (!territorial && /wikimedia\.org/i.test(url) && /chapelle|cort[ei]|boulangerie|iranian_handicraft|sainte[-_ ]c|briec[-_ ](?:sols|hydro|querelle)/i.test(url)) {
    return true;
  }
  return false;
}

/** Choisit la photo la plus pertinente non encore utilisée dans cette rubrique. */
function pickUnusedPhoto(pool: StockPhoto[], usedInSection: Set<string>, hintText: string, offset: number, preferredPageUrl?: string): StockPhoto | undefined {
  if (!pool.length) return undefined;
  const available = pool.filter((p) => !usedInSection.has(p.url));
  const candidates = available.length ? available : pool;
  if (preferredPageUrl) {
    const exactPage = candidates.find((p) => p.pageUrl === preferredPageUrl);
    if (exactPage) return exactPage;
  }
  const words = foldText(hintText).split(" ").filter((w) => w.length >= 4);
  if (words.length) {
    const scored = candidates
      .map((p) => {
        const hay = foldText(`${p.caption} ${p.url}`);
        const hits = words.reduce((acc, w) => acc + (hay.includes(w) ? 1 : 0), 0);
        return { p, hits };
      })
      .sort((a, b) => b.hits - a.hits);
    if (scored[0].hits > 0) return scored[0].p;
  }
  // Pas de correspondance : aucune image plutôt qu'une image sans rapport avec le texte
  void offset;
  return undefined;
}

function attachPhotoToItem(item: SectionItem, photo: StockPhoto): SectionItem {
  const nextBlocks = item.blocks ? [...item.blocks] : undefined;
  if (nextBlocks && !nextBlocks.some((b) => b.kind === "photo")) {
    nextBlocks.unshift({
      kind: "photo",
      image: photo.url,
      caption: photo.caption,
      altText: item.title.slice(0, 200),
      isThumbnail: true,
    });
  } else if (nextBlocks) {
    const idx = nextBlocks.findIndex((b) => b.kind === "photo");
    if (idx >= 0) nextBlocks[idx] = { ...nextBlocks[idx], image: photo.url, caption: photo.caption };
  }
  return {
    ...item,
    imageUrl: photo.url,
    ...(nextBlocks ? { blocks: nextBlocks } : {}),
  };
}

/**
 * Garantit que :
 *  - `brandDna.heroImageUrl` possède une photo HTTPS HD cohérente avec le métier,
 *  - chaque rubrique `article`, `event`, `about` et `photo` reçoit des visuels variés adaptés au secteur
 *    pour activer les templates visuels GoodBarber (`Visual Card` / `Une Story`).
 */
export async function illustrateBlueprint(
  bp: AppBlueprint,
  ev: DiscoveryEvidence,
  opts: { allowRemoteLookup?: boolean } = {},
): Promise<AppBlueprint> {
  const category = bp.businessCategory as BusinessCategory;
  const territorial = isTerritorialEntity(ev, category);
  let commonsExtra: StockPhoto[] = [];
  if (opts.allowRemoteLookup !== false) {
    const city = ev.entity.city ? `${ev.entity.city} France` : "";
    const sitePhotoCount = ev.visualRaw.candidateAssets.filter((a) => a.roleHint !== "logo" && a.roleHint !== "app_icon").length;
    let queries: string[] = [];
    if (territorial) {
      queries = [
        city || `${bp.businessLabel} France`,
        ev.entity.kind === "public_body" && ev.entity.city ? `mairie ${ev.entity.city}` : `${bp.businessLabel}`,
      ].filter(Boolean);
    } else if (sitePhotoCount < 2) {
      const sectorKeys = resolveSectorCatalogKeys(category, ev);
      const rawHint = foldText(`${ev.entity.nafLabel ?? ""} ${ev.entity.displayName}`);
      if (sectorKeys.includes("plomberie_chauffage")) queries = ["heat pump installation residential", "modern bathroom shower renovation"];
      else if (sectorKeys.includes("electricite_habitat")) queries = ["electrical distribution panel residential"];
      else if (/\b(?:ferr(?:y|ies)|maritime|transports? par eau|navire)\b/.test(rawHint)) queries = ["passenger ferry ship sea", "ferry port harbor"];
      else if (bp.businessLabel !== "Activité locale") queries = [bp.businessLabel];
      else if (ev.entity.nafLabel) queries = [ev.entity.nafLabel];
    }
    if (queries.length) commonsExtra = await searchWikimediaPhotos(queries, 8);
  }
  const pool = buildEvidencePhotoPool(ev, category, commonsExtra);
  if (!pool.length) return bp;

  const firstOfficialPhoto = pool.find((p) => p.provenance.sourceType === "website");
  const currentHeroInvalid = isStaleOrOffTopicImage(bp.brandDna.heroImageUrl, territorial);
  const heroChosen =
    !currentHeroInvalid && !(firstOfficialPhoto && bp.brandDna.heroProvenance?.sourceType === "wikimedia_commons")
      ? undefined
      : firstOfficialPhoto ?? pool[0];
  const heroImageUrl = heroChosen ? heroChosen.url : bp.brandDna.heroImageUrl!;
  const heroProvenance = heroChosen ? heroChosen.provenance : bp.brandDna.heroProvenance;

  const sections: BlueprintSection[] = bp.sections.map((sec, secIdx) => {
    if (!["article", "event", "about", "photo"].includes(sec.goodbarberType)) return sec;
    const used = new Set<string>();
    for (const it of sec.items) {
      if (it.imageUrl && !isStaleOrOffTopicImage(it.imageUrl, territorial)) used.add(it.imageUrl);
    }
    const items = sec.items.map((it, idx) => {
      const replaceExisting = isStaleOrOffTopicImage(it.imageUrl, territorial);
      if (!replaceExisting && it.imageUrl) {
        if (it.blocks && !it.blocks.some((b) => b.kind === "photo")) {
          return {
            ...it,
            blocks: [{ kind: "photo" as const, image: it.imageUrl, altText: it.title.slice(0, 200), isThumbnail: true }, ...it.blocks],
          };
        }
        return it;
      }
      const chosen = pickUnusedPhoto(pool, used, `${sec.title} ${it.title}`, secIdx * 3 + idx, it.provenance.sourceUrl);
      if (!chosen) return it;
      used.add(chosen.url);
      return attachPhotoToItem(it, chosen);
    });
    return { ...sec, items };
  });

  const existingValidGallery = bp.brandDna.galleryUrls.filter((u) => !isStaleOrOffTopicImage(u, territorial));
  const galleryUrls = [...new Set([...existingValidGallery, ...pool.map((p) => p.url)])].slice(0, 12);

  return {
    ...bp,
    brandDna: {
      ...bp.brandDna,
      heroImageUrl,
      heroProvenance,
      galleryUrls,
    },
    sections,
  };
}
