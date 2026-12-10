/**
 * Cercle 5.3 — Curation & scoring des médias + No-Brand Rescue (monogramme).
 * Interdits (AGENTS.md §4) : icônes 16×16, logos partenaires, bannières cookies,
 * pictos de paiement, trackers, sprites comme images d'illustration.
 */
import type { CandidateAsset, Provenance } from "@/schemas/evidence";
import { fetchWithTimeout, isPublicHttps, nowIso } from "@/lib/http";
import type { CrawledImage } from "./web-crawler";
import { hexToOklch, oklchToHex } from "./wcag-palette";

export const BADGE_OR_PARTNER_LOGO = /laureat|lauréat|troph[eé]|award|concours|partenaire|partner|sponsor|label[-_]|certif|cookie|payment|paiement|google-play|app-store|villes?-et-villages-fleuris|petites-villes-de-demain/i;

const PARASITES = /cookie|sprite|badge|payment|paiement|visa|mastercard|paypal|amex|cb\.|facebook|instagram|twitter|linkedin|youtube|tiktok|whatsapp|icon-|-icon|picto|arrow|fleche|flèche|loader|spinner|placeholder|blank|pixel|tracking|gravatar|avatar|emoji|flag|drapeau|partenaire|partner|sponsor|label-|certif|google-play|app-store|appstore|playstore|qr-?code|captcha|1x1|spacer|transparent|laureat|lauréat|troph|award|villes-fleuries|petites-villes/i;

export function isParasite(url: string, alt = ""): boolean {
  return PARASITES.test(`${url} ${alt}`) || /\.(svg|ico|gif)(\?|$)/i.test(url) && !/logo/i.test(url);
}

/** Lecture des dimensions réelles (PNG/JPEG/GIF/WebP) sur les premiers octets. */
export function readImageSize(buf: Uint8Array): { width: number; height: number } | undefined {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50) return { width: dv.getUint32(16), height: dv.getUint32(20) };
  if (buf.length > 10 && buf[0] === 0x47 && buf[1] === 0x49) return { width: dv.getUint16(6, true), height: dv.getUint16(8, true) };
  if (buf.length > 30 && buf[0] === 0x52 && buf[8] === 0x57 && buf[9] === 0x45) {
    const chunk = String.fromCharCode(buf[12], buf[13], buf[14], buf[15]);
    if (chunk === "VP8X") return { width: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)), height: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)) };
    if (chunk === "VP8 ") return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff };
    if (chunk === "VP8L") {
      const b = dv.getUint32(21, true);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1 };
    }
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) {
        i++;
        continue;
      }
      while (i + 1 < buf.length && buf[i + 1] === 0xff) i++;
      if (i >= buf.length - 8) break;
      const marker = buf[i + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      const len = dv.getUint16(i + 2);
      if (len < 2) break;
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: dv.getUint16(i + 5), width: dv.getUint16(i + 7) };
      i += 2 + len;
    }
  }
  return undefined;
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function probe(url: string): Promise<{ width: number; height: number; ok: boolean; contentType: string }> {
  try {
    const res = await fetchWithTimeout(url, { timeoutMs: 6500, headers: { range: "bytes=0-24575" } });
    const ct = res.headers.get("content-type") ?? "";
    if (!res.ok || !ct.startsWith("image/")) return { width: 0, height: 0, ok: false, contentType: ct };
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    let size: { width: number; height: number } | undefined;
    while (reader && total < 24576) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      total += value.length;
      const bufNow = new Uint8Array(total);
      let offNow = 0;
      for (const c of chunks) {
        bufNow.set(c.subarray(0, Math.min(c.length, total - offNow)), offNow);
        offNow += c.length;
      }
      size = readImageSize(bufNow);
      if (size) {
        reader.cancel().catch(() => undefined);
        break;
      }
    }
    reader?.cancel().catch(() => undefined);
    return { width: size?.width ?? 0, height: size?.height ?? 0, ok: true, contentType: ct };
  } catch {
    return { width: 0, height: 0, ok: false, contentType: "" };
  }
}

