/**
 * OAuth 2.1 + PKCE (S256) + Dynamic Client Registration vers le serveur MCP GoodBarber v2.
 * Métadonnées vérifiées en direct : https://mcp.goodbarber.dev/v2/.well-known/oauth-authorization-server
 * Tokens chiffrés (AES-256-GCM) côté serveur, jamais exposés au navigateur.
 */
import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { DATA_ROOT } from "@/lib/storage/runs";
import { fetchWithTimeout } from "@/lib/http";

const ISSUER = process.env.GOODBARBER_OAUTH_ISSUER || "https://mcp.goodbarber.dev/v2";
export const MCP_URL = process.env.GOODBARBER_MCP_URL || "https://mcp.goodbarber.dev/v2/mcp";
const SCOPES = "myapp:read myapp:write";

export interface AuthServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
  revocation_endpoint?: string;
}

export interface TokenSet {
  access_token: string;
  refresh_token?: string;
  expires_at?: number; // ms epoch
  scope?: string;
}

interface SessionData {
  pkce?: { verifier: string; state: string; redirectUri: string; createdAt: number; returnTo?: string };
  tokens?: TokenSet;
  connectedAt?: string;
}

const SESS_DIR = path.join(DATA_ROOT, "sessions");
const CLIENT_FILE = path.join(DATA_ROOT, "oauth-client.json");
const KEY_FILE = path.join(DATA_ROOT, ".oauth-key");

/* ---------------- Chiffrement ---------------- */
async function getKey(): Promise<Buffer> {
  const env = process.env.OAUTH_TOKEN_ENCRYPTION_KEY;
  if (env && /^[0-9a-f]{64}$/i.test(env)) return Buffer.from(env, "hex");
  // Confort de dev : clé locale générée une fois (ne jamais committer .data/)
  try {
    return Buffer.from((await fs.readFile(KEY_FILE, "utf8")).trim(), "hex");
  } catch {
    const key = crypto.randomBytes(32);
    await fs.mkdir(DATA_ROOT, { recursive: true });
    await fs.writeFile(KEY_FILE, key.toString("hex"), { mode: 0o600 });
    return key;
  }
}

async function encrypt(data: unknown): Promise<string> {
  const key = await getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(JSON.stringify(data), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]).toString("base64");
}

