# 01 — Spécification Fonctionnelle & Parcours Utilisateur

Le parcours se déroule en **5 étapes fluides**, conçues comme un **greffon d'onboarding intelligent** qui se branche en amont de GoodBarber.

---

## Étape 1 — Qualification du profil d'entité (Écran d'accueil)

### Interface
Écran épuré, rapide, orienté action :
- Titre clair : *« Créez votre application GoodBarber hyper-personnalisée à partir de votre présence en ligne »*
- **3 cartes / boutons principaux** bien distincts :
  1. **Je suis une entreprise** *(Commerce, restaurant, artisan, TPE/PME, hôtel, e-commerce, indépendant)*
  2. **Je suis une association** *(Association loi 1901, club sportif, collectif culturel, caritatif)*
  3. **Je suis un organisme public** *(Mairie, collectivité territoriale, office de tourisme, établissement public)*
- **1 lien secondaire discret** sous les 3 cartes :
  - **Autre projet (créateur, média, événement ou saisie libre par lien / description)** → bascule vers un mode de saisie libre sans obligation de registre public français (nom + URL(s) + description + upload PDF optionnel).
- **Indicateur de connexion GoodBarber** en en-tête : état OAuth MCP (`Non connecté` / `Connecté à GoodBarber`). L'utilisateur peut se connecter dès le début ou juste avant l'étape 5.

---

## Étape 2 — Identification de l'entité (Recherche & Auto-complétion publique)

### Formulaire principal
Dès qu'un des 3 profils est sélectionné, affichage d'un champ de recherche unique avec **auto-complétion en direct** (debounce 250–300 ms, minimum 2 caractères) :
- Placeholder adapté au profil :
  - Entreprise : *« Nom de l'entreprise, enseigne ou SIREN (ex : GoodBarber, Boulangerie U Fornu Ajaccio…) »*
  - Association : *« Nom de l'association ou n° RNA (ex : Croix-Rouge, Club Nautique Ajaccio…) »*
  - Organisme public : *« Nom de la commune, mairie ou organisme (ex : Ajaccio, Bonifacio, Office de tourisme…) »*
- Filtre optionnel léger : champ *« Ville ou code postal »* (facultatif) pour affiner rapidement en cas de très nombreux homonymes.

### Format d'affichage de l'auto-complétion (Désambiguïsation)
Chaque suggestion dans la liste déroulante affiche obligatoirement assez de contexte pour distinguer deux entités homonymes au premier coup d'œil :

```text
[Nom principal / Enseigne]  (Ville • Code Postal • Libellé d'activité NAF)
↳ Badge statut (Active) • SIREN 438 864 894 (ou RNA W2A100xxxx) • 3 établissements • Labels (ex: Bio, RGE, Qualiopi, Commune)
```

Exemples concrets :
- `GOODBARBER (Ajaccio • 20000 • Programmation informatique) — SIREN 438 864 894 • Actif`
- `COMMUNE D'AJACCIO (Ajaccio • 20000 • Administration publique générale) — Commune • 76 320 hab.`
- `CROIX-ROUGE FRANÇAISE (Paris • 75014 • Action sociale) — RNA W751004076`

