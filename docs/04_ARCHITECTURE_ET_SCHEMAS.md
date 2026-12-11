# 04 — Architecture Technique & Schémas de Données Canoniques

## 1. Stack recommandée (optimisée vitesse hackathon + fiabilité)

**Recommandation par défaut : Monorepo TypeScript Full-Stack (`Next.js App Router`)**
- **Pourquoi ?**
  - Partage natif des schémas **Zod** entre le frontend, les collecteurs OSINT, le synthétiseur LLM et le compilateur MCP (zéro désynchronisation de types).
  - Support de première classe du SDK officiel **`@modelcontextprotocol/sdk`** (client Streamable HTTP + helpers OAuth).
  - Routes API avec **Server-Sent Events (`ReadableStream`)** triviales pour l'UX *Glass-Box*.
  - Accès direct à `cheerio` (HTML/JSON-LD), `playwright` (screenshots Vision & sites SPA), `pdf-parse` / `unpdf` (PDF), `culori` (calculs OKLCH & contrastes WCAG 2.1), `qrcode` (QR Code final).
- **Modèles IA (agnostiques via Vercel AI SDK `ai` ou SDK officiel)** :
  - Synthèse structurée (`generateObject` / Structured Outputs) + analyse Vision (VLM) : Gemini 2.5 Pro/Flash ou Claude Sonnet / GPT-4o selon les clés disponibles dans `.env.local`.
- **Persistance légère** :
  - SQLite (`better-sqlite3` ou fichier JSON par session dans `.data/runs/<runId>.json`) pour sauvegarder les `DiscoveryEvidence`, `AppBlueprint`, tokens OAuth chiffrés et permettre le **Mode Delta / Re-sync** sans base complexe à administrer.

---

## 2. Arborescence cible du dépôt

