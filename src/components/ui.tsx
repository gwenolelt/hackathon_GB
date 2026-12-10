"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { Provenance } from "@/schemas/evidence";

export function cx(...c: Array<string | false | null | undefined>): string {
  return c.filter(Boolean).join(" ");
}

/* ---------------- Icônes (traits 1.75, grille 24) ---------------- */
const PATHS: Record<string, ReactNode> = {
  building: <><path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16" /><path d="M15 9h4a1 1 0 0 1 1 1v11" /><path d="M8 8h3M8 12h3M8 16h3M3 21h18" /></>,
  heart: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />,
  landmark: <><path d="M3 10 12 4l9 6" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18M4 18h16" /></>,
  sparkles: <><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6 6 2 2M16 16l2 2M6 18l2-2M16 8l2-2" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  palette: <><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.6 0-1.2-1-1.4-1-2.4 0-.8.7-1.5 1.5-1.5H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5Z" /><circle cx="7.5" cy="11" r="1" /><circle cx="10" cy="7" r="1" /><circle cx="15" cy="7.5" r="1" /></>,
  eye: <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  file: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  alert: <><path d="M12 4 2.5 20h19L12 4Z" /><path d="M12 10v4M12 17.5v.01" /></>,
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowLeft: <path d="M19 12H5M11 6l-6 6 6 6" />,
  phone: <><rect x="6" y="2.5" width="12" height="19" rx="3" /><path d="M10.5 18.5h3" /></>,
  wand: <><path d="m4 20 11-11M14 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2ZM19 11l.6 1.2 1.2.6-1.2.6-.6 1.2-.6-1.2-1.2-.6 1.2-.6.6-1.2Z" /></>,
  bolt: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.5 3.6 5.2" /></>,
  bell: <><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  code: <path d="m8 7-5 5 5 5M16 7l5 5-5 5M13.5 4l-3 16" />,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z" /><path d="m3 13 9 5 9-5" /></>,
  shop: <><path d="M4 9h16l-1.2 10.2a2 2 0 0 1-2 1.8H7.2a2 2 0 0 1-2-1.8L4 9Z" /><path d="M8.5 9V7a3.5 3.5 0 0 1 7 0v2" /></>,
  image: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></>,
  video: <><rect x="3" y="5" width="14" height="14" rx="3" /><path d="m17 10 4-2.5v9L17 14" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></>,
  form: <><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  rss: <><path d="M5 4a15 15 0 0 1 15 15M5 10a9 9 0 0 1 9 9" /><circle cx="6" cy="18" r="1.5" /></>,
  send: <path d="M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z" />,
  plug: <><path d="M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0V8ZM12 17v4" /></>,
  logout: <><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="M10 16l-4-4 4-4M6 12h10" /></>,
  shield: <><path d="M12 3 4.5 6v6c0 4.4 3.2 7.8 7.5 9 4.3-1.2 7.5-4.6 7.5-9V6L12 3Z" /><path d="m9 12 2 2 4-4" /></>,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: <><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 20v-4h-4" /></>,
  qr: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3M21 14v.01M14 21h3M20 18v3" /></>,
  home: <><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9L12 3Z" />,
  radar: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 12 18.5 5.5" /></>,
};

export function Icon({ name, size = 20, className, strokeWidth = 1.75 }: { name: keyof typeof PATHS | string; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {PATHS[name] ?? PATHS.sparkles}
    </svg>
  );
}

/* ---------------- Boutons (pill, tailles S/M/L du DS GoodBarber) ---------------- */
type Variant = "primary" | "secondary" | "ghost" | "dark" | "danger";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-cerulean-700 text-white hover:bg-cerulean-800 shadow-[0_6px_18px_rgba(0,103,146,0.28)]",
  secondary: "bg-white text-ink-850 border border-ink-200 hover:border-cerulean-500 hover:text-cerulean-700",
  ghost: "bg-transparent text-cerulean-700 hover:bg-cerulean-40",
  dark: "bg-ink-850 text-white hover:bg-ink-900",
  danger: "bg-white text-begonia-700 border border-begonia-100 hover:bg-begonia-50",
};
const SIZES = { s: "h-9 px-4 text-[14px] gap-1.5", m: "h-11 px-5 text-[15px] gap-2", l: "h-14 px-7 text-[16px] gap-2.5" };

export function Button({ variant = "primary", size = "m", className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: keyof typeof SIZES }) {
  return (
    <button
      {...rest}
      className={cx(
        "inline-flex items-center justify-center rounded-full font-display font-bold transition-all duration-150 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] cursor-pointer whitespace-nowrap",
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ tone = "neutral", children, className, title }: { tone?: "neutral" | "blue" | "green" | "orange" | "red" | "purple" | "dark"; children: ReactNode; className?: string; title?: string }) {
  const tones = {
    neutral: "bg-ink-50 text-ink-710",
    blue: "bg-cerulean-40 text-cerulean-800",
    green: "bg-[#e7f8ea] text-leaf-700",
    orange: "bg-sun-50 text-sun-800",
    red: "bg-begonia-50 text-begonia-700",
    purple: "bg-iris-50 text-iris-600",
    dark: "bg-ink-800 text-ink-50",
  } as const;
  return (
    <span title={title} className={cx("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-bold font-display leading-5", tones[tone], className)}>
      {children}
    </span>
  );
}

const CONFIDENCE = {
  verified_official: { label: "Officiel vérifié", tone: "green" as const, icon: "shield" },
  extracted_web: { label: "Extrait du web", tone: "blue" as const, icon: "globe" },
  extracted_community: { label: "Communautaire", tone: "purple" as const, icon: "users" },
  inferred_ai: { label: "Proposé par l'IA", tone: "orange" as const, icon: "sparkles" },
};

/** Badge de provenance (règle d'or n°3) : niveau de confiance + lien vers la source. */
export function ProvenanceBadge({ p, compact }: { p?: Provenance; compact?: boolean }) {
  if (!p) return null;
  const c = CONFIDENCE[p.confidence];
  const inner = (
    <Badge tone={c.tone} title={`${c.label} — ${p.sourceLabel}`}>
      <Icon name={c.icon} size={12} strokeWidth={2.2} />
      {compact ? c.label : `${c.label} · ${p.sourceLabel}`}
    </Badge>
  );
  return p.sourceUrl ? (
    <a href={p.sourceUrl} target="_blank" rel="noreferrer noopener" className="hover:opacity-80">
      {inner}
    </a>
  ) : (
    inner
  );
}

export function SectionTitle({ icon, eyebrow, title, right }: { icon?: string; eyebrow?: string; title: string; right?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 mb-4">
      <div className="flex items-center gap-3">
        {icon && (
          <span className="grid place-items-center size-10 rounded-m bg-cerulean-40 text-cerulean-700 shrink-0">
            <Icon name={icon} />
          </span>
        )}
        <div>
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h3 className="text-[19px] font-bold">{title}</h3>
        </div>
      </div>
      {right}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cx("inline-block size-4 rounded-full border-2 border-current border-r-transparent animate-spin", className)} aria-hidden="true" />;
}

export const PRESENCE_LABELS = ["Très faible", "Moyenne", "Riche", "Institutionnelle"] as const;
export const PRESENCE_DESC = [
  "Fiche officielle seule — stratégie « Zero-URL » : l'app devient la vitrine digitale.",
  "Quelques traces en ligne — consolidation des sources dispersées.",
  "Écosystème riche — branchement des flux vivants et curation.",
  "Écosystème institutionnel — services pratiques et données publiques.",
];
