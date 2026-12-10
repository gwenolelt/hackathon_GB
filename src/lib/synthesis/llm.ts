/**
 * Accès LLM multi-fournisseurs (optionnel) — sorties structurées validées par Zod.
 * Ordre de détection : Anthropic (ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN),
 * Google Gemini (GEMINI_API_KEY / GOOGLE_API_KEY), OpenAI (OPENAI_API_KEY).
 * Règle AGENTS.md §4 : jamais d'appel LLM sans schéma de sortie structuré ni citation des sources.
 * Sans crédentiels, tout le pipeline reste fonctionnel en mode déterministe enrichi.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { fetchWithTimeout } from "@/lib/http";

const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-4-5";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

export type LlmProvider = "anthropic" | "gemini" | "openai";

export function activeLlmProvider(): LlmProvider | undefined {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.LLM_ENABLED === "1") return "anthropic";
  if (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  return undefined;
}

export function isLlmEnabled(): boolean {
  return Boolean(activeLlmProvider());
}

let anthropicClient: Anthropic | undefined;
function getAnthropicClient(): Anthropic {
  anthropicClient ??= new Anthropic({ timeout: 60_000, maxRetries: 1 });
  return anthropicClient;
}

export interface LlmResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  model?: string;
}

function extractJsonBlock(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) return fenced[1].trim();
  const first = trimmed.indexOf("{");
  const last = trimmed.lastIndexOf("}");
  if (first >= 0 && last > first) return trimmed.slice(first, last + 1);
  return trimmed;
}

async function callGemini<S extends z.ZodType>(opts: { schema: S; system: string; user: string; maxTokens?: number }): Promise<LlmResult<z.infer<S>>> {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!key) return { ok: false, error: "GEMINI_API_KEY manquante" };
  const jsonSchema = z.toJSONSchema(opts.schema);
  const prompt = `${opts.system}\n\nRéponds uniquement en JSON valide respectant ce schéma JSON :\n${JSON.stringify(jsonSchema)}`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(key)}`;
  const res = await fetchWithTimeout(url, {
    method: "POST",
    timeoutMs: 45_000,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: prompt }] },
      contents: [{ role: "user", parts: [{ text: opts.user }] }],
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: opts.maxTokens ?? 8192, temperature: 0.3 },
    }),
  });
  if (!res.ok) return { ok: false, error: `Erreur Gemini (HTTP ${res.status})` };
  const data = (await res.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) return { ok: false, error: "Réponse Gemini vide" };
  try {
    const parsed = JSON.parse(extractJsonBlock(text));
    const validated = opts.schema.safeParse(parsed);
    if (!validated.success) return { ok: false, error: "Validation Zod échouée (Gemini)", model: GEMINI_MODEL };
    return { ok: true, data: validated.data, model: GEMINI_MODEL };
  } catch {
    return { ok: false, error: "JSON Gemini invalide", model: GEMINI_MODEL };
  }
}

async function callOpenAi<S extends z.ZodType>(opts: { schema: S; system: string; user: string; maxTokens?: number }): Promise<LlmResult<z.infer<S>>> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return { ok: false, error: "OPENAI_API_KEY manquante" };
  const jsonSchema = z.toJSONSchema(opts.schema);
  const res = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    timeoutMs: 45_000,
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.3,
      max_tokens: opts.maxTokens ?? 8192,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${opts.system}\n\nRetourne uniquement du JSON conforme à ce schéma :\n${JSON.stringify(jsonSchema)}` },
        { role: "user", content: opts.user },
      ],
    }),
  });
  if (!res.ok) return { ok: false, error: `Erreur OpenAI (HTTP ${res.status})` };
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content ?? "";
  if (!text) return { ok: false, error: "Réponse OpenAI vide" };
  try {
    const parsed = JSON.parse(extractJsonBlock(text));
    const validated = opts.schema.safeParse(parsed);
    if (!validated.success) return { ok: false, error: "Validation Zod échouée (OpenAI)", model: OPENAI_MODEL };
    return { ok: true, data: validated.data, model: OPENAI_MODEL };
  } catch {
    return { ok: false, error: "JSON OpenAI invalide", model: OPENAI_MODEL };
  }
}

/**
 * Appel structuré : la réponse est contrainte par le schéma Zod (structured outputs)
 * puis re-validée. Refus et erreurs sont renvoyés proprement, jamais levés.
 */
export async function llmStructured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  user: string;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
}): Promise<LlmResult<z.infer<S>>> {
  const provider = activeLlmProvider();
  if (!provider) return { ok: false, error: "LLM non configuré" };
  try {
    if (provider === "gemini") return await callGemini(opts);
    if (provider === "openai") return await callOpenAi(opts);

    const response = await getAnthropicClient().beta.messages.parse({
      model: ANTHROPIC_MODEL,
      max_tokens: opts.maxTokens ?? 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      output_config: { effort: opts.effort ?? "low", format: betaZodOutputFormat(opts.schema) },
    });
    if (response.stop_reason === "refusal") return { ok: false, error: "Refus du modèle", model: response.model };
    if (!response.parsed_output) return { ok: false, error: "Sortie non conforme au schéma", model: response.model };
    const validated = opts.schema.safeParse(response.parsed_output);
    if (!validated.success) return { ok: false, error: "Validation Zod échouée", model: response.model };
    return { ok: true, data: validated.data, model: response.model };
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return { ok: false, error: "Limite de débit LLM atteinte" };
    if (err instanceof Anthropic.AuthenticationError) return { ok: false, error: "Authentification LLM invalide" };
    if (err instanceof Anthropic.APIError) return { ok: false, error: `Erreur API LLM (${err.status ?? "?"})` };
    return { ok: false, error: (err as Error).message };
  }
}