```text
d:\Hackaton_Goodbarber_2026/
├── AGENTS.md                           # Harnais racine pour l'agent de codage
├── docs/                               # Spécifications (00 à 05)
├── .env.example                        # Variables d'environnement documentées
├── package.json
├── src/
│   ├── app/
│   │   ├── page.tsx                    # Étapes 1 à 5 (Wizard fluide + Glass-Box)
│   │   └── api/
│   │       ├── entities/search/route.ts       # Auto-complétion publique (SIRENE + Geo)
│   │       ├── discover/route.ts              # SSE : lance le robot OSINT + synthèse
│   │       ├── blueprint/refine/route.ts      # Co-pilote conversationnel + Smart Gap updates
│   │       ├── goodbarber/
│   │       │   ├── oauth/start/route.ts       # OAuth 2.1 PKCE + Dynamic Registration
│   │       │   ├── oauth/callback/route.ts    # Échange token + stockage chiffré
│   │       │   ├── oauth/status/route.ts      # État de connexion MCP
│   │       │   └── provision/route.ts         # SSE : exécution du Compilateur MCP v2
│   │       └── assets/[id]/route.ts           # Proxy/serveur d'assets (si tunnel public)
│   ├── schemas/                        # Contrats Zod canoniques (source de vérité)
│   │   ├── entity.ts                   # EntityKind, EntityCandidate, OfficialRecord
│   │   ├── evidence.ts                 # Provenance, DiscoveryEvidence, LiveFeed
│   │   ├── blueprint.ts                # BrandDNA, ToneOfVoice, AppBlueprint, ShadowAudit
│   │   └── provisioning.ts             # ProvisioningEvent, ProvisioningReport
│   ├── lib/
│   │   ├── public-db/                  # Auto-complétion & Open Data officiel
│   │   │   ├── sirene.ts               # recherche-entreprises.api.gouv.fr
│   │   │   ├── geo.ts                  # geo.api.gouv.fr
│   │   │   ├── service-public.ts       # api-lannuaire.service-public.fr
│   │   │   └── naf-labels.ts           # Table codes NAF -> libellés lisibles FR
│   │   ├── discovery/                  # Robot OSINT 5 cercles
│   │   │   ├── orchestrator.ts         # Exécution parallèle + timeouts + événements SSE
│   │   │   ├── web-search.ts           # Recherche web (Tavily / Serper / Brave)
│   │   │   ├── web-crawler.ts          # Crawl ciblé + JSON-LD + OG + manifest + flux vivants
│   │   │   ├── pdf-extractor.ts        # Extraction multimodale des menus/tarifs/programmes PDF
│   │   │   ├── local-context.ts        # OSM Overpass + OpenAgenda + Wikipedia/Wikidata
│   │   │   ├── vision-brand.ts         # Screenshot Playwright + analyse VLM
│   │   │   ├── wcag-palette.ts         # Algorithme OKLCH/WCAG AA/AAA déterministe
│   │   │   └── asset-curator.ts        # Filtrage, scoring médias, No-Brand Rescue monogramme
│   │   ├── synthesis/                  # Intelligence métier & personnalisation
│   │   │   ├── profiles/               # Profils métier déclaratifs (entreprise/asso/public)
│   │   │   ├── editorial-composer.ts   # Rédaction mobile structurée multi-blocs (photo/quote/text)
│   │   │   ├── royalty-free-images.ts  # Recherche Wikimedia Commons + catalogue stock CC sectoriel
│   │   │   ├── llm.ts                  # Client multi-LLM structuré (Anthropic / Gemini / OpenAI)
│   │   │   ├── blueprint-generator.ts  # Evidence -> AppBlueprint structuré
│   │   │   ├── shadow-ux-audit.ts      # Simulation 3 personas + optimisation ≤ 2 taps
│   │   │   ├── personalization-score.ts# Calcul score /100 + Smart Gap Prompts
│   │   │   └── copilot.ts              # Modification incrémentale du Blueprint en langage naturel
│   │   ├── goodbarber/                 # Greffon MCP v2 + Public API v2
│   │   │   ├── oauth.ts                # DCR + PKCE + refresh token
│   │   │   ├── mcp-client.ts           # Wrapper @modelcontextprotocol/sdk Streamable HTTP
│   │   │   ├── public-api.ts           # Pont REST optionnel GoodBarber Commerce Public API v2
│   │   │   ├── compiler.ts             # AppBlueprint -> séquence d'appels MCP v2
│   │   │   ├── studio-generator.ts     # [P2] Générateur Custom Code Section + checks
│   │   │   └── asset-host.ts           # Upload vers HTTPS public (Cloudinary/R2/Supabase/tunnel)
│   │   └── storage/
│   │       └── runs.ts                 # Sauvegarde sessions/blueprints (support Mode Delta)
│   └── components/                     # Composants UI par étape
│       ├── EntityTypeSelector.tsx      # Étape 1 (3 cartes + saisie libre)
│       ├── EntityAutocomplete.tsx      # Étape 2 (recherche + désambiguïsation + indices)
│       ├── GlassBoxTimeline.tsx        # Étape 3 (streaming OSINT en direct)
│       ├── BlueprintStudio.tsx         # Étape 4 (Score, WCAG, Rubriques, Gap Prompts, Co-pilote)
│       └── ProvisioningView.tsx        # Étape 5 (Progression MCP, Preview live, QR Code)
└── tests/
    ├── fixtures/                       # Snapshots JSON réels (4 entités de test)
    ├── wcag-palette.test.ts
    ├── sirene-normalizer.test.ts
    └── compiler-mapping.test.ts
```

---

## 3. Schémas de Données Canoniques (Contrats stricts)

### A. `EntityCandidate` (Sortie de l'auto-complétion publique)
```ts
export type EntityKind = "enterprise" | "association" | "public_body" | "custom";

export interface EntityCandidate {
  id: string;                        // siren, rna ou code_insee
  kind: EntityKind;
  displayName: string;               // Nom principal / enseigne
  legalName?: string;
  city?: string;
  postalCode?: string;
  department?: string;
  nafCode?: string;
  nafLabel?: string;                 // Libellé lisible en français
  siren?: string;
  siret?: string;
  rna?: string;                      // Associations
  inseeCode?: string;                // Communes / Collectivités
  population?: number;               // Communes
  activeStatus: "active" | "closed" | "unknown";
  openEstablishmentsCount: number;
  address?: string;
  coordinates?: { lat: number; lng: number };
  officialLabels: string[];          // ex: ["Bio", "RGE", "Qualiopi", "EPV", "ESS"]
  officialWebsite?: string;          // ex: issu de Service Public
  rawSource: "sirene" | "geo_api" | "service_public" | "manual";
}
```

