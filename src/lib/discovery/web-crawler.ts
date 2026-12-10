/**
 * Cercle 2.2/2.3 — Crawl intelligent du site officiel (8 pages max) :
 * JSON-LD / Schema.org, OpenGraph, manifest, icônes, couleurs CSS, polices,
 * flux vivants (WordPress, RSS, Shopify, ICS, YouTube), liens PDF, FAQ, horaires.
 */
import * as cheerio from "cheerio";
import { absoluteUrl, fetchJson, fetchText } from "@/lib/http";
import type { LiveFeed } from "@/schemas/evidence";
import { normalizeHex } from "./wcag-palette";
import { NON_BRAND_SELECTOR } from "./brand-color";
import { pickBookingLink, type BookingLink } from "./booking-link";
import { classifyHost } from "./web-search";
import { extractMainContent, removeSharedBoilerplate, renderText, sectionsByHeading, type ContentBlock, type ContentSection } from "./content-extractor";

export interface CrawledImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
  context: "og" | "logo" | "icon" | "manifest_icon" | "hero" | "content" | "jsonld";
  pageUrl: string;
}

export interface CrawlResult {
  homeUrl: string;
  ok: boolean;
  error?: string;
  title?: string;
  siteName?: string;
  description?: string;
  themeColor?: string;
  manifest?: { name?: string; theme_color?: string; background_color?: string; icons: string[] };
  jsonLd: Record<string, unknown>[];
  socialLinks: Record<string, string>;
  pages: Array<{ url: string; title: string; role: string; textExcerpt: string; sections?: ContentSection[] }>;
  images: CrawledImage[];
  /** Lien « Réserver » / « Prendre RDV » de la page d'accueil, lu tel quel. */
  bookingLink?: BookingLink;
  cssColors: string[];
  cssColorScores: Array<{ color: string; score: number }>;
  cssVarColors: string[];
  fonts: string[];
  textSample: string;
  pdfLinks: Array<{ url: string; label: string }>;
  liveFeeds: LiveFeed[];
  faq: Array<{ question: string; answer: string; sourceUrl?: string }>;
  openingHours: string[];
  phone?: string;
  email?: string;
  address?: string;
  geo?: { lat: number; lng: number };
  events: Array<{ title: string; startsAt: string; endsAt?: string; location?: string; description?: string; sourceUrl?: string; imageUrl?: string }>;
  products: Array<{ title: string; price?: string; imageUrl?: string; url?: string; description?: string }>;
  generator?: string;
  isJsOnly: boolean;
}

const PAGE_ROLES: Array<[string, RegExp]> = [
  ["about", /a-propos|about|qui-sommes|histoire|notre-histoire|presentation|l-equipe|equipe|le-club|association|qui-suis/i],
  ["menu", /menu|carte|nos-plats|tarif|prix|prestations|services|soins|offre|produits|boutique|shop|collections|formations/i],
  ["contact", /contact|horaires|acces|nous-trouver|infos-pratiques|plan|localisation/i],
  ["events", /agenda|evenement|événement|programme|calendrier|events|manifestations|sorties/i],
  ["news", /actualit|actus|blog|news|journal|magazine/i],
  ["faq", /faq|questions/i],
  ["services_public", /demarches|démarches|services-en-ligne|etat-civil|vie-pratique/i],
];

function text($: cheerio.CheerioAPI, sel: string): string {
  return $(sel).first().text().replace(/\s+/g, " ").trim();
}

function flattenJsonLd(input: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!input) return out;
  if (Array.isArray(input)) {
    input.forEach((i) => flattenJsonLd(i, out));
  } else if (typeof input === "object") {
    const o = input as Record<string, unknown>;
    if (o["@graph"]) flattenJsonLd(o["@graph"], out);
    if (o["@type"]) out.push(o);
  }
  return out;
}

const typeOf = (o: Record<string, unknown>): string[] => {
  const t = o["@type"];
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map(String);
};

function parseSrcset(srcset?: string): string | undefined {
  if (!srcset) return undefined;
  const parts = srcset.split(",").map((s) => s.trim().split(/\s+/));
  const best = parts.sort((a, b) => parseInt(b[1] ?? "0") - parseInt(a[1] ?? "0"))[0];
  return best?.[0];
}

const COLOR_RE = /#(?:[0-9a-fA-F]{3}){1,2}\b|#[0-9a-fA-F]{8}\b|rgba?\([^)]+\)/g;

