/**
 * Cercle 2.4 — Extraction multimodale des PDF & flyers (menus, tarifs, programmes).
 * Max 2 PDF, < 10 Mo. Texte via unpdf, puis structuration déterministe
 * (lignes « libellé … prix » / dates), éventuellement affinée par le LLM.
 */
import { fetchWithTimeout } from "@/lib/http";

export interface PdfExtract {
  fileName: string;
  url?: string;
  kind: "menu" | "pricing" | "schedule" | "program" | "other";
  textExcerpt: string;
  structuredItems: Array<{ title: string; price?: string; detail?: string; date?: string }>;
}

const MAX_BYTES = 10 * 1024 * 1024;

export function classifyPdf(name: string, text: string): PdfExtract["kind"] {
  const hay = `${name} ${text.slice(0, 1500)}`.toLowerCase();
  if (/menu|carte|entrée|plat|dessert|boisson|formule/.test(hay)) return "menu";
  if (/tarif|prix|grille|€/.test(hay)) return "pricing";
  if (/programme|festival|concert|spectacle/.test(hay)) return "program";
  if (/planning|horaire|créneau|entraînement|entrainement/.test(hay)) return "schedule";
  return "other";
}

const PRICE_RE = /(\d{1,4}(?:[.,]\d{1,2})?)\s?(?:€|eur|euros)\b/i;
const DATE_RE = /\b(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\b|\b(\d{1,2})\s+(janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre)\b/i;

/** Lignes « Plat ........ 12,50 € » → items structurés (déterministe, testable). */
export function structureLines(text: string, kind: PdfExtract["kind"]): PdfExtract["structuredItems"] {
  const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 2 && l.length < 160);
  const items: PdfExtract["structuredItems"] = [];
  for (let i = 0; i < lines.length && items.length < 40; i++) {
    const line = lines[i];
    const price = line.match(PRICE_RE);
    if ((kind === "menu" || kind === "pricing") && price) {
      let title = line.replace(PRICE_RE, "").replace(/[.\-–_…]{2,}/g, " ").trim();
      if (title.length < 3 && i > 0) title = lines[i - 1];
      if (title.length >= 3) items.push({ title: title.slice(0, 90), price: `${price[1].replace(".", ",")} €` });
      continue;
    }
    const date = line.match(DATE_RE);
    if ((kind === "program" || kind === "schedule") && date) {
      items.push({ title: line.replace(DATE_RE, "").trim().slice(0, 90) || line.slice(0, 90), date: date[0] });
    }
  }
  return items;
}

let unpdfReady: Promise<typeof import("unpdf")> | undefined;
/**
 * pdf.js v5 (embarqué par unpdf) exige Node ≥ 22 (Iterator helpers). On branche la build « legacy » de pdf.js v4,
 * compatible Node 20, quand le runtime ne fournit pas `Iterator`.
 */
function loadUnpdf(): Promise<typeof import("unpdf")> {
  unpdfReady ??= (async () => {
    const mod = await import("unpdf");
    if (typeof (globalThis as { Iterator?: unknown }).Iterator === "undefined") {
      await mod.definePDFJSModule(() => import("pdfjs-dist/legacy/build/pdf.mjs"));
    }
    return mod;
  })();
  return unpdfReady;
}

export async function extractPdf(url: string, label?: string): Promise<PdfExtract | undefined> {
  const res = await fetchWithTimeout(url, { timeoutMs: 12_000 });
  if (!res.ok) return undefined;
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_BYTES) return undefined;
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return undefined;
  const { extractText, getDocumentProxy } = await loadUnpdf();
  const pdf = await getDocumentProxy(buf);
  const { text } = await extractText(pdf, { mergePages: true });
  const merged = Array.isArray(text) ? text.join("\n") : text;
  const fileName = label?.trim() || decodeURIComponent(url.split("/").pop() ?? "document.pdf");
  const kind = classifyPdf(fileName, merged);
  return { fileName, url, kind, textExcerpt: merged.slice(0, 4000), structuredItems: structureLines(merged, kind) };
}
