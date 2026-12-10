import type { EntityCandidate } from "@/schemas/entity";
import { fetchJson, TtlCache } from "@/lib/http";

/** geo.api.gouv.fr — communes (population, code INSEE, centre GPS). Gratuit, sans clé. */
export interface RawCommune {
  nom: string;
  code: string;
  codesPostaux?: string[];
  population?: number;
  centre?: { type: string; coordinates: [number, number] };
  departement?: { code: string; nom: string };
  region?: { code: string; nom: string };
}

/** « Commune d'Ajaccio », « Commune du Havre », « Commune des Abymes », « Commune de Bastia ». */
export function communeLabel(nom: string): string {
  if (/^Le\s/i.test(nom)) return `Commune du ${nom.slice(3)}`;
  if (/^Les\s/i.test(nom)) return `Commune des ${nom.slice(4)}`;
  if (/^[aeiouyhàâäéèêëîïôöûü]/i.test(nom)) return `Commune d'${nom}`;
  return `Commune de ${nom}`;
}

export function normalizeCommune(c: RawCommune): EntityCandidate {
  const [lng, lat] = c.centre?.coordinates ?? [];
  return {
    id: `insee:${c.code}`,
    kind: "public_body",
    displayName: communeLabel(c.nom),
    legalName: undefined,
    city: c.nom,
    postalCode: c.codesPostaux?.[0],
    department: c.departement?.nom,
    region: c.region?.nom,
    nafCode: "84.11Z",
    nafLabel: "Administration publique générale",
    nafSection: "O",
    inseeCode: c.code,
    population: c.population,
    activeStatus: "active",
    openEstablishmentsCount: 1,
    coordinates: lat !== undefined && lng !== undefined ? { lat, lng } : undefined,
    officialLabels: ["Commune"],
    collectivityLevel: "Commune",
    rawSource: "geo_api",
  };
}

const cache = new TtlCache<RawCommune[]>(5 * 60_000);

export async function searchCommunes(query: string, limit = 5): Promise<RawCommune[]> {
  const isPostal = /^\d{5}$/.test(query.trim());
  const params = new URLSearchParams({
    fields: "nom,code,codesPostaux,population,centre,departement,region",
    limit: String(limit),
    boost: "population",
  });
  params.set(isPostal ? "codePostal" : "nom", query.trim());
  const url = `https://geo.api.gouv.fr/communes?${params}`;
  const hit = cache.get(url);
  if (hit) return hit;
  const data = await fetchJson<RawCommune[]>(url, { timeoutMs: 5000 });
  cache.set(url, data);
  return data;
}

export async function getCommune(inseeCode: string): Promise<RawCommune | undefined> {
  try {
    return await fetchJson<RawCommune>(
      `https://geo.api.gouv.fr/communes/${encodeURIComponent(inseeCode)}?fields=nom,code,codesPostaux,population,centre,departement,region`,
      { timeoutMs: 5000 },
    );
  } catch {
    return undefined;
  }
}
