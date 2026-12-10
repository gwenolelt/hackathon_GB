# 02 — Sources Publiques & Spécification du Robot OSINT

Ce document précise **exactement** comment fonctionne :
1. L'**auto-complétion publique** (APIs françaises gratuites, sans clé API, vérifiées en live),
2. Le **Robot d'exploration multi-sources** (5 cercles d'enrichissement),
3. Les moteurs d'extraction spécialisés (**PDF/Flyers**, **Vision/WCAG**, **Tone of Voice**, **Curation médias**).

---

## 1. Auto-complétion sur Bases Publiques Françaises (Vérifié en live)

### Source principale unifiée : API Recherche d'Entreprises (DINUM / Etalab — SIRENE + INPI/RNE + RNA + Collectivités)
- **URL** : `https://recherche-entreprises.api.gouv.fr/search`
- **Coût / Auth** : **100 % gratuit, sans clé API**, réponse JSON rapide (< 200 ms), CORS ouvert, limite ~7 req/s (prévoir un proxy serveur + debounce 250 ms + cache mémoire 5 min).
- **Paramètres de requête par profil utilisateur** :

| Profil sélectionné | Requête API exacte | Post-filtrage / Tri |
| :--- | :--- | :--- |
| **Entreprise** | `?q={query}&etat_administratif=A&est_association=false&est_collectivite_territoriale=false&per_page=8` | Prioriser correspondance exacte sur `nom_complet` / `siege.liste_enseignes` ; exclure administrations (`section_activite_principale === "O"` sauf si recherche explicite). |
| **Association** | `?q={query}&etat_administratif=A&est_association=true&per_page=8` | Mettre en avant `complements.identifiant_association` (n° RNA). |
| **Organisme public** | **Double appel en parallèle** :<br>1) `https://recherche-entreprises.api.gouv.fr/search?q={query}&est_collectivite_territoriale=true&per_page=6`<br>2) `https://geo.api.gouv.fr/communes?nom={query}&fields=nom,code,codesPostaux,population,centre,departement,region&limit=5`<br>*(et en complément pour les établissements publics hors communes : `recherche-entreprises.api.gouv.fr/search?q={query}&section_activite_principale=O&etat_administratif=A&per_page=5`)* | Fusionner par `code_insee` / `siren` pour obtenir à la fois la collectivité, sa population, son code INSEE et la liste des élus ! |

> **Piège vérifié à éviter** : ne pas utiliser `est_service_public=true` seul sur `recherche-entreprises.api.gouv.fr` (ce paramètre renvoie des résultats bruités contenant des associations). Utiliser **`est_collectivite_territoriale=true`** + **`section_activite_principale=O`** + **`geo.api.gouv.fr`**.

### Champs exacts à extraire pour l'auto-complétion & l'enrichissement Cercle 1
Depuis `results[]` de `recherche-entreprises.api.gouv.fr` :
- Identifiants : `siren`, `siege.siret`, `complements.identifiant_association` (RNA), `complements.collectivite_territoriale.code_insee`
- Noms : `nom_complet`, `nom_raison_sociale`, `siege.liste_enseignes`, `siege.nom_commercial`
- Activité : `activite_principale` (code NAF à convertir via table locale NAF → libellé lisible FR), `section_activite_principale`, `nature_juridique`
- Géographie : `siege.adresse`, `siege.code_postal`, `siege.libelle_commune`, `siege.departement`, `siege.latitude`, `siege.longitude`, `nombre_etablissements_ouverts`
- **Pépites « Labels officiels »** dans `complements` (à valoriser dans l'app !) :
  - `est_bio` (Agriculture Biologique), `est_rge` (Reconnu Garant de l'Environnement), `est_qualiopi` (Organisme de formation certifié), `est_patrimoine_vivant` (EPV), `est_ess` (Économie Sociale et Solidaire), `est_societe_mission`, `est_entrepreneur_spectacle`, `est_alim_confiance`, `est_organisme_formation`
- **Collectivités** : `complements.collectivite_territoriale.elus[]` (Maire, Adjoints au Maire, fonctions) + `niveau` (Commune, EPCI, Département, Région).

### Source officielle bonus pour les Organismes Publics : Annuaire Service Public (Vérifié en live)
- **URL** : `https://api-lannuaire.service-public.fr/api/explore/v2.1/catalog/datasets/api-lannuaire-administration/records`
- **Requête type** (avec le `code_insee` trouvé) :
  `?where=code_insee_commune="${codeInsee}" AND pivot LIKE "mairie"&limit=5` (ou recherche par `nom` pour les autres administrations).
- **Trésors retournés (100 % officiels, gratuits, sans clé)** :
  - `site_internet` (JSON stringifié → URL officielle garantie !),
  - `adresse_courriel`, `telephone`, `plage_ouverture` (horaires officiels structurés !), `adresse` + `latitude`/`longitude`.

---

## 2. Architecture du Robot d'Exploration OSINT (5 Cercles)

Une fois l'entité confirmée (avec éventuels liens/description ajoutés par l'utilisateur), un **Orchestrateur OSINT asynchrone** lance en parallèle des collecteurs spécialisés (chacun avec timeout 8–15 s et retry contrôlé) et émet des événements SSE en temps réel.

### Cercle 1 — Consolidation Officielle & Multi-Établissements
- Récupère la fiche complète SIRENE / Geo API / Annuaire Service Public.
- Si `nombre_etablissements_ouverts > 1`, interroge les établissements (`matching_etablissements` ou requête par SIREN) pour pré-construire une **liste de points géolocalisés** (future section Carte/Map).
- Déduit un **Profil Métier initial** (ex. `restaurant`, `retail_shop`, `hotel_tourism`, `service_artisan`, `municipality`, `association_club`, `media_creator`, `event`) à partir du code NAF + nature juridique.

### Cercle 2 — Découverte Web & Exploration Profonde
1. **Recherche d'URLs canoniques** (si non fournie par l'utilisateur ni par Service Public) :
   - Interrogation d'une API de recherche web (ex. **Tavily**, **Serper/Google Search**, **Brave Search** ou **Exa** — configurable via `.env`) avec des requêtes ciblées :
     - `"{nom}" "{ville}"` (trouver le site officiel + fiche annuaire/Google),
     - `"{nom}" "{ville}" site:instagram.com OR site:facebook.com OR site:linkedin.com OR site:youtube.com`,
     - `"{nom}" "{ville}" avis OR menu OR horaires OR tarifs`.
   - **Scoring de pertinence d'URL** (anti-homonymes !) : vérifier que le domaine ou la page mentionne bien la ville, le code postal, le téléphone ou l'activité cohérente avant de le retenir comme site officiel.
