import type { EntityCandidate, EntityKind } from "@/schemas/entity";
import { fetchJson, TtlCache, titleCase } from "@/lib/http";
import { nafLabel } from "./naf-labels";

/**
 * API Recherche d'Entreprises (DINUM / Etalab) — SIRENE + RNE + RNA + Collectivités.
 * 100 % gratuite, sans clé. Docs : docs/02 §1.
 */
const BASE = "https://recherche-entreprises.api.gouv.fr/search";

/* ---------------- Types bruts (sous-ensemble utile) ---------------- */
interface RawElu {
  nom?: string;
  prenoms?: string;
  fonction?: string | null;
}
interface RawEtablissement {
  siret?: string;
  adresse?: string;
  code_postal?: string;
  libelle_commune?: string;
  latitude?: string | null;
  longitude?: string | null;
  liste_enseignes?: string[] | null;
  nom_commercial?: string | null;
  etat_administratif?: string;
  est_siege?: boolean;
  departement?: string;
  region?: string;
  commune?: string;
}
export interface RawSireneResult {
  siren: string;
  nom_complet?: string;
  nom_raison_sociale?: string | null;
  sigle?: string | null;
  nombre_etablissements_ouverts?: number;
  activite_principale?: string | null;
  section_activite_principale?: string | null;
  nature_juridique?: string | null;
  etat_administratif?: string;
  date_creation?: string | null;
  siege?: RawEtablissement;
  matching_etablissements?: RawEtablissement[];
  complements?: Record<string, unknown> & {
    identifiant_association?: string | null;
    collectivite_territoriale?: { code_insee?: string; niveau?: string; elus?: RawElu[] } | null;
  };
}
export interface RawSireneResponse {
  results: RawSireneResult[];
  total_results?: number;
}

/* ---------------- Normalisation (pure, testée) ---------------- */
const LABEL_FLAGS: Array<[string, string]> = [
  ["est_bio", "Bio"],
  ["est_rge", "RGE"],
  ["est_qualiopi", "Qualiopi"],
  ["est_patrimoine_vivant", "Entreprise du Patrimoine Vivant"],
  ["est_ess", "ESS"],
  ["est_societe_mission", "Société à mission"],
  ["est_entrepreneur_spectacle", "Entrepreneur de spectacles"],
  ["est_alim_confiance", "Alim'Confiance"],
  ["est_organisme_formation", "Organisme de formation"],
  ["est_siae", "Insertion (SIAE)"],
];

export function extractOfficialLabels(complements: RawSireneResult["complements"]): string[] {
  if (!complements) return [];
  const labels = LABEL_FLAGS.filter(([key]) => complements[key] === true).map(([, label]) => label);
  // Qualiopi implique Organisme de formation : on évite le doublon visuel.
  return labels.includes("Qualiopi") ? labels.filter((l) => l !== "Organisme de formation") : labels;
}

function cleanName(name?: string | null): string | undefined {
  if (!name) return undefined;
  const trimmed = name.replace(/\s+/g, " ").trim();
  return trimmed ? titleCase(trimmed) : undefined;
}

function toNumber(v?: string | null): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export function normalizeElus(elus?: RawElu[]): Array<{ name: string; role: string }> {
  if (!elus) return [];
  const rank = (role: string) => {
    if (/^maire$/i.test(role)) return 0;
    const m = role.match(/^(\d+)/);
    if (/adjoint/i.test(role)) return 1 + (m ? Number(m[1]) / 100 : 0.99);
    return 3;
  };
  return elus
    .filter((e) => e.nom)
    .map((e) => ({
      name: `${titleCase(e.prenoms ?? "")} ${(e.nom ?? "").toUpperCase()}`.trim(),
      role: e.fonction ? e.fonction.charAt(0).toUpperCase() + e.fonction.slice(1) : "Conseiller(ère) municipal(e)",
    }))
    .sort((a, b) => rank(a.role) - rank(b.role));
}

