import { z } from "zod";
import { ProvenanceSchema, ToneOfVoiceSchema, LiveFeedSchema } from "./evidence";

/** Starters et registres exacts acceptés par myapp_propose (server card MCP v2). */
export const GbStarterSchema = z.enum([
  "ecommerce", "restaurant", "local_delivery", "grocery", "other_shop", "content_creator", "newspaper",
  "radio_station", "online_courses", "rag_chatbot", "other_content", "bookings", "tourism", "services",
  "school", "faith", "internal_communication", "non_profit", "events",
]);
export type GbStarter = z.infer<typeof GbStarterSchema>;

export const GbRegisterSchema = z.enum([
  "neutral", "editorial", "elegant", "warm", "handcrafted", "playful", "tech", "natural", "institutional", "expressive",
]);
export type GbRegister = z.infer<typeof GbRegisterSchema>;

export const GbMenuTypeSchema = z.enum(["tab_bar", "floating_tab_bar", "clean_tab_bar", "minimal_tab_bar", "bold_tab_bar", "side_menu"]);

export const LayoutVariantSchema = z.enum(["editorial_story", "visual_grid", "compact_utility", "immersive_showcase"]);
export type LayoutVariant = z.infer<typeof LayoutVariantSchema>;

export const RawPaletteSchema = z.object({
  primary: z.string(),
  secondary: z.string(),
  accent: z.string(),
  background: z.string(),
  surface: z.string(),
  text: z.string(),
});
export type RawPalette = z.infer<typeof RawPaletteSchema>;

export const AccessiblePaletteSchema = z.object({
  primary: z.string(),
  secondary: z.string(),
  accent: z.string(),
  background: z.string(),
  surface: z.string(),
  textPrimary: z.string(),
  textSecondary: z.string(),
  textOnPrimary: z.string(),
  contrastRatios: z.object({
    textOnBackground: z.number(),
    textOnSurface: z.number(),
    textOnPrimary: z.number(),
    primaryOnBackground: z.number(),
    textSecondaryOnBackground: z.number(),
  }),
  wasAutoHealed: z.boolean(),
  healLog: z.array(z.string()),
  rawExtractedPrimary: z.string().optional(),
  raw: RawPaletteSchema,
  mode: z.enum(["light", "dark"]),
});
export type AccessiblePalette = z.infer<typeof AccessiblePaletteSchema>;

export const SectionTypeSchema = z.enum(["article", "map", "event", "photo", "video", "shop", "about", "form", "custom_code"]);
export type SectionType = z.infer<typeof SectionTypeSchema>;

export const ContentBlockSchema = z.object({
  kind: z.enum(["text", "photo", "quote", "embed"]),
  text: z.string().optional(),
  image: z.string().optional(),
  caption: z.string().optional(),
  altText: z.string().optional(),
  isThumbnail: z.boolean().optional(),
  embed: z.string().optional(),
});
export type ContentBlockSpec = z.infer<typeof ContentBlockSchema>;

export const SectionItemSchema = z.object({
  title: z.string(),
  summary: z.string().optional(),
  bodyMarkdown: z.string().optional(),
  imageUrl: z.string().optional(),
  pinned: z.boolean().optional(),
  blocks: z.array(ContentBlockSchema).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  provenance: ProvenanceSchema,
  toValidate: z.boolean().optional(),
});
export type SectionItem = z.infer<typeof SectionItemSchema>;

export const SectionSchema = z.object({
  key: z.string(),
  title: z.string(),
  goodbarberType: SectionTypeSchema,
  inMainMenu: z.boolean(),
  iconHint: z.string(),
  rationale: z.string(),
  categories: z.array(z.string()).optional(),
  items: z.array(SectionItemSchema),
  formFields: z.array(z.object({ label: z.string(), type: z.string(), required: z.boolean() })).optional(),
  liveFeedUrl: z.string().optional(),
  listLayoutHint: z.string().optional(),
});
export type BlueprintSection = z.infer<typeof SectionSchema>;

