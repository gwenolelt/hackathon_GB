# 05 — Plan d'Exécution par Jalons & Stratégie de Tests

> **Principe Hackathon** : Toujours construire en **tranches verticales fonctionnelles** (jamais un backend parfait sans UI, ni une UI magnifique sans connexion MCP réelle). À la fin du Jalon M3, une app GoodBarber **réelle** est déjà créée de bout en bout !

---

## 1. Feuille de route par Jalons (M0 → M5)

### Jalon M0 — Initialisation & Preuve de Vie MCP v2 *(Priorité absolue en tout premier !)*
**Objectif** : Valider immédiatement le risque technique n°1 : l'auth OAuth 2.1 + PKCE et un vrai appel à `https://mcp.goodbarber.dev/v2/mcp`.
- Initialiser le projet Next.js TypeScript + Tailwind + Zod + `@modelcontextprotocol/sdk`.
- Implémenter les schémas de base (`src/schemas/*`) et `.env.example`.
- Implémenter `src/lib/goodbarber/oauth.ts` (Dynamic Client Registration + PKCE + callback + refresh token) et `src/lib/goodbarber/mcp-client.ts`.
- **Critère de sortie (DoD M0)** :
  - Un bouton « Connecter GoodBarber » complète le flux OAuth dans le navigateur,
  - Un appel réel `myapp_get_app` (sans `app`) et `myapp_propose` retourne une réponse JSON valide du serveur MCP v2.

### Jalon M1 — Étapes 1 & 2 : Profils & Auto-complétion Publique (SIRENE + Geo + Service Public)
**Objectif** : Identification ultra-rapide et sans ambiguïté de n'importe quelle entreprise, association ou organisme public (+ échappatoire saisie libre).
- Implémenter `src/lib/public-db/sirene.ts`, `geo.ts`, `service-public.ts`, `naf-labels.ts`.
- Exposer `/api/entities/search` avec debounce, cache 5 min et format désambiguïsé.
- Construire `EntityTypeSelector.tsx` (3 boutons principaux + lien saisie libre) et `EntityAutocomplete.tsx` (résultats avec ville, CP, activité NAF, SIREN/RNA, statut, nb établissements, labels officiels + tiroir optionnel « ajouter liens / description / PDF »).
- **Critère de sortie (DoD M1)** :
  - Taper `GoodBarber` (Entreprise), `Croix-Rouge` (Association) et `Ajaccio` (Organisme public) renvoie des suggestions propres et désambiguïsées en < 400 ms,
  - Pour une commune, la sélection enrichit automatiquement avec l'URL officielle, téléphone, email, horaires (`service-public.fr`) et population (`geo.api.gouv.fr`).

### Jalon M2 — Étape 3 : Robot OSINT 5 Cercles + Streaming SSE « Glass-Box »
**Objectif** : Collecter le maximum de données fiables quel que soit le degré de présence en ligne (Niveaux 0 à 3).
- Implémenter l'orchestrateur parallèle (`orchestrator.ts`) avec timeouts stricts et streaming SSE `/api/discover`.
- Implémenter dans l'ordre :
  1. Consolidation officielle (multi-établissements, labels, Service Public),
  2. Découverte web (`web-search.ts`) + Crawl intelligent (`web-crawler.ts` : HTML, `Schema.org`/JSON-LD, OG, `manifest.json`, détection flux vivants WP/RSS/Shopify/ICS/YouTube),
  3. Contexte local gratuit (`local-context.ts` : OSM Overpass + OpenAgenda + Wikipédia/Wikidata),
  4. **Brand DNA** (`vision-brand.ts` screenshot + VLM, `wcag-palette.ts` auto-correction OKLCH/WCAG, `asset-curator.ts` + *No-Brand Rescue* monogramme),
  5. *(P1)* `pdf-extractor.ts` (extraction menus/tarifs/programmes PDF) + *Voice of Customer Mining* (avis/FAQ).
- Construire `GlassBoxTimeline.tsx` (journal temps réel des sources découvertes + preuves).
- **Critère de sortie (DoD M2)** :
  - Produit un `DiscoveryEvidence` valide (Zod) en < 40 s sur les 4 entités de référence, y compris une entité **sans site web** (Niveau 0/1).

### Jalon M3 — Étapes 4 & 5 (Socle P0) : Synthèse `AppBlueprint` + Création Réelle dans GoodBarber
**Objectif** : Boucler le flux complet de bout en bout (de la recherche jusqu'au QR Code d'une vraie app GoodBarber personnalisée).
- Implémenter `blueprint-generator.ts` (profils métier déclaratifs, mutation *Web-to-Mobile*, *Tone of Voice*, provenance sur chaque item).
- Implémenter `personalization-score.ts` (score /100 + *Smart Gap Prompts*).
- Implémenter `src/lib/goodbarber/compiler.ts` :
  - `myapp_propose` → `myapp_create` → `myapp_get_app` → `myapp_change` (couleurs WCAG, polices, logo/images HTTPS, textes) → `myapp_add` (pages typées, blocs Home, catégories) → `content_get` + `content_add` (Articles, Map, Events, Photos, Pages) / `catalog_add` (Produits + variantes) → `myapp_get_preview`.
- Construire `BlueprintStudio.tsx` (version cœur) et `ProvisioningView.tsx` (progression MCP SSE + lien preview + **QR Code**).
- **Critère de sortie (DoD M3)** :
  - **Démo bout-en-bout fonctionnelle** : on sélectionne une entité réelle, le robot enquête, on clique « Créer dans GoodBarber », et on peut ouvrir la vraie app GoodBarber générée sur son téléphone via QR Code.

