import type { EntityCandidate, EntityKind } from "@/schemas/entity";
import { foldText } from "@/lib/http";
import { searchSirene } from "./sirene";
import { searchCommunes, normalizeCommune } from "./geo";
import { fetchMairie } from "./service-public";

/**
 * Auto-complétion unifiée par profil (docs/02 §1).
 * Organisme public = double appel parallèle (collectivités SIRENE + geo.api) + établissements publics (section O),
 * fusion par code INSEE pour obtenir collectivité + population + élus.
 */
export async function searchEntities(kind: EntityKind, query: string, location?: string): Promise<EntityCandidate[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  if (kind === "enterprise" || kind === "association") {
    return searchSirene({ kind, query: q, location });
  }

  if (kind === "public_body") {
    const [collectivites, communes, etablissements] = await Promise.allSettled([
      searchSirene({ kind, query: q, location, perPage: 6, extraParams: { est_collectivite_territoriale: "true" } }),
      searchCommunes(q, 5),
      searchSirene({ kind, query: q, location, perPage: 5, extraParams: { section_activite_principale: "O", etat_administratif: "A" } }),
    ]);
    const byKey = new Map<string, EntityCandidate>();
    // Anti-bruit : la recherche plein texte SIRENE remonte parfois des homonymes lointains (élus, dirigeants…).
    // On ne garde que les fiches dont le nom, la dénomination, la ville ou le CP contiennent un terme de la requête.
    const terms = foldText(q).split(" ").filter((t) => t.length >= 3 || /^\d+$/.test(t));
    const matches = (c: EntityCandidate) => {
      if (!terms.length) return true;
      const hay = foldText([c.displayName, c.legalName, c.city, c.postalCode, c.siren, c.rna].filter(Boolean).join(" "));
      return terms.some((t) => hay.includes(t));
    };
    const coll = (collectivites.status === "fulfilled" ? collectivites.value : []).filter(matches);
    const geo = communes.status === "fulfilled" ? communes.value : [];
    const etab = (etablissements.status === "fulfilled" ? etablissements.value : []).filter(matches);

    // 1) Communes geo.api (population, centre) en priorité d'affichage
    for (const c of geo) byKey.set(`insee:${c.code}`, normalizeCommune(c));
    // 2) Fusion avec la collectivité SIRENE (SIREN, élus, adresse de la mairie)
    for (const c of coll) {
      // Fusion uniquement pour la collectivité « Commune » elle-même (pas un EPCI/syndicat qui siège dans la commune)
      const isCommune = /commune/i.test(c.collectivityLevel ?? "") || c.legalNature === "7210";
      const key = isCommune && c.inseeCode ? `insee:${c.inseeCode}` : c.id;
      const existing = byKey.get(key);
      if (existing) {
        byKey.set(key, {
          ...c,
          ...existing,
          displayName: existing.displayName,
          siren: c.siren,
          siret: c.siret,
          address: c.address ?? existing.address,
          electedOfficials: c.electedOfficials,
          officialLabels: Array.from(new Set([...existing.officialLabels, ...c.officialLabels])),
          rawSource: "sirene",
        });
      } else {
        byKey.set(key, c);
      }
    }
    // 3) Autres établissements publics (offices de tourisme, EPCI…)
    for (const e of etab) {
      const key = e.inseeCode && e.collectivityLevel ? `insee:${e.inseeCode}` : e.id;
      if (!byKey.has(key) && ![...byKey.values()].some((v) => v.siren && v.siren === e.siren)) byKey.set(e.id, e);
    }
    return [...byKey.values()].slice(0, 10);
  }

  return [];
}

/**
 * Enrichissement à la sélection (M1) : pour une commune, URL officielle, téléphone,
 * email, horaires (Service Public) et population (geo.api).
 */
export async function enrichCandidate(candidate: EntityCandidate): Promise<EntityCandidate> {
  if (candidate.kind !== "public_body" || !candidate.inseeCode || !candidate.collectivityLevel) return candidate;
  try {
    const mairie = await fetchMairie(candidate.inseeCode);
    if (!mairie) return candidate;
    return {
      ...candidate,
      officialWebsite: mairie.website ?? candidate.officialWebsite,
      officialPhone: mairie.phone,
      officialEmail: mairie.emails[0],
      officialOpeningHours: mairie.openingHours,
      address: mairie.address ?? candidate.address,
      coordinates: candidate.coordinates ?? mairie.coordinates,
      rawSource: candidate.rawSource === "geo_api" ? "service_public" : candidate.rawSource,
    };
  } catch {
    return candidate;
  }
}
