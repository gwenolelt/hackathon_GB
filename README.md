# Éclaireur pour GoodBarber — V1

Cerveau amont + injecteur qui se greffe à GoodBarber via son **serveur MCP public v2** :
identification d'une structure dans les bases publiques → robot OSINT 5 cercles (Glass-Box) → dossier d'hyper-personnalisation
sourcé et accessible (`AppBlueprint`) → **création réelle** de l'app dans GoodBarber (OAuth 2.1 + PKCE).

Spécifications : [`AGENTS.md`](AGENTS.md) puis [`docs/`](docs/) (00 → 06).

## Démarrer

Node **≥ 20.18** (≥ 22 recommandé).

```powershell
npm install
```

```powershell
npm run dev
```

Puis ouvrir http://localhost:3000.

Facultatif — copier `.env.example` en `.env.local` :

| Variable | Effet |
|---|---|
| `ANTHROPIC_API_KEY` (ou `ant auth login`) | Rédaction assistée par Claude (accroche, intros, FAQ), toujours avec sources citées. Sans clé : synthèse déterministe. |
| `TAVILY_API_KEY` / `SERPER_API_KEY` / `BRAVE_API_KEY` | Recherche web (site officiel, réseaux). Sans clé : Wikidata + domaines vérifiés + fiche OpenStreetMap. |
| `NEXT_PUBLIC_APP_URL` (URL HTTPS publique, ex. tunnel) | Callback OAuth hors localhost + hébergement public des monogrammes générés. |
| `CLOUDINARY_CLOUD_NAME` + `CLOUDINARY_UPLOAD_PRESET` | Hébergement HTTPS des images générées (alternative au tunnel). |
| `OAUTH_TOKEN_ENCRYPTION_KEY` | Clé AES-256 (64 hex) des sessions OAuth ; générée dans `.data/` si absente. |

## Vérifier

```powershell
npm run typecheck
```

```powershell
npm run lint
```

```powershell
npm test
```

## Architecture (3 couches strictes)

- `src/lib/public-db/` — auto-complétion SIRENE / RNA / API Géo / Service-Public.
- `src/lib/discovery/` — robot OSINT : web, crawl + JSON-LD + flux vivants + PDF, OSM, OpenAgenda, Wikipédia/Wikidata, Brand DNA, palette WCAG (OKLCH).
- `src/lib/synthesis/` — 18 profils métier, Blueprint, score, Smart Gap Prompts, audit *Shadow Personas*, co-pilote.
- `src/lib/goodbarber/` — OAuth 2.1 + PKCE (DCR), client MCP, compilateur `AppBlueprint → MCP` (lecture avant écriture, ≤ 20 changements, images HTTPS publiques, 1 auto-réparation, rapport).
- `src/app/api/` — routes (SSE pour l'enquête et la création), `src/components/` — UI (voir `docs/06_DESIGN_SYSTEM_OUTIL.md`).
- Données locales : `.data/` (runs, sessions chiffrées, assets générés).
