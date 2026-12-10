import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { decodeHttpBytes } from "@/lib/http";
import { promoteHttpsImageUrl, BADGE_OR_PARTNER_LOGO } from "@/lib/discovery/asset-curator";
import { AppBlueprintSchema } from "@/schemas/blueprint";
import { DiscoveryEvidenceSchema, type DiscoveryEvidence } from "@/schemas/evidence";
import { generateBlueprint } from "@/lib/synthesis/blueprint-generator";
import { buildEvidencePhotoPool } from "@/lib/synthesis/royalty-free-images";
import { compileBlueprint, DryRunCaller, splitFontCandidates } from "@/lib/goodbarber/compiler";
import { generateCustomCode } from "@/lib/goodbarber/studio-generator";
import { buildAccessiblePalette, paletteFromSeed } from "@/lib/discovery/wcag-palette";

function makeCorteLikeEvidence(): DiscoveryEvidence {
  return DiscoveryEvidenceSchema.parse({
    runId: "test_corte",
    entity: {
      id: "212000962",
      kind: "public_body",
      displayName: "Commune de Corte",
      legalName: "COMMUNE DE CORTE",
      city: "Corte",
      postalCode: "20250",
      department: "2B",
      nafCode: "84.11Z",
      nafLabel: "Administration publique générale",
      siren: "212000962",
      inseeCode: "2B096",
      population: 7549,
      activeStatus: "active",
      openEstablishmentsCount: 1,
      address: "21 cours Paoli 20250 Corte",
      coordinates: { lat: 42.3061, lng: 9.1506 },
      officialLabels: [],
      officialWebsite: "http://www.mairie-corte.fr",
      officialPhone: "04 95 45 23 00",
      officialEmail: "secretaire.dgs@ville-corte.fr",
      officialOpeningHours: ["Lundi – Jeudi : 09h00–12h00 / 13h30–17h30", "Vendredi : 09h00–12h00 / 13h30–17h00"],
      electedOfficials: [
        { name: "Xavier Poli", role: "Maire" },
        { name: "Marie-France Orsoni", role: "1er adjoint au Maire" },
        { name: "Jean-Paul Pieri", role: "2ème adjoint au Maire" },
        { name: "Pauline Rossi", role: "" },
      ],
      rawSource: "sirene",
    },
    onlinePresenceLevel: 2,
    officialData: {
      establishments: [{ name: "Mairie de Corte", address: "21 cours Paoli 20250 Corte", lat: 42.3061, lng: 9.1506 }],
      electedOfficials: [
        { name: "Xavier Poli", role: "Maire" },
        { name: "Marie-France Orsoni", role: "1er adjoint au Maire" },
        { name: "Jean-Paul Pieri", role: "2ème adjoint au Maire" },
        { name: "Pauline Rossi", role: "" },
      ],
      openingHours: ["Lundi – Jeudi : 09h00–12h00 / 13h30–17h30", "Vendredi : 09h00–12h00 / 13h30–17h00"],
      phone: "04 95 45 23 00",
      email: "secretaire.dgs@ville-corte.fr",
      provenance: [],
    },
    webData: {
      officialUrl: "http://www.mairie-corte.fr",
      socialLinks: {},
      pagesSummary: [
        { url: "http://www.mairie-corte.fr/", title: "Mairie de Corte", role: "home", textExcerpt: "Bienvenue sur le site officiel de la ville de Corte, capitale historique et universitaire de la Corse." },
        { url: "http://www.mairie-corte.fr/Carte_didentite_page_219_1,642.htm", title: "Mairie de Corte - Carte d'identité", role: "menu", textExcerpt: "La prise de rendez-vous pour les cartes nationales d'identité et passeports s'effectue auprès du service État civil après pré-demande en ligne sur ANTS." },
        { url: "http://www.mairie-corte.fr/PLU_page_140_1,186.htm", title: "Mairie de Corte - PLU", role: "other", textExcerpt: "Le Plan Local d'Urbanisme fixe les règles d'occupation des sols et les zones constructibles de la commune de Corte." },
        { url: "http://www.mairie-corte.fr/News_Letter_Culture_et_Patrimoine_page_314_1,696.htm", title: "Mairie de Corte - Culture et Patrimoine", role: "news", textExcerpt: "Toute la programmation culturelle, les expositions au Musée de la Corse et les rendez-vous patrimoniaux de la saison à Corte." },
        { url: "http://www.mairie-corte.fr/Marches_publics_page_357_1,736.htm", title: "Mairie de Corte - Marchés publics", role: "other", textExcerpt: "Consultez les avis d'appels publics à la concurrence et les procédures en cours de la Ville de Corte." },
      ],
      schemaOrgObjects: [],
      liveFeeds: [],
      pdfExtracts: [],
      faq: [],
      description: "Ville de Corte — services municipaux, démarches et patrimoine au cœur de la Corse.",
      openingHoursWeb: [],
    },
    communityData: {
      praisedStrengths: [],
      recurringQuestions: [],
      wikipediaSummary: "Corte est une commune française située en Haute-Corse, capitale historique et universitaire de l'île.",
      wikipediaUrl: "https://fr.wikipedia.org/wiki/Corte",
      wikipediaImage: "https://upload.wikimedia.org/wikipedia/commons/2/26/Corti.JPG",
    },
    localContext: {
      nearbyPois: [{ name: "Parking Tuffelli", category: "Parking", lat: 42.305, lng: 9.151 }],
      heritagePlaces: [
        {
          name: "Citadelle de Corte",
          description: "citadelle en Corse",
          lat: 42.305,
          lng: 9.149,
          imageUrl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/b/ba/Citadelle_of_Corte_001.jpg/1280px-Citadelle_of_Corte_001.jpg",
          commonsFile: "Citadelle_of_Corte_001.jpg",
          wikidataUrl: "https://www.wikidata.org/wiki/Q2974345",
          wikipediaUrl: "https://fr.wikipedia.org/wiki/Citadelle_de_Corte",
          category: "Monuments & histoire",
        },
      ],
      upcomingEvents: [
        {
          title: "Concert d'hiver à Corte",
          startsAt: "2026-12-19T18:00:00+01:00",
          endsAt: "2026-12-19T20:00:00+01:00",
          location: "Centre-ville de Corte",
          description: "Concert polyphonique traditionnel.",
          sourceUrl: "https://openagenda.com/example",
        },
      ],
    },
    visualRaw: {
      extractedColorsHex: ["#00B4F8", "#1FAAB7"],
      detectedFonts: [],
      candidateAssets: [],
    },
    toneOfVoice: {
      addressForm: "vous",
      formality: "formal",
      emojiUsage: "none",
      languages: ["fr"],
      signatureKeywords: ["corte", "mairie", "citoyen"],
    },
    sourcesLog: [],
  });
}

