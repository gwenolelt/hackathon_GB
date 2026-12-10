/**
 * Cercle 5.1 — Brand DNA : combinaison DOM/CSS (theme_color, manifest, variables CSS,
 * styles pondérés des boutons/header) et, si un LLM est configuré, analyse Vision
 * du visuel principal (og:image / logo). Fallback No-Brand Rescue sectoriel.
 */
import type { RawPalette } from "@/schemas/blueprint";
import type { CrawlResult } from "./web-crawler";
import { hexToOklch, isNearlyNeutral, normalizeHex, paletteFromSeed, pickBrandColor, relativeLuminance } from "./wcag-palette";

export interface BrandSignals {
  rawPalette: RawPalette;
  primarySource: string;
  extractedColors: string[];
  fonts: string[];
  aestheticRegister: string;
  isNoBrandRescue: boolean;
  mode: "light" | "dark";
}

const SERIF = /playfair|lora|merriweather|georgia|garamond|baskerville|serif|times|cormorant|libre|fraunces|dm serif|crimson|abril/i;
const DISPLAY = /oswald|bebas|anton|montserrat|poppins|archivo|raleway|league/i;

export function inferRegister(fonts: string[], primary: string | undefined, fallback: string): string {
  const heading = fonts[0] ?? "";
  if (primary) {
    const o = hexToOklch(primary);
    if (SERIF.test(heading) && o.c < 0.12) return "minimal_chic";
    if (SERIF.test(heading)) return "editorial_press";
    if (o.c > 0.17 && DISPLAY.test(heading)) return "sport_dynamic";
    if (o.c > 0.17) return "vibrant_modern";
    if (o.h > 20 && o.h < 80 && o.c > 0.06) return "warm_artisan";
    if (o.h > 230 && o.h < 270 && o.c < 0.14) return "institutional_clean";
  }
  return fallback;
}

export function extractBrandSignals(crawl: CrawlResult | undefined, sectorSeed: string, sectorRegister: string): BrandSignals {
  const candidates: Array<{ color: string; source: string }> = [];
  if (crawl?.ok) {
    if (crawl.manifest?.theme_color && !isNearlyNeutral(crawl.manifest.theme_color)) candidates.push({ color: crawl.manifest.theme_color, source: "manifest.json (theme_color)" });
    if (crawl.themeColor && !isNearlyNeutral(crawl.themeColor)) candidates.push({ color: crawl.themeColor, source: "meta theme-color" });
    const fromVars = pickBrandColor(crawl.cssVarColors);
    if (fromVars) candidates.push({ color: fromVars, source: "variables CSS (--primary…)" });
    const fromCss = pickBrandColor(crawl.cssColors);
    if (fromCss) candidates.push({ color: fromCss, source: "styles CSS pondérés (boutons, header, liens)" });
  }
  const chosen = candidates[0];
  const extracted = [...new Set([...(crawl?.cssVarColors ?? []), ...(crawl?.cssColors ?? [])])].slice(0, 12);

  if (!chosen) {
    return {
      rawPalette: paletteFromSeed(sectorSeed),
      primarySource: "No-Brand Rescue : palette sectorielle harmonieuse",
      extractedColors: extracted,
      fonts: crawl?.fonts ?? [],
      aestheticRegister: sectorRegister,
      isNoBrandRescue: true,
      mode: "light",
    };
  }
  const primary = normalizeHex(chosen.color)!.toUpperCase();
  const base = paletteFromSeed(primary);
  // Secondaire/accent : autres couleurs de marque extraites si suffisamment distinctes en teinte
  const others = extracted
    .map((c) => normalizeHex(c)!.toUpperCase())
    .filter((c) => c !== primary && !isNearlyNeutral(c))
    .filter((c) => Math.abs(hexToOklch(c).h - hexToOklch(primary).h) > 25);
  // Fond sombre ? (site majoritairement sombre)
  const darkBg = (crawl?.manifest?.background_color && relativeLuminance(crawl.manifest.background_color) < 0.05) || false;
  const raw: RawPalette = darkBg
    ? { ...paletteFromSeed(primary, { dark: true }), secondary: others[0] ?? base.secondary, accent: others[1] ?? base.accent }
    : { ...base, secondary: others[0] ?? base.secondary, accent: others[1] ?? base.accent };
  return {
    rawPalette: raw,
    primarySource: chosen.source,
    extractedColors: extracted,
    fonts: crawl?.fonts ?? [],
    aestheticRegister: inferRegister(crawl?.fonts ?? [], primary, sectorRegister),
    isNoBrandRescue: false,
    mode: darkBg ? "dark" : "light",
  };
}

/** Mapping registre esthétique → registre GoodBarber (myapp_propose). */
export function toGbRegister(aesthetic: string, fallback: string): string {
  const map: Record<string, string> = {
    minimal_chic: "elegant",
    warm_artisan: "handcrafted",
    institutional_clean: "institutional",
    vibrant_modern: "playful",
    editorial_press: "editorial",
    sport_dynamic: "expressive",
  };
  return map[aesthetic] ?? fallback;
}

/** Polices GoodBarber : on garde la police du site si elle est une Google Font connue, sinon celle du profil. */
const GOOGLE_FONTS = /^(Inter|Roboto|Open Sans|Lato|Montserrat|Poppins|Raleway|Nunito|Playfair Display|Lora|Merriweather|Oswald|Source Sans 3|Source Sans Pro|Work Sans|DM Sans|DM Serif Display|Fraunces|Cormorant Garamond|Libre Baskerville|Bebas Neue|Abril Fatface|Plus Jakarta Sans|Manrope|Rubik|Karla|Mulish|Quicksand|PT Sans|PT Serif|Noto Sans|Noto Serif|Barlow|Josefin Sans|Archivo|Outfit|Urbanist|Figtree|Space Grotesk|Libre Franklin|Crimson Text|EB Garamond|Cabin|Hind|Titillium Web|Ubuntu|Fira Sans|Arimo|Heebo|Kanit|Prompt|Sora|Lexend|Jost|Syne|Marcellus|Cinzel|Pacifico|Caveat|Dancing Script|Comfortaa)$/i;

export function chooseFonts(detected: string[], profileHeading: string, profileBody: string): { heading: string; body: string; fromSite: boolean } {
  const known = detected.map((f) => f.replace(/["']/g, "").trim()).filter((f) => GOOGLE_FONTS.test(f));
  if (known.length >= 2) return { heading: known[0], body: known[1], fromSite: true };
  if (known.length === 1) return { heading: known[0], body: SERIF.test(known[0]) ? profileBody : known[0], fromSite: true };
  return { heading: profileHeading.split(",")[0].trim(), body: profileBody, fromSite: false };
}
