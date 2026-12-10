/**
 * Images adaptées au sujet — pour chaque rubrique, on cherche des photos libres (Wikimedia Commons) qui parlent
 * VRAIMENT de ce que dit le texte :
 *  - collectivité / lieu : la ville elle-même, déclinée par thème de la rubrique
 *    (« Bordeaux hôtel de ville » pour les services, « Bordeaux marché » pour une page marché…),
 *  - entreprise / association : le domaine d'activité (« plombier », « boulangerie artisanale »…).
 *
 * Garde-fous de pertinence : pour un lieu, le titre du fichier doit citer la ville ; pour un métier, il doit
 * partager au moins un mot-clé avec la requête ; les cartes, blasons, logos et schémas sont exclus ; une même
 * photo n'est jamais utilisée deux fois dans l'app. Aucune photo n'est choisie « par position ».
 */
import type { AppBlueprint, BlueprintSection, SectionItem } from "@/schemas/blueprint";
import type { DiscoveryEvidence } from "@/schemas/evidence";
import { foldText } from "@/lib/http";
import { searchWikimediaPhotos, EXCLUDED_COMMONS, type StockPhoto } from "./royalty-free-images";
import type { BusinessCategory } from "./profiles";

export interface TopicalContext {
  /** Ville ou lieu (entités territoriales) : le titre du fichier doit la citer. */
  place?: string;
  territorial: boolean;
  /** Code du département de l'entité (« 33 ») : écarte les photos d'une homonyme située ailleurs (« Rue Bordeaux – Alfortville (FR94) »). */
  department?: string;
  /** Domaine d'activité en clair (« plomberie chauffage », « boulangerie »…). */
  activity?: string;
}

/** Thèmes de rubrique → mots de recherche (français : Commons y répond bien). */
const PLACE_THEMES: Array<[RegExp, string[]]> = [
  [/\b(?:conseil|elus?|maire|municipal\w*)\b/, ["hôtel de ville", "mairie"]],
  [/\b(?:marches?|commerces?|halles?)\b/, ["marché", "halles"]],
  [/\b(?:agenda|evenements?|fetes?|festivals?|programme|sorties?)\b/, ["fête", "festival", "place"]],
  [/\b(?:patrimoine|visites?|decouvr\w*|monuments?|musees?)\b/, ["patrimoine", "monument"]],
  [/\b(?:sports?|clubs?|stade|gymnase)\b/, ["stade", "sport"]],
  [/\b(?:ecoles?|scolaires?|enfance|jeunesse|education)\b/, ["école", "jeunesse"]],
  [/\b(?:environnement|dechets?|proprete|jardins?|parcs?|nature)\b/, ["parc", "jardin"]],
  [/\b(?:transports?|mobilite|stationnement|tram\w*|bus)\b/, ["transport", "tramway"]],
  [/\b(?:culture|culturel\w*|bibliotheque|mediatheque|spectacles?|theatre)\b/, ["théâtre", "bibliothèque"]],
  [/\b(?:signal\w*|voirie|travaux|urbanisme|plu)\b/, ["rue", "urbanisme"]],
  [/\b(?:actualit\w*|news|blog)\b/, ["centre-ville", "place"]],
  [/\b(?:propos|histoire|presentation|ville|commune|faq|questions?|citoyen\w*)\b/, ["vue de la ville", "centre historique", "panorama"]],
  [/\b(?:services?|demarches?|accueil|etat civil|documents?|identite|passeport|mariage|pacs)\b/, ["hôtel de ville", "mairie"]],
];

/** Activité → requêtes de photo de métier (français + termes que Commons indexe bien). */
const ACTIVITY_THEMES: Array<[RegExp, string[]]> = [
  [/plomb|chauffag|sanitaire|pompe a chaleur|thermique/, ["plumber at work", "heat pump installation", "bathroom renovation"]],
  [/electri|domotique|photovolta/, ["electrician at work", "electrical panel", "solar panels roof installation"]],
  [/boulang|patiss/, ["bakery bread display", "artisan baker bread", "croissants viennoiseries"]],
  [/restaur|brasserie|traiteur/, ["restaurant dish gastronomy", "chef kitchen", "restaurant terrace"]],
  [/coiff|beaute|esthet|spa|bien[- ]etre|massage/, ["hair salon", "beauty treatment spa"]],
  [/camping|caravan|mobil[- ]?home|glamping/, ["camping tentes caravanes", "emplacement de camping", "camping nature"]],
  [/hotel|hebergement|gite|chambre d/, ["hôtel de charme", "chambre d'hôtel", "gîte rural"]],
  [/\b(?:ferr(?:y|ies)|maritime|navire|bateau|transports? par eau|croisiere|portuaire)\b/, ["passenger ferry ship", "ferry harbor sea", "cruise ferry port"]],
  [/\b(?:transports?|logistique|voyageurs|autocars?|trains?|aerien)\b/, ["modern public transport", "passenger train station"]],
  [/\b(?:sports?|fitness|gym|clubs?)\b/, ["salle de sport", "football", "entraînement"]],
  [/menuis|charpent|ebenist/, ["carpenter workshop", "woodworking", "wooden furniture craftsman"]],
  [/maco|batiment|construction|renovation|peintre/, ["construction site renovation", "mason bricklaying", "house renovation"]],
  [/jardin|paysag|horticul|fleur/, ["jardin", "paysagiste", "fleurs"]],
  [/medic|sante|infirm|kine|dentist|pharmac|cabinet/, ["cabinet médical", "soins"]],
  [/avocat|notaire|compta|conseil|assurance|immobil/, ["bureau", "réunion", "cabinet"]],
  [/librairie|livre|bibliot/, ["librairie", "livres"]],
  [/auto|garage|mecanique|carross/, ["garage automobile", "mécanicien"]],
  [/agricol|ferme|vigneron|viticul|cave|producteur/, ["ferme", "vignoble", "producteur"]],
  [/association|ong|solidar|humanitaire|croix/, ["bénévoles", "solidarité", "action humanitaire"]],
];

