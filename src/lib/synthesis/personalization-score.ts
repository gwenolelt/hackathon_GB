/**
 * Score de Personnalisation /100 (5 sous-scores de 20) + Smart Gap Prompts (max 3, triés par impact).
 */
import type { AppBlueprint, GapPrompt } from "@/schemas/blueprint";
import type { DiscoveryEvidence } from "@/schemas/evidence";

type Breakdown = AppBlueprint["personalizationScore"]["breakdown"];

const clamp = (n: number) => Math.max(0, Math.min(20, Math.round(n)));

export function computeScore(bp: Omit<AppBlueprint, "personalizationScore">, ev: DiscoveryEvidence): AppBlueprint["personalizationScore"] {
  const e = ev.entity;
  const items = bp.sections.flatMap((s) => s.items);
  const realItems = items.filter((i) => i.provenance.confidence !== "inferred_ai");
  const hasHours = Boolean(ev.officialData.openingHours?.length || ev.webData.openingHoursWeb.length || ev.communityData.osmPlace?.openingHours.length || hoursFromBlueprint(bp));
  const hasPhone = Boolean(ev.officialData.phone || ev.webData.phoneWeb || ev.communityData.osmPlace?.phone || bp.sections.some((s) => s.items.some((i) => i.metadata?.phone)));

  const official = clamp(
    (e.siren || e.inseeCode || e.rna ? 6 : 0) + (e.address ? 3 : 0) + (e.coordinates ? 2 : 0) + (e.officialLabels.length ? 3 : 0) + (hasHours ? 3 : 0) + (hasPhone ? 3 : 0),
  );
  const pal = bp.brandDna.palette.contrastRatios;
  const brandVisual = clamp(
    (pal.textOnBackground >= 4.5 && pal.textOnPrimary >= 4.5 ? 6 : 2) +
      (!bp.brandDna.isNoBrandRescue ? 5 : 1) +
      (bp.brandDna.logoUrl ? 4 : 1) +
      (bp.brandDna.heroImageUrl ? 3 : 0) +
      (bp.brandDna.galleryUrls.length >= 3 ? 2 : bp.brandDna.galleryUrls.length ? 1 : 0),
  );
  const typed = new Set(bp.sections.map((s) => s.goodbarberType));
  const mainMenu = bp.sections.filter((s) => s.inMainMenu).length;
  const personasOk = bp.shadowUxAudit.personas.filter((p) => p.passed).length;
  const mobileStructure = clamp(Math.min(typed.size, 5) * 2 + (mainMenu >= 3 && mainMenu <= 5 ? 4 : 2) + personasOk * 2);
  const realContent = clamp(Math.min(realItems.length, 14) + (items.length > realItems.length ? 2 : 0) + (ev.webData.pdfExtracts.length ? 3 : 0) + (ev.webData.faq.length ? 1 : 0));
  const localAndLive = clamp(
    Math.min(ev.localContext.nearbyPois.length, 6) +
      Math.min(ev.localContext.upcomingEvents.length, 5) +
      ev.webData.liveFeeds.length * 3 +
      Object.keys(ev.webData.socialLinks).length +
      (ev.communityData.wikipediaSummary ? 2 : 0),
  );
  const breakdown: Breakdown = { official, brandVisual, mobileStructure, realContent, localAndLive };
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return { total, breakdown, gapPrompts: buildGapPrompts(bp, ev, { hasHours, hasPhone }) };
}

function hoursFromBlueprint(bp: Omit<AppBlueprint, "personalizationScore">): boolean {
  return bp.sections.some((s) => s.items.some((i) => Array.isArray(i.metadata?.openingHours) && (i.metadata?.openingHours as unknown[]).length > 0));
}

export function buildGapPrompts(bp: Omit<AppBlueprint, "personalizationScore">, ev: DiscoveryEvidence, flags: { hasHours: boolean; hasPhone: boolean }): GapPrompt[] {
  const gaps: GapPrompt[] = [];
  if (!bp.brandDna.logoUrl || bp.brandDna.isNoBrandRescue) {
    gaps.push({
      id: "logo",
      label: "Logo haute définition non trouvé — collez l'URL de votre logo, ou gardez le monogramme proposé",
      impactPoints: 8,
      fieldType: "image",
      targetPath: "brandDna.logoUrl",
      placeholder: "https://…/logo.png",
    });
  }
  if (!flags.hasHours) {
    gaps.push({ id: "hours", label: "Horaires d'ouverture absents — renseignez-les en 1 ligne", impactPoints: 5, fieldType: "hours", targetPath: "hours", placeholder: "Lun–Ven 9h–18h ; Sam 9h–12h" });
  }
  if (!flags.hasPhone) {
    gaps.push({ id: "phone", label: "Téléphone non trouvé dans les sources publiques — ajoutez-le pour le bouton « Appeler »", impactPoints: 4, fieldType: "text", targetPath: "phone", placeholder: "04 95 00 00 00" });
  }
  if (!ev.webData.officialUrl) {
    gaps.push({ id: "website", label: "Aucun site web détecté — un lien Instagram / Facebook / Google enrichirait l'app", impactPoints: 6, fieldType: "url", targetPath: "website", placeholder: "https://instagram.com/…" });
  }
  if (!bp.brandDna.heroImageUrl) {
    gaps.push({ id: "hero", label: "Pas de photo d'ambiance exploitable — collez l'URL d'une belle photo pour la Home", impactPoints: 5, fieldType: "image", targetPath: "brandDna.heroImageUrl", placeholder: "https://…/photo.jpg" });
  }
  const menuLike = bp.sections.find((s) => ["menu", "products", "services", "rooms", "courses", "solutions"].includes(s.key));
  if (menuLike && menuLike.items.every((i) => i.provenance.confidence === "inferred_ai")) {
    gaps.push({ id: "offer", label: `« ${menuLike.title} » est pré-remplie à valider — collez le lien de votre carte / tarifs (PDF ou page)`, impactPoints: 7, fieldType: "url", targetPath: "offerUrl", placeholder: "https://…/carte.pdf" });
  }
  return gaps.sort((a, b) => b.impactPoints - a.impactPoints).slice(0, 3);
}
