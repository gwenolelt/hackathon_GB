/**
 * Réutilisation « telle quelle » des contenus crawlés (mode par défaut).
 *
 * Principe : l'app reprend d'abord ce que la structure a elle-même publié (pages du site, PDF), mis en forme
 * pour le mobile mais sans réécriture ni guide générique. Si une page est mal choisie, l'utilisateur le voit
 * tout de suite dans l'aperçu GoodBarber — c'est voulu : mieux vaut un contenu réel discutable qu'un texte
 * inventé. Chaque fiche porte l'URL de la page d'origine (provenance `extracted_web`).
 */
import type { SectionItem } from "@/schemas/blueprint";
import type { DiscoveryEvidence, Provenance } from "@/schemas/evidence";
import { foldText, nowIso } from "@/lib/http";

export type ContentMode = "crawled_first" | "curated";

/** Mode par défaut : contenus crawlés d'abord. `CONTENT_MODE=curated` rend la main aux guides rédigés. */
export function defaultContentMode(): ContentMode {
  return process.env.CONTENT_MODE === "curated" ? "curated" : "crawled_first";
}

/** Pages sans valeur éditoriale pour une app (obligations légales, plan du site, cookies…). */
const LEGAL_PAGE = /mentions?[- ]l[eé]gales?|politique[- ]de[- ](?:confidentialit|cookies)|donn[eé]es[- ]personnelles|cookies?|plan[- ]du[- ]site|sitemap|accessibilit[eé]|cgu|cgv|conditions[- ]g[eé]n[eé]rales|credits?|rgpd/i;

/** Titres de pages génériques : ce sont des rubriques de site web, pas des contenus d'app (anti-pattern AGENTS.md §4). */
const GENERIC_TITLE = /^(?:accueil|home|à propos|a propos|qui sommes[- ]nous|contact(?:ez[- ]nous)?|nous contacter|mentions légales|plan du site|actualités|news)\s*$/i;

/** « Mairie de Corte - Carte d'identité » → « Carte d'identité » (nom de la structure retiré du titre de page). */
export function stripSiteName(title: string, siteNames: string[]): string {
  const parts = title.split(/\s+[-–—|·»]\s+/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return title.trim();
  const sites = siteNames.map((n) => foldText(n)).filter(Boolean);
  const isSite = (p: string) => {
    const f = foldText(p);
    return sites.some((s) => f === s || (f.length >= 4 && (s.includes(f) || f.includes(s))));
  };
  const kept = parts.filter((p) => !isSite(p));
  return (kept.length ? kept : parts).join(" — ");
}

/** Coupe à une fin de phrase ou de ligne plutôt qu'au milieu d'un mot. */
export function trimAtBoundary(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const idx = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf(".\n"), cut.lastIndexOf("\n\n"), cut.lastIndexOf("\n- "));
  return (idx > max * 0.5 ? cut.slice(0, idx + 1) : cut.replace(/\s+\S*$/, "") + "…").trim();
}

function firstParagraph(text: string, max = 180): string | undefined {
  const para = text.split(/\n\n/).find((p) => p.trim().length > 40 && !p.trim().startsWith("-"));
  if (!para) return undefined;
  const t = para.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, max).replace(/\s+\S*$/, "") + "…";
}

/** Corps Markdown d'une page : titres de rubrique en `##`, listes conservées, texte tel que publié. */
export function pageBodyMarkdown(page: { title: string; textExcerpt: string; sections?: Array<{ heading?: string; level: number; text: string }> }, pageTitle: string): string {
  const secs = (page.sections ?? []).filter((s) => s.text.trim().length > 0);
  if (secs.length) {
    return secs
      .map((s) => {
        const heading = s.heading && foldText(s.heading) !== foldText(pageTitle) ? `## ${s.heading}\n\n` : "";
        return `${heading}${s.text}`.trim();
      })
      .join("\n\n")
      .trim();
  }
  return page.textExcerpt.trim();
}

export interface CrawledItemsOptions {
  /** Noms de la structure, retirés des titres de page. */
  siteNames: string[];
  /** Rôles de page à écarter (ex. déjà portés par une autre rubrique). */
  excludeRoles?: string[];
  max?: number;
  maxBodyChars?: number;
}

