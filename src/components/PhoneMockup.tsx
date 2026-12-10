"use client";
import { useEffect } from "react";
import type { AppBlueprint } from "@/schemas/blueprint";
import { Icon } from "./ui";
import { brandTokens, shortTabLabel } from "@/lib/synthesis/brand-tokens";

const TYPE_ICON: Record<string, string> = {
  article: "file",
  map: "pin",
  event: "calendar",
  photo: "image",
  video: "video",
  shop: "shop",
  about: "info",
  form: "form",
  custom_code: "code",
};

/** Charge à la volée les polices Google proposées pour l'aperçu (sans impact sur l'UI de l'outil). */
export function useGoogleFonts(families: string[]) {
  const key = families.filter(Boolean).join("|");
  useEffect(() => {
    const fams = key.split("|").filter((f) => f && !/^(system|arial|helvetica|georgia|times)/i.test(f));
    if (!fams.length) return;
    const id = `gf-${fams.join("-").replace(/\W+/g, "")}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?${fams.map((f) => `family=${encodeURIComponent(f)}:wght@400;600;700`).join("&")}&display=swap`;
    document.head.appendChild(link);
  }, [key]);
}

/**
 * Aperçu moderne & épuré (inspiration TripGlide) :
 * - En-tête clair minimaliste (sans bandeau massif)
 * - Pilules horizontales fines (zéro carré 2x2 au milieu de la Home)
 * - Grande carte Hero immersive arrondie avec bouton pilule + flèche
 * - Cartes arrondies "Visual Cards" aérées
 * - Barre d'onglets flottante anthracite à icônes pures
 */