### B. `Provenance` & `DiscoveryEvidence` (Sortie du Robot OSINT)
```ts
export type ConfidenceLevel =
  | "verified_official"   // SIRENE, Service Public, Geo API
  | "extracted_web"       // Site officiel, JSON-LD, PDF, flux RSS/WP/Shopify
  | "extracted_community" // Avis publics, Wikipédia, OSM, OpenAgenda
  | "inferred_ai";        // Synthèse ou proposition IA (doit être signalée)

export interface Provenance {
  sourceType: string;     // "sirene" | "website" | "pdf" | "osm" | "openagenda" | "reviews" | "ai"
  sourceUrl?: string;
  sourceLabel: string;
  confidence: ConfidenceLevel;
  extractedAt: string;
}

export interface LiveFeed {
  kind: "wordpress" | "rss" | "shopify" | "youtube" | "podcast" | "ics";
  url: string;
  sampleCount: number;
}

export interface DiscoveryEvidence {
  runId: string;
  entity: EntityCandidate;
  onlinePresenceLevel: 0 | 1 | 2 | 3;
  userHints?: { urls?: string[]; description?: string; uploadedPdfNames?: string[] };
  officialData: {
    establishments: Array<{ name: string; address: string; lat?: number; lng?: number }>;
    electedOfficials?: Array<{ name: string; role: string }>; // Mairies
    openingHours?: string[];
    phone?: string;
    email?: string;
  };
  webData: {
    officialUrl?: string;
    socialLinks: Record<string, string>; // instagram, facebook, linkedin, youtube, x, tiktok
    pagesSummary: Array<{ url: string; title: string; role: string; textExcerpt: string }>;
    schemaOrgObjects: unknown[];
    liveFeeds: LiveFeed[];
    pdfExtracts: Array<{ fileName: string; kind: "menu" | "pricing" | "schedule" | "program" | "other"; structuredItems: unknown[] }>;
  };
  communityData: {
    rating?: number;
    reviewCount?: number;
    praisedStrengths: string[];     // Voice of Customer -> Hero
    recurringQuestions: string[];   // Voice of Customer -> FAQ
    wikipediaSummary?: string;
  };
  localContext: {
    nearbyPois: Array<{ name: string; category: string; lat: number; lng: number; address?: string }>;
    upcomingEvents: Array<{ title: string; startsAt: string; endsAt?: string; location?: string; description?: string; sourceUrl?: string }>;
  };
  visualRaw: {
    screenshotDesktopUrl?: string;
    extractedColorsHex: string[];
    detectedFonts: string[];
    aestheticRegister?: string;
    candidateAssets: Array<{ url: string; width?: number; height?: number; roleHint: string; qualityScore: number; provenance: Provenance }>;
  };
  toneOfVoice: {
    addressForm: "vous" | "tu" | "neutral";
    formality: "formal" | "warm_professional" | "casual" | "enthusiastic";
    emojiUsage: "none" | "subtle" | "expressive";
    languages: string[];
    signatureKeywords: string[];
  };
  sourcesLog: Array<{ source: string; status: "ok" | "empty" | "error"; durationMs: number; summary: string }>;
}
```