### Jalon M4 — Différenciateurs « Waouh » (P1) : UX Polish, Co-pilote & *Shadow Personas*
**Objectif** : Transformer un bon prototype en projet gagnant.
- Implémenter `shadow-ux-audit.ts` (simulation 3 personas ≤ 2 taps + auto-réorganisation Home).
- Implémenter `copilot.ts` + `/api/blueprint/refine` (modification du Blueprint en langage naturel + résolution en 1 clic des *Smart Gap Prompts* avant déploiement).
- Mettre en scène dans `BlueprintStudio.tsx` : comparatif palette brute vs **palette auto-corrigée WCAG** (ratios affichés), badges de provenance (*Officiel / Site / PDF / Avis / Open Data / IA*), flux vivants détectés, et pack rétention (Push + Geofencing).
- **Critère de sortie (DoD M4)** :
  - L'utilisateur peut corriger un manque (Gap Prompt) ou demander un ajustement au co-pilote et voir le Blueprint + le Score de Personnalisation monter en direct avant l'injection MCP.

### Jalon M5 — Le « Mic Drop » (P2) : Custom Code Studio & Mode Delta *(si temps restant)*
**Objectif** : Impressionner les ingénieurs de GoodBarber sur leur propre terrain avancé.
- Implémenter `studio-generator.ts` : générer 1 micro-outil métier pertinent (ex. simulateur de tri pour une mairie, calculateur de portions/devis pour un traiteur/resto, guide pratique interactif) → `myapp_add` (section Custom Code) → `studio_open_page` → `studio_edit_file` (`index.html`, `style.css`, `app.js`, `manifest.json`) → `studio_run_checks` → `studio_save`.
- Implémenter le **Mode Delta** (re-scan / ajout d'une nouvelle source sur un `runId` existant pour enrichir une app déjà créée sans tout écraser).

---

## 2. Matrice de Tests (4 Entités Benchmark obligatoires)

Valider le système sur **4 profils contrastés** couvrant tous les degrés de présence en ligne :

| # | Profil | Type de cible testée | Degré de présence en ligne | Ce qu'on vérifie absolument |
| :--- | :--- | :--- | :--- | :--- |
| **T1** | **Entreprise (faible présence)** | Petit artisan / commerce local sans site web propre (fiche SIRENE + Google/annuaire uniquement) | **Niveau 0 / 1** | Auto-complétion SIRENE OK, aucune erreur 404 bloquante, *No-Brand Rescue* actif (palette WCAG + monogramme HTTPS), *Smart Gap Prompts* pertinents, app GoodBarber propre créée. |
| **T2** | **Entreprise (présence riche)** | Restaurant avec menu PDF OU commerce/boutique locale (ou GoodBarber / marque corse) | **Niveau 2 / 3** | Extraction PDF ou catalogue, analyse Vision + WCAG, *Voice of Customer* (FAQ + Hero), rubriques typées (Map + Catalogue/Menu + Formulaire métier), app GoodBarber ultra-fidèle. |
| **T3** | **Association** | Association loi 1901 / club sportif ou culturel | **Niveau 1 / 2** | Recherche par `est_association=true` + affichage n° RNA, agenda/événements (site ou OpenAgenda), rubrique adhésion/bénévolat & galerie. |
| **T4** | **Organisme public** | Commune / Mairie française (ex. Ajaccio, Bonifacio ou petite commune rurale) | **Niveau 1 à 3** | Double lookup Collectivité + Geo API + Annuaire Service Public (horaires, téléphone, URL officielle, élus), POI locaux OpenStreetMap, agenda local OpenAgenda. |

### Tests unitaires minimaux à maintenir verts (`npm test`)
1. `wcag-palette.test.ts` : vérifie que toute couleur brute illisible (ex. jaune vif `#FFFF00` sur blanc) est auto-corrigée avec ratio ≥ 4.5:1 tout en conservant l'harmonie de teinte.
2. `sirene-normalizer.test.ts` : vérifie la normalisation SIRENE / Geo / Service Public et le formatage désambiguïsé sur fixtures réelles.
3. `compiler-mapping.test.ts` : vérifie en mode `dryRun` qu'un `AppBlueprint` génère une séquence d'appels MCP conforme aux règles (`myapp_change` ≤ 20 ops, images seules dans leur appel, lecture préalable des IDs).

---

## 3. Checklist Démo Live (5 minutes pour convaincre le jury)

1. **Pré-check T-15 min** :
   - Session OAuth GoodBarber MCP active et rafraîchie,
   - Clés API (LLM + Search + hébergement assets HTTPS) vérifiées,
   - 1 exemple déjà généré en secours (onglet ouvert) au cas où le Wi-Fi de la salle coupe.
2. **Déroulé du pitch recommandé** :
   - *0:00 – 0:45* : **Le problème & le positionnement** — « Nous ne recréons pas GoodBarber, nous nous greffons à son moteur via MCP v2 pour tuer la page blanche, quel que soit le degré de présence en ligne. »
   - *0:45 – 2:30* : **Démo live sur un choix du jury** — Sélection du profil (Entreprise / Asso / Organisme public) → auto-complétion publique désambiguïsée → Robot OSINT en *Glass-Box* temps réel → Atelier Blueprint (montrer Score, Avant/Après WCAG, Traçabilité des sources, Audit *Shadow Personas*).
   - *2:30 – 4:00* : **Provisioning réel via MCP v2** — Montrer les appels réels (`myapp_propose` → `myapp_create` → `myapp_change` → `content_add` → *Studio Custom Code*) et afficher le **QR Code** vers la vraie preview GoodBarber.
   - *4:00 – 5:00* : **Le jury teste l'app sur son propre smartphone** pendant qu'on résume la réutilisabilité (profils déclaratifs, 4 niveaux de présence en ligne, Mode Delta).
