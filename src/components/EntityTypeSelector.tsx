"use client";
import type { EntityKind } from "@/schemas/entity";
import { cx, Icon } from "./ui";

const KINDS: Array<{ kind: EntityKind; title: string; desc: string; source: string; icon: string; tint: string; examples: string }> = [
  {
    kind: "enterprise",
    title: "Entreprise",
    desc: "Commerce, restaurant, artisan, PME",
    source: "Base SIRENE (INSEE)",
    icon: "building",
    tint: "from-ink-50 to-white text-ink-850",
    examples: "Boulangerie, salon, agence, hôtel",
  },
  {
    kind: "association",
    title: "Association",
    desc: "Club, association culturelle ou solidaire",
    source: "RNA + Annuaire des Entreprises",
    icon: "heart",
    tint: "from-ink-50 to-white text-ink-850",
    examples: "Club de foot, festival, ONG",
  },
  {
    kind: "public_body",
    title: "Organisme public",
    desc: "Mairie, office de tourisme, école",
    source: "API Géo + Annuaire Service-Public",
    icon: "landmark",
    tint: "from-ink-50 to-white text-ink-850",
    examples: "Commune, médiathèque, EPCI",
  },
];

export function EntityTypeSelector({ onSelect }: { onSelect: (k: EntityKind) => void }) {
  return (
    <section className="hero-grid">
      <div className="mx-auto max-w-[1120px] px-5 lg:px-8 pt-14 pb-20">
        <div className="text-center max-w-[720px] mx-auto animate-fade-up">
          <h1 className="text-[40px] md:text-[56px] font-extrabold leading-[1.08] text-ink-850">
            Une app mobile qui lui ressemble,{" "}
            <span className="text-[#FE6C75]">même sans site web.</span>
          </h1>
          <p className="mt-5 text-[18px] text-ink-710 leading-relaxed">Choisissez le type de structure : nous cherchons ses informations en ligne et préparons son application GoodBarber.</p>
        </div>

        <h2 className="sr-only">Quel type de structure ?</h2>
        <div className="mt-12 grid md:grid-cols-3 gap-5">
          {KINDS.map((k, i) => (
            <button
              key={k.kind}
              onClick={() => onSelect(k.kind)}
              style={{ animationDelay: `${80 * i}ms` }}
              className="group card text-left p-6 pb-5 hover:border-ink-850 transition-all duration-200 cursor-pointer animate-fade-up focus-visible:shadow-glow"
            >
              <span className={cx("grid place-items-center size-14 rounded-l bg-gradient-to-br border border-ink-100", k.tint)}>
                <Icon name={k.icon} size={28} />
              </span>
              <h3 className="mt-5 text-[22px] font-extrabold">{k.title}</h3>
              <p className="mt-1.5 text-ink-710">{k.desc}</p>
            </button>
          ))}
        </div>

        <div className="mt-8 text-center">
          <button onClick={() => onSelect("custom")} className="inline-flex items-center gap-2 text-[15px] font-display font-bold text-cerulean-700 hover:underline underline-offset-4 cursor-pointer">
            Autre projet, sans SIRET
          </button>
        </div>

      </div>
    </section>
  );
}
