/**
 * Extraction du contenu principal d'une page HTML — structure conservée (blocs typés), sans heuristique de
 * noms de classes comme critère principal.
 *
 * Principe (famille « boilerplate removal » / Readability) :
 *  1. suppression du bruit non textuel et des régions ARIA de navigation (banner, navigation, contentinfo, dialog…),
 *  2. choix du conteneur de contenu par score : texte de paragraphes × (1 − densité de liens) ; un `<main>` /
 *     `<article>` / `[role=main]` suffisamment fourni est retenu d'office,
 *  3. parcours dans l'ordre du document en blocs typés (titre, paragraphe, liste, tableau, citation, accordéon),
 *  4. les blocs « navigation déguisée » (listes presque entièrement composées de liens courts) sont écartés.
 *
 * Le résultat garde la hiérarchie des titres : on peut découper une page en rubriques (`sectionsByHeading`)
 * sans regex sur du texte aplati.
 */
import * as cheerio from "cheerio";
import type { AnyNode, Element } from "domhandler";

export type ContentBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "table"; rows: string[][] }
  | { type: "quote"; text: string };

export interface ExtractedContent {
  blocks: ContentBlock[];
  /** Texte brut (titres et paragraphes séparés par une ligne vide, puces « - ») : format historique de `textExcerpt`. */
  text: string;
  /** Même contenu en Markdown (titres #, listes, tableaux). */
  markdown: string;
  /** Méthode retenue pour le conteneur, utile au débogage et aux tests. */
  container: "semantic" | "scored" | "body";
}

export interface ContentSection {
  heading?: string;
  level: number;
  text: string;
}

const NOISE_SELECTOR = [
  "script", "style", "noscript", "template", "svg", "canvas", "iframe", "object", "embed", "form", "button", "select", "input", "textarea",
  "nav", "[role='navigation']", "[role='banner']", "[role='contentinfo']", "[role='complementary']", "[role='dialog']", "[role='alertdialog']", "[role='search']",
  "[aria-hidden='true']", "[hidden]", "dialog", "[aria-modal='true']",
].join(",");

/** Bruit repéré par des attributs (cookies, partage, fil d'Ariane…) — complément, jamais le critère principal. */
const NOISE_ATTR = /(?:^|[\s_-])(cookie|cookies|consent|gdpr|rgpd|breadcrumb|breadcrumbs|share|sharing|social-share|addtoany|newsletter|popup|modal|skip-link|screen-reader|sr-only|visually-hidden)(?:$|[\s_-])/i;
const NEGATIVE_ATTR = /(comment|sidebar|widget|footer|header|menu|nav|promo|advert|banner|related|share|social|cookie|popup|modal|breadcrumb)/i;
const POSITIVE_ATTR = /(content|article|post|entry|main|body|text|page|story)/i;