### C. `AppBlueprint` (Entrée du Compilateur GoodBarber MCP v2)
```ts
export interface AccessiblePalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  surface: string;
  textPrimary: string;
  textOnPrimary: string;
  contrastRatios: {
    textOnBackground: number;
    textOnSurface: number;
    textOnPrimary: number;
  };
  wasAutoHealed: boolean;
  rawExtractedPrimary?: string;
}

export interface AppBlueprint {
  runId: string;
  version: number;
  appName: string;
  tagline: string;
  locale: string; // "fr"
  businessCategory: string;
  goodbarberTarget: {
    appType: "content" | "ecommerce";
    recommendedStarterHint: string;
    recommendedRegister: string;
    recommendedMenuType: string;
    dropPagesHint: string[];
  };
  brandDna: {
    palette: AccessiblePalette;
    fontHeading: string;
    fontBody: string;
    logoUrl?: string;       // URL HTTPS publique vérifiée
    iconUrl?: string;
    heroImageUrl?: string;
    isNoBrandRescue: boolean;
  };
  toneOfVoice: DiscoveryEvidence["toneOfVoice"];
  homeBlocks: Array<{
    order: number;
    kind: "hero" | "links_shortcuts" | "content_carousel" | "map_preview" | "events_preview" | "shop_featured";
    title: string;
    subtitle?: string;
    targetSectionKey?: string;
  }>;
  sections: Array<{
    key: string;
    title: string;
    goodbarberType: "article" | "map" | "event" | "photo" | "video" | "shop" | "about" | "form" | "custom_code";
    inMainMenu: boolean;
    iconHint: string;
    rationale: string; // Pourquoi cette section pour ce public mobile
    categories?: string[];
    items: Array<{
      title: string;
      summary?: string;
      bodyMarkdown?: string;
      imageUrl?: string;
      pinned?: boolean;
      blocks?: Array<{
        kind: "text" | "photo" | "quote" | "embed";
        text?: string;
        image?: string;
        caption?: string;
        altText?: string;
        isThumbnail?: boolean;
        embed?: string;
      }>;
      metadata?: Record<string, unknown>; // lat/lng/phone pour map, startsAt pour event, price pour shop, fields pour form
      provenance: Provenance;
    }>;
  }>;
  customCodeIdea?: {
    enabled: boolean;
    title: string;
    purpose: string;
    html?: string;
    css?: string;
    js?: string;
  };
  retentionPack: {
    suggestedPushes: Array<{ title: string; message: string; timingHint: string }>;
    geofenceZone?: { lat: number; lng: number; radiusMeters: number; welcomeMessage: string };
  };
  shadowUxAudit: {
    personas: Array<{ name: string; goal: string; tapsRequired: number; passed: boolean; adjustmentMade?: string }>;
  };
  personalizationScore: {
    total: number; // 0..100
    breakdown: { official: number; brandVisual: number; mobileStructure: number; realContent: number; localAndLive: number };
    gapPrompts: Array<{ id: string; label: string; impactPoints: number; fieldType: "text" | "url" | "image" | "hours" }>;
  };
}
```

---

## 4. Stratégie d'hébergement public HTTPS des assets (CRITIQUE pour MCP v2)

Rappel : `myapp_change` et `content_add` refusent les images locales (`localhost`) ou base64.
Ordre de priorité à implémenter dans `src/lib/goodbarber/asset-host.ts` :
1. **Image distante déjà propre et HTTPS publique** : vérifier via requête `HEAD` (status 200, `content-type: image/*`, pas de blocage hotlink) → réutiliser directement son URL.
2. **Asset généré/recadré (monogramme *No-Brand Rescue*, image extraite d'un PDF, screenshot nettoyé)** : uploader vers un stockage public HTTPS configurable par `.env` (**Cloudinary unsigned/signed preset**, **Cloudflare R2**, **Supabase Storage**, ou à défaut **URL publique via tunnel `cloudflared` / `ngrok`** pointant vers `/api/assets/[id]`).

---

## 5. Variables d'environnement (`.env.example`)

```bash
# App base URL (utiliser l'URL publique tunnel/déployée pour le callback OAuth si hors localhost)
NEXT_PUBLIC_APP_URL=http://localhost:3000

# --- LLM (optionnel : le premier fournisseur configuré est utilisé, sinon synthèse déterministe) ---
ANTHROPIC_API_KEY=
ANTHROPIC_MODEL=claude-sonnet-4-5
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini

# --- GoodBarber MCP v2 & Public API v2 (optionnelle pour apps eCommerce) ---
GOODBARBER_MCP_URL=https://mcp.goodbarber.dev/v2/mcp
GOODBARBER_PUBLIC_API_KEY=

# Recherche Web OSINT : DuckDuckGo est intégré sans clé ; fournisseurs configurés prioritaires
TAVILY_API_KEY=
# options supplémentaires : SERPER_API_KEY= / BRAVE_SEARCH_API_KEY=

# Optionnel : Google Places pour avis/horaires enrichis
GOOGLE_PLACES_API_KEY=

# Optionnel : hébergement HTTPS public pour assets générés (monogrammes / PDF)
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# GoodBarber MCP v2
GOODBARBER_MCP_URL=https://mcp.goodbarber.dev/v2/mcp
OAUTH_TOKEN_ENCRYPTION_KEY= # 32 bytes hex pour chiffrer les tokens en local
```
