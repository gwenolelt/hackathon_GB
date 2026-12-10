/**
 * Utilitaires HTTP résilients (règle d'or n°1 : Zero-URL First & résilience universelle).
 * Chaque appel externe est borné par un timeout strict et ne lève jamais d'exception non typée.
 */

export const USER_AGENT =
  "Mozilla/5.0 (compatible; GreffeGoodBarberBot/0.1; +hackathon) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

/** UA explicite (sans usurpation de navigateur) exigé par les API ouvertes : Wikimedia, Overpass, Nominatim. */
export const OPEN_DATA_USER_AGENT = "EclaireurBot/0.1 (hackathon GoodBarber 2026; open-data research)";

export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

export async function fetchWithTimeout(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const { timeoutMs = 8000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: { "user-agent": USER_AGENT, "accept-language": "fr-FR,fr;q=0.9,en;q=0.6", ...(rest.headers ?? {}) },
      redirect: rest.redirect ?? "follow",
    });
  } catch (err) {
    const reason = (err as Error)?.name === "AbortError" ? `timeout ${timeoutMs}ms` : (err as Error)?.message;
    throw new HttpError(`${url} : ${reason}`);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson<T = unknown>(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const res = await fetchWithTimeout(url, { ...init, headers: { accept: "application/json", ...(init.headers ?? {}) } });
  if (!res.ok) throw new HttpError(`${url} → HTTP ${res.status}`, res.status);
  return (await res.json()) as T;
}

/** Décode un buffer HTTP selon le charset déclaré (en-tête / meta) avec repli Windows-1252 si UTF-8 produit `\uFFFD`. */
export function decodeHttpBytes(buf: ArrayBuffer | Uint8Array, contentType = ""): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const headAscii = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const declared = (
    contentType.match(/charset\s*=\s*["']?([a-zA-Z0-9_-]+)/i)?.[1] ??
    headAscii.match(/<meta[^>]+charset=["']?\s*([a-zA-Z0-9_-]+)/i)?.[1] ??
    headAscii.match(/content=["'][^"']*charset=([a-zA-Z0-9_-]+)/i)?.[1] ??
    ""
  ).toLowerCase();
  if (/^(iso-?8859-1|latin1|windows-1252|cp1252)$/.test(declared)) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!declared && utf8.includes("\uFFFD")) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
  return utf8;
}

export async function fetchText(url: string, init: RequestInit & { timeoutMs?: number; maxBytes?: number } = {}): Promise<{ text: string; finalUrl: string; contentType: string; status: number }> {
  const { maxBytes = 2_000_000, ...rest } = init;
  const res = await fetchWithTimeout(url, rest);
  if (!res.ok) throw new HttpError(`${url} → HTTP ${res.status}`, res.status);
  const buf = await res.arrayBuffer();
  const sliced = buf.byteLength > maxBytes ? buf.slice(0, maxBytes) : buf;
  const contentType = res.headers.get("content-type") ?? "";
  return {
    text: decodeHttpBytes(sliced, contentType),
    finalUrl: res.url || url,
    contentType,
    status: res.status,
  };
}

/** Petit cache mémoire TTL (auto-complétion : 5 min). */
export class TtlCache<V> {
  private store = new Map<string, { value: V; expires: number }>();
  constructor(private readonly ttlMs: number, private readonly maxEntries = 500) {}
  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return hit.value;
  }
  set(key: string, value: V) {
    if (this.store.size >= this.maxEntries) {
      const first = this.store.keys().next().value;
      if (first !== undefined) this.store.delete(first);
    }
    this.store.set(key, { value, expires: Date.now() + this.ttlMs });
  }
}

/** Exécute une promesse avec un délai maximal, renvoie `fallback` en cas d'échec. */
export async function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([promise, new Promise<T>((resolve) => (timer = setTimeout(() => resolve(fallback), ms)))]);
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Client Wikimédia (Wikipédia, Wikidata) : UA conforme à leur politique, cache 30 min (une démo relance souvent
 * la même entité) et une seule nouvelle tentative sur 429 en respectant Retry-After (plafonné à 1,5 s).
 */
const wikimediaCache = new TtlCache<unknown>(30 * 60_000);
export async function wikimediaJson<T>(url: string, timeoutMs = 4000): Promise<T> {
  const hit = wikimediaCache.get(url);
  if (hit !== undefined) return hit as T;
  const once = () => fetchWithTimeout(url, { timeoutMs, headers: { "user-agent": OPEN_DATA_USER_AGENT, accept: "application/json" } });
  let res = await once();
  if (res.status === 429) {
    const wait = Math.min(1500, Number(res.headers.get("retry-after") ?? 1) * 1000 || 800);
    await new Promise((r) => setTimeout(r, wait));
    res = await once();
  }
  if (!res.ok) throw new HttpError(`${url} → HTTP ${res.status}`, res.status);
  const data = (await res.json()) as T;
  wikimediaCache.set(url, data);
  return data;
}

export function nowIso() {
  return new Date().toISOString();
}

export function absoluteUrl(href: string | undefined | null, base: string): string | undefined {
  if (!href) return undefined;
  try {
    return new URL(href.trim(), base).toString();
  } catch {
    return undefined;
  }
}

export function isPublicHttps(url?: string): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    const h = u.hostname;
    return !(h === "localhost" || h.endsWith(".localhost") || /^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(h) || h === "[::1]");
  } catch {
    return false;
  }
}

/** Minuscules sans accents, pour comparer des libellés. */
export function foldText(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function titleCase(input: string): string {
  const small = new Set(["de", "du", "des", "la", "le", "les", "et", "d", "l", "à", "a", "en", "sur", "aux", "au"]);
  return input
    .toLowerCase()
    .split(/(\s+|-|')/)
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("")
    // Sigles entre parenthèses : « (capa) » → « (CAPA) »
    .replace(/\(([a-zà-ü]{2,6})\)/gi, (_, x: string) => `(${x.toUpperCase()})`);
}
