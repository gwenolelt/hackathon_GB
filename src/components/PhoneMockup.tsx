"use client";
import { useEffect } from "react";
import type { AppBlueprint } from "@/schemas/blueprint";
import { Icon } from "./ui";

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
    link.href = `https://fonts.googleapis.com/css2?${fams.map((f) => `family=${encodeURIComponent(f)}:wght@400;700`).join("&")}&display=swap`;
    document.head.appendChild(link);
  }, [key]);
}

/** Aperçu fidèle (palette WCAG, polices, structure, blocs Home, Tab Bar) — avant création réelle. */
export function PhoneMockup({ bp }: { bp: AppBlueprint }) {
  const p = bp.brandDna.palette;
  useGoogleFonts([bp.brandDna.fontHeading, bp.brandDna.fontBody]);
  const tabs = bp.sections.filter((s) => s.inMainMenu).slice(0, 4);
  const hasMore = bp.sections.length > tabs.length;
  const heading = { fontFamily: `"${bp.brandDna.fontHeading}", var(--font-display)` };
  const body = { fontFamily: `"${bp.brandDna.fontBody}", var(--font-sans)` };
  const blocks = [...bp.homeBlocks].sort((a, b) => a.order - b.order);
  const sectionOf = (k?: string) => bp.sections.find((s) => s.key === k);

  return (
    <div className="relative mx-auto w-[300px]" aria-label={`Aperçu de l'application ${bp.appName}`}>
      <div className="rounded-[46px] bg-ink-900 p-[10px] shadow-[0_30px_60px_rgba(15,29,44,0.35)]">
        <div className="relative h-[600px] rounded-[38px] overflow-hidden flex flex-col" style={{ background: p.background, color: p.textPrimary, ...body }}>
          {/* Barre d'état */}
          <div className="h-9 shrink-0 flex items-center justify-between px-6 text-[11px] font-bold" style={{ background: p.primary, color: p.textOnPrimary }}>
            <span>9:41</span>
            <span className="absolute left-1/2 -translate-x-1/2 top-2 w-20 h-5 rounded-full bg-ink-900" />
            <span>●●● 5G</span>
          </div>
          {/* Navbar */}
          <div className="shrink-0 px-4 pb-3 pt-1 flex items-center gap-2.5" style={{ background: p.primary, color: p.textOnPrimary }}>
            {bp.brandDna.logoUrl ? (
              <img src={bp.brandDna.logoUrl} alt="" className="size-8 rounded-lg object-contain bg-white/90 p-0.5" />
            ) : (
              <span className="grid place-items-center size-8 rounded-lg text-[12px] font-extrabold" style={{ background: p.textOnPrimary, color: p.primary }}>
                {bp.brandDna.monogramText}
              </span>
            )}
            <span className="font-bold text-[16px] truncate" style={heading}>
              {bp.appName}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden pb-3">
            {blocks.map((b) => {
              const s = sectionOf(b.targetSectionKey);
              if (b.kind === "hero")
                return (
                  <div key={b.order} className="relative h-[170px] flex items-end" style={{ background: bp.brandDna.heroImageUrl ? undefined : `linear-gradient(135deg, ${p.primary}, ${p.secondary})` }}>
                    {bp.brandDna.heroImageUrl && <img src={bp.brandDna.heroImageUrl} alt="" className="absolute inset-0 size-full object-cover" />}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                    <div className="relative p-4 text-white">
                      <div className="text-[19px] font-bold leading-tight" style={heading}>
                        {b.title}
                      </div>
                      {b.subtitle && <div className="text-[12px] opacity-90 mt-0.5 line-clamp-2">{b.subtitle}</div>}
                    </div>
                  </div>
                );
              if (b.kind === "links_shortcuts" || b.kind === "shortcuts_grid")
                return (
                  <div key={b.order} className="px-3 pt-3">
                    <div className="grid grid-cols-4 gap-2">
                      {bp.sections.slice(0, 4).map((x) => (
                        <div key={x.key} className="flex flex-col items-center gap-1 rounded-xl py-2" style={{ background: p.surface }}>
                          <span className="grid place-items-center size-8 rounded-full" style={{ background: p.primary, color: p.textOnPrimary }}>
                            <Icon name={TYPE_ICON[x.goodbarberType]} size={15} />
                          </span>
                          <span className="text-[9.5px] font-bold text-center leading-tight px-1 line-clamp-2" style={{ color: p.textPrimary }}>
                            {x.title}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              return (
                <div key={b.order} className="px-3 pt-4">
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-[14px] font-bold" style={{ ...heading, color: p.textPrimary }}>
                      {b.title}
                    </span>
                    <span className="text-[10.5px] font-bold" style={{ color: p.accent }}>
                      Tout voir
                    </span>
                  </div>
                  {b.kind === "map_preview" ? (
                    <div className="h-[90px] rounded-xl relative overflow-hidden" style={{ background: p.surface }}>
                      <svg viewBox="0 0 280 90" className="absolute inset-0 size-full opacity-40" aria-hidden="true">
                        <path d="M0 60 Q70 20 140 50 T280 30" fill="none" stroke={p.textSecondary} strokeWidth="2" />
                        <path d="M40 0 L90 90 M200 0 L170 90" stroke={p.textSecondary} strokeWidth="1" />
                      </svg>
                      <span className="absolute left-[46%] top-[30%] grid place-items-center size-7 rounded-full shadow" style={{ background: p.primary, color: p.textOnPrimary }}>
                        <Icon name="pin" size={14} />
                      </span>
                    </div>
                  ) : (
                    <div className="flex gap-2 overflow-hidden">
                      {(s?.items.length ? s.items : [{ title: s?.title ?? b.title }]).slice(0, 3).map((it, i) => (
                        <div key={i} className="w-[118px] shrink-0 rounded-xl overflow-hidden" style={{ background: p.surface }}>
                          <div className="h-[64px]" style={{ background: "imageUrl" in it && it.imageUrl ? `center/cover url(${it.imageUrl})` : `linear-gradient(135deg, ${p.secondary}, ${p.accent})` }} />
                          <div className="p-2 text-[10.5px] font-bold leading-tight line-clamp-2" style={{ color: p.textPrimary }}>
                            {it.title}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {bp.customCodeIdea?.enabled && (
              <div className="mx-3 mt-4 rounded-xl p-3 flex items-center gap-2.5" style={{ background: p.surface }}>
                <span className="grid place-items-center size-8 rounded-lg" style={{ background: p.accent, color: p.textOnPrimary }}>
                  <Icon name="code" size={15} />
                </span>
                <span className="text-[11.5px] font-bold" style={{ color: p.textPrimary }}>
                  {bp.customCodeIdea.title}
                </span>
              </div>
            )}
          </div>

          {/* Tab bar */}
          <div className="shrink-0 mx-3 mb-3 rounded-2xl px-2 py-1.5 flex justify-around shadow-lg" style={{ background: p.mode === "dark" ? p.surface : "#fff", border: `1px solid ${p.surface}` }}>
            <TabItem icon="home" label="Accueil" color={p.primary} active />
            {tabs.slice(0, hasMore ? 3 : 4).map((t) => (
              <TabItem key={t.key} icon={TYPE_ICON[t.goodbarberType]} label={t.title} color={p.textSecondary} />
            ))}
            {hasMore && <TabItem icon="menu" label="Plus" color={p.textSecondary} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function TabItem({ icon, label, color, active }: { icon: string; label: string; color: string; active?: boolean }) {
  return (
    <span className="flex flex-col items-center gap-0.5 w-[52px]" style={{ color }}>
      <Icon name={icon} size={18} strokeWidth={active ? 2.4 : 1.8} />
      <span className="text-[8.5px] font-bold truncate max-w-full">{label}</span>
    </span>
  );
}
