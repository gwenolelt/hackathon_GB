import { describe, expect, it } from "vitest";
import { AppBlueprintSchema, type AppBlueprint } from "@/schemas/blueprint";
import { buildAccessiblePalette, paletteFromSeed } from "@/lib/discovery/wcag-palette";
import { chunkChanges, compileBlueprint, DryRunCaller, findSectionForPage, centerLogoChanges, heroButtonChanges, mdToHtml, toRfc3339 } from "@/lib/goodbarber/compiler";
import { extractDraftSecret, extractLooks } from "@/lib/goodbarber/mcp-parsing";

const prov = (confidence: "verified_official" | "extracted_web" | "inferred_ai" = "verified_official") => ({ sourceType: "sirene", sourceLabel: "SIRENE", confidence, extractedAt: "2026-12-10T10:00:00Z" });

function fixtureBlueprint(): AppBlueprint {
  return AppBlueprintSchema.parse({
    runId: "test_run",
    version: 1,
    appName: "Boulangerie Test",
    tagline: "Le pain du quartier",
    locale: "fr",
    businessCategory: "bakery",
    businessLabel: "Boulangerie",
    onlinePresenceLevel: 1,
    presenceStrategy: "Consolidation",
    goodbarberTarget: { appType: "content", starter: "restaurant", register: "warm", recommendedMenuType: "floating_tab_bar", proposeRequest: "Boulangerie artisanale", dropPagesHint: [] },
    brandDna: {
      palette: buildAccessiblePalette(paletteFromSeed("#C8102E")),
      fontHeading: "Poppins",
      fontBody: "Lato",
      logoUrl: "https://example.com/logo.png",
      heroImageUrl: "http://localhost:3000/hero.jpg",
      galleryUrls: [],
      monogramText: "BT",
      isNoBrandRescue: false,
      aestheticRegister: "warm_artisan",
    },
    toneOfVoice: { addressForm: "vous", formality: "warm_professional", emojiUsage: "subtle", languages: ["fr"], signatureKeywords: [] },
    homeBlocks: [
      { order: 1, kind: "hero", title: "Bienvenue" },
      { order: 2, kind: "content_carousel", title: "Actualités", targetSectionKey: "news" },
    ],
    sections: [
      { key: "news", title: "Actualités", goodbarberType: "article", inMainMenu: true, iconHint: "news", rationale: "r", items: [{ title: "Nouveau pain", bodyMarkdown: "**Bio** et local", provenance: prov("extracted_web") }] },
      { key: "find_us", title: "Nous trouver", goodbarberType: "map", inMainMenu: true, iconHint: "pin", rationale: "r", items: [{ title: "Boutique", metadata: { latitude: 41.9, longitude: 8.7, address: "1 rue Test" }, provenance: prov() }, { title: "Sans coordonnées", provenance: prov("inferred_ai") }] },
      { key: "agenda", title: "Agenda", goodbarberType: "event", inMainMenu: false, iconHint: "calendar", rationale: "r", items: [{ title: "Fête du pain", metadata: { startsAt: "2026-05-15" }, provenance: prov("extracted_web") }] },
      { key: "about", title: "À propos", goodbarberType: "about", inMainMenu: false, iconHint: "info", rationale: "r", items: [{ title: "Identité", bodyMarkdown: "SIREN 123", provenance: prov() }] },
    ],
    liveFeeds: [],
    customCodeIdea: { enabled: true, title: "Calculateur", purpose: "Portions", html: "<div>x</div>", css: "", js: "" },
    retentionPack: { suggestedPushes: [] },
    shadowUxAudit: { personas: [], summary: "" },
    personalizationScore: { total: 60, breakdown: { official: 20, brandVisual: 10, mobileStructure: 15, realContent: 10, localAndLive: 5 }, gapPrompts: [] },
    copilotLog: [],
    synthesisMode: "deterministic",
  });
}

