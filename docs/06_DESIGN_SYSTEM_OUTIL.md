# 06 — Design System de l'outil « Éclaireur pour GoodBarber »

> L'outil se greffe à GoodBarber : son interface doit sembler **native à l'écosystème GoodBarber** sans en usurper la marque.
> Les jetons ci-dessous ont été relevés sur les pages publiques de goodbarber.com (site, Press Kit, pages « UX Design » / Design System GoodBarber)
> puis adaptés pour garantir le **WCAG AA dans notre propre UI**. Source de vérité dans le code : `src/app/globals.css` (`@theme` Tailwind v4).

## 1. Principes repris du Design System GoodBarber

| Principe GoodBarber | Traduction dans l'outil |
|---|---|
| 4 rôles de couleur sémantiques | Marque (Cerulean), Encre (Gunpowder), Accent (Begonia), Fonctionnelles (vert/orange/violet) |
| « Font pairing » à 2 familles | Plus Jakarta Sans (titres, boutons, UI) + Lato (texte courant) |
| Interlignage 1.2 sur les titres | `h1–h4 { line-height: 1.2 }`, texte courant à 1.5 |
| Gouttière 16 px mobile / 20 px ailleurs, espacements 1G/2G/3G | Grille de 4/8 px : 4 · 8 · 16 · 24 · 32 · 48 · 64 |
| Boutons S / M / L (14 / 15 / 16 px) | `Button size="s|m|l"`, forme « pill » (rayon max) |
| « Legible by default » | Contrastes AA vérifiés, focus visible 3 px, cibles ≥ 36–56 px, `prefers-reduced-motion` respecté |
| Tab Bar flottante | Reprise dans l'aperçu téléphone (`PhoneMockup`) |

## 2. Jetons

### Couleurs
| Jeton | Valeur | Usage | Contraste sur blanc |
|---|---|---|---|
| `cerulean-500` | `#15A0DA` | Couleur de marque GoodBarber : fonds décoratifs, icônes, anneaux de focus | ≈ 3:1 → **jamais pour du texte courant** |
| `cerulean-600` | `#0089C2` | Dégradés, éléments décoratifs | 3,9:1 (non textuel) |
| `cerulean-700` | `#006792` | **Boutons primaires, liens, eyebrows** | 6,3:1 ✅ AA |
| `cerulean-40/60` | `#E9F9FF` / `#DFF6FF` | Fonds de puces, état actif | — |
| `ink-850` (Gunpowder) | `#1C2A39` | Titres, texte principal | 14,6:1 ✅ AAA |
| `ink-710` | `#3F4960` | Texte courant secondaire | 9:1 ✅ |
| `ink-600` | `#59677E` | Méta-données, légendes, placeholders | 5,7:1 ✅ (5,3:1 sur `mist`) |
| `ink-900` | `#0F1D2C` | Consoles Glass-Box (fond sombre) | — |
| `mist` | `#F5F7F8` | Fond d'application | — |
| `begonia-400/500` | `#FE6C75` / `#E1545D` | Accent corail (décoratif uniquement) | < 4,5:1 |
| `begonia-700` | `#B3323B` | Texte d'erreur | 6,1:1 ✅ |
| `leaf-500` / `mint-500` / `sun-400` / `iris-400` | `#4DD35B` / `#16D8A8` / `#FFB421` / `#8C83F0` | Pastilles de confiance, états | décoratif |
| `iris-600` / `leaf-700` / `sun-800` | `#5246C4` / `#1E7A2A` / `#7A4F00` | Texte des badges sur leur fond pastel | 6,1 / 4,9 / 6,6:1 ✅ |

### Rayons & ombres
`xxs 4 · xs 8 · s 12 · m 16 · l 24 · xl 32 · 2xl 40` — cartes en `l` (24 px), champs en `m`, boutons et badges en pilule.
Ombres teintées Gunpowder : `0 8px 24px rgba(63,73,96,.06)` (repos) / `0 16px 40px rgba(63,73,96,.10)` (survol).

## 3. Langage visuel propre à l'outil

- **Glass-Box** : panneaux de console sombres (`ink-900`) à pastilles de couleur = niveau de confiance
  (vert = officiel vérifié, bleu = extrait du web, violet = communautaire, orange = proposé par l'IA). Les mêmes couleurs servent aux `ProvenanceBadge`. Dans les consoles sombres, le texte secondaire est en `ink-300` (8:1) : `ink-500` y est réservé aux éléments non textuels.
- **Cercles du robot** : chaque cercle d'enquête est une étape numérotée avec état (en attente / en cours / terminé / erreur).
- **Aperçu téléphone** : rendu avec la palette WCAG, les polices et la structure *du Blueprint* — c'est l'app du client, pas notre UI.
- **Ton** : français, vouvoiement, phrases courtes, aucune promesse non tenue (« rien n'est simulé »).

## 4. Composants (`src/components`)

| Composant | Rôle |
|---|---|
| `ui.tsx` | `Button`, `Badge`, `ProvenanceBadge`, `SectionTitle`, `Icon` (jeu d'icônes trait 1,75), `Spinner` |
| `Wizard.tsx` | En-tête collant, stepper 5 étapes, indicateur de connexion GoodBarber, restauration après OAuth |
| `EntityTypeSelector.tsx` | Étape 1 — 3 cartes profil + saisie libre discrète |
| `EntityAutocomplete.tsx` | Étape 2 — combobox accessible (↑↓ Entrée), désambiguïsation, fiche officielle, « Boostez le robot » |
| `GlassBoxTimeline.tsx` | Étape 3 — cercles, sources, console de signaux en direct |
| `BlueprintStudio.tsx` + `PhoneMockup.tsx` | Étape 4 — score, Smart Gap Prompts, Brand DNA, architecture, personas, rétention, Custom Code, co-pilote |
| `ProvisioningView.tsx` | Étape 5 — phases MCP, journal des appels dépliable, QR code, rapport |
