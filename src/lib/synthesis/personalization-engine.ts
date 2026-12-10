/**
 * Moteur de personnalisation déterministe : empêche deux applications (même du même secteur)
 * d'avoir exactement le même squelette, les mêmes titres de rubriques ou les mêmes formulations.
 *
 * Aucun aléa non reproductible (`Math.random` interdit) : toutes les variations découlent
 * des signaux réels de l'entité (sous-métier NAF, spécialités crawlées, ville, richesse média,
 * ton de marque) combinés à une empreinte stable (FNV-1a).
 */
import type { BlueprintSection, GbMenuTypeSchema, HomeBlock, LayoutVariant } from "@/schemas/blueprint";
import type { DiscoveryEvidence } from "@/schemas/evidence";
import { foldText } from "@/lib/http";
import { resolveCopy, type BusinessCategory, type BusinessProfile, type SectionTemplate } from "./profiles";
import type { z } from "zod";

export type GbMenuType = z.infer<typeof GbMenuTypeSchema>;

export interface SpecialtyInfo {
  id: string;
  label?: string;
  primaryOfferTitle?: string;
  vocabulary: string[];
  territoryScale?: "grande_ville" | "ville_moyenne" | "village";
}

export interface DesignPlan {
  layoutVariant: LayoutVariant;
  recommendedMenuType: GbMenuType;
  secondaryFolderName: string;
  designSignature: string;
}