describe("Corrections Partie 1 : encodage, HTTPS images & compatibilité ascendante", () => {
  it("décode correctement les octets Windows-1252 / ISO-8859-1 sans caractère de remplacement", () => {
    // "Démarches — Carte d'identité — Chœur" encodé en Windows-1252 (0xE9 = é, 0x9C = œ)
    const win1252Bytes = new Uint8Array([
      0x44, 0xe9, 0x6d, 0x61, 0x72, 0x63, 0x68, 0x65, 0x73, 0x20, 0x2d, 0x20,
      0x69, 0x64, 0x65, 0x6e, 0x74, 0x69, 0x74, 0xe9, 0x20, 0x2d, 0x20, 0x43, 0x68, 0x9c, 0x75, 0x72,
    ]);
    const decoded = decodeHttpBytes(win1252Bytes, "text/html");
    expect(decoded).toBe("Démarches - identité - Chœur");
    expect(decoded).not.toContain("\uFFFD");
  });

  it("promeut une URL image http:// publique en https:// sans accepter localhost", () => {
    expect(promoteHttpsImageUrl("http://www.mairie-corte.fr/logo.png")).toBe("https://www.mairie-corte.fr/logo.png");
    expect(promoteHttpsImageUrl("http://localhost:3000/a.png")).toBeUndefined();
    expect(promoteHttpsImageUrl("https://cdn.example.org/pic.jpg")).toBe("https://cdn.example.org/pic.jpg");
  });

  it("ne retient que les images hébergées sur le domaine officiel confirmé", () => {
    const evidence = makeCorteLikeEvidence();
    evidence.visualRaw.candidateAssets = [
      {
        url: "https://www.mairie-corte.fr/images/hero.jpg",
        roleHint: "hero_banner",
        qualityScore: 0.9,
        provenance: {
          sourceType: "website",
          sourceUrl: "http://www.mairie-corte.fr/",
          sourceLabel: "Site officiel",
          confidence: "extracted_web",
          extractedAt: new Date().toISOString(),
        },
      },
      {
        url: "https://images.google.com/as-troyes.jpg",
        roleHint: "gallery_item",
        qualityScore: 0.9,
        provenance: {
          sourceType: "website",
          sourceUrl: "http://www.mairie-corte.fr/",
          sourceLabel: "Site officiel",
          confidence: "extracted_web",
          extractedAt: new Date().toISOString(),
        },
      },
      {
        url: "https://upload.wikimedia.org/wikipedia/commons/image.jpg",
        roleHint: "gallery_item",
        qualityScore: 0.9,
        provenance: {
          sourceType: "wikimedia_commons",
          sourceUrl: "https://commons.wikimedia.org/wiki/File:Image.jpg",
          sourceLabel: "Wikimedia Commons",
          confidence: "extracted_community",
          extractedAt: new Date().toISOString(),
        },
      },
    ];

    expect(buildEvidencePhotoPool(evidence).map((photo) => photo.url)).toEqual([
      "https://www.mairie-corte.fr/images/hero.jpg",
    ]);
  });

  it("reste 100 % rétrocompatible avec les runs existants dans .data/runs", () => {
    const corteFile = path.join(process.cwd(), ".data/runs/run_mxhkpydp_d3941d.json");
    if (!fs.existsSync(corteFile)) return;
    const raw = JSON.parse(fs.readFileSync(corteFile, "utf8")) as { blueprint?: unknown };
    expect(AppBlueprintSchema.safeParse(raw.blueprint).success).toBe(true);
  });
});

