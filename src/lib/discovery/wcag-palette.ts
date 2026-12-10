/**
 * Auto-correction chromatique WCAG 2.1 — algorithme déterministe (docs/02 Cercle 5 §2).
 * Conversions sRGB ↔ OKLab ↔ OKLCH implémentées localement (aucune dépendance),
 * ajustement de la luminosité L en préservant la teinte H de la marque.
 */
import type { AccessiblePalette, RawPalette } from "@/schemas/blueprint";

export type Rgb = { r: number; g: number; b: number }; // 0..255
export type Oklch = { l: number; c: number; h: number }; // l 0..1, c 0..~0.4, h degrés

/* ---------------- Parsing / formatage ---------------- */
const NAMED: Record<string, string> = {
  white: "#ffffff", black: "#000000", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00",
  orange: "#ffa500", purple: "#800080", navy: "#000080", teal: "#008080", gray: "#808080", grey: "#808080",
};

export function normalizeHex(input: string): string | undefined {
  if (!input) return undefined;
  let s = input.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];
  const rgbMatch = s.match(/^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (rgbMatch) {
    const alpha = rgbMatch[4] ? parseFloat(rgbMatch[4]) / (rgbMatch[4].endsWith("%") ? 100 : 1) : 1;
    if (alpha < 0.5) return undefined;
    return rgbToHex({ r: +rgbMatch[1], g: +rgbMatch[2], b: +rgbMatch[3] });
  }
  if (!s.startsWith("#")) return undefined;
  s = s.slice(1);
  if (s.length === 3 || s.length === 4) s = s.slice(0, 3).split("").map((ch) => ch + ch).join("");
  if (s.length === 8) {
    if (parseInt(s.slice(6, 8), 16) < 128) return undefined;
    s = s.slice(0, 6);
  }
  return /^[0-9a-f]{6}$/.test(s) ? `#${s}` : undefined;
}

export function hexToRgb(hex: string): Rgb {
  const h = normalizeHex(hex) ?? "#000000";
  return { r: parseInt(h.slice(1, 3), 16), g: parseInt(h.slice(3, 5), 16), b: parseInt(h.slice(5, 7), 16) };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/* ---------------- WCAG 2.1 ---------------- */
const srgbToLinear = (v: number) => {
  const x = v / 255;
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
};
const linearToSrgb = (x: number) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055);

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100;
}

export function wcagLevel(ratio: number, large = false): "AAA" | "AA" | "AA Large" | "Échec" {
  if (ratio >= (large ? 4.5 : 7)) return "AAA";
  if (ratio >= (large ? 3 : 4.5)) return "AA";
  if (ratio >= 3) return "AA Large";
  return "Échec";
}

/* ---------------- OKLab / OKLCH (Björn Ottosson) ---------------- */
export function hexToOklch(hex: string): Oklch {
  const { r, g, b } = hexToRgb(hex);
  const lr = srgbToLinear(r), lg = srgbToLinear(g), lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { l: L, c: C, h: H };
}

function oklchToLinear({ l: L, c: C, h: H }: Oklch): [number, number, number] {
  const hr = (H * Math.PI) / 180;
  const A = C * Math.cos(hr);
  const B = C * Math.sin(hr);
  const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
  const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
  const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3);
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const inGamut = (lin: [number, number, number]) => lin.every((v) => v >= -0.0001 && v <= 1.0001);

/** OKLCH → hex, avec réduction de chroma jusqu'à rentrer dans le gamut sRGB (teinte préservée). */
export function oklchToHex(color: Oklch): string {
  let c = color.c;
  let lin = oklchToLinear({ ...color, c });
  for (let i = 0; i < 40 && !inGamut(lin); i++) {
    c *= 0.92;
    lin = oklchToLinear({ ...color, c });
  }
  return rgbToHex({ r: linearToSrgb(Math.max(0, Math.min(1, lin[0]))), g: linearToSrgb(Math.max(0, Math.min(1, lin[1]))), b: linearToSrgb(Math.max(0, Math.min(1, lin[2]))) });
}