/** Hash FNV-1a 32 bits non signé, stable d'une exécution à l'autre. */
export function entitySeed(ev: DiscoveryEvidence): number {
  const raw = `${ev.entity.siren ?? ev.entity.id}|${ev.entity.displayName}|${ev.entity.city ?? ""}`;
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickVariant<T>(list: readonly T[], seed: number, salt = 0): T {
  const mixed = (seed ^ Math.imul(salt + 1, 2654435761)) >>> 0;
  return list[mixed % list.length];
}

function fitShort(text: string, max = 26): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 10 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–—-]+$/, "")}`;
}

/** Détecte un sous-métier et le vocabulaire propre à l'entité à partir des sources collectées. */
export function detectSpecialty(ev: DiscoveryEvidence, category: BusinessCategory): SpecialtyInfo {
  const e = ev.entity;
  const hay = foldText(
    [
      e.displayName,
      e.nafLabel,
      ev.userHints?.description,
      ev.webData.description,
      ...ev.webData.pagesSummary.slice(0, 8).map((p) => `${p.title} ${p.textExcerpt.slice(0, 300)}`),
      ...ev.toneOfVoice.signatureKeywords,
    ]
      .filter(Boolean)
      .join(" "),
  );

  switch (category) {
    case "restaurant": {
      if (/pizz|trattoria|italien|pasta/.test(hay)) return { id: "pizzeria", label: "Pizzeria & cuisine italienne", vocabulary: ["pizzas", "pasta", "four à bois"] };
      if (/brasserie|bistrot|bistro|terroir|traditionnel/.test(hay)) return { id: "brasserie", label: "Brasserie & cuisine de bistrot", vocabulary: ["ardoise", "plats maison", "saison"] };
      if (/cafe|salon de the|coffee|barista|patisserie/.test(hay)) return { id: "cafe_salon", label: "Café & salon gourmand", vocabulary: ["café de spécialité", "douceurs", "pause"] };
      if (/gastronom|etoile|chef|degustation/.test(hay)) return { id: "gastronomique", label: "Table gastronomique", vocabulary: ["dégustation", "accords", "chef"] };
      if (/traiteur|emporter|livraison/.test(hay)) return { id: "traiteur", label: "Cuisine & traiteur", vocabulary: ["à emporter", "plateaux", "sur mesure"] };
      if (/burger|tacos|kebab|street|poke|sushi|ramen/.test(hay)) return { id: "street_food", label: "Restauration rapide maison", vocabulary: ["à emporter", "menus", "rapide"] };
      return { id: "general", vocabulary: ["carte", "table", "maison"] };
    }
    case "service_artisan": {
      if (/plomb|chauffag|sanitaire|pac|pompe a chaleur|chaudiere|climatisation/.test(hay)) {
        return { id: "plomberie_chauffage", label: "Plomberie & chauffage", vocabulary: ["chauffage", "sanitaire", "dépannage"] };
      }
      if (/electri|domotique|photovoltaique|borne|courant/.test(hay)) {
        return { id: "electricite", label: "Électricité & énergie", vocabulary: ["installation", "mise aux normes", "dépannage"] };
      }
      if (/menuis|charpent|ebenist|bois|fenetre|parquet/.test(hay)) {
        return { id: "menuiserie_bois", label: "Menuiserie & bois", vocabulary: ["sur-mesure", "pose", "agencement"] };
      }
      if (/macon|gros oeuvre|renovation|batiment|facade|toiture|couvreur/.test(hay)) {
        return { id: "maconnerie_renovation", label: "Rénovation & bâtiment", vocabulary: ["chantier", "rénovation", "bâti"] };
      }
      if (/peint|deco|revetement|carrelage|sol/.test(hay)) {
        return { id: "peinture_deco", label: "Peinture & finitions", vocabulary: ["finitions", "décoration", "intérieurs"] };
      }
      if (/paysag|jardin|elagage|espace vert/.test(hay)) {
        return { id: "paysagisme", label: "Paysagisme & extérieurs", vocabulary: ["jardins", "aménagements", "entretien"] };
      }
      if (/garage|auto|mecanique|carrosserie|entretien vehicule/.test(hay)) {
        return { id: "auto_garage", label: "Entretien & mécanique", vocabulary: ["atelier", "révision", "véhicule"] };
      }
      return { id: "general", vocabulary: ["interventions", "savoir-faire", "devis"] };
    }
    case "municipality": {
      const pop = e.population ?? 0;
      const scale: SpecialtyInfo["territoryScale"] = pop >= 20000 ? "grande_ville" : pop >= 4500 ? "ville_moyenne" : "village";
      const attrs: string[] = [];
      if (/littoral|port|plage|mer|corse|cote/.test(hay)) attrs.push("littoral");
      if (/montagne|vallee|altitude|parc naturel/.test(hay)) attrs.push("montagne");
      if (/patrimoine|citadelle|histoire|musee/.test(hay)) attrs.push("patrimoine");
      if (/universit|etudiant/.test(hay)) attrs.push("universitaire");
      return {
        id: scale,
        territoryScale: scale,
        label: scale === "grande_ville" ? "Grande commune" : scale === "ville_moyenne" ? "Ville à taille humaine" : "Commune rurale",
        vocabulary: attrs.length ? attrs : ["proximité", "services", "vie locale"],
      };
    }
    case "retail_shop":
    case "food_shop": {
      if (/vin|caviste|spiritueux|biere/.test(hay)) return { id: "caviste", label: "Caviste & dégustation", vocabulary: ["sélection", "millésimes", "conseils"] };
      if (/bouch|charcut|fromag|cremerie/.test(hay)) return { id: "boucherie_fromagerie", label: "Artisan des saveurs", vocabulary: ["terroir", "affinage", "sélection"] };
      if (/primeur|epicerie|bio|vrac|ferme/.test(hay)) return { id: "epicerie_primeur", label: "Épicerie & produits frais", vocabulary: ["saison", "producteurs", "frais"] };
      if (/vetement|mode|chaussure|bijou|accessoire/.test(hay)) return { id: "mode_beaute", label: "Mode & accessoires", vocabulary: ["collections", "pièces", "style"] };
      if (/deco|maison|meuble|fleur|jardin/.test(hay)) return { id: "maison_deco", label: "Maison & décoration", vocabulary: ["inspirations", "matières", "sélection"] };
      if (/livre|librairie|papeterie|jeu/.test(hay)) return { id: "librairie_culture", label: "Librairie & culture", vocabulary: ["coups de cœur", "rencontres", "sélection"] };
      return { id: "general", vocabulary: ["sélection", "boutique", "arrivages"] };
    }
    case "association_club":
    case "association_culture":
    case "association_social": {
      if (/foot|rugby|basket|hand|volley|hockey/.test(hay)) return { id: "sport_collectif", label: "Sport collectif", vocabulary: ["matchs", "équipes", "saison"] };
      if (/rando|voile|nautique|cycl|trail|montagne|escalade|tennis|golf/.test(hay)) return { id: "sport_plein_air", label: "Sport & plein air", vocabulary: ["sorties", "entraînements", "membres"] };
      if (/musique|concert|festival|theatre|danse|cinema/.test(hay)) return { id: "musique_scene", label: "Scène & création", vocabulary: ["programmation", "scène", "public"] };
      if (/patrimoine|histoire|musee|expo|art/.test(hay)) return { id: "patrimoine_arts", label: "Arts & patrimoine", vocabulary: ["expositions", "visites", "mémoire"] };
      if (/secours|solidaire|benevol|aide|humanitaire|croix-rouge|entraide/.test(hay)) return { id: "entraide_solidarite", label: "Action solidaire", vocabulary: ["missions", "entraide", "terrain"] };
      return { id: "general", vocabulary: ["actions", "membres", "vie locale"] };
    }
    case "hotel_tourism": {
      if (/camping|plein air|mobil|bungalow/.test(hay)) return { id: "camping_plein_air", label: "Hôtellerie de plein air", vocabulary: ["emplacements", "activités", "séjour"] };
      if (/chambre d'hotes|gite|maison d'hotes/.test(hay)) return { id: "chambre_hotes", label: "Maison d'hôtes", vocabulary: ["accueil", "chambres", "terroir"] };
      if (/office|tourisme|destination/.test(hay)) return { id: "office_loisirs", label: "Destination & visites", vocabulary: ["découvertes", "balades", "agenda"] };
      return { id: "hotel_charme", label: "Hôtel & séjour", vocabulary: ["chambres", "services", "alentours"] };
    }
    case "beauty_wellness": {
      if (/coiff|barbier|color/.test(hay)) return { id: "coiffure", label: "Salon de coiffure", vocabulary: ["coupes", "soins", "style"] };
      if (/spa|massage|esthetique|ongle|bien-etre/.test(hay)) return { id: "institut_spa", label: "Institut & spa", vocabulary: ["soins", "détente", "rituels"] };
      if (/fitness|yoga|pilates|sport/.test(hay)) return { id: "sport_fitness", label: "Studio bien-être & mouvement", vocabulary: ["séances", "planning", "abonnements"] };
      return { id: "general", vocabulary: ["prestations", "soins", "rendez-vous"] };
    }
    case "tech_digital":
    case "professional_services": {
      if (/agence|studio|design|web|digital|communication/.test(hay)) return { id: "agence_studio", label: "Agence & conseil digital", vocabulary: ["projets", "expertises", "cas"] };
      if (/logiciel|saas|plateforme|cloud|ia|data/.test(hay)) return { id: "logiciel_saas", label: "Éditeur logiciel", vocabulary: ["produit", "nouveautés", "support"] };
      if (/avocat|juridique|notaire|comptable|audit|rh/.test(hay)) return { id: "conseil_droit", label: "Cabinet de conseil", vocabulary: ["expertises", "accompagnement", "rdv"] };
      if (/immob|agence immobiliere|syndic/.test(hay)) return { id: "immobilier", label: "Immobilier", vocabulary: ["biens", "estimation", "secteur"] };
      return { id: "general", vocabulary: ["expertises", "accompagnement", "contact"] };
    }
    default:
      return { id: "general", vocabulary: ["services", "informations", "contact"] };
  }
}

const VARIANT_LABELS: Record<LayoutVariant, string> = {
  editorial_story: "Éditorial Story",
  visual_grid: "Galerie Visuelle",
  compact_utility: "Pratique & Direct",
  immersive_showcase: "Vitrine Immersive",
};

const MENU_POOL: Record<LayoutVariant, GbMenuType[]> = {
  editorial_story: ["floating_tab_bar", "clean_tab_bar"],
  visual_grid: ["floating_tab_bar", "minimal_tab_bar", "clean_tab_bar"],
  compact_utility: ["floating_tab_bar", "clean_tab_bar"],
  immersive_showcase: ["floating_tab_bar", "clean_tab_bar"],
};

const FOLDER_POOL: Record<"public" | "assoc" | "biz", string[]> = {
  public: ["Vie pratique", "Plus d'infos", "Services +", "Découvrir"],
  assoc: ["Vie du club", "En savoir plus", "Infos membres", "Découvrir"],
  biz: ["Infos utiles", "En savoir plus", "L'essentiel", "Découvrir"],
};

export function chooseLayoutVariant(
  ev: DiscoveryEvidence,
  category: BusinessCategory,
  seed: number,
  sectionCount = 5,
): DesignPlan {
  const imgs = ev.visualRaw.candidateAssets.length + (ev.localContext.heritagePlaces?.length ?? 0);
  const hasRichFeed = ev.webData.liveFeeds.some((f) => f.samples.length >= 2);
  const hasEvents = ev.localContext.upcomingEvents.length >= 2;
  const lowPresence = ev.onlinePresenceLevel <= 1 && ev.webData.pagesSummary.length <= 2;

  let candidates: LayoutVariant[];
  if (lowPresence) {
    candidates = ["compact_utility", "editorial_story"];
  } else if (imgs >= 6 && ["hotel_tourism", "restaurant", "bakery", "retail_shop", "beauty_wellness", "association_culture", "municipality"].includes(category)) {
    candidates = ["visual_grid", "immersive_showcase"];
  } else if (hasRichFeed || hasEvents || ["media_creator", "municipality", "public_institution", "association_social", "tech_digital"].includes(category)) {
    candidates = ["editorial_story", "immersive_showcase", "compact_utility"];
  } else {
    candidates = ["editorial_story", "visual_grid", "compact_utility", "immersive_showcase"];
  }

  const layoutVariant = pickVariant(candidates, seed, 11);
  const pool = MENU_POOL[layoutVariant];
  const recommendedMenuType = pickVariant(pool, seed, 17);
  void sectionCount;

  const folderKind = ev.entity.kind === "public_body" ? "public" : ev.entity.kind === "association" ? "assoc" : "biz";
  const secondaryFolderName = pickVariant(FOLDER_POOL[folderKind], seed, 23);

  const focusMap: Record<LayoutVariant, string> = {
    editorial_story: "mise en avant éditoriale",
    visual_grid: "accent sur les visuels",
    compact_utility: "accès direct aux infos clés",
    immersive_showcase: "vitrine immersive & fluide",
  };
  const menuLabel = recommendedMenuType.replace(/_/g, " ");
  const designSignature = `${VARIANT_LABELS[layoutVariant]} · ${menuLabel} · ${focusMap[layoutVariant]}`;

  return { layoutVariant, recommendedMenuType, secondaryFolderName, designSignature };
}

/**
 * Personnalise le titre d'une rubrique en conservant la clarté mobile (≤ 26 car.)
 * et en garantissant l'unicité avec `usedTitles`.
 */
export function personalizeSectionTitle(
  t: SectionTemplate,
  ctx: {
    category: BusinessCategory;
    specialty: SpecialtyInfo;
    addressForm: "vous" | "tu" | "neutral";
    city?: string;
    appName: string;
    seed: number;
    usedTitles: Set<string>;
  },
): string {
  const { category, specialty, addressForm, city, seed, usedTitles } = ctx;
  const fallback = resolveCopy(t.title, addressForm);
  const candidates: string[] = [];
  const tu = addressForm === "tu";
  const shortCity = city && city.length <= 14 ? city : undefined;

  switch (t.key) {
    case "services": {
      if (category === "municipality") {
        candidates.push("Démarches & mairie", "Services citoyens", "Guichet & démarches", "Vie municipale");
      } else if (category === "service_artisan") {
        if (specialty.id === "plomberie_chauffage") candidates.push("Chauffage & sanitaire", "Plomberie & projets", "Nos interventions");
        else if (specialty.id === "electricite") candidates.push("Électricité & énergie", "Installations", "Nos interventions");
        else if (specialty.id === "menuiserie_bois") candidates.push("Réalisations & pose", "Savoir-faire bois", "Sur-mesure");
        else if (specialty.id === "maconnerie_renovation") candidates.push("Travaux & rénovation", "Chantiers & bâti", "Nos prestations");
        else if (specialty.id === "paysagisme") candidates.push("Jardins & projets", "Aménagements", "Nos réalisations");
        else candidates.push("Savoir-faire", "Nos interventions", "Prestations", "Métiers & offres");
      } else if (category === "beauty_wellness") {
        if (specialty.id === "coiffure") candidates.push("Coupes & tarifs", "Carte coiffure", "Prestations");
        else if (specialty.id === "institut_spa") candidates.push("Rituels & soins", "Carte des soins", "Soins & tarifs");
        else candidates.push("Soins & tarifs", "La carte bien-être", "Nos séances");
      } else if (category === "health") {
        candidates.push("Consultations", "Soins & suivi", "Le cabinet");
      } else if (category === "professional_services") {
        if (specialty.id === "immobilier") candidates.push("Biens & services", "Nos mandats", "Accompagnement");
        else candidates.push("Expertises", "Nos domaines", "Accompagnement");
      } else {
        candidates.push("Nos services", "Notre offre", "Ce qu'on propose", "Solutions");
      }
      break;
    }
    case "menu": {
      if (specialty.id === "pizzeria") candidates.push("Pizzas & carte", "À la carte", "Nos pizzas");
      else if (specialty.id === "cafe_salon") candidates.push("Boissons & douceurs", "La carte du jour", "Menu & cafés");
      else if (specialty.id === "brasserie") candidates.push("À table", "La carte", "Plats & menus");
      else if (specialty.id === "traiteur") candidates.push("Carte & plateaux", "La carte traiteur", "À emporter");
      else candidates.push("La carte", "Nos plats", "À table");
      break;
    }
    case "products": {
      if (category === "bakery") candidates.push("Fournées & gâteaux", "Nos créations", "Pains & douceurs");
      else if (specialty.id === "caviste") candidates.push("La cave", "Sélection du caviste", "Nos bouteilles");
      else if (specialty.id === "boucherie_fromagerie") candidates.push("À l'étal", "Nos spécialités", "Produits du terroir");
      else candidates.push("Nos produits", "Sélection fraîche", "Au rayon");
      break;
    }
    case "solutions": {
      if (specialty.id === "agence_studio") candidates.push("Savoir-faire", "Studio & offres", "Solutions");
      else if (specialty.id === "logiciel_saas") candidates.push("La plateforme", "Fonctionnalités", "Solutions");
      else candidates.push("Solutions", "Notre approche", "Offre produit");
      break;
    }
    case "lookbook":
      candidates.push("Nouveautés", "Sélection", "Arrivages", "Coup de cœur");
      break;
    case "rooms":
      if (specialty.id === "camping_plein_air") candidates.push("Hébergements", "Emplacements", "Séjourner");
      else candidates.push("Chambres & séjour", "Séjourner", "L'établissement");
      break;
    case "actions":
      candidates.push("Nos missions", "Sur le terrain", "Nos actions", "Impact local");
      break;
    case "courses":
      candidates.push("Formations", "Parcours & diplômes", "Le catalogue");
      break;
    case "booking":
      if (category === "restaurant") candidates.push(tu ? "Réserve ta table" : "Votre table", "Réserver", "Prendre table");
      else if (category === "hotel_tourism") candidates.push("Réserver un séjour", "Disponibilités", "Réserver");
      else candidates.push("Prendre RDV", "Réserver un créneau", "Rendez-vous");
      break;
    case "quote":
      candidates.push(tu ? "Ton devis" : "Votre devis", "Chiffrer un projet", "Parler projet", "Demander un devis");
      break;
    case "order":
      candidates.push("Commander", "Pré-commander", "Retrait boutique");
      break;
    case "contact":
      candidates.push("Nous écrire", "Écrire à l'équipe", "Parler à un expert", "Contact direct");
      break;
    case "join":
      if (category === "association_club") candidates.push("Rejoindre le club", "Adhérer", "Inscriptions");
      else candidates.push("S'engager", "Devenir bénévole", "Nous rejoindre");
      break;
    case "signup":
      candidates.push("Pré-inscription", "S'inscrire", "Candidater");
      break;
    case "report":
      candidates.push("Signalement", "Alerter la mairie", "Signaler un souci");
      break;
    case "news":
    case "blog":
      if (category === "municipality") candidates.push("Actus de la ville", "À la une", "Vie locale", "Actualités");
      else if (category === "association_club") candidates.push("Vie du club", "Résultats & actus", "Actus du club");
      else candidates.push("Actualités", "À la une", "En ce moment", "Le fil d'actu");
      break;
    case "agenda":
      if (category === "association_club") candidates.push("Matchs & sorties", "Calendrier", "Prochains matchs");
      else if (category === "association_culture" || category === "event") candidates.push("Programme", "Temps forts", "À l'affiche");
      else candidates.push("Agenda", "Rendez-vous", "Sorties à venir", shortCity ? `Agenda ${shortCity}` : "Événements");
      break;
    case "map":
      if (shortCity && evCityMatches(shortCity, fallback)) candidates.push("Accès & horaires", "Nous trouver", "Venir chez nous");
      else candidates.push("Nous trouver", "Accès & plan", "Venir chez nous", "Où sommes-nous");
      break;
    case "around":
      if (shortCity) candidates.push(`Plan de ${shortCity}`, `Autour de ${shortCity}`, "Lieux utiles", "Carte locale");
      else candidates.push("Autour de nous", "Lieux utiles", "Carte locale");
      break;
    case "gallery":
    case "realisations":
    case "discover":
      if (t.key === "realisations") candidates.push("Chantiers en images", "Réalisations", "Avant / après");
      else if (t.key === "discover") candidates.push("Patrimoine", "Visite en images", shortCity ? `Découvrir ${shortCity}` : "Patrimoine & lieux");
      else candidates.push("En images", "Galerie", "Ambiance & photos");
      break;
    case "faq":
      candidates.push("Bon à savoir", "Questions fréquentes", "Infos pratiques", "Vos questions");
      break;
    case "about":
      if (category === "municipality") candidates.push(shortCity ? `À propos de ${shortCity}` : "La commune", "Identité", "À propos");
      else candidates.push("Notre histoire", "Qui sommes-nous", "À propos", "L'équipe");
      break;
    case "council":
      candidates.push("Conseil municipal", "Vos élus", "Équipe municipale");
      break;
    default:
      candidates.push(fallback);
  }

  const ordered = candidates.length ? candidates : [fallback];
  const chosenIdx = (seed + t.key.length * 7) % ordered.length;
  for (let offset = 0; offset < ordered.length; offset++) {
    const candidate = fitShort(ordered[(chosenIdx + offset) % ordered.length], 26);
    const norm = foldText(candidate);
    if (!usedTitles.has(norm)) {
      usedTitles.add(norm);
      return candidate;
    }
  }
  usedTitles.add(foldText(fallback));
  return fitShort(fallback, 26);
}

function evCityMatches(city: string, fallback: string): boolean {
  return foldText(fallback).includes(foldText(city));
}

export function listLayoutHintForSection(
  section: Pick<BlueprintSection, "key" | "goodbarberType" | "items">,
  variant: LayoutVariant,
  seed: number,
): string | undefined {
  if (!["article", "event", "map", "video"].includes(section.goodbarberType)) return undefined;
  const illustrated = section.items.length > 0 && section.items.filter((i) => i.imageUrl).length / section.items.length >= 0.5;
  if (!illustrated) return pickVariant(["Condensed", "Une Condensed", "Enriched Classic"] as const, seed, section.key.length);
  const byVariant: Record<LayoutVariant, readonly string[]> = {
    editorial_story: ["Une Story", "Visual Card", "Enriched Classic"],
    visual_grid: ["Grid Visual", "Une Grid Visual", "Visual Card"],
    compact_utility: ["Enriched Classic", "Visual Card", "Condensed"],
    immersive_showcase: ["Visual Card", "Une Story", "Grid Visual"],
  };
  return pickVariant(byVariant[variant], seed, section.key.length + 3);
}

/** Accroche Hero variée selon la description propre du site, la spécialité, la ville et le ton. */
export function buildPersonalizedTagline(args: {
  ev: DiscoveryEvidence;
  appName: string;
  category: BusinessCategory;
  specialty: SpecialtyInfo;
  profile: BusinessProfile;
  addressForm: "vous" | "tu" | "neutral";
  seed: number;
  siteSentence?: string;
}): string {
  const { ev, appName, category, specialty, profile, addressForm, seed, siteSentence } = args;
  const webOnly = /\b(site|portail|page|internet|web|cliquez|naviguez|cookies?)\b/i;
  if (siteSentence && !webOnly.test(siteSentence) && siteSentence.length >= 18) {
    return siteSentence;
  }
  const city = ev.entity.city;
  const tu = addressForm === "tu";
  const label = ev.entity.officialLabels[0];

  const pool: string[] = [resolveCopy(profile.heroPromise, addressForm)];
  if (category === "municipality" && city) {
    pool.push(
      tu ? `Démarches, actus et agenda à ${city}` : `Démarches, agenda et vie locale à ${city}`,
      `Tout ${city} en accès direct au quotidien`,
      ev.entity.population ? `${city} (${ev.entity.population.toLocaleString("fr-FR")} hab.) : services & vie locale` : `La mairie de ${city} à portée de main`,
    );
  } else if (category === "service_artisan") {
    pool.push(
      city ? `${specialty.label ?? profile.label} autour de ${city}` : `${specialty.label ?? profile.label} — devis rapide`,
      label ? `Savoir-faire certifié ${label}${city ? ` à ${city}` : ""}` : `Vos travaux${city ? ` à ${city}` : ""}, du devis au suivi`,
      tu ? `Prépare ton projet avec ${appName}` : `Préparez votre projet avec ${appName}`,
    );
  } else if (category === "restaurant") {
    pool.push(
      city ? `${specialty.label ?? "Cuisine maison"} à ${city}` : `${specialty.label ?? "Cuisine maison"} & réservation directe`,
      tu ? `Découvre la carte et réserve chez ${appName}` : `Carte du moment et réservation en direct`,
    );
  } else if (category === "association_club" || category === "association_culture" || category === "association_social") {
    pool.push(
      city ? `${specialty.label ?? profile.label} à ${city}` : `${appName} : actus, agenda et adhésion`,
      tu ? `Rendez-vous, actus et vie de ${appName}` : `Actualités, rendez-vous et engagement avec ${appName}`,
    );
  } else if (city) {
    pool.push(`${specialty.label ?? profile.label} à ${city}`, `${appName}${city ? ` à ${city}` : ""} : l'essentiel en poche`);
  }

  return pickVariant(pool, seed, 31).slice(0, 105);
}

