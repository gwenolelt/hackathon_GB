# 00 — Vision Produit & Différenciateurs Hackathon

## 1. Problème & Positionnement

### L'enjeu GoodBarber
GoodBarber crée de vraies applications natives (**Swift iOS**, **Kotlin Android**) et **PWA**, adossées à un Design System exigeant, un CMS riche, un moteur eCommerce, 190+ extensions et un **serveur MCP public v2** capable de piloter la création, le design, le contenu et même le Code Studio.

Le principal frein à l'adoption et à la conversion (pour un client direct comme pour une agence revendeuse) est **le syndrome de la page blanche** : créer une application vraiment personnalisée demande habituellement des heures de configuration (couleurs, polices, arborescence, rédaction, saisie des fiches, recherche de médias).

### Notre réponse : la « Greffe d'Hyper-Personnalisation »
Notre système **ne remplace pas** GoodBarber : il se **greffe en amont de l'outil de création GoodBarber** pour l'alimenter avec le dossier de contexte, d'identité visuelle, d'architecture mobile et de contenus le plus riche possible, puis pilote directement la création et la personnalisation dans GoodBarber via son **serveur MCP v2**.

---

## 2. Profils d'entités pris en charge

Le système s'adapte à la nature juridique et métier de l'entité dès l'écran d'accueil :

