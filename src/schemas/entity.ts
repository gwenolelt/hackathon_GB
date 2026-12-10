import { z } from "zod";

/** Profil choisi sur l'écran d'accueil (étape 1). */
export const EntityKindSchema = z.enum(["enterprise", "association", "public_body", "custom"]);
export type EntityKind = z.infer<typeof EntityKindSchema>;

export const CoordinatesSchema = z.object({ lat: z.number(), lng: z.number() });
export type Coordinates = z.infer<typeof CoordinatesSchema>;

export const ElectedOfficialSchema = z.object({ name: z.string(), role: z.string() });

/** Sortie de l'auto-complétion publique (docs/04 §3.A). */
export const EntityCandidateSchema = z.object({
  id: z.string(),
  kind: EntityKindSchema,
  displayName: z.string(),
  legalName: z.string().optional(),
  city: z.string().optional(),
  postalCode: z.string().optional(),
  department: z.string().optional(),
  region: z.string().optional(),
  nafCode: z.string().optional(),
  nafLabel: z.string().optional(),
  nafSection: z.string().optional(),
  legalNature: z.string().optional(),
  siren: z.string().optional(),
  siret: z.string().optional(),
  rna: z.string().optional(),
  inseeCode: z.string().optional(),
  population: z.number().optional(),
  activeStatus: z.enum(["active", "closed", "unknown"]),
  openEstablishmentsCount: z.number(),
  address: z.string().optional(),
  coordinates: CoordinatesSchema.optional(),
  officialLabels: z.array(z.string()),
  officialWebsite: z.string().optional(),
  officialPhone: z.string().optional(),
  officialEmail: z.string().optional(),
  officialOpeningHours: z.array(z.string()).optional(),
  electedOfficials: z.array(ElectedOfficialSchema).optional(),
  collectivityLevel: z.string().optional(),
  creationDate: z.string().optional(),
  rawSource: z.enum(["sirene", "geo_api", "service_public", "manual"]),
});
export type EntityCandidate = z.infer<typeof EntityCandidateSchema>;

/** Indices facultatifs apportés par l'utilisateur (« Boostez le robot »). */
export const UserHintsSchema = z.object({
  urls: z.array(z.string()).default([]),
  description: z.string().optional(),
  uploadedPdfNames: z.array(z.string()).default([]),
});
export type UserHints = z.infer<typeof UserHintsSchema>;

/** Requête de lancement du robot OSINT. */
export const DiscoverRequestSchema = z.object({
  entity: EntityCandidateSchema,
  hints: UserHintsSchema.optional(),
});
export type DiscoverRequest = z.infer<typeof DiscoverRequestSchema>;
