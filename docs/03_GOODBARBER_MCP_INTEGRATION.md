# 03 — Intégration Technique du Serveur MCP GoodBarber v2

> **Source de vérité vérifiée en direct** sur `https://mcp.goodbarber.dev/.well-known/mcp/server-card.json` et `https://mcp.goodbarber.dev/v2/.well-known/oauth-authorization-server` (`GoodBarber Public MCP v2.0.0`).

---

## 1. Connexion & Authentification (OAuth 2.1 + PKCE)

### Endpoints vérifiés
- **Serveur MCP (Streamable HTTP)** : `https://mcp.goodbarber.dev/v2/mcp`
- **Server Card (découverte outils)** : `https://mcp.goodbarber.dev/.well-known/mcp/server-card.json`
- **Protected Resource Metadata** : `https://mcp.goodbarber.dev/.well-known/oauth-protected-resource/v2/mcp`
- **OAuth 2.1 Authorization Server Metadata** : `https://mcp.goodbarber.dev/v2/.well-known/oauth-authorization-server`
  - `issuer` : `https://mcp.goodbarber.dev/v2`
  - `registration_endpoint` : `https://mcp.goodbarber.dev/v2/register` *(Dynamic Client Registration supporté, `token_endpoint_auth_method: "none"`)*
  - `authorization_endpoint` : `https://mcp.goodbarber.dev/v2/authorize`
  - `token_endpoint` : `https://mcp.goodbarber.dev/v2/token`
  - `revocation_endpoint` : `https://mcp.goodbarber.dev/v2/revoke`
  - `code_challenge_methods_supported` : `["S256"]`
  - `grant_types_supported` : `["authorization_code", "refresh_token"]`
  - `scopes_supported` : `["myapp:read", "myapp:write"]`

### Implémentation du flux OAuth dans notre backend
Utiliser le SDK officiel **`@modelcontextprotocol/sdk`** (transport `StreamableHTTPClientTransport`) :
1. **Enregistrement dynamique du client** (`POST /v2/register`) avec notre `redirect_uri` (ex. `http://localhost:3000/api/goodbarber/oauth/callback`), `grant_types: ["authorization_code", "refresh_token"]`, `response_types: ["code"]`, `token_endpoint_auth_method: "none"`. Persister le `client_id` obtenu.
2. **Démarrage connexion utilisateur** : générer un `code_verifier` + `code_challenge` (`S256`) + `state`, stocker en session serveur, rediriger le navigateur vers `https://mcp.goodbarber.dev/v2/authorize?response_type=code&client_id=...&redirect_uri=...&scope=myapp:read%20myapp:write&code_challenge=...&code_challenge_method=S256&state=...`.
3. **Callback** : échanger le `code` + `code_verifier` sur `POST /v2/token`, stocker `access_token` et `refresh_token` chiffrés côté serveur (jamais exposés au navigateur).
4. **Appels MCP** : envoyer `Authorization: Bearer <access_token>` sur `https://mcp.goodbarber.dev/v2/mcp` en **Streamable HTTP** via le client MCP SDK. Gérer automatiquement le rafraîchissement (`refresh_token`) sur 401.

---

### Constaté en réel (10/12/2026) : la connexion OAuth est liée à UNE app existante & Règles App Builder vérifiées

