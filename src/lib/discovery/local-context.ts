/**
 * Cercle 4 — Contexte local & Open Data (gratuit, sans clé) :
 * Wikipédia (résumé + image libre), OpenStreetMap Overpass (POI utiles autour),
 * OpenAgenda (jeu de données public « evenements-publics-openagenda » sur OpenDataSoft).
 */
import { fetchJson, fetchWithTimeout, foldText, OPEN_DATA_USER_AGENT, wikimediaJson } from "@/lib/http";

export interface Poi {
  name: string;
  category: string;
  lat: number;
  lng: number;
  address?: string;
  osmUrl?: string;
}

const POI_LABELS: Record<string, string> = {
  "amenity=parking": "Parking",
  "amenity=townhall": "Mairie",
  "amenity=library": "Médiathèque",
  "amenity=school": "École",
  "amenity=theatre": "Théâtre",
  "amenity=cinema": "Cinéma",
  "amenity=post_office": "Bureau de poste",
  "amenity=pharmacy": "Pharmacie",
  "amenity=marketplace": "Marché",
  "amenity=bus_station": "Gare routière",
  "leisure=park": "Parc",
  "leisure=sports_centre": "Équipement sportif",
  "leisure=stadium": "Stade",
  "leisure=swimming_pool": "Piscine",
  "natural=beach": "Plage",
  "tourism=museum": "Musée",
  "tourism=attraction": "Site touristique",
  "tourism=viewpoint": "Point de vue",
  "tourism=information": "Office de tourisme",
  "historic=monument": "Monument",
  "historic=castle": "Château / Citadelle",
  "railway=station": "Gare",
};

const PROFILE_FILTERS: Record<string, string[]> = {
  municipality: ["amenity=townhall", "amenity=library", "amenity=school", "leisure=park", "leisure=sports_centre", "leisure=swimming_pool", "amenity=parking", "tourism=museum", "amenity=marketplace", "natural=beach", "amenity=post_office"],
  tourism: ["natural=beach", "tourism=museum", "tourism=attraction", "tourism=viewpoint", "historic=monument", "historic=castle", "amenity=parking", "railway=station", "tourism=information"],
  local: ["amenity=parking", "railway=station", "amenity=bus_station", "leisure=park"],
};

const OVERPASS_MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];

async function overpass<T>(query: string, firstTimeoutMs = 6000): Promise<T> {
  const errors: string[] = [];
  for (const [i, url] of OVERPASS_MIRRORS.entries()) {
    try {
      const res = await fetchWithTimeout(url, {
        method: "POST",
        body: `data=${encodeURIComponent(query)}`,
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": OPEN_DATA_USER_AGENT, accept: "application/json" },
        timeoutMs: i === 0 ? firstTimeoutMs : 8_000,
      });
      if (res.ok && (res.headers.get("content-type") ?? "").includes("json")) return (await res.json()) as T;
      errors.push(`${new URL(url).hostname} : ${res.ok ? "réponse non JSON" : `HTTP ${res.status}`}`);
    } catch (e) {
      errors.push(`${new URL(url).hostname} : ${(e as Error).message.split(" : ").pop()}`);
    }
  }
  throw new Error(`Overpass indisponible (${errors.join(" ; ")})`);
}

const OSM_DAYS: Record<string, string> = { Mo: "Lun", Tu: "Mar", We: "Mer", Th: "Jeu", Fr: "Ven", Sa: "Sam", Su: "Dim", PH: "Jours fériés" };

/** « Mo-Fr 07:00-19:30; Sa 07:00-13:00 » → ["Lun–Ven 07:00–19:30", "Sam 07:00–13:00"] (format OSM conservé, juste traduit). */
export function formatOsmOpeningHours(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(";")
    .map((part) =>
      part
        .trim()
        .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, (d) => OSM_DAYS[d] ?? d)
        .replace(/(\d{2}:\d{2})-(\d{2}:\d{2})/g, "$1–$2")
        .replace(/([A-Za-zéû]{3})-([A-Za-zéû]{3})/g, "$1–$2")
        .replace(/\boff\b/gi, "fermé"),
    )
    .filter(Boolean);
}

export interface OsmPlace {
  name: string;
  osmUrl: string;
  website?: string;
  phone?: string;
  email?: string;
  openingHours: string[];
  wheelchair?: string;
  cuisine?: string;
  socials: Record<string, string>;
}