2. **Crawl intelligent du site officiel** (max 8 à 12 pages pertinentes, sans aspirer tout Internet) :
   - Priorité : `Home`, `sitemap.xml`, pages détectées comme *À propos / Histoire*, *Menu / Tarifs / Services / Boutique*, *Contact / Horaires / Accès*, *Agenda / Événements*, *Actualités / Blog*, *FAQ*.
   - **Extraction structurée prioritaire** :
     - Balises `JSON-LD / Schema.org` (`LocalBusiness`, `Restaurant`, `Product`, `Event`, `FAQPage`, `OpeningHoursSpecification`, `PostalAddress`, `sameAs` → liens réseaux sociaux !),
     - OpenGraph (`og:image`, `og:title`, `og:description`), `<link rel="icon">`, `apple-touch-icon`, `manifest.json` (souvent contient déjà `theme_color`, `background_color` et des icônes HD !). Si aucune icône n'est déclarée dans la page ou le manifeste, essayer le favicon standard à la racine (`/favicon.ico`) ; le filtre qualité exclut toujours les fichiers trop petits pour une icône d'application.
3. **Sondage de « Flux Vivants » (*Live Sync Detection*)** :
   - Tester automatiquement : `/wp-json/wp/v2/posts`, `/feed` ou `<link rel="alternate" type="application/rss+xml">`, `/products.json` (Shopify), liens `.ics` / Google Calendar, chaîne YouTube (flux RSS natif `feeds/videos.xml?channel_id=...`), flux Podcast RSS.
   - Enregistrer chaque flux trouvé dans `blueprint.liveFeeds[]` (pour soit importer les vrais derniers articles/produits immédiatement, soit indiquer les connecteurs dynamiques GoodBarber à activer).
4. **Extraction multimodale des PDF & Flyers (Différenciateur P1)** :
   - Repérer les liens `.pdf` clés sur le site (ex. contenant `menu`, `carte`, `tarif`, `programme`, `brochure`, `planning`, `horaire`, `bulletin`) ou uploadés par l'utilisateur.
   - Télécharger (max 2 PDF, < 10 Mo), extraire texte + pages clés et les passer à un LLM/VLM pour les convertir en **items structurés** (produits/plats avec prix, créneaux de planning, événements datés).

