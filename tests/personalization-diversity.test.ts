import { describe, expect, it } from "vitest";
import { AppBlueprintSchema } from "@/schemas/blueprint";
import { DiscoveryEvidenceSchema, type DiscoveryEvidence } from "@/schemas/evidence";
import { generateBlueprint } from "@/lib/synthesis/blueprint-generator";
import { compileBlueprint, DryRunCaller, pickHomeLayout, pickTemplate } from "@/lib/goodbarber/compiler";
import { buildAccessiblePalette, paletteFromSeed } from "@/lib/discovery/wcag-palette";
import { sectionImageQueries } from "@/lib/synthesis/topical-images";

function makeEvidence(overrides: {
  id: string;
  kind: "enterprise" | "association" | "public_body";
  displayName: string;
  city: string;
  nafCode: string;
  nafLabel: string;
  description: string;
  pages?: Array<{ url: string; title: string; role: "home" | "menu" | "about" | "contact" | "news" | "other"; textExcerpt: string }>;
  population?: number;
  assetsCount?: number;
  addressForm?: "vous" | "tu";
  presenceLevel?: 0 | 1 | 2 | 3;
}): DiscoveryEvidence {
  const assets = Array.from({ length: overrides.assetsCount ?? 2 }, (_, i) => ({
    url: `https://cdn.example.org/${overrides.id}/img-${i}.jpg`,
    roleHint: i === 0 ? ("hero_banner" as const) : ("gallery_item" as const),
    width: 1200,
    height: 800,
    qualityScore: 85,
    provenance: { sourceType: "website", sourceLabel: "Site", confidence: "extracted_web" as const, extractedAt: "2026-12-10T10:00:00Z" },
  }));
  return DiscoveryEvidenceSchema.parse({
    runId: `run_${overrides.id}`,
    entity: {
      id: overrides.id,
      kind: overrides.kind,
      displayName: overrides.displayName,
      legalName: overrides.displayName.toUpperCase(),
      city: overrides.city,
      postalCode: "75000",
      nafCode: overrides.nafCode,
      nafLabel: overrides.nafLabel,
      siren: overrides.id,
      inseeCode: overrides.kind === "public_body" ? "75056" : undefined,
      population: overrides.population,
      activeStatus: "active",
      openEstablishmentsCount: 1,
      address: `10 rue Principale ${overrides.city}`,
      coordinates: { lat: 48.85, lng: 2.35 },
      officialLabels: [],
      rawSource: "sirene",
    },
    onlinePresenceLevel: overrides.presenceLevel ?? 2,
    officialData: {
      establishments: [{ name: overrides.displayName, address: `10 rue Principale ${overrides.city}`, lat: 48.85, lng: 2.35 }],
      provenance: [],
    },
    webData: {
      officialUrl: `https://${overrides.id}.example.fr`,
      socialLinks: {},
      description: overrides.description,
      pagesSummary: overrides.pages ?? [],
      schemaOrgObjects: [],
      liveFeeds: [],
      pdfExtracts: [],
      faq: [],
      openingHoursWeb: ["Lundi - Vendredi : 09:00-18:00"],
      phoneWeb: "01 23 45 67 89",
    },
    communityData: { praisedStrengths: [], recurringQuestions: [] },
    localContext: { nearbyPois: [], heritagePlaces: [], upcomingEvents: [] },
    visualRaw: { extractedColorsHex: ["#225588"], detectedFonts: ["Poppins"], candidateAssets: assets },
    toneOfVoice: { addressForm: overrides.addressForm ?? "vous", formality: "warm_professional", emojiUsage: "none", languages: ["fr"], signatureKeywords: [] },
    sourcesLog: [],
  });
}