const STOP = new Set(["de", "du", "des", "la", "le", "les", "et", "en", "au", "aux", "un", "une", "sur", "pour", "dans", "d", "l"]);
const words = (s: string): string[] => foldText(s).split(" ").filter((w) => w.length >= 3 && !STOP.has(w));

/** Requêtes (au plus 3) pour une rubrique. */
export function sectionImageQueries(section: Pick<BlueprintSection, "key" | "title">, ctx: TopicalContext, itemTitle?: string): string[] {
  const hay = foldText(`${itemTitle ?? ""} ${itemTitle ? "" : `${section.key} ${section.title}`}`).trim() || foldText(`${section.key} ${section.title}`);
  if (ctx.territorial && ctx.place) {
    const themes = PLACE_THEMES.find(([re]) => re.test(hay))?.[1] ?? ["vue de la ville", "centre historique"];
    return [...themes.slice(0, 2).map((t) => `${ctx.place} ${t}`), ctx.place];
  }
  const activity = foldText(ctx.activity ?? "");
  const themes = ACTIVITY_THEMES.find(([re]) => re.test(activity))?.[1];
  const w = words(ctx.activity ?? "").slice(0, 3).join(" ");
  const base = themes ? themes.slice(0, 3) : w ? [w] : [];
  return base;
}

/**
 * Note de pertinence d'une photo pour une requête (0 = à écarter).
 * Lieu : le titre cite la ville (+ points pour les mots du thème). Métier : au moins un mot de la requête.
 */
export function relevanceScore(photo: StockPhoto, query: string, ctx: TopicalContext): number {
  const title = foldText(`${photo.caption} ${decodeURIComponent(photo.url.split("/").pop() ?? "")}`);
  if (EXCLUDED_COMMONS.test(photo.caption)) return 0;
  const qWords = words(query);
  if (ctx.territorial && ctx.place) {
    const place = words(ctx.place);
    if (!place.length || !place.every((w) => title.includes(w))) return 0; // le titre doit parler de la ville
    const fr = photo.caption.match(/\(FR(\w{2,3})\)/i)?.[1];
    if (fr && ctx.department && fr.toUpperCase() !== ctx.department.toUpperCase()) return 0; // homonyme d'un autre département
    const theme = qWords.filter((w) => !place.includes(w));
    return 1 + theme.filter((w) => title.includes(w)).length * 2;
  }
  if (/scenario|film|plaque|monument|regiment|entree|panneau|affiche|gravure|dessin|carte postale|manuscrit|armoiries|timbre|portrait d|btv1b|organizer|pill|vitamin|medicine|poster|cover|couverture|album/.test(title)) return 0;
  const hits = qWords.filter((w) => title.includes(w.replace(/s$/, ""))).length;
  // Tous les mots d'une requête courte (2 mots), 60 % d'une requête longue, doivent se retrouver dans le titre
  // (évite « hôtel » seul → Singapour, « salon » seul → Salon du Livre)
  const needed = qWords.length <= 2 ? qWords.length : Math.ceil(qWords.length * 0.6);
  return hits >= needed ? hits : 0;
}

const cache = new Map<string, Promise<StockPhoto[]>>();

