/**
 * Choix de la couleur de marque : on recoupe PLUSIEURS signaux au lieu de faire confiance au premier trouvé.
 *  - couleurs dominantes du LOGO (le meilleur indice : c'est littéralement l'identité de l'entité),
 *  - fréquence pondérée dans les CSS du site (hors plugins, bannières cookies, presets WordPress),
 *  - theme-color / manifest / variables CSS, mais seulement s'ils ne sont pas des valeurs par défaut de plateforme.
 * Les couleurs proches (même teinte) sont fusionnées : un rouge présent dans le logo ET dans les CSS l'emporte
 * sur un bleu isolé venu d'un thème par défaut.
 */
import { fetchWithTimeout } from "@/lib/http";
import { hexToOklch, hexToRgb, isNearlyNeutral, normalizeHex, relativeLuminance, rgbToHex } from "./wcag-palette";

/** Couleurs par défaut de plateformes/plugins : jamais une identité de marque. */
const PLATFORM_DEFAULTS = new Set(
  [
    // WordPress admin / Gutenberg / presets de blocs
    "#3858e9", "#2e49d9", "#2337c8", "#007cba", "#0073aa", "#006ba1", "#00a0d2", "#0085ba", "#135e96", "#2271b1",
    "#cf2e2e", "#ff6900", "#fcb900", "#7bdcb5", "#00d084", "#8ed1fc", "#0693e3", "#abb8c3", "#9b51e0", "#f78da7", "#32373c",
    // Bootstrap
    "#007bff", "#0d6efd", "#0056b3", "#6c757d", "#28a745", "#198754", "#dc3545", "#ffc107", "#17a2b8", "#0dcaf0", "#6610f2", "#6f42c1", "#fd7e14",
    // Elementor / Divi / Wix / Material par défaut
    "#6ec1e4", "#54595f", "#61ce70", "#4054b2", "#23a455", "#2ea3f2", "#7ebec5", "#2196f3", "#1976d2", "#f44336",
    // iOS système
    "#007aff", "#0a84ff", "#ff3b30", "#34c759",
  ].map((c) => c.toLowerCase()),
);

export function isPlatformDefault(hex: string): boolean {
  return PLATFORM_DEFAULTS.has(hex.toLowerCase());
}

/** Sélecteurs CSS qui ne parlent pas de la marque (plugins, cookies, presets d'éditeur). */
export const NON_BRAND_SELECTOR = /\.has-[\w-]+-(?:color|background-color|gradient)|wp-block|wp-element|wp-admin|elementor-|woocommerce|swiper|slick-|cookie|cmplz|cky-|onetrust|tarteaucitron|gdpr|consent|fancybox|mfp-|leaflet|cc-|grecaptcha|fb-|twitter|instagram-media|:root\s*\{[^}]*--wp--preset/i;

/** Couleurs dominantes d'un bitmap RGBA (pur, testable) : on ignore transparent, blanc, noir, gris. */
export function dominantColorsFromPixels(data: Uint8Array | Buffer, channels: number, max = 4): string[] {
  const bins = new Map<number, { w: number; r: number; g: number; b: number }>();
  for (let i = 0; i + channels <= data.length; i += channels) {
    const a = channels === 4 ? data[i + 3] : 255;
    if (a < 200) continue;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const o = hexToOklch(rgbToHex({ r, g, b }));
    if (o.c < 0.06 || o.l > 0.93 || o.l < 0.15) continue;
    const bin = Math.floor((((o.h % 360) + 360) % 360) / 20);
    const w = o.c;
    const e = bins.get(bin) ?? { w: 0, r: 0, g: 0, b: 0 };
    e.w += w; e.r += r * w; e.g += g * w; e.b += b * w;
    bins.set(bin, e);
  }
  return [...bins.values()]
    .sort((x, y) => y.w - x.w)
    .slice(0, max)
    .map((e) => rgbToHex({ r: Math.round(e.r / e.w), g: Math.round(e.g / e.w), b: Math.round(e.b / e.w) }).toUpperCase());
}

/** Télécharge un logo/icône et en extrait les couleurs dominantes. [] si illisible. */
export async function logoColorsFromUrl(url: string): Promise<string[]> {
  try {
    const res = await fetchWithTimeout(url, { timeoutMs: 6000 });
    if (!res.ok) return [];
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 4_000_000) return [];
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(buf, { density: 144 }).resize(96, 96, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return dominantColorsFromPixels(data, info.channels);
  } catch {
    return [];
  }
}

export interface BrandColorInput {
  logoColors: string[];
  themeColor?: string;
  manifestColor?: string;
  cssVarColors: string[];
  /** Couleurs CSS avec leur poids (déjà filtrées des sélecteurs non-marque). */
  cssScores: Array<{ color: string; score: number }>;
}
export interface BrandColorChoice {
  color: string;
  source: string;
  /** Autres teintes de marque distinctes, par force décroissante. */
  alternatives: string[];
}

function close(a: string, b: string): boolean {
  const x = hexToOklch(a), y = hexToOklch(b);
  const dh = Math.min(Math.abs(x.h - y.h), 360 - Math.abs(x.h - y.h));
  return dh < 14 && Math.abs(x.l - y.l) < 0.18 && Math.abs(x.c - y.c) < 0.09;
}

export function chooseBrandColor(input: BrandColorInput): BrandColorChoice | undefined {
  type Cand = { hex: string; score: number; sources: Set<string> };
  const cands: Cand[] = [];
  const add = (raw: string | undefined, score: number, source: string) => {
    const hex = normalizeHex(raw ?? "")?.toUpperCase();
    if (!hex || isNearlyNeutral(hex) || isPlatformDefault(hex)) return;
    const o = hexToOklch(hex);
    if (o.l > 0.95 || o.l < 0.1) return;
    const hit = cands.find((c) => close(c.hex, hex));
    if (hit) {
      hit.score += score;
      hit.sources.add(source);
    } else cands.push({ hex, score, sources: new Set([source]) });
  };

  input.logoColors.forEach((c, i) => add(c, 7 / (1 + i * 0.8), "logo"));
  const top = input.cssScores.filter((s) => !isNearlyNeutral(s.color) && !isPlatformDefault(s.color));
  const max = Math.max(1, ...top.map((s) => s.score));
  top.slice(0, 10).forEach((s) => add(s.color, 5 * (s.score / max), "styles CSS"));
  add(input.manifestColor, 2.5, "manifest");
  add(input.themeColor, 2.5, "theme-color");
  input.cssVarColors.slice(0, 6).forEach((c) => add(c, 0.8, "variables CSS"));

  if (!cands.length) return undefined;
  // Un candidat confirmé par plusieurs types de sources gagne un bonus de recoupement
  for (const c of cands) {
    c.score += (c.sources.size - 1) * 2;
    // Une teinte très claire (jaune, pastel) ne porte pas de texte blanc : meilleure en accent qu'en couleur principale
    if (relativeLuminance(c.hex) > 0.45) c.score *= 0.4;
  }
  cands.sort((a, b) => b.score - a.score);
  const best = cands[0];
  return { color: best.hex, source: `${[...best.sources].join(" + ")} (recoupement de ${best.sources.size} source${best.sources.size > 1 ? "s" : ""})`, alternatives: cands.slice(1).map((c) => c.hex) };
}

export { hexToRgb };
