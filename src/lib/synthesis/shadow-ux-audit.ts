/**
 * Audit UX « Shadow Personas » : 3 personas métier vérifient que leur objectif clé
 * est accessible en ≤ 2 taps depuis la Home. Sinon : réorganisation automatique
 * (raccourci en Home ou promotion dans le menu principal).
 */
import type { AppBlueprint, BlueprintSection, HomeBlock } from "@/schemas/blueprint";
import type { PersonaTemplate } from "./profiles";

const MAX_MAIN_MENU = 5;

export interface AuditInput {
  sections: BlueprintSection[];
  homeBlocks: HomeBlock[];
  personas: PersonaTemplate[];
}

/** Nombre de taps pour atteindre une rubrique depuis la Home. */
export function tapsTo(sectionKey: string, sections: BlueprintSection[], homeBlocks: HomeBlock[]): { taps: number; path: string[] } {
  const s = sections.find((x) => x.key === sectionKey);
  if (!s) return { taps: 99, path: ["Rubrique absente"] };
  const shortcut = homeBlocks.find((b) => b.targetSectionKey === sectionKey);
  if (shortcut) return { taps: 1, path: ["Home", `Bloc « ${shortcut.title} »`] };
  if (s.inMainMenu) return { taps: 1, path: ["Barre d'onglets", s.title] };
  return { taps: 2, path: ["Onglet « Plus »", s.title] };
}

export function runShadowAudit(input: AuditInput): { sections: BlueprintSection[]; homeBlocks: HomeBlock[]; audit: AppBlueprint["shadowUxAudit"] } {
  const sections = input.sections.map((s) => ({ ...s }));
  let homeBlocks = input.homeBlocks.map((b) => ({ ...b }));
  const personas: AppBlueprint["shadowUxAudit"]["personas"] = [];

  for (const p of input.personas) {
    // Si la rubrique cible n'existe pas (ex: pas d'agenda), on retombe sur une rubrique équivalente.
    let key = p.targetSectionKey;
    if (!sections.some((s) => s.key === key)) {
      const fallback = sections.find((s) => (key === "agenda" ? s.goodbarberType === "event" : key === "map" || key === "around" ? s.goodbarberType === "map" : s.goodbarberType === "form"));
      key = fallback?.key ?? key;
    }
    let { taps, path } = tapsTo(key, sections, homeBlocks);
    let adjustmentMade: string | undefined;
    const target = sections.find((s) => s.key === key);
    if (target && taps > 1) {
      // Objectif clé à 2 taps : on le rapproche (≤ 2 taps exigé, 1 tap visé pour les 3 personas).
      const mainCount = sections.filter((s) => s.inMainMenu).length;
      if (mainCount < MAX_MAIN_MENU) {
        target.inMainMenu = true;
        adjustmentMade = `« ${target.title} » promue dans la barre d'onglets`;
      } else if (!homeBlocks.some((b) => b.targetSectionKey === key)) {
        homeBlocks.push({ order: 2, kind: "links_shortcuts", title: target.title, subtitle: p.goal, targetSectionKey: key });
        adjustmentMade = `Raccourci « ${target.title} » ajouté en haut de la Home`;
      }
      ({ taps, path } = tapsTo(key, sections, homeBlocks));
    }
    personas.push({ name: p.name, avatar: p.avatar, goal: p.goal, targetSectionKey: key, tapsRequired: taps, passed: taps <= 2, path, adjustmentMade });
  }
  homeBlocks = homeBlocks.sort((a, b) => a.order - b.order).map((b, i) => ({ ...b, order: i + 1 }));
  const passed = personas.filter((p) => p.passed).length;
  const adjustments = personas.filter((p) => p.adjustmentMade).length;
  return {
    sections,
    homeBlocks,
    audit: {
      personas,
      summary: `${passed}/${personas.length} personas atteignent leur objectif en ≤ 2 taps${adjustments ? ` — ${adjustments} ajustement(s) automatique(s) appliqué(s)` : " sans ajustement"}.`,
    },
  };
}
