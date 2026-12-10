# AGENTS.md — Harnais de Codage (Hackathon GoodBarber 2026)

> **Rôle de ce fichier** : Point d'entrée unique pour tout agent IA de codage travaillant sur ce dépôt. Lis ce fichier en entier avant toute création de code ou décision d'architecture.

---

## 1. Mission du projet

Construire un **système réutilisable d'enquête, d'hyper-personnalisation et de provisioning** qui se **greffe à l'outil principal de création GoodBarber** via son **serveur MCP public v2 (`https://mcp.goodbarber.dev/v2/mcp`)**.

**Positionnement fondamental (NE PAS SE TROMPER) :**
- Nous ne construisons **PAS** un éditeur d'application concurrent ni un clone simplifié de GoodBarber.
- Nous construisons le **cerveau amont + l'injecteur** qui :
  1. Identifie sans ambiguïté une **entreprise**, une **association**, un **organisme public** (ou une entité libre) via des bases publiques françaises (auto-complétion enrichie),
  2. Déploie un **robot d'exploration multi-sources (OSINT)** capable de s'adapter à **tous les degrés de présence en ligne** (d'une simple fiche Google/SIRENE jusqu'à un écosystème complet site + réseaux + boutique + agenda + PDF),
  3. Synthétise un **dossier d'hyper-personnalisation (`AppBlueprint`)** sourcé, accessible (WCAG), pensé *mobile-first* et audité par simulation UX,
  4. **Crée et personnalise effectivement l'application dans GoodBarber** via le serveur MCP officiel v2 (thème/look, couleurs, polices, logo, images, structure, pages, blocs Home, contenus typés CMS/Map/Calendrier/Boutique, et jusqu'à une section Custom Code via Studio).

---

## 2. Ordre de lecture obligatoire des spécifications

Avant d'implémenter un module, consulte les fichiers correspondants dans `docs/` :

1. [`docs/00_VISION_ET_INNOVATIONS.md`](docs/00_VISION_ET_INNOVATIONS.md) — Enjeux GoodBarber, différenciateurs gagnants (P0/P1/P2) et niveaux de maturité digitale.
2. [`docs/01_SPEC_FONCTIONNELLE.md`](docs/01_SPEC_FONCTIONNELLE.md) — Parcours utilisateur complet (5 étapes), UX *Glass-Box*, score de personnalisation et *Smart Gap Prompts*.
3. [`docs/02_SOURCES_ET_ROBOT_OSINT.md`](docs/02_SOURCES_ET_ROBOT_OSINT.md) — APIs publiques vérifiées pour l'auto-complétion + architecture du robot d'exploration 5 cercles + extraction PDF/Vision/WCAG.
4. [`docs/03_GOODBARBER_MCP_INTEGRATION.md`](docs/03_GOODBARBER_MCP_INTEGRATION.md) — Contrat technique vérifié du serveur MCP v2 (`mcp.goodbarber.dev/v2/mcp`), OAuth 2.1 + PKCE, catalogue des 34 outils et règles impératives.
5. [`docs/04_ARCHITECTURE_ET_SCHEMAS.md`](docs/04_ARCHITECTURE_ET_SCHEMAS.md) — Stack, arborescence cible, schémas de données canoniques (Zod/TypeScript), streaming SSE et hébergement public d'assets.
6. [`docs/05_PLAN_EXECUTION_ET_TESTS.md`](docs/05_PLAN_EXECUTION_ET_TESTS.md) — Jalons M0 → M5, matrice de tests sur 4 entités réelles et checklist démo live.

---

## 3. Règles d'or d'ingénierie (Invariants non négociables)

1. **Zero-URL First & Résilience universelle** : Le pipeline ne doit **jamais** planter si une entité n'a pas de site web, si un site bloque le scraping (403/timeout/JS-only), ou si un réseau social est privé. Chaque collecteur est isolé, borné par un timeout strict et dégrade gracieusement.
2. **Séparation stricte en 3 couches** :
   - `discovery/` : collecte brute et preuves sourcées (`DiscoveryEvidence`),
   - `synthesis/` : intelligence métier, design WCAG, audit UX et génération du `AppBlueprint` canonique,
   - `goodbarber/` : adaptateur/compilateur MCP v2 strictement découplé qui traduit un `AppBlueprint` en appels MCP réels.
