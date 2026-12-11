/**
 * Cercle 2.1 — Recherche d'URLs canoniques (site officiel, réseaux, fiches locales).
 * Fournisseurs configurables (.env) : Tavily, Serper, Brave ; DuckDuckGo fonctionne sans clé.
 * Wikidata (P856) et la vérification de domaines restent des replis anti-homonymes.
 */
import type { EntityCandidate } from "@/schemas/entity";
import { fetchJson, fetchText, foldText, wikimediaJson } from "@/lib/http";
import * as cheerio from "cheerio";

export interface SearchHit {
  url: string;
  title: string;
  snippet: string;
  provider: string;
}

const SOCIAL_HOSTS: Record<string, RegExp> = {
  facebook: /(^|\.)facebook\.com$/,
  instagram: /(^|\.)instagram\.com$/,
  linkedin: /(^|\.)linkedin\.com$/,
  youtube: /(^|\.)youtube\.com$/,
  tiktok: /(^|\.)tiktok\.com$/,
  x: /(^|\.)(x|twitter)\.com$/,
};
const DIRECTORY_HOSTS = /pagesjaunes|tripadvisor|societe\.com|pappers|infogreffe|verif\.com|annuaire|mappy|yelp|google\.|wikipedia|lefigaro|ouest-france|facebook|instagram|linkedin|youtube|tiktok|twitter|x\.com|corse-matin|leparisien|journal-officiel|data\.gouv|service-public|manageo|kompass|indeed|welcometothejungle|doctolib|thefork|lafourchette|booking\.com|airbnb|ubereats|deliveroo|justeat|planity/i;
const GENERIC_NAME_WORDS = new Set([
  "association", "company", "comptoir", "distribution", "entreprise", "france", "groupe",
  "holding", "international", "magasins", "participation", "participations", "restaurant",
  "services", "societe", "societes",
]);

export function classifyHost(url: string): { kind: "social"; network: string } | { kind: "directory" } | { kind: "candidate" } {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    for (const [network, re] of Object.entries(SOCIAL_HOSTS)) if (re.test(host)) return { kind: "social", network };
    if (DIRECTORY_HOSTS.test(host)) return { kind: "directory" };
    return { kind: "candidate" };
  } catch {
    return { kind: "directory" };
  }
}

async function tavily(query: string): Promise<SearchHit[]> {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{ results?: Array<{ url: string; title: string; content: string }> }>("https://api.tavily.com/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ api_key: key, query, max_results: 8, search_depth: "basic" }),
    timeoutMs: 8000,
  });
  return (data.results ?? []).map((r) => ({ url: r.url, title: r.title, snippet: r.content ?? "", provider: "tavily" }));
}

async function serper(query: string): Promise<SearchHit[]> {
  const key = process.env.SERPER_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{ organic?: Array<{ link: string; title: string; snippet?: string }> }>("https://google.serper.dev/search", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key },
    body: JSON.stringify({ q: query, gl: "fr", hl: "fr", num: 8 }),
    timeoutMs: 8000,
  });
  return (data.organic ?? []).map((r) => ({ url: r.link, title: r.title, snippet: r.snippet ?? "", provider: "serper" }));
}

async function brave(query: string): Promise<SearchHit[]> {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return [];
  const data = await fetchJson<{ web?: { results?: Array<{ url: string; title: string; description?: string }> } }>(
    `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&country=fr&count=8`,
    { headers: { "x-subscription-token": key }, timeoutMs: 8000 },
  );
  return (data.web?.results ?? []).map((r) => ({ url: r.url, title: r.title, snippet: r.description ?? "", provider: "brave" }));
}

