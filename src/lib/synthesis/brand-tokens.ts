/**
 * Jetons de marque « fidèles au site » : on reprend les couleurs RÉELLEMENT extraites du site
 * (ex. jaune Corsica Ferries #F6E300 + bleu marine #252B6A) pour les aplats, accents et la barre
 * d'onglets flottante, tout en garantissant un contraste WCAG AA (≥ 4.5:1) sur chaque texte.
 *
 * Module pur (sans dépendance serveur) : partagé par l'aperçu et le compilateur GoodBarber.
 */
import type { AppBlueprint } from "@/schemas/blueprint";
import { bestTextOn, contrastRatio, healContrast, hexToRgb, isNearlyNeutral, normalizeHex, rgbToHex } from "@/lib/discovery/wcag-palette";

export interface BrandTokens {
  /** Couleur de marque pour les aplats (brute du site si lisible avec un texte posé dessus). */
  fill: string;
  /** Texte/icône posé sur `fill` (≥ 4.5:1 — privilégie la couleur secondaire du site si elle contraste, ex. bleu marine sur jaune). */
  onFill: string;
  /** Teinte très claire de la marque (fonds discrets, remplace le vert pâle #DFEDE6 des starters). */
  soft: string;
  /** Couleur d'accent utilisable en TEXTE sur fond clair (≥ 4.5:1 — privilégie la primaire ou la secondaire scrapée). */
  accentText: string;
  ink: string;
  muted: string;
  surface: string;
  background: string;
  divider: string;
  /** Barre d'onglets flottante anthracite. */
  bar: string;
  /** Onglet inactif sur la barre (≥ 10:1 WCAG AAA). */
  barInactive: string;
  /** Couleur d'accent de l'onglet actif sur fond anthracite. */
  barActive: string;
  /** Fond de la pilule de l'onglet sélectionné (couleur de marque si lumineuse sur #181A1F, sinon blanc #FFFFFF). */
  barPillBg: string;
  /** Texte/icône dans la pilule de l'onglet sélectionné (≥ 4.5:1 sur `barPillBg`). */
  barActiveFg: string;
  /** La couleur brute du site a-t-elle été reprise telle quelle ? */
  usesRawBrand: boolean;
}

export function mixHex(a: string, b: string, weightB: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex({ r: x.r * (1 - w) + y.r * w, g: x.g * (1 - w) + y.g * w, b: x.b * (1 - w) + y.b * w });
}

export function brandTokens(bp: AppBlueprint): BrandTokens {
  const p = bp.brandDna.palette;
  const isDark = p.mode === "dark";
  const rawPrimary = normalizeHex(p.raw?.primary ?? p.rawExtractedPrimary ?? "")?.toUpperCase();
  const rawSecondary = normalizeHex(p.raw?.secondary ?? p.secondary ?? "")?.toUpperCase();

  let fill = (normalizeHex(p.primary) ?? "#181A1F").toUpperCase();
  let usesRawBrand = false;
  if (rawPrimary && !isNearlyNeutral(rawPrimary)) {
    const candidateOn = bestTextOn(rawPrimary, p.textPrimary);
    if (contrastRatio(rawPrimary, candidateOn) >= 4.5) {
      fill = rawPrimary;
      usesRawBrand = true;
    }
  }

  // Si la couleur secondaire scrapée du site (ex. bleu marine #252B6A sur jaune #F6E300) offre un contraste fort ≥ 7:1, on l'utilise sur les boutons !
  let onFill =
    rawSecondary && !isNearlyNeutral(rawSecondary) && contrastRatio(fill, rawSecondary) >= 7
      ? rawSecondary
      : bestTextOn(fill, p.textPrimary);
  if (contrastRatio(fill, onFill) < 4.5) {
    onFill = contrastRatio(fill, "#FFFFFF") >= contrastRatio(fill, "#111111") ? "#FFFFFF" : "#111111";
  }

  // Couleur de lien/accent sur surface claire : primaire si ≥ 4.5:1, sinon secondaire scrapée (ex. #252B6A), sinon primaire assombrie WCAG AA
  let accentText = p.textPrimary;
  if (contrastRatio(fill, p.surface) >= 4.5) {
    accentText = fill;
  } else if (rawSecondary && !isNearlyNeutral(rawSecondary) && contrastRatio(rawSecondary, p.surface) >= 4.5) {
    accentText = rawSecondary;
  } else if (contrastRatio(p.secondary, p.surface) >= 4.5) {
    accentText = p.secondary;
  } else if (contrastRatio(p.primary, p.surface) >= 4.5) {
    accentText = p.primary;
  } else {
    accentText = healContrast(rawSecondary ?? p.primary, p.surface, 4.5).color;
  }

  const bar = "#181A1F";
  const barInactive = "#D1D5DB";
  const barActive = contrastRatio(fill, bar) >= 4.5 ? fill : "#FFFFFF";
  // Pilule de l'onglet sélectionné : jamais de blanc-sur-blanc !
  // Si la couleur de marque ressort sur #181A1F (≥ 3:1), pilule = couleur de marque + texte `onFill` ;
  // sinon (marque sombre), pilule blanche #FFFFFF + texte à la couleur de marque sombre.
  const brandStandsOutOnBar = contrastRatio(fill, bar) >= 3;
  const barPillBg = brandStandsOutOnBar ? fill : "#FFFFFF";
  const barActiveFg = brandStandsOutOnBar
    ? onFill
    : contrastRatio(fill, "#FFFFFF") >= 4.5
      ? fill
      : "#181A1F";

  return {
    fill,
    onFill,
    soft: isDark ? mixHex(fill, p.background, 0.85) : mixHex(fill, "#FFFFFF", 0.9),
    accentText,
    ink: p.textPrimary,
    muted: p.textSecondary,
    surface: p.surface,
    background: p.background,
    divider: isDark ? mixHex(p.surface, "#FFFFFF", 0.14) : "#E5E7EB",
    bar,
    barInactive,
    barActive,
    barPillBg,
    barActiveFg,
    usesRawBrand,
  };
}

const DETERMINERS = /^(?:nos|notre|vos|votre|mes|mon|ma|les|le|la|l['’]|des|du|un|une)\s*/i;

/**
 * Libellé court et lisible pour un onglet de la barre de navigation (≤ 12 caractères) :
 * « Nos services » → « Services », « Écrire à l'équipe » (form) → « Contact », « Accès & plan » → « Accès ».
 */
export function shortTabLabel(title: string, goodbarberType?: string): string {
  const t = title.trim();
  const byType: Record<string, string> = { form: "Contact", event: "Agenda", photo: "Galerie", video: "Vidéos", shop: "Boutique" };
  if (goodbarberType === "map") return /acc[eè]s/i.test(t) ? "Accès" : /plan/i.test(t) ? "Plan" : "Carte";
  if (goodbarberType && byType[goodbarberType] && t.length > 12) return byType[goodbarberType];
  if (t.length <= 11) return t.replace(DETERMINERS, (m) => (t.length > 9 ? "" : m)).trim() || t;
  const firstChunk = t.split(/\s*(?:&|\+|,|:|·|—|–|-|\bet\b|\bà\b|\bau\b|\bpour\b|\bde\b)\s*/i)[0]?.trim() || t;
  const stripped = firstChunk.replace(DETERMINERS, "").trim() || firstChunk;
  const cand = stripped.charAt(0).toUpperCase() + stripped.slice(1);
  if (cand.length <= 12) return cand;
  const firstWord = cand.split(/\s+/)[0];
  return firstWord.length <= 12 ? firstWord : `${firstWord.slice(0, 11)}.`;
}
