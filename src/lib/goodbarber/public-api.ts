/**
 * Pont optionnel vers GoodBarber Commerce Public API v2 (https://commerce.goodbarber.dev/publicapi/v2/).
 * Complète le serveur MCP v2 pour les apps eCommerce lorsque GOODBARBER_PUBLIC_API_KEY est configurée
 * (ex. création d'un code promo de bienvenue automatisé).
 */
import { fetchWithTimeout } from "@/lib/http";

const COMMERCE_API_BASE = "https://commerce.goodbarber.dev/publicapi/v2/general";

export function isPublicApiConfigured(): boolean {
  return Boolean(process.env.GOODBARBER_PUBLIC_API_KEY?.trim());
}

export async function createWelcomePromoCode(opts: {
  appId: string;
  code?: string;
  discountPercent?: number;
  apiKey?: string;
}): Promise<{ ok: boolean; code?: string; detail: string }> {
  const token = (opts.apiKey ?? process.env.GOODBARBER_PUBLIC_API_KEY ?? "").trim();
  if (!token) return { ok: false, detail: "GOODBARBER_PUBLIC_API_KEY non configurée" };
  const code = (opts.code ?? "BIENVENUE10").toUpperCase();
  const discount = opts.discountPercent ?? 10;
  const now = new Date();
  const end = new Date(now.getTime() + 30 * 86_400_000);
  const fmt = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");

  try {
    const res = await fetchWithTimeout(`${COMMERCE_API_BASE}/marketing/${encodeURIComponent(opts.appId)}/promocode/amount/`, {
      method: "POST",
      timeoutMs: 10_000,
      headers: {
        token,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        code,
        discount_type: "PERCENTAGE",
        discount_value: String(discount),
        start_date: fmt(now),
        end_date: fmt(end),
        minimum_amount: "0",
        status: "ACTIVE",
      }),
    });
    if (!res.ok) {
      const txt = (await res.text()).slice(0, 200);
      return { ok: false, detail: `Public API v2 HTTP ${res.status} : ${txt}` };
    }
    return { ok: true, code, detail: `Code promo ${code} (-${discount}%) créé via Public API v2` };
  } catch (err) {
    return { ok: false, detail: `Public API v2 indisponible : ${(err as Error).message}` };
  }
}
