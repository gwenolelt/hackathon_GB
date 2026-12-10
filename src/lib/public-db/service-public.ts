import { fetchJson } from "@/lib/http";

/**
 * Annuaire de l'administration (api-lannuaire.service-public.fr) — données 100 % officielles :
 * site internet, téléphone, email, horaires structurés, adresse + GPS. Gratuit, sans clé.
 */
const BASE = "https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records";

export interface RawServicePublicRecord {
  nom?: string;
  site_internet?: string | null;
  telephone?: string | null;
  adresse_courriel?: string | null;
  plage_ouverture?: string | null;
  adresse?: string | null;
  url_service_public?: string | null;
  code_insee_commune?: string | null;
  reseau_social?: string | null;
}

export interface ServicePublicInfo {
  name: string;
  website?: string;
  phone?: string;
  emails: string[];
  openingHours: string[];
  address?: string;
  coordinates?: { lat: number; lng: number };
  sourceUrl?: string;
  socialLinks: Record<string, string>;
}

function parseJsonArray<T>(raw?: string | null): T[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

const hhmm = (s?: string) => (s ? s.slice(0, 5).replace(":", "h") : "");

export function formatOpeningHours(raw?: string | null): string[] {
  const slots = parseJsonArray<{
    nom_jour_debut?: string;
    nom_jour_fin?: string;
    valeur_heure_debut_1?: string;
    valeur_heure_fin_1?: string;
    valeur_heure_debut_2?: string;
    valeur_heure_fin_2?: string;
    commentaire?: string;
  }>(raw);
  return slots.map((s) => {
    const days = s.nom_jour_fin && s.nom_jour_fin !== s.nom_jour_debut ? `${s.nom_jour_debut} – ${s.nom_jour_fin}` : (s.nom_jour_debut ?? "");
    const first = s.valeur_heure_debut_1 ? `${hhmm(s.valeur_heure_debut_1)}–${hhmm(s.valeur_heure_fin_1)}` : "";
    const second = s.valeur_heure_debut_2 ? ` / ${hhmm(s.valeur_heure_debut_2)}–${hhmm(s.valeur_heure_fin_2)}` : "";
    const comment = s.commentaire ? ` (${s.commentaire})` : "";
    return `${days} : ${first}${second}${comment}`.trim();
  });
}

export function normalizeServicePublic(r: RawServicePublicRecord): ServicePublicInfo {
  const site = parseJsonArray<{ valeur?: string }>(r.site_internet)[0]?.valeur;
  const phone = parseJsonArray<{ valeur?: string }>(r.telephone)[0]?.valeur;
  const addr = parseJsonArray<{
    numero_voie?: string;
    complement1?: string;
    service_distribution?: string;
    code_postal?: string;
    nom_commune?: string;
    latitude?: string;
    longitude?: string;
  }>(r.adresse)[0];
  const lat = addr?.latitude ? Number(addr.latitude) : NaN;
  const lng = addr?.longitude ? Number(addr.longitude) : NaN;
  const socials: Record<string, string> = {};
  for (const s of parseJsonArray<{ valeur?: string; custom_dico2?: string }>(r.reseau_social)) {
    const v = s.valeur ?? "";
    const network = /facebook/i.test(v) ? "facebook" : /instagram/i.test(v) ? "instagram" : /twitter|x\.com/i.test(v) ? "x" : /youtube/i.test(v) ? "youtube" : /linkedin/i.test(v) ? "linkedin" : undefined;
    if (network && v.startsWith("http")) socials[network] = v;
  }
  return {
    name: r.nom ?? "",
    website: site || undefined,
    phone: phone || undefined,
    emails: (r.adresse_courriel ?? "").split(/[;,]/).map((e) => e.trim()).filter(Boolean),
    openingHours: formatOpeningHours(r.plage_ouverture),
    address: addr ? [addr.numero_voie, addr.complement1, addr.code_postal, addr.nom_commune].filter(Boolean).join(" ").replace(/\s+/g, " ") : undefined,
    coordinates: Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : undefined,
    sourceUrl: r.url_service_public ?? undefined,
    socialLinks: socials,
  };
}

export async function fetchMairie(inseeCode: string): Promise<ServicePublicInfo | undefined> {
  const params = new URLSearchParams({
    where: `code_insee_commune="${inseeCode}" AND pivot LIKE "mairie"`,
    limit: "3",
  });
  const data = await fetchJson<{ results?: RawServicePublicRecord[] }>(`${BASE}?${params}`, { timeoutMs: 6000 });
  // Préférer la mairie principale (pas une mairie annexe / déléguée)
  const records = data.results ?? [];
  const main = records.find((r) => !/annexe|déléguée|deleguee/i.test(r.nom ?? "")) ?? records[0];
  return main ? normalizeServicePublic(main) : undefined;
}

export async function searchAdministrationByName(name: string): Promise<ServicePublicInfo | undefined> {
  const params = new URLSearchParams({ where: `search(nom, "${name.replace(/"/g, "")}")`, limit: "1" });
  try {
    const data = await fetchJson<{ results?: RawServicePublicRecord[] }>(`${BASE}?${params}`, { timeoutMs: 5000 });
    const r = data.results?.[0];
    return r ? normalizeServicePublic(r) : undefined;
  } catch {
    return undefined;
  }
}
