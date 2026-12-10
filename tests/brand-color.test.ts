import { describe, expect, it } from "vitest";
import { chooseBrandColor, dominantColorsFromPixels, isPlatformDefault } from "@/lib/discovery/brand-color";
import { extractCssColors } from "@/lib/discovery/web-crawler";

describe("couleur de marque", () => {
  it("le rouge du logo et des CSS l'emporte sur le bleu par défaut de WordPress (cas Corsica Linea)", () => {
    const c = chooseBrandColor({
      logoColors: ["#E4000B"],
      cssVarColors: ["#3858e9", "#007aff", "#2e49d9"],
      cssScores: [
        { color: "#e3000b", score: 79 },
        { color: "#3858e9", score: 30 },
        { color: "#ffffff", score: 22 },
      ],
    });
    expect(c?.color.toUpperCase()).toBe("#E4000B");
    expect(c?.source).toMatch(/logo/);
  });
  it("ignore les couleurs de plateforme et neutres, et renvoie undefined s'il ne reste rien", () => {
    expect(isPlatformDefault("#3858E9")).toBe(true);
    expect(chooseBrandColor({ logoColors: [], cssVarColors: ["#3858e9"], cssScores: [{ color: "#ffffff", score: 9 }, { color: "#007bff", score: 5 }] })).toBeUndefined();
  });
  it("garde un jaune clair en accent quand une couleur foncée de marque existe", () => {
    const c = chooseBrandColor({ logoColors: ["#F0DD01"], cssVarColors: [], cssScores: [{ color: "#252b6a", score: 650 }, { color: "#ffed00", score: 250 }] });
    expect(c?.color.toUpperCase()).toBe("#252B6A");
    expect(c?.alternatives.length).toBeGreaterThan(0);
  });
  it("extrait la teinte dominante d'un bitmap en ignorant fond transparent, blanc et gris", () => {
    const px: number[] = [];
    for (let i = 0; i < 60; i++) px.push(228, 0, 11, 255); // rouge
    for (let i = 0; i < 200; i++) px.push(255, 255, 255, 255); // blanc
    for (let i = 0; i < 200; i++) px.push(10, 10, 10, 0); // transparent
    expect(dominantColorsFromPixels(Uint8Array.from(px), 4)[0]).toBe("#E4000B");
  });
  it("ignore les règles CSS de plugins et presets d'éditeur", () => {
    const css = `.has-vivid-red-color{color:#cf2e2e}.cky-btn{background:#1863dc}.site-header{background:#e3000b}.btn-primary{background:#e3000b}`;
    const r = extractCssColors(css);
    expect(r.colors[0]).toBe("#e3000b");
    expect(r.colors).not.toContain("#1863dc");
    expect(r.colors).not.toContain("#cf2e2e");
  });
});