/**
 * Ajuste la luminosité OKLCH de `fg` (teinte et chroma conservées) jusqu'à atteindre `target`
 * contre `bg`. Cherche la plus petite modification de L (dichotomie dans la bonne direction).
 */
export function healContrast(fg: string, bg: string, target: number): { color: string; ratio: number; changed: boolean } {
  const start = normalizeHex(fg) ?? "#000000";
  const initial = contrastRatio(start, bg);
  if (initial >= target) return { color: start.toUpperCase(), ratio: initial, changed: false };
  const o = hexToOklch(start);
  const bgLight = relativeLuminance(bg) > 0.18;
  // Si le fond est clair, on assombrit ; sinon on éclaircit.
  let lo = bgLight ? 0 : o.l;
  let hi = bgLight ? o.l : 1;
  let best: string | undefined;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    const candidate = oklchToHex({ ...o, l: mid });
    const ok = contrastRatio(candidate, bg) >= target;
    if (ok) {
      best = candidate;
      if (bgLight) lo = mid; // on peut éclaircir un peu plus (moins de changement)
      else hi = mid;
    } else if (bgLight) hi = mid;
    else lo = mid;
  }
  const color = best ?? (bgLight ? "#000000" : "#FFFFFF");
  return { color, ratio: contrastRatio(color, bg), changed: true };
}

/** Meilleur texte (blanc ou quasi-noir teinté) sur une couleur de fond donnée. */
export function bestTextOn(bg: string, tintHex?: string): string {
  const white = "#FFFFFF";
  const dark = tintHex ? oklchToHex({ ...hexToOklch(tintHex), l: 0.2, c: Math.min(hexToOklch(tintHex).c, 0.04) }) : "#111111";
  return contrastRatio(white, bg) >= contrastRatio(dark, bg) ? white : dark;
}

/* ---------------- Palettes ---------------- */
function rotateHue(hex: string, deg: number, lShift = 0, cScale = 1): string {
  const o = hexToOklch(hex);
  return oklchToHex({ l: Math.max(0.05, Math.min(0.97, o.l + lShift)), c: o.c * cScale, h: (o.h + deg + 360) % 360 });
}

export function isNearlyNeutral(hex: string): boolean {
  return hexToOklch(hex).c < 0.035;
}

/** Palettes sectorielles harmonieuses pour le No-Brand Rescue (Niveau 0/1). */
export const SECTOR_SEEDS: Record<string, string> = {
  restaurant: "#B5452B",
  bakery: "#A8652A",
  retail_shop: "#2F5D8A",
  hotel_tourism: "#1E7A8C",
  service_artisan: "#3D5A3C",
  beauty_wellness: "#A0516E",
  health: "#2B7A78",
  municipality: "#1F4E8C",
  association_club: "#C0392B",
  association_culture: "#6C3FA0",
  association_social: "#D35400",
  education: "#2E6DB4",
  tech_digital: "#3446C9",
  media_creator: "#8E2DE2",
  event: "#E0475B",
  default: "#2F5D8A",
};

/** Construit une palette brute cohérente à partir d'une couleur graine. */
export function paletteFromSeed(seed: string, opts: { dark?: boolean } = {}): RawPalette {
  const primary = normalizeHex(seed)?.toUpperCase() ?? "#2F5D8A";
  const o = hexToOklch(primary);
  if (opts.dark) {
    return {
      primary,
      secondary: rotateHue(primary, -30, 0.05),
      accent: rotateHue(primary, 150, 0.15, 1.1),
      background: oklchToHex({ l: 0.17, c: Math.min(o.c, 0.02), h: o.h }),
      surface: oklchToHex({ l: 0.23, c: Math.min(o.c, 0.025), h: o.h }),
      text: oklchToHex({ l: 0.96, c: 0.01, h: o.h }),
    };
  }
  return {
    primary,
    secondary: rotateHue(primary, -30, -0.05),
    accent: rotateHue(primary, 150, 0.05, 1.1),
    background: oklchToHex({ l: 0.985, c: Math.min(o.c, 0.008), h: o.h }),
    surface: "#FFFFFF",
    text: oklchToHex({ l: 0.22, c: Math.min(o.c, 0.03), h: o.h }),
  };
}