/** Gabarits de boutons / appels à l'action isolés (jamais du contenu). */
const CTA_ONLY = /^(?:lire la suite|en savoir plus|voir plus|plus d['’]infos?|retour(?: en haut)?|haut de page|imprimer|partager|télécharger|accéder|cliquez ici|menu|rechercher|fermer|accepter|refuser|tout accepter|personnaliser)\W*$/i;

const clean = (s: string): string =>
  s
    .replace(/ /g, " ")
    .replace(/[​-‍﻿�]/g, "")
    .replace(/[ \t\r\n]+/g, " ")
    .trim();

function linkTextLength($: cheerio.CheerioAPI, el: Element): number {
  let n = 0;
  $(el)
    .find("a")
    .each((_, a) => {
      n += clean($(a).text()).length;
    });
  return n;
}

/** Part du texte d'un élément qui se trouve dans des liens (0 = aucun lien, 1 = que des liens). */
export function linkDensity($: cheerio.CheerioAPI, el: Element): number {
  const total = clean($(el).text()).length;
  return total === 0 ? 0 : Math.min(1, linkTextLength($, el) / total);
}

function attrString(el: Element): string {
  return `${el.attribs?.class ?? ""} ${el.attribs?.id ?? ""}`;
}

function isNoisy(el: Element): boolean {
  const a = attrString(el);
  return a.trim().length > 0 && NOISE_ATTR.test(a);
}

function scoreContainer($: cheerio.CheerioAPI, el: Element): number {
  const paragraphs = $(el).find("p, li, td, blockquote, dd");
  let chars = 0;
  paragraphs.each((_, p) => {
    const t = clean($(p).text());
    if (t.length >= 40) chars += Math.min(t.length, 600); // plafonné : un seul pavé ne doit pas gagner à lui seul
  });
  if (chars === 0) return 0;
  let score = chars * (1 - linkDensity($, el) * 1.2);
  const a = attrString(el);
  if (NEGATIVE_ATTR.test(a)) score *= 0.4;
  else if (POSITIVE_ATTR.test(a)) score *= 1.25;
  return score;
}

function pickContainer($: cheerio.CheerioAPI): { el: Element | undefined; how: ExtractedContent["container"] } {
  const semantic = $("main, [role='main'], article").toArray() as Element[];
  const richSemantic = semantic
    .map((el) => ({ el, len: clean($(el).text()).length, dens: linkDensity($, el) }))
    .filter((c) => c.len >= 200 && c.dens < 0.5)
    .sort((a, b) => b.len - a.len)[0];
  if (richSemantic) return { el: richSemantic.el, how: "semantic" };

  let best: { el: Element; score: number } | undefined;
  for (const el of $("section, div, td").toArray() as Element[]) {
    const s = scoreContainer($, el);
    if (s > 0 && (!best || s > best.score)) best = { el, score: s };
  }
  // Un conteneur « div » qui englobe tout (wrapper de page) gagne souvent par cumul : on redescend vers l'enfant
  // le mieux noté s'il porte l'essentiel du score.
  if (best) {
    let cur = best.el;
    for (let i = 0; i < 4; i++) {
      const kids = $(cur).children("section, div, article").toArray() as Element[];
      const top = kids.map((k) => ({ k, s: scoreContainer($, k) })).sort((a, b) => b.s - a.s)[0];
      if (top && top.s >= scoreContainer($, cur) * 0.8) cur = top.k;
      else break;
    }
    best = { el: cur, score: scoreContainer($, cur) };
    if (best.score >= 120) return { el: best.el, how: "scored" };
  }
  return { el: undefined, how: "body" };
}

function pushParagraph(blocks: ContentBlock[], text: string): void {
  const t = clean(text);
  if (t.length < 2 || CTA_ONLY.test(t)) return;
  const last = blocks.at(-1);
  if (last && "text" in last && last.text === t) return; // doublon consécutif (y compris titre répété en paragraphe)
  blocks.push({ type: "paragraph", text: t });
}

function walk($: cheerio.CheerioAPI, node: AnyNode, blocks: ContentBlock[]): void {
  if (node.type !== "tag") {
    return;
  }
  const el = node as Element;
  const tag = el.name.toLowerCase();

  if (/^h[1-6]$/.test(tag)) {
    const t = clean($(el).text());
    if (t && t.length <= 160 && !CTA_ONLY.test(t)) {
      const last = blocks.at(-1);
      if (!(last?.type === "heading" && last.text === t)) blocks.push({ type: "heading", level: Number(tag[1]), text: t });
    }
    return;
  }
  if (tag === "p" || tag === "figcaption" || tag === "address" || tag === "dd") {
    if (linkDensity($, el) > 0.8 && clean($(el).text()).length < 60) return; // « lien isolé »
    pushParagraph(blocks, $(el).text());
    return;
  }
  if (tag === "ul" || tag === "ol") {
    const items = $(el)
      .children("li")
      .toArray()
      .map((li) => clean($(li).clone().find("ul, ol").remove().end().text()))
      .filter((t) => t && !CTA_ONLY.test(t));
    if (!items.length) return;
    // Liste de navigation déguisée : presque tout en liens, items courts — ou menu déroulant (items qui
    // contiennent eux-mêmes des tableaux / blocs de liens)
    const avgLen = items.reduce((n, t) => n + t.length, 0) / items.length;
    const megaMenu = $(el).children("li").find("table, div, ul, ol").length > 0;
    if (linkDensity($, el) > 0.85 && items.length >= 3 && (avgLen < 40 || megaMenu)) return;
    blocks.push({ type: "list", ordered: tag === "ol", items });
    return;
  }
  if (tag === "table") {
    // Tableau de mise en page (sites anciens) : on le traverse au lieu de le lire comme des données
    const layout = $(el).find("table").length > 0 || $(el).find("td, th").children("p, div, ul, ol, h1, h2, h3, h4, h5, h6, table, form").length > 0;
    if (layout) {
      if (linkDensity($, el) > 0.85) return; // bloc de liens seul (menu en tableau)
      for (const child of el.children) walk($, child, blocks);
      return;
    }
    if (linkDensity($, el) > 0.85) return;
    const rows = $(el)
      .find("tr")
      .toArray()
      .map((tr) => $(tr).children("th, td").toArray().map((c) => clean($(c).text())))
      .filter((r) => r.some(Boolean));
    if (rows.length) blocks.push({ type: "table", rows });
    return;
  }
  if (tag === "blockquote") {
    const t = clean($(el).text());
    if (t) blocks.push({ type: "quote", text: t });
    return;
  }
  if (tag === "dl") {
    $(el)
      .children("dt, dd")
      .each((_, c) => {
        const t = clean($(c).text());
        if (!t) return;
        if (c.type === "tag" && (c as Element).name === "dt") blocks.push({ type: "heading", level: 4, text: t });
        else pushParagraph(blocks, t);
      });
    return;
  }
  if (tag === "details") {
    // Accordéon (FAQ, tarifs) : le résumé devient un titre, le reste du contenu suit
    const summary = el.children.find((c) => c.type === "tag" && (c as Element).name === "summary") as Element | undefined;
    if (summary) blocks.push({ type: "heading", level: 4, text: clean($(summary).text()) });
    for (const child of el.children) if (child !== summary) walk($, child, blocks);
    return;
  }
  if (tag === "summary") return;
  if (isNoisy(el)) return;
  if (tag === "br" || tag === "hr" || tag === "img" || tag === "picture" || tag === "video" || tag === "audio") return;

  // Conteneur générique : si son texte n'est que du texte « en ligne » (div avec du texte direct), on le prend
  const hasBlockChild = $(el).children("p, ul, ol, table, tbody, thead, tr, td, th, h1, h2, h3, h4, h5, h6, div, section, article, blockquote, dl, details, figure, header, footer, aside").length > 0;
  if (!hasBlockChild) {
    const t = clean($(el).text());
    if (t.length >= 25 && linkDensity($, el) < 0.7) pushParagraph(blocks, t);
    return;
  }
  // Texte direct mêlé à des blocs : on garde les segments de texte du nœud lui-même
  for (const child of el.children) {
    if (child.type === "text") {
      const t = clean((child as unknown as { data: string }).data);
      if (t.length >= 25) pushParagraph(blocks, t);
    } else walk($, child, blocks);
  }
}

export function renderText(blocks: ContentBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === "heading" || b.type === "paragraph" || b.type === "quote") parts.push(b.text);
    else if (b.type === "list") parts.push(b.items.map((t, i) => (b.ordered ? `${i + 1}. ${t}` : `- ${t}`)).join("\n"));
    else if (b.type === "table") parts.push(b.rows.map((r) => r.filter(Boolean).join(" — ")).join("\n"));
  }
  return parts.join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function renderMarkdown(blocks: ContentBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === "heading") parts.push(`${"#".repeat(Math.min(6, Math.max(1, b.level)))} ${b.text}`);
    else if (b.type === "paragraph") parts.push(b.text);
    else if (b.type === "quote") parts.push(`> ${b.text}`);
    else if (b.type === "list") parts.push(b.items.map((t, i) => (b.ordered ? `${i + 1}. ${t}` : `- ${t}`)).join("\n"));
    else if (b.type === "table") {
      const width = Math.max(...b.rows.map((r) => r.length));
      const pad = (r: string[]) => `| ${[...r, ...Array(width - r.length).fill("")].join(" | ")} |`;
      parts.push([pad(b.rows[0]), `| ${Array(width).fill("---").join(" | ")} |`, ...b.rows.slice(1).map(pad)].join("\n"));
    }
  }
  return parts.join("\n\n").trim();
}