describe("Compilateur GoodBarber MCP v2 (dryRun)", () => {
  it("lit avant d'écrire, respecte ≤ 20 changements et isole les images", async () => {
    const caller = new DryRunCaller();
    const report = await compileBlueprint(fixtureBlueprint(), caller, { dryRun: true, verifyImage: async (u) => u.startsWith("https://example.com") });
    const names = caller.calls.map((c) => c.name);

    // Ordre : propose → create → get_app avant tout myapp_change
    expect(names[0]).toBe("myapp_propose");
    expect(names.indexOf("myapp_create")).toBeGreaterThan(0);
    expect(names.indexOf("myapp_get_app")).toBeLessThan(names.indexOf("myapp_change"));
    // Le thème utilisé est celui renvoyé par myapp_propose (jamais deviné)
    const create = caller.calls.find((c) => c.name === "myapp_create")!;
    expect((create.args.base as Record<string, unknown>).theme).toBe("4242");

    for (const c of caller.calls.filter((x) => x.name === "myapp_change")) {
      const changes = c.args.changes as Array<Record<string, unknown>>;
      expect(changes.length).toBeLessThanOrEqual(20);
      if (changes.some((ch) => ch.intent === "logo" || ch.intent === "images")) expect(changes).toHaveLength(1);
      for (const ch of changes) if (ch.intent === "colors") expect(String(ch.value)).toMatch(/^#[0-9A-F]{6}$/i);
    }
    // L'image hero non publique (localhost) n'est jamais envoyée
    expect(JSON.stringify(caller.calls)).not.toContain("localhost");

    // Pages typées créées
    const pageTypes = caller.calls.filter((c) => c.name === "myapp_add" && (c.args.add as Record<string, unknown>).kind === "page").map((c) => (c.args.add as Record<string, unknown>).type);
    expect(pageTypes).toEqual(expect.arrayContaining(["articles", "map", "events", "about_page", "custom_code"]));

    // Contenus : category_ids issus de content_get ; lieu sans coordonnées ignoré (jamais inventées)
    const adds = caller.calls.filter((c) => c.name === "content_add");
    const maps = adds.filter((c) => c.args.type === "map");
    expect(maps).toHaveLength(1);
    expect(maps[0].args.latitude).toBe(41.9);
    for (const a of adds.filter((c) => c.args.type !== "page")) expect(Array.isArray(a.args.category_ids)).toBe(true);
    const ev = adds.find((c) => c.args.type === "event")!;
    expect(String(ev.args.starts_at)).toMatch(/[+-]\d{2}:\d{2}$/);

    // Studio : session ouverte, fichiers édités, vérification puis sauvegarde
    expect(names).toEqual(expect.arrayContaining(["studio_open_page", "studio_edit_file", "studio_run_checks", "studio_save"]));

    expect(report.previewUrl).toBeTruthy();
    expect(report.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(report.counts.failedCalls).toBe(0);
  });

  it("une erreur d'outil ne casse pas le pipeline", async () => {
    const caller = new DryRunCaller();
    const orig = caller.callTool.bind(caller);
    caller.callTool = async (name, args) => (name === "content_add" ? { isError: true, text: "Refus : quota" } : orig(name, args));
    const report = await compileBlueprint(fixtureBlueprint(), caller, { dryRun: true, verifyImage: async () => false });
    expect(report.counts.failedCalls).toBeGreaterThan(0);
    expect(report.previewUrl).toBeTruthy();
  });
});

describe("Helpers", () => {
  it("découpe par lots de 20", () => {
    expect(chunkChanges(Array.from({ length: 45 }, (_, i) => i)).map((c) => c.length)).toEqual([20, 20, 5]);
  });
  it("convertit le Markdown en HTML sûr", () => {
    expect(mdToHtml("**gras** <script>")).toBe("<p><strong>gras</strong> &lt;script&gt;</p>");
    expect(mdToHtml("- a\n- b")).toBe("<ul><li>a</li><li>b</li></ul>");
  });
  it("produit des dates RFC 3339 avec offset", () => {
    expect(toRfc3339("2026-05-15")).toMatch(/^2026-05-1\dT\d{2}:00:00\+00:00$/);
    expect(toRfc3339("n'importe quoi")).toBeUndefined();
  });
  it("extrait looks et secret de draft sans les confondre", () => {
    const looks = extractLooks({ isError: false, text: "", json: { looks: [{ theme: "123", register: "warm" }] } });
    expect(looks[0].theme).toBe("123");
    const secret = "dft_0123456789abcdef_" + "A".repeat(43);
    expect(extractDraftSecret({ isError: false, text: `draft: ${secret}`, json: undefined })).toBe(secret);
  });
});

describe("Mode « app existante » (connexion OAuth liée à une app choisie)", () => {
  const defs = (names: string[], withApp: string[]) =>
    names.map((name) => ({ name, inputSchema: { type: "object", properties: Object.fromEntries([...(withApp.includes(name) ? ["app"] : []), "type", "target", "changes", "add", "what", "page_id", "session_id", "path", "content", "summary", "not_done", "auto_accept", "device", "section_type", "category_ids", "per_page", "title", "blocks", "content_id", "with_blocks", "photos", "section_id", "starts_at", "ends_at", "latitude", "longitude", "address", "pin_color", "player_embed", "intent", "include", "query"].map((k) => [k, {}])) } }));
  const myapp = ["myapp_get_app", "myapp_get_preview", "myapp_change", "myapp_add", "myapp_remove", "myapp_undo"];
  const others = ["content_get", "content_add", "studio_get", "studio_open_page", "studio_edit_file", "studio_run_checks", "studio_save", "studio_close"];
  const toolDefs = defs([...myapp, ...others], myapp);

  it("ne crée pas d'app, personnalise celle de la connexion et n'envoie `app` qu'aux outils qui l'acceptent", async () => {
    const caller = new DryRunCaller([{ id: 2, name: "Lessons", type: "articles" }, { id: 3, name: "Settings", type: "settings" }]);
    const report = await compileBlueprint(fixtureBlueprint(), caller, { dryRun: true, toolDefs, verifyImage: async () => false });
    const names = caller.calls.map((c) => c.name);
    expect(names).not.toContain("myapp_propose");
    expect(names).not.toContain("myapp_create");
    expect(report.appId).toBe("4661799");
    // Renommage via l'adresse lue (app.name), jamais devinée
    const rename = caller.calls.find((c) => c.name === "myapp_change" && (c.args.target as { part?: string }).part === "app_name");
    expect((rename?.args.changes as Array<Record<string, unknown>>)[0]).toMatchObject({ intent: "name", item: "app.name" });
    // Page de démo masquée (réversible), page système conservée
    const hidden = caller.calls.filter((c) => c.name === "myapp_change" && (c.args.target as { scope?: string }).scope === "page");
    expect(hidden.map((c) => (c.args.target as { page?: string }).page)).toEqual(["2"]);
    // Aucun `app` transmis aux outils content_* / studio_* (schéma sans ce champ)
    for (const c of caller.calls.filter((x) => /^(content|studio)_/.test(x.name))) expect(c.args).not.toHaveProperty("app");
    for (const c of caller.calls.filter((x) => /^myapp_(change|add)$/.test(x.name))) expect(c.args.app).toBe("4661799");
  });
});

describe("Réparations guidées par le serveur", () => {
  it("rejoue la correction « instead » renvoyée dans les Details d'un refus", async () => {
    const { serverSuggestedFix } = await import("@/lib/goodbarber/compiler");
    const text = 'Refused (not_applicable): set for one link at a time.\nDetails: {"alternatives": [], "instead": {"route": "changes", "target": {"scope": "home_block", "item": "79736481", "part": "block", "element": "link:Start here"}, "changes": [{"intent": "images", "detail": "image", "value": "https://x.test/a.jpg"}]}}';
    const fixed = serverSuggestedFix({ app: "1", target: { scope: "home_block" }, changes: [] }, text);
    expect(fixed).toMatchObject({ app: "1", target: { element: "link:Start here" } });
    expect(serverSuggestedFix({}, "Refused: nothing to suggest")).toBeUndefined();
  });

  it("retire les numéros de ligne et l'en-tête d'un fichier du Studio", async () => {
    const { stripLineNumbers } = await import("@/lib/goodbarber/compiler");
    const raw = 'manifest.json, lines 1-3 of 3:\n  1\t{\n  2\t  "name": ""\n  3\t}';
    expect(JSON.parse(stripLineNumbers(raw))).toEqual({ name: "" });
  });

  it("associe les vrais emplacements de la palette GoodBarber aux rôles WCAG", async () => {
    const { mapPaletteToAddresses } = await import("@/lib/goodbarber/compiler");
    const bp = fixtureBlueprint();
    const addr = (item: string, label: string) => ({ intent: "colors", item, detail: "color", label });
    const out = mapPaletteToAddresses([addr("main.color_4", "Main color 4"), addr("buttons.level1_background", "Level 1 background"), addr("list.separator", "List separator"), addr("basic.color_1", "Basic color 1")], bp);
    expect(out.map((o) => [o.address.item, o.role])).toEqual([["main.color_4", "surface"], ["buttons.level1_background", "primary"]]);
  });
});

describe("Corrections guidées des vérifications Studio", () => {
  it("enveloppe le contenu dans le conteneur exigé et complète les champs vides du manifeste", async () => {
    const { studioCheckFix } = await import("@/lib/goodbarber/compiler");
    const html = '<html><body><h1>Guide</h1><script src="app.js"></script></body></html>';
    const fix = studioCheckFix("Checks failed: html must include gb-microapp-root.", html, {}, "Trier ses déchets");
    expect(fix?.indexHtml).toContain('<div id="gb-microapp-root" class="gb-microapp-root">\n<h1>Guide</h1>\n</div>');
    expect(fix?.indexHtml?.indexOf("app.js")).toBeGreaterThan(fix!.indexHtml!.indexOf("gb-microapp-root"));
    expect(studioCheckFix("Checks failed: description cannot be empty.", html, { name: "x", description: "" }, "Trier")?.manifest).toEqual({ name: "x", description: "Trier" });
    expect(studioCheckFix("Checks failed: something unknown.", html, {}, "x")).toBeUndefined();
  });
});

describe("Finitions de l'app (icônes, gabarits, fraîcheur)", () => {
  it("choisit une icône exacte de la collection v2 et un gabarit adapté", async () => {
    const { pickIcon, pickTemplate, iconQuery } = await import("@/lib/goodbarber/compiler");
    const json = { icons: [{ name: "calendar heart", icon_id: "v2:92", collection: "v2" }, { name: "calendar", icon_id: "v1:141", collection: "v1" }, { name: "calendar", icon_id: "v2:88", collection: "v2" }] };
    expect(pickIcon(json, "calendar")).toBe("v2:88");
    expect(pickIcon({}, "calendar")).toBeUndefined();
    expect(iconQuery("alert-triangle")).toBe("warning");
    const allowed = ["Une Story", "Enriched Classic", "Une Condensed", "Condensed", "Visual Card"];
    expect(pickTemplate(allowed, true)).toBe("Visual Card");
    expect(pickTemplate(allowed, false)).toBe("Condensed");
    expect(pickTemplate([], false)).toBeUndefined();
  });

  it("écarte les actualités de plus de deux ans", async () => {
    const { isRecent } = await import("@/lib/synthesis/blueprint-generator");
    const now = Date.parse("2026-12-10T00:00:00Z");
    expect(isRecent("Tue, 17 Mar 2020 11:49:26 +0100", 24, now)).toBe(false);
    expect(isRecent("2026-06-01", 24, now)).toBe(true);
    expect(isRecent(undefined, 24, now)).toBe(true);
  });

  it("classe les lieux Wikidata par catégorie lisible", async () => {
    const { heritageCategory } = await import("@/lib/discovery/local-context");
    expect(heritageCategory("église située en Haute-Corse, en France")).toBe("Patrimoine religieux");
    expect(heritageCategory("musée situé à Corte (Haute-Corse)")).toBe("Musées & culture");
    expect(heritageCategory("citadelle en Corse")).toBe("Monuments & histoire");
  });
});

describe("OAuth GoodBarber : client oublié par le serveur", () => {
  it("reconnaît le refus d'un client inconnu, pas les autres erreurs", async () => {
    const { isUnknownClientError } = await import("@/lib/goodbarber/oauth");
    expect(isUnknownClientError(400, '{"error": "invalid_request", "error_description": "The redirect_uri is not registered for this client."}')).toBe(true);
    expect(isUnknownClientError(401, '{"error": "invalid_client"}')).toBe(true);
    expect(isUnknownClientError(400, '{"error": "invalid_target", "error_description": "The resource parameter is required."}')).toBe(false);
    expect(isUnknownClientError(302, "")).toBe(false);
  });
});

describe("findSectionForPage — rubrique renommée dans le menu", () => {
  const secs = [{ id: 79741005, name: "Accès", categoryIds: [1], categories: [] }] as unknown as Parameters<typeof findSectionForPage>[0];
  it("retrouve la carte par l'ID de page même si « Accès & plan » est devenu « Accès »", () => {
    expect(findSectionForPage(secs, "79741005", "Accès & plan", "map")?.id).toBe(79741005);
  });
  it("retrouve par le libellé court quand l'ID de page est inconnu", () => {
    expect(findSectionForPage(secs, "Accès & plan", "Accès & plan", "map")?.id).toBe(79741005);
  });
  it("ne devine rien quand rien ne correspond", () => {
    expect(findSectionForPage(secs, undefined, "Galerie", "photo")).toBeUndefined();
  });
});

describe("heroButtonChanges — bouton du Hero aux couleurs de marque", () => {
  const tk = { fill: "#F6E300", onFill: "#252B6A" };
  it("remplit le bouton (fond/contour = marque, texte = onFill) et passe en style plein", () => {
    const colors = heroButtonChanges(
      [
        { item: "action_button.text", detail: "color", label: "Button text color", value: "#FFFFFF" },
        { item: "action_button.border", detail: "color", label: "Button border color", value: "#FFFFFF" },
        { item: "link_title", detail: "color", label: "Title color", value: "#FFFFFF" },
      ],
      "colors",
      tk,
    );
    expect(colors.map((c) => [c.item, c.value])).toEqual([["action_button.text", "#252B6A"], ["action_button.border", "#F6E300"]]);
    const style = heroButtonChanges([{ item: "action_button.style", label: "Button style", value: "Outline", allowed: { type: "enum", values: ["Outline", "Filled"] } }], "style", tk);
    expect(style[0]?.value).toBe("Filled");
  });
});

describe("centerLogoChanges", () => {
  it("passe l'alignement du logo en centre et ignore le reste", () => {
    const ch = centerLogoChanges(
      [
        { role: "alignment", item: "logo.alignment", label: "Logo alignment", value: "Left", allowed: { type: "enum", values: ["Left", "Center"] } },
        { item: "title.size", label: "Title size", value: 20 },
      ],
      "style",
    );
    expect(ch).toEqual([{ intent: "style", role: "alignment", item: "logo.alignment", value: "Center" }]);
  });
});