describe("Synthèse Éditoriale & Images Officielles", () => {
  it("produit un AppBlueprint riche sans images tierces quand le site officiel n'en fournit pas", async () => {
    const ev = makeCorteLikeEvidence();
    const bp = await generateBlueprint(ev, { useLlm: false, allowRemoteLookup: false });

    const services = bp.sections.find((s) => s.key === "services")!;
    expect(services.items.length).toBeGreaterThanOrEqual(6);
    expect(services.items[0].pinned).toBe(true);
    expect(services.items.every((i) => !i.imageUrl && !(i.blocks ?? []).some((block) => block.kind === "photo"))).toBe(true);

    // Actualités présentes même sans flux RSS grâce aux pages crawlées du site officiel
    const news = bp.sections.find((s) => s.key === "news");
    expect(news).toBeDefined();
    expect(news!.items.length).toBeGreaterThanOrEqual(2);
    expect(news!.items.every((i) => !i.imageUrl)).toBe(true);

    // Conseil municipal hiérarchisé (Maire + Adjoints + Conseillers)
    const council = bp.sections.find((s) => s.key === "council")!;
    expect(council.items[0].bodyMarkdown).toContain("## Le Maire");
    expect(council.items[0].bodyMarkdown).toContain("## Les Adjoints au Maire");
    expect(council.items[0].bodyMarkdown).toContain("Xavier Poli");

    // FAQ riche + illustrée
    const faq = bp.sections.find((s) => s.key === "faq")!;
    expect(faq.items.length).toBeGreaterThanOrEqual(4);
    expect(faq.items.every((i) => (i.bodyMarkdown?.length ?? 0) > 120)).toBe(true);
    expect(faq.items.every((i) => !i.imageUrl)).toBe(true);

    // Home blocks contiennent la grille Accès rapide et des blocs de contenu
    expect(bp.homeBlocks.some((b) => b.kind === "shortcuts_grid")).toBe(true);
    expect(bp.brandDna.heroImageUrl).toBeUndefined();

    // Custom Code inclut les vraies données de Corte et gb-microapp-root dès le départ
    expect(bp.customCodeIdea?.html).toContain('id="gb-microapp-root"');
    expect(bp.customCodeIdea?.html).toContain("04 95 45 23 00");
    expect(bp.customCodeIdea?.html).toContain("Xavier Poli");
  });
});