/** Extraction pondérée des couleurs CSS : boutons, header, nav, variables --primary pèsent plus. */
export function extractCssColors(css: string): { colors: string[]; varColors: string[]; scores: Array<{ color: string; score: number }> } {
  const counts = new Map<string, number>();
  const varColors: string[] = [];
  const ruleRe = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = ruleRe.exec(css))) {
    const selector = m[1].toLowerCase();
    const body = m[2];
    if (NON_BRAND_SELECTOR.test(selector)) continue; // plugins, cookies, presets d'éditeur : jamais la marque
    const weight = /button|btn|cta|header|nav|primary|accent|brand|\.menu|a:hover|link|banner|hero/.test(selector) ? 3 : 1;
    for (const decl of body.split(";")) {
      const [propRaw, ...rest] = decl.split(":");
      if (!propRaw || !rest.length) continue;
      const prop = propRaw.trim().toLowerCase();
      const value = rest.join(":");
      const colors = value.match(COLOR_RE) ?? [];
      for (const c of colors) {
        const hex = normalizeHex(c);
        if (!hex) continue;
        if (prop.startsWith("--") && /primary|brand|accent|main|theme|secondary|color-1|base/.test(prop)) {
          varColors.push(hex);
          counts.set(hex, (counts.get(hex) ?? 0) + 5);
        } else if (/^(background|background-color|color|border-color|fill|border|border-bottom|border-top|outline)$/.test(prop)) {
          counts.set(hex, (counts.get(hex) ?? 0) + weight);
        }
      }
    }
  }
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return { colors: sorted.map(([c]) => c).slice(0, 24), varColors, scores: sorted.slice(0, 40).map(([color, score]) => ({ color, score })) };
}