async function decrypt<T>(payload: string): Promise<T | undefined> {
  try {
    const key = await getKey();
    const buf = Buffer.from(payload, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8")) as T;
  } catch {
    return undefined;
  }
}

/* ---------------- Sessions ---------------- */
export function newSessionId(): string {
  return crypto.randomBytes(24).toString("base64url");
}
const sessFile = (sid: string) => path.join(SESS_DIR, `${sid.replace(/[^A-Za-z0-9_-]/g, "")}.bin`);

export async function readSession(sid?: string): Promise<SessionData> {
  if (!sid) return {};
  try {
    return (await decrypt<SessionData>(await fs.readFile(sessFile(sid), "utf8"))) ?? {};
  } catch {
    return {};
  }
}

export async function writeSession(sid: string, data: SessionData): Promise<void> {
  await fs.mkdir(SESS_DIR, { recursive: true });
  await fs.writeFile(sessFile(sid), await encrypt(data), { mode: 0o600 });
}

export async function clearSession(sid?: string): Promise<void> {
  if (!sid) return;
  await fs.rm(sessFile(sid), { force: true });
}

/* ---------------- Métadonnées & DCR ---------------- */
let metaCache: AuthServerMetadata | undefined;
export async function getAuthServerMetadata(): Promise<AuthServerMetadata> {
  if (metaCache) return metaCache;
  const res = await fetchWithTimeout(`${ISSUER}/.well-known/oauth-authorization-server`, { timeoutMs: 8000, headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`Métadonnées OAuth indisponibles (HTTP ${res.status})`);
  metaCache = (await res.json()) as AuthServerMetadata;
  return metaCache;
}

async function getOrRegisterClient(redirectUri: string, opts: { forceNew?: boolean } = {}): Promise<string> {
  if (!opts.forceNew) {
    try {
      const saved = JSON.parse(await fs.readFile(CLIENT_FILE, "utf8")) as Record<string, string>;
      if (saved[redirectUri]) return saved[redirectUri];
    } catch {
      /* pas encore enregistré */
    }
  }
  const meta = await getAuthServerMetadata();
  const res = await fetchWithTimeout(meta.registration_endpoint, {
    method: "POST",
    timeoutMs: 10_000,
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      client_name: "Greffe GoodBarber — Hyper-personnalisation",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPES,
    }),
  });
  if (!res.ok) throw new Error(`Enregistrement dynamique du client refusé (HTTP ${res.status}) : ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { client_id: string };
  let saved: Record<string, string> = {};
  try {
    saved = JSON.parse(await fs.readFile(CLIENT_FILE, "utf8"));
  } catch {
    /* nouveau fichier */
  }
  saved[redirectUri] = data.client_id;
  await fs.mkdir(DATA_ROOT, { recursive: true });
  await fs.writeFile(CLIENT_FILE, JSON.stringify(saved, null, 2));
  return data.client_id;
}

/* ---------------- PKCE ---------------- */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = crypto.randomBytes(48).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

/**
 * Le serveur GoodBarber peut oublier un client enregistré dynamiquement (expiration, comptes/apps supprimés) :
 * l'utilisateur tomberait alors sur « The redirect_uri is not registered for this client ». On vérifie donc le
 * client mis en cache par une requête d'autorisation sans suivre la redirection (aucun effet de bord : rien n'est
 * accordé tant que l'utilisateur n'a pas consenti), et on ré-enregistre une fois si le serveur le refuse.
 */
export function isUnknownClientError(status: number, body: string): boolean {
  return status >= 400 && status < 500 && /invalid_client|unauthorized_client|redirect_uri is not registered|unknown client|client.*not found/i.test(body);
}

async function probeClient(authorizationEndpoint: string, clientId: string, redirectUri: string): Promise<boolean> {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPES,
    code_challenge: pkcePair().challenge,
    code_challenge_method: "S256",
    state: "probe",
    resource: MCP_URL,
  });
  try {
    const res = await fetchWithTimeout(`${authorizationEndpoint}?${params}`, { timeoutMs: 6000, redirect: "manual" });
    if (res.status < 400) return true;
    return !isUnknownClientError(res.status, await res.text());
  } catch {
    return true; // réseau incertain : on ne ré-enregistre pas à l'aveugle
  }
}

async function getValidClient(authorizationEndpoint: string, redirectUri: string): Promise<string> {
  const cached = await getOrRegisterClient(redirectUri);
  if (await probeClient(authorizationEndpoint, cached, redirectUri)) return cached;
  return getOrRegisterClient(redirectUri, { forceNew: true });
}

export async function buildAuthorizationUrl(sid: string, redirectUri: string, returnTo?: string): Promise<string> {
  const meta = await getAuthServerMetadata();
  const clientId = await getValidClient(meta.authorization_endpoint, redirectUri);
  const { verifier, challenge } = pkcePair();
  const state = crypto.randomBytes(16).toString("base64url");
  const session = await readSession(sid);
  await writeSession(sid, { ...session, pkce: { verifier, state, redirectUri, createdAt: Date.now(), returnTo } });
  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: SCOPES,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    resource: MCP_URL,
  });
  return `${meta.authorization_endpoint}?${params}`;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenSet> {
  const meta = await getAuthServerMetadata();
  const res = await fetchWithTimeout(meta.token_endpoint, {
    method: "POST",
    timeoutMs: 10_000,
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) throw new Error(`Échange de token refusé (HTTP ${res.status}) : ${(await res.text()).slice(0, 200)}`);
  const data = (await res.json()) as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string };
  return { access_token: data.access_token, refresh_token: data.refresh_token, scope: data.scope, expires_at: data.expires_in ? Date.now() + data.expires_in * 1000 : undefined };
}

export async function handleCallback(sid: string, params: URLSearchParams): Promise<{ returnTo?: string }> {
  const session = await readSession(sid);
  const pkce = session.pkce;
  if (!pkce) throw new Error("Session OAuth introuvable ou expirée — relancez la connexion.");
  if (params.get("error")) throw new Error(`GoodBarber a refusé l'autorisation : ${params.get("error_description") ?? params.get("error")}`);
  if (params.get("state") !== pkce.state) throw new Error("Paramètre state invalide (protection CSRF).");
  const iss = params.get("iss");
  const meta = await getAuthServerMetadata();
  if (iss && iss !== meta.issuer) throw new Error("Émetteur OAuth inattendu.");
  const code = params.get("code");
  if (!code) throw new Error("Code d'autorisation manquant.");
  const clientId = await getOrRegisterClient(pkce.redirectUri);
  const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: pkce.redirectUri, client_id: clientId, code_verifier: pkce.verifier, resource: MCP_URL });
  await writeSession(sid, { tokens, connectedAt: new Date().toISOString() });
  return { returnTo: pkce.returnTo };
}

