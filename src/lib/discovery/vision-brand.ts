/**
 * Cercle 5.1 — Brand DNA : combinaison DOM/CSS (theme_color, manifest, variables CSS,
 * styles pondérés des boutons/header) et, si un LLM est configuré, analyse Vision
 * du visuel principal (og:image / logo). Fallback No-Brand Rescue sectoriel.
 */
import type { RawPalette } from "@/schemas/blueprint";
import type { CrawlResult } from "./web-crawler";
import { hexToOklch, isNearlyNeutral, normalizeHex, paletteFromSeed, relativeLuminance } from "./wcag-palette";
import { chooseBrandColor, isPlatformDefault } from "./brand-color";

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

export function extractBrandSignals(crawl: CrawlResult | undefined, sectorSeed: string, sectorRegister: string, opts: { logoColors?: string[] } = {}): BrandSignals {
  const pick = crawl?.ok || opts.logoColors?.length
    ? chooseBrandColor({
        logoColors: opts.logoColors ?? [],
        themeColor: crawl?.themeColor,
        manifestColor: crawl?.manifest?.theme_color,
        cssVarColors: crawl?.cssVarColors ?? [],
        cssScores: crawl?.cssColorScores ?? (crawl?.cssColors ?? []).map((color, i) => ({ color, score: 24 - i })),
      })
    : undefined;
  const candidates: Array<{ color: string; source: string }> = pick ? [{ color: pick.color, source: pick.source }] : [];
  const chosen = candidates[0];
  const extracted = [...new Set([...(pick ? [pick.color, ...pick.alternatives] : []), ...(crawl?.cssColors ?? [])])].slice(0, 12);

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
    .filter((c) => c !== primary && !isNearlyNeutral(c) && !isPlatformDefault(c))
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

/** Polices GoodBarber : on garde la police du site (Google Font directe ou équivalent typographique le plus proche). */
const GOOGLE_FONTS = /^(Inter|Roboto|Open Sans|Lato|Montserrat|Poppins|Raleway|Nunito|Playfair Display|Lora|Merriweather|Oswald|Source Sans 3|Source Sans Pro|Work Sans|DM Sans|DM Serif Display|Fraunces|Cormorant Garamond|Cormorant|Libre Baskerville|Bebas Neue|Abril Fatface|Plus Jakarta Sans|Manrope|Rubik|Karla|Mulish|Quicksand|PT Sans|PT Serif|Noto Sans|Noto Serif|Barlow|Josefin Sans|Archivo|Outfit|Urbanist|Figtree|Space Grotesk|Libre Franklin|Crimson Text|EB Garamond|Cabin|Hind|Titillium Web|Ubuntu|Fira Sans|Arimo|Heebo|Kanit|Prompt|Sora|Lexend|Lexend Deca|Jost|Syne|Marcellus|Cinzel|Pacifico|Caveat|Dancing Script|Comfortaa|Spectral|Bitter|IBM Plex Sans|IBM Plex Serif|Bricolage Grotesque|Instrument Sans|Instrument Serif|Geist|Albert Sans|Onest|Red Hat Display|Exo 2|Chakra Petch|Vollkorn|Atkinson Hyperlegible|Public Sans|Readex Pro|Be Vietnam Pro|Commissioner|Epilogue)$/i;

const IGNORED_DETECTED_FONTS = /icon|awesome|material|glyph|symbol|emoji|noto\s+sans\s+(?:jp|kr|sc|tc|hk)/i;

const PROPRIETARY_FONT_EQUIVALENTS: Array<[RegExp, string]> = [
  [/^marianne$/i, "Plus Jakarta Sans"],
  [/^(?:market\s*pro|gotham|proxima\s*nova|avenir(?:\s*next)?|futura|century\s*gothic| Brandon\s*grotesque|gilmer)$/i, "Montserrat"],
  [/^(?:circular(?:\s*std)?|satoshi|general\s*sans|gilroy|euclid\s*circular|graphik)$/i, "DM Sans"],
  [/^(?:clash\s*display|cabinet\s*grotesk|neue\s*machina)$/i, "Space Grotesk"],
  [/^(?:helvetica(?:\s*neue)?|sf\s*pro(?:\s*display|\s*text)?|segoe\s*ui|arial)$/i, "Inter"],
  [/^(?:georgia|times(?:\s*new\s*roman)?|garamond|minion\s*pro|caslon|baskerville)$/i, "Lora"],
];

function mapDetectedFontToGoodBarber(rawFont: string): string | undefined {
  const clean = rawFont
    .replace(/["']/g, "")
    .replace(/[-_](?:regular|bold|medium|semibold|light|black|italic|roman|book| variable).*$/i, "")
    .trim();
  if (!clean || IGNORED_DETECTED_FONTS.test(clean)) return undefined;
  if (GOOGLE_FONTS.test(clean)) return clean;
  const eq = PROPRIETARY_FONT_EQUIVALENTS.find(([re]) => re.test(clean));
  return eq?.[1];
}

export function chooseFonts(detected: string[], profileHeading: string, profileBody: string): { heading: string; body: string; fromSite: boolean } {
  const mapped: string[] = [];
  for (const f of detected) {
    const m = mapDetectedFontToGoodBarber(f);
    if (m && !mapped.some((x) => x.toLowerCase() === m.toLowerCase())) mapped.push(m);
  }
  if (mapped.length >= 2) return { heading: mapped[0], body: mapped[1], fromSite: true };
  if (mapped.length === 1) return { heading: mapped[0], body: SERIF.test(mapped[0]) ? profileBody : mapped[0], fromSite: true };
  return { heading: profileHeading.split(",")[0].trim(), body: profileBody, fromSite: false };
}