export function PhoneMockup({ bp }: { bp: AppBlueprint }) {
  const p = bp.brandDna.palette;
  useGoogleFonts([bp.brandDna.fontHeading, bp.brandDna.fontBody]);
  const isDark = p.mode === "dark";
  const bgApp = isDark ? p.background : "#F6F7F9";
  const cardBg = isDark ? p.surface : "#FFFFFF";
  const darkPill = "#181A1F";
  const tabs = bp.sections.filter((s) => s.inMainMenu).slice(0, 3);
  const heading = { fontFamily: `"${bp.brandDna.fontHeading}", var(--font-display)` };
  const body = { fontFamily: `"${bp.brandDna.fontBody}", var(--font-sans)` };

  const heroBlock = bp.homeBlocks.find((b) => b.kind === "hero");
  const contentBlocks = [...bp.homeBlocks]
    .filter((b) => b.kind !== "hero" && b.kind !== "shortcuts_grid" && b.kind !== "links_shortcuts")
    .sort((a, b) => a.order - b.order);
  const sectionOf = (k?: string) => bp.sections.find((s) => s.key === k);
  const tk = brandTokens(bp);
  const firstActionTitle = bp.sections[0]?.title ?? "Découvrir";

  return (
    <div className="relative mx-auto w-[306px]" aria-label={`Aperçu de l'application ${bp.appName}`}>
      <div className="rounded-[48px] bg-[#14161A] p-[10px] shadow-[0_32px_64px_rgba(15,23,36,0.28)]">
        <div
          className="relative h-[618px] rounded-[39px] overflow-hidden flex flex-col"
          style={{ background: bgApp, color: p.textPrimary, ...body }}
        >
          {/* Barre d'état claire */}
          <div className="h-9 shrink-0 flex items-center justify-between px-6 text-[11px] font-bold" style={{ color: p.textPrimary }}>
            <span>9:41</span>
            <span className="absolute left-1/2 -translate-x-1/2 top-2 w-20 h-5 rounded-full bg-[#14161A]" />
            <span>●●● 5G</span>
          </div>

          {/* En-tête minimaliste clair */}
          <div className="shrink-0 px-4 pt-1 pb-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-[18px] font-bold leading-tight truncate" style={{ ...heading, color: p.textPrimary }}>
                {bp.appName}
              </div>
              <div className="text-[11px] truncate mt-0.5" style={{ color: p.textSecondary }}>
                {bp.businessLabel}
              </div>
            </div>
            {bp.brandDna.logoUrl ? (
              <img
                src={bp.brandDna.logoUrl}
                alt=""
                className="size-9 rounded-full object-contain bg-white p-1 shadow-[0_2px_8px_rgba(0,0,0,0.06)] shrink-0"
              />
            ) : (
              <span
                className="grid place-items-center size-9 rounded-full text-[11.5px] font-extrabold shrink-0 shadow-sm"
                style={{ background: p.primary, color: p.textOnPrimary }}
              >
                {bp.brandDna.monogramText}
              </span>
            )}
          </div>

          {/* Contenu défilant épuré */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden pb-20">
            {/* Grande carte Hero immersive arrondie avec bouton pilule (plus de second menu de raccourcis sur la Home) */}
            <div className="px-4 pt-1">
              <div
                className="relative h-[222px] rounded-[26px] overflow-hidden flex flex-col justify-between p-4 shadow-[0_14px_30px_rgba(15,23,36,0.14)]"
                style={{
                  background: bp.brandDna.heroImageUrl
                    ? undefined
                    : `linear-gradient(145deg, ${p.primary}, ${p.secondary})`,
                }}
              >
                {bp.brandDna.heroImageUrl && (
                  <img src={bp.brandDna.heroImageUrl} alt="" className="absolute inset-0 size-full object-cover" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-black/5" />

                <div className="relative flex justify-end">
                  <span className="grid place-items-center size-8 rounded-full bg-white/20 backdrop-blur-md text-white">
                    <Icon name="heart" size={14} />
                  </span>
                </div>

                <div className="relative text-white">
                  <div className="text-[19px] font-bold leading-tight" style={heading}>
                    {heroBlock?.title ?? bp.appName}
                  </div>
                  {(heroBlock?.subtitle ?? bp.tagline) && (
                    <div className="text-[11.5px] text-white/85 mt-0.5 line-clamp-2">
                      {heroBlock?.subtitle ?? bp.tagline}
                    </div>
                  )}
                  <div
                    className="mt-3 h-10 rounded-full pl-4 pr-1.5 flex items-center justify-between"
                    style={{ background: tk.fill, color: tk.onFill }}
                  >
                    <span className="text-[11.5px] font-semibold truncate pr-2">{firstActionTitle}</span>
                    <span className="grid place-items-center size-7 rounded-full shrink-0" style={{ background: tk.onFill, color: tk.fill }}>
                      <Icon name="arrowRight" size={13} strokeWidth={2.2} />
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Sections de cartes modernes ("Visual Cards") */}
            {contentBlocks.map((b) => {
              const s = sectionOf(b.targetSectionKey);
              const items: Array<{ title: string; summary?: string; imageUrl?: string }> = (
                s?.items.length ? s.items : [{ title: s?.title ?? b.title }]
              ).slice(0, 3);

              return (
                <div key={b.order} className="px-4 pt-5">
                  <div className="flex items-baseline justify-between mb-2.5">
                    <span className="text-[14.5px] font-bold" style={{ ...heading, color: p.textPrimary }}>
                      {b.title}
                    </span>
                    <span className="text-[11px] font-semibold" style={{ color: tk.accentText }}>
                      Tout voir
                    </span>
                  </div>

                  {b.kind === "map_preview" ? (
                    <div
                      className="h-[104px] rounded-[22px] p-3 relative overflow-hidden flex items-end shadow-[0_4px_16px_rgba(15,23,36,0.05)]"
                      style={{ background: cardBg }}
                    >
                      <svg viewBox="0 0 280 100" className="absolute inset-0 size-full opacity-30" aria-hidden="true">
                        <path d="M0 68 Q75 22 145 54 T280 32" fill="none" stroke={p.textSecondary} strokeWidth="2" />
                        <path d="M48 0 L96 100 M205 0 L172 100" stroke={p.textSecondary} strokeWidth="1" />
                      </svg>
                      <span
                        className="absolute right-4 top-3.5 grid place-items-center size-8 rounded-full shadow-md"
                        style={{ background: darkPill, color: "#FFFFFF" }}
                      >
                        <Icon name="pin" size={14} />
                      </span>
                      <div className="relative min-w-0 pr-10">
                        <div className="text-[11.5px] font-bold truncate" style={{ color: p.textPrimary }}>
                          {items[0]?.title ?? b.title}
                        </div>
                        {items[0]?.summary && (
                          <div className="text-[10px] truncate mt-0.5" style={{ color: p.textSecondary }}>
                            {items[0].summary}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
                      {items.map((it, i) => (
                        <div
                          key={i}
                          className="w-[172px] shrink-0 rounded-[22px] p-2 shadow-[0_4px_16px_rgba(15,23,36,0.05)]"
                          style={{ background: cardBg }}
                        >
                          <div
                            className="h-[92px] rounded-[16px]"
                            style={{
                              background: it.imageUrl
                                ? `center/cover url(${it.imageUrl})`
                                : `linear-gradient(135deg, ${p.primary}, ${p.secondary})`,
                            }}
                          />
                          <div className="pt-2 px-1 pb-0.5 flex items-end justify-between gap-1.5">
                            <div className="min-w-0">
                              <div className="text-[11.5px] font-bold leading-snug line-clamp-1" style={{ color: p.textPrimary }}>
                                {it.title}
                              </div>
                              <div className="text-[9.5px] line-clamp-1 mt-0.5" style={{ color: p.textSecondary }}>
                                {it.summary ?? bp.businessLabel}
                              </div>
                            </div>
                            <span
                              className="grid place-items-center size-6 rounded-full shrink-0"
                              style={{ background: darkPill, color: "#FFFFFF" }}
                            >
                              <Icon name="arrowRight" size={11} strokeWidth={2.2} />
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Pied de page légal : carte claire, lisible, alignée sur GoodBarber */}
            <div className="px-4 pt-6">
              <div
                className="rounded-[18px] px-3.5 py-2.5 flex items-center justify-center gap-2 text-[10.5px] font-medium"
                style={{ background: cardBg, color: p.textPrimary, border: `1px solid ${tk.divider}` }}
              >
                <span>Conditions d&apos;utilisation</span>
                <span aria-hidden="true" style={{ color: tk.divider }}>|</span>
                <span>Politique de confidentialité</span>
              </div>
            </div>
          </div>

          {/* Barre d'onglets flottante anthracite : pilule active à la couleur de marque + libellés courts sans troncature */}
          <nav
            className="absolute bottom-3 left-3 right-3 h-[58px] rounded-[24px] px-2 flex items-center justify-around shadow-[0_14px_30px_rgba(15,23,36,0.32)]"
            style={{ background: tk.bar }}
            aria-label="Navigation principale"
          >
            {[
              { key: "__home", label: "Accueil", icon: "home", active: true },
              ...tabs.map((t) => ({ key: t.key, label: shortTabLabel(t.title, t.goodbarberType), icon: TYPE_ICON[t.goodbarberType], active: false })),
              ...(bp.sections.length > tabs.length ? [{ key: "__more", label: "Plus", icon: "menu", active: false }] : []),
            ].map((t) => (
              <span
                key={t.key}
                className="flex flex-col items-center justify-center gap-0.5 min-w-0 flex-1 py-1.5 px-1.5 rounded-[16px] transition-colors"
                style={{
                  background: t.active ? tk.barPillBg : "transparent",
                  color: t.active ? tk.barActiveFg : tk.barInactive,
                }}
                title={t.label}
              >
                <Icon name={t.icon} size={16} strokeWidth={t.active ? 2.3 : 1.9} />
                <span className="text-[9.5px] leading-none whitespace-nowrap" style={{ fontWeight: t.active ? 700 : 600 }}>
                  {t.label}
                </span>
              </span>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