export function extractFonts(css: string, html: string): string[] {
  const counts = new Map<string, number>();
  const generic = /^(inherit|initial|sans-serif|serif|monospace|system-ui|-apple-system|blinkmacsystemfont|arial|helvetica|helvetica neue|segoe ui|roboto|times new roman|georgia|var\(.*|cursive|ui-sans-serif|apple color emoji|segoe ui emoji|font awesome.*|fontawesome|dashicons|icomoon|eicons|swiper-icons|star|slick)$/i;
  for (const m of css.matchAll(/font-family\s*:\s*([^;}{]+)/gi)) {
    const first = m[1].split(",")[0].replace(/["']/g, "").trim();
    if (first && !generic.test(first)) counts.set(first, (counts.get(first) ?? 0) + 1);
  }
  for (const m of html.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"'&]+)/g)) {
    for (const fam of decodeURIComponent(m[1]).split("|")) {
      const name = fam.split(":")[0].replace(/\+/g, " ").trim();
      if (name) counts.set(name, (counts.get(name) ?? 0) + 5);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f).slice(0, 5);
}

function formatOpeningSpec(spec: unknown): string[] {
  const arr = Array.isArray(spec) ? spec : [spec];
  const dayFr: Record<string, string> = { Monday: "Lundi", Tuesday: "Mardi", Wednesday: "Mercredi", Thursday: "Jeudi", Friday: "Vendredi", Saturday: "Samedi", Sunday: "Dimanche" };
  return arr
    .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === "object")
    .map((s) => {
      const days = (Array.isArray(s.dayOfWeek) ? s.dayOfWeek : [s.dayOfWeek]).filter(Boolean).map((d) => {
        const key = String(d).split("/").pop() ?? "";
        return dayFr[key] ?? key;
      });
      return `${days.join(", ")} : ${String(s.opens ?? "").slice(0, 5)}–${String(s.closes ?? "").slice(0, 5)}`;
    })
    .filter((s) => s.length > 5);
}

function parseRssItems(xml: string, limit = 6, base?: string): LiveFeed["samples"] {
  const $ = cheerio.load(xml, { xmlMode: true });
  const items = $("item").length ? $("item") : $("entry");
  const out: LiveFeed["samples"] = [];
  items.slice(0, limit).each((_, el) => {
    const $el = $(el);
    const link = $el.find("link").first().attr("href") ?? $el.find("link").first().text();
    const desc = $el.find("description").first().text() || $el.find("summary").first().text() || $el.find("content").first().text();
    const img =
      $el.find("media\\:content, media\\:thumbnail").first().attr("url") ??
      $el.find("enclosure[type^='image']").first().attr("url") ??
      (desc.match(/<img[^>]+src=["']([^"']+)/)?.[1] ?? undefined);
    out.push({
      title: $el.find("title").first().text().trim(),
      url: link?.trim() || undefined,
      date: ($el.find("pubDate").first().text() || $el.find("published").first().text() || $el.find("updated").first().text()).trim() || undefined,
      summary: cheerio.load(desc).text().replace(/\s+/g, " ").trim().slice(0, 400) || undefined,
      // URL absolue : les flux de CMS anciens donnent souvent « catalog_repository/uploads/… »
      imageUrl: link?.trim() || base ? absoluteUrl(img, (link?.trim() || base)!) : img,
    });
  });
  return out.filter((i) => i.title);
}

async function probeFeeds($: cheerio.CheerioAPI, base: string, html: string): Promise<LiveFeed[]> {
  const feeds: LiveFeed[] = [];
  const origin = new URL(base).origin;
  const tasks: Array<Promise<void>> = [];

  // WordPress REST
  tasks.push(
    (async () => {
      const posts = await fetchJson<Array<{ title?: { rendered?: string }; link?: string; date?: string; excerpt?: { rendered?: string }; jetpack_featured_media_url?: string }>>(
        `${origin}/wp-json/wp/v2/posts?per_page=6&_fields=title,link,date,excerpt,jetpack_featured_media_url`,
        { timeoutMs: 6000 },
      );
      if (Array.isArray(posts) && posts.length) {
        feeds.push({
          kind: "wordpress",
          url: `${origin}/wp-json/wp/v2/posts`,
          sampleCount: posts.length,
          samples: posts.map((p) => ({
            title: cheerio.load(p.title?.rendered ?? "").text(),
            url: p.link,
            date: p.date,
            summary: cheerio.load(p.excerpt?.rendered ?? "").text().replace(/\s+/g, " ").trim().slice(0, 400),
            imageUrl: p.jetpack_featured_media_url || undefined,
          })),
        });
      }
    })().catch(() => undefined),
  );

  // RSS / Atom déclaré ou /feed
  const rssHref = $('link[rel="alternate"][type*="rss"], link[rel="alternate"][type*="atom"]').first().attr("href");
  const rssUrl = absoluteUrl(rssHref, base);
  tasks.push(
    (async () => {
      const candidates = rssUrl ? [rssUrl] : [`${origin}/feed`, `${origin}/rss.xml`];
      for (const url of candidates) {
        try {
          const r = await fetchText(url, { timeoutMs: 5000, maxBytes: 800_000 });
          if (/<rss|<feed|<rdf/i.test(r.text.slice(0, 2000))) {
            const samples = parseRssItems(r.text, 6, `${origin}/`);
            if (samples.length) {
              feeds.push({ kind: /podcast|itunes:/i.test(r.text.slice(0, 5000)) ? "podcast" : "rss", url, sampleCount: samples.length, samples });
              return;
            }
          }
        } catch {
          /* suivant */
        }
      }
    })(),
  );

  // Shopify
  if (/cdn\.shopify\.com|Shopify\.theme/i.test(html)) {
    tasks.push(
      (async () => {
        const data = await fetchJson<{ products?: Array<{ title: string; handle: string; body_html?: string; images?: Array<{ src: string }>; variants?: Array<{ price: string }> }> }>(
          `${origin}/products.json?limit=12`,
          { timeoutMs: 6000 },
        );
        if (data.products?.length) {
          feeds.push({
            kind: "shopify",
            url: `${origin}/products.json`,
            sampleCount: data.products.length,
            samples: data.products.map((p) => ({
              title: p.title,
              url: `${origin}/products/${p.handle}`,
              summary: cheerio.load(p.body_html ?? "").text().replace(/\s+/g, " ").trim().slice(0, 300),
              imageUrl: p.images?.[0]?.src,
              price: p.variants?.[0]?.price,
            })),
          });
        }
      })().catch(() => undefined),
    );
  }

  // ICS / Google Calendar
  const ics = $('a[href$=".ics"], a[href^="webcal:"], a[href*="calendar.google.com"], iframe[src*="calendar.google.com"]').first();
  const icsUrl = ics.attr("href") ?? ics.attr("src");
  if (icsUrl) feeds.push({ kind: "ics", url: absoluteUrl(icsUrl.replace(/^webcal:/, "https:"), base) ?? icsUrl, sampleCount: 0, samples: [] });

  // YouTube (channel_id → flux RSS natif)
  const ytChannel = html.match(/youtube\.com\/channel\/(UC[\w-]{20,})/)?.[1];
  if (ytChannel) {
    tasks.push(
      (async () => {
        const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${ytChannel}`;
        const r = await fetchText(url, { timeoutMs: 5000 });
        const samples = parseRssItems(r.text);
        feeds.push({ kind: "youtube", url, sampleCount: samples.length, samples });
      })().catch(() => undefined),
    );
  }

  await Promise.allSettled(tasks);
  return feeds;
}

function extractImages($: cheerio.CheerioAPI, pageUrl: string, isHome: boolean): CrawledImage[] {
  const out: CrawledImage[] = [];
  const og = $('meta[property="og:image"], meta[name="og:image"], meta[property="og:image:url"]').first().attr("content");
  if (og && isHome) {
    const ogW = Number($('meta[property="og:image:width"]').attr("content")) || undefined;
    const ogH = Number($('meta[property="og:image:height"]').attr("content")) || undefined;
    const u = absoluteUrl(og, pageUrl);
    if (u) out.push({ url: u, width: ogW, height: ogH, context: "og", pageUrl });
  }
  if (isHome) {
    $('link[rel="apple-touch-icon"], link[rel="apple-touch-icon-precomposed"], link[rel="icon"][sizes]').each((_, el) => {
      const sizes = $(el).attr("sizes")?.split("x").map(Number);
      const u = absoluteUrl($(el).attr("href"), pageUrl);
      if (u) out.push({ url: u, width: sizes?.[0], height: sizes?.[1], context: "icon", pageUrl });
    });
  }
  const hostBrand = (() => {
    try {
      return new URL(pageUrl).hostname.replace(/^www\./, "").split(".")[0].toLowerCase();
    } catch {
      return "";
    }
  })();

  $("img").each((i, el) => {
    if (i > 60) return;
    const $el = $(el);
    if ($el.closest(".partner, .partners, .partenaire, .partenaires, .brands, .clients, .sponsors, [class*='partner'], [class*='partenaire'], [class*='sponsor'], [class*='client-logo']").length > 0) return;
    const src = $el.attr("data-src") ?? $el.attr("data-lazy-src") ?? parseSrcset($el.attr("srcset") ?? $el.attr("data-srcset")) ?? $el.attr("src");
    const u = absoluteUrl(src, pageUrl);
    if (!u || u.startsWith("data:")) return;
    const uLow = u.toLowerCase();
    const signature = `${$el.attr("class") ?? ""} ${$el.attr("id") ?? ""} ${$el.attr("alt") ?? ""} ${uLow}`;
    const inHeader = $el.closest("header, .header, #header, nav, .navbar, .site-header").length > 0;
    const inLogoBox = $el.closest(".logo, .logo-wrapper, .navbar-brand, .footer-logo, .site-branding").length > 0;
    if (/viessmann|okofen|daikin|atlantic|frisquet|de-?dietrich|mitsubishi|legrand|schneider|hager|grohe|hansgrohe|geberit|apave|qualibat|rge/i.test(uLow) && !inHeader && !inLogoBox) return;
    // « corsica-ferries.fr » héberge ses images sur « corsicaferries.com » : on compare sans tirets ni espaces,
    // et l'attribut alt (« Corsica Ferries ») compte comme preuve que le visuel est celui de la marque.
    const flat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
    const brandFlat = flat(hostBrand);
    const mentionsBrand = brandFlat.length > 2 && (flat(uLow.replace(/^[a-z]+:\/\/[^/]+/, "")).includes(brandFlat) || flat($el.attr("alt") ?? "").includes(brandFlat));
    if (/logo/.test(uLow) && !inHeader && !inLogoBox) {
      if (!mentionsBrand) return;
    }
    // Logo d'une autre marque (sous-marque, partenaire) : jamais le logo de l'entité
    if (/logo/.test(uLow) && !mentionsBrand && !inLogoBox) return;
    // Dans un en-tête, seules les images « logo » ou les toutes premières comptent : les vignettes photo d'un méga-menu ne sont pas des logos
    const looksLikePhoto = /\.(jpe?g|webp)(\?|$)/.test(uLow) && !/logo/.test(uLow);
    const isLogo = !looksLikePhoto && (inLogoBox || (inHeader && (/logo|brand|marque/.test(signature) || i < 3)) || (/logo|brand|marque/.test(signature) && mentionsBrand));
    out.push({
      url: u,
      width: Number($el.attr("width")) || undefined,
      height: Number($el.attr("height")) || undefined,
      alt: $el.attr("alt") ?? undefined,
      context: isLogo ? "logo" : $el.closest(".hero, .banner, .slider, .carousel, .thumb, section:first-of-type").length ? "hero" : "content",
      pageUrl,
    });
  });
  // background-image inline (hero)
  $("[style*='background-image']").slice(0, 8).each((_, el) => {
    const m = ($(el).attr("style") ?? "").match(/url\(["']?([^"')]+)/);
    const u = absoluteUrl(m?.[1], pageUrl);
    if (u) out.push({ url: u, context: "hero", pageUrl });
  });
  return out;
}

function pageRole(url: string, title: string): string {
  const hay = `${url} ${title}`;
  return PAGE_ROLES.find(([, re]) => re.test(hay))?.[0] ?? "other";
}

export function extractPlainPhone(text: string): string | undefined {
  const m = text.match(/(?:\+33\s*\(?0?\)?\s*|0)[1-9](?:[\s.-]?\d{2}){4}/);
  return m?.[0]?.replace(/\s+/g, " ").trim();
}

export function extractPlainEmail(text: string): string | undefined {
  for (const m of text.matchAll(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g)) {
    const email = m[0];
    if (!/example|sentry|wixpress|schema\.org|w3\.org|\.png$|\.jpg$/i.test(email)) return email;
  }
  return undefined;
}

export function resolveSubpageTitle($p: cheerio.CheerioAPI, pageUrl: string, rawTitle: string, homeTitle?: string): string {
  const cleanRaw = rawTitle.replace(/\s+/g, " ").trim();
  const cleanHome = (homeTitle ?? "").replace(/\s+/g, " ").trim();
  if (cleanRaw && cleanRaw.toLowerCase() !== cleanHome.toLowerCase()) return cleanRaw;

  const genericHeading = /^(accueil|home|nos activit[eé]s|nos services|prestations|bienvenue|navigation|menu|informations? de contact|sommaire)$/i;
  const headings = $p("main h1, main h2, article h1, article h2, .service-details h2, h1, h2")
    .map((_, el) => $p(el).text().replace(/\s+/g, " ").trim())
    .get()
    .filter((h) => h.length >= 3 && h.length <= 100 && !genericHeading.test(h) && h.toLowerCase() !== cleanHome.toLowerCase());
  if (headings.length) return headings[0];

  try {
    const segs = new URL(pageUrl).pathname.split("/").filter((s) => s && !/^\d+$/.test(s));
    const last = segs.at(-1);
    if (last) {
      const words = decodeURIComponent(last)
        .replace(/[-_]+/g, " ")
        .replace(/\bdeau\b/gi, "d'eau")
        .replace(/\bdair\b/gi, "d'air")
        .replace(/\benergies\b/gi, "énergies")
        .replace(/\belectricite\b/gi, "électricité")
        .replace(/\bcreation\b/gi, "création")
        .replace(/\brenovation\b/gi, "rénovation")
        .replace(/\bamenagement\b/gi, "aménagement")
        .replace(/\bbatiment\b/gi, "bâtiment")
        .replace(/\bchaudiere\b/gi, "chaudière")
        .replace(/\bdepannage\b/gi, "dépannage")
        .replace(/\breparation\b/gi, "réparation")
        .replace(/\ba propos\b/gi, "À propos")
        .trim();
      if (words.length >= 3) return words.charAt(0).toUpperCase() + words.slice(1);
    }
  } catch {
    /* ignore */
  }
  return cleanRaw || pageUrl;
}

function legacyMainText($: cheerio.CheerioAPI): string {
  const extractFrom = (doc: cheerio.CheerioAPI): string => {
    doc("script, style, noscript, svg, iframe, form, nav, .menu, .cookie, #cookie, [class*='cookie'], [id*='cookie']").remove();
    doc("li").each((_, el) => {
      if (!doc(el).text().trim()) doc(el).remove();
    });
    const root = doc("main").length ? doc("main") : doc("article").length ? doc("article") : doc("body");
    root.find("h1, h2, h3, h4, p, div.paragraph, tr").each((_, el) => {
      doc(el).append("\n\n");
    });
    root.find("li").each((_, el) => {
      doc(el).prepend("\n- ").append("\n");
    });
    root.find("br").replaceWith("\n");
    return root
      .text()
      .replace(/[ \t\r]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  };

  const $stripped = cheerio.load($.html());
  $stripped("header, .header, #header, .topbar, .top-bar, .header-top, .breadcrumb, .breadcrumbs, [class*='breadcrumb'], aside, .sidebar, .widget_nav_menu, footer, .footer, #footer").remove();
  const clean = extractFrom($stripped);
  if (clean.length >= 80) return clean;
  return extractFrom(cheerio.load($.html()));
}

/**
 * Texte principal d'une page : extracteur structuré (conteneur choisi par densité de liens, blocs typés).
 * Repli sur l'ancien nettoyage par sélecteurs si l'extraction ne trouve presque rien (page atypique).
 */
function mainContent($: cheerio.CheerioAPI): { text: string; sections: ContentSection[]; blocks: ContentBlock[] } {
  try {
    const ex = extractMainContent($.html());
    if (ex.text.length >= 80) return { text: ex.text, sections: sectionsByHeading(ex.blocks).slice(0, 12), blocks: ex.blocks };
  } catch {
    /* repli */
  }
  return { text: legacyMainText($), sections: [], blocks: [] };
}

export async function crawlSite(startUrl: string, opts: { maxPages?: number } = {}): Promise<CrawlResult> {
  const maxPages = opts.maxPages ?? 8;
  const empty: CrawlResult = {
    homeUrl: startUrl, ok: false, jsonLd: [], socialLinks: {}, pages: [], images: [], cssColors: [], cssColorScores: [], cssVarColors: [], fonts: [],
    textSample: "", pdfLinks: [], liveFeeds: [], faq: [], openingHours: [], events: [], products: [], isJsOnly: false,
  };
  let home: Awaited<ReturnType<typeof fetchText>>;
  try {
    home = await fetchText(startUrl, { timeoutMs: 10_000 });
  } catch (err) {
    return { ...empty, error: (err as Error).message };
  }
  const base = home.finalUrl;
  const result: CrawlResult = { ...empty, homeUrl: base, ok: true };
  const $ = cheerio.load(home.text);

  result.title = $("title").first().text().trim() || undefined;
  result.siteName = $('meta[property="og:site_name"]').attr("content") ?? undefined;
  result.description = $('meta[name="description"]').attr("content") ?? $('meta[property="og:description"]').attr("content") ?? undefined;
  result.themeColor = normalizeHex($('meta[name="theme-color"]').attr("content") ?? "") ?? undefined;
  result.generator = $('meta[name="generator"]').attr("content") ?? undefined;

  // Manifest
  const manifestHref = absoluteUrl($('link[rel="manifest"]').attr("href"), base);
  const manifestTask = manifestHref
    ? fetchJson<{ name?: string; theme_color?: string; background_color?: string; icons?: Array<{ src: string; sizes?: string }> }>(manifestHref, { timeoutMs: 5000 })
        .then((m) => {
          result.manifest = {
            name: m.name,
            theme_color: normalizeHex(m.theme_color ?? "") ?? undefined,
            background_color: normalizeHex(m.background_color ?? "") ?? undefined,
            icons: (m.icons ?? []).map((i) => absoluteUrl(i.src, manifestHref) ?? "").filter(Boolean),
          };
          for (const icon of m.icons ?? []) {
            const size = Number(icon.sizes?.split("x")[0]) || undefined;
            const u = absoluteUrl(icon.src, manifestHref);
            if (u) result.images.push({ url: u, width: size, height: size, context: "manifest_icon", pageUrl: base });
          }
        })
        .catch(() => undefined)
    : Promise.resolve();

  // JSON-LD
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      flattenJsonLd(JSON.parse($(el).contents().text()), result.jsonLd);
    } catch {
      /* JSON-LD invalide : ignoré */
    }
  });

  // Réseaux sociaux (liens de pied de page, sameAs)
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    if (!/^https?:/.test(href) || /sharer|share\?|intent\/|\/share/.test(href)) return;
    const c = classifyHost(href);
    if (c.kind === "social" && !result.socialLinks[c.network]) result.socialLinks[c.network] = href;
  });

  // Lien d'action principal (Réserver…) : seulement depuis la page d'accueil
  {
    const anchors = $("a[href]").toArray().map((el) => ({ href: $(el).attr("href") ?? "", text: $(el).text() }));
    result.bookingLink = pickBookingLink(anchors, base);
  }

  // Contacts visibles
  const tel = $('a[href^="tel:"]').first().attr("href");
  if (tel) result.phone = decodeURIComponent(tel.replace("tel:", "")).trim();
  const mail = $('a[href^="mailto:"]').first().attr("href");
  if (mail) result.email = decodeURIComponent(mail.replace("mailto:", "").split("?")[0]).trim();

  // CSS : <style> inline + 3 feuilles de style max
  let css = $("style").map((_, el) => $(el).text()).get().join("\n");
  $("[style]").slice(0, 200).each((_, el) => {
    css += `\n.inline{${$(el).attr("style")}}`;
  });
  const sheets = $('link[rel="stylesheet"]').map((_, el) => absoluteUrl($(el).attr("href"), base)).get().filter(Boolean).slice(0, 4) as string[];
  const sheetTexts = await Promise.allSettled(sheets.map((s) => fetchText(s, { timeoutMs: 5000, maxBytes: 600_000 })));
  for (const s of sheetTexts) if (s.status === "fulfilled") css += "\n" + s.value.text;
  const { colors, varColors, scores } = extractCssColors(css);
  result.cssColors = colors;
  result.cssColorScores = scores;
  result.cssVarColors = varColors;
  result.fonts = extractFonts(css, home.text);

  // Liens internes clés
  const origin = new URL(base).origin;
  const links = new Map<string, string>();
  $("a[href]").each((_, el) => {
    const u = absoluteUrl($(el).attr("href"), base);
    if (!u) return;
    const label = $(el).text().replace(/\s+/g, " ").trim();
    if (u.toLowerCase().endsWith(".pdf")) {
      if (/menu|carte|tarif|programme|brochure|planning|horaire|bulletin|plaquette|catalogue|prix/i.test(`${u} ${label}`)) result.pdfLinks.push({ url: u, label: label || u.split("/").pop() || "PDF" });
      return;
    }
    if (!u.startsWith(origin)) return;
    const clean = u.split("#")[0];
    if (clean === base || clean === origin + "/" || links.has(clean)) return;
    if (pageRole(clean, label) !== "other") links.set(clean, label);
  });

  const homeImages = extractImages($, base, true);
  result.images.push(...homeImages);
  const homeContent = mainContent($);
  const homeText = homeContent.text;
  if (!result.phone) result.phone = extractPlainPhone($.text());
  if (!result.email) result.email = extractPlainEmail($.text());
  result.isJsOnly = homeText.length < 200 && /__next|ng-version|data-reactroot|id="app"|id="root"/.test(home.text);
  result.pages.push({ url: base, title: result.title ?? "Accueil", role: "home", textExcerpt: homeText.slice(0, 2400), sections: homeContent.sections });
  const pageBlocks: Array<{ page: number; blocks: ContentBlock[]; fullText: number }> = [{ page: result.pages.length - 1, blocks: homeContent.blocks, fullText: homeText.length }];
  let sample = homeText.slice(0, 3500);

  // Pages prioritaires : une par rôle d'abord
  const byRole = new Map<string, string>();
  for (const [u, label] of links) {
    const role = pageRole(u, label);
    if (!byRole.has(role)) byRole.set(role, u);
  }
  const queue = [...byRole.values(), ...[...links.keys()].filter((u) => ![...byRole.values()].includes(u))].slice(0, maxPages - 1);
  const [pages, feeds] = await Promise.all([
    Promise.allSettled(queue.map((u) => fetchText(u, { timeoutMs: 6000, maxBytes: 1_000_000 }).then((r) => ({ u, r })))),
    probeFeeds($, base, home.text),
    manifestTask,
  ]);
  result.liveFeeds = feeds;
  for (const p of pages) {
    if (p.status !== "fulfilled") continue;
    const { u, r } = p.value;
    const $p = cheerio.load(r.text);
    const rawTitle = $p("title").first().text().trim() || text($p, "h1") || u;
    const title = resolveSubpageTitle($p, u, rawTitle, result.title);
    $p('script[type="application/ld+json"]').each((_, el) => {
      try {
        flattenJsonLd(JSON.parse($p(el).contents().text()), result.jsonLd);
      } catch {
        /* ignore */
      }
    });
    $p("a[href]").each((_, el) => {
      const pu = absoluteUrl($p(el).attr("href"), u);
      const label = $p(el).text().replace(/\s+/g, " ").trim();
      if (pu?.toLowerCase().endsWith(".pdf") && /menu|carte|tarif|programme|brochure|planning|horaire|plaquette|catalogue|prix/i.test(`${pu} ${label}`)) {
        if (!result.pdfLinks.some((l) => l.url === pu)) result.pdfLinks.push({ url: pu, label: label || "PDF" });
      }
    });
    if (!result.phone) {
      const t = $p('a[href^="tel:"]').first().attr("href");
      if (t) result.phone = decodeURIComponent(t.replace("tel:", "")).trim();
    }
    if (!result.email) {
      const m = $p('a[href^="mailto:"]').first().attr("href");
      if (m) result.email = decodeURIComponent(m.replace("mailto:", "").split("?")[0]).trim();
    }
    result.images.push(...extractImages($p, u, false));
    const { text: body, sections, blocks } = mainContent($p);
    if (!result.phone) result.phone = extractPlainPhone(body);
    if (!result.email) result.email = extractPlainEmail(body);
    const role = pageRole(u, title);
    result.pages.push({ url: u, title, role, textExcerpt: body.slice(0, 2400), sections });
    pageBlocks.push({ page: result.pages.length - 1, blocks, fullText: body.length });
    sample += "\n" + body.slice(0, 2000);
  }
  // Boilerplate de site : blocs identiques sur la plupart des pages (encart « En un clic », bandeau d'actus…)
  const withBlocks = pageBlocks.filter((p) => p.blocks.length > 0);
  if (withBlocks.length >= 3) {
    const filtered = removeSharedBoilerplate(withBlocks.map((p) => p.blocks));
    sample = "";
    const emptied = new Set<number>();
    withBlocks.forEach((p, i) => {
      const text = renderText(filtered[i]);
      const pg = result.pages[p.page];
      pg.textExcerpt = text.slice(0, 2400);
      pg.sections = sectionsByHeading(filtered[i]).slice(0, 12);
      // Page réduite à l'encart commun du site (page de menu) : elle n'a pas de contenu propre à citer
      if (text.length < 80) emptied.add(p.page);
    });
    result.pages = result.pages.filter((pg, idx) => pg.role === "home" || !emptied.has(idx));
    for (const pg of result.pages) sample += "\n" + pg.textExcerpt.slice(0, 2000);
    if (!result.phone) result.phone = extractPlainPhone(sample);
    if (!result.email) result.email = extractPlainEmail(sample);
  }
  result.textSample = sample.trim().slice(0, 9000);

  // Exploitation du JSON-LD
  for (const o of result.jsonLd) {
    const types = typeOf(o);
    if (types.some((t) => /LocalBusiness|Organization|Restaurant|Store|Hotel|GovernmentOrganization|SportsClub|NGO|Bakery|CafeOrCoffeeShop|BeautySalon|HealthAndBeautyBusiness|ProfessionalService|Corporation/.test(t))) {
      const sameAs = Array.isArray(o.sameAs) ? o.sameAs : o.sameAs ? [o.sameAs] : [];
      for (const s of sameAs.map(String)) {
        const c = classifyHost(s);
        if (c.kind === "social" && !result.socialLinks[c.network]) result.socialLinks[c.network] = s;
      }
      if (!result.phone && o.telephone) result.phone = String(o.telephone);
      if (!result.email && o.email) result.email = String(o.email).replace("mailto:", "");
      const addr = o.address as Record<string, unknown> | undefined;
      if (addr && typeof addr === "object" && !result.address) {
        result.address = [addr.streetAddress, addr.postalCode, addr.addressLocality].filter(Boolean).join(" ");
      }
      const geo = o.geo as Record<string, unknown> | undefined;
      if (geo && Number(geo.latitude) && Number(geo.longitude)) result.geo = { lat: Number(geo.latitude), lng: Number(geo.longitude) };
      if (o.openingHoursSpecification) result.openingHours.push(...formatOpeningSpec(o.openingHoursSpecification));
      else if (o.openingHours) result.openingHours.push(...(Array.isArray(o.openingHours) ? o.openingHours.map(String) : [String(o.openingHours)]));
      const logo = typeof o.logo === "string" ? o.logo : (o.logo as Record<string, unknown> | undefined)?.url;
      if (logo) {
        const u = absoluteUrl(String(logo), base);
        if (u) result.images.push({ url: u, context: "logo", pageUrl: base });
      }
    }
    if (types.includes("FAQPage")) {
      const items = Array.isArray(o.mainEntity) ? o.mainEntity : [o.mainEntity];
      for (const q of items as Array<Record<string, unknown>>) {
        const ans = (q?.acceptedAnswer as Record<string, unknown> | undefined)?.text;
        if (q?.name && ans) result.faq.push({ question: String(q.name), answer: cheerio.load(String(ans)).text().trim(), sourceUrl: base });
      }
    }
    if (types.some((t) => /Event$/.test(t)) && o.name && o.startDate) {
      const loc = o.location as Record<string, unknown> | undefined;
      result.events.push({
        title: String(o.name),
        startsAt: String(o.startDate),
        endsAt: o.endDate ? String(o.endDate) : undefined,
        location: loc && typeof loc === "object" ? String(loc.name ?? "") : undefined,
        description: o.description ? String(o.description).slice(0, 400) : undefined,
        sourceUrl: o.url ? String(o.url) : base,
        imageUrl: typeof o.image === "string" ? o.image : undefined,
      });
    }
    if (types.includes("Product") && o.name) {
      const offers = (Array.isArray(o.offers) ? o.offers[0] : o.offers) as Record<string, unknown> | undefined;
      result.products.push({
        title: String(o.name),
        price: offers?.price ? `${offers.price} ${offers.priceCurrency ?? "€"}` : undefined,
        imageUrl: typeof o.image === "string" ? o.image : Array.isArray(o.image) ? String(o.image[0]) : undefined,
        url: o.url ? String(o.url) : undefined,
        description: o.description ? String(o.description).slice(0, 300) : undefined,
      });
    }
  }
  result.openingHours = [...new Set(result.openingHours)].slice(0, 7);
  return result;
}