- La page de consentement GoodBarber (`www.goodbarber.com/auth/oauth/authorize`) fait se connecter l'utilisateur **puis choisir l'app à connecter** (ou coller une clé API My App). Le jeton obtenu couvre cette seule app.
- Avec ce jeton, `tools/list` expose **22 outils** (instantané : `tests/fixtures/goodbarber-mcp-tools-existing-app.json`) : **ni `myapp_propose`, ni `myapp_create`, ni `catalog_add`**. Les outils `content_*` et `studio_*` **n'acceptent pas de paramètre `app`** (`additionalProperties: false`).
- `myapp_get_app` sans `app` liste l'app couverte ; `structuredContent` n'est qu'un résumé, les données complètes sont dans le champ `text` (JSON).
- Le compilateur lit donc les outils disponibles avant de compiler et bascule en **mode « app existante »** : renommage de l'app, pages de démo du starter masquées (`articles`, `videos`, `podcasts`, `photo_galleries`, `events`, `map`, `form`, `about_page`, `bookmarks`, `custom_code`, `web_page`, `contact` — réversible), bannière et logo texte personnalisés, changement du `menu_type` si supporté, puis design / structure / contenus / Studio / aperçu.
- **Raccourcis sur la Home (`home_block`)** : `shortcuts` est un type de `menu_item`, **jamais** un type de `home_block` (refus `invalid_request`). Sur la Home, une grille de raccourcis est un bloc `kind: "home_block", type: "navigation"` dont on passe ensuite le `layout` à `"Visual Shortcuts"` ou `"Shortcuts"` (valeurs lues via `myapp_get_app`) et auquel on attache des liens via `myapp_add({ kind: "block_link", in: blockId, source: pageId })`.
- **Zéro page orpheline** : les pages secondaires (`inMainMenu: false`) sont rangées dans un dossier (`type: "folder"`, ex. *« Découvrir »*) du menu et/ou liées depuis les raccourcis Home.
- **Polices composées** : une pile CSS (ex. `"Marianne, Source Sans 3"`) doit être testée police par police auprès de `myapp_get_app(..., include: ["fonts"], query)` jusqu'à trouver la première disponible au catalogue GoodBarber.
- **Upsert qualitatif des contenus lors des relances** : si une rubrique existe déjà avec des items anciens ou sans illustration, le compilateur met à niveau les items via `content_remove` + `content_add` (ou `content_change`) et purge les blocs texte vides des pages `about` / `form` avant d'injecter les nouveaux blocs riches (`photo` + `quote` + `text`).
- Les refus portent souvent `Details: {"instead": {...}}` : la requête corrigée par le serveur, rejouée telle quelle (ex. image d'un bloc de navigation → `target.element`).
- Studio : `studio_save` exige `manifest.json` avec `name` et `description` non vides, et un conteneur `gb-microapp-root` dans `index.html` ; les fichiers lus sont numérotés ligne par ligne.

### Complémentarité MCP v2 vs Public APIs REST GoodBarber
- **Classic Public API v1 (`https://classic.goodbarber.dev/publicapi/v1/`)** : ne gère que communauté, abonnements, push et statistiques — aucun endpoint de design ou de CMS.
- **Commerce Public API v2 (`https://commerce.goodbarber.dev/publicapi/v2/`)** : destinée aux apps eCommerce (catalogue, variantes, slides, paragraphes HTML, PDF produits, codes promo, commandes) avec clé `GOODBARBER_PUBLIC_API_KEY`. Dans notre architecture (`src/lib/goodbarber/public-api.ts`), MCP v2 reste le canal principal (Builder + CMS + Studio + Catalog), et Public API v2 agit en **pont REST complémentaire** pour les apps Commerce lorsqu'une clé est fournie (ex. création d'un code promo de bienvenue ou synchronisation de fiches).

## 2. Catalogue vérifié des outils MCP v2 utiles au projet (34 outils au total)

### Famille A — Création, Design & Structure (`myapp_*`)
| Outil | Rôle exact | Paramètres clés |
| :--- | :--- | :--- |
| `myapp_propose` | Recommande des *starters* (bases d'app) et *looks* (thèmes) selon la description métier, avec liens de preview. Retourne aussi les pages supprimables (`drop_pages`) et les types de menu autorisés. **Ne crée rien.** | `request`, `starter`, `register`, `name`, `answers`, `locale` |
| `myapp_create` | **Crée une vraie app native iOS/Android + PWA** à partir d'un `base` (`starter`, `theme`, `menu_type`), `name`, `drop_pages`, `locale`. Peut créer un `draft` (72h) puis rattacher le `draft` au compte authentifié. | `base`, `name`, `drop_pages`, `locale`, `draft` |
| `myapp_get_app` | Lit la liste des apps (sans `app`), ou l'état complet d'une app/draft (pages, menu, blocs Home, écrans), ou les **adresses modifiables et valeurs autorisées** d'un `target` (couleurs, polices, icônes, templates, dégradés via `include` + `query`). | `app`, `draft`, `target`, `intent`, `include`, `query` |
| `myapp_get_preview` | Retourne le lien / la vue de prévisualisation réelle de l'app (ou d'une page précise) sur smartphone/tablette. | `app`, `draft`, `base`, `page`, `device`, `pending` |
| `myapp_change` | Modifie ce qui existe (1 à 20 changements par appel sur une même cible) : couleurs, polices (`Family:weight`), templates, visibilité, images (`https://` public), logo, icônes, textes, liens, ordre, type de menu, paramètres de page. | `app`, `draft`, `target`, `changes` |
| `myapp_add` | Ajoute une page, un bloc sur la Home, un élément de menu, une action de header, un lien de bloc Home, une catégorie de page, une étape de walkthrough ou une collection boutique. | `app`, `draft`, `add` |
| `myapp_remove` | Supprime une page, un bloc Home ou un item de menu. | `app`, `draft`, `target` |
| `myapp_undo` | Annule ou rétablit (`redo: true`) une modification. | `app`, `draft`, `change_id`, `redo` |