function resultUrl(href: string): string | undefined {
  try {
    const url = new URL(href, "https://html.duckduckgo.com");
    if (url.hostname === "duckduckgo.com" || url.hostname.endsWith(".duckduckgo.com")) {
      const target = url.searchParams.get("uddg");
      if (!target) return undefined;
      const decoded = new URL(target);
      return decoded.protocol === "http:" || decoded.protocol === "https:" ? decoded.toString() : undefined;
    }
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function parseDuckDuckGoResults(html: string): SearchHit[] {
  const $ = cheerio.load(html);
  return $(".result__a, .result-link")
    .map((_, anchor) => {
      const link = $(anchor);
      const href = link.attr("href");
      const url = href ? resultUrl(href) : undefined;
      if (!url) return undefined;
      const result = link.closest(".result, .web-result, tr");
      const snippet =
        result.find(".result__snippet, .result-snippet").text().trim() ||
        result.text().replace(link.text(), "").replace(/\s+/g, " ").trim();
      return { url, title: link.text().trim(), snippet, provider: "duckduckgo-search" };
    })
    .get()
    .filter((hit): hit is SearchHit => Boolean(hit));
}

/** DuckDuckGo est disponible sans clé API ; les fournisseurs configurés restent prioritaires. */
export function hasWebSearchProvider(): boolean {
  return true;
}

export async function webSearch(query: string): Promise<SearchHit[]> {
  for (const provider of [tavily, serper, brave]) {
    try {
      const hits = await provider(query);
      if (hits.length) return hits;
    } catch {
      /* fournisseur suivant */
    }
  }
  for (const endpoint of ["https://html.duckduckgo.com/html/", "https://lite.duckduckgo.com/lite/"]) {
    try {
      const url = new URL(endpoint);
      url.searchParams.set("q", query);
      url.searchParams.set("kl", "fr-fr");
      const { text } = await fetchText(url.toString(), { timeoutMs: 8000, maxBytes: 1_000_000 });
      const hits = parseDuckDuckGoResults(text);
      if (hits.length) return hits;
    } catch {
      continue;
    }
  }
  return [];
}

/** Score anti-homonymes : la page mentionne-t-elle la ville, le CP, le téléphone, le nom ? */
export function relevanceOfPage(text: string, entity: EntityCandidate): number {
  const t = text.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const norm = (s?: string) => (s ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  let score = 0;
  const nameTokens = [entity.displayName, entity.legalName]
    .filter((name): name is string => Boolean(name))
    .map((name) => norm(name).replace(/^(commune de |ville de )/, "").split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  if (nameTokens.some((tokens) => tokens.length && tokens.every((w) => t.includes(w)))) score += 3;
  else if (nameTokens.some((tokens) => tokens.some((w) => t.includes(w)))) score += 1;
  if (entity.city && t.includes(norm(entity.city))) score += 2;
  if (entity.postalCode && t.includes(entity.postalCode)) score += 2;
  if (entity.siret && t.includes(entity.siret)) score += 5;
  else if (entity.siren && t.includes(entity.siren)) score += 4;
  const phone = entity.officialPhone?.replace(/\D/g, "");
  if (phone && t.replace(/\D/g, "").includes(phone.slice(-9))) score += 3;
  return score;
}

export function relevanceOfSearchHit(hit: SearchHit, entity: EntityCandidate): number {
  const score = relevanceOfPage(`${hit.title} ${hit.snippet} ${hit.url}`, entity);
  const titleWords = new Set(foldText(hit.title).split(" "));
  const nameWords = [entity.displayName, entity.legalName]
    .filter((name): name is string => Boolean(name))
    .flatMap((name) => foldText(name).split(" "))
    .filter((word) => word.length >= 4 && !/^(groupe|societe|participations?|services?|distribution|holding|france|international|entreprise|company)$/.test(word));
  try {
    const hostWords = foldText(new URL(hit.url).hostname).split(" ");
    return score + (nameWords.some((word) => titleWords.has(word) && hostWords.some((host) => host.includes(word))) ? 2 : 0);
  } catch {
    return score;
  }
}

function entityBrandWords(entity: EntityCandidate): string[] {
  const locations = foldText([entity.city, entity.department, entity.region].filter(Boolean).join(" ")).split(" ");
  return [...new Set([entity.displayName, entity.legalName]
    .filter((name): name is string => Boolean(name))
    .flatMap((name) => foldText(name).split(" "))
    .filter((word) => word.length >= 3 && !GENERIC_NAME_WORDS.has(word) && !locations.includes(word)))];
}

/**
 * Nom « cherchable » : sans sigle entre parenthèses ni forme juridique.
 * « Croix Rouge Francaise (CRF) » → « Croix Rouge Francaise » ; pour une commune, le nom de la ville.
 */
export function searchableName(entity: Pick<EntityCandidate, "kind" | "city" | "displayName">): string {
  const base = entity.kind === "public_body" && entity.city && /^(commune|ville|mairie)\b/i.test(entity.displayName) ? entity.city : entity.displayName;
  return base
    .replace(/\([^)]*\)/g, " ")
    .replace(/\b(sarl|sas|sasu|eurl|sci|scop|sa)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function webSearchQueries(entity: EntityCandidate): string[] {
  const name = searchableName(entity);
  const legalName = entity.legalName && entity.legalName !== name ? `"${entity.legalName}"` : "";
  const where = entity.city ? `"${entity.city}"` : "";
  const identity = [entity.siret, entity.siren].filter(Boolean).join(" ");
  const queries = [
    `"${name}" site officiel`,
    [`"${name}"`, where, "site officiel"].filter(Boolean).join(" "),
    [legalName, identity, "site officiel"].filter(Boolean).join(" "),
    [`"${name}"`, where, "instagram OR facebook OR linkedin OR youtube OR tiktok"].filter(Boolean).join(" "),
  ];
  return [...new Set(queries.filter((q) => q !== "site officiel" && q.trim().length > 0))];
}

/** Wikidata : site officiel (P856) quand le libellé correspond (casse, accents et tirets ignorés). Gratuit, sans clé. */
export async function wikidataOfficialWebsite(entity: EntityCandidate): Promise<{ url: string; qid: string } | undefined> {
  const name = searchableName(entity);
  const search = await wikimediaJson<{ search?: Array<{ id: string; label?: string; description?: string }> }>(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(name)}&language=fr&uselang=fr&format=json&limit=5&origin=*`,
    5000,
  );
  const norm = (s?: string) => foldText(s ?? "");
  const candidates = (search.search ?? []).filter((s) => norm(s.label) === norm(name));
  for (const c of candidates.slice(0, 3)) {
    const desc = norm(c.description);
    const plausible =
      entity.kind === "public_body" ? /commune|ville|municipal/.test(desc) : !/commune|ville|film|album|chanson|personnage/.test(desc);
    if (!plausible) continue;
    const ent = await wikimediaJson<{ entities?: Record<string, { claims?: Record<string, Array<{ mainsnak?: { datavalue?: { value?: unknown } } }>> }> }>(
      `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${c.id}&props=claims&format=json&origin=*`,
      5000,
    );
    const url = ent.entities?.[c.id]?.claims?.P856?.[0]?.mainsnak?.datavalue?.value;
    if (typeof url === "string") return { url, qid: c.id };
  }
  return undefined;
}

/** Devinette de domaines (ex. « GoodBarber » → goodbarber.com / goodbarber.fr), vérifiée par scoring. */
export async function guessDomains(entity: EntityCandidate): Promise<{ url: string; score: number } | undefined> {
  const base = searchableName(entity)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/^(commune de |ville de |mairie de )/, "")
    .replace(/\b(sarl|sas|sasu|eurl|sa|association|asso)\b/g, "")
    .trim();
  const compact = base.replace(/[^a-z0-9]+/g, "");
  const dashed = base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (compact.length < 3) return undefined;
  const brandWords = entityBrandWords(entity).slice(0, 2);
  const hosts = entity.kind === "public_body"
    ? [`www.ville-${dashed}.fr`, `www.${dashed}.fr`, `www.mairie-${dashed}.fr`]
    : [...new Set([
        compact,
        dashed,
        ...brandWords,
        brandWords.join(""),
      ].filter((name) => name.length >= 3).flatMap((name) => [`www.${name}.com`, `www.${name}.fr`]))];
  const results = await Promise.allSettled(
    [...new Set(hosts)].map(async (h) => {
      const page = await fetchText(`https://${h}/`, { timeoutMs: 5000, maxBytes: 400_000 });
      const host = foldText(new URL(page.finalUrl).hostname);
      const content = foldText(page.text);
      const brandMatch = brandWords.some((word) => host.includes(word) && content.includes(word));
      return { url: page.finalUrl, score: relevanceOfPage(page.text, entity) + (brandMatch ? 3 : 0) };
    }),
  );
  const ok = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])).sort((a, b) => b.score - a.score);
  return ok[0] && ok[0].score >= 4 ? ok[0] : undefined;
}