export async function refreshTokens(sid: string): Promise<TokenSet | undefined> {
  const session = await readSession(sid);
  // redirectUri n'est plus en session après le callback : on retrouve le client enregistré (DCR)
  if (!session.tokens?.refresh_token) return undefined;
  let clientId: string | undefined;
  try {
    const saved = JSON.parse(await fs.readFile(CLIENT_FILE, "utf8")) as Record<string, string>;
    clientId = Object.values(saved)[0];
  } catch {
    return undefined;
  }
  if (!clientId) return undefined;
  try {
    const fresh = await tokenRequest({ grant_type: "refresh_token", refresh_token: session.tokens.refresh_token, client_id: clientId, resource: MCP_URL });
    const tokens = { ...fresh, refresh_token: fresh.refresh_token ?? session.tokens.refresh_token };
    await writeSession(sid, { ...session, tokens });
    return tokens;
  } catch {
    return undefined;
  }
}

/** Token valide (rafraîchi si expiré dans moins de 60 s ; session purgée si le refresh_token est expiré/inconnu). */
export async function getValidAccessToken(sid?: string): Promise<string | undefined> {
  if (!sid) return undefined;
  const session = await readSession(sid);
  if (!session.tokens) return undefined;
  if (session.tokens.expires_at && session.tokens.expires_at - Date.now() < 60_000) {
    const refreshed = await refreshTokens(sid);
    if (!refreshed) {
      await clearSession(sid);
      return undefined;
    }
    return refreshed.access_token;
  }
  return session.tokens.access_token;
}

export async function connectionStatus(sid?: string): Promise<{ connected: boolean; connectedAt?: string; expiresAt?: number }> {
  const token = await getValidAccessToken(sid);
  if (!token) return { connected: false };
  const session = await readSession(sid);
  return { connected: true, connectedAt: session.connectedAt, expiresAt: session.tokens?.expires_at };
}

export async function revoke(sid?: string): Promise<void> {
  const session = await readSession(sid);
  try {
    const meta = await getAuthServerMetadata();
    const saved = JSON.parse(await fs.readFile(CLIENT_FILE, "utf8")) as Record<string, string>;
    if (meta.revocation_endpoint && session.tokens?.refresh_token) {
      await fetchWithTimeout(meta.revocation_endpoint, {
        method: "POST",
        timeoutMs: 6000,
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: session.tokens.refresh_token, client_id: Object.values(saved)[0] ?? "" }).toString(),
      });
    }
  } catch {
    /* révocation best-effort */
  }
  await clearSession(sid);
}

export const SESSION_COOKIE = "gb_sid";
