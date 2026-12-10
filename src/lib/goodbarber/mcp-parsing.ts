/**
 * Extraction tolérante des réponses MCP GoodBarber (JSON ou texte).
 * Règle impérative : ne JAMAIS deviner un ID — on ne lit que ce que le serveur renvoie.
 */
import type { McpToolResult } from "./mcp-client";

type Json = unknown;

export function walk(node: Json, visit: (obj: Record<string, unknown>, path: string[]) => void, path: string[] = []): void {
  if (Array.isArray(node)) node.forEach((n, i) => walk(n, visit, [...path, String(i)]));
  else if (node && typeof node === "object") {
    visit(node as Record<string, unknown>, path);
    for (const [k, v] of Object.entries(node)) walk(v, visit, [...path, k]);
  }
}

export function findFirstValue(res: McpToolResult, keys: RegExp, valueTest: (v: unknown) => boolean = (v) => typeof v === "string" || typeof v === "number"): string | undefined {
  let found: string | undefined;
  if (res.json !== undefined) {
    walk(res.json, (obj) => {
      if (found) return;
      for (const [k, v] of Object.entries(obj)) if (keys.test(k) && valueTest(v)) {
        found = String(v);
        return;
      }
    });
  }
  return found;
}

export function extractDraftSecret(res: McpToolResult): string | undefined {
  const m = `${res.text} ${JSON.stringify(res.json ?? "")}`.match(/dft_[0-9a-f]{16}_[A-Za-z0-9_-]{43}/);
  return m?.[0];
}

