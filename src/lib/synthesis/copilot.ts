/**
 * Co-pilote : modification incrémentale du Blueprint en langage naturel
 * (« Passe en mode sombre, ajoute une rubrique Recrutement et utilise le tutoiement »)
 * + résolution en 1 clic des Smart Gap Prompts.
 *
 * Le LLM (si configuré) ne produit QUE des opérations typées (schéma Zod) ;
 * l'application des opérations est déterministe et re-valide WCAG, audit et score.
 */
import { z } from "zod";
import type { AppBlueprint, BlueprintSection, SectionType } from "@/schemas/blueprint";
import type { DiscoveryEvidence } from "@/schemas/evidence";
import { buildAccessiblePalette, normalizeHex, paletteFromSeed } from "@/lib/discovery/wcag-palette";
import { verifyRemoteImage } from "@/lib/goodbarber/asset-host";
import { nowIso } from "@/lib/http";
import { getProfile, type BusinessCategory } from "./profiles";
import { runShadowAudit } from "./shadow-ux-audit";
import { computeScore } from "./personalization-score";
import { isLlmEnabled, llmStructured } from "./llm";

export const CopilotOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_mode"), mode: z.enum(["light", "dark"]) }),
  z.object({ op: z.literal("set_address_form"), value: z.enum(["vous", "tu"]) }),
  z.object({ op: z.literal("set_primary_color"), hex: z.string() }),
  z.object({ op: z.literal("set_fonts"), heading: z.string(), body: z.string() }),
  z.object({ op: z.literal("add_section"), title: z.string(), type: z.enum(["article", "map", "event", "photo", "video", "shop", "about", "form", "custom_code"]), inMainMenu: z.boolean() }),
  z.object({ op: z.literal("remove_section"), key: z.string() }),
  z.object({ op: z.literal("rename_section"), key: z.string(), title: z.string() }),
  z.object({ op: z.literal("set_app_name"), name: z.string() }),
  z.object({ op: z.literal("set_tagline"), tagline: z.string() }),
  z.object({ op: z.literal("toggle_custom_code"), enabled: z.boolean() }),
]);
export type CopilotOp = z.infer<typeof CopilotOpSchema>;

const COLOR_WORDS: Record<string, string> = {
  rouge: "#C62828", bordeaux: "#7B1F35", rose: "#C2185B", orange: "#E65100", jaune: "#F9A825", or: "#B8860B", doré: "#B8860B",
  vert: "#2E7D32", "vert sapin": "#1B5E20", turquoise: "#00838F", bleu: "#1565C0", marine: "#1A237E", "bleu marine": "#1A237E",
  violet: "#6A1B9A", noir: "#212121", gris: "#455A64", marron: "#6D4C41", corail: "#E64A19",
};

function inferType(title: string): SectionType {
  const t = title.toLowerCase();
  if (/agenda|événement|evenement|calendrier|programme|planning/.test(t)) return "event";
  if (/carte|plan|nous trouver|adresse|lieux/.test(t) && !/la carte des|menu/.test(t)) return "map";
  if (/galerie|photo|album/.test(t)) return "photo";
  if (/vidéo|video|youtube/.test(t)) return "video";
  if (/boutique|shop|produits en ligne/.test(t)) return "shop";
  if (/recrutement|candidature|contact|devis|réserv|reserv|inscription|formulaire|bénévol|benevol|adhésion|adhesion/.test(t)) return "form";
  if (/à propos|a propos|histoire|équipe|equipe/.test(t)) return "about";
  return "article";
}