export function promoteHttpsImageUrl(url: string): string | undefined {
  if (isPublicHttps(url)) return url;
  if (/^http:\/\//i.test(url)) {
    const upgraded = url.replace(/^http:\/\//i, "https://");
    if (isPublicHttps(upgraded)) return upgraded;
  }
  return undefined;
}

export async function curateAssets(images: CrawledImage[], extra: Array<{ url: string; role: CandidateAsset["roleHint"]; provenance: Provenance }> = []): Promise<CandidateAsset[]> {
  const unique = new Map<string, CrawledImage>();
  for (const img of images) {
    const publicUrl = promoteHttpsImageUrl(img.url);
    if (!publicUrl) continue;
    if (BADGE_OR_PARTNER_LOGO.test(`${publicUrl} ${img.alt}`)) continue;
    if (img.context !== "logo" && img.context !== "manifest_icon" && img.context !== "icon" && isParasite(publicUrl, img.alt)) continue;
    if (!unique.has(publicUrl)) unique.set(publicUrl, { ...img, url: publicUrl });
  }
  const all = [...unique.values()];
  // Les vrais logos d'abord : les favicons 16/32 px sont listés avant dans le HTML et évinceraient le logo de la shortlist
  const brandIcons = all
    .filter((i) => i.context === "logo" || i.context === "manifest_icon" || i.context === "icon")
    .sort((a, b) => Number(b.context === "logo") - Number(a.context === "logo"))
    .slice(0, 5);
  const photos = all.filter((i) => i.context !== "logo" && i.context !== "manifest_icon" && i.context !== "icon");
  const rankPhoto = { og: 0, jsonld: 0, hero: 1, content: 2 } as const;
  photos.sort((a, b) => (rankPhoto[a.context as keyof typeof rankPhoto] ?? 3) - (rankPhoto[b.context as keyof typeof rankPhoto] ?? 3));
  // Au moins 1 photo par sous-page crawlée d'abord, puis le complément jusqu'à 20 photos
  const byPage: CrawledImage[] = [];
  const seenPages = new Set<string>();
  const remainingPhotos: CrawledImage[] = [];
  for (const ph of photos) {
    if (!seenPages.has(ph.pageUrl)) {
      seenPages.add(ph.pageUrl);
      byPage.push(ph);
    } else {
      remainingPhotos.push(ph);
    }
  }
  const shortlist = [...brandIcons, ...[...byPage, ...remainingPhotos].slice(0, 20)];
  const probed = await mapWithConcurrency(shortlist, 5, async (img) => ({ img, p: await probe(img.url) }));
  const out: CandidateAsset[] = [];
  let logoSeen = 0;
  for (const { img, p } of probed) {
    if (!p.ok) continue;
    const width = p.width || img.width || 0;
    const height = p.height || img.height || 0;
    const ratio = width && height ? width / height : 1;
    const provenance: Provenance = { sourceType: "website", sourceUrl: img.pageUrl, sourceLabel: "Site officiel", confidence: "extracted_web", extractedAt: nowIso() };
    let role: CandidateAsset["roleHint"];
    // Un « logo » est compact : une bannière large ou une photo (« …-sanslogo.jpg ») n'en est pas un
    const logoShaped = ratio <= 4.5 && width <= 900 && !(/\.(jpe?g|webp)(\?|$)/i.test(img.url) && !/(^|[/_-])logo/i.test(img.url.split("/").pop() ?? ""));
    if (img.context === "logo" && logoShaped) role = "logo";
    else if (img.context === "manifest_icon" || img.context === "icon") role = "app_icon";
    else if (ratio > 1.5 && width >= 900) role = "hero_banner";
    else if (img.context === "og") role = width >= 600 ? "hero_banner" : "section_cover";
    else role = "gallery_item";

    // Filtrage qualité
    if (role === "app_icon" && width < 180) continue;
    if (role === "logo" && width && width < 60) continue;
    if ((role === "gallery_item" || role === "hero_banner" || role === "section_cover") && (width < 400 || ratio > 3.2 || ratio < 0.3)) continue;

    let score = 0.5;
    score += Math.min(width, 2000) / 4000;
    // Logos : l'ordre d'apparition dans la page (en-tête d'abord) prime sur la taille
    if (role === "logo") score = 0.95 - Math.min(logoSeen++, 8) * 0.05;
    if (role === "hero_banner") score += 0.2;
    // og:image = souvent une « carte de partage » graphique (logo + texte) : une vraie photo de contenu passe devant
    if (img.context === "og") score -= 0.25;
    if (/logo|share|partage|social|default|og[-_]/i.test(img.url) && role !== "logo") score -= 0.2;
    if (img.alt && img.alt.length > 5) score += 0.05;
    if (/\.svg/i.test(img.url)) score -= 0.1;
    out.push({ url: img.url, width: width || undefined, height: height || undefined, roleHint: role, qualityScore: Math.round(Math.min(1, score) * 100) / 100, alt: img.alt, provenance });
  }
  for (const e of extra) out.push({ url: e.url, roleHint: e.role, qualityScore: 0.7, provenance: e.provenance });
  // Dédoublonnage des variantes d'une même image (WordPress « -1024x683 », « -scaled », paramètres de redimensionnement)
  const best = new Map<string, CandidateAsset>();
  for (const a of out) {
    const key = imageKey(a.url);
    const prev = best.get(key);
    if (!prev || (a.width ?? 0) > (prev.width ?? 0) || (a.roleHint === "logo" && prev.roleHint !== "logo")) best.set(key, prev ? { ...a, qualityScore: Math.max(a.qualityScore, prev.qualityScore) } : a);
  }
  return [...best.values()].sort((a, b) => b.qualityScore - a.qualityScore);
}

export function imageKey(url: string): string {
  return url
    .toLowerCase()
    .replace(/[?#].*$/, "")
    .replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, "")
    .replace(/[-_](scaled|large|medium|small|thumb|thumbnail)(?=\.\w+$)/, "")
    .replace(/\.(jpe?g|png|webp|avif)$/, "");
}

/** Initiales pour le monogramme (« Boulangerie U Fornu » → « UF », « Commune d'Ajaccio » → « A »). */
export function monogramInitials(name: string): string {
  const cleaned = name
    .replace(/^(commune|ville|mairie|association|asso|club|sarl|sas|boulangerie|restaurant|hôtel|hotel|cabinet|salon)\s+(de\s+|d'|du\s+|des\s+)?/i, "")
    .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
    .trim();
  const words = cleaned.split(/[\s'-]+/).filter((w) => w.length > 1 && !/^(de|du|des|la|le|les|et|d|l|u|a)$/i.test(w));
  const letters = (words.length ? words : cleaned.split(/\s+/)).slice(0, 2).map((w) => w.charAt(0).toUpperCase());
  return letters.join("") || "★";
}

/** Monogramme SVG propre aux couleurs de la palette WCAG (1024×1024, utilisable en icône/logo). */
export function monogramSvg(initials: string, primary: string, textOnPrimary: string): string {
  const o = hexToOklch(primary);
  const darker = oklchToHex({ ...o, l: Math.max(0.15, o.l - 0.12) });
  const size = initials.length > 1 ? 400 : 520;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${primary}"/><stop offset="1" stop-color="${darker}"/></linearGradient></defs>
<rect width="1024" height="1024" rx="228" fill="url(#g)"/>
<circle cx="512" cy="512" r="380" fill="none" stroke="${textOnPrimary}" stroke-opacity="0.18" stroke-width="10"/>
<text x="512" y="512" dy="0.35em" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-weight="700" font-size="${size}" fill="${textOnPrimary}" letter-spacing="-8">${initials.replace(/[<>&]/g, "")}</text>
</svg>`;
}
