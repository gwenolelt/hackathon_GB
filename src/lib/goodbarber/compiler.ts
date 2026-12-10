/**
 * GoodBarberCompiler — AppBlueprint → séquence déterministe d'appels MCP v2 (docs/03 §3).
 *
 *   myapp_propose → myapp_create → myapp_get_app → myapp_change (design) → myapp_add (structure)
 *   → content_get + content_add / catalog_add (contenus) → studio_* (P2) → myapp_get_preview (+ QR)
 *
 * Mode « app existante » : la connexion OAuth GoodBarber est liée à l'app choisie au consentement et n'expose
 * ni myapp_propose ni myapp_create. On transforme alors cette app : renommage, pages de démo du starter masquées
 * (réversible), Home recomposée, puis design / rubriques / contenus / Studio / aperçu comme pour une création.
 *
 * Règles impératives respectées :
 *  1. Aucun ID / police / icône deviné : lecture préalable via myapp_get_app / content_get / studio_get.
 *  2. myapp_change : ≤ 20 changements par appel ; image/logo seuls dans leur appel.
 *  3. Cycle Draft vs Compte : rattachement du draft au compte si besoin, report explicite sinon.
 *  4. Images en HTTPS public uniquement (vérifiées).
 *  5. Une erreur d'outil ne casse rien : log structuré, 1 tentative d'auto-réparation, on continue.
 */
import QRCode from "qrcode";
import type { AppBlueprint, BlueprintSection, SectionItem } from "@/schemas/blueprint";
import type { McpCallLog, ProvisioningEvent, ProvisioningPhase, ProvisioningReport } from "@/schemas/provisioning";
import { isPublicHttps } from "@/lib/http";
import { BADGE_OR_PARTNER_LOGO } from "@/lib/discovery/asset-curator";
import type { McpCaller, McpToolResult } from "./mcp-client";
import { createWelcomePromoCode, isPublicApiConfigured } from "./public-api";
import {
  extractAddresses, extractAppId, extractChangeId, extractDraftSecret, extractDroppablePages, extractHomeBlocks, extractLooks,
  extractNewId, extractPages, extractSections, extractUrls, normalizeLabel, type AppPage, type ChangeAddress, type SectionRef,
} from "./mcp-parsing";

export const MAX_CHANGES_PER_CALL = 20;

/** Types de pages livrées en démo par les starters GoodBarber : masquées quand l'app existante est transformée. */
const DEMO_PAGE_TYPES = new Set(["articles", "videos", "podcasts", "photo_galleries", "events", "map", "form", "about_page", "bookmarks", "custom_code", "web_page", "contact"]);

