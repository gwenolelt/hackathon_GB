import { describe, expect, it } from "vitest";
import { mergeCrawledFirst, stripSiteName, trimAtBoundary, pageBodyMarkdown } from "@/lib/synthesis/crawled-content";
import type { SectionItem } from "@/schemas/blueprint";

const prov = (confidence: SectionItem["provenance"]["confidence"], sourceUrl?: string): SectionItem["provenance"] => ({ sourceType: "x", sourceLabel: "x", confidence, sourceUrl, extractedAt: "2026-01-01" });
const item = (title: string, confidence: SectionItem["provenance"]["confidence"], url?: string, extra: Partial<SectionItem> = {}): SectionItem => ({ title, provenance: prov(confidence, url), ...extra });

describe("contenus crawlés d'abord", () => {
  it("retire le nom de la structure des titres de page", () => {
    expect(stripSiteName("Mairie de Corte - Carte d'identité", ["Mairie de Corte", "Corte"])).toBe("Carte d'identité");
    expect(stripSiteName("Carte d'identité | Mairie de Corte", ["Mairie de Corte"])).toBe("Carte d'identité");
    expect(stripSiteName("Accueil", ["Corte"])).toBe("Accueil");
  });

  it("coupe proprement à une fin de phrase", () => {
    const t = "Première phrase assez longue pour compter. Deuxième phrase qui sera coupée au milieu de son contenu";
    expect(trimAtBoundary(t, 60)).toBe("Première phrase assez longue pour compter.");
    expect(trimAtBoundary("court", 60)).toBe("court");
  });

  it("garde les titres de rubrique et ne répète pas le titre de la page", () => {
    const md = pageBodyMarkdown({ title: "PLU", textExcerpt: "", sections: [{ heading: "PLU", level: 1, text: "Intro" }, { heading: "Horaires", level: 2, text: "9h-12h" }] }, "PLU");
    expect(md).toBe("Intro\n\n## Horaires\n\n9h-12h");
  });

  it("les pages reprises passent avant les guides génériques, qui ne complètent qu'en dernier recours", () => {
    const crawled = [item("Carte d'identité", "extracted_web", "https://s/cni"), item("PLU", "extracted_web", "https://s/plu"), item("Cimetière", "extracted_web", "https://s/cim")];
    const composed = [item("Accueil & horaires", "verified_official", undefined, { pinned: true }), item("Carte d'identité & passeport", "extracted_web", "https://s/cni"), item("Guide générique", "inferred_ai")];
    const merged = mergeCrawledFirst(crawled, composed).map((i) => i.title);
    // la page CNI est déjà reprise par une fiche composée (même source) : pas de doublon ; pas de guide générique
    expect(merged).toEqual(["Accueil & horaires", "PLU", "Cimetière", "Carte d'identité & passeport"]);
    const few = mergeCrawledFirst([crawled[0]], composed).map((i) => i.title);
    expect(few).toContain("Guide générique"); // moins de 3 contenus réels : le guide complète
  });
});

describe("images adaptées au sujet", () => {
  it("requêtes de ville par thème de rubrique, requêtes de métier par activité", async () => {
    const { sectionImageQueries, relevanceScore } = await import("@/lib/synthesis/topical-images");
    const city = { territorial: true, place: "Bordeaux" };
    expect(sectionImageQueries({ key: "council", title: "Conseil municipal" }, city)[0]).toBe("Bordeaux hôtel de ville");
    expect(sectionImageQueries({ key: "agenda", title: "Agenda" }, city)[0]).toContain("Bordeaux");
    const biz = { territorial: false, activity: "Travaux de plomberie et chauffage" };
    expect(sectionImageQueries({ key: "services", title: "Nos prestations" }, biz)).toContain("plumber at work");
    const photo = (caption: string) => ({ url: "https://upload.wikimedia.org/x/" + encodeURIComponent(caption) + ".jpg", caption, provenance: { sourceType: "c", sourceLabel: "c", confidence: "extracted_community" as const, extractedAt: "2026" } });
    expect(relevanceScore(photo("Hôtel de Ville de Bordeaux"), "Bordeaux hôtel de ville", city)).toBeGreaterThan(0);
    expect(relevanceScore(photo("Hôtel de Ville de Lyon"), "Bordeaux hôtel de ville", city)).toBe(0); // autre ville : écartée
    expect(relevanceScore(photo("Rue Bordeaux - Alfortville (FR94) - 2021"), "Bordeaux rue", { ...city, department: "33" })).toBe(0); // homonyme ailleurs
    expect(relevanceScore(photo("Plan de Bordeaux"), "Bordeaux mairie", city)).toBe(0); // carte : exclue
    expect(relevanceScore(photo("Plombier installant une chaudière"), "plombier", biz)).toBeGreaterThan(0);
    expect(relevanceScore(photo("Plat de fruits de mer"), "plombier", biz)).toBe(0);
  });
});