/** Photos pertinentes pour une requête, triées par note (cache par requête). */
export async function findPhotosForQuery(query: string, ctx: TopicalContext, limit = 6): Promise<StockPhoto[]> {
  const key = `${ctx.territorial ? "t" : "b"}|${query}`;
  let pending = cache.get(key);
  if (!pending) {
    // Métier : « France » biaise la recherche vers des photos françaises (sinon hôtels de Singapour, etc.)
    pending = (async () => {
      if (ctx.territorial) return searchWikimediaPhotos([query], 14);
      const fr = await searchWikimediaPhotos([`${query} France`], 14);
      return fr.length >= 3 ? fr : [...fr, ...(await searchWikimediaPhotos([query], 14))];
    })().catch(() => []);
    cache.set(key, pending);
  }
  const found = await pending;
  return found
    .map((p) => ({ p, s: relevanceScore(p, query, ctx) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .map((x) => x.p)
    .slice(0, limit);
}

export function topicalContext(bp: AppBlueprint, ev: DiscoveryEvidence): TopicalContext {
  // « Territorial » = collectivité ou institution : la ville EST le sujet. Pour un hôtel, un camping ou un commerce,
  // le sujet est le domaine d'activité ; la ville ne sert qu'en dernier recours.
  const category = bp.businessCategory as BusinessCategory;
  const territorial = ev.entity.kind === "public_body" || ["municipality", "public_institution"].includes(category);
  const place = ev.entity.city ?? (territorial ? ev.entity.displayName : undefined);
  const activity = [ev.entity.nafLabel, bp.businessLabel, ev.entity.displayName].filter(Boolean).join(" ");
  return { place, territorial, activity, department: ev.entity.department };
}

/** Types de rubriques dont les fiches affichent une vignette. */
const ILLUSTRATED = new Set(["article", "event", "about", "photo"]);

/**
 * Pour chaque rubrique illustrée, complète les fiches sans image avec des photos de ce sujet (distinctes).
 * Les fiches qui ont déjà une image pertinente (site officiel, OpenAgenda, Wikidata) ne sont pas touchées.
 */
export async function attachTopicalImages(bp: AppBlueprint, ev: DiscoveryEvidence, opts: { allowRemoteLookup?: boolean } = {}): Promise<AppBlueprint> {
  if (opts.allowRemoteLookup === false) return bp;
  const ctx = topicalContext(bp, ev);
  if (ctx.territorial && !ctx.place) return bp;
  // Entreprise / association : une photo Wikimedia posée par défaut (le village, la région) cède la place à une photo
  // du métier. Les photos du site de la structure, d'OpenAgenda, etc. ne sont jamais remplacées.
  const replaceable = (it: SectionItem): boolean => !it.imageUrl || (!ctx.territorial && /(?:upload|thumb)\.wikimedia\.org/.test(it.imageUrl));
  const used = new Set<string>();
  for (const s of bp.sections) for (const it of s.items) if (it.imageUrl && !replaceable(it)) used.add(it.imageUrl);
  if (bp.brandDna.heroImageUrl) used.add(bp.brandDna.heroImageUrl);

  const candidatesBySection = new Map<string, StockPhoto[]>();
  const candidatesByItem = new Map<SectionItem, StockPhoto[]>();
  const targets = bp.sections.filter((s) => ILLUSTRATED.has(s.goodbarberType) && s.key !== "discover" && s.items.some(replaceable));
  const dedupe = (lists: StockPhoto[][]): StockPhoto[] => {
    const merged: StockPhoto[] = [];
    for (const p of lists.flat()) if (!merged.some((m) => m.url === p.url)) merged.push(p);
    return merged;
  };
  await Promise.all(
    targets.map(async (s) => {
      // Thème de la rubrique (repli) puis thème propre à chaque fiche (« Carte d'identité » → hôtel de ville…)
      candidatesBySection.set(s.key, dedupe(await Promise.all(sectionImageQueries(s, ctx).map((q) => findPhotosForQuery(q, ctx)))));
      if (s.goodbarberType !== "article" && s.goodbarberType !== "about") return;
      await Promise.all(
        s.items
          .filter(replaceable)
          .slice(0, 8)
          .map(async (it) => candidatesByItem.set(it, dedupe(await Promise.all(sectionImageQueries(s, ctx, it.title).slice(0, 2).map((q) => findPhotosForQuery(q, ctx)))))),
      );
    }),
  );

  const sections = bp.sections.map((s): BlueprintSection => {
    const secCands = candidatesBySection.get(s.key);
    if (!secCands?.length && !s.items.some((i) => candidatesByItem.has(i))) return s;
    const items = s.items.map((it): SectionItem => {
      if (!replaceable(it)) return it;
      const pick = [...(candidatesByItem.get(it) ?? []), ...(secCands ?? [])].find((c) => !used.has(c.url));
      if (!pick) return it; // aucune photo du métier trouvée : on garde l'image existante
      used.add(pick.url);
      return {
        ...it,
        imageUrl: pick.url,
        ...(it.blocks ? { blocks: [{ kind: "photo" as const, image: pick.url, caption: pick.caption, altText: `${it.title} — ${pick.caption}`.slice(0, 200), isThumbnail: true }, ...it.blocks.filter((b) => b.kind !== "photo")] } : {}),
        metadata: { ...(it.metadata ?? {}), imageProvenance: pick.provenance },
      };
    });
    return { ...s, items };
  });
  // Image d'ambiance (bannière Home) : pour une entreprise, une photo Wikimedia du village cède aussi la place au métier
  let brandDna = bp.brandDna;
  if (!ctx.territorial && brandDna.heroImageUrl && /(?:upload|thumb)\.wikimedia\.org/.test(brandDna.heroImageUrl)) {
    let hero: StockPhoto | undefined;
    for (const q of sectionImageQueries({ key: "hero", title: "" }, ctx)) {
      hero = (await findPhotosForQuery(q, ctx)).find((p) => !used.has(p.url));
      if (hero) break;
    }
    if (hero) {
      used.add(hero.url);
      brandDna = { ...brandDna, heroImageUrl: hero.url, heroProvenance: hero.provenance };
    }
  }
  return { ...bp, brandDna, sections };
}