/** Analyse déterministe des consignes courantes (fonctionne sans LLM). */
export function parseInstructionRules(instruction: string, bp: AppBlueprint): CopilotOp[] {
  const ops: CopilotOp[] = [];
  const s = instruction.toLowerCase();
  if (/mode sombre|dark|thème sombre|fond noir/.test(s)) ops.push({ op: "set_mode", mode: "dark" });
  if (/mode clair|light|thème clair|fond blanc/.test(s)) ops.push({ op: "set_mode", mode: "light" });
  if (/tutoi|tutoyer|\btu\b/.test(s)) ops.push({ op: "set_address_form", value: "tu" });
  if (/vouvoi|vouvoyer/.test(s)) ops.push({ op: "set_address_form", value: "vous" });
  const hex = instruction.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/)?.[0];
  if (hex && /couleur|primaire|principale|marque/.test(s)) ops.push({ op: "set_primary_color", hex });
  else if (/couleur|primaire|principale/.test(s)) {
    const word = Object.keys(COLOR_WORDS).sort((a, b) => b.length - a.length).find((w) => new RegExp(`\\b${w}\\b`).test(s));
    if (word) ops.push({ op: "set_primary_color", hex: COLOR_WORDS[word] });
  }
  for (const m of instruction.matchAll(/ajoute[rz]?\s+(?:une\s+)?(?:rubrique|section|page|onglet)\s+[«"]?([^,.;»"]+?)[»"]?(?=\s+(?:et|puis)\b|[,.;]|$)/gi)) {
    const title = m[1].trim().replace(/^(?:«|")|(?:»|")$/g, "");
    if (title) ops.push({ op: "add_section", title: title.charAt(0).toUpperCase() + title.slice(1), type: inferType(title), inMainMenu: false });
  }
  for (const m of instruction.matchAll(/(?:supprime|retire|enl[eè]ve)[rz]?\s+(?:la\s+)?(?:rubrique|section|page|onglet)\s+[«"]?([^,.;»"]+?)[»"]?(?=\s+(?:et|puis)\b|[,.;]|$)/gi)) {
    const target = m[1].trim().toLowerCase();
    const sec = bp.sections.find((x) => x.title.toLowerCase() === target || x.title.toLowerCase().includes(target) || x.key === target);
    if (sec) ops.push({ op: "remove_section", key: sec.key });
  }
  for (const m of instruction.matchAll(/renomme[rz]?\s+(?:la\s+)?(?:rubrique\s+)?[«"]?(.+?)[»"]?\s+en\s+[«"]?([^,.;»"]+)[»"]?/gi)) {
    const sec = bp.sections.find((x) => x.title.toLowerCase().includes(m[1].trim().toLowerCase()));
    if (sec) ops.push({ op: "rename_section", key: sec.key, title: m[2].trim() });
  }
  const font = instruction.match(/police\s+[«"]?([A-Z][\w ]+?)[»"]?(?=[,.;]|$|\s+et\b)/);
  if (font) ops.push({ op: "set_fonts", heading: font[1].trim(), body: bp.brandDna.fontBody });
  const name = instruction.match(/(?:nom de l'app|appelle l'app|nomme l'app)\s+[«"]?([^»",.;]+)/i);
  if (name) ops.push({ op: "set_app_name", name: name[1].trim().slice(0, 30) });
  if (/sans custom code|retire le custom code|désactive le (?:custom code|micro-outil)/.test(s)) ops.push({ op: "toggle_custom_code", enabled: false });
  return ops;
}

export async function planOps(instruction: string, bp: AppBlueprint): Promise<{ ops: CopilotOp[]; via: "llm" | "rules" }> {
  if (isLlmEnabled()) {
    const res = await llmStructured({
      schema: z.object({ ops: z.array(CopilotOpSchema) }),
      system:
        "Tu traduis une consigne en opérations typées sur le blueprint d'une app mobile GoodBarber. N'invente aucune donnée factuelle. Pour remove_section/rename_section, utilise uniquement des clés existantes.",
      user: JSON.stringify({ consigne: instruction, appName: bp.appName, rubriques: bp.sections.map((s) => ({ key: s.key, title: s.title, type: s.goodbarberType })) }),
      effort: "low",
      maxTokens: 2000,
    });
    if (res.ok && res.data?.ops.length) return { ops: res.data.ops, via: "llm" };
  }
  return { ops: parseInstructionRules(instruction, bp), via: "rules" };
}

function slug(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24) || "rubrique";
}

const swapAddress = (text: string, to: "tu" | "vous") =>
  to === "tu"
    ? text.replace(/\bVous êtes\b/g, "Tu es").replace(/\bvous êtes\b/g, "tu es").replace(/\bRéservez\b/g, "Réserve").replace(/\bDécouvrez\b/g, "Découvre").replace(/\bvotre\b/g, "ton").replace(/\bVotre\b/g, "Ton").replace(/\bvos\b/g, "tes").replace(/\bVos\b/g, "Tes").replace(/\bvous\b/g, "toi").replace(/\bRemplissez\b/g, "Remplis").replace(/\bajoutez\b/g, "ajoute").replace(/\bpassez\b/g, "passe")
    : text.replace(/\bTu es\b/g, "Vous êtes").replace(/\btu es\b/g, "vous êtes").replace(/\bRéserve\b/g, "Réservez").replace(/\bDécouvre\b/g, "Découvrez").replace(/\bton\b/g, "votre").replace(/\bTon\b/g, "Votre").replace(/\btes\b/g, "vos").replace(/\bTes\b/g, "Vos").replace(/\btoi\b/g, "vous").replace(/\bRemplis\b/g, "Remplissez").replace(/\bajoute\b/g, "ajoutez").replace(/\bpasse\b/g, "passez");

export function applyOps(bp: AppBlueprint, ev: DiscoveryEvidence, ops: CopilotOp[], instruction: string): AppBlueprint {
  let next: AppBlueprint = structuredClone(bp);
  const applied: string[] = [];
  for (const op of ops) {
    switch (op.op) {
      case "set_mode": {
        const raw = op.mode === "dark" ? paletteFromSeed(next.brandDna.palette.primary, { dark: true }) : paletteFromSeed(next.brandDna.palette.rawExtractedPrimary ?? next.brandDna.palette.primary);
        next.brandDna.palette = buildAccessiblePalette({ ...raw, primary: next.brandDna.palette.rawExtractedPrimary ?? raw.primary }, op.mode);
        applied.push(`Mode ${op.mode === "dark" ? "sombre" : "clair"} (palette re-validée WCAG)`);
        break;
      }
      case "set_address_form": {
        next.toneOfVoice.addressForm = op.value;
        next.tagline = swapAddress(next.tagline, op.value);
        next.homeBlocks = next.homeBlocks.map((b) => ({ ...b, title: swapAddress(b.title, op.value), subtitle: b.subtitle && swapAddress(b.subtitle, op.value) }));
        next.retentionPack.suggestedPushes = next.retentionPack.suggestedPushes.map((p) => ({ ...p, message: swapAddress(p.message, op.value) }));
        next.sections = next.sections.map((s) => ({ ...s, items: s.items.map((i) => (i.provenance.confidence === "inferred_ai" ? { ...i, summary: i.summary && swapAddress(i.summary, op.value), bodyMarkdown: i.bodyMarkdown && swapAddress(i.bodyMarkdown, op.value) } : i)) }));
        if (next.retentionPack.geofenceZone) next.retentionPack.geofenceZone.welcomeMessage = swapAddress(next.retentionPack.geofenceZone.welcomeMessage, op.value);
        applied.push(op.value === "tu" ? "Tutoiement appliqué à la micro-copie" : "Vouvoiement appliqué à la micro-copie");
        break;
      }
      case "set_primary_color": {
        const hex = normalizeHex(op.hex);
        if (!hex) break;
        const raw = paletteFromSeed(hex, { dark: next.brandDna.palette.mode === "dark" });
        next.brandDna.palette = buildAccessiblePalette(raw, next.brandDna.palette.mode);
        applied.push(`Couleur principale ${hex.toUpperCase()} → ${next.brandDna.palette.primary} (WCAG AA)`);
        break;
      }
      case "set_fonts":
        next.brandDna.fontHeading = op.heading;
        next.brandDna.fontBody = op.body;
        applied.push(`Polices : ${op.heading} / ${op.body}`);
        break;
      case "add_section": {
        const key = `${slug(op.title)}_${next.sections.length}`;
        const section: BlueprintSection = {
          key,
          title: op.title,
          goodbarberType: op.type,
          inMainMenu: op.inMainMenu,
          iconHint: op.type === "form" ? "file-text" : "star",
          rationale: `Ajoutée par le co-pilote : « ${instruction.slice(0, 80)} »`,
          items: [{ title: op.title, summary: next.toneOfVoice.addressForm === "tu" ? "Rubrique ajoutée à compléter." : "Rubrique ajoutée, à compléter.", provenance: { sourceType: "ai", sourceLabel: "Co-pilote — à valider", confidence: "inferred_ai", extractedAt: nowIso() }, toValidate: true }],
          formFields: op.type === "form" ? [{ label: "Nom", type: "text", required: true }, { label: "Email", type: "email", required: true }, { label: "Message", type: "textarea", required: true }] : undefined,
        };
        const aboutIdx = next.sections.findIndex((s) => s.goodbarberType === "about");
        if (aboutIdx >= 0) next.sections.splice(aboutIdx, 0, section);
        else next.sections.push(section);
        applied.push(`Rubrique « ${op.title} » (${op.type}) ajoutée`);
        break;
      }
      case "remove_section": {
        const sec = next.sections.find((s) => s.key === op.key);
        if (!sec) break;
        next.sections = next.sections.filter((s) => s.key !== op.key);
        next.homeBlocks = next.homeBlocks.filter((b) => b.targetSectionKey !== op.key);
        applied.push(`Rubrique « ${sec.title} » retirée`);
        break;
      }
      case "rename_section": {
        const sec = next.sections.find((s) => s.key === op.key);
        if (!sec) break;
        applied.push(`« ${sec.title} » renommée en « ${op.title} »`);
        sec.title = op.title;
        break;
      }
      case "set_app_name":
        next.appName = op.name.slice(0, 30);
        next.homeBlocks = next.homeBlocks.map((b) => (b.kind === "hero" ? { ...b, title: next.appName } : b));
        applied.push(`Nom de l'app : ${next.appName}`);
        break;
      case "set_tagline":
        next.tagline = op.tagline.slice(0, 110);
        next.homeBlocks = next.homeBlocks.map((b) => (b.kind === "hero" ? { ...b, subtitle: next.tagline } : b));
        applied.push("Accroche mise à jour");
        break;
      case "toggle_custom_code":
        if (next.customCodeIdea) next.customCodeIdea.enabled = op.enabled;
        applied.push(op.enabled ? "Custom Code activé" : "Custom Code désactivé");
        break;
    }
  }
  next = reaudit(next, ev);
  next.version += 1;
  next.copilotLog = [...next.copilotLog, { instruction, applied, at: nowIso() }];
  return next;
}

/** Ré-exécute l'audit Shadow Personas et le score après toute modification. */
export function reaudit(bp: AppBlueprint, ev: DiscoveryEvidence): AppBlueprint {
  const profile = getProfile(bp.businessCategory as BusinessCategory);
  const audited = runShadowAudit({ sections: bp.sections, homeBlocks: bp.homeBlocks, personas: profile.personas });
  const next: AppBlueprint = { ...bp, sections: audited.sections, homeBlocks: audited.homeBlocks, shadowUxAudit: audited.audit };
  return { ...next, personalizationScore: computeScore(next, ev) };
}

/** Résolution d'un Smart Gap Prompt (+ mise à jour des preuves pour le score). */
export async function resolveGap(bp: AppBlueprint, ev: DiscoveryEvidence, gapId: string, value: string): Promise<{ blueprint: AppBlueprint; evidence: DiscoveryEvidence; message: string; ok: boolean }> {
  const next: AppBlueprint = structuredClone(bp);
  const nextEv: DiscoveryEvidence = structuredClone(ev);
  const v = value.trim();
  const userProv = { sourceType: "user", sourceLabel: "Renseigné par l'utilisateur", confidence: "verified_official" as const, extractedAt: nowIso() };
  let message = "";
  switch (gapId) {
    case "logo":
    case "hero": {
      if (!(await verifyRemoteImage(v))) return { blueprint: bp, evidence: ev, ok: false, message: "L'URL doit pointer vers une image HTTPS publique accessible." };
      if (gapId === "logo") {
        next.brandDna.logoUrl = v;
        next.brandDna.logoProvenance = { ...userProv, sourceUrl: v };
        next.brandDna.isNoBrandRescue = false;
        message = "Logo importé";
      } else {
        next.brandDna.heroImageUrl = v;
        next.brandDna.heroProvenance = { ...userProv, sourceUrl: v };
        message = "Photo d'ambiance importée";
      }
      break;
    }
    case "hours": {
      const lines = v.split(/[;\n]/).map((x) => x.trim()).filter(Boolean);
      nextEv.officialData.openingHours = lines;
      for (const s of next.sections) for (const i of s.items) if (s.goodbarberType === "map") i.metadata = { ...(i.metadata ?? {}), openingHours: lines };
      const about = next.sections.find((s) => s.goodbarberType === "about" && s.key === "about");
      about?.items.push({ title: "Horaires d'ouverture", bodyMarkdown: lines.map((l) => `- ${l}`).join("\n"), provenance: userProv });
      message = "Horaires ajoutés";
      break;
    }
    case "phone": {
      nextEv.officialData.phone = v;
      for (const s of next.sections) for (const i of s.items) if (s.goodbarberType === "map") i.metadata = { ...(i.metadata ?? {}), phone: v };
      message = "Téléphone ajouté";
      break;
    }
    case "website":
    case "offer": {
      if (!/^https?:\/\//.test(v)) return { blueprint: bp, evidence: ev, ok: false, message: "Merci de coller une URL complète (https://…)." };
      nextEv.userHints = { urls: [...(nextEv.userHints?.urls ?? []), v], uploadedPdfNames: nextEv.userHints?.uploadedPdfNames ?? [], description: nextEv.userHints?.description };
      if (gapId === "website") nextEv.webData.socialLinks = { ...nextEv.webData.socialLinks, lien: v };
      message = "Source ajoutée — relancez l'exploration (Mode Delta) pour l'exploiter";
      break;
    }
    default:
      return { blueprint: bp, evidence: ev, ok: false, message: "Gap inconnu" };
  }
  const audited = reaudit(next, nextEv);
  audited.version += 1;
  audited.copilotLog = [...audited.copilotLog, { instruction: `Smart Gap : ${gapId}`, applied: [message], at: nowIso() }];
  return { blueprint: audited, evidence: nextEv, message, ok: true };
}