export const HomeBlockSchema = z.object({
  order: z.number(),
  kind: z.enum([
    "hero",
    "links_shortcuts",
    "shortcuts_grid",
    "content_carousel",
    "map_preview",
    "events_preview",
    "shop_featured",
    "gallery_strip",
    "quote_highlight",
    "social_links",
    "custom_code_card",
  ]),
  title: z.string(),
  subtitle: z.string().optional(),
  targetSectionKey: z.string().optional(),
  layoutHint: z.string().optional(),
});
export type HomeBlock = z.infer<typeof HomeBlockSchema>;

export const GapPromptSchema = z.object({
  id: z.string(),
  label: z.string(),
  impactPoints: z.number(),
  fieldType: z.enum(["text", "url", "image", "hours"]),
  targetPath: z.string(),
  placeholder: z.string().optional(),
});
export type GapPrompt = z.infer<typeof GapPromptSchema>;

export const PersonaAuditSchema = z.object({
  name: z.string(),
  avatar: z.string(),
  goal: z.string(),
  targetSectionKey: z.string().optional(),
  tapsRequired: z.number(),
  passed: z.boolean(),
  path: z.array(z.string()),
  adjustmentMade: z.string().optional(),
});

/** Entrée du Compilateur GoodBarber MCP v2 (docs/04 §3.C). */
export const AppBlueprintSchema = z.object({
  runId: z.string(),
  version: z.number(),
  appName: z.string().max(30),
  tagline: z.string(),
  locale: z.string(),
  businessCategory: z.string(),
  businessLabel: z.string(),
  onlinePresenceLevel: z.number(),
  presenceStrategy: z.string(),
  goodbarberTarget: z.object({
    appType: z.enum(["content", "ecommerce"]),
    starter: GbStarterSchema,
    register: GbRegisterSchema,
    recommendedMenuType: GbMenuTypeSchema,
    proposeRequest: z.string(),
    dropPagesHint: z.array(z.string()),
    layoutVariant: LayoutVariantSchema.optional(),
    secondaryFolderName: z.string().optional(),
    designSignature: z.string().optional(),
  }),
  brandDna: z.object({
    palette: AccessiblePaletteSchema,
    fontHeading: z.string(),
    fontBody: z.string(),
    logoUrl: z.string().optional(),
    logoProvenance: ProvenanceSchema.optional(),
    iconUrl: z.string().optional(),
    heroImageUrl: z.string().optional(),
    /** Bouton d'action du Hero (page de réservation du site) : lien lu sur le site officiel, jamais inventé. */
    heroCta: z.object({ url: z.string(), label: z.string(), siteText: z.string().optional() }).optional(),
    heroProvenance: ProvenanceSchema.optional(),
    galleryUrls: z.array(z.string()).default([]),
    monogramText: z.string(),
    isNoBrandRescue: z.boolean(),
    aestheticRegister: z.string(),
  }),
  toneOfVoice: ToneOfVoiceSchema,
  homeBlocks: z.array(HomeBlockSchema),
  sections: z.array(SectionSchema),
  liveFeeds: z.array(LiveFeedSchema),
  customCodeIdea: z
    .object({
      enabled: z.boolean(),
      title: z.string(),
      purpose: z.string(),
      html: z.string().optional(),
      css: z.string().optional(),
      js: z.string().optional(),
    })
    .optional(),
  retentionPack: z.object({
    suggestedPushes: z.array(z.object({ title: z.string(), message: z.string(), timingHint: z.string() })),
    geofenceZone: z
      .object({ lat: z.number(), lng: z.number(), radiusMeters: z.number(), welcomeMessage: z.string() })
      .optional(),
  }),
  shadowUxAudit: z.object({ personas: z.array(PersonaAuditSchema), summary: z.string() }),
  personalizationScore: z.object({
    total: z.number(),
    breakdown: z.object({
      official: z.number(),
      brandVisual: z.number(),
      mobileStructure: z.number(),
      realContent: z.number(),
      localAndLive: z.number(),
    }),
    gapPrompts: z.array(GapPromptSchema),
  }),
  copilotLog: z.array(z.object({ instruction: z.string(), applied: z.array(z.string()), at: z.string() })).default([]),
  synthesisMode: z.enum(["llm", "deterministic"]),
});
export type AppBlueprint = z.infer<typeof AppBlueprintSchema>;