### Famille B — Contenu CMS (`content_*`)
| Outil | Rôle exact | Types supportés |
| :--- | :--- | :--- |
| `content_get` | Lit les sections (`type: "section"`, `section_type`) avec leurs **vrais `section_id` et `category_ids`**, ainsi que les items ou pages À propos / Formulaires (`type: "page"`). | `article`, `event`, `map`, `photo`, `video`, `sound`, `section`, `page` |
| `content_add` | Injecte du contenu riche typé : **articles** (blocs texte/photo/citation/embed), **événements** (`starts_at`, `ends_at`, `recurrence`, `tickets_url`), **lieux sur carte** (`address`, `latitude`, `longitude`, `phone`, `email`, `website`, `pin_icon`, `pin_color`), **galeries photos**, **vidéos**, ou blocs dans une **page À propos / Formulaire** (`type: "page"` + `content_id`). | idem |
| `content_change` / `content_remove` | Met à jour ou supprime un item ou un bloc existant (utile pour le **Mode Delta**). | idem |

### Famille C — Boutique / Catalogue eCommerce (`catalog_*`)
| Outil | Rôle exact |
| :--- | :--- |
| `catalog_get` / `catalog_add` / `catalog_change` / `catalog_remove` | Crée des produits (`title`, `summary`, `tags`, `collection_ids`, `seo_title`, `seo_description`), puis **obligatoirement leurs variantes** (`price`, `stock_quantity`, `option_values`, `sku` — *un produit n'a pas de prix tant qu'il n'a pas de variante !*), des slides photos (`image`), des paragraphes riches et même des PDF attachés (`pdf_url`, `pdf_name`). |

### Famille D — Code Studio (`studio_*`) *(P2 — Killer Feature sur-mesure)*
| Outil | Rôle exact |
| :--- | :--- |
| `studio_get` | Liste les pages éditables (`what: "editable_pages"`), lit le contexte design de l'app (`what: "app"` : palette, polices, logo), les pages (`what: "app_pages"`) ou la doc studio (`what: "doc"`). |
| `studio_open_page` | Ouvre une session d'édition (`session_id`, expire après 30 min) sur une page Custom Code (`index.html`, `style.css`, `app.js`, `manifest.json`). |
| `studio_edit_file` | Écrit ou modifie les fichiers de la section Custom Code. |
| `studio_run_checks` | Exécute les vérifications officielles GoodBarber (structure, manifest, sécurité, liens, déclarations API, syntaxe JS). |
| `studio_save` / `studio_close` | Publie la nouvelle version validée (et ferme la session) ou annule sans sauvegarder. |

### Famille E — Opérations (`push_send`, `bookings_*`, `members_*`, `sales_*`, `stats_get`)
- Utiles surtout pour la démo/enrichissement complémentaire (ex. préparer un payload de notification Push prêt à être envoyé, ne **jamais** envoyer de push réel non sollicité pendant le provisioning).

---

## 3. Séquence exacte du Compilateur GoodBarber (`GoodBarberCompiler`)

Notre adaptateur MCP exécute cette pipeline déterministe, avec émission SSE à chaque étape :

```mermaid
flowchart TD
    A["1. myapp_propose (request + nom + locale)"] --> B["2. Sélection starter + theme + menu_type + drop_pages"]
    B --> C["3. myapp_create (création app réelle)"]
    C --> D["4. myapp_get_app (lecture IDs réels, pages, polices, icônes)"]
    D --> E["5. Design System via myapp_change (couleurs WCAG, polices, logo, images HTTPS)"]
    E --> F["6. Architecture via myapp_add / myapp_remove (pages typées, catégories, blocs Home, menu)"]
    F --> G["7. Injection Contenus via content_get -> content_add (Articles, Map, Events, Photos, Pages) & catalog_add"]
    G --> H["8. [P2 Optionnel] Custom Code Section via studio_* (open -> edit -> run_checks -> save)"]
    H --> I["9. myapp_get_preview (lien preview + génération QR Code)"]
```

### Règles impératives de l'adaptateur (issues directement des descriptions MCP v2)

1. **Ne JAMAIS deviner un ID, une police ou un nom d'icône** :
   - Avant `myapp_change`, appeler `myapp_get_app` avec `target` pour récupérer les adresses exactes `(part, intent, role, item, detail)` et les valeurs autorisées.
   - Pour les polices (`include: ["fonts"]`, `query`) et icônes (`include: ["icons"]`, `query`), vérifier leur disponibilité réelle. En cas de refus, parser le message du serveur MCP (qui renvoie les icônes/valeurs proches autorisées) et réessayer une fois.
2. **Respecter les règles de regroupement de `myapp_change`** :
   - Maximum **20 changements** par appel sur une même cible (`target`).
   - Les changements suivants **doivent être envoyés seuls dans leur propre appel `myapp_change`** :
     - Changement d'image (`image` / `logo`),
     - Copie de design d'une autre page,
     - Changement de style commun ou de type de menu,
     - Changement d'icône ou d'ordre d'une page (sans `part`).
3. **Gestion du cycle Draft vs Compte authentifié** :
   - Si l'utilisateur n'est pas encore connecté à un compte GoodBarber, le mode `draft` permet de créer la base + couleurs/polices/structure de base.
   - Pour injecter **images, contenus CMS/Boutique et Studio**, l'application doit être rattachée au compte authentifié (`myapp_create` avec le `draft`, ou création directement sur session authentifiée OAuth).
   - **Stratégie recommandée pour le hackathon** : demander la connexion OAuth GoodBarber avant l'étape 5 pour exécuter tout le pipeline d'une traite sans friction.
4. **URLs d'images strictement HTTPS publiques** :
   - Toute image envoyée dans `myapp_change`, `content_add` ou `catalog_add` doit être une URL `https://` publiquement accessible (pas de `localhost`, pas de `data:image/...` base64).
   - Voir [`docs/04_ARCHITECTURE_ET_SCHEMAS.md`](04_ARCHITECTURE_ET_SCHEMAS.md) pour la stratégie d'hébergement des assets générés/recadrés.
5. **Ordres obligatoires pour le CMS et la Boutique** :
   - Avant `content_add`, toujours appeler `content_get(type: "section", section_type: ...)` pour récupérer les vrais `category_ids` / `section_id`.
   - Pour `catalog_add`, créer d'abord le `product` (récupérer `product_id`), puis créer au moins une `variant` avec `price` et `stock_quantity`, puis ajouter les `slide` (images) et paragraphes.
6. **Résilience & Journalisation** :
   - Chaque appel MCP est encapsulé dans un wrapper `safeMcpCall(tool, args)` qui enregistre : durée, succès/refus, `change_id`, aperçu de réponse, et 1 tentative d'auto-réparation si le serveur MCP indique un champ/valeur corrigibles.
   - Si un item individuel échoue (ex. une image distante renvoie 404), ne pas interrompre tout le déploiement : continuer les items suivants et remonter un avertissement propre dans le `ProvisioningReport`.
7. **Lecture de template `home_block` avec `intent: "layout"` obligatoire** :
   - Lire `{ scope: "home_block", item: id, part: "block" }` sans `intent` renvoie une réponse résumée (`summarized: true`, sans tableau `options` au-delà de ~30 adresses). Toujours passer `intent: "layout"` pour lire et modifier `Widget template` (ex. `Visual Shortcuts` / `Shortcuts`).
8. **Blocs `navigation` et liens par défaut** :
   - Tout nouveau bloc `navigation` naît avec un premier lien vide par défaut (`name: null`) et chaque `myapp_add({ kind: "block_link" })` crée un lien initialisé à `link.title = "Titre de votre lien"`. Il faut réutiliser le premier lien existant, configurer chaque sous-élément `target.element = "link:..."` (cible `link`, `images`, `icons` éventuel, `link.button = false`), et toujours écrire les `texts` (`link.title`, `link.description`) **en dernier** (modifier `link.title` renomme la référence `link:...`).
9. **En-tête (`part: "header"`) explicite** :
   - Renommer `app.name` ne modifie pas le titre affiché dans la barre supérieure : écrire explicitement `target: { scope: "app", part: "header" }` avec `intent: "texts"` (`item: "title"`). De même, `intent: "logo"` doit cibler `part: "header"` pour éviter le refus `ambiguous_target` (`login_screen` vs `header`).
10. **Respect du rate-limit d'écriture (60 écritures / 60 s)** :
    - En cas de refus `Refused (rate_limited)` avec `retry_after`, `safeMcpCall` attend `retry_after` + marge (hors `dryRun`) et retente automatiquement jusqu'à 3 fois sans comptabiliser d'échec définitif.