describe("Compilateur MCP v2 & Studio Custom Code", () => {
  it("résout les piles de polices et génère un layout Visual Shortcuts sans jamais appeler type='shortcuts'", async () => {
    expect(splitFontCandidates("Marianne, Source Sans 3")).toEqual(["Marianne", "Source Sans 3"]);

    const ev = makeCorteLikeEvidence();
    const bp = await generateBlueprint(ev, { useLlm: false, allowRemoteLookup: false });

    const caller = new DryRunCaller([
      { id: 2, name: "Contact", type: "contact" },
      { id: 3, name: "Lessons", type: "articles" },
      { id: 4, name: "Settings", type: "settings" },
    ]);
    // Simule un catalogue GoodBarber où Marianne est absent mais Source Sans 3 est disponible
    const origCall = caller.callTool.bind(caller);
    caller.callTool = async (name, args) => {
      if (name === "myapp_get_app" && (args.target as { part?: string } | undefined)?.part === "typography") {
        const q = String(args.query ?? "");
        return {
          isError: false,
          text: "",
          json: {
            addresses: [
              { intent: "fonts", role: "titles", item: "main_title", detail: "family", label: "Main title" },
              { intent: "fonts", role: "texts", item: "normal_text", detail: "family", label: "Normal text" },
            ],
            fonts: q === "Marianne" ? [] : [q],
          },
        };
      }
      return origCall(name, args);
    };

    const existingToolDefs = [
      "myapp_get_app", "myapp_get_preview", "myapp_change", "myapp_add", "myapp_remove", "myapp_undo",
      "content_get", "content_add", "content_change", "content_remove",
      "studio_get", "studio_open_page", "studio_edit_file", "studio_run_checks", "studio_save", "studio_close",
    ].map((name) => ({
      name,
      inputSchema: {
        type: "object",
        properties: Object.fromEntries([
          ...(/^myapp_/.test(name) ? ["app"] : []),
          "type", "target", "changes", "add", "what", "page_id", "session_id", "path", "content", "summary", "not_done", "auto_accept",
          "device", "section_type", "category_ids", "per_page", "title", "blocks", "content_id", "with_blocks", "photos", "section_id",
          "starts_at", "ends_at", "latitude", "longitude", "address", "pin_color", "pin_icon", "thumbnail_as_pin", "author", "pinned",
          "player_embed", "intent", "include", "query",
        ].map((k) => [k, {}])),
      },
    }));

    const report = await compileBlueprint(bp, caller, {
      dryRun: true,
      toolDefs: existingToolDefs,
      verifyImage: async (u) => u.startsWith("https://"),
    });

    expect(report.counts.failedCalls).toBe(0);
    // Contact de démo masqué
    const hiddenPages = caller.calls
      .filter((c) => c.name === "myapp_change" && (c.args.target as { scope?: string }).scope === "page" && ((c.args.changes as Array<{ intent?: string }>)[0]?.intent === "visibility"))
      .map((c) => (c.args.target as { page?: string }).page);
    expect(hiddenPages).toEqual(expect.arrayContaining(["2", "3"]));

    // Jamais de home_block type: "shortcuts"
    const invalidShortcut = caller.calls.find((c) => c.name === "myapp_add" && (c.args.add as { kind?: string; type?: string }).kind === "home_block" && (c.args.add as { type?: string }).type === "shortcuts");
    expect(invalidShortcut).toBeUndefined();

    // Bloc navigation "Accès rapide" créé avec intent="layout" -> Visual Shortcuts sans jamais appeler type='shortcuts'
    const navShortcutBlock = caller.calls.find((c) => c.name === "myapp_add" && (c.args.add as { kind?: string; type?: string; name?: string }).kind === "home_block" && (c.args.add as { type?: string }).type === "navigation" && (c.args.add as { name?: string }).name === "Accès rapide");
    expect(navShortcutBlock).toBeDefined();
    const layoutReads = caller.calls.filter((c) => c.name === "myapp_get_app" && (c.args.target as { scope?: string } | undefined)?.scope === "home_block" && !(c.args.target as { element?: string } | undefined)?.element && c.args.intent === "layout");
    expect(layoutReads.length).toBeGreaterThanOrEqual(1);
    const layoutChange = caller.calls.find((c) => c.name === "myapp_change" && (c.args.target as { scope?: string }).scope === "home_block" && ((c.args.changes as Array<{ intent?: string; value?: string }>)[0]?.intent === "layout"));
    expect(["Grid with icon", "Shortcuts", "Visual Shortcuts"]).toContain((layoutChange?.args.changes as Array<{ value?: string }>)[0]?.value);
    const blockLinks = caller.calls.filter((c) => c.name === "myapp_add" && (c.args.add as { kind?: string }).kind === "block_link");
    // 1er lien par défaut réutilisé → exactement 5 ajouts pour 6 raccourcis
    expect(blockLinks.length).toBe(5);
    const linkTextChanges = caller.calls.filter(
      (c) =>
        c.name === "myapp_change" &&
        (c.args.target as { scope?: string; element?: string }).scope === "home_block" &&
        (c.args.target as { element?: string }).element?.startsWith("link:") &&
        (c.args.changes as Array<{ intent?: string }>).some((ch) => ch.intent === "texts"),
    );
    expect(linkTextChanges.length).toBeGreaterThanOrEqual(6);
    for (const c of linkTextChanges) {
      const titleCh = (c.args.changes as Array<{ item?: string; value?: string }>).find((ch) => ch.item === "link.title");
      expect(titleCh?.value).toBeTruthy();
      expect(titleCh?.value).not.toBe("Titre de votre lien");
    }

    // Header : titre mis à jour avec bp.appName et logo ciblant explicitement part: "header"
    const headerTitleChange = caller.calls.find(
      (c) =>
        c.name === "myapp_change" &&
        (c.args.target as { scope?: string; part?: string; element?: string }).scope === "app" &&
        (c.args.target as { part?: string }).part === "header" &&
        !(c.args.target as { element?: string }).element &&
        (c.args.changes as Array<{ intent?: string; item?: string }>)[0]?.intent === "texts" &&
        (c.args.changes as Array<{ item?: string }>)[0]?.item === "title",
    );
    expect((headerTitleChange?.args.changes as Array<{ value?: string }>)[0]?.value).toBe(bp.appName);
    const logoChange = caller.calls.find(
      (c) => c.name === "myapp_change" && (c.args.changes as Array<{ intent?: string }>)[0]?.intent === "logo",
    );
    if (logoChange) {
      expect((logoChange.args.target as { part?: string }).part).toBe("header");
    }
    expect(BADGE_OR_PARTNER_LOGO.test("https://www.mairie-corte.fr/themes/mcorte/images/LOGO-LAUREAT-2020-p.jpg")).toBe(true);

    // Police résolue vers Source Sans 3
    const fontChange = caller.calls.find((c) => c.name === "myapp_change" && (c.args.target as { part?: string }).part === "typography");
    expect(JSON.stringify(fontChange?.args)).toContain("Source Sans 3");

    // Articles injectés avec blocs riches (photo + quote + text) et épinglage
    const articleAdds = caller.calls.filter((c) => c.name === "content_add" && c.args.type === "article");
    expect(articleAdds.length).toBeGreaterThanOrEqual(6);
    expect(articleAdds[0].args.pinned).toBe(true);
    const firstBlocks = articleAdds[0].args.blocks as Array<{ kind: string }>;
    expect(firstBlocks.map((b) => b.kind)).toEqual(expect.arrayContaining(["photo", "quote", "text"]));

    // Custom Code prêt dès le 1er edit avec gb-microapp-root
    const custom = generateCustomCode({
      category: "restaurant",
      appName: "Chez Paul",
      palette: buildAccessiblePalette(paletteFromSeed("#B5452B")),
      fontBody: "Lato",
      title: "Portions",
      purpose: "Calculer",
      sections: [],
      context: { phone: "0495000000" },
    });
    expect(custom.html).toContain("gb-microapp-root");
    expect(custom.html).toContain("0495000000");
  });

  it("re-publie une page voulue précédemment masquée (published: false) et ajoute les sous-catégories manquantes", async () => {
    const ev = makeCorteLikeEvidence();
    const bp = await generateBlueprint(ev, { useLlm: false, allowRemoteLookup: false });

    const caller = new DryRunCaller([{ id: 77, name: "Actualités", type: "articles" }]);
    const origCall = caller.callTool.bind(caller);
    caller.callTool = async (name, args) => {
      if (name === "myapp_get_app" && !args.target && args.app) {
        return {
          isError: false,
          text: "",
          json: {
            app: { id: "4661799", name: "Corte", menu_type: "tab_bar" },
            pages: [
              { id: "1", name: "Home", type: "home", published: true },
              { id: "77", name: "Actualités", type: "articles", published: false, in_menu: true },
              { id: "88", name: "Carte de la ville", type: "map", published: true, in_menu: true },
            ],
            home_blocks: [{ id: "b1", name: "Hero", type: "navigation" }],
          },
        };
      }
      if (name === "content_get" && args.type === "section" && args.section_type === "map") {
        return {
          isError: false,
          text: "",
          json: {
            sections: [
              { id: 88, name: "Carte de la ville", categories: [{ id: 880, title: "Catégorie principale" }] },
            ],
          },
        };
      }
      return origCall(name, args);
    };

    await compileBlueprint(bp, caller, {
      dryRun: true,
      verifyImage: async (u) => u.startsWith("https://"),
    });

    const republished = caller.calls.find(
      (c) =>
        c.name === "myapp_change" &&
        (c.args.target as { scope?: string; page?: string }).scope === "page" &&
        (c.args.target as { page?: string }).page === "77" &&
        (c.args.changes as Array<{ intent?: string; value?: unknown }>)[0]?.intent === "visibility" &&
        (c.args.changes as Array<{ value?: unknown }>)[0]?.value === true,
    );
    expect(republished).toBeDefined();

    const addedMapCats = caller.calls
      .filter((c) => c.name === "myapp_add" && (c.args.add as { kind?: string; in?: string }).kind === "category" && (c.args.add as { in?: string }).in === "88")
      .map((c) => (c.args.add as { name?: string }).name);
    expect(addedMapCats).toEqual(expect.arrayContaining(["Services municipaux", "Monuments & histoire"]));
  });

  it("réessaie automatiquement sur rate_limited sans comptabiliser d'échec", async () => {
    const ev = makeCorteLikeEvidence();
    const bp = await generateBlueprint(ev, { useLlm: false, allowRemoteLookup: false });
    bp.brandDna.logoUrl = "https://www.mairie-corte.fr/themes/mcorte/images/LOGO-LAUREAT-2020-p.jpg";

    const caller = new DryRunCaller([{ id: 2, name: "Lessons", type: "articles" }]);
    const origCall = caller.callTool.bind(caller);
    let throttledOnce = false;
    caller.callTool = async (name, args) => {
      if (name === "myapp_change" && !throttledOnce && (args.target as { part?: string })?.part === "palette") {
        throttledOnce = true;
        return {
          isError: true,
          text: 'Refused (rate_limited): Too many requests in a short time. Wait 4 seconds.\nDetails: {"retry_after": 4, "limit": 60}',
        };
      }
      return origCall(name, args);
    };

    const report = await compileBlueprint(bp, caller, {
      dryRun: true,
      verifyImage: async (u) => u.startsWith("https://"),
    });

    expect(throttledOnce).toBe(true);
    expect(report.counts.failedCalls).toBe(0);
    // Le badge LOGO-LAUREAT-2020-p.jpg ne doit jamais être transmis comme logo
    expect(caller.calls.some((c) => (c.args.changes as Array<{ intent?: string }> | undefined)?.[0]?.intent === "logo")).toBe(false);
  });

  it("n'appelle jamais content_remove sur un category_id", async () => {
    const ev = makeCorteLikeEvidence();
    const bp = await generateBlueprint(ev, { useLlm: false, allowRemoteLookup: false });
    bp.sections = bp.sections.filter((s) => s.key === "services");
    bp.homeBlocks = [];

    const caller = new DryRunCaller([{ id: 77, name: "Démarches & services", type: "articles" }]);
    const origCall = caller.callTool.bind(caller);
    caller.callTool = async (name, args) => {
      if (name === "myapp_get_app" && !args.target && args.app) {
        return {
          isError: false,
          text: "",
          json: {
            app: { id: "4661799", name: "Corte", menu_type: "side_menu" },
            pages: [
              { id: "1", name: "Home", type: "home", published: true },
              { id: "77", name: "Démarches & services", type: "articles", published: true, in_menu: true },
            ],
            home_blocks: [{ id: "b1", name: "Link", type: "navigation" }],
          },
        };
      }
      if (name === "content_get" && args.type === "section") {
        return {
          isError: false,
          text: "",
          json: { sections: [{ id: 77, title: "Démarches & services", categories: [{ id: 17079191, title: "Catégorie principale" }] }] },
        };
      }
      if (name === "content_get" && args.type === "article") {
        return {
          isError: false,
          text: "",
          json: {
            items: [{ id: 98949357, title: "Ancien article", categories: [{ id: 17079191, title: "Catégorie principale" }] }],
          },
        };
      }
      return origCall(name, args);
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
          "type", "target", "changes", "add", "device", "section_type", "category_ids", "per_page",
          "title", "blocks", "content_id", "intent", "include", "query",
        ].map((k) => [k, {}])),
      },
    }));

    const report = await compileBlueprint(bp, caller, {
      dryRun: false,
      skipStudio: true,
      toolDefs: existingToolDefs,
      verifyImage: async (u) => u.startsWith("https://"),
    });

    const removedIds = caller.calls
      .filter((c) => c.name === "content_remove")
      .map((c) => c.args.content_id);
    expect(removedIds).toEqual([98949357]);
    expect(removedIds).not.toContain(17079191);
    expect(report.counts.failedCalls).toBe(0);
  });
});

