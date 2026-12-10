/**
 * Wrapper du SDK officiel @modelcontextprotocol/sdk (transport Streamable HTTP)
 * vers https://mcp.goodbarber.dev/v2/mcp, avec Bearer OAuth et rafraîchissement sur 401.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { MCP_URL, getValidAccessToken, refreshTokens } from "./oauth";

export interface McpToolResult {
  isError: boolean;
  text: string; // concaténation des blocs texte
  json?: unknown; // JSON parsé si le texte (ou structuredContent) en contient
}

/** Interface minimale : permet un transport réel ou un transport dryRun (tests/CI). */
export interface McpCaller {
  callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult>;
  close(): Promise<void>;
}

export function parseToolResult(raw: { content?: unknown; structuredContent?: unknown; isError?: unknown }): McpToolResult {
  const blocks = Array.isArray(raw.content) ? (raw.content as Array<{ type?: string; text?: string }>) : [];
  const text = blocks.filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
  let json: unknown = raw.structuredContent;
  // GoodBarber v2 : structuredContent est un résumé ({status, counts, …, text}) ; les données complètes sont dans `text` (JSON).
  if (json && typeof json === "object" && !Array.isArray(json) && typeof (json as Record<string, unknown>).text === "string") {
    try {
      const full = JSON.parse((json as Record<string, string>).text) as unknown;
      if (full && typeof full === "object" && !Array.isArray(full)) json = { ...(json as Record<string, unknown>), ...(full as Record<string, unknown>) };
    } catch {
      /* texte libre */
    }
  }
  if (json === undefined && text) {
    try {
      json = JSON.parse(text);
    } catch {
      const m = text.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
      if (m) {
        try {
          json = JSON.parse(m[0]);
        } catch {
          /* texte libre */
        }
      }
    }
  }
  return { isError: Boolean(raw.isError), text, json };
}

class GoodBarberMcp implements McpCaller {
  private client?: Client;
  constructor(private readonly sid: string) {}

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    const token = await getValidAccessToken(this.sid);
    if (!token) throw new Error("Non connecté à GoodBarber (OAuth requis).");
    const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: "greffe-goodbarber", version: "0.1.0" });
    await client.connect(transport);
    this.client = client;
    return client;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<McpToolResult> {
    try {
      const client = await this.connect();
      const res = await client.callTool({ name, arguments: args });
      return parseToolResult(res as { content?: unknown; structuredContent?: unknown; isError?: unknown });
    } catch (err) {
      const msg = (err as Error).message ?? String(err);
      if (/401|unauthori[sz]ed|invalid_token/i.test(msg)) {
        // Rafraîchissement automatique puis 1 nouvel essai
        await this.close();
        const fresh = await refreshTokens(this.sid);
        if (!fresh) throw new Error("Session GoodBarber expirée — reconnectez-vous.");
        const client = await this.connect();
        const res = await client.callTool({ name, arguments: args });
        return parseToolResult(res as { content?: unknown; structuredContent?: unknown; isError?: unknown });
      }
      throw err;
    }
  }

  async close(): Promise<void> {
    try {
      await this.client?.close();
    } catch {
      /* ignore */
    }
    this.client = undefined;
  }
}

export function createGoodBarberMcp(sid: string): McpCaller {
  return new GoodBarberMcp(sid);
}

/** Simple listing des outils (preuve de vie M0). */
export async function listTools(sid: string): Promise<string[]> {
  const token = await getValidAccessToken(sid);
  if (!token) throw new Error("Non connecté");
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  const client = new Client({ name: "greffe-goodbarber", version: "0.1.0" });
  await client.connect(transport);
  try {
    const tools = await client.listTools();
    return tools.tools.map((t) => t.name);
  } finally {
    await client.close();
  }
}

export interface McpToolDefinition {
  name: string;
  description?: string;
  inputSchema?: unknown;
}

/** Définitions complètes (description + schéma d'entrée) : l'ensemble d'outils dépend du type de connexion. */
export async function listToolDefinitions(sid: string): Promise<McpToolDefinition[]> {
  const token = await getValidAccessToken(sid);
  if (!token) throw new Error("Non connecté");
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  const client = new Client({ name: "greffe-goodbarber", version: "0.1.0" });
  await client.connect(transport);
  try {
    const tools = await client.listTools();
    return tools.tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema }));
  } finally {
    await client.close();
  }
}
