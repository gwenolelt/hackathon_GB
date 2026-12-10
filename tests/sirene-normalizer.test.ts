import { describe, expect, it } from "vitest";
import { normalizeSireneResult, type RawSireneResponse } from "@/lib/public-db/sirene";
import { normalizeCommune, type RawCommune } from "@/lib/public-db/geo";
import { normalizeServicePublic, type RawServicePublicRecord } from "@/lib/public-db/service-public";
import goodbarber from "./fixtures/sirene-goodbarber.json";
import croixRouge from "./fixtures/sirene-croix-rouge.json";
import ajaccio from "./fixtures/sirene-ajaccio-collectivite.json";
import geoAjaccio from "./fixtures/geo-ajaccio.json";
import spAjaccio from "./fixtures/service-public-ajaccio.json";

describe("Normalisation SIRENE", () => {
  it("entreprise : SIREN, NAF, ville, coordonnées", () => {
    const e = normalizeSireneResult((goodbarber as unknown as RawSireneResponse).results[0], "enterprise");
    expect(e.siren).toBe("438864894");
    expect(e.kind).toBe("enterprise");
    expect(e.city?.toLowerCase()).toContain("ajaccio");
    expect(e.nafCode).toBe("62.01Z");
    expect(e.nafLabel).toBeTruthy();
    expect(e.coordinates?.lat).toBeCloseTo(41.93, 1);
    expect(e.rawSource).toBe("sirene");
  });

  it("association : RNA, multi-établissements, labels officiels", () => {
    const e = normalizeSireneResult((croixRouge as unknown as RawSireneResponse).results[0], "association");
    expect(e.rna).toBe("W751004076");
    expect(e.openEstablishmentsCount).toBeGreaterThan(1000);
    expect(e.officialLabels.length).toBeGreaterThan(0);
    // dédoublonnage Qualiopi / Organisme de formation
    expect(new Set(e.officialLabels).size).toBe(e.officialLabels.length);
  });

  it("collectivité : INSEE, niveau, élus triés (maire en premier)", () => {
    const e = normalizeSireneResult((ajaccio as unknown as RawSireneResponse).results[0], "public_body");
    expect(e.kind).toBe("public_body");
    expect(e.inseeCode).toBe("2A004");
    expect(e.collectivityLevel).toBeTruthy();
    expect(e.electedOfficials?.[0]?.role.toLowerCase()).toContain("maire");
  });
});

describe("API Géo & Service-Public", () => {
  it("commune → organisme public avec population", () => {
    const e = normalizeCommune((geoAjaccio as unknown as RawCommune[])[0]);
    expect(e.displayName).toBe("Commune d'Ajaccio");
    expect(e.population).toBeGreaterThan(50000);
    expect(e.coordinates).toBeDefined();
  });

  it("mairie : site, téléphone et horaires officiels", () => {
    const rec = (spAjaccio as unknown as { results: RawServicePublicRecord[] }).results[0];
    const info = normalizeServicePublic(rec);
    expect(info.website).toMatch(/^https:\/\//);
    expect(info.phone).toBeTruthy();
    expect(info.openingHours.length).toBeGreaterThan(0);
  });
});

describe("Libellé de commune (élision)", async () => {
  const { communeLabel } = await import("@/lib/public-db/geo");
  it("gère d', du, des, de", () => {
    expect(communeLabel("Ajaccio")).toBe("Commune d'Ajaccio");
    expect(communeLabel("Le Havre")).toBe("Commune du Havre");
    expect(communeLabel("Les Abymes")).toBe("Commune des Abymes");
    expect(communeLabel("Bastia")).toBe("Commune de Bastia");
  });
});

describe("OpenStreetMap", async () => {
  const { formatOsmOpeningHours } = await import("@/lib/discovery/local-context");
  it("traduit les horaires OSM sans les réinterpréter", () => {
    expect(formatOsmOpeningHours("Mo-Fr 07:00-19:30; Sa 07:00-13:00; Su off")).toEqual(["Lun–Ven 07:00–19:30", "Sam 07:00–13:00", "Dim fermé"]);
    expect(formatOsmOpeningHours(undefined)).toEqual([]);
  });
});