describe("Diversité & personnalisation entre applications", () => {
  it("produit des applications distinctes pour deux entités du même secteur (restaurants)", async () => {
    const pizzeriaEv = makeEvidence({
      id: "111222333",
      kind: "enterprise",
      displayName: "Trattoria Bella Napoli",
      city: "Lyon",
      nafCode: "56.10A",
      nafLabel: "Restauration traditionnelle",
      description: "Pizzas au feu de bois et pasta artisanale au cœur de Lyon.",
      assetsCount: 7,
      addressForm: "tu",
      pages: [
        { url: "https://napoli.fr/carte", title: "Nos pizzas au feu de bois", role: "menu", textExcerpt: "Pizzas napolitaines, pâte maturée 48h, burrata des Pouilles et tiramisu maison." },
      ],
    });
    const brasserieEv = makeEvidence({
      id: "444555666",
      kind: "enterprise",
      displayName: "Brasserie du Palais",
      city: "Bordeaux",
      nafCode: "56.10A",
      nafLabel: "Restauration traditionnelle",
      description: "Brasserie de terroir, plats mijotés et vins régionaux.",
      assetsCount: 1,
      presenceLevel: 1,
      addressForm: "vous",
      pages: [
        { url: "https://palais.fr/ardoise", title: "L'ardoise du chef", role: "menu", textExcerpt: "Cuisine traditionnelle de brasserie, entrecôte bordelaise et canelés maison." },
      ],
    });

    const bp1 = await generateBlueprint(pizzeriaEv, { useLlm: false, allowRemoteLookup: false });
    const bp2 = await generateBlueprint(brasserieEv, { useLlm: false, allowRemoteLookup: false });

    expect(bp1.sections.map((s) => s.title)).not.toEqual(bp2.sections.map((s) => s.title));
    expect(bp1.homeBlocks.map((b) => `${b.kind}:${b.title}`)).not.toEqual(bp2.homeBlocks.map((b) => `${b.kind}:${b.title}`));
    expect(bp1.goodbarberTarget.layoutVariant).not.toBe(bp2.goodbarberTarget.layoutVariant);
    expect(bp1.goodbarberTarget.secondaryFolderName).toBeTruthy();
    expect(bp1.goodbarberTarget.designSignature).toBeTruthy();
  });

  it("personnalise selon la spécialité pour deux artisans (plomberie vs électricité)", async () => {
    const plombierEv = makeEvidence({
      id: "398877340",
      kind: "enterprise",
      displayName: "Aquathis",
      city: "Briec",
      nafCode: "43.22A",
      nafLabel: "Travaux d'installation d'eau et de gaz",
      description: "Installation de pompes à chaleur, plomberie et chauffage sanitaire.",
    });
    const elecEv = makeEvidence({
      id: "987654321",
      kind: "enterprise",
      displayName: "Volt Provence",
      city: "Avignon",
      nafCode: "43.21A",
      nafLabel: "Travaux d'installation électrique",
      description: "Électricité générale, tableaux électriques et bornes de recharge.",
    });

    const bp1 = await generateBlueprint(plombierEv, { useLlm: false, allowRemoteLookup: false });
    const bp2 = await generateBlueprint(elecEv, { useLlm: false, allowRemoteLookup: false });

    const s1 = bp1.sections.find((s) => s.key === "services")!;
    const s2 = bp2.sections.find((s) => s.key === "services")!;
    expect(s1.title).not.toBe(s2.title);
    const faq1 = bp1.sections.find((s) => s.key === "faq")!;
    const faq2 = bp2.sections.find((s) => s.key === "faq")!;
    expect(faq1.items.map((i) => i.title)).not.toEqual(faq2.items.map((i) => i.title));
  });

  it("varie les applications de deux communes distinctes et reste 100 % déterministe", async () => {
    const c1 = makeEvidence({
      id: "212000046",
      kind: "public_body",
      displayName: "Commune d'Ajaccio",
      city: "Ajaccio",
      population: 75000,
      nafCode: "84.11Z",
      nafLabel: "Administration publique générale",
      description: "Portail de la Ville d'Ajaccio, capitale de la Corse-du-Sud.",
      assetsCount: 6,
    });
    const c2 = makeEvidence({
      id: "212000999",
      kind: "public_body",
      displayName: "Commune de Zonza",
      city: "Zonza",
      population: 2800,
      nafCode: "84.11Z",
      nafLabel: "Administration publique générale",
      description: "Village de montagne et littoral de l'Alta Rocca.",
      assetsCount: 1,
      presenceLevel: 1,
    });

    const bpA = await generateBlueprint(c1, { useLlm: false, allowRemoteLookup: false, pageLayout: false });
    const bpAReplay = await generateBlueprint(c1, { useLlm: false, allowRemoteLookup: false, pageLayout: false });
    const bpB = await generateBlueprint(c2, { useLlm: false, allowRemoteLookup: false, pageLayout: false });

    expect(bpA.sections.map((s) => s.title)).toEqual(bpAReplay.sections.map((s) => s.title));
    expect(bpA.goodbarberTarget.layoutVariant).toBe(bpAReplay.goodbarberTarget.layoutVariant);
    expect(bpA.sections.map((s) => s.title)).not.toEqual(bpB.sections.map((s) => s.title));
    expect(bpA.sections.find((s) => s.key === "services")!.items.map((i) => i.title)).not.toEqual(
      bpB.sections.find((s) => s.key === "services")!.items.map((i) => i.title),
    );
  });

  it("adapte les gabarits GoodBarber dans compiler.ts (Visual Cards / MapView, jamais Grid carré sur la Home)", () => {
    const allowedGalleryHome = ["Grid", "Visual Cards", "Classic Horizontal"];
    expect(pickHomeLayout(allowedGalleryHome, "gallery_strip", [], { variant: "visual_grid" })).toBe("Visual Cards");
    expect(pickHomeLayout(allowedGalleryHome, "gallery_strip", ["Visual Cards"], { variant: "visual_grid" })).toBe("Classic Horizontal");

    const allowedMapHome = ["Enriched", "Visual", "Visual Cards", "Immersive Card Banner", "MapView"];
    expect(pickHomeLayout(allowedMapHome, "map_preview", [], { variant: "compact_utility" })).toBe("MapView");

    const allowedList = ["Visual Card", "Une Story", "Grid Visual", "Enriched Classic", "Condensed"];
    expect(pickTemplate(allowedList, true, { variant: "editorial_story" })).toBe("Une Story");
    expect(pickTemplate(allowedList, true, { variant: "visual_grid" })).toBe("Grid Visual");
    expect(pickTemplate(allowedList, false, { variant: "compact_utility" })).toBe("Condensed");
  });

  it("reste rétrocompatible avec les anciens AppBlueprint sans champs de variante", () => {
    const legacy = {
      runId: "legacy_1",
      version: 1,
      appName: "Legacy App",
      tagline: "Accroche",
      locale: "fr",
      businessCategory: "default",
      businessLabel: "Activité",
      onlinePresenceLevel: 1,
      presenceStrategy: "Stratégie",
      goodbarberTarget: {
        appType: "content",
        starter: "services",
        register: "neutral",
        recommendedMenuType: "tab_bar",
        proposeRequest: "req",
        dropPagesHint: [],
      },
      brandDna: {
        palette: buildAccessiblePalette(paletteFromSeed("#225588")),
        fontHeading: "Poppins",
        fontBody: "Inter",
        galleryUrls: [],
        monogramText: "LA",
        isNoBrandRescue: false,
        aestheticRegister: "neutral",
      },
      toneOfVoice: { addressForm: "vous", formality: "warm_professional", emojiUsage: "none", languages: ["fr"], signatureKeywords: [] },
      homeBlocks: [{ order: 1, kind: "hero", title: "Legacy App" }],
      sections: [],
      liveFeeds: [],
      retentionPack: { suggestedPushes: [] },
      shadowUxAudit: { personas: [], summary: "ok" },
      personalizationScore: { total: 50, breakdown: { official: 10, brandVisual: 10, mobileStructure: 10, realContent: 10, localAndLive: 10 }, gapPrompts: [] },
      copilotLog: [],
      synthesisMode: "deterministic",
    };
    expect(AppBlueprintSchema.safeParse(legacy).success).toBe(true);
  });

  it("purge le template GoodBarber existant (side_menu -> floating_tab_bar, <= 3 onglets, 0 erreur Home, preview Home)", async () => {
    const corsicaEv = makeEvidence({
      id: "496320151",
      kind: "enterprise",
      displayName: "Corsica Ferries",
      city: "Bastia",
      nafCode: "50.10Z",
      nafLabel: "Transports par eau",
      description: "Traversées maritimes en ferry vers la Corse et la Sardaigne.",
      presenceLevel: 1,
    });
    corsicaEv.visualRaw.themeColor = "#F6E300";
    corsicaEv.visualRaw.extractedColorsHex = ["#252B6A", "#FFFFFF", "#FFED00"];
    corsicaEv.visualRaw.detectedFonts = ["Montserrat", "iconfont", "Market Pro", "Noto Sans JP"];

    // Fix faux-positif "tran-SPORT-s" : jamais de requête "salle de sport" pour Transports par eau
    const imgQueries = sectionImageQueries({ key: "services", title: "Nos services" }, { territorial: false, activity: "Transports par eau Corsica Ferries" });
    expect(imgQueries.join(" ")).not.toMatch(/salle de sport|football/i);
    expect(imgQueries.join(" ")).toMatch(/ferry/i);

    const bp = await generateBlueprint(corsicaEv, { useLlm: false, allowRemoteLookup: false });
    // Reprend les vraies couleurs et polices scrapées du site (#F6E300 jaune + #252B6A bleu marine + Montserrat)
    expect(bp.brandDna.palette.raw.primary).toBe("#F6E300");
    expect(bp.brandDna.palette.raw.secondary).toBe("#252B6A");
    expect(bp.brandDna.fontHeading).toBe("Montserrat");
    expect(bp.brandDna.fontBody).toBe("Montserrat");
    // Menu épuré : au plus 3 onglets principaux (+ Accueil) et pas de side_menu
    expect(bp.sections.filter((s) => s.inMainMenu).length).toBeLessThanOrEqual(3);
    expect(bp.goodbarberTarget.recommendedMenuType).not.toBe("side_menu");
    // La rubrique principale reste en article pour s'afficher en cartes visuelles sur la Home
    expect(bp.sections.find((s) => s.key === "services")?.goodbarberType).toBe("article");

    const caller = new DryRunCaller();
    const orig = caller.callTool.bind(caller);
    let currentMockMenu = "side_menu";
    caller.callTool = async (name, args) => {
      if (name === "myapp_change" && ((args.changes as Array<{ intent?: string; value?: string }>)?.[0]?.intent === "menu_type")) {
        currentMockMenu = String((args.changes as Array<{ value?: string }>)[0].value);
      }
      if (name === "myapp_get_app" && !args.target && args.app) {
        return {
          isError: false,
          text: "",
          json: {
            app: { id: "4661799", name: "School Demo", menu_type: currentMockMenu },
            pages: [
              { id: "1", name: "Home", type: "home", published: true, in_menu: false, menu_items: ["m_home"] },
              { id: "2", name: "Staff room", type: "articles", published: true, in_menu: true, menu_items: ["m_staff"] },
              { id: "3", name: "Découvrir", type: "folder", published: true, in_menu: true, menu_items: ["m_folder"] },
              { id: "4", name: "My account", type: "profile", published: true, in_menu: true, menu_items: ["m_profile"] },
              { id: "90", name: "Terms and conditions of Service", type: "terms", published: true, in_menu: false, menu_items: [] },
              { id: "91", name: "Privacy policy", type: "terms", published: true, in_menu: false, menu_items: [] },
            ],
            menu: {
              zones: {
                menu_main: [
                  { id: "m_home", type: "link", page: "1", name: "Home", label: "Home" },
                  { id: "m_profile", type: "link", page: "4", name: "My account", label: "My account" },
                  { id: "otherMenu", type: "other" },
                ],
              },
            },
            home_blocks: [
              { id: "b1", name: "Hero", type: "navigation" },
              { id: "b_green_menu", name: "Lien", type: "navigation" },
              { id: "b_legal", name: "Legal links", type: "legal" },
            ],
          },
        };
      }
      const tgt = args.target as { scope?: string; item?: string; part?: string } | undefined;
      if (name === "myapp_get_app" && tgt?.scope === "home_block" && tgt.item === "b1" && args.intent === "layout") {
        return {
          isError: false,
          text: "",
          json: {
            options: [{ part: "block", intent: "layout", label: "Widget template", current: "Big slideshow", allowed: { type: "enum", values: ["Visual", "Big slideshow", "Shortcuts"] } }],
            elements: [{ part: "block", kind: "link", elements: [{ ref: "link:Corsica Ferries" }, { ref: "link:Families" }, { ref: "link:Lunch menu" }, { ref: "link:Open day" }] }],
          },
        };
      }
      if (name === "myapp_get_app" && tgt?.scope === "home_block" && tgt.item === "b_legal" && args.intent === "colors") {
        return {
          isError: false,
          text: "",
          json: {
            options: [
              { part: "block", intent: "colors", role: "backgrounds", item: "widget.background", detail: "color", label: "Widget background", current: "#1E6344" },
              { part: "block", intent: "colors", role: "titles", item: "link_title", detail: "color", label: "Link title", current: "#1D1B0A" },
              { part: "block", intent: "colors", role: "borders", item: "separator", detail: "color", label: "Separator", current: "#88C9A9" },
            ],
          },
        };
      }
      return orig(name, args);
    };

    const existingToolDefs = [
      "myapp_get_app", "myapp_get_preview", "myapp_change", "myapp_add", "myapp_remove",
      "content_get", "content_add", "content_remove",
    ].map((name) => ({
      name,
      inputSchema: {
        type: "object",
        properties: Object.fromEntries([
          ...(/^myapp_/.test(name) ? ["app"] : []),
          "type", "target", "changes", "add", "device", "page", "section_type", "category_ids", "per_page",
          "title", "blocks", "content_id", "with_blocks", "intent", "include", "query",
        ].map((k) => [k, {}])),
      },
    }));

    const report = await compileBlueprint(bp, caller, {
      dryRun: true,
      skipStudio: true,
      toolDefs: existingToolDefs,
      verifyImage: async (u) => u.startsWith("https://"),
    });

    expect(report.counts.failedCalls).toBe(0);
    // Bascule effective du menu_type avec lecture préalable intent: "menu_type"
    const menuTypeRead = caller.calls.find((c) => c.name === "myapp_get_app" && (c.args.target as { scope?: string })?.scope === "menu" && c.args.intent === "menu_type");
    expect(menuTypeRead).toBeDefined();
    const menuTypeChange = caller.calls.find((c) => c.name === "myapp_change" && ((c.args.changes as Array<{ intent?: string }>)[0]?.intent === "menu_type"));
    expect((menuTypeChange?.args.changes as Array<{ value?: string }>)[0]?.value).toMatch(/tab_bar/);

    // Sur floating_tab_bar : My account est sorti du menu via intent: "order", value: { menu: false } (sans myapp_remove refusé sur menu_item)
    const movedOutOfMenu = caller.calls
      .filter((c) => c.name === "myapp_change" && (c.args.target as { scope?: string })?.scope === "page" && ((c.args.changes as Array<{ intent?: string; value?: { menu?: boolean } }>)[0]?.intent === "order") && ((c.args.changes as Array<{ value?: { menu?: boolean } }>)[0]?.value?.menu === false))
      .map((c) => (c.args.target as { page?: string }).page);
    expect(movedOutOfMenu).toContain("4");
    expect(caller.calls.filter((c) => c.name === "myapp_remove" && (c.args.target as { scope?: string })?.scope === "menu_item")).toHaveLength(0);

    // 1. Le second menu vert de raccourcis ("b_green_menu") est supprimé de la Home
    const removedBlocks = caller.calls
      .filter((c) => c.name === "myapp_remove" && (c.args.target as { scope?: string; element?: string })?.scope === "home_block" && !(c.args.target as { element?: string }).element)
      .map((c) => (c.args.target as { item?: string }).item);
    expect(removedBlocks).toContain("b_green_menu");

    // 2. Plus de slider multi-slides sur le Hero ("b1") : layout "Visual" et suppression des slides 2..4 (seule la 1re slide conservée)
    const heroLayoutChange = caller.calls.find(
      (c) => c.name === "myapp_change" && (c.args.target as { scope?: string; item?: string })?.scope === "home_block" && (c.args.target as { item?: string }).item === "b1" && ((c.args.changes as Array<{ intent?: string }>)[0]?.intent === "layout"),
    );
    expect((heroLayoutChange?.args.changes as Array<{ value?: string }>)[0]?.value).toBe("Visual");
    const removedHeroSlides = caller.calls
      .filter((c) => c.name === "myapp_remove" && (c.args.target as { scope?: string; item?: string; element?: string })?.scope === "home_block" && (c.args.target as { item?: string }).item === "b1" && Boolean((c.args.target as { element?: string }).element))
      .map((c) => (c.args.target as { element?: string }).element);
    expect(removedHeroSlides).toEqual(["link:Families", "link:Lunch menu", "link:Open day"]);

    // 3. Le bloc Legal links ("b_legal") passe du vert foncé #1E6344 illisible à une carte blanche #FFFFFF lisible
    const legalColorChange = caller.calls.find(
      (c) => c.name === "myapp_change" && (c.args.target as { scope?: string; item?: string })?.scope === "home_block" && (c.args.target as { item?: string }).item === "b_legal" && ((c.args.changes as Array<{ intent?: string }>)[0]?.intent === "colors"),
    );
    expect(legalColorChange).toBeDefined();
    const legalBg = (legalColorChange?.args.changes as Array<{ item?: string; value?: string }>).find((ch) => ch.item === "widget.background");
    const legalSep = (legalColorChange?.args.changes as Array<{ item?: string; value?: string }>).find((ch) => ch.item === "separator");
    expect(legalBg?.value).toBe("#FFFFFF");
    expect(legalSep?.value).toBe("#E5E7EB");

    // Aucun dossier "Découvrir" recréé
    const folderAdded = caller.calls.find((c) => c.name === "myapp_add" && (c.args.add as { type?: string })?.type === "folder");
    expect(folderAdded).toBeUndefined();

    // Preview ouvert explicitement sur la page Home ("1")
    const previewCall = caller.calls.find((c) => c.name === "myapp_get_preview");
    expect(previewCall?.args.page).toBe("1");
  });
});