describe("Entreprise artisanale (Aquathis — Plomberie / Chauffage / Électricité)", () => {
  it("produit des prestations métier propres, sans /contact ni images hors-sujet, et récupère tél/email en texte brut", async () => {
    const aquathisEvidence = DiscoveryEvidenceSchema.parse({
      runId: "test_aquathis",
      entity: {
        id: "siren:398877340",
        kind: "enterprise",
        displayName: "Aquathis",
        legalName: "AQUATHIS",
        city: "Briec",
        postalCode: "29510",
        department: "29",
        nafCode: "43.22A",
        nafLabel: "Plomberie",
        siren: "398877340",
        inseeCode: "29020",
        activeStatus: "active",
        openEstablishmentsCount: 1,
        address: "45 RUE EDOUARD BRANLY 29510 BRIEC",
        coordinates: { lat: 48.1032, lng: -4.0268 },
        officialLabels: ["RGE"],
        creationDate: "1994-10-01",
        rawSource: "sirene",
      },
      onlinePresenceLevel: 2,
      officialData: {
        establishments: [{ name: "Aquathis", address: "45 RUE EDOUARD BRANLY 29510 BRIEC", lat: 48.1032, lng: -4.0268 }],
        provenance: [],
      },
      webData: {
        officialUrl: "https://www.aquathis.fr/",
        socialLinks: {},
        description: "Aquathis s'occupe de l'installation de vos systèmes d'électricité, de plomberie, de chauffage sur Briec et sur l'ensemble du Finistère.",
        pagesSummary: [
          {
            url: "https://www.aquathis.fr/",
            title: "Aquathis - l'énergie de votre confort | Électricité, Plomberie, Chauffage à Briec",
            role: "home",
            textExcerpt: "- contact@aquathis.fr\n\n- 02 98 81 70 65\n\nAquathis, l'énergie de votre confort\n\nContactez-nous\n\nÉnergies renouvelables\n\nAquathis s'occupe du choix et de l'installation de pompes à chaleur éco-responsables.",
          },
          {
            url: "https://www.aquathis.fr/contact",
            title: "Contactez-nous - Aquathis",
            role: "contact",
            textExcerpt: "- contact@aquathis.fr\n\n- 02 98 81 70 65\n\nContactez-nous\n\nAdresse postale : ZA de Lumunoc'h - BP 31 - 29510 BRIEC DE L'ODET",
          },
          {
            url: "https://www.aquathis.fr/about",
            title: "À PROPOS - Aquathis",
            role: "about",
            textExcerpt: "- contact@aquathis.fr\n\n- 02 98 81 70 65\n\nHome\n-\nÀ PROPOS\n\nL'entreprise AQUATHIS a été fondée en 1972 à Châteauneuf du Faou (29). En 2008, Aquathis s'est implantée à Briec de l'Odet dans des bâtiments adaptés.",
          },
          {
            url: "https://www.aquathis.fr/services/17/energies-renouvelables",
            title: "Aquathis - l'énergie de votre confort | Électricité, Plomberie, Chauffage à Briec",
            role: "menu",
            textExcerpt: "- contact@aquathis.fr\n- 02 98 81 70 65\nNOS ACTIVITÉS\nHome\n- Chauffage\n- Plomberie\n\nÉnergies renouvelables\n\nRécupérer l'énergie gratuite pour le chauffage grâce aux pompes à chaleur aérothermiques et géothermiques adaptées à votre habitat.\n\nContactez-nous",
          },
          {
            url: "https://www.aquathis.fr/services/14/creation-et-renovation-de-salles-de-bain",
            title: "Aquathis - l'énergie de votre confort | Électricité, Plomberie, Chauffage à Briec",
            role: "menu",
            textExcerpt: "- contact@aquathis.fr\n- 02 98 81 70 65\nNOS ACTIVITÉS\n\nCréation et rénovation de salles de bain\n\nL'équipe Aquathis vous accompagne pour vos travaux de plomberie, douche, baignoire, robinetterie et aménagement PMR.",
          },
          {
            url: "https://www.aquathis.fr/services/13/production-deau-chaude",
            title: "Aquathis - l'énergie de votre confort | Électricité, Plomberie, Chauffage à Briec",
            role: "menu",
            textExcerpt: "- contact@aquathis.fr\n- 02 98 81 70 65\nNOS ACTIVITÉS\n\nProduction d'eau chaude\n\nAquathis installe des ballons d'eau chaude solaires, thermodynamiques et chaudières performantes.",
          },
        ],
        schemaOrgObjects: [],
        liveFeeds: [],
        pdfExtracts: [],
        faq: [],
        openingHoursWeb: [],
      },
      communityData: {
        praisedStrengths: [],
        recurringQuestions: [],
        // Simule des images Wikipédia/géographiques qui ne doivent PAS polluer l'entreprise
        wikipediaSummary: "Briec est une commune du Finistère.",
        wikipediaUrl: "https://fr.wikipedia.org/wiki/Briec",
        wikipediaImage: "https://thumb.wikimedia.org/wikipedia/commons/thumb/0/01/29020-Briec-Sols.png/1280px-29020-Briec-Sols.png",
      },
      localContext: {
        nearbyPois: [],
        heritagePlaces: [
          {
            name: "Chapelle Sainte-Cécile de Briec",
            description: "chapelle",
            lat: 48.1,
            lng: -4.02,
            imageUrl: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f6/208_Briec_Chapelle_Sainte-C%C3%A9cile.jpg/1280px-208_Briec_Chapelle_Sainte-C%C3%A9cile.jpg",
            commonsFile: "208_Briec_Chapelle_Sainte-Cécile.jpg",
            wikidataUrl: "https://www.wikidata.org/wiki/Q123456",
            category: "Patrimoine religieux",
          },
        ],
        upcomingEvents: [],
      },
      visualRaw: {
        extractedColorsHex: ["#ff8000", "#060070"],
        detectedFonts: ["Poppins"],
        candidateAssets: [],
      },
      toneOfVoice: { addressForm: "vous", formality: "warm_professional", emojiUsage: "none", languages: ["fr"], signatureKeywords: ["aquathis", "plomberie", "chauffage"] },
      sourcesLog: [],
    });

    const bp = await generateBlueprint(aquathisEvidence, { useLlm: false, allowRemoteLookup: false });

    const services = bp.sections.find((s) => s.key === "services")!;
    expect(services).toBeDefined();
    const serviceTitles = services.items.map((i) => i.title);
    expect(serviceTitles.join(" | ")).not.toMatch(/contactez|à propos/i);
    expect(serviceTitles).toEqual(expect.arrayContaining([
      "Énergies renouvelables",
      "Création et rénovation de salles de bain",
      "Production d'eau chaude",
    ]));
    for (const it of services.items) {
      expect(it.bodyMarkdown).not.toMatch(/^\s*-\s*contact@aquathis\.fr/);
      expect(it.bodyMarkdown).not.toContain("Contactez-nous");
    }

    // Aucune carte, chapelle, boulangerie ou image de Corte dans toute l'app
    const allUrls = [
      bp.brandDna.heroImageUrl ?? "",
      ...bp.brandDna.galleryUrls,
      ...bp.sections.flatMap((s) => s.items.map((i) => i.imageUrl ?? "")),
    ].filter(Boolean);
    for (const u of allUrls) {
      expect(u).not.toMatch(/Sols\.png|Hydro|Chapelle|BOULANGERIE|Corte_|querelle/i);
    }
    expect(allUrls).toHaveLength(0);

    // FAQ activée grâce au téléphone / email extraits du texte brut
    const faq = bp.sections.find((s) => s.key === "faq");
    expect(faq).toBeDefined();
    expect(faq!.items.some((i) => i.bodyMarkdown?.includes("02 98 81 70 65") && i.bodyMarkdown?.includes("contact@aquathis.fr"))).toBe(true);
    expect(faq!.items.some((i) => /RGE/.test(i.title))).toBe(true);

    // Formulaire Demander un devis et Custom Code enrichis avec les vraies coordonnées et prestations
    const quoteSec = bp.sections.find((s) => s.key === "quote")!;
    expect(quoteSec.items[0].bodyMarkdown).toContain("02 98 81 70 65");
    expect(bp.customCodeIdea?.title).toBe("Préparateur de devis");
    expect(bp.customCodeIdea?.html).toContain("02 98 81 70 65");
    expect(bp.customCodeIdea?.html).toContain("Énergies renouvelables");
  });
});