/** Découpe une pile CSS ("Marianne, Source Sans 3") en candidats testables auprès de GoodBarber. */
export function splitFontCandidates(stack: string): string[] {
  return stack
    .split(",")
    .map((f) => f.replace(/^["'\s]+|["'\s]+$/g, ""))
    .filter(Boolean);
}

export interface CompileOptions {
  dryRun?: boolean;
  emit?: (e: ProvisioningEvent) => void;
  verifyImage?: (url: string) => Promise<boolean>;
  maxItemsPerSection?: number;
  skipStudio?: boolean;
  /** Outils réellement exposés par CETTE connexion (tools/list). Absent : contrat complet supposé (tests). */
  toolDefs?: Array<{ name: string; inputSchema?: unknown }>;
}



/** Type de page GoodBarber (myapp_add) pour chaque type de rubrique du Blueprint. */
export function pageTypeFor(t: BlueprintSection["goodbarberType"]): string | undefined {
  return ({ article: "articles", map: "map", event: "events", photo: "photo_galleries", video: "videos", about: "about_page", form: "form", custom_code: "custom_code", shop: undefined } as const)[t];
}

/** Section de contenu CMS correspondante (content_get / content_add). */
export function contentTypeFor(t: BlueprintSection["goodbarberType"]): "article" | "event" | "map" | "photo" | "video" | undefined {
  return ({ article: "article", map: "map", event: "event", photo: "photo", video: "video" } as Record<string, "article" | "event" | "map" | "photo" | "video">)[t];
}

/** Markdown minimal → HTML accepté par les blocs texte (p, strong, em, a, ul/li, h2/h3). */
export function mdToHtml(md: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>").replace(/\[(.+?)\]\((https?:[^)]+)\)/g, '<a href="$2">$1</a>');
  const blocks = md.split(/\n{2,}/);
  return blocks
    .map((b) => {
      const lines = b.split("\n").filter((l) => l.trim());
      if (lines.length && lines.every((l) => /^\s*[-*]\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`).join("")}</ul>`;
      if (/^###\s/.test(b)) return `<h3>${inline(b.replace(/^###\s/, ""))}</h3>`;
      if (/^##\s/.test(b)) return `<h2>${inline(b.replace(/^##\s/, ""))}</h2>`;
      return `<p>${lines.map(inline).join("<br>")}</p>`;
    })
    .join("");
}

function sourceFootnote(item: SectionItem): string {
  const p = item.provenance;
  const label = p.sourceUrl ? `<a href="${p.sourceUrl}">${p.sourceLabel}</a>` : p.sourceLabel;
  return `<p><em>Source : ${label}${p.confidence === "inferred_ai" ? " — contenu proposé, à valider" : ""}</em></p>`;
}

/** Date RFC 3339 avec offset (exigé par content_add). */
export function toRfc3339(input: string | undefined, fallbackHour = 10): string | undefined {
  if (!input) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(input) ? `${input}T${String(fallbackHour).padStart(2, "0")}:00:00` : input);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

/** Associe les rôles de notre palette aux adresses « colors » lues (sans jamais inventer d'adresse). */
export function mapPaletteToAddresses(addresses: ChangeAddress[], bp: AppBlueprint): Array<{ address: ChangeAddress; value: string; role: string }> {
  const p = bp.brandDna.palette;
  // Emplacements réels de la palette GoodBarber (lus via myapp_get_app, part palette) → rôle WCAG du Blueprint.
  // Les éléments non listés (séparateurs, couleurs « basic », fonds transparents) gardent la valeur du look.
  const known: Record<string, keyof typeof p> = {
    "header.background": "primary",
    "header.title": "textOnPrimary",
    "main.color_1": "primary",
    "main.color_2": "textPrimary",
    "main.color_3": "textSecondary",
    "main.color_4": "surface",
    "app.background": "background",
    "menu.background": "surface",
    "menu.enabled": "primary",
    "menu.disabled": "textSecondary",
    "buttons.level1_text": "textOnPrimary",
    "buttons.level1_background": "primary",
    "buttons.level2_text": "primary",
    "buttons.level3_text": "primary",
    "button.text": "textOnPrimary",
    "button.background": "primary",
  };
  const rules: Array<[RegExp, string, string]> = [
    [/text on primary|on primary|button text|texte.*bouton|contrast/, p.textOnPrimary, "textOnPrimary"],
    [/secondary|secondaire/, p.secondary, "secondary"],
    [/accent|highlight|link|lien/, p.accent, "accent"],
    [/primary|principal|main|brand|marque|button|bouton|color 1|couleur 1/, p.primary, "primary"],
    [/background|fond|bg/, p.background, "background"],
    [/surface|card|carte|cell|panel/, p.surface, "surface"],
    [/secondary text|subtitle|meta|caption|info/, p.textSecondary, "textSecondary"],
    [/text|texte|title|titre|font|content|contenu/, p.textPrimary, "textPrimary"],
  ];
  const out: Array<{ address: ChangeAddress; value: string; role: string }> = [];
  for (const a of addresses) {
    if (a.detail && !/^color$/.test(a.detail)) continue; // on ne touche ni opacité ni dégradé
    if (a.item && known[a.item]) {
      const role = known[a.item];
      const value = p[role];
      if (typeof value === "string") out.push({ address: a, value, role });
      continue;
    }
    if (a.item && /^[a-z0-9_]+\.[a-z0-9_.]+$/i.test(a.item)) continue; // emplacement GoodBarber non cartographié : on ne devine pas
    const hay = normalizeLabel(`${a.label} ${a.item ?? ""} ${a.role ?? ""}`);
    const rule = rules.find(([re]) => re.test(hay));
    if (rule) out.push({ address: a, value: rule[1], role: rule[2] });
  }
  return out;
}

/** Découpe en lots de ≤ 20 changements (règle myapp_change). */
export function chunkChanges<T>(changes: T[], size = MAX_CHANGES_PER_CALL): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < changes.length; i += size) out.push(changes.slice(i, i + size));
  return out;
}

function youtubeEmbed(url?: string): string | undefined {
  const id = url?.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/)?.[1];
  return id ? `<iframe width="100%" height="100%" src="https://www.youtube.com/embed/${id}" frameborder="0" allowfullscreen></iframe>` : undefined;
}

export async function compileBlueprint(bp: AppBlueprint, caller: McpCaller, opts: CompileOptions = {}): Promise<ProvisioningReport> {
  const emit = opts.emit ?? (() => undefined);
  const verifyImage = opts.verifyImage ?? (async (u: string) => isPublicHttps(u));
  const maxItems = opts.maxItemsPerSection ?? 8;
  const startedAt = new Date().toISOString();
  const calls: McpCallLog[] = [];
  const warnings: string[] = [];
  const counts = { pagesAdded: 0, homeBlocksAdded: 0, designChanges: 0, contentItems: 0, products: 0, mcpCalls: 0, failedCalls: 0 };
  let seq = 0;

  const warn = (phase: ProvisioningPhase, message: string) => {
    warnings.push(message);
    emit({ type: "warning", phase, message });
  };

  const toolDefs = opts.toolDefs;
  const has = (tool: string) => !toolDefs || toolDefs.some((t) => t.name === tool);
  /** Les outils content_* / studio_* d'une connexion mono-app n'acceptent pas `app` : on n'envoie que les champs du schéma. */
  const acceptsField = (tool: string, field: string): boolean => {
    const def = toolDefs?.find((t) => t.name === tool);
    if (!def) return true; // contrat inconnu (tests) : on transmet tel quel
    const props = (def.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties;
    return !props || field in props;
  };
  const fitArgs = (tool: string, a: Record<string, unknown>): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(a)) if (!["app", "draft"].includes(k) || acceptsField(tool, k)) out[k] = v;
    return out;
  };

  /** Wrapper safeMcpCall : durée, succès/refus, pause/retry sur rate_limited, change_id, aperçu, 1 auto-réparation guidée. */
  async function safeMcpCall(phase: ProvisioningPhase, tool: string, args: Record<string, unknown>, repair?: (errText: string, res?: McpToolResult) => Record<string, unknown> | undefined): Promise<McpToolResult | undefined> {
    const attempt = async (raw: Record<string, unknown>, repaired: boolean, rateRetries = 0): Promise<McpToolResult | undefined> => {
      const a = fitArgs(tool, raw);
      const start = Date.now();
      let res: McpToolResult | undefined;
      let error: string | undefined;
      try {
        res = await caller.callTool(tool, a);
        if (res.isError) error = res.text.slice(0, 400) || "Refus de l'outil";
      } catch (e) {
        error = (e as Error).message;
      }
      if (error) {
        const retrySec = extractRetryAfterSeconds(res?.text ?? error);
        if (retrySec !== undefined && rateRetries < 3) {
          if (!opts.dryRun) await new Promise((r) => setTimeout(r, (retrySec + 0.6) * 1000));
          return attempt(raw, repaired, rateRetries + 1);
        }
      }
      const log: McpCallLog = {
        id: `c${++seq}`,
        phase,
        tool,
        args: redact(a),
        ok: !error,
        durationMs: Date.now() - start,
        responsePreview: (res?.text ?? error ?? "").slice(0, 600),
        changeId: res ? extractChangeId(res) : undefined,
        error,
        repaired,
      };
      calls.push(log);
      counts.mcpCalls++;
      if (error) counts.failedCalls++;
      emit({ type: "call", call: log });
      if (error) {
        if (!repaired) {
          // 1) réparation spécifique à l'appel, 2) sinon la correction proposée par le serveur lui-même (« instead »)
          const fixed = repair?.(error, res) ?? serverSuggestedFix(raw, res?.text ?? error);
          if (fixed) return attempt(fixed, true, rateRetries);
        }
        return undefined;
      }
      return res;
    };
    return attempt(args, false, 0);
  }

  const report = (extra: Partial<ProvisioningReport>): ProvisioningReport => ({
    runId: bp.runId,
    dryRun: Boolean(opts.dryRun),
    isDraft: false,
    appName: bp.appName,
    counts,
    warnings,
    calls,
    startedAt,
    finishedAt: new Date().toISOString(),
    ...extra,
  });

  /* ======================= 1-2. PROPOSE + CREATE (ou app existante) ======================= */
  let look: { theme?: string; starter?: string; name?: string } | undefined;
  let created: McpToolResult | undefined;
  let appId: string | undefined;
  let draft: string | undefined;
  const existingMode = !has("myapp_propose") || !has("myapp_create");

  if (existingMode) {
    emit({ type: "phase", phase: "propose", status: "skipped", detail: "Connexion liée à votre app GoodBarber : elle est transformée (pas de création via MCP)" });
    emit({ type: "phase", phase: "create", status: "running", detail: "Lecture de l'app couverte par la connexion" });
    const list = await safeMcpCall("create", "myapp_get_app", {});
    const apps: Array<{ id: string; name: string }> = [];
    const rawApps = (list?.json as { apps?: Array<Record<string, unknown>> } | undefined)?.apps ?? [];
    for (const a of rawApps) {
      const id = a.id ?? a.webzine_id ?? a.app_id;
      if (id !== undefined) apps.push({ id: String(id), name: String(a.name ?? a.title ?? id) });
    }
    if (!apps.length) {
      emit({ type: "phase", phase: "create", status: "error", detail: "Aucune app lisible sur cette connexion" });
      emit({ type: "needs_user", action: "reconnect", message: "La connexion GoodBarber ne couvre aucune app (supprimée ?). Reconnectez-vous et choisissez l'app à personnaliser." });
      return report({});
    }
    if (apps.length > 1) warn("create", `La connexion couvre ${apps.length} apps : personnalisation de « ${apps[0].name} ».`);
    appId = apps[0].id;
    const previousName = apps[0].name;
    // Renommage : adresse lue d'abord (part app_name), jamais devinée
    const nameRead = await safeMcpCall("create", "myapp_get_app", { app: appId, target: { scope: "app", part: "app_name" } });
    const nameAddr = nameRead ? extractAddresses(nameRead, "name")[0] : undefined;
    if (nameAddr && normalizeLabel(String(nameAddr.value ?? "")) !== normalizeLabel(bp.appName)) {
      await safeMcpCall("create", "myapp_change", { app: appId, target: { scope: "app", part: "app_name" }, changes: [{ intent: "name", ...(nameAddr.item ? { item: nameAddr.item } : {}), value: fitText(bp.appName, 32) }] });
    }
    warn("create", `App « ${previousName} » transformée en « ${bp.appName} » : le design reste en brouillon jusqu'au Publish du back-office ; les contenus sont visibles tout de suite.`);
    emit({ type: "phase", phase: "create", status: "done", detail: `App « ${previousName} » (${appId}) de votre compte` });
  } else {
    /* ======================= 1. PROPOSE ======================= */
    emit({ type: "phase", phase: "propose", status: "running", detail: `starter ${bp.goodbarberTarget.starter} · registre ${bp.goodbarberTarget.register}` });
    const proposeArgs = { request: bp.goodbarberTarget.proposeRequest, starter: bp.goodbarberTarget.starter, register: bp.goodbarberTarget.register, name: bp.appName, locale: "fr" };
    let proposal = await safeMcpCall("propose", "myapp_propose", proposeArgs, () => ({ starter: bp.goodbarberTarget.starter, name: bp.appName, locale: "fr" }));
    let looks = proposal ? extractLooks(proposal) : [];
    if (!looks.length) {
      proposal = await safeMcpCall("propose", "myapp_propose", { starter: bp.goodbarberTarget.starter, name: bp.appName, locale: "fr" });
      looks = proposal ? extractLooks(proposal) : [];
    }
    const chosen = looks.find((l) => !l.register || l.register === bp.goodbarberTarget.register) ?? looks[0];
    if (!chosen) {
      emit({ type: "phase", phase: "propose", status: "error", detail: "Aucun look proposé par GoodBarber" });
      warn("propose", "myapp_propose n'a renvoyé aucun theme id exploitable : création impossible sans deviner un ID (interdit).");
      return report({});
    }
    look = chosen;
    const droppable = proposal ? extractDroppablePages(proposal) : [];
    emit({ type: "phase", phase: "propose", status: "done", detail: `Look ${chosen.theme}${chosen.name ? ` « ${chosen.name} »` : ""} · ${droppable.length} pages de démo retirables` });

    /* ======================= 2. CREATE ======================= */
    emit({ type: "phase", phase: "create", status: "running" });
    const createArgs: Record<string, unknown> = {
      base: { starter: chosen.starter ?? bp.goodbarberTarget.starter, theme: chosen.theme, menu_type: bp.goodbarberTarget.recommendedMenuType },
      name: bp.appName,
      drop_pages: droppable,
      locale: "fr-FR",
    };
    created = await safeMcpCall("create", "myapp_create", createArgs, (err) => {
      // Auto-réparation : menu_type ou drop_pages refusés → on revient aux valeurs par défaut du starter.
      if (/menu_type|menu type/i.test(err)) return { ...createArgs, base: { starter: chosen.starter ?? bp.goodbarberTarget.starter, theme: chosen.theme } };
      if (/drop_pages|page/i.test(err)) return { ...createArgs, drop_pages: [] };
      return { ...createArgs, base: { starter: chosen.starter ?? bp.goodbarberTarget.starter, theme: chosen.theme }, drop_pages: [] };
    });
    if (!created) {
      emit({ type: "phase", phase: "create", status: "error" });
      return report({ themeId: chosen.theme, starter: bp.goodbarberTarget.starter });
    }
    appId = extractAppId(created);
    draft = extractDraftSecret(created);
    if (!appId && draft) {
      // Rattachement du draft au compte authentifié (images, contenus, Studio exigent un compte)
      const kept = await safeMcpCall("create", "myapp_create", { draft });
      const keptId = kept ? extractAppId(kept) : undefined;
      if (keptId) {
        appId = keptId;
        draft = undefined;
      } else {
        const url = kept ? extractUrls(kept)[0] : undefined;
        emit({ type: "needs_user", message: "GoodBarber demande de rattacher l'app à votre compte (connexion / création de compte). Le design de base est appliqué sur le draft ; les contenus seront injectés une fois l'app rattachée.", url });
        warn("create", "App restée en draft (72 h) : images, contenus et Studio nécessitent le rattachement au compte.");
      }
    }
    emit({ type: "phase", phase: "create", status: "done", detail: appId ? `App ${appId} créée dans votre compte` : "Draft créé" });
  }
  const target: Record<string, unknown> = appId ? { app: appId } : { draft };
  const isDraft = !appId;

  /* ======================= 3. READ ======================= */
  emit({ type: "phase", phase: "read", status: "running" });
  const appRead = await safeMcpCall("read", "myapp_get_app", { ...target });
  let pages: AppPage[] = appRead ? extractPages(appRead) : [];
  const homeBlocksRead = appRead ? extractHomeBlocks(appRead) : [];
  emit({ type: "phase", phase: "read", status: appRead ? "done" : "error", detail: `${pages.length} pages · ${homeBlocksRead.length} blocs Home lus` });

  // App existante : les pages de démo du starter (non reprises par le Blueprint) et les doublons éventuels sont masqués — réversible,
  // en brouillon jusqu'au Publish. Les blocs Home de démo sont traités à la recomposition de la Home.
  if (existingMode && appRead) {
    const wanted = new Set([...bp.sections.map((x) => normalizeLabel(x.title)), ...(bp.customCodeIdea?.title ? [normalizeLabel(bp.customCodeIdea.title)] : [])]);
    const rawPages = ((appRead.json as { pages?: Array<Record<string, unknown>> } | undefined)?.pages ?? []);
    const folderIdsWithChildren = new Set(rawPages.map((p) => (typeof p.folder === "string" ? p.folder : undefined)).filter(Boolean) as string[]);

    const toHide: AppPage[] = [];
    const seenWanted = new Set<string>();
    let keptDecouvrirFolderId: string | undefined;
    const sortedPages = [...pages].sort((a, b) => {
      const aChild = a.id && folderIdsWithChildren.has(a.id) ? 1 : 0;
      const bChild = b.id && folderIdsWithChildren.has(b.id) ? 1 : 0;
      if (aChild !== bChild) return bChild - aChild;
      const aPub = a.published !== false ? 1 : 0;
      const bPub = b.published !== false ? 1 : 0;
      return bPub - aPub;
    });
    for (const pg of sortedPages) {
      const norm = normalizeLabel(pg.name);
      if (pg.type === "folder") {
        if (norm === "decouvrir") {
          if (!keptDecouvrirFolderId && pg.id) keptDecouvrirFolderId = pg.id;
          else if (pg.id && pg.published !== false) toHide.push(pg);
        } else if (!wanted.has(norm) && pg.published !== false) {
          toHide.push(pg);
        }
        continue;
      }
      if (wanted.has(norm)) {
        if (seenWanted.has(norm)) {
          if (pg.published !== false) toHide.push(pg);
        } else {
          seenWanted.add(norm);
        }
        continue;
      }
      if (pg.type && DEMO_PAGE_TYPES.has(pg.type)) {
        toHide.push(pg);
      }
    }
    const hidden: string[] = [];
    const hiddenIds = new Set<string>();
    for (const pg of toHide) {
      if (!pg.id) continue;
      const r = await safeMcpCall("read", "myapp_change", { ...target, target: { scope: "page", page: pg.id }, changes: [{ intent: "visibility", value: false }] });
      if (r) {
        hidden.push(pg.name);
        hiddenIds.add(pg.id);
      }
    }
    if (hiddenIds.size) pages = pages.filter((p) => !p.id || !hiddenIds.has(p.id));
    if (hidden.length) warn("read", `${hidden.length} page(s) de démo / doublon(s) du starter masquée(s) : ${hidden.join(", ")} (réversible).`);
  }

  /* ======================= 4. DESIGN ======================= */
  emit({ type: "phase", phase: "design", status: "running", detail: `Palette WCAG ${bp.brandDna.palette.primary} · ${bp.brandDna.fontHeading} / ${bp.brandDna.fontBody}` });
  // 4a. Couleurs : lecture des adresses de la palette puis changements groupés (≤ 20)
  const paletteRead = await safeMcpCall("design", "myapp_get_app", { ...target, target: { scope: "app", part: "palette" }, intent: "colors" });
  const colorAddresses = paletteRead ? extractAddresses(paletteRead, "colors") : [];
  const colorChanges = mapPaletteToAddresses(colorAddresses, bp).map(({ address, value }) => ({
    intent: "colors",
    ...(address.role ? { role: address.role } : {}),
    ...(address.item ? { item: address.item } : {}),
    ...(address.detail ? { detail: address.detail } : {}),
    value,
  }));
  if (colorChanges.length) {
    for (const batch of chunkChanges(colorChanges)) {
      const r = await safeMcpCall("design", "myapp_change", { ...target, target: { scope: "app", part: "palette" }, changes: batch });
      if (r) counts.designChanges += batch.length;
    }
  } else {
    warn("design", "Aucune adresse de couleur lisible dans la palette : couleurs non modifiées (aucune adresse devinée).");
  }

  // 4b. Polices : disponibilité vérifiée (include fonts + query) sur chaque candidat de la pile avant tout changement
  const fontProbe = await safeMcpCall("design", "myapp_get_app", { ...target, target: { scope: "app", part: "typography" }, intent: "fonts", include: ["fonts"], query: splitFontCandidates(bp.brandDna.fontHeading)[0] ?? bp.brandDna.fontHeading });
  const fontAddresses = fontProbe ? extractAddresses(fontProbe, "fonts").filter((a) => !a.detail || a.detail === "family") : [];
  const resolveAvailableFont = async (stack: string, initialRead?: McpToolResult): Promise<string | undefined> => {
    const candidates = splitFontCandidates(stack);
    for (const [idx, fam] of candidates.entries()) {
      const res = idx === 0 && initialRead
        ? initialRead
        : await safeMcpCall("design", "myapp_get_app", { ...target, target: { scope: "app", part: "typography" }, intent: "fonts", include: ["fonts"], query: fam });
      const hay = res ? res.text + JSON.stringify(res.json ?? "") : "";
      if (new RegExp(fam.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(hay)) return fam;
    }
    return undefined;
  };
  const resolvedHeading = await resolveAvailableFont(bp.brandDna.fontHeading, fontProbe);
  const resolvedBody = bp.brandDna.fontBody === bp.brandDna.fontHeading ? resolvedHeading : await resolveAvailableFont(bp.brandDna.fontBody);
  const fontChanges = fontAddresses
    .map((a) => {
      const hay = normalizeLabel(`${a.label} ${a.item ?? ""} ${a.role ?? ""}`);
      const isTitle = /title|titre|heading|header|headline|name/.test(hay);
      const family = isTitle ? resolvedHeading : resolvedBody;
      return family ? { intent: "fonts", ...(a.role ? { role: a.role } : {}), ...(a.item ? { item: a.item } : {}), detail: "family", value: family } : undefined;
    })
    .filter(Boolean) as Array<Record<string, unknown>>;
  if (fontChanges.length) {
    for (const batch of chunkChanges(fontChanges)) {
      const r = await safeMcpCall("design", "myapp_change", { ...target, target: { scope: "app", part: "typography" }, changes: batch });
      if (r) counts.designChanges += batch.length;
    }
  } else warn("design", `Polices « ${bp.brandDna.fontHeading} / ${bp.brandDna.fontBody} » non confirmées disponibles : polices du look conservées.`);

  // 4c. Type de menu (si le starter avait un menu différent de celui du Blueprint)
  const currentMenuType = (appRead?.json as { app?: { menu_type?: string } } | undefined)?.app?.menu_type;
  if (currentMenuType && currentMenuType !== bp.goodbarberTarget.recommendedMenuType && !opts.dryRun) {
    const menuRead = await safeMcpCall("design", "myapp_get_app", { ...target, target: { scope: "menu" } });
    const menuTypeAddr = menuRead ? extractAddresses(menuRead, "menu_type")[0] : undefined;
    const allowedMenu = ((menuTypeAddr?.allowed as { values?: string[] } | undefined)?.values ?? []) as string[];
    const wantedMenu = allowedMenu.includes(bp.goodbarberTarget.recommendedMenuType)
      ? bp.goodbarberTarget.recommendedMenuType
      : allowedMenu.find((v) => /tab_bar/i.test(v));
    if (menuTypeAddr && wantedMenu && wantedMenu !== currentMenuType) {
      const r = await safeMcpCall("design", "myapp_change", { ...target, target: { scope: "menu" }, changes: [{ intent: "menu_type", ...(menuTypeAddr.item ? { item: menuTypeAddr.item } : {}), value: wantedMenu }] });
      if (r) counts.designChanges++;
    }
  }

  // 4c-bis. Titre affiché dans la barre d'en-tête (part: "header", distinct de app.name)
  if (!isDraft) {
    const headerTextRead = await safeMcpCall("design", "myapp_get_app", { ...target, target: { scope: "app", part: "header" }, intent: "texts" });
    const titleAddr = headerTextRead ? extractAddresses(headerTextRead, "texts").find((a) => a.item === "title") : undefined;
    if (titleAddr && normalizeLabel(String(titleAddr.value ?? "")) !== normalizeLabel(bp.appName)) {
      const maxLen = (titleAddr.allowed as { max_length?: number } | undefined)?.max_length ?? 30;
      const r = await safeMcpCall("design", "myapp_change", { ...target, target: { scope: "app", part: "header" }, changes: [{ intent: "texts", item: "title", value: fitText(bp.appName, maxLen) }] });
      if (r) counts.designChanges++;
    }
  }

  // 4d. Logo : ciblé explicitement sur part: "header", HTTPS public vérifié, badges partenaires exclus, seul dans son appel
  const validLogoUrl = bp.brandDna.logoUrl && !BADGE_OR_PARTNER_LOGO.test(bp.brandDna.logoUrl) ? bp.brandDna.logoUrl : undefined;
  if (bp.brandDna.logoUrl && !validLogoUrl) {
    warn("design", `Logo ignoré car détecté comme badge/label partenaire : ${bp.brandDna.logoUrl}`);
  }
  if (validLogoUrl && !isDraft) {
    if (await verifyImage(validLogoUrl)) {
      const logoRead = await safeMcpCall("design", "myapp_get_app", { ...target, target: { scope: "app", part: "header" }, intent: "logo" });
      const logoAddr = logoRead ? extractAddresses(logoRead, "logo")[0] : undefined;
      if (logoAddr) {
        const r = await safeMcpCall("design", "myapp_change", { ...target, target: { scope: "app", part: "header" }, changes: [{ intent: "logo", ...(logoAddr.role ? { role: logoAddr.role } : {}), ...(logoAddr.item ? { item: logoAddr.item } : {}), ...(logoAddr.detail ? { detail: logoAddr.detail } : {}), value: validLogoUrl }] });
        if (r) counts.designChanges++;
      } else warn("design", "Emplacement du logo non lisible : logo non appliqué.");
    } else warn("design", "Logo non hébergé en HTTPS public (monogramme local ?) : configurez NEXT_PUBLIC_APP_URL (tunnel) ou Cloudinary.");
  }
  emit({ type: "phase", phase: "design", status: "done", detail: `${counts.designChanges} changements de design appliqués` });

  /* ======================= 5. STRUCTURE ======================= */
  emit({ type: "phase", phase: "structure", status: "running", detail: `${bp.sections.length} rubriques typées` });
  const pageRefBySection = new Map<string, string>();
  const isShopApp = ["ecommerce", "other_shop", "grocery", "local_delivery", "restaurant"].includes(bp.goodbarberTarget.starter);
  const sectionsToBuild = [...bp.sections];
  if (bp.customCodeIdea?.enabled && !opts.skipStudio) {
    sectionsToBuild.push({
      key: "__custom_code",
      title: bp.customCodeIdea.title,
      goodbarberType: "custom_code",
      inMainMenu: sectionsToBuild.filter((x) => x.inMainMenu).length < 5,
      iconHint: "sparkles",
      rationale: bp.customCodeIdea.purpose,
      items: [],
    });
  }
  for (const s of sectionsToBuild) {
    const type = pageTypeFor(s.goodbarberType);
    if (["article", "event", "map", "photo", "video"].includes(s.goodbarberType) && s.items.length === 0) {
      warn("structure", `Rubrique « ${s.title} » sans contenu sourcé : non créée (pas de page vide dans l'app).`);
      continue;
    }
    if (!type) {
      if (s.goodbarberType === "shop" && !isShopApp) warn("structure", `Rubrique « ${s.title} » (boutique) : le starter choisi n'a pas de boutique — produits listés en article.`);
      continue;
    }
    const sameName = pages.filter((p) => normalizeLabel(p.name) === normalizeLabel(s.title));
    // Une page du même nom mais d'un AUTRE type (ex. ancienne liste d'articles devenue page à blocs) ne peut pas
    // recevoir ce contenu : on la masque et on crée la page du bon type.
    const existing = sameName.find((p) => !p.type || p.type === type);
    for (const stale of sameName.filter((p) => p !== existing && p.type && p.type !== type && p.id && p.published !== false)) {
      await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "page", page: stale.id }, changes: [{ intent: "visibility", value: false }] });
      warn("structure", `Page « ${stale.name} » (${stale.type}) masquée : « ${s.title} » est maintenant une page ${type}.`);
    }
    if (existing) {
      if (existing.published === false && existing.id) {
        await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "page", page: existing.id }, changes: [{ intent: "visibility", value: true }] });
      }
      pageRefBySection.set(s.key, existing.id ?? existing.name);
      continue;
    }
    const added = await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "page", type, name: s.title, where: { in_menu: s.inMainMenu } } }, () => ({ ...target, add: { kind: "page", type, name: s.title } }));
    if (added) {
      counts.pagesAdded++;
      pageRefBySection.set(s.key, extractNewId(added, /^(page_id|id|page)$/) ?? s.title);
      for (const cat of (s.categories ?? []).slice(0, 6)) {
        await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "category", in: pageRefBySection.get(s.key), name: cat } });
      }
    }
  }
  // Relecture : IDs réels des pages créées (jamais devinés) — GoodBarber ajoute aussi un bloc Home par page créée
  let snap = await safeMcpCall("structure", "myapp_get_app", { ...target });
  if (snap) pages = extractPages(snap);
  for (const s of sectionsToBuild) {
    const p = pages.find((x) => normalizeLabel(x.name) === normalizeLabel(s.title));
    if (p?.id) pageRefBySection.set(s.key, p.id);
  }
  const rawBlocks = () => (snap?.json as { home_blocks?: Array<Record<string, unknown>> } | undefined)?.home_blocks ?? [];
  const sectionByPage = new Map<string, BlueprintSection>();
  for (const s of sectionsToBuild) if (pageRefBySection.get(s.key)) sectionByPage.set(String(pageRefBySection.get(s.key)), s);

  // Zéro page orpheline : les pages secondaires (inMainMenu: false) sont regroupées dans un dossier « Découvrir » du menu
  const secondaryPages = sectionsToBuild
    .filter((s) => !s.inMainMenu && /^\d+$/.test(String(pageRefBySection.get(s.key) ?? "")))
    .map((s) => ({ s, id: String(pageRefBySection.get(s.key)!) }));
  if (secondaryPages.length && !opts.dryRun) {
    let folderPage = pages.find((p) => p.type === "folder" && normalizeLabel(p.name) === "decouvrir");
    if (!folderPage) {
      const fAdd = await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "page", type: "folder", name: "Découvrir", where: { in_menu: true } } });
      if (fAdd) {
        counts.pagesAdded++;
        const fSnap = await safeMcpCall("structure", "myapp_get_app", { ...target });
        if (fSnap) pages = extractPages(fSnap);
        folderPage = pages.find((p) => p.type === "folder" && normalizeLabel(p.name) === "decouvrir");
      }
    }
    if (folderPage?.id) {
      for (const [idx, sec] of secondaryPages.entries()) {
        await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "page", page: sec.id }, changes: [{ intent: "order", value: { folder: folderPage.id, position: idx + 1 } }] });
      }
    } else {
      const menuPages = new Set(Object.values(((snap?.json as { menu?: { zones?: Record<string, Array<Record<string, unknown>>> } } | undefined)?.menu?.zones) ?? {}).flat().map((m) => String(m.page ?? "")));
      for (const sec of secondaryPages) {
        if (!menuPages.has(sec.id)) {
          await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "menu_item", type: "link", name: sec.s.title, source: sec.id } });
        }
      }
    }
    snap = await safeMcpCall("structure", "myapp_get_app", { ...target });
    if (snap) pages = extractPages(snap);
  }

  /* ---- Home sur mesure : bannière · grille Accès rapide (navigation + Visual Shortcuts) · jusqu'à 5 rubriques ---- */
  const featured = bp.homeBlocks
    .filter((hb) => hb.targetSectionKey && /^\d+$/.test(String(pageRefBySection.get(hb.targetSectionKey) ?? "")))
    .slice(0, 5)
    .map((hb) => ({ hb, page: String(pageRefBySection.get(hb.targetSectionKey!)) }));
  const wantsShortcuts = bp.homeBlocks.some((hb) => hb.kind === "links_shortcuts" || hb.kind === "shortcuts_grid");
  const allSectionPages = sectionsToBuild
    .map((s) => ({ s, pageId: String(pageRefBySection.get(s.key) ?? "") }))
    .filter((x) => /^\d+$/.test(x.pageId));
  const navBlocks = rawBlocks().filter((b) => b.type === "navigation");
  const heroRaw = navBlocks[0];
  let shortcutsNavId = wantsShortcuts && navBlocks[1]?.id !== undefined ? String(navBlocks[1].id) : undefined;
  const keptByPage = new Map<string, string>();
  const removedCandidateIds = new Set<string>();
  for (const b of rawBlocks()) {
    const id = String(b.id);
    if (b === heroRaw || (shortcutsNavId && id === String(shortcutsNavId))) continue;
    const page = String(b.page ?? "");
    if (b.type === "content" && featured.some((f) => f.page === page) && !keptByPage.has(page)) {
      keptByPage.set(page, id);
      continue;
    }
    // Blocs de démo du starter, doublons créés avec les pages, réseaux sociaux de démo : retirés
    if (["content", "social", "navigation", "quotes", "countdown", "newsletter", "ads"].includes(String(b.type))) {
      removedCandidateIds.add(id);
      const r = await safeMcpCall("structure", "myapp_remove", { ...target, target: { scope: "home_block", item: id } });
      if (r && /pending|confirm/i.test(r.text)) warn("structure", `Bloc Home « ${String(b.name ?? id)} » : GoodBarber demande une confirmation pour le retirer (aperçu / back-office).`);
    }
  }
  for (const f of featured) {
    if (keptByPage.has(f.page)) continue;
    const r = await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "home_block", type: "content", name: f.hb.title, source: f.page } });
    if (r) counts.homeBlocksAdded++;
  }

  // Configure un bloc `navigation` en grille de raccourcis (`Visual Shortcuts` / `Shortcuts`) :
  // lit avec `intent: "layout"`, réutilise le 1er lien vide par défaut, puis écrit cible, image, icône et textes (en dernier).
  const configureShortcutsNavBlock = async (blockId: string, list: Array<{ s: BlueprintSection; pageId: string }>) => {
    if (!list.length) return;
    const navLayoutRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: blockId, part: "block" }, intent: "layout" });
    const layoutAddr = navLayoutRead ? extractAddresses(navLayoutRead, "layout")[0] : undefined;
    const allowedLayouts = ((layoutAddr?.allowed as { values?: string[] } | undefined)?.values ?? []) as string[];
    // Accès rapide = grille d'ICÔNES, jamais une pile de tuiles photo : sept tuiles plein-largeur avec des photos
    // qui se ressemblent alourdissent la Home (et les photos du site ne parlent presque jamais de la rubrique).
    // Les photos sont réservées aux blocs de contenu (carrousels, agenda) où elles illustrent un vrai élément.
    const tileImages: Array<string | undefined> = [];
    const iconLayout =
      allowedLayouts.find((v) => /grid with icon/i.test(v)) ??
      allowedLayouts.find((v) => /^shortcuts$/i.test(v)) ??
      allowedLayouts.find((v) => /icon/i.test(v)) ??
      allowedLayouts.find((v) => /shortcuts/i.test(v) && !/visual/i.test(v));
    const shortcutLayout = iconLayout ?? allowedLayouts.find((v) => /shortcuts/i.test(v));
    if (!iconLayout) warn("structure", "Grille d'accès rapide : pas de gabarit à icônes disponible sur ce modèle, un gabarit visuel est utilisé.");
    if (shortcutLayout && shortcutLayout !== layoutAddr?.value) {
      const r = await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "home_block", item: blockId, part: "block" }, changes: [{ intent: "layout", value: shortcutLayout }] });
      if (r) counts.designChanges++;
    }

    const existingLinks = navLayoutRead ? findAllElements(navLayoutRead.json, "link:") : [];
    const targetCount = Math.max(Math.min(6, list.length), Math.min(existingLinks.length, list.length));
    const targetShortcuts = list.slice(0, targetCount);
    let linkRefs = [...existingLinks];

    if (existingLinks.length < targetShortcuts.length) {
      for (const sp of targetShortcuts.slice(existingLinks.length)) {
        await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "block_link", in: blockId, source: sp.pageId } });
      }
      const afterAddRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: blockId, part: "block" }, intent: "layout" });
      if (afterAddRead) linkRefs = findAllElements(afterAddRead.json, "link:");
    } else if (existingLinks.length > targetShortcuts.length) {
      for (const extraRef of existingLinks.slice(targetShortcuts.length)) {
        await safeMcpCall("structure", "myapp_remove", { ...target, target: { scope: "home_block", item: blockId, part: "block", element: extraRef } });
      }
      const afterRmRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: blockId, part: "block" }, intent: "layout" });
      if (afterRmRead) linkRefs = findAllElements(afterRmRead.json, "link:");
    }

    for (const [idx, linkRef] of linkRefs.entries()) {
      const sp = targetShortcuts[idx % targetShortcuts.length];
      const elTarget = { scope: "home_block", item: blockId, part: "block", element: linkRef };
      const elRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: elTarget });
      const elAddrs = elRead ? extractAddresses(elRead) : [];

      const linkAddr = elAddrs.find((a) => a.intent === "link");
      const currentLinkPage = (linkAddr?.value as { page?: string } | undefined)?.page;
      if (linkAddr && String(currentLinkPage ?? "") !== sp.pageId) {
        const rLink = await safeMcpCall("structure", "myapp_change", { ...target, target: elTarget, changes: [{ intent: "link", item: linkAddr.item ?? "link", value: { page: sp.pageId } }] });
        if (rLink) counts.designChanges++;
      }

      const imgAddr = elAddrs.find((a) => a.intent === "images" && a.detail === "image");
      if (imgAddr) {
        const secImg = tileImages[idx];
        if (secImg) {
          const rImg = await safeMcpCall("structure", "myapp_change", { ...target, target: elTarget, changes: [{ intent: "images", ...(imgAddr.item ? { item: imgAddr.item } : {}), detail: "image", value: secImg }] });
          if (rImg) counts.designChanges++;
        }
      }

      const iconAddr = elAddrs.find((a) => a.intent === "icons");
      if (iconAddr) {
        const iRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: elTarget, intent: "icons", include: ["icons"], query: iconQuery(sp.s.iconHint) });
        const iconId = iRead ? pickIcon(iRead.json, iconQuery(sp.s.iconHint)) : undefined;
        if (iconId) {
          const rIcon = await safeMcpCall("structure", "myapp_change", { ...target, target: elTarget, changes: [{ intent: "icons", item: iconAddr.item ?? "item", value: { icon_id: iconId } }] });
          if (rIcon) counts.designChanges++;
        }
      }

      // Textes en dernier (modifier link.title renomme element link:...) + masquer le bouton interne
      const finalChanges: Array<Record<string, unknown>> = [];
      const btnVisAddr = elAddrs.find((a) => a.intent === "visibility" && a.item === "link.button");
      if (btnVisAddr && btnVisAddr.value === true) {
        finalChanges.push({ intent: "visibility", item: "link.button", value: false });
      }
      // Sous-titre : seulement s'il apporte quelque chose (jamais le titre répété) ; sinon on masque la ligne
      const rawDesc = sp.s.items[0]?.title ?? "";
      const descAddsInfo = rawDesc && normalizeLabel(rawDesc) !== normalizeLabel(sp.s.title) && sp.s.items.length > 1;
      const descVis = elAddrs.find((a) => a.intent === "visibility" && a.item === "link.description");
      if (!descAddsInfo && descVis && descVis.value === true) finalChanges.push({ intent: "visibility", item: "link.description", value: false });
      const wantedTexts: Record<string, string> = {
        "link.title": sp.s.title,
        ...(descAddsInfo ? { "link.description": rawDesc } : {}),
        "link.button_title": "Ouvrir",
      };
      for (const a of elAddrs) {
        if (a.intent === "texts" && a.item && wantedTexts[a.item]) {
          const maxLen = (a.allowed as { max_length?: number } | undefined)?.max_length ?? (a.item === "link.title" ? 30 : 40);
          finalChanges.push({ intent: "texts", item: a.item, value: fitText(wantedTexts[a.item], maxLen) });
        }
      }
      if (finalChanges.length) {
        const rTxt = await safeMcpCall("structure", "myapp_change", { ...target, target: elTarget, changes: finalChanges });
        if (rTxt) counts.designChanges += finalChanges.length;
      }
    }
  };

  // Grille « Accès rapide » : sur la Home, c'est un bloc `navigation` avec layout `Visual Shortcuts` / `Shortcuts` (jamais `type: "shortcuts"`).
  if (!shortcutsNavId && wantsShortcuts && allSectionPages.length && !isDraft) {
    const added = await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "home_block", type: "navigation", name: "Accès rapide" } });
    if (added) {
      counts.homeBlocksAdded++;
      shortcutsNavId = extractNewId(added, /^(id|block_id|home_block_id|item_id)$/);
      snap = await safeMcpCall("structure", "myapp_get_app", { ...target });
      if (!shortcutsNavId) {
        shortcutsNavId = rawBlocks().find((b) => b.type === "navigation" && String(b.id) !== String(heroRaw?.id ?? ""))?.id as string | undefined;
      }
    }
  }
  if (shortcutsNavId && allSectionPages.length && !isDraft) {
    await configureShortcutsNavBlock(shortcutsNavId, allSectionPages);
  }

  snap = await safeMcpCall("structure", "myapp_get_app", { ...target });
  // Modèle sans bannière : on en crée une (bloc de navigation + un lien vers la première rubrique)
  const firstPage = bp.sections.map((x) => String(pageRefBySection.get(x.key) ?? "")).find((p) => /^\d+$/.test(p));
  if (!rawBlocks().some((b) => b.type === "navigation" && String(b.id) !== String(shortcutsNavId ?? "")) && !heroRaw && firstPage && !isDraft && !opts.dryRun) {
    const added = await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "home_block", type: "navigation", name: bp.appName } });
    const newId = added ? extractNewId(added, /^(id|block_id|home_block_id|item_id)$/) : undefined;
    if (added) {
      counts.homeBlocksAdded++;
      snap = await safeMcpCall("structure", "myapp_get_app", { ...target });
      const navId = newId ?? (rawBlocks().find((b) => b.type === "navigation" && String(b.id) !== String(shortcutsNavId ?? ""))?.id as string | undefined);
      if (navId) await safeMcpCall("structure", "myapp_add", { ...target, add: { kind: "block_link", in: String(navId), source: firstPage } });
      snap = await safeMcpCall("structure", "myapp_get_app", { ...target });
    }
  }
  const heroId = (heroRaw?.id ?? rawBlocks().find((b) => b.type === "navigation" && String(b.id) !== String(shortcutsNavId ?? ""))?.id) as string | undefined;
  const pendingRemovalIds = rawBlocks().filter((b) => removedCandidateIds.has(String(b.id))).map((b) => String(b.id));
  // Tout bloc `navigation` résiduel resté en attente de suppression devient aussi une grille propre de liens secondaires
  if (!isDraft) {
    const secondaryNavList = allSectionPages.filter((x) => !x.s.inMainMenu);
    for (const pid of pendingRemovalIds) {
      const blk = rawBlocks().find((b) => String(b.id) === pid);
      if (blk?.type === "navigation" && pid !== heroId && pid !== shortcutsNavId) {
        // Bloc de démo qu'on ne peut pas supprimer sans confirmation : on le masque plutôt que de le transformer en
        // seconde pile de tuiles (c'était la source des tuiles répétées sur la Home)
        const visRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: pid, part: "block" }, intent: "visibility" });
        const blockVis = visRead ? extractAddresses(visRead, "visibility").find((a) => !a.item || a.item === "block" || a.item === "visible") : undefined;
        const hidden = blockVis
          ? await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "home_block", item: pid, part: "block" }, changes: [{ intent: "visibility", ...(blockVis.item ? { item: blockVis.item } : {}), value: false }] })
          : undefined;
        if (hidden) counts.designChanges++;
        else await configureShortcutsNavBlock(pid, secondaryNavList.length ? secondaryNavList : allSectionPages);
      }
    }
  }
  const featuredBlockIds = featured
    .map((f) => rawBlocks().find((b) => b.type === "content" && String(b.page) === f.page && !removedCandidateIds.has(String(b.id)))?.id as string | undefined)
    .filter(Boolean)
    .map(String);
  const ordered = [heroId, shortcutsNavId, ...featuredBlockIds, ...pendingRemovalIds].filter(Boolean).map(String);
  for (const [i, id] of ordered.entries()) {
    await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "home_block", item: id }, changes: [{ intent: "order", value: { position: i + 1 } }] });
  }

  // Blocs de contenu : une mise en page DIFFÉRENTE par bloc (carrousel, liste compacte, grille) pour que la Home
  // ne répète pas le même motif. Valeurs permises lues d'abord ; jamais deux blocs voisins identiques.
  if (!isDraft) {
    const usedLayouts: string[] = [];
    for (const [i, bid] of featuredBlockIds.entries()) {
      const lr = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: bid, part: "block" }, intent: "layout" });
      const la = lr ? extractAddresses(lr, "layout")[0] : undefined;
      const allowed = ((la?.allowed as { values?: string[] } | undefined)?.values ?? []) as string[];
      const kind = featured[i]?.hb.kind ?? "content_carousel";
      const choice = pickHomeLayout(allowed, kind, usedLayouts);
      if (choice) usedLayouts.push(choice);
      if (choice && choice !== la?.value) {
        const r = await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "home_block", item: bid, part: "block" }, changes: [{ intent: "layout", value: choice }] });
        if (r) counts.designChanges++;
      }
    }
  }

  // Afficher le titre d'en-tête de chaque bloc de contenu sur la Home (désactivé par défaut sur GoodBarber)
  if (!isDraft) {
    for (const bid of featuredBlockIds) {
      const visRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: bid, part: "block" }, intent: "visibility" });
      const hdrVis = visRead ? extractAddresses(visRead, "visibility").find((a) => a.item === "header") : undefined;
      if (hdrVis && hdrVis.value === false) {
        const r = await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "home_block", item: bid, part: "block" }, changes: [{ intent: "visibility", item: "header", value: true }] });
        if (r) counts.designChanges++;
      }
    }
  }

  // Bannière : photo d'ambiance, textes, bouton contrasté et lien à l'identité de la structure
  const firstSection = bp.sections.find((x) => /^\d+$/.test(String(pageRefBySection.get(x.key) ?? "")));
  if (heroId && !isDraft) {
    const blockRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: heroId, part: "block" }, intent: "layout" });
    const linkRef = blockRead ? findLinkElement(blockRead.json) : undefined;
    if (linkRef) {
      const heroTarget = { scope: "home_block", item: heroId, part: "block", element: linkRef };
      if (bp.brandDna.heroImageUrl && (await verifyImage(bp.brandDna.heroImageUrl))) {
        const r = await safeMcpCall("structure", "myapp_change", { ...target, target: heroTarget, changes: [{ intent: "images", detail: "image", value: bp.brandDna.heroImageUrl }] });
        if (r) counts.designChanges++;
      }
      // Le lien avant les textes : l'élément est nommé d'après son titre (« link:Start here »)
      if (firstSection) {
        const r = await safeMcpCall("structure", "myapp_change", { ...target, target: heroTarget, changes: [{ intent: "link", item: "link", value: { page: pageRefBySection.get(firstSection.key) } }] });
        if (r) counts.designChanges++;
      }
      const linkRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: heroTarget, intent: "texts" });
      const addrs = linkRead ? extractAddresses(linkRead, "texts") : [];
      const wantedTexts: Record<string, string | undefined> = { "link.title": bp.appName, "link.description": bp.tagline, "link.button_title": firstSection?.title };
      const textChanges = addrs
        .filter((a) => a.item && wantedTexts[a.item])
        .map((a) => ({ intent: "texts", item: a.item, value: fitText(wantedTexts[a.item!]!, (a.allowed as { max_length?: number } | undefined)?.max_length ?? 40) }));
      if (textChanges.length) {
        const r = await safeMcpCall("structure", "myapp_change", { ...target, target: heroTarget, changes: textChanges });
        if (r) counts.designChanges += textChanges.length;
      }
    }
    const heroColorRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "home_block", item: heroId, part: "block" }, intent: "colors" });
    const heroColorAddrs = heroColorRead ? extractAddresses(heroColorRead, "colors") : [];
    const toWhite = heroColorAddrs.filter(
      (a) => a.detail === "color" && /^(action_button\.text|link_title|link_description)$/.test(a.item ?? "") && String(a.value ?? "").toUpperCase() !== "#FFFFFF",
    );
    if (toWhite.length) {
      const r = await safeMcpCall("structure", "myapp_change", {
        ...target,
        target: { scope: "home_block", item: heroId, part: "block" },
        changes: toWhite.map((a) => ({ intent: "colors", ...(a.role ? { role: a.role } : {}), item: a.item, detail: "color", value: "#FFFFFF" })),
      });
      if (r) counts.designChanges += toWhite.length;
    }
  }

  // Action rapide de la barre d'en-tête (remplacer « Ask me anything » du starter par une vraie rubrique)
  if (existingMode && !isDraft) {
    const headerActionRead = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "app", part: "header" }, intent: "link" });
    const actionRef = headerActionRead ? findAllElements(headerActionRead.json, "action:")[0] : undefined;
    const actionSec =
      sectionsToBuild.find((s) => (s.goodbarberType === "form" || s.goodbarberType === "custom_code" || s.goodbarberType === "about") && /^\d+$/.test(String(pageRefBySection.get(s.key) ?? ""))) ??
      sectionsToBuild.find((s) => /^\d+$/.test(String(pageRefBySection.get(s.key) ?? "")));
    const actionPageId = actionSec ? String(pageRefBySection.get(actionSec.key)) : undefined;
    if (actionRef && actionSec && actionPageId) {
      const elTarget = { scope: "app", part: "header", element: actionRef };
      const rLink = await safeMcpCall("structure", "myapp_change", { ...target, target: elTarget, changes: [{ intent: "link", item: "action", value: { page: actionPageId } }] });
      if (rLink) counts.designChanges++;
      const rTitle = await safeMcpCall("structure", "myapp_change", { ...target, target: elTarget, changes: [{ intent: "texts", item: "action.title", value: fitText(actionSec.title, 32) }] });
      if (rTitle) counts.designChanges++;
    }
  }

  /* ---- Menu : une icône parlante par rubrique (bibliothèque GoodBarber interrogée, jamais d'icon_id deviné) ---- */
  const menuItems = Object.values(((snap?.json as { menu?: { zones?: Record<string, Array<Record<string, unknown>>> } } | undefined)?.menu?.zones) ?? {}).flat();
  for (const mi of menuItems.filter((m) => m.type === "link" && m.id && sectionByPage.has(String(m.page)))) {
    const sec = sectionByPage.get(String(mi.page))!;
    const itemTarget = { scope: "menu_item", item: String(mi.id) };
    const read = await safeMcpCall("structure", "myapp_get_app", { ...target, target: itemTarget, intent: "icons", include: ["icons"], query: iconQuery(sec.iconHint) });
    const iconId = read ? pickIcon(read.json, iconQuery(sec.iconHint)) : undefined;
    if (iconId) {
      const r = await safeMcpCall("structure", "myapp_change", { ...target, target: itemTarget, changes: [{ intent: "icons", item: "item", value: { icon_id: iconId } }] });
      if (r) counts.designChanges++;
    }
  }

  /* ---- Mise en page des listes : visuelle si la rubrique est illustrée, condensée sinon (valeurs lues d'abord) ---- */
  for (const [page, sec] of sectionByPage) {
    if (!/^\d+$/.test(page) || !["article", "event", "video", "map"].includes(sec.goodbarberType)) continue;
    const read = await safeMcpCall("structure", "myapp_get_app", { ...target, target: { scope: "page", page, part: "list" }, intent: "layout" });
    const addr = read ? extractAddresses(read, "layout")[0] : undefined;
    const allowed = ((addr?.allowed as { values?: string[] } | undefined)?.values ?? []) as string[];
    const illustrated = sec.items.length > 0 && sec.items.filter((i) => i.imageUrl).length / sec.items.length >= 0.5;
    const choice = pickTemplate(allowed, illustrated);
    if (choice && choice !== addr?.value) {
      const r = await safeMcpCall("structure", "myapp_change", { ...target, target: { scope: "page", page, part: "list" }, changes: [{ intent: "layout", value: choice }] });
      if (r) counts.designChanges++;
    }
  }
  // Titre texte du logo dans l'en-tête du menu (souvent le nom d'origine de l'app)
  const menuZones = (appRead?.json as { menu?: { zones?: Record<string, Array<Record<string, unknown>>> } } | undefined)?.menu?.zones ?? {};
  for (const logoItem of Object.values(menuZones).flat().filter((i) => i.type === "logo" && i.id)) {
    const itemTarget = { scope: "menu_item", item: String(logoItem.id) };
    const read = await safeMcpCall("structure", "myapp_get_app", { ...target, target: itemTarget, intent: "texts" });
    const addr = read ? extractAddresses(read, "texts").find((a) => a.item === "title") : undefined;
    if (addr && normalizeLabel(String(addr.value ?? "")) !== normalizeLabel(bp.appName)) {
      const r = await safeMcpCall("structure", "myapp_change", { ...target, target: itemTarget, changes: [{ intent: "texts", item: "title", value: fitText(bp.appName, (addr.allowed as { max_length?: number } | undefined)?.max_length ?? 32) }] });
      if (r) counts.designChanges++;
    }
  }
  emit({ type: "phase", phase: "structure", status: "done", detail: `${counts.pagesAdded} pages · ${counts.homeBlocksAdded} blocs Home` });

  /* ======================= 6. CONTENT ======================= */
  if (isDraft) {
    emit({ type: "phase", phase: "content", status: "skipped", detail: "Draft non rattaché : contenus en attente" });
  } else {
    emit({ type: "phase", phase: "content", status: "running" });
    const sectionCache = new Map<string, SectionRef[]>();
    const readSections = async (type: string): Promise<SectionRef[]> => {
      if (!sectionCache.has(type)) {
        const r = await safeMcpCall("content", "content_get", { ...target, type: "section", section_type: type });
        sectionCache.set(type, r ? extractSections(r) : []);
      }
      return sectionCache.get(type)!;
    };

    for (const s of bp.sections) {
      if (!pageRefBySection.has(s.key)) continue; // rubrique non créée (vide ou refusée)
      const ctype = contentTypeFor(s.goodbarberType);
      // La carte et la galerie valent par leur densité : plafonds plus hauts que les listes d'articles
      const items = s.items.slice(0, ctype === "map" || ctype === "photo" ? Math.max(maxItems, 20) : maxItems);
      if (ctype && items.length) {
        const secs = await readSections(ctype);
        const sec = secs.find((x) => normalizeLabel(x.name) === normalizeLabel(s.title)) ?? secs.find((x) => normalizeLabel(x.name).includes(normalizeLabel(s.title)));
        if (!sec) {
          warn("content", `Section « ${s.title} » introuvable via content_get : contenus non injectés (aucun ID deviné).`);
          continue;
        }
        if (ctype === "photo") {
          const existingPhotos = await safeMcpCall("content", "content_get", { type: "photo", section_id: sec.id, per_page: 50 });
          const existingPhotoTitles = new Set<string>();
          if (existingPhotos?.json !== undefined) {
            const collect = (node: unknown) => {
              if (Array.isArray(node)) node.forEach(collect);
              else if (node && typeof node === "object") {
                const o = node as Record<string, unknown>;
                if (typeof o.title === "string") existingPhotoTitles.add(normalizeLabel(o.title));
                Object.values(o).forEach(collect);
              }
            };
            collect(existingPhotos.json);
          }
          const photos: Array<{ image: string; title: string }> = [];
          for (const i of items) {
            if (!existingPhotoTitles.has(normalizeLabel(i.title)) && i.imageUrl && (await verifyImage(i.imageUrl))) {
              photos.push({ image: i.imageUrl, title: i.title });
            }
          }
          for (const batch of chunkChanges(photos, 10)) {
            const r = await safeMcpCall("content", "content_add", { ...target, type: "photo", section_id: sec.id, photos: batch });
            if (r) counts.contentItems += batch.length;
          }
          continue;
        }
        let categoryIds = sec.categoryIds;
        let categories = sec.categories ?? [];
        if (!categoryIds.length) {
          // Une catégorie est requise : on la crée via myapp_add puis on relit (jamais d'ID deviné)
          await safeMcpCall("content", "myapp_add", { ...target, add: { kind: "category", in: pageRefBySection.get(s.key) ?? s.title, name: s.title } });
          sectionCache.delete(ctype);
          const again = (await readSections(ctype)).find((x) => x.id === sec.id);
          categoryIds = again?.categoryIds ?? [];
          categories = again?.categories ?? [];
          if (!categoryIds.length) {
            warn("content", `Aucune catégorie lisible pour « ${s.title} » : contenus non injectés.`);
            continue;
          }
        }
        // Catégories manquantes sur une page existante (ex. sous-catégories de la Carte)
        if (s.categories?.length) {
          const existingCatNames = new Set(categories.map((c) => normalizeLabel(c.name)));
          const missingCats = s.categories.slice(0, 6).filter((cat) => !existingCatNames.has(normalizeLabel(cat)));
          if (missingCats.length) {
            for (const cat of missingCats) {
              await safeMcpCall("content", "myapp_add", { ...target, add: { kind: "category", in: pageRefBySection.get(s.key) ?? s.title, name: cat } });
            }
            sectionCache.delete(ctype);
            const refreshed = (await readSections(ctype)).find((x) => x.id === sec.id);
            if (refreshed?.categoryIds.length) categoryIds = refreshed.categoryIds;
            if (refreshed?.categories?.length) categories = refreshed.categories;
          }
        }
        // Lecture des items existants pour idempotence ou mise à niveau qualitative
        const existingList = await safeMcpCall("content", "content_get", { type: ctype, category_ids: categoryIds, per_page: 100 }, () => ({ type: ctype, per_page: 100 }));
        const existingByTitle = new Map<string, number>();
        const existingItemIds: number[] = [];
        if (existingList?.json !== undefined) {
          const collect = (node: unknown, key?: string) => {
            if (key === "categories") return; // jamais collecter les category_id pour content_remove
            if (Array.isArray(node)) node.forEach((n) => collect(n));
            else if (node && typeof node === "object") {
              const o = node as Record<string, unknown>;
              if (typeof o.title === "string") {
                const oid = typeof o.id === "number" ? o.id : typeof o.id === "string" && /^\d+$/.test(o.id) ? Number(o.id) : undefined;
                if (oid && !categoryIds.includes(oid)) {
                  existingByTitle.set(normalizeLabel(o.title), oid);
                  existingItemIds.push(oid);
                } else if (!existingByTitle.has(normalizeLabel(o.title))) {
                  existingByTitle.set(normalizeLabel(o.title), 0);
                }
              }
              for (const [k, v] of Object.entries(o)) collect(v, k);
            }
          };
          collect(existingList.json);
        }
        // Relance réelle sur app existante : purge des anciennes fiches pauvres de la rubrique avant réinjection riche
        const purgedAllOld = !opts.dryRun && existingMode && has("content_remove") && existingItemIds.length > 0;
        if (purgedAllOld) {
          for (const oldId of [...new Set(existingItemIds)].slice(0, 25)) {
            await safeMcpCall("content", "content_remove", { type: ctype, target: "item", content_id: oldId });
          }
        }
        for (const item of items) {
          const normTitle = normalizeLabel(item.title.slice(0, 250));
          if (!purgedAllOld && existingByTitle.has(normTitle)) continue;
          const wantedCat = ctype === "map" && typeof item.metadata?.category === "string"
            ? categories.find((c) => normalizeLabel(c.name) === normalizeLabel(String(item.metadata!.category)))?.id
            : undefined;
          const ok = await addContentItem(ctype, item, wantedCat ?? categoryIds[0], s);
          if (ok) counts.contentItems++;
        }
      } else if ((s.goodbarberType === "about" || s.goodbarberType === "form") && items.length) {
        const pageId = pageRefBySection.get(s.key);
        if (!pageId || !/^\d+$/.test(pageId)) {
          warn("content", `Page « ${s.title} » : id numérique non lu, corps de page non rempli.`);
          continue;
        }
        // Page à blocs : pour chaque fiche, un bloc texte (titre + corps) PUIS son image dessous. Pas de bannière
        // répétée en tête quand les fiches portent leurs propres images ; la FAQ n'a pas d'images par question.
        const pageBlocks: Array<Record<string, unknown>> = [];
        const isFaq = s.key === "faq";
        const anyOwnImage = !isFaq && items.some((i) => i.imageUrl);
        if (!anyOwnImage && !isFaq && s.goodbarberType === "about" && bp.brandDna.heroImageUrl && (await verifyImage(bp.brandDna.heroImageUrl))) {
          pageBlocks.push({ kind: "photo", image: bp.brandDna.heroImageUrl, alt_text: s.title.slice(0, 200) });
        }
        for (const it of items) {
          const q = it.blocks?.find((b) => b.kind === "quote" && b.text);
          if (q?.text) pageBlocks.push({ kind: "quote", text: q.text.slice(0, 400) });
          const html = `${it.title && items.length > 1 ? `<h2>${it.title}</h2>` : ""}${mdToHtml(it.bodyMarkdown ?? it.summary ?? "")}${sourceFootnote(it)}`;
          pageBlocks.push({ kind: "text", text: html });
          if (!isFaq && it.imageUrl && (await verifyImage(it.imageUrl))) pageBlocks.push({ kind: "photo", image: it.imageUrl, alt_text: it.title.slice(0, 200) });
        }
        const body = await safeMcpCall("content", "content_get", { type: "page", content_id: Number(pageId), with_blocks: true });
        const probe = normalizeLabel((items[0].bodyMarkdown ?? items[0].summary ?? "").slice(0, 80));
        const bodyText = body ? (body.json !== undefined ? JSON.stringify(body.json) : body.text).replace(/<[^>]+>/g, " ") : "";
        if (body && probe && normalizeLabel(bodyText).includes(probe)) continue;
        // Nettoyage des blocs vides ou obsolètes sur la page avant réinjection (mode app existante)
        if (!opts.dryRun && has("content_remove") && body?.json) {
          const oldBlockIds: number[] = [];
          const walkBlocks = (node: unknown) => {
            if (Array.isArray(node)) node.forEach(walkBlocks);
            else if (node && typeof node === "object") {
              const o = node as Record<string, unknown>;
              if (typeof o.id === "number" && ("type" in o || "position" in o) && "content" in o) oldBlockIds.push(o.id);
              Object.values(o).forEach(walkBlocks);
            }
          };
          walkBlocks((body.json as { blocks?: unknown }).blocks ?? body.json);
          for (const bid of oldBlockIds.slice(0, 12)) {
            await safeMcpCall("content", "content_remove", { type: "page", target: "block", content_id: Number(pageId), block_id: bid });
          }
        }
        // content_add accepte 10 blocs par appel : une page longue est ajoutée par lots, dans l'ordre
        for (const batch of chunkChanges(pageBlocks.slice(0, 40), 10)) {
          const r = await safeMcpCall("content", "content_add", { ...target, type: "page", content_id: Number(pageId), blocks: batch });
          if (r) counts.contentItems++;
        }
        if (s.goodbarberType === "form" && s.formFields?.length) warn("content", `Formulaire « ${s.title} » : champs métier suggérés (${s.formFields.map((f) => f.label).join(", ")}) à vérifier dans le back-office.`);
      } else if (s.goodbarberType === "shop" && items.length) {
        if (!isShopApp) continue;
        if (!has("catalog_add")) {
          warn("content", `Rubrique « ${s.title} » : la connexion n'expose pas catalog_add — produits à saisir dans le back-office.`);
          continue;
        }
        for (const item of items) {
          const product = await safeMcpCall("content", "catalog_add", { ...target, type: "product", title: item.title, summary: item.summary ?? "", product_status: "PUBLISHED" });
          const productId = product ? extractNewId(product, /^(product_id|id)$/) : undefined;
          if (!productId) continue;
          const price = String(item.metadata?.price ?? "").replace(/[^\d.,]/g, "").replace(",", ".");
          // Un produit n'a pas de prix tant qu'il n'a pas de variante : variante obligatoire
          if (price) await safeMcpCall("content", "catalog_add", { ...target, type: "variant", product_id: Number(productId), price, stock_quantity: 100 });
          else warn("content", `Produit « ${item.title} » sans prix sourcé : variante non créée (aucun prix inventé).`);
          if (item.imageUrl && (await verifyImage(item.imageUrl))) await safeMcpCall("content", "catalog_add", { ...target, type: "slide", product_id: Number(productId), image: item.imageUrl });
          if (item.bodyMarkdown) {
            await safeMcpCall("content", "catalog_add", { ...target, type: "paragraph", product_id: Number(productId), kind: "text", text: mdToHtml(item.bodyMarkdown) });
          }
          counts.products++;
        }
        if (appId && !opts.dryRun && isPublicApiConfigured()) {
          const promo = await createWelcomePromoCode({ appId });
          if (promo.ok) warn("content", promo.detail);
        }
      }
    }
    emit({ type: "phase", phase: "content", status: "done", detail: `${counts.contentItems} contenus · ${counts.products} produits` });
  }

  async function buildRichItemBlocks(ctype: "article" | "event" | "map" | "video", item: SectionItem): Promise<Array<Record<string, unknown>>> {
    const blocks: Array<Record<string, unknown>> = [];
    if (item.blocks?.length) {
      let textCount = 0;
      const totalTexts = item.blocks.filter((b) => b.kind === "text" && b.text).length;
      for (const b of item.blocks) {
        if (b.kind === "photo" && b.image && ctype !== "video" && (await verifyImage(b.image))) {
          blocks.push({ kind: "photo", image: b.image, is_thumbnail: b.isThumbnail ?? true, ...(b.caption ? { caption: b.caption.slice(0, 250) } : {}), alt_text: (b.altText ?? item.title).slice(0, 500) });
        } else if (b.kind === "quote" && b.text) {
          blocks.push({ kind: "quote", text: b.text.slice(0, 400) });
        } else if (b.kind === "text" && b.text) {
          textCount++;
          blocks.push({ kind: "text", text: mdToHtml(b.text) + (textCount === totalTexts ? sourceFootnote(item) : "") });
        } else if (b.kind === "embed" && b.embed) {
          blocks.push({ kind: "embed", embed: b.embed });
        }
      }
    }
    if (!blocks.some((b) => b.kind === "text")) {
      const body = item.bodyMarkdown ?? item.summary;
      if (body) blocks.push({ kind: "text", text: mdToHtml(body) + sourceFootnote(item) });
    }
    if (!blocks.some((b) => b.kind === "photo") && item.imageUrl && ctype !== "video" && (await verifyImage(item.imageUrl))) {
      blocks.unshift({ kind: "photo", image: item.imageUrl, is_thumbnail: true, alt_text: item.title.slice(0, 500) });
    }
    return blocks.slice(0, 10);
  }

  async function addContentItem(ctype: "article" | "event" | "map" | "video", item: SectionItem, categoryId: number, s: BlueprintSection): Promise<boolean> {
    const blocks = ctype === "video" ? [] : await buildRichItemBlocks(ctype, item);
    const hasValidImg = Boolean(blocks.some((b) => b.kind === "photo"));
    const base: Record<string, unknown> = {
      ...target,
      type: ctype,
      title: item.title.slice(0, 250),
      category_ids: [categoryId],
      ...(item.summary ? { summary: item.summary.slice(0, 300) } : {}),
      ...(ctype === "article" ? { author: bp.appName.slice(0, 255), ...(item.pinned ? { pinned: true } : {}) } : {}),
      ...(blocks.length ? { blocks } : {}),
    };
    const m = item.metadata ?? {};
    if (ctype === "event") {
      const startsAt = toRfc3339(m.startsAt as string | undefined);
      const endsAt = toRfc3339((m.endsAt as string | undefined) ?? (m.startsAt as string | undefined), 12);
      if (!startsAt || !endsAt) return false;
      Object.assign(base, { starts_at: startsAt, ends_at: endsAt, ...(m.location ? { address: String(m.location).slice(0, 250) } : {}), ...(m.eventUrl ? { event_url: m.eventUrl } : {}) });
    } else if (ctype === "map") {
      if (typeof m.latitude !== "number" || typeof m.longitude !== "number") return false; // jamais de coordonnées inventées
      const catLabel = String(m.category ?? "");
      const pinIcon = /service|mairie|accueil/i.test(catLabel) ? "2" : /monument|patrimoine|musee|musée/i.test(catLabel) ? "3" : "1";
      Object.assign(base, {
        address: String(m.address || item.summary || item.title),
        latitude: m.latitude,
        longitude: m.longitude,
        ...(m.phone ? { phone: String(m.phone) } : {}),
        ...(m.email ? { email: String(m.email) } : {}),
        ...(m.website ? { website: String(m.website) } : {}),
        pin_icon: pinIcon,
        pin_color: bp.brandDna.palette.primary,
        ...(hasValidImg ? { thumbnail_as_pin: true } : {}),
      });
    } else if (ctype === "video") {
      const embed = youtubeEmbed(m.url as string | undefined);
      if (!embed) return false;
      Object.assign(base, { player_embed: embed });
      delete base.blocks;
    } else if (ctype === "article" && m.date) {
      const d = toRfc3339(String(m.date));
      if (d) base.date = d;
    }
    const r = await safeMcpCall("content", "content_add", base, (err) => {
      // Auto-réparation : on retire le champ nommé par le refus
      const field = err.match(/\b(summary|blocks|date|address|phone|email|website|pin_color|pin_icon|thumbnail_as_pin|event_url|slug|author|pinned)\b/)?.[1];
      if (!field) return undefined;
      const fixed = { ...base };
      delete fixed[field];
      return fixed;
    });
    void s;
    return Boolean(r);
  }

  /* ======================= 7. STUDIO (P2) ======================= */
  if (bp.customCodeIdea?.enabled && !opts.skipStudio && !isDraft && bp.customCodeIdea.html) {
    emit({ type: "phase", phase: "studio", status: "running", detail: bp.customCodeIdea.title });
    const editable = await safeMcpCall("studio", "studio_get", { ...target, what: "editable_pages" });
    let pageId: string | undefined;
    if (editable?.json !== undefined) {
      const candidates: Array<{ id: string; name: string }> = [];
      const walkFn = (node: unknown) => {
        if (Array.isArray(node)) node.forEach(walkFn);
        else if (node && typeof node === "object") {
          const o = node as Record<string, unknown>;
          const id = o.page_id ?? o.id;
          const name = o.name ?? o.title;
          if (id !== undefined && typeof name === "string") candidates.push({ id: String(id), name });
          Object.values(o).forEach(walkFn);
        }
      };
      walkFn(editable.json);
      pageId = (candidates.find((c) => normalizeLabel(c.name) === normalizeLabel(bp.customCodeIdea!.title)) ?? candidates.find((c) => normalizeLabel(c.name).includes(normalizeLabel(bp.customCodeIdea!.title))))?.id;
    }
    if (!pageId) {
      warn("studio", "Page Custom Code non trouvée parmi les pages éditables : Studio ignoré.");
      emit({ type: "phase", phase: "studio", status: "skipped" });
    } else {
      const opened = await safeMcpCall("studio", "studio_open_page", { page_id: pageId });
      const sessionId = opened ? extractNewId(opened, /^session_id$/) : undefined;
      if (!sessionId) {
        if (opened === undefined && calls.at(-1)?.error?.includes("page_busy")) warn("studio", "Page Custom Code déjà ouverte dans une autre session Studio (verrou de 30 min) : relancez plus tard.");
        emit({ type: "phase", phase: "studio", status: "error", detail: "Session Studio non ouverte" });
      } else {
        const current = await safeMcpCall("studio", "studio_get", { what: "file", session_id: sessionId, path: "index.html" });
        const existing = stripLineNumbers(current?.text ?? "");
        let indexHtml = bp.customCodeIdea.html;
        if (/<body[^>]*>/i.test(existing)) {
          const scripts = (existing.match(/<script[^>]*src=["'][^"']+["'][^>]*><\/script>/gi) ?? []).join("\n");
          indexHtml = existing.replace(/(<body[^>]*>)[\s\S]*(<\/body>)/i, `$1\n${bp.customCodeIdea.html}\n${scripts}\n$2`);
        }
        await safeMcpCall("studio", "studio_edit_file", { session_id: sessionId, path: "index.html", content: indexHtml });
        await safeMcpCall("studio", "studio_edit_file", { session_id: sessionId, path: "style.css", content: bp.customCodeIdea.css ?? "" });
        await safeMcpCall("studio", "studio_edit_file", { session_id: sessionId, path: "app.js", content: bp.customCodeIdea.js ?? "" });
        // manifest.json : « name » et « description » sont exigés par les vérifications du Studio
        const manifestRead = await safeMcpCall("studio", "studio_get", { what: "file", session_id: sessionId, path: "manifest.json" });
        let manifest: Record<string, unknown> = {};
        try {
          const txt = stripLineNumbers(manifestRead?.text ?? "");
          const parsed = JSON.parse(txt.slice(Math.max(0, txt.indexOf("{"))).trim() || "{}");
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) manifest = parsed as Record<string, unknown>;
        } catch {
          /* fichier vide ou non JSON : on repart d'un manifeste minimal */
        }
        manifest.name = bp.customCodeIdea.title.slice(0, 60);
        for (const k of ["description", "summary"]) if (k in manifest || k === "description") if (typeof manifest[k] !== "string" || !manifest[k]) manifest[k] = bp.customCodeIdea.purpose.slice(0, 280);
        await safeMcpCall("studio", "studio_edit_file", { session_id: sessionId, path: "manifest.json", content: JSON.stringify(manifest, null, 2) });
        // Vérifications du Studio, avec corrections guidées par le message de refus (≤ 3 tours)
        let checks = await safeMcpCall("studio", "studio_run_checks", { session_id: sessionId });
        for (let round = 0; round < 3 && checks && /checks? failed/i.test(checks.text); round++) {
          const fix = studioCheckFix(checks.text, indexHtml, manifest, bp.customCodeIdea.purpose);
          if (!fix) break;
          if (fix.indexHtml) {
            indexHtml = fix.indexHtml;
            await safeMcpCall("studio", "studio_edit_file", { session_id: sessionId, path: "index.html", content: indexHtml });
          }
          if (fix.manifest) {
            manifest = fix.manifest;
            await safeMcpCall("studio", "studio_edit_file", { session_id: sessionId, path: "manifest.json", content: JSON.stringify(manifest, null, 2) });
          }
          checks = await safeMcpCall("studio", "studio_run_checks", { session_id: sessionId });
        }
        const failed = !checks || /checks? failed|not saved|"ok"\s*:\s*false|"?errors?"?\s*[:=]\s*\[?\s*[1-9{"]/i.test(checks.text);
        if (failed) warn("studio", `Studio : vérifications non passées (${(checks?.text ?? "").slice(0, 160)}) — section à finaliser dans le Studio GoodBarber.`);
        const saved = await safeMcpCall("studio", "studio_save", { session_id: sessionId, summary: `${bp.customCodeIdea.title} — ${bp.customCodeIdea.purpose}`, not_done: failed ? "Vérifier les remarques de studio_run_checks." : "", auto_accept: true });
        if (!saved) await safeMcpCall("studio", "studio_close", { session_id: sessionId });
        emit({ type: "phase", phase: "studio", status: saved ? "done" : "error", detail: saved ? "Section Custom Code validée et enregistrée" : "Enregistrement Studio refusé" });
      }
    }
  } else {
    emit({ type: "phase", phase: "studio", status: "skipped", detail: isDraft ? "Draft : Studio disponible après rattachement" : "Custom Code désactivé" });
  }

  /* ======================= 8. PREVIEW ======================= */
  emit({ type: "phase", phase: "preview", status: "running" });
  const preview = await safeMcpCall("preview", "myapp_get_preview", { ...target, device: "phone" });
  const urls = preview ? extractUrls(preview) : [];
  const previewUrl = urls.find((u) => /preview|goodbarber|gbapps|ww-cdn/i.test(u)) ?? urls[0];
  const createdUrls = created ? extractUrls(created) : [];
  const backOfficeUrl = createdUrls.find((u) => /goodbarber\.(com|app)/i.test(u) && !/preview/i.test(u));
  const qrCodeDataUrl = previewUrl ? await QRCode.toDataURL(previewUrl, { margin: 1, width: 640, color: { dark: "#1C2A39", light: "#FFFFFF" } }) : undefined;
  emit({ type: "phase", phase: "preview", status: previewUrl ? "done" : "error", detail: previewUrl ? "Aperçu réel prêt (lien valable 1 h)" : "Lien d'aperçu non renvoyé" });

  return report({ appId, isDraft, starter: look?.starter ?? bp.goodbarberTarget.starter, themeId: look?.theme, previewUrl, backOfficeUrl, qrCodeDataUrl });
}

/**
 * Un refus GoodBarber porte souvent `Details: {…, "instead": {"route": "changes", "target": …, "changes": …}}` :
 * la même demande, corrigée par le serveur (ex. image d'un bloc de navigation → target.element). On la rejoue telle quelle.
 */
export function serverSuggestedFix(args: Record<string, unknown>, text: string): Record<string, unknown> | undefined {
  const i = text.indexOf("Details:");
  if (i < 0) return undefined;
  const raw = text.slice(i + 8).trim();
  let details: { instead?: { route?: string; target?: unknown; changes?: unknown } } | undefined;
  try {
    details = JSON.parse(raw);
  } catch {
    const m = raw.match(/\{[\s\S]*\}/);
    try {
      details = m ? JSON.parse(m[0]) : undefined;
    } catch {
      return undefined;
    }
  }
  const instead = details?.instead;
  if (!instead || instead.route !== "changes" || !instead.target || !Array.isArray(instead.changes)) return undefined;
  return { ...args, target: instead.target, changes: instead.changes };
}

/**
 * Correction guidée d'un refus de studio_run_checks (« html must include gb-microapp-root », « description cannot be empty »…).
 * Renvoie les fichiers à réécrire, ou undefined si le message n'est pas compris (on s'arrête alors, sans deviner).
 */
export function studioCheckFix(message: string, indexHtml: string, manifest: Record<string, unknown>, purpose: string): { indexHtml?: string; manifest?: Record<string, unknown> } | undefined {
  const mustInclude = message.match(/html must (?:include|contain) ([A-Za-z][\w-]*)/i)?.[1];
  if (mustInclude && !indexHtml.includes(mustInclude)) {
    const wrap = (inner: string) => `<div id="${mustInclude}" class="${mustInclude}">\n${inner}\n</div>`;
    const bodyMatch = indexHtml.match(/(<body[^>]*>)([\s\S]*)(<\/body>)/i);
    if (bodyMatch) {
      const inner = bodyMatch[2];
      const scripts = inner.match(/<script[\s\S]*?<\/script>/gi) ?? [];
      const content = scripts.reduce((acc, sc) => acc.replace(sc, ""), inner).trim();
      return { indexHtml: indexHtml.replace(bodyMatch[0], `${bodyMatch[1]}\n${wrap(content)}\n${scripts.join("\n")}\n${bodyMatch[3]}`) };
    }
    return { indexHtml: wrap(indexHtml) };
  }
  const emptyField = message.match(/\b([a-z_]+) cannot be empty/i)?.[1];
  if (emptyField && (!manifest[emptyField] || manifest[emptyField] === "")) return { manifest: { ...manifest, [emptyField]: purpose.slice(0, 280) } };
  return undefined;
}

/** Requête de recherche d'icône GoodBarber (anglais) pour l'indice d'icône du Blueprint. */
export function iconQuery(hint?: string): string {
  const map: Record<string, string> = {
    "file-text": "document", newspaper: "newspaper", calendar: "calendar", map: "map", users: "group", "alert-triangle": "warning",
    "help-circle": "help", info: "info", camera: "camera", image: "image", sparkles: "star", "shopping-bag": "shopping bag",
    phone: "phone", mail: "mail", heart: "heart", home: "home", video: "video", music: "music", book: "book", star: "star",
  };
  return (hint && map[hint]) ?? hint?.replace(/-/g, " ") ?? "star";
}

/** Choisit une icône lue (include icons + query) : nom exact d'abord, collections v2 > v1 > material. */
export function pickIcon(json: unknown, query: string): string | undefined {
  const icons = ((json as { icons?: Array<{ name?: string; icon_id?: string; collection?: string }> } | undefined)?.icons ?? []).filter((i) => i.icon_id);
  if (!icons.length) return undefined;
  const rank = (c?: string) => (c === "v2" ? 0 : c === "v1" ? 1 : c?.startsWith("materialicons-round") ? 2 : 3);
  const q = normalizeLabel(query);
  const sorted = [...icons].sort((a, b) => Number(normalizeLabel(b.name ?? "") === q) - Number(normalizeLabel(a.name ?? "") === q) || rank(a.collection) - rank(b.collection));
  return sorted[0].icon_id;
}

/**
 * Gabarit d'un bloc de contenu de la Home selon son rôle, en variant d'un bloc à l'autre :
 * à la une → carrousel / story ; agenda → liste compacte ; galerie/carte → grille visuelle.
 */
export function pickHomeLayout(allowed: string[], kind: string, used: string[] = []): string | undefined {
  const prefs: Record<string, RegExp[]> = {
    content_carousel: [/carousel|slider|slide/i, /story/i, /visual card/i, /immersive/i],
    events_preview: [/condensed|compact|list/i, /classic/i],
    shop_featured: [/carousel|slider|grid/i],
    gallery_strip: [/grid visual|grid/i, /carousel|slider/i, /checkerboard/i],
    map_preview: [/condensed|compact|list/i],
  };
  const order = prefs[kind] ?? prefs.content_carousel;
  const candidates = order.flatMap((re) => allowed.filter((v) => re.test(v)));
  return candidates.find((v) => !used.includes(v)) ?? candidates[0];
}

/** Gabarit de liste parmi les valeurs permises : visuel si la rubrique est illustrée, condensé sinon. */
export function pickTemplate(allowed: string[], illustrated: boolean): string | undefined {
  const prefs = illustrated ? ["Visual Card", "Une Story", "Une Grid Visual", "Grid Visual", "Enriched Classic", "Classic"] : ["Condensed", "Une Condensed", "Enriched Classic", "Classic"];
  return prefs.find((p) => allowed.includes(p));
}

/** Extrait retry_after (secondes) en cas de refus rate_limited GoodBarber (60 écritures/min). */
export function extractRetryAfterSeconds(text: string): number | undefined {
  if (!/rate_limited|Too many requests in a short time/i.test(text)) return undefined;
  const m = text.match(/"retry_after"\s*:\s*(\d+)/i) ?? text.match(/Wait\s+(\d+)\s*seconds?/i);
  return Math.min(15, Math.max(1, Number(m?.[1] ?? 3)));
}

/** Tous les sous-éléments d'un préfixe donné (ex. « link: », « action: ») dans l'ordre lu via myapp_get_app. */
export function findAllElements(json: unknown, prefix = "link:"): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const visit = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === "object") {
      const o = node as Record<string, unknown>;
      if (typeof o.ref === "string" && o.ref.startsWith(prefix) && !seen.has(o.ref)) {
        seen.add(o.ref);
        found.push(o.ref);
      } else {
        Object.values(o).forEach(visit);
      }
    }
  };
  visit(json);
  return found;
}

