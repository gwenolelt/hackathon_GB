import { describe, expect, it } from "vitest";
import { buildAccessiblePalette, contrastRatio, healContrast, hexToOklch, normalizeHex, paletteFromSeed } from "@/lib/discovery/wcag-palette";

describe("WCAG palette", () => {
  it("calcule les ratios de référence", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBe(21);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBe(1);
    // Cerulean GoodBarber sur blanc ≈ 3:1 → interdit pour du texte courant
    expect(contrastRatio("#15A0DA", "#FFFFFF")).toBeLessThan(4.5);
  });

  it("normalise les couleurs CSS", () => {
    expect(normalizeHex("#abc")?.toUpperCase()).toBe("#AABBCC");
    expect(normalizeHex("rgb(255, 0, 0)")?.toUpperCase()).toBe("#FF0000");
    expect(normalizeHex("pas une couleur")).toBeUndefined();
  });

  it("auto-corrige #FFFF00 sur blanc à ≥ 4.5:1 en conservant la teinte", () => {
    const healed = healContrast("#FFFF00", "#FFFFFF", 4.5);
    expect(healed.changed).toBe(true);
    expect(contrastRatio(healed.color, "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    const before = hexToOklch("#FFFF00").h;
    const after = hexToOklch(healed.color).h;
    expect(Math.abs(before - after)).toBeLessThan(12);
  });

  it("produit une palette complète conforme AA, en clair comme en sombre", () => {
    for (const mode of ["light", "dark"] as const) {
      const p = buildAccessiblePalette(paletteFromSeed("#FFD400", { dark: mode === "dark" }), mode);
      expect(p.contrastRatios.textOnBackground).toBeGreaterThanOrEqual(4.5);
      expect(p.contrastRatios.textOnSurface).toBeGreaterThanOrEqual(4.5);
      expect(p.contrastRatios.textOnPrimary).toBeGreaterThanOrEqual(4.5);
      expect(p.contrastRatios.primaryOnBackground).toBeGreaterThanOrEqual(3);
      expect(p.contrastRatios.textSecondaryOnBackground).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("Curation des médias", async () => {
  const { imageKey, isParasite } = await import("@/lib/discovery/asset-curator");
  it("reconnaît les variantes d'une même image", () => {
    expect(imageKey("https://x.fr/wp-content/uploads/2024/05/plage-1024x683.jpg")).toBe(imageKey("https://x.fr/wp-content/uploads/2024/05/plage-scaled.jpg?v=2"));
  });
  it("écarte les parasites (cookies, paiement, pictos)", () => {
    expect(isParasite("https://x.fr/img/cookie-banner.png")).toBe(true);
    expect(isParasite("https://x.fr/img/visa.png")).toBe(true);
    expect(isParasite("https://x.fr/uploads/plage.jpg")).toBe(false);
  });
});