### Complément optionnel avant lancement (« Boostez le robot »)
Une fois l'entité sélectionnée dans la liste, affichage d'une carte récapitulative des données officielles déjà trouvées (adresse, SIREN/RNA, activité, labels, nb d'établissements) avec un tiroir dépliable **optionnel** :
- *« Vous avez déjà un site web, un lien Instagram/Facebook, une fiche Google ou un PDF (menu, plaquette) ? »* (champ multi-liens + zone description libre + upload PDF optionnel).
- Cas *« Mon entité n'apparaît pas dans la liste »* → bouton de bascule immédiate vers la saisie libre (avec le texte déjà tapé pré-rempli).
- Bouton CTA principal : **« Explorer ma présence en ligne »**.

---

## Étape 3 — Robot d'exploration OSINT en mode « Glass-Box » (Temps réel)

L'utilisateur ne voit jamais un simple écran de chargement figé. Un flux **SSE (Server-Sent Events)** anime l'interface en direct :

1. **Journal d'enquête en direct (Pipeline visuel)** :
   - `Base officielle` : SIRENE / Annuaire Service Public / Geo API *(ex : « 3 établissements détectés, label Patrimoine Vivant trouvé »)*
   - `Recherche web & présence locale` : site officiel identifié, fiche locale/avis, réseaux sociaux publics, Wikipédia
   - `Exploration approfondie du site` : pages clés, `Schema.org`/JSON-LD, détection de flux vivants (WordPress/RSS/Shopify/ICS), extraction PDF/flyers
   - `Analyse visuelle & Brand DNA` : capture écran, extraction palette + correction WCAG, curation des images (logo, hero, photos)
   - `Contexte local & Voix du public` : POI OpenStreetMap, agenda OpenAgenda, analyse des avis/FAQ
   - `Synthèse & Audit UX Shadow Personas` : construction du `AppBlueprint` + simulation 3 personas
2. **Cartes de preuves qui apparaissent au fil de l'eau** : sources découvertes avec icône, statut (`Trouvé`, `Indisponible`, `Ignoré`) et résumé de ce qui en a été tiré.
3. **Durée cible** : 15 à 45 secondes max (parallélisation des collecteurs + timeouts stricts par source).

---

## Étape 4 — Atelier « Hyper-Personnalisation » (Validation & Co-pilotage avant injection)

Avant d'injecter dans GoodBarber, affichage synthétique du **`AppBlueprint`** en 4 onglets/panneaux clairs :

### A. En-tête de pilotage
- **Score de Personnalisation (0–100)** décomposé en 5 sous-scores : *Identité officielle*, *ADN Visuel & WCAG*, *Architecture Mobile*, *Contenus Réels*, *Connecteurs & Contexte Local*.
- **Niveau de présence en ligne détecté** (`Niveau 0` à `Niveau 3`) avec explication de la stratégie appliquée.
- **Smart Gap Prompts** (max 3 actions rapides à fort impact) :
  - Ex. : *« Logo haute définition non trouvé — importer un fichier ou garder le monogramme proposé (+10 pts) »*
  - Ex. : *« Horaires du dimanche absents — renseigner en 1 clic (+5 pts) »*

### B. Panneaux de contrôle du Blueprint
1. **Identité & Brand DNA** :
   - Palette extraite vs **Palette corrigée WCAG** (ratios de contraste affichés, ex. `7.4:1 AAA`),
   - Typographie recommandée (mappée sur les polices GoodBarber),
   - Assets sélectionnés (Logo, Icône, Hero Home, Galerie) avec badge de provenance (`Original vérifié` / `Extrait PDF` / `Proposé IA`),
   - **Tone of Voice détecté** (ex. *Chaleureux • Vouvoiement • Français / Anglais*).
2. **Architecture & Contenus générés** :
   - Type d'app GoodBarber choisi (**Content** ou **eCommerce**) + *starter* et *look* sélectionnés,
   - Arborescence des **rubriques typées** (Home + Widgets, Carte/Map, Calendrier, Articles/FAQ, Boutique/Catalogue, Formulaire métier, À propos, + optionnel *Custom Code Section*),
   - Aperçu des contenus prêts à injecter, chacun avec son **badge de provenance** (`Officiel`, `Site web`, `PDF`, `Avis clients`, `Open Data local`, `Enrichi IA`),
   - Flux vivants détectés (WordPress, RSS, YouTube, ICS…).
3. **Audit UX *Shadow Personas*** (P1/P2) :
   - 3 personas générés pour cette activité + vérification du parcours en ≤ 2 taps + ajustements automatiques effectués.
4. **Co-pilote rapide** :
   - Champ de consigne en langage naturel (*« Passe en mode sombre, ajoute une rubrique Recrutement et utilise le tutoiement »*) qui met à jour le `AppBlueprint` JSON en quelques secondes avant l'envoi à GoodBarber.

### CTA principal
- **« Créer et personnaliser mon app dans GoodBarber »** (déclenche la connexion OAuth MCP v2 si l'utilisateur n'est pas encore authentifié).

---

## Étape 5 — Provisioning dans GoodBarber via MCP v2 & Résultat Live

1. **Suivi temps réel (SSE) de la construction dans GoodBarber** :
   - Chaque grande phase MCP s'affiche avec statut en direct :
     1. Proposition & sélection du *starter/look* (`myapp_propose`)
     2. Création de l'application (`myapp_create`) + rattachement au compte si besoin
     3. Lecture de la structure initiale (`myapp_get_app`)
     4. Application du Design System : couleurs WCAG, polices, logo, images, menu (`myapp_change`)
     5. Construction de l'arborescence : rubriques, blocs Home, catégories (`myapp_add` / `myapp_remove`)
     6. Injection des contenus typés : articles, événements, lieux Map, photos, formulaires, produits (`content_add` / `catalog_add`)
     7. *(P2)* Création & validation de la section Custom Code (`studio_open_page` → `studio_edit_file` → `studio_run_checks` → `studio_save`)
     8. Génération de l'aperçu réel (`myapp_get_preview`)
2. **Écran final « Application prête »** :
   - **Lien & Aperçu natif GoodBarber** issu directement de `myapp_get_preview`,
   - **QR Code géant** pointant vers la preview / PWA pour test immédiat sur smartphone (idéal pour le jury),
   - **Rapport de provisioning** (nombre d'éléments injectés, avertissements éventuels, sources vérifiées, notifications Push & zone Geofencing prêtes à activer),
   - Bouton **« Ouvrir dans le back-office GoodBarber »** et bouton **« Ré-enrichir / Ajouter une source (Mode Delta) »**.