/** Premier élément « link » d'un bloc Home, tel que myapp_get_app le liste (ex. « link:Start here »). */
export function findLinkElement(json: unknown): string | undefined {
  return findAllElements(json, "link:")[0];
}

/** Tronque proprement à la longueur permise par GoodBarber (fin de mot, « … »). */
export function fitText(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.5 ? cut.slice(0, sp) : cut).replace(/[\s,;:.–—-]+$/, "")}…`;
}

/** Le Studio affiche ses fichiers avec des numéros de ligne : on les retire avant d'exploiter le contenu. */
export function stripLineNumbers(text: string): string {
  const lines = text.split("\n");
  const numbered = lines.filter((l) => /^\s*\d+[\t|:]/.test(l)).length;
  return numbered >= Math.max(1, lines.length / 2) ? lines.filter((l) => /^\s*\d+[\t|:]/.test(l)).map((l) => l.replace(/^\s*\d+[\t|:] ?/, "")).join("\n") : text;
}

/** Ne jamais journaliser le secret du draft (« It is not an id: do not show it to the user »). */
function redact(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (k === "draft") out[k] = "dft_••••";
    else if (typeof v === "string" && v.length > 300) out[k] = `${v.slice(0, 300)}… (${v.length} car.)`;
    else out[k] = v;
  }
  return out;
}

/* ======================= DRY RUN (tests / CI uniquement) ======================= */
/** Transport simulé explicite : enregistre les appels et renvoie des réponses plausibles. */
export class DryRunCaller implements McpCaller {
  public readonly calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  private pageSeq = 100;
  private pages: Array<{ id: number; name: string; type: string }>;
  private homeBlocks: Array<{ id: string; name: string; type: string; page?: number }> = [{ id: "b1", name: "Hero", type: "content" }];
  private blockLinks: Record<string, Array<{ ref: string; name: string | null }>> = {};
  private headerTitle = "test";
  /** `existing` : pages de démo d'une app déjà présente dans le compte (mode « app existante »). */
  constructor(existing: Array<{ id: number; name: string; type: string }> = []) {
    this.pages = [{ id: 1, name: "Home", type: "home" }, ...existing];
  }
  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    this.calls.push({ name, args });
    const json = (o: unknown): McpToolResult => ({ isError: false, text: JSON.stringify(o), json: o });
    switch (name) {
      case "myapp_propose":
        return json({ looks: [{ theme: "4242", register: args.register, name: "Look démo", preview: "https://preview.example/look" }], drop_pages: [{ name: "Demo page" }] });
      case "myapp_create":
        return json({ app: "app_dry_1", url: "https://www.goodbarber.com/manage/app_dry_1" });
      case "myapp_get_app": {
        const t = args.target as Record<string, unknown> | undefined;
        if (t?.part === "palette") return json({ addresses: [{ intent: "colors", item: "primary", label: "Primary color", value: "#000000" }, { intent: "colors", item: "background", label: "Background", value: "#ffffff" }, { intent: "colors", item: "text", label: "Text", value: "#111111" }] });
        if (t?.part === "typography") return json({ addresses: [{ intent: "fonts", item: "titles", label: "Titles", detail: "family" }, { intent: "fonts", item: "texts", label: "Texts", detail: "family" }], fonts: [String(args.query ?? "")] });
        if (t?.part === "header") {
          if (args.intent === "texts") return json({ options: [{ part: "header", intent: "texts", item: "title", label: "Title text", current: this.headerTitle, allowed: { type: "text", max_length: 30 } }] });
          if (args.intent === "logo") return json({ addresses: [{ intent: "logo", item: "logo", label: "Logo" }] });
          if (args.intent === "link") {
            return json({
              options: [{ part: "header", intent: "link", item: "action", label: "Action target", current: {}, element: "action" }],
              elements: [{ part: "header", kind: "action", elements: [{ ref: "action:Ask me anything", name: "Ask me anything" }] }],
            });
          }
        }
        if (t?.scope === "home_block") {
          const itemId = String(t.item ?? "");
          if (t.element) {
            return json({
              options: [
                { part: "block", intent: "link", item: "link", label: "Link target", current: null },
                { part: "block", intent: "images", item: "link", detail: "image", label: "Link image", current: null },
                { part: "block", intent: "visibility", item: "link.button", label: "Display a button", current: false },
                { part: "block", intent: "texts", item: "link.title", label: "Link title", current: "Titre de votre lien", allowed: { type: "text", max_length: 30 } },
                { part: "block", intent: "texts", item: "link.description", label: "Link description", current: "Description de votre lien", allowed: { type: "text", max_length: 40 } },
                { part: "block", intent: "texts", item: "link.button_title", label: "Button text", current: "Bouton", allowed: { type: "text", max_length: 22 } },
              ],
            });
          }
          if (args.intent === "layout") {
            return json({
              options: [{ part: "block", intent: "layout", label: "Layout", current: "Visual", allowed: { type: "enum", values: ["Visual", "Grid", "Visual Shortcuts", "Shortcuts"] } }],
              elements: [{ part: "block", kind: "link", elements: this.blockLinks[itemId] ?? [] }],
            });
          }
          if (args.intent === "visibility") return json({ options: [{ part: "block", intent: "visibility", item: "header", label: "Show header title", current: false }] });
          if (args.intent === "colors") return json({ options: [{ part: "block", intent: "colors", role: "buttons", item: "action_button.text", detail: "color", label: "Action button color", current: "#209BD3" }] });
          return json({ options: [], summarized: true });
        }
        if (args.intent === "logo") return json({ addresses: [{ intent: "logo", item: "logo", label: "Logo" }] });
        if (args.intent === "images") return json({ addresses: [{ intent: "images", item: "image", detail: "image", label: "Image" }] });
        if (t?.part === "app_name") return json({ options: [{ part: "app_name", intent: "name", item: "app.name", label: "Name", current: "test" }] });
        if (!args.app && !args.draft) return json({ apps: [{ id: "4661799", name: "test", status: "open" }] });
        return json({ pages: this.pages, home_blocks: this.homeBlocks });
      }
      case "myapp_add": {
        const add = args.add as Record<string, unknown>;
        if (add.kind === "page") {
          const id = ++this.pageSeq;
          this.pages.push({ id, name: String(add.name), type: String(add.type) });
          return json({ page_id: id, change_id: `chg_${id}` });
        }
        if (add.kind === "home_block") {
          const id = ++this.pageSeq;
          const type = String(add.type ?? "content");
          this.homeBlocks.push({ id: String(id), name: type === "navigation" ? "Lien" : String(add.name ?? "Block"), type, page: add.source ? Number(add.source) : undefined });
          if (type === "navigation") this.blockLinks[String(id)] = [{ ref: "link:default", name: null }];
          return json({ block_id: id, change_id: `chg_${id}` });
        }
        if (add.kind === "block_link") {
          const inId = String(add.in ?? "");
          const lid = ++this.pageSeq;
          this.blockLinks[inId] = [...(this.blockLinks[inId] ?? []), { ref: `link:${lid}`, name: "Titre de votre lien" }];
          return json({ link_id: lid, change_id: `chg_${lid}` });
        }
        return json({ change_id: `chg_${++this.pageSeq}` });
      }
      case "myapp_change":
        return json({ change_id: `chg_${++this.pageSeq}`, preview: "https://preview.example/app" });
      case "content_get":
        if (args.type === "section") {
          return json({ sections: this.pages.filter((p) => p.type !== "home").map((p) => ({ section_id: p.id, name: p.name, categories: [{ id: p.id * 10, title: "Général" }] })) });
        }
        return json({ items: [] });
      case "content_add":
        return json({ id: ++this.pageSeq });
      case "catalog_add":
        return json({ product_id: ++this.pageSeq });
      case "studio_get":
        if (args.what === "editable_pages") return json({ pages: this.pages.filter((p) => p.type === "custom_code").map((p) => ({ page_id: String(p.id), name: p.name })) });
        return { isError: false, text: "<html><head></head><body><div></div><script src=\"app.js\"></script></body></html>" };
      case "studio_open_page":
        return json({ session_id: "sess_dry" });
      case "studio_run_checks":
        return json({ ok: true, errors: [] });
      case "myapp_get_preview":
        return json({ url: "https://preview.goodbarber.example/app_dry_1" });
      default:
        return json({ ok: true });
    }
  }
  async close(): Promise<void> {}
}
