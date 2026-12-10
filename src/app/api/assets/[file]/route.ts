import { readAsset } from "@/lib/storage/runs";

export const runtime = "nodejs";

/** Assets générés (monogrammes SVG…) servis publiquement — exposés via tunnel HTTPS pour GoodBarber. */
export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const { file } = await ctx.params;
  const asset = await readAsset(file);
  if (!asset) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(asset.data), { headers: { "content-type": asset.contentType, "cache-control": "public, max-age=31536000, immutable" } });
}