3. **Traçabilité & Anti-Hallucination (*Provenance*)** : Toute donnée factuelle (adresse, horaires, téléphone, prix, dates, élus, labels officiels) doit porter sa `source_url`, son `source_type` et son niveau de confiance (`verified_official` | `extracted_web` | `extracted_community` | `inferred_ai`). Ne jamais inventer d'horaires, de numéros de téléphone ou d'adresses. Pour les images envoyées à GoodBarber, n'utiliser que celles du site officiel confirmé ou d'un compte social officiellement vérifié ; ne pas compléter avec Wikimedia Commons, des banques d'images ou des sites tiers non vérifiés. Si aucune image officielle n'est trouvée, laisser l'app sans photo plutôt que d'en inventer une. La rédaction éditoriale structurée (guides pratiques, FAQ, blocs riches) reste encouragée tant que sa provenance est correctement taguée (`extracted_community` ou `inferred_ai`).
4. **Règles strictes GoodBarber MCP v2 & Rendu Qualitatif** :
   - **Ne jamais deviner un ID** (`page_id`, `category_id`, `section_id`, `icon_id`, `theme_id`) : toujours lire d'abord avec `myapp_propose`, `myapp_get_app` ou `content_get`.
   - **Respecter le cycle Draft vs Compte** : `myapp_propose` + `myapp_create` créent un draft 72h ; les images, contenus (`content_add` / `catalog_add`), sources et Studio exigent une app conservée dans un compte authentifié OAuth.
   - **Images en HTTPS public uniquement** : toute image générée, recadrée ou extraite d'un PDF doit être exposée sur une URL `https://` publiquement accessible avant d'être transmise à `myapp_change` ou `content_add`.
   - **Zéro page orpheline & listes illustrées** : toute rubrique créée doit être accessible soit dans le menu principal, soit via un dossier (`folder`) du menu et les raccourcis de la Home (`navigation` + `Visual Shortcuts`/`Shortcuts`). Chaque rubrique éditoriale doit privilégier des fiches illustrées multi-blocs (`photo` + `quote` + `text` HTML) afin d'activer les gabarits visuels (`Visual Card`, `Une Story`).
   - **Une erreur d'outil MCP ne doit pas tout casser** : logger l'erreur structurée, tenter une correction guidée par le message de refus du serveur MCP, ou continuer sur les étapes suivantes en reportant le statut dans `ProvisioningReport`.
5. **UX « Glass-Box » temps réel** : Aucune étape longue (> 3s) ne doit être une boîte noire. Émettre des événements SSE granulaires à chaque source explorée, chaque signal détecté et chaque outil MCP exécuté.
6. **Code propre, typé et testable** : Validation stricte par schémas Zod aux frontières (APIs externes, réponses LLM, payloads MCP). Aucun secret en dur dans le code (`.env.local` uniquement).

---

## 4. Anti-patterns strictement interdits

- ❌ Copier-coller naïvement le menu d'un site web (« Accueil / À propos / Mentions légales / Contact ») comme rubriques d'app mobile.
- ❌ Injecter des couleurs CSS brutes sans vérification/correction de contraste WCAG AA.
- ❌ Envoyer des icônes 16×16, des logos partenaires ou des bannières cookies comme images d'illustration dans GoodBarber.
- ❌ Tout empiler dans une seule section « Articles » au lieu d'utiliser les vrais types GoodBarber (Map, Calendrier, Boutique/Catalogue, Galerie, Formulaire, À propos, Custom Code).
- ❌ Appeler le LLM sans schéma de sortie structuré (JSON Schema / Zod) et sans citation des sources.
- ❌ Mocker silencieusement la création GoodBarber lors de la démo : la création via `https://mcp.goodbarber.dev/v2/mcp` doit être **réelle** (un mode `dryRun` explicite n'est autorisé que pour les tests unitaires/CI).

---

## 5. Workflow de travail de l'agent

Pour chaque jalon de [`docs/05_PLAN_EXECUTION_ET_TESTS.md`](docs/05_PLAN_EXECUTION_ET_TESTS.md) :
1. **Lire** la section correspondante des specs avant de coder.
2. **Implémenter** par tranche verticale testable (schéma → logique → route API → UI).
3. **Vérifier** : `typecheck`, `lint`, tests unitaires sur les parseurs/calculateurs (ex. WCAG, normalisation SIRENE, mapping MCP), et test d'intégration sur au moins 1 entité réelle.
4. **Ne jamais casser les jalons précédents** : conserver des fixtures enregistrées (snapshots JSON d'APIs publiques et de blueprints) pour pouvoir rejouer les tests rapidement hors ligne.

---

## 6. Définition of Done (DoD) du projet

Le système est considéré prêt pour la démo hackathon lorsque :
- [ ] L'écran d'accueil propose la sélection du profil (**Entreprise**, **Association**, **Organisme public**, + **Autre / Saisie libre**).
- [ ] L'auto-complétion interroge les bases publiques réelles en < 400 ms et désambiguïse clairement les homonymes (nom + ville/CP + activité + SIREN/RNA + nb établissements).
- [ ] Le robot OSINT fonctionne de bout en bout sur les **4 cas de présence en ligne** (très faible, moyenne, riche, institutionnelle) avec affichage Glass-Box en temps réel.
- [ ] Le `AppBlueprint` inclut : Brand DNA + palette WCAG, Tone of Voice, structure mobile-first typée, contenus sourcés, Score de Personnalisation, Audit UX *Shadow Personas* et *Smart Gap Prompts*.
- [ ] La connexion OAuth 2.1 + PKCE au serveur MCP GoodBarber v2 fonctionne et crée **effectivement** une app personnalisée dans GoodBarber avec preview réelle (`myapp_get_preview`) et QR Code testable sur smartphone.