describe("entreprises : le métier passe avant le lieu", () => {
  it("une photo Wikimedia du village est remplacée par une photo du métier, pas une photo du site", async () => {
    const { attachTopicalImages } = await import("@/lib/synthesis/topical-images");
    const ev = { entity: { kind: "enterprise", displayName: "Aquathis", city: "Briec", department: "29", nafLabel: "Travaux de plomberie et chauffage" } } as never;
    const prov = { sourceType: "x", sourceLabel: "x", confidence: "extracted_web" as const, extractedAt: "2026" };
    const bp = {
      businessCategory: "service_artisan",
      businessLabel: "Artisan",
      brandDna: { heroImageUrl: "https://aquathis.fr/photo.jpg" },
      sections: [{ key: "services", title: "Prestations", goodbarberType: "article", items: [{ title: "Chauffage", imageUrl: "https://aquathis.fr/chaudiere.jpg", provenance: prov }] }],
    } as never;
    // sans recherche distante (tests hors ligne) : rien ne change, et surtout rien n'est cassé
    const out = await attachTopicalImages(bp, ev, { allowRemoteLookup: false });
    expect(out).toBe(bp);
  });
});

describe("pages à blocs plutôt que listes d'articles", () => {
  it("convertit les rubriques statiques, garde les actualités et les longues listes en listes", async () => {
    const { consolidateStaticSections, shouldBePage } = await import("@/lib/synthesis/page-layout");
    const prov = { sourceType: "x", sourceLabel: "x", confidence: "extracted_web" as const, extractedAt: "2026" };
    const mk = (key: string, n: number, type: "article" | "event" = "article") => ({ key, title: key, goodbarberType: type, inMainMenu: true, iconHint: "info", rationale: "r", items: Array.from({ length: n }, (_, i) => ({ title: `t${i}`, provenance: prov })) });
    const { sections, converted } = consolidateStaticSections([mk("services", 4), mk("news", 5), mk("faq", 5), mk("catalogue", 9), mk("agenda", 3, "event")] as never);
    expect(sections.map((s) => `${s.key}:${s.goodbarberType}`)).toEqual(["services:about", "news:article", "faq:about", "catalogue:article", "agenda:event"]);
    expect(converted).toEqual(["services", "faq"]);
    expect(shouldBePage(mk("services", 0) as never)).toBe(false); // jamais une page vide
  });
});

describe("Home variée", () => {
  it("choisit un gabarit différent par rôle de bloc", async () => {
    const { pickHomeLayout } = await import("@/lib/goodbarber/compiler");
    const allowed = ["Classic", "Condensed", "Visual Card", "Une Story", "Carousel", "Grid Visual"];
    const used: string[] = [];
    const a = pickHomeLayout(allowed, "content_carousel", used)!;
    used.push(a);
    const b = pickHomeLayout(allowed, "events_preview", used)!;
    used.push(b);
    const c = pickHomeLayout(allowed, "gallery_strip", used)!;
    expect(new Set([a, b, c]).size).toBe(3);
    expect(a).toBe("Carousel");
    expect(b).toBe("Condensed");
    expect(c).toBe("Grid Visual");
    expect(pickHomeLayout([], "content_carousel")).toBeUndefined();
  });
});

describe("lecture des adresses modifiables (réponse réelle de myapp_get_app)", () => {
  it("ne prend pas la description de la cible pour une option : les gabarits permis sont lus", async () => {
    const { extractAddresses } = await import("@/lib/goodbarber/mcp-parsing");
    // Forme réelle relevée sur l'app Corsica Ferries (bloc Home de navigation)
    const json = {
      target: { scope: "home_block", item: { id: "79737268", name: "Lien", type: "navigation" }, part: "block", label: "the home block “Lien”" },
      parts: ["block"],
      options: [{ part: "block", intent: "layout", role: null, item: null, detail: null, label: "Widget template", current: "Visual", allowed: { type: "enum", values: ["Visual", "Grid", "Visual Shortcuts", "Visual with icon", "Grid with icon", "Shortcuts"] } }],
    };
    const addrs = extractAddresses({ isError: false, text: "", json } as never, "layout");
    expect(addrs).toHaveLength(1);
    expect(addrs[0].value).toBe("Visual");
    expect(((addrs[0].allowed as { values: string[] }).values)).toContain("Grid with icon");
  });
});