/** Choisit la couleur de marque dominante parmi des couleurs extraites (évite blancs/gris/noirs). */
export function pickBrandColor(colors: string[]): string | undefined {
  const scored = new Map<string, number>();
  colors.forEach((c, idx) => {
    const hex = normalizeHex(c)?.toUpperCase();
    if (!hex) return;
    const o = hexToOklch(hex);
    if (o.c < 0.04 || o.l > 0.95 || o.l < 0.12) return; // neutres
    const weight = 1 / (1 + idx * 0.15) + o.c * 2;
    scored.set(hex, (scored.get(hex) ?? 0) + weight);
  });
  return [...scored.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * Normalisation WCAG AA complète : textOnBackground ≥ 4.5, textOnSurface ≥ 4.5,
 * textOnPrimary ≥ 4.5, primaryOnBackground ≥ 3 (composants UI), textSecondary ≥ 4.5.
 */
export function buildAccessiblePalette(raw: RawPalette, mode: "light" | "dark" = "light"): AccessiblePalette {
  const log: string[] = [];
  const background = normalizeHex(raw.background)?.toUpperCase() ?? (mode === "dark" ? "#121212" : "#FFFFFF");
  const surface = normalizeHex(raw.surface)?.toUpperCase() ?? background;

  // 1) Texte principal sur fond ET surface
  let text = normalizeHex(raw.text)?.toUpperCase() ?? (mode === "dark" ? "#F5F5F5" : "#1A1A1A");
  const worstBg = contrastRatio(text, background) < contrastRatio(text, surface) ? background : surface;
  const t = healContrast(text, worstBg, 4.5);
  if (t.changed) log.push(`Texte ${text} → ${t.color} (${t.ratio}:1 sur le fond)`);
  text = t.color;

  // 2) Primaire comme composant UI sur le fond (≥ 3:1)
  const rawPrimary = normalizeHex(raw.primary)?.toUpperCase() ?? "#2F5D8A";
  const p = healContrast(rawPrimary, background, 3);
  if (p.changed) log.push(`Primaire ${rawPrimary} → ${p.color} (${p.ratio}:1 sur le fond, teinte conservée)`);
  let primary = p.color;

  // 3) Texte sur primaire (≥ 4.5) : on choisit blanc/sombre, sinon on assombrit/éclaircit la primaire
  const textOnPrimary = bestTextOn(primary, primary);
  if (contrastRatio(textOnPrimary, primary) < 4.5) {
    const healed = healContrast(primary, textOnPrimary, 4.5);
    log.push(`Primaire ${primary} → ${healed.color} pour un texte ${textOnPrimary} lisible (${healed.ratio}:1)`);
    primary = healed.color;
  }

  // 4) Secondaire & accent : au moins 3:1 sur le fond
  const sec = healContrast(normalizeHex(raw.secondary) ?? primary, background, 3);
  if (sec.changed) log.push(`Secondaire ${raw.secondary} → ${sec.color}`);
  const acc = healContrast(normalizeHex(raw.accent) ?? primary, background, 3);
  if (acc.changed) log.push(`Accent ${raw.accent} → ${acc.color}`);

  // 5) Texte secondaire (méta, dates) : version adoucie du texte, mais ≥ 4.5
  const to = hexToOklch(text);
  const softened = oklchToHex({ ...to, l: mode === "dark" ? Math.max(0.6, to.l - 0.2) : Math.min(0.55, to.l + 0.25) });
  const textSecondary = healContrast(softened, worstBg, 4.5).color;

  return {
    primary,
    secondary: sec.color,
    accent: acc.color,
    background,
    surface,
    textPrimary: text,
    textSecondary,
    textOnPrimary,
    contrastRatios: {
      textOnBackground: contrastRatio(text, background),
      textOnSurface: contrastRatio(text, surface),
      textOnPrimary: contrastRatio(textOnPrimary, primary),
      primaryOnBackground: contrastRatio(primary, background),
      textSecondaryOnBackground: contrastRatio(textSecondary, background),
    },
    wasAutoHealed: log.length > 0,
    healLog: log,
    rawExtractedPrimary: rawPrimary,
    raw: { ...raw },
    mode,
  };
}
