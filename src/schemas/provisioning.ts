import { z } from "zod";

export const ProvisioningPhaseSchema = z.enum([
  "propose",
  "create",
  "read",
  "design",
  "structure",
  "content",
  "studio",
  "preview",
]);
export type ProvisioningPhase = z.infer<typeof ProvisioningPhaseSchema>;

export const PHASE_LABELS: Record<ProvisioningPhase, string> = {
  propose: "Proposition du starter & du look",
  create: "Création de l'application",
  read: "Lecture de la structure réelle",
  design: "Design System : couleurs WCAG, polices, logo",
  structure: "Arborescence : rubriques & blocs Home",
  content: "Injection des contenus typés",
  studio: "Section Custom Code (Studio)",
  preview: "Aperçu réel & QR Code",
};

/** Un appel MCP tracé (wrapper safeMcpCall). */
export const McpCallLogSchema = z.object({
  id: z.string(),
  phase: ProvisioningPhaseSchema,
  tool: z.string(),
  args: z.record(z.string(), z.unknown()),
  ok: z.boolean(),
  durationMs: z.number(),
  responsePreview: z.string(),
  changeId: z.string().optional(),
  error: z.string().optional(),
  repaired: z.boolean().optional(),
});
export type McpCallLog = z.infer<typeof McpCallLogSchema>;

export type ProvisioningEvent =
  | { type: "phase"; phase: ProvisioningPhase; status: "running" | "done" | "error" | "skipped"; detail?: string }
  | { type: "call"; call: McpCallLog }
  | { type: "warning"; phase: ProvisioningPhase; message: string }
  | { type: "needs_user"; message: string; url?: string; action?: "reconnect" }
  | { type: "report"; report: ProvisioningReport }
  | { type: "error"; message: string };

export const ProvisioningReportSchema = z.object({
  runId: z.string(),
  dryRun: z.boolean(),
  appId: z.string().optional(),
  isDraft: z.boolean(),
  appName: z.string(),
  starter: z.string().optional(),
  themeId: z.string().optional(),
  previewUrl: z.string().optional(),
  backOfficeUrl: z.string().optional(),
  qrCodeDataUrl: z.string().optional(),
  counts: z.object({
    pagesAdded: z.number(),
    homeBlocksAdded: z.number(),
    designChanges: z.number(),
    contentItems: z.number(),
    products: z.number(),
    mcpCalls: z.number(),
    failedCalls: z.number(),
  }),
  warnings: z.array(z.string()),
  calls: z.array(McpCallLogSchema),
  startedAt: z.string(),
  finishedAt: z.string(),
});
export type ProvisioningReport = z.infer<typeof ProvisioningReportSchema>;