/** Construit les blocs Home dans un ordre, des titres et des gabarits adaptés à la variante de design. */
export function buildPersonalizedHomeBlocks(args: {
  appName: string;
  tagline: string;
  city?: string;
  sections: BlueprintSection[];
  variant: LayoutVariant;
  seed: number;
}): HomeBlock[] {
  const { appName, tagline, city, sections, variant, seed } = args;
  const blocks: HomeBlock[] = [];

  // Seules les vraies sections affichables en bloc de contenu GoodBarber (jamais about_page / form)
  const primaryOffer = sections.find((s) => s.goodbarberType === "article" && s.key !== "faq" && s.items.length);
  const news = sections.find((s) => s.goodbarberType === "article" && s.key !== primaryOffer?.key && s.key !== "faq" && s.items.length);
  const agenda = sections.find((s) => s.goodbarberType === "event" && s.items.length);
  const shop = sections.find((s) => s.goodbarberType === "shop" && s.items.length);
  const gallerySec = sections.find((s) => s.goodbarberType === "photo" && s.items.length);

  const contentBlocks: Array<Omit<HomeBlock, "order">> = [];
  if (primaryOffer) {
    contentBlocks.push({
      kind: "content_carousel",
      title: primaryOffer.title,
      targetSectionKey: primaryOffer.key,
      layoutHint: variant === "immersive_showcase" ? "Immersive Card Banner" : "Visual Cards",
    });
  }
  if (shop) {
    contentBlocks.push({
      kind: "shop_featured",
      title: pickVariant(["Sélection du moment", "Coup de cœur", "En boutique"] as const, seed, 53),
      targetSectionKey: shop.key,
      layoutHint: "Visual Cards",
    });
  }
  if (agenda) {
    contentBlocks.push({
      kind: "events_preview",
      title: pickVariant(["À venir", "Prochains rendez-vous", city ? `Sorties à ${city}` : "À l'agenda"] as const, seed, 47),
      targetSectionKey: agenda.key,
      layoutHint: "Visual Cards",
    });
  } else if (news) {
    contentBlocks.push({
      kind: "content_carousel",
      title: pickVariant([news.title, "À la une", "Dernières actus"] as const, seed, 43),
      targetSectionKey: news.key,
      layoutHint: "Visual Cards",
    });
  }
  if (gallerySec && contentBlocks.length < 3) {
    contentBlocks.push({
      kind: "gallery_strip",
      title: gallerySec.title,
      targetSectionKey: gallerySec.key,
      // Défilement horizontal de cartes photo arrondies (jamais "Grid" carré)
      layoutHint: "Visual Cards",
    });
  }
  // Pas de widget carte sur la Home : la page Carte (« Accès ») est déjà dans la barre d'onglets
  // (évite le doublon et le squelette vide « Aucun lieu dans ce widget » sur la Home).

  // Architecture épurée inspirée de TripGlide :
  // 1 seule bannière Hero statique (sans slider multi-slides ni menu secondaire vert) → jusqu'à 3 sections de cartes arrondies
  const cappedContent = contentBlocks.slice(0, 3);
  blocks.push({ order: 1, kind: "hero", title: appName, subtitle: tagline, layoutHint: "Visual" });
  for (const b of cappedContent) {
    blocks.push({ ...b, order: blocks.length + 1 });
  }
  return blocks;
}