| Profil UI | Cibles concrètes | Bases publiques prioritaires | Réflexes mobiles prioritaires |
| :--- | :--- | :--- | :--- |
| **Je suis une entreprise** | Commerces locaux, restaurants, artisans, TPE/PME, hôtels, e-commerçants, prestataires | `recherche-entreprises.api.gouv.fr` (SIRENE/RNE + labels Bio/RGE/Qualiopi/EPV/ESS) | Catalogue/Menu/Services, Carte (multi-établissements si détecté), Avis/FAQ, Formulaire métier sur-mesure, Fidélité/Push |
| **Je suis une association** | Associations loi 1901, clubs sportifs, culturels, caritatifs, festivals | `recherche-entreprises.api.gouv.fr` (`est_association=true`, RNA) + OpenAgenda | Agenda/Calendrier des événements, Actualités, Galerie, Adhésion/Bénévolat, Infos pratiques, Communauté |
| **Je suis un organisme public** | Mairies, collectivités territoriales, EPCI, offices de tourisme, établissements publics | `recherche-entreprises.api.gouv.fr` (`est_collectivite_territoriale=true`) + `geo.api.gouv.fr` + `api-lannuaire.service-public.fr` | Démarches & Services (horaires officiels), Élus/Conseil, Alertes/Actualités, Carte des équipements & POI (OSM), Agenda local (OpenAgenda) |
| **Autre / Projet libre** *(option d'échappatoire discrète)* | Créateurs, médias, événements ponctuels, entités hors France ou sans SIREN | Saisie libre : nom + lien(s) + description ou PDF | Permet de respecter 100 % de la consigne (*« un nom, une description, un lien ou un ensemble de références »*) sans bloquer sur les registres FR |

---

## 3. Gestion de TOUS les degrés de présence en ligne

Le système classifie automatiquement la maturité digitale détectée en **4 niveaux** et adapte sa stratégie pour que le résultat reste bluffant même avec presque rien en ligne :

| Niveau | Ce qui existe en ligne | Stratégie du robot & du synthétiseur |
| :--- | :--- | :--- |
| **Niveau 0 — Présence minimale** | Uniquement fiche SIRENE/INPI, Annuaire Service Public ou fiche Google Maps basique (aucun site web) | Exploitation maximale de l'Open Data (NAF, labels officiels, adresse, GPS, élus/commune) + enrichissement local (OSM/OpenAgenda) + génération *No-Brand Rescue* (palette harmonieuse sectorielle WCAG + monogramme/visuels propres) + rubriques indispensables du métier marquées *« Pré-remplies à valider »*. |
| **Niveau 1 — Présence fragmentée** | Pas de vrai site web, mais une page Facebook/Instagram, TripAdvisor, PagesJaunes, presse locale ou PDF | Agrégation des métadonnées publiques, avis/articles presse, extraction des infos clés + contexte local + *Smart Gap Prompts* ciblés sur les 2–3 infos manquantes. |
| **Niveau 2 — Site vitrine classique** | Site web (WordPress, Wix, HTML…) parfois vieillissant + éventuellement PDF (menu/tarifs/programme) | Crawl intelligent + screenshot Vision (VLM) pour le Brand DNA + extraction multimodale des PDF/flyers + mutation *Web-to-Mobile* (refonte complète de l'arborescence). |
| **Niveau 3 — Présence riche / multi-canal** | Site complet + boutique/Shopify/WP + réseaux sociaux + agenda + YouTube/podcast + avis nombreux | Détection de **flux vivants** (RSS, `/wp-json`, `/products.json`, `.ics`, YouTube), *Voice of Customer Mining* sur les avis, structuration multi-formats complète (CMS + Map + Calendrier + Boutique) + Custom Code Section sur-mesure. |

---

## 4. Matrice des innovations différenciantes (P0 / P1 / P2)

Pour maximiser la note du jury tout en maîtrisant le temps de développement :

### P0 — Socle indispensable (doit être 100 % irréprochable)
1. **Identification sans ambiguïté** : 3 boutons profils (+ saisie libre) → auto-complétion temps réel sur bases publiques françaises avec désambiguïsation claire (ville, CP, activité NAF, SIREN/RNA, multi-établissements).
2. **Robot OSINT multi-cercles résilient** : fonctionne quel que soit le degré de présence en ligne (Niveaux 0 à 3), en temps réel *Glass-Box* (streaming SSE).
3. **Hyper-personnalisation réelle dans GoodBarber via MCP v2** : création d'app, thème/couleurs/polices/logo/images, rubriques typées (Articles, Map, Calendrier, Boutique, À propos, Formulaire), blocs Home et prévisualisation native (`myapp_get_preview`) + QR Code testable sur smartphone.

### P1 — Différenciateurs « Waouh » à très fort impact jury
4. **Extraction des « trésors cachés »** : labels officiels SIRENE (Bio, RGE, Qualiopi, EPV, ESS…), données officielles Service Public (mairies : horaires, élus, téléphone), `Schema.org`/JSON-LD, **PDF/flyers** (menus, tarifs, programmes) et détection de **flux vivants** (WP, RSS, Shopify, ICS, YouTube).
5. **Brand DNA par Vision + Auto-correction WCAG** : capture réelle du site (ou fallback *No-Brand Rescue*) + normalisation mathématique des contrastes (OKLCH/HSL) pour garantir un design lisible compatible avec le Design System GoodBarber.
6. **Mutation « Web-to-Mobile » & *Tone of Voice*** : ne recopie jamais bêtement le menu web ; adapte les rubriques, les champs de formulaires métier et toute la micro-copie au vrai ton de la marque (tutoiement/vouvoiement, registre, langues).
7. **Traçabilité (*Provenance*), Score de Personnalisation & *Smart Gap Prompts*** : badge de source sur chaque donnée (*Officiel*, *Site web*, *Enrichi IA*), jauge de complétude sur 100, et 2–3 questions ultra-ciblées pour combler uniquement ce qui manque avant l'injection.
8. **Enrichissement contextuel local & *Voice of Customer*** : rubrique *« Autour de nous »* via OpenStreetMap/OpenAgenda (tourisme/hôtels/mairies) et FAQ générée à partir des vraies questions/avis du public.

### P2 — Le « Mic Drop » final (si P0 + P1 sont solides)
9. **Audit UX *Shadow Personas* avant injection** : simulation automatique de 3 personas utilisateurs réels qui vérifient que leurs objectifs clés sont accessibles en ≤ 2 taps (avec réorganisation automatique des blocs Home si besoin).
10. **1 « Killer Section » Custom Code générée via `studio_*`** : génération automatique d'un micro-outil interactif spécifique au métier (ex. simulateur de tri pour une mairie, calculateur de devis/portions pour un traiteur, guide d'accords pour un vignoble) aux couleurs exactes de l'app et validé par `studio_run_checks`.
11. **Pack de rétention prêt à l'emploi + Mode Delta** : suggestions de notifications Push contextualisées, zone Geofencing GPS pré-calculée, et possibilité de ré-enrichir une app existante sans écraser les modifs manuelles.
