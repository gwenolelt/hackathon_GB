import { z } from "zod";
import { EntityCandidateSchema, ElectedOfficialSchema, UserHintsSchema } from "./entity";

/** Niveau de confiance d'une donnée (règle d'or n°3 : Provenance). */
export const ConfidenceLevelSchema = z.enum([
  "verified_official", // SIRENE, Service Public, Geo API
  "extracted_web", // Site officiel, JSON-LD, PDF, flux RSS/WP/Shopify
  "extracted_community", // Avis publics, Wikipédia, OSM, OpenAgenda
  "inferred_ai", // Synthèse ou proposition IA (toujours signalée)
]);
export type ConfidenceLevel = z.infer<typeof ConfidenceLevelSchema>;

export const ProvenanceSchema = z.object({
  sourceType: z.string(), // "sirene" | "website" | "pdf" | "osm" | "openagenda" | "reviews" | "ai" ...
  sourceUrl: z.string().optional(),
  sourceLabel: z.string(),
  confidence: ConfidenceLevelSchema,
  extractedAt: z.string(),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

export const LiveFeedSchema = z.object({
  kind: z.enum(["wordpress", "rss", "shopify", "youtube", "podcast", "ics"]),
  url: z.string(),
  sampleCount: z.number(),
  samples: z
    .array(z.object({ title: z.string(), url: z.string().optional(), date: z.string().optional(), summary: z.string().optional(), imageUrl: z.string().optional(), price: z.string().optional() }))
    .default([]),
});
export type LiveFeed = z.infer<typeof LiveFeedSchema>;

export const CandidateAssetSchema = z.object({
  url: z.string(),
  width: z.number().optional(),
  height: z.number().optional(),
  roleHint: z.enum(["app_icon", "logo", "hero_banner", "section_cover", "gallery_item", "product_photo"]),
  qualityScore: z.number(),
  alt: z.string().optional(),
  provenance: ProvenanceSchema,
});
export type CandidateAsset = z.infer<typeof CandidateAssetSchema>;

export const ToneOfVoiceSchema = z.object({
  addressForm: z.enum(["vous", "tu", "neutral"]),
  formality: z.enum(["formal", "warm_professional", "casual", "enthusiastic"]),
  emojiUsage: z.enum(["none", "subtle", "expressive"]),
  languages: z.array(z.string()),
  signatureKeywords: z.array(z.string()),
});
export type ToneOfVoice = z.infer<typeof ToneOfVoiceSchema>;

export const EstablishmentSchema = z.object({
  name: z.string(),
  address: z.string(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  siret: z.string().optional(),
});

export const PdfExtractSchema = z.object({
  fileName: z.string(),
  url: z.string().optional(),
  kind: z.enum(["menu", "pricing", "schedule", "program", "other"]),
  textExcerpt: z.string(),
  structuredItems: z.array(z.object({ title: z.string(), price: z.string().optional(), detail: z.string().optional(), date: z.string().optional() })),
});

export const SourceLogSchema = z.object({
  source: z.string(),
  circle: z.number(),
  status: z.enum(["ok", "empty", "error", "skipped"]),
  durationMs: z.number(),
  summary: z.string(),
});

/** Sortie du robot OSINT (docs/04 §3.B). */
export const DiscoveryEvidenceSchema = z.object({
  runId: z.string(),
  entity: EntityCandidateSchema,
  onlinePresenceLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  userHints: UserHintsSchema.optional(),
  officialData: z.object({
    establishments: z.array(EstablishmentSchema),
    electedOfficials: z.array(ElectedOfficialSchema).optional(),
    openingHours: z.array(z.string()).optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    provenance: z.array(ProvenanceSchema).default([]),
  }),
  webData: z.object({
    officialUrl: z.string().optional(),
    officialUrlProvenance: ProvenanceSchema.optional(),
    socialLinks: z.record(z.string(), z.string()),
    bookingLink: z.object({ url: z.string(), label: z.string(), siteText: z.string() }).optional(),
    pagesSummary: z.array(z.object({ url: z.string(), title: z.string(), role: z.string(), textExcerpt: z.string(), sections: z.array(z.object({ heading: z.string().optional(), level: z.number(), text: z.string() })).optional() })),
    schemaOrgObjects: z.array(z.unknown()),
    liveFeeds: z.array(LiveFeedSchema),
    pdfExtracts: z.array(PdfExtractSchema),
    faq: z.array(z.object({ question: z.string(), answer: z.string(), sourceUrl: z.string().optional() })).default([]),
    description: z.string().optional(),
    openingHoursWeb: z.array(z.string()).default([]),
    phoneWeb: z.string().optional(),
    emailWeb: z.string().optional(),
  }),
  communityData: z.object({
    /** Fiche OpenStreetMap de l'entité elle-même (tags saisis par la communauté). */
    osmPlace: z
      .object({
        name: z.string(),
        osmUrl: z.string(),
        website: z.string().optional(),
        phone: z.string().optional(),
        email: z.string().optional(),
        openingHours: z.array(z.string()).default([]),
        wheelchair: z.string().optional(),
        cuisine: z.string().optional(),
        socials: z.record(z.string(), z.string()).default({}),
      })
      .optional(),
    rating: z.number().optional(),
    reviewCount: z.number().optional(),
    praisedStrengths: z.array(z.string()),
    recurringQuestions: z.array(z.string()),
    wikipediaSummary: z.string().optional(),
    wikipediaUrl: z.string().optional(),
    wikipediaImage: z.string().optional(),
  }),
  localContext: z.object({
    nearbyPois: z.array(z.object({ name: z.string(), category: z.string(), lat: z.number(), lng: z.number(), address: z.string().optional(), osmUrl: z.string().optional() })),
    /** Lieux Wikidata géolocalisés et illustrés (patrimoine, musées, monuments) — Circle 4. */
    heritagePlaces: z
      .array(z.object({ name: z.string(), description: z.string().optional(), lat: z.number(), lng: z.number(), imageUrl: z.string(), commonsFile: z.string(), wikidataUrl: z.string(), wikipediaUrl: z.string().optional(), category: z.string() }))
      .optional(),
    upcomingEvents: z.array(
      z.object({
        title: z.string(),
        startsAt: z.string(),
        endsAt: z.string().optional(),
        location: z.string().optional(),
        description: z.string().optional(),
        sourceUrl: z.string().optional(),
        imageUrl: z.string().optional(),
      }),
    ),
  }),
  visualRaw: z.object({
    screenshotDesktopUrl: z.string().optional(),
    extractedColorsHex: z.array(z.string()),
    themeColor: z.string().optional(),
    detectedFonts: z.array(z.string()),
    aestheticRegister: z.string().optional(),
    candidateAssets: z.array(CandidateAssetSchema),
  }),
  toneOfVoice: ToneOfVoiceSchema,
  sourcesLog: z.array(SourceLogSchema),
});
export type DiscoveryEvidence = z.infer<typeof DiscoveryEvidenceSchema>;

/** Événements SSE émis par le robot (UX Glass-Box). */
export type DiscoveryStage =
  | "official"
  | "web_search"
  | "crawl"
  | "visual"
  | "local"
  | "synthesis";

export type DiscoveryEvent =
  | { type: "stage"; stage: DiscoveryStage; status: "running" | "done" | "error"; label: string; detail?: string }
  | { type: "source"; stage: DiscoveryStage; source: string; status: "found" | "unavailable" | "ignored" | "running"; summary: string; url?: string; durationMs?: number }
  | { type: "signal"; stage: DiscoveryStage; label: string; value?: string; confidence?: ConfidenceLevel }
  | { type: "evidence"; evidence: DiscoveryEvidence }
  | { type: "blueprint"; blueprint: unknown }
  | { type: "error"; message: string }
  | { type: "done"; runId: string; durationMs: number };