/** Extrait le contenu principal d'une page (ne modifie pas le document passé : travaille sur une copie). */
export function extractMainContent(html: string): ExtractedContent {
  const $ = cheerio.load(html);
  $(NOISE_SELECTOR).remove();
  $("*").each((_, el) => {
    if (el.type === "tag" && isNoisy(el as Element)) $(el).remove();
  });
  // Bandeau/pied/barre latérale sémantiques (hors du <main> retenu) : retirés avant le choix du conteneur
  $("header, footer, aside").each((_, el) => {
    const inside = $(el).closest("main, article, [role='main']").length > 0;
    // un <header> d'article contient souvent le titre : on le garde s'il est dans un article/main
    if (!inside) $(el).remove();
  });

  const { el, how } = pickContainer($);
  const root = el ?? ($("body").get(0) as Element | undefined);
  const blocks: ContentBlock[] = [];
  if (root) {
    // le conteneur lui-même peut être un wrapper : on parcourt ses enfants
    for (const child of root.children) walk($, child, blocks);
    // le <h1> est parfois juste avant le conteneur retenu (titre de page hors <article>)
    if (how !== "body" && !blocks.some((b) => b.type === "heading")) {
      const h1 = clean($("h1").first().text());
      if (h1) blocks.unshift({ type: "heading", level: 1, text: h1 });
    }
  }
  return { blocks, text: renderText(blocks), markdown: renderMarkdown(blocks), container: how };
}

