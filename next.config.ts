import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Les collecteurs OSINT et le client MCP tournent côté serveur Node uniquement.
  serverExternalPackages: ["unpdf", "pdfjs-dist"],
  images: { unoptimized: true },
};

export default nextConfig;