export function composeCrawledPageItems(ev: DiscoveryEvidence, opts: CrawledItemsOptions): SectionItem[] {
  const out: SectionItem[] = [];
  const seenTitles = new Set<string>();
  const images = ev.visualRaw.candidateAssets ?? [];
  for (const p of ev.webData.pagesSummary) {
    if (p.role === "home" || opts.excludeRoles?.includes(p.role)) continue;
    if (LEGAL_PAGE.test(`${p.url} ${p.title}`)) continue;
    const text = p.textExcerpt.trim();
    if (text.length < 120) continue; // pas assez de contenu propre pour faire une fiche
    const title = stripSiteName(p.title, opts.siteNames).slice(0, 120);
    const key = foldText(title);
    if (!title || GENERIC_TITLE.test(title) || seenTitles.has(key)) continue;
    seenTitles.add(key);
    const body = trimAtBoundary(pageBodyMarkdown(p, title), opts.maxBodyChars ?? 2200);
    const img = images.find((a) => a.provenance.sourceUrl === p.url && (a.roleHint === "section_cover" || a.roleHint === "gallery_item" || a.roleHint === "hero_banner"));
    const provenance: Provenance = { sourceType: "website", sourceLabel: `Page « ${title} » du site officiel`, sourceUrl: p.url, confidence: "extracted_web", extractedAt: nowIso() };
    out.push({
      title,
      summary: firstParagraph(body),
      bodyMarkdown: `${body}\n\n[Voir la page d'origine](${p.url})`,
      imageUrl: img?.url,
      provenance,
    });
    if (out.length >= (opts.max ?? 8)) break;
  }
  return out;
}

/** Fiches issues des PDF trouvés sur le site (menus, tarifs, programmes) : texte extrait tel quel. */
export function composePdfItems(ev: DiscoveryEvidence, max = 3): SectionItem[] {
  return ev.webData.pdfExtracts
    .filter((x) => x.textExcerpt.trim().length > 150 && x.structuredItems.length === 0)
    .slice(0, max)
    .map((x) => {
      const title = x.fileName.replace(/\.pdf$/i, "").replace(/[-_]+/g, " ").trim();
      return {
        title: title.charAt(0).toUpperCase() + title.slice(1),
        summary: firstParagraph(x.textExcerpt),
        bodyMarkdown: `${trimAtBoundary(x.textExcerpt.trim(), 2000)}${x.url ? `\n\n[Ouvrir le document](${x.url})` : ""}`,
        provenance: { sourceType: "pdf", sourceLabel: `PDF « ${x.fileName} »`, sourceUrl: x.url, confidence: "extracted_web" as const, extractedAt: nowIso() },
      };
    });
}

/**
 * Fusionne contenus crawlés (prioritaires) et fiches composées :
 *  - les fiches composées dont la source est une page déjà reprise sont retirées (la version brute gagne),
 *  - les fiches « inferred_ai » (guides génériques) ne complètent que s'il reste moins de `minReal` fiches réelles,
 *  - les fiches factuelles sourcées (SIRENE, Service-Public…) restent, épinglées en tête.
 */
export function mergeCrawledFirst(crawledIn: SectionItem[], composed: SectionItem[], opts: { minReal?: number; max?: number } = {}): SectionItem[] {
  const minReal = opts.minReal ?? 3;
  // Une page déjà reprise par le compositeur (même contenu publié, titre déduit du contenu plutôt que du <title>,
  // découpage en plusieurs offres) : sa fiche composée vaut mieux que la fiche brute, qui est écartée.
  const composedUrls = new Set(composed.filter((c) => c.provenance.confidence !== "inferred_ai" && c.provenance.sourceUrl).map((c) => c.provenance.sourceUrl as string));
  const crawled = crawledIn.filter((c) => !composedUrls.has(c.provenance.sourceUrl ?? ""));
  const titles = new Set(crawled.map((c) => foldText(c.title)));
  const sameTopic = (a: string) => [...titles].some((t) => t.length >= 6 && (a.startsWith(t) || t.startsWith(a)));
  const factual = composed.filter((c) => c.provenance.confidence !== "inferred_ai" && !sameTopic(foldText(c.title)));
  const isHead = (f: SectionItem) => f.pinned || f.provenance.confidence === "verified_official";
  const real = [...factual.filter(isHead), ...crawled, ...factual.filter((f) => !isHead(f))];
  const generic = composed.filter((c) => c.provenance.confidence === "inferred_ai" && !sameTopic(foldText(c.title)));
  const merged = real.length >= minReal ? real : [...real, ...generic];
  return merged.slice(0, opts.max ?? 10);
}
