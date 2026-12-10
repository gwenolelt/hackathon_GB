import { describe, expect, it } from "vitest";
import { restoreSpelling, shortAppName } from "@/lib/synthesis/blueprint-generator";
import { searchableName } from "@/lib/discovery/web-search";

describe("Nom de l'app", () => {
  it("retire formes juridiques et sigles, limite à 30 caractères", () => {
    expect(shortAppName("BOULANGERIE DU FINO SARL")).toBe("Boulangerie du Fino");
    expect(shortAppName("Croix Rouge Francaise (CRF)")).toBe("Croix Rouge Francaise");
    expect(shortAppName("Communaute d Agglomeration du Pays Ajaccien").length).toBeLessThanOrEqual(30);
  });
  it("restaure la graphie (accents, tirets) trouvée dans les sources", () => {
    expect(restoreSpelling("Croix Rouge Francaise", ["La Croix-Rouge française agit pour protéger…"])).toBe("Croix-Rouge française");
    expect(restoreSpelling("Ajaccio", ["Ajaccio est une commune française"])).toBe("Ajaccio");
    expect(restoreSpelling("Boulangerie du Fino", ["Aucun rapport"])).toBe("Boulangerie du Fino");
  });
  it("nom cherchable pour les API ouvertes", () => {
    expect(searchableName({ kind: "association", displayName: "Croix Rouge Francaise (CRF)" })).toBe("Croix Rouge Francaise");
    expect(searchableName({ kind: "public_body", displayName: "Commune d'Ajaccio", city: "Ajaccio" })).toBe("Ajaccio");
    expect(searchableName({ kind: "public_body", displayName: "Collectivite de Corse", city: "Ajaccio" })).toBe("Collectivite de Corse");
  });
});