export function personalizePushes(
  profile: BusinessProfile,
  ev: DiscoveryEvidence,
  appName: string,
  specialty: SpecialtyInfo,
  addressForm: "vous" | "tu" | "neutral",
  seed: number,
): Array<{ title: string; message: string; timingHint: string }> {
  const city = ev.entity.city;
  const base = profile.pushes.map((p) => ({
    title: resolveCopy(p.title, addressForm),
    message: resolveCopy(p.message, addressForm),
    timingHint: p.timingHint,
  }));
  const tu = addressForm === "tu";
  if (ev.localContext.upcomingEvents[0]) {
    const firstEv = ev.localContext.upcomingEvents[0];
    base.push({
      title: fitShort(firstEv.title, 40),
      message: tu
        ? `Rendez-vous bientôt${firstEv.location ? ` à ${firstEv.location}` : ""} avec ${appName}.`
        : `Ne manquez pas ce rendez-vous${firstEv.location ? ` à ${firstEv.location}` : ""} avec ${appName}.`,
      timingHint: "24h avant l'événement",
    });
  } else if (specialty.label) {
    base.push({
      title: `${appName}${city ? ` · ${city}` : ""}`,
      message: tu
        ? `Besoin de conseils (${specialty.label.toLowerCase()}) ? Ouvre l'app !`
        : `Un projet (${specialty.label.toLowerCase()}) ? Retrouvez nos coordonnées et infos dans l'app.`,
      timingHint: pickVariant(["Mardi 10h", "Jeudi 17h30", "Vendredi 12h"] as const, seed, 61),
    });
  }
  return base.slice(0, 3);
}