export function extractAppId(res: McpToolResult): string | undefined {
  const id = findFirstValue(res, /^(app|app_id|appId)$/);
  if (id && !id.startsWith("dft_")) return id;
  const m = res.text.match(/\bapp(?:_id)?["'\s:=]+["']?([A-Za-z0-9_-]{3,})/i);
  return m && !m[1].startsWith("dft_") ? m[1] : undefined;
}

export function extractUrls(res: McpToolResult): string[] {
  const all = `${res.text} ${JSON.stringify(res.json ?? "")}`;
  return [...new Set((all.match(/https:\/\/[^\s"'<>)\]\\]+/g) ?? []).map((u) => u.replace(/[.,;]+$/, "")))];
}

export interface ProposedLook {
  theme: string;
  starter?: string;
  register?: string;
  name?: string;
  previewUrl?: string;
}

/** Looks proposés par myapp_propose : objets portant un theme id numérique. */
export function extractLooks(res: McpToolResult): ProposedLook[] {
  const looks: ProposedLook[] = [];
  if (res.json !== undefined) {
    walk(res.json, (obj) => {
      const theme = obj.theme ?? obj.theme_id ?? obj.themeId ?? (obj.look && typeof obj.look === "object" ? (obj.look as Record<string, unknown>).theme : undefined);
      if (theme !== undefined && /^\d+$/.test(String(theme))) {
        const preview = Object.values(obj).find((v) => typeof v === "string" && v.startsWith("https://")) as string | undefined;
        looks.push({ theme: String(theme), starter: typeof obj.starter === "string" ? obj.starter : undefined, register: typeof obj.register === "string" ? obj.register : undefined, name: typeof obj.name === "string" ? obj.name : undefined, previewUrl: preview });
      }
    });
  }
  if (!looks.length) {
    for (const m of res.text.matchAll(/theme(?:_id)?["'\s:=#]+["']?(\d{1,10})/gi)) looks.push({ theme: m[1] });
  }
  const seen = new Set<string>();
  return looks.filter((l) => (seen.has(l.theme) ? false : (seen.add(l.theme), true)));
}

/** Pages supprimables (drop_pages) listées par myapp_propose. */
export function extractDroppablePages(res: McpToolResult): string[] {
  const out: string[] = [];
  if (res.json !== undefined) {
    walk(res.json, (obj) => {
      for (const [k, v] of Object.entries(obj)) {
        if (/drop|droppable|optional|can_be_left_out|removable/i.test(k) && Array.isArray(v)) {
          for (const p of v) {
            if (typeof p === "string") out.push(p);
            else if (p && typeof p === "object") {
              const o = p as Record<string, unknown>;
              const name = o.name ?? o.id ?? o.page;
              if (name !== undefined) out.push(String(name));
            }
          }
        }
      }
    });
  }
  return [...new Set(out)];
}

export interface AppPage {
  id?: string;
  name: string;
  type?: string;
  inMenu?: boolean;
  published?: boolean;
}

export function extractPages(res: McpToolResult): AppPage[] {
  const pages: AppPage[] = [];
  if (res.json !== undefined) {
    walk(res.json, (obj, path) => {
      if (!path.some((p) => /pages?/i.test(p))) return;
      const name = obj.name ?? obj.title;
      if (typeof name !== "string") return;
      if (obj.type === undefined && obj.id === undefined && obj.page_id === undefined) return;
      pages.push({
        id: obj.id !== undefined ? String(obj.id) : obj.page_id !== undefined ? String(obj.page_id) : undefined,
        name,
        type: typeof obj.type === "string" ? obj.type : undefined,
        inMenu: typeof obj.in_menu === "boolean" ? obj.in_menu : undefined,
        published: typeof obj.published === "boolean" ? obj.published : undefined,
      });
    });
  }
  const seen = new Set<string>();
  return pages.filter((p) => {
    const k = `${p.id}|${p.name}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export interface HomeBlockRef {
  id?: string;
  name: string;
  type?: string;
}

export function extractHomeBlocks(res: McpToolResult): HomeBlockRef[] {
  const out: HomeBlockRef[] = [];
  if (res.json !== undefined) {
    walk(res.json, (obj, path) => {
      if (!path.some((p) => /home_?blocks?|blocks/i.test(p))) return;
      const name = obj.name ?? obj.header_title ?? obj.title;
      if (typeof name === "string" && (obj.id !== undefined || obj.type !== undefined)) out.push({ id: obj.id !== undefined ? String(obj.id) : undefined, name, type: typeof obj.type === "string" ? obj.type : undefined });
    });
  }
  return out;
}

/** Adresses modifiables renvoyées par myapp_get_app avec un target (part, intent, role, item, detail). */
export interface ChangeAddress {
  intent?: string;
  role?: string;
  item?: string;
  detail?: string;
  label: string;
  value?: unknown;
  allowed?: unknown;
}

export function extractAddresses(res: McpToolResult, intent?: string): ChangeAddress[] {
  const out: ChangeAddress[] = [];
  if (res.json !== undefined) {
    walk(res.json, (obj) => {
      // La description de la cible (`target: {scope, item: {id, name, type}, part…}`) n'est pas une adresse modifiable :
      // la prendre pour la première adresse faisait perdre les valeurs permises (gabarits, etc.).
      if ("scope" in obj || (typeof obj.item === "object" && obj.item !== null)) return;
      const hasAddressShape = obj.intent !== undefined || obj.role !== undefined || obj.item !== undefined || obj.detail !== undefined;
      if (!hasAddressShape) return;
      if (intent && obj.intent !== undefined && obj.intent !== intent) return;
      const label = String(obj.label ?? obj.name ?? obj.item ?? obj.role ?? obj.detail ?? "");
      out.push({
        intent: typeof obj.intent === "string" ? obj.intent : intent,
        role: typeof obj.role === "string" ? obj.role : undefined,
        item: typeof obj.item === "string" ? obj.item : undefined,
        detail: typeof obj.detail === "string" ? obj.detail : undefined,
        label,
        value: obj.value ?? obj.current ?? obj.current_value,
        allowed: obj.allowed ?? obj.values ?? obj.allowed_values,
      });
    });
  }
  return out;
}

export interface SectionRef {
  id: number;
  name: string;
  categoryIds: number[];
  categories?: Array<{ id: number; name: string }>;
}

/** Sections + catégories (content_get type section). */
export function extractSections(res: McpToolResult): SectionRef[] {
  const out: SectionRef[] = [];
  if (res.json !== undefined) {
    walk(res.json, (obj) => {
      const id = obj.section_id ?? obj.id;
      const name = obj.name ?? obj.title;
      if (typeof name !== "string" || id === undefined || !/^\d+$/.test(String(id))) return;
      const cats = (obj.categories ?? obj.category_ids) as unknown;
      if (!Array.isArray(cats) && obj.section_id === undefined && obj.type === undefined) return;
      const categories: Array<{ id: number; name: string }> = [];
      const categoryIds: number[] = [];
      if (Array.isArray(cats)) {
        for (const c of cats) {
          if (typeof c === "object" && c) {
            const o = c as Record<string, unknown>;
            const cid = o.id ?? o.category_id;
            if (cid !== undefined && /^\d+$/.test(String(cid))) {
              const num = Number(cid);
              categoryIds.push(num);
              categories.push({ id: num, name: String(o.title ?? o.name ?? "") });
            }
          } else if (c !== null && c !== undefined && /^\d+$/.test(String(c))) {
            categoryIds.push(Number(c));
          }
        }
      }
      out.push({ id: Number(id), name, categoryIds, categories });
    });
  }
  const seen = new Set<number>();
  return out.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
}

export function extractNewId(res: McpToolResult, keys = /^(id|content_id|product_id|page_id|new_id|item_id|block_id)$/): string | undefined {
  return findFirstValue(res, keys);
}

export function extractChangeId(res: McpToolResult): string | undefined {
  return findFirstValue(res, /^change_id$/);
}

export function normalizeLabel(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
}