### Cercle 3 — Présence Locale, Réseaux Publics & *Voice of Customer*
- **Données locales & avis** (via Google Places API si clé dispo, ou résultats d'annuaires/recherche web publics) :
  - Note moyenne, horaires vérifiés, téléphone, photos publiques, extraits d'avis clients et articles de presse locale.
- **Mining de la Voix du Client** :
  - Extraire les **3 à 5 points forts réels** les plus cités par les clients (pour nourrir le Hero de la Home Page),
  - Extraire les **5 à 8 questions/frictions réelles** (parking, accès, réservations, régimes, tarifs, démarches) pour générer une **FAQ utile** et enrichir les descriptions.
- **Réseaux sociaux (respectueux des limites techniques)** :
  - Ne jamais contourner de login/CAPTCHA. Extraire proprement les URLs de profils (`sameAs`, liens footer, résultats de recherche), descriptions publiques (snippets/OG), liens bio (Linktree, etc.) et vidéos publiques YouTube.

### Cercle 4 — Enrichissement par le Contexte Local & Open Data (Valeur ajoutée au-delà du site)
- **Wikipédia / Wikidata API** (gratuit, sans clé) : utile pour le contexte de recherche (résumés et liens officiels). Les images Wikimedia peuvent enrichir les preuves de découverte, mais ne sont pas injectées dans l'app GoodBarber.
- **OpenStreetMap Overpass API** (gratuit, sans clé) : à partir de `(latitude, longitude)` de l'entité :
  - Vérifier les tags OSM de l'entité elle-même (horaires, `wheelchair`, `website`, `cuisine`),
  - Pour les profils **Organisme public**, **Tourisme/Hôtel**, **Association locale** : récupérer les **POI utiles autour** (parkings, plages, parcs, équipements sportifs/culturels, monuments, arrêts de bus) pour pré-peupler une rubrique *« Carte / Autour de nous »* ultra-pertinente !
- **OpenAgenda API** (ou flux publics locaux) : récupérer les **vrais prochains événements** liés à la commune ou à l'organisation pour pré-peupler la section **Calendrier**.

### Cercle 5 — Brand DNA (Vision), Auto-Correction WCAG, Assets & *Tone of Voice*
1. **Analyse visuelle par Vision (Playwright + VLM)** :
   - Capturer un screenshot desktop (`1280×800`) et mobile (`390×844`) de la page d'accueil du site officiel (si existant).
   - Combiner l'extraction DOM/CSS (`theme_color`, variables CSS, styles calculés des boutons/header/body, `font-family`) **et** l'analyse par un modèle Vision pour identifier :
     - Couleur primaire, secondaire, accent, fond, surface,
     - Registre esthétique (`minimal_chic`, `warm_artisan`, `institutional_clean`, `vibrant_modern`, `editorial_press`, `sport_dynamic`),
     - Densité visuelle recommandée pour GoodBarber (cartes photo plein cadre vs liste compacte).
2. **Auto-correction chromatique WCAG (Algorithme déterministe obligatoire)** :
   - Implémenter une fonction mathématique locale (conversion RGB ↔ OKLCH/HSL + calcul de luminance relative WCAG 2.1).
   - Vérifier les paires critiques : `textOnBackground` (≥ 4.5:1), `textOnSurface` (≥ 4.5:1), `textOnPrimary` (≥ 4.5:1), `primaryOnBackground` (≥ 3:1 pour composants UI).
   - Ajuster automatiquement la luminosité (L) en préservant la teinte (H) de la marque jusqu'à atteindre **WCAG AA minimum**. Conserver dans le Blueprint `rawPalette` vs `accessiblePalette` pour montrer le avant/après au jury !
3. **Curation & Scoring des médias** :
   - Collecter les images candidates depuis le site officiel (OpenGraph, JSON-LD, `manifest.json`, balises `<img>`). Pour le provisioning GoodBarber, ne conserver que les images dont la page source et le domaine de l'image correspondent au domaine officiel confirmé. Les liens de réseaux sociaux officiels sont détectés, mais leurs images ne sont pas encore collectées. Ne pas ajouter automatiquement d'images Wikimedia, OpenAgenda, catalogue sectoriel ou autre site tiers ; si aucune image officielle n'est trouvée, laisser l'app sans photo plutôt que de proposer une image non vérifiée.
   - Filtrer automatiquement : largeur < 200 px, formats SVG cassés/trackers, mots-clés parasites (`cookie`, `sprite`, `badge`, `payment`, `visa`, `mastercard`, `facebook-icon`, `arrow`), ratio extrême.
   - Classer chaque image retenue par rôle (`app_icon`, `logo`, `hero_banner`, `section_cover`, `gallery_item`, `product_photo`).
   - **No-Brand Rescue (Niveau 0/1)** : si aucun logo exploitable n'est trouvé, générer un **monogramme SVG/PNG propre** aux couleurs de la palette WCAG et l'héberger en HTTPS public. Ne pas remplacer l'absence de photos officielles par des images génériques.
4. **Empreinte éditoriale (*Tone of Voice*)** :
   - Analyser un échantillon de textes du site / réseaux / avis :
     - `addressForm`: `vous` | `tu` | `neutral`
     - `formality`: `formal` | `warm_professional` | `casual` | `enthusiastic`
     - `emojiUsage`: `none` | `subtle` | `expressive`
     - `languagesDetected`: `string[]` (ex. `["fr", "en"]`)
     - `signatureKeywords`: `string[]` (vocabulaire propre à l'entité)
   - Injecter ce profil dans **tous** les prompts de synthèse de titres, descriptions, formulaires et notifications push.
