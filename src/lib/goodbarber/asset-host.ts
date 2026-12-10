/**
 * Hébergement HTTPS public des assets (docs/04 §4) — CRITIQUE pour MCP v2 :
 * myapp_change / content_add refusent localhost et base64 (règle impérative n°4).
 *
 * Ordre : 1) image distante déjà HTTPS publique (vérifiée) → réutilisée telle quelle ;
 *         2) asset généré → Cloudinary (upload non signé) si configuré ;
 *         3) sinon → /api/assets/[id] si NEXT_PUBLIC_APP_URL est une URL HTTPS publique (tunnel/déploiement).
 */
import { fetchWithTimeout, isPublicHttps } from "@/lib/http";
import { saveAsset } from "@/lib/storage/runs";

export async function verifyRemoteImage(url?: string): Promise<boolean> {
  if (!url || !isPublicHttps(url)) return false;
  try {
    let res = await fetchWithTimeout(url, { method: "HEAD", timeoutMs: 5000 });
    if (res.status === 405 || res.status === 403) res = await fetchWithTimeout(url, { timeoutMs: 6000, headers: { range: "bytes=0-1023" } });
    const ct = res.headers.get("content-type") ?? "";
    return res.ok && ct.startsWith("image/");
  } catch {
    return false;
  }
}

async function uploadCloudinary(content: string | Buffer, mime: string): Promise<string | undefined> {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const preset = process.env.CLOUDINARY_UPLOAD_PRESET;
  if (!cloud || !preset) return undefined;
  const b64 = Buffer.isBuffer(content) ? content.toString("base64") : Buffer.from(content).toString("base64");
  const form = new FormData();
  form.set("file", `data:${mime};base64,${b64}`);
  form.set("upload_preset", preset);
  const res = await fetchWithTimeout(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form, timeoutMs: 15_000 });
  if (!res.ok) return undefined;
  const data = (await res.json()) as { secure_url?: string };
  // Les SVG sont rastérisés en PNG par Cloudinary via le changement d'extension.
  return data.secure_url?.replace(/\.svg$/, ".png");
}

export function publicAppUrl(): string | undefined {
  const base = process.env.NEXT_PUBLIC_APP_URL;
  return base && isPublicHttps(base) ? base.replace(/\/$/, "") : undefined;
}

export interface HostedAsset {
  localUrl: string; // toujours disponible pour l'aperçu dans notre UI
  publicUrl?: string; // HTTPS public utilisable par GoodBarber MCP
  host: "cloudinary" | "tunnel" | "none";
}

export async function hostGeneratedAsset(content: string, ext: "svg"): Promise<HostedAsset> {
  const file = await saveAsset(content, ext);
  const localUrl = `/api/assets/${file}`;
  try {
    const cdn = await uploadCloudinary(content, "image/svg+xml");
    if (cdn) return { localUrl, publicUrl: cdn, host: "cloudinary" };
  } catch {
    /* repli */
  }
  const pub = publicAppUrl();
  if (pub) return { localUrl, publicUrl: `${pub}${localUrl}`, host: "tunnel" };
  return { localUrl, host: "none" };
}