export function normalizeSireneResult(r: RawSireneResult, kind: EntityKind): EntityCandidate {
  const siege = r.siege ?? {};
  // Enseignes génériques (« Mairie », « Siège »…) : on garde la dénomination légale, plus discriminante
  const GENERIC = /^(mairie|hotel de ville|hôtel de ville|siege|siège|siege social|siège social|administration|bureau|accueil|direction|direction g[ée]n[ée]rale|services? centraux|si[èe]ge administratif)$/i;
  const enseigne = [...(siege.liste_enseignes ?? []), siege.nom_commercial].find((x): x is string => Boolean(x) && !GENERIC.test(String(x).trim()));
  const legalName = cleanName(r.nom_raison_sociale ?? r.nom_complet);
  const displayName = cleanName(enseigne) ?? cleanName(r.nom_complet) ?? r.siren;
  const collectivite = r.complements?.collectivite_territoriale ?? undefined;
  const lat = toNumber(siege.latitude);
  const lng = toNumber(siege.longitude);
  const rna = r.complements?.identifiant_association ?? undefined;
  const isPublic = kind === "public_body" || Boolean(collectivite) || r.section_activite_principale === "O";
  return {
    id: collectivite?.code_insee ? `insee:${collectivite.code_insee}` : `siren:${r.siren}`,
    kind: isPublic && kind !== "association" ? "public_body" : kind,
    displayName,
    legalName: legalName !== displayName ? legalName : undefined,
    city: cleanName(siege.libelle_commune),
    postalCode: siege.code_postal ?? undefined,
    department: siege.departement ?? undefined,
    region: siege.region ?? undefined,
    nafCode: r.activite_principale ?? undefined,
    nafLabel: nafLabel(r.activite_principale),
    nafSection: r.section_activite_principale ?? undefined,
    legalNature: r.nature_juridique ?? undefined,
    siren: r.siren,
    siret: siege.siret ?? undefined,
    rna: rna ?? undefined,
    inseeCode: collectivite?.code_insee ?? siege.commune ?? undefined,
    activeStatus: r.etat_administratif === "A" ? "active" : r.etat_administratif === "C" ? "closed" : "unknown",
    openEstablishmentsCount: r.nombre_etablissements_ouverts ?? 1,
    address: siege.adresse ?? undefined,
    coordinates: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    officialLabels: [
      ...(collectivite?.niveau ? [collectivite.niveau] : []),
      ...extractOfficialLabels(r.complements),
    ],
    electedOfficials: collectivite ? normalizeElus(collectivite.elus) : undefined,
    collectivityLevel: collectivite?.niveau ?? undefined,
    creationDate: r.date_creation ?? undefined,
    rawSource: "sirene",
  };
}

/** Score de pertinence pour remonter les correspondances exactes (nom / enseigne). */
export function relevanceScore(c: EntityCandidate, query: string): number {
  const q = query.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").trim();
  const name = c.displayName.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const legal = (c.legalName ?? "").toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
  let score = 0;
  if (name === q || legal === q) score += 100;
  else if (name.startsWith(q) || legal.startsWith(q)) score += 50;
  else if (name.includes(q) || legal.includes(q)) score += 20;
  if (c.siren === q.replace(/\s/g, "")) score += 200;
  if (c.activeStatus === "active") score += 5;
  // Notoriété : un réseau national (des centaines d'établissements) passe devant une homonyme locale
  score += Math.log10(Math.max(1, c.openEstablishmentsCount)) * 12;
  if (c.rna && c.kind === "association") score += 3;
  return score;
}

/* ---------------- Requêtes par profil ---------------- */
const cache = new TtlCache<EntityCandidate[]>(5 * 60_000);

export interface SireneSearchOptions {
  kind: EntityKind;
  query: string;
  location?: string;
  perPage?: number;
  extraParams?: Record<string, string>;
}

export async function searchSirene({ kind, query, location, perPage = 8, extraParams = {} }: SireneSearchOptions): Promise<EntityCandidate[]> {
  const params = new URLSearchParams({ q: query, per_page: String(perPage), ...extraParams });
  if (kind === "enterprise") {
    params.set("etat_administratif", "A");
    params.set("est_association", "false");
    params.set("est_collectivite_territoriale", "false");
  } else if (kind === "association") {
    params.set("etat_administratif", "A");
    params.set("est_association", "true");
  }
  if (location) {
    if (/^\d{5}$/.test(location.trim())) params.set("code_postal", location.trim());
    else params.set("q", `${query} ${location}`);
  }
  const url = `${BASE}?${params.toString()}`;
  const cached = cache.get(url);
  if (cached) return cached;
  const data = await fetchJson<RawSireneResponse>(url, { timeoutMs: 6000 });
  let results = (data.results ?? []).map((r) => normalizeSireneResult(r, kind));
  if (kind === "enterprise" && !/mairie|commune|administration|office/i.test(query)) {
    results = results.filter((r) => r.nafSection !== "O");
  }
  results.sort((a, b) => relevanceScore(b, query) - relevanceScore(a, query));
  cache.set(url, results);
  return results;
}

/** Fiche complète + établissements (Cercle 1, multi-établissements). */
/**
 * Établissements ouverts d'un réseau. L'API ne renvoie `matching_etablissements` que pour une requête textuelle :
 * on interroge donc par le nom (± localisation) puis on ne garde que l'unité légale au SIREN attendu.
 */
export async function fetchEstablishments(siren: string, name?: string, location?: string): Promise<Array<{ name: string; address: string; lat?: number; lng?: number; siret?: string }>> {
  const q = [name ?? siren, location].filter(Boolean).join(" ");
  const url = `${BASE}?q=${encodeURIComponent(q)}&per_page=10&limite_matching_etablissements=30`;
  const data = await fetchJson<RawSireneResponse>(url, { timeoutMs: 6000 });
  const r = data.results?.find((x) => x.siren === siren);
  if (!r) return [];
  const list = (r.matching_etablissements ?? []).filter((e) => e.etat_administratif !== "F");
  return list.map((e) => ({
    name: cleanName(e.liste_enseignes?.[0] ?? e.nom_commercial ?? r.nom_complet) ?? r.siren,
    address: e.adresse ?? "",
    lat: toNumber(e.latitude),
    lng: toNumber(e.longitude),
    siret: e.siret,
  }));
}