/** Fiche OSM de l'entité elle-même (docs/02 §Cercle 4) : nom proche, à moins de 150 m des coordonnées officielles. */
export async function fetchOsmPlace(name: string, lat: number, lng: number): Promise<OsmPlace | undefined> {
  const words = foldText(name)
    .split(" ")
    .filter((w) => w.length >= 4 && !["boulangerie", "patisserie", "restaurant", "societe", "commune", "association", "entreprise", "sarl", "eurl"].includes(w));
  const key = (words.sort((a, b) => b.length - a.length)[0] ?? foldText(name).split(" ")[0] ?? "").replace(/[^a-z0-9]/g, "");
  if (key.length < 3) return undefined;
  const query = `[out:json][timeout:8];nwr["name"~"${key}",i](around:150,${lat},${lng});out tags center 8;`;
  const data = await overpass<{ elements?: Array<{ type: string; id: number; tags?: Record<string, string> }> }>(query, 5000);
  const target = foldText(name);
  const scored = (data.elements ?? [])
    .filter((el) => el.tags?.name)
    .map((el) => {
      const n = foldText(el.tags!.name);
      const common = n.split(" ").filter((w) => w.length >= 3 && target.includes(w)).length;
      return { el, score: common + (n === target ? 5 : 0) + (el.tags!.shop || el.tags!.amenity || el.tags!.craft || el.tags!.office ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (!best || best.score < 2) return undefined;
  const t = best.el.tags!;
  const socials: Record<string, string> = {};
  for (const n of ["facebook", "instagram", "twitter", "tiktok", "youtube"]) {
    const v = t[`contact:${n}`] ?? t[n];
    if (v) socials[n] = /^https?:/.test(v) ? v : `https://www.${n}.com/${v.replace(/^@/, "")}`;
  }
  const website = t.website ?? t["contact:website"] ?? t.url;
  return {
    name: t.name,
    osmUrl: `https://www.openstreetmap.org/${best.el.type}/${best.el.id}`,
    website: website && /^https?:\/\//.test(website) ? website : website ? `https://${website}` : undefined,
    phone: t.phone ?? t["contact:phone"],
    email: t.email ?? t["contact:email"],
    openingHours: formatOsmOpeningHours(t.opening_hours),
    wheelchair: t.wheelchair,
    cuisine: t.cuisine,
    socials,
  };
}

export async function fetchNearbyPois(lat: number, lng: number, flavour: "municipality" | "tourism" | "local", radius = 2500): Promise<Poi[]> {
  const filters = PROFILE_FILTERS[flavour];
  const parts = filters
    .map((f) => {
      const [k, v] = f.split("=");
      return `nwr["${k}"="${v}"]["name"](around:${radius},${lat},${lng});`;
    })
    .join("");
  const query = `[out:json][timeout:12];(${parts});out center 80;`;
  // Instance principale puis miroirs publics (l'instance principale coupe souvent les connexions en charge)
  const data = await overpass<{ elements?: Array<{ type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }> }>(query);
  const seen = new Set<string>();
  const pois: Poi[] = [];
  for (const el of data.elements ?? []) {
    const tags = el.tags ?? {};
    const pLat = el.lat ?? el.center?.lat;
    const pLng = el.lon ?? el.center?.lon;
    if (!tags.name || pLat === undefined || pLng === undefined) continue;
    const key = filters.find((f) => {
      const [k, v] = f.split("=");
      return tags[k] === v;
    });
    if (!key) continue;
    const dedupe = `${tags.name}|${key}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    pois.push({
      name: tags.name,
      category: POI_LABELS[key] ?? key,
      lat: pLat,
      lng: pLng,
      address: [tags["addr:housenumber"], tags["addr:street"], tags["addr:city"]].filter(Boolean).join(" ") || undefined,
      osmUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    });
  }
  // Diversité : max 4 par catégorie, 24 au total
  const perCat = new Map<string, number>();
  return pois
    .filter((p) => {
      const n = perCat.get(p.category) ?? 0;
      perCat.set(p.category, n + 1);
      return n < 4;
    })
    .slice(0, 24);
}

export interface LocalEvent {
  title: string;
  startsAt: string;
  endsAt?: string;
  location?: string;
  description?: string;
  sourceUrl?: string;
  imageUrl?: string;
}

export async function fetchOpenAgendaEvents(opts: { city?: string; inseeCode?: string; keyword?: string; limit?: number }): Promise<LocalEvent[]> {
  const where: string[] = ["firstdate_begin > now()"];
  if (opts.inseeCode) where.push(`location_insee="${opts.inseeCode}"`);
  else if (opts.city) where.push(`location_city="${opts.city.replace(/"/g, "")}"`);
  if (opts.keyword) where.push(`search("${opts.keyword.replace(/"/g, "")}")`);
  const params = new URLSearchParams({ where: where.join(" and "), order_by: "firstdate_begin", limit: String(opts.limit ?? 12) });
  const data = await fetchJson<{
    results?: Array<{ title_fr?: string; firstdate_begin?: string; firstdate_end?: string; location_name?: string; location_address?: string; description_fr?: string; canonicalurl?: string; image?: string }>;
  }>(`https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/evenements-publics-openagenda/records?${params}`, { timeoutMs: 9000 });
  return (data.results ?? [])
    .filter((r) => r.title_fr && r.firstdate_begin)
    .map((r) => ({
      title: r.title_fr!,
      startsAt: r.firstdate_begin!,
      endsAt: r.firstdate_end ?? undefined,
      location: [r.location_name, r.location_address].filter(Boolean).join(" — ") || undefined,
      description: r.description_fr ?? undefined,
      sourceUrl: r.canonicalurl ?? undefined,
      imageUrl: r.image ?? undefined,
    }));
}

export interface WikiSummary {
  title: string;
  extract: string;
  url: string;
  imageUrl?: string;
  description?: string;
  /** Coordonnées de l'article (pour une commune : le bourg, pas le centre géométrique du territoire). */
  coordinates?: { lat: number; lng: number };
}

/** Résout le titre exact d'article (« Croix Rouge Francaise » → « Croix-Rouge française ») via l'API opensearch. */
async function resolveWikiTitle(query: string): Promise<string | undefined> {
  const r = await wikimediaJson<[string, string[]]>(
    `https://fr.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=5&namespace=0&format=json`,
    3000,
  ).catch(() => undefined);
  const q = foldText(query);
  return r?.[1]?.find((t) => foldText(t) === q) ?? r?.[1]?.find((t) => foldText(t).startsWith(q));
}

export async function fetchWikipediaSummary(query: string, expect?: { city?: string; kind?: string }): Promise<WikiSummary | undefined> {
  const title = (await resolveWikiTitle(query)) ?? query;
  const data = await wikimediaJson<{
    type?: string;
    title?: string;
    extract?: string;
    description?: string;
    content_urls?: { desktop?: { page?: string } };
    originalimage?: { source?: string };
    coordinates?: { lat?: number; lon?: number };
    thumbnail?: { source?: string };
  }>(`https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, "_"))}`, 4000);
  if (!data.extract || data.type === "disambiguation") return undefined;
  const text = `${data.extract} ${data.description ?? ""}`.toLowerCase();
  // Anti-homonymes : la ville doit apparaître (sauf commune elle-même)
  if (expect?.city && expect.kind !== "public_body" && !text.includes(expect.city.toLowerCase())) return undefined;
  if (expect?.kind === "public_body" && !/commune|ville/.test(text)) return undefined;
  return {
    title: data.title ?? title,
    extract: data.extract,
    url: data.content_urls?.desktop?.page ?? `https://fr.wikipedia.org/wiki/${encodeURIComponent(title)}`,
    imageUrl: data.originalimage?.source ?? data.thumbnail?.source,
    description: data.description,
    coordinates: typeof data.coordinates?.lat === "number" && typeof data.coordinates?.lon === "number" ? { lat: data.coordinates.lat, lng: data.coordinates.lon } : undefined,
  };
}

/* ---------------- Wikidata : patrimoine & lieux illustrés autour d'un point ---------------- */
export interface HeritagePlace {
  name: string;
  description?: string;
  lat: number;
  lng: number;
  /** Image libre de droits (Wikimedia Commons, HTTPS public, largeur 1280 px). */
  imageUrl: string;
  commonsFile: string;
  wikidataUrl: string;
  wikipediaUrl?: string;
  /** Catégorie lisible déduite de la description Wikidata. */
  category: string;
}

/** Catégorie d'affichage à partir de la description Wikidata (« église située en… », « musée… »). */
export function heritageCategory(description = ""): string {
  const d = foldText(description);
  if (/eglise|chapelle|cathedrale|couvent|abbaye|monastere|basilique/.test(d)) return "Patrimoine religieux";
  if (/musee|galerie|centre d.art/.test(d)) return "Musées & culture";
  if (/citadelle|chateau|fort|tour |palais|remparts?|maison|monument|statue|memorial|pont/.test(d)) return "Monuments & histoire";
  if (/gare|aeroport|port /.test(d)) return "Transports";
  if (/universite|ecole|lycee|college/.test(d)) return "Enseignement";
  if (/riviere|lac|gorge|montagne|sommet|cascade|foret|plage|vallee|col /.test(d)) return "Nature";
  return "À découvrir";
}

/**
 * Lieux Wikidata géolocalisés ET illustrés (P625 + P18) dans un rayon donné : données ouvertes, sourcées,
 * avec image libre — jamais de lieu inventé. Le lieu « entité elle-même » (la commune) est exclu.
 */
export async function fetchWikidataPlaces(lat: number, lng: number, opts: { radiusKm?: number; exclude?: string; limit?: number } = {}): Promise<HeritagePlace[]> {
  const radius = opts.radiusKm ?? 3;
  const query = `SELECT ?item ?itemLabel ?itemDescription ?coord ?image ?article WHERE {
  SERVICE wikibase:around { ?item wdt:P625 ?coord . bd:serviceParam wikibase:center "Point(${lng} ${lat})"^^geo:wktLiteral . bd:serviceParam wikibase:radius "${radius}" . }
  ?item wdt:P18 ?image .
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en" . }
} LIMIT 60`;
  const data = await fetchJson<{ results: { bindings: Array<Record<string, { value: string } | undefined>> } }>(
    `https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`,
    { timeoutMs: 9000, headers: { "user-agent": OPEN_DATA_USER_AGENT, accept: "application/sparql-results+json" } },
  );
  const exclude = opts.exclude ? foldText(opts.exclude) : undefined;
  const seen = new Set<string>();
  const out: HeritagePlace[] = [];
  for (const b of data.results.bindings) {
    const name = b.itemLabel?.value;
    const coord = b.coord?.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    const image = b.image?.value;
    if (!name || !coord || !image || /^Q\d+$/.test(name)) continue;
    const key = foldText(name);
    if (seen.has(key) || (exclude && key === exclude)) continue;
    const description = b.itemDescription?.value;
    // La commune elle-même ou une rivière qui la traverse n'est pas un « lieu à visiter » pertinent sur la carte
    if (/^commune |commune francaise|^riviere /.test(foldText(description ?? ""))) continue;
    seen.add(key);
    const file = decodeURIComponent(image.split("/Special:FilePath/")[1] ?? "");
    if (!file || !/\.(jpe?g|png|webp)$/i.test(file)) continue; // ni SVG, ni TIFF : photos uniquement
    out.push({
      name: name.charAt(0).toUpperCase() + name.slice(1),
      description,
      lat: Number(coord[2]),
      lng: Number(coord[1]),
      imageUrl: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, "_"))}?width=1280`,
      commonsFile: file,
      wikidataUrl: b.item?.value.replace(/^http:/, "https:") ?? "",
      wikipediaUrl: b.article?.value,
      category: heritageCategory(description),
    });
  }
  // Les lieux documentés sur Wikipédia d'abord (plus notoires), puis les autres
  const top = out.sort((a, b) => Number(Boolean(b.wikipediaUrl)) - Number(Boolean(a.wikipediaUrl))).slice(0, opts.limit ?? 16);
  // URL d'image finale (upload/thumb.wikimedia.org) : GoodBarber reçoit une image directe, sans redirection
  await Promise.all(top.map(async (pl) => {
    const direct = await resolveCommonsImage(pl.imageUrl);
    if (direct) pl.imageUrl = direct;
  }));
  return top;
}

export async function resolveCommonsImage(url: string): Promise<string | undefined> {
  try {
    const res = await fetchWithTimeout(url, { method: "HEAD", timeoutMs: 5000, headers: { "user-agent": OPEN_DATA_USER_AGENT } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) return undefined;
    const u = new URL(res.url);
    for (const k of [...u.searchParams.keys()]) if (k.startsWith("utm_")) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return undefined;
  }
}