export interface WebDiscoveryResult {
  officialUrl?: string;
  officialUrlSource?: string;
  socialLinks: Record<string, string>;
  directoryHits: SearchHit[];
  snippets: string[];
}

/** Orchestration de la découverte web pour une entité (sans jamais planter). */
export async function discoverWebPresence(entity: EntityCandidate, userUrls: string[] = []): Promise<WebDiscoveryResult> {
  const socialLinks: Record<string, string> = {};
  const directoryHits: SearchHit[] = [];
  const snippets: string[] = [];
  let officialUrl: string | undefined;
  let officialUrlSource: string | undefined;

  for (const u of userUrls) {
    const c = classifyHost(u);
    if (c.kind === "social") socialLinks[c.network] = u;
    else if (c.kind === "candidate" && !officialUrl) {
      officialUrl = u;
      officialUrlSource = "Fourni par l'utilisateur";
    }
  }
  if (!officialUrl && entity.officialWebsite) {
    officialUrl = entity.officialWebsite;
    officialUrlSource = "Annuaire Service Public";
  }

  const results = await Promise.allSettled(webSearchQueries(entity).map((q) => webSearch(q)));
  const hits = results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  const candidates: Array<{ url: string; score: number }> = [];
  for (const h of hits) {
    const c = classifyHost(h.url);
    if (h.snippet) snippets.push(h.snippet);
    if (c.kind === "social") {
      if (!socialLinks[c.network] && !/sharer|intent|share/.test(h.url)) socialLinks[c.network] = h.url;
    } else if (c.kind === "directory") directoryHits.push(h);
    else candidates.push({ url: h.url, score: relevanceOfSearchHit(h, entity) });
  }
  if (!officialUrl) {
    const best = candidates.sort((a, b) => b.score - a.score)[0];
    if (best && best.score >= 3) {
      const origin = new URL(best.url).origin;
      officialUrl = origin + "/";
      officialUrlSource = "Recherche web (score de pertinence vérifié)";
    }
  }

  if (!officialUrl) {
    try {
      const wd = await wikidataOfficialWebsite(entity);
      if (wd) {
        officialUrl = wd.url;
        officialUrlSource = `Wikidata ${wd.qid} (P856)`;
      }
    } catch {
      /* ignore */
    }
  }
  if (!officialUrl) {
    try {
      const guess = await guessDomains(entity);
      if (guess) {
        officialUrl = guess.url;
        officialUrlSource = `Domaine vérifié (score anti-homonymes ${guess.score})`;
      }
    } catch {
      /* ignore */
    }
  }
  return { officialUrl, officialUrlSource, socialLinks, directoryHits, snippets };
}
