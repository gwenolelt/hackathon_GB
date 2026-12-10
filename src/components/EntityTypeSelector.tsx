"use client";
import type { EntityKind } from "@/schemas/entity";
import { cx, Icon } from "./ui";

const KINDS: Array<{ kind: EntityKind; title: string; desc: string; source: string; icon: string; tint: string; examples: string }> = [
  {
    kind: "enterprise",
    title: "Entreprise",
    desc: "Commerce, restaurant, artisan, PME, boutique en ligne…",
    source: "Base SIRENE (INSEE)",
    icon: "building",
    tint: "from-cerulean-40 to-white text-cerulean-700",
    examples: "Boulangerie, salon, agence, hôtel",
  },
  {
    kind: "association",
    title: "Association",
    desc: "Club sportif, culturelle, solidaire, fédération…",
    source: "RNA + Annuaire des Entreprises",
    icon: "heart",
    tint: "from-begonia-50 to-white text-begonia-700",
    examples: "Club de foot, festival, ONG",
  },
  {
    kind: "public_body",
    title: "Organisme public",
    desc: "Mairie, intercommunalité, office de tourisme, école…",
    source: "API Géo + Annuaire Service-Public",
    icon: "landmark",
    tint: "from-iris-50 to-white text-iris-600",
    examples: "Commune, médiathèque, EPCI",
  },
];

export function EntityTypeSelector({ onSelect }: { onSelect: (k: EntityKind) => void }) {
  return (
    <section className="hero-grid">
      <div className="mx-auto max-w-[1120px] px-5 lg:px-8 pt-14 pb-20">
        <div className="text-center max-w-[760px] mx-auto animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full bg-white shadow-soft px-3.5 py-1.5 text-[13px] font-display font-bold text-ink-710">
            <span className="size-2 rounded-full bg-mint-500 animate-pulse-dot" /> Enquête OSINT · Design WCAG · Création MCP réelle
          </span>
          <h1 className="mt-6 text-[40px] md:text-[56px] font-extrabold leading-[1.08]">
            Une app mobile qui lui ressemble,{" "}
            <span className="bg-gradient-to-r from-cerulean-600 to-iris-600 bg-clip-text text-transparent">même sans site web.</span>
          </h1>
          <p className="mt-5 text-[18px] text-ink-710 leading-relaxed">
            Choisissez un profil, identifiez la structure dans les bases publiques : notre robot enquête sur toute sa présence en ligne, conçoit un dossier
            d&apos;hyper-personnalisation sourcé, puis crée réellement l&apos;application dans GoodBarber.
          </p>
        </div>

        <h2 className="sr-only">Quel type de structure ?</h2>
        <div className="mt-12 grid md:grid-cols-3 gap-5">
          {KINDS.map((k, i) => (
            <button
              key={k.kind}
              onClick={() => onSelect(k.kind)}
              style={{ animationDelay: `${80 * i}ms` }}
              className="group card text-left p-6 pb-5 hover:shadow-lift hover:-translate-y-1 hover:border-cerulean-300 transition-all duration-200 cursor-pointer animate-fade-up focus-visible:shadow-glow"
            >
              <span className={cx("grid place-items-center size-14 rounded-l bg-gradient-to-br border border-white shadow-soft", k.tint)}>
                <Icon name={k.icon} size={28} />
              </span>
              <h3 className="mt-5 text-[22px] font-extrabold">{k.title}</h3>
              <p className="mt-1.5 text-ink-710">{k.desc}</p>
              <p className="mt-1 text-[13.5px] text-ink-600">{k.examples}</p>
              <div className="mt-5 pt-4 border-t border-ink-100 flex items-center justify-between">
                <span className="text-[12.5px] font-bold text-ink-600 flex items-center gap-1.5">
                  <Icon name="shield" size={14} /> {k.source}
                </span>
                <span className="grid place-items-center size-9 rounded-full bg-ink-50 text-ink-850 group-hover:bg-cerulean-700 group-hover:text-white transition">
                  <Icon name="arrowRight" size={18} />
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-8 text-center">
          <button onClick={() => onSelect("custom")} className="inline-flex items-center gap-2 text-[15px] font-display font-bold text-cerulean-700 hover:underline underline-offset-4 cursor-pointer">
            <Icon name="sparkles" size={17} /> Autre projet (créateur, événement, projet sans SIRET) — saisie libre
          </button>
        </div>

        <ol className="mt-16 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            ["search", "Identification sans ambiguïté", "SIREN, RNA, INSEE, ville, activité, établissements."],
            ["radar", "Robot 5 cercles", "Officiel, web, site & PDF, local, identité visuelle."],
            ["palette", "Dossier sourcé & accessible", "Palette auto-corrigée WCAG AA, audit UX par personas."],
            ["phone", "Création réelle", "Serveur MCP GoodBarber v2, aperçu et QR code."],
          ].map(([icon, t, d], i) => (
            <li key={t} className="flex gap-3 items-start">
              <span className="grid place-items-center size-9 shrink-0 rounded-full bg-white shadow-soft text-cerulean-700 font-display font-extrabold text-[14px]">{i + 1}</span>
              <div>
                <div className="font-display font-bold text-ink-850 flex items-center gap-1.5">
                  <Icon name={icon} size={16} className="text-cerulean-600" /> {t}
                </div>
                <p className="text-[14px] text-ink-600">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