/** Découpe les blocs en rubriques par titre (h1–h4) : une rubrique = un titre + ce qui le suit. */
export function sectionsByHeading(blocks: ContentBlock[], maxLevel = 4): ContentSection[] {
  const out: ContentSection[] = [];
  let cur: { heading?: string; level: number; blocks: ContentBlock[] } = { level: 0, blocks: [] };
  const flush = () => {
    const text = renderText(cur.blocks);
    if (text || cur.heading) out.push({ heading: cur.heading, level: cur.level, text });
  };
  for (const b of blocks) {
    if (b.type === "heading" && b.level <= maxLevel) {
      flush();
      cur = { heading: b.text, level: b.level, blocks: [] };
    } else cur.blocks.push(b);
  }
  flush();
  return out.filter((s) => s.text.length > 0 || s.heading);
}


const blockKey = (b: ContentBlock): string => {
  const raw = b.type === "list" ? b.items.join("|") : b.type === "table" ? b.rows.map((r) => r.join("|")).join("/") : b.text;
  return `${b.type}:${raw.toLowerCase().replace(/\s+/g, " ").trim()}`;
};

/**
 * Retire le « boilerplate de site » : les blocs (hors titres) présents à l'identique sur la plupart des pages
 * d'un même site (encart « En un clic », bandeau d'actualités, coordonnées en pied) ne décrivent pas la page.
 * Un titre dont tout le contenu a été retiré disparaît aussi. Sans effet sous 3 pages (pas assez de recul).
 */
export function removeSharedBoilerplate(pages: ContentBlock[][], minShare = 0.6): ContentBlock[][] {
  if (pages.length < 3) return pages;
  const counts = new Map<string, number>();
  for (const blocks of pages) for (const k of new Set(blocks.map(blockKey))) counts.set(k, (counts.get(k) ?? 0) + 1);
  const threshold = Math.max(3, Math.ceil(pages.length * minShare));
  const shared = (b: ContentBlock) => b.type !== "heading" && (counts.get(blockKey(b)) ?? 0) >= threshold;
  return pages.map((blocks) => {
    const keep = blocks.map((b) => !shared(b));
    // titres orphelins : tous les blocs qui les suivent (jusqu'au prochain titre) ont été retirés
    for (let i = 0; i < blocks.length; i++) {
      if (blocks[i].type !== "heading") continue;
      let j = i + 1;
      let had = false;
      let kept = false;
      while (j < blocks.length && blocks[j].type !== "heading") {
        had = true;
        if (keep[j]) kept = true;
        j++;
      }
      // titre sans contenu à lui : retiré s'il est lui-même un titre commun à la plupart des pages (« En un clic »)
      if ((had && !kept) || (!kept && (counts.get(blockKey(blocks[i])) ?? 0) >= threshold)) keep[i] = false;
    }
    return blocks.filter((_, i) => keep[i]);
  });
}
