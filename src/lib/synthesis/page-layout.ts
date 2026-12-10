/**
 * Mise en page « page à blocs » plutôt que « liste d'articles ».
 *
 * Une liste d'articles (pattern blog) ne convient qu'à du contenu chronologique et abondant (actualités).
 * Pour des informations stables — prestations, FAQ, présentation, démarches — une page unique composée de
 * blocs texte, chacun suivi de son image, est plus moderne et plus lisible sur mobile : pas de va-et-vient
 * entre une liste et des fiches détail.
 */
import type { BlueprintSection } from "@/schemas/blueprint";

/** Rubriques qui restent des listes : contenu daté, régulièrement alimenté. */
const LIST_KEYS = new Set(["news", "blog", "actualites"]);

/** Au-delà, une page unique devient trop longue : la liste reprend l'avantage (navigation par fiche). */
export const MAX_PAGE_ITEMS = 6;

export function shouldBePage(
  s: Pick<BlueprintSection, "key" | "goodbarberType" | "items">,
  max = MAX_PAGE_ITEMS,
  keepAsListKeys?: ReadonlySet<string>,
): boolean {
  if (s.goodbarberType !== "article") return false;
  if (LIST_KEYS.has(s.key) || keepAsListKeys?.has(s.key)) return false;
  return s.items.length > 0 && s.items.length <= max;
}

/** Convertit les rubriques d'articles statiques en pages à blocs (texte puis image dessous). */
export function consolidateStaticSections(
  sections: BlueprintSection[],
  max = MAX_PAGE_ITEMS,
  opts?: { keepAsListKeys?: ReadonlySet<string> },
): { sections: BlueprintSection[]; converted: string[] } {
  const converted: string[] = [];
  const out = sections.map((s): BlueprintSection => {
    if (!shouldBePage(s, max, opts?.keepAsListKeys)) return s;
    converted.push(s.title);
    return {
      ...s,
      goodbarberType: "about",
      rationale: `${s.rationale} — présentée en page à blocs (texte + image) plutôt qu'en liste d'articles.`,
      items: s.items.map((it) => ({ ...it, blocks: undefined })), // le corps est recomposé à la création (texte puis image)
    };
  });
  return { sections: out, converted };
}
