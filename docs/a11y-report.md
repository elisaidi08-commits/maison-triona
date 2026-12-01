# Rapport d'accessibilité — Maison Triona

> **Statut** : premiers tests automatisés le 15/10/2026 (stories 1.1 et 1.2), pré-passe automatisée de la story 5.3 le 19/11/2026 (§0 bis), **partie automatisée de la story 5.3 terminée le 01/12/2026** (§0 quater : Lighthouse sur 50 pages, INP, clavier page par page, pages à jeton avec base). Rempli par l'agent `qa-a11y-perf` à chaque story (puis par Sady pour les tests manuels). Les tests VoiceOver, NVDA, appareils mobiles réels et tests utilisateurs n'ont pas encore eu lieu.
> **Cible** : WCAG 2.2 niveau AA ; contraste **AAA (7:1) pour le texte courant** quand la palette le permet (`docs/ux-entry-i18n-a11y.md` §4).

---

## 0. Relevé du 18/11/2026 (point de contrôle ③, lot C)

- **axe** (WCAG 2.2 AA, `tests/a11y/pages.spec.ts`) : 0 violation sur les 32 adresses testées, FR et EN : accueil, services, pages de service, La Maison, Territoires, FAQ, Comment ça se passe et sa version simple, Notre indépendance, contact, mentions légales, confidentialité, accessibilité, démo, 404.
- **Lighthouse 13** : accessibilité 100 partout ; performance 96 à 100 ; SEO et bonnes pratiques 100 ; CLS 0. LCP mobile de 2,0 à 2,8 s sur les pages de texte (story 5.3).
- **Clavier, sans JavaScript, impression** : couverts par les tests e2e (FAQ en `<details>`, menu, lien d'évitement à 48 px, partage, impression des pages de réassurance).
- **Non fait** : VoiceOver, NVDA, zoom 200 %, appareils mobiles réels, tests utilisateurs (5.4). La déclaration d'accessibilité (`/fr/accessibilite`) le dit.

## 0 bis. Pré-passe de la story 5.3 du 19/11/2026 (automatisée)

Build de production (`main` après la 3.10), Chromium par Playwright, **34 adresses** FR et EN : toutes celles de `tests/a11y/pages.spec.ts` (plus `/en/services/childcare`, ajoutée à la liste d'axe), `/fr/contact?service=grand-age` et la 404 anglaise. Navigateur en anglais : sur les pages françaises, la suggestion de langue est affichée, ce qui est le cas le plus contraignant pour le bas de l'écran.

| Contrôle | Méthode | Résultat |
|---|---|---|
| Clavier (2.1.1, 2.1.2, 2.4.1, 2.4.7) | Tabulation jusqu'au retour au premier élément, à 1280 × 800 et 390 × 844, défilement doux attendu | ✅ 19 à 40 arrêts par page, aucun piège ; « Aller au contenu » en premier (153 × 48 px au focus) ; anneau de 3 px sur chaque arrêt |
| Focus non masqué (2.4.11) | Centre et coins de l'élément focalisé, comparés à l'élément affiché à cet endroit | ⛔ puis ✅ : deux cas corrigés (constats n° 1 et 2) ; plus aucun focus masqué à 1280 et 390 |
| Reflux (1.4.10) | Largeur 320 px | ✅ aucun débordement horizontal |
| Zoom 200 % (1.4.4) | 1280 × 800 à 200 % = 640 × 400 | ✅ aucun débordement ; avec la suggestion de langue et la barre mobile, 129 px fixes sur 400 en bas d'écran (refermable) |
| Texte agrandi | Taille de police du navigateur simulée (`html` à 150 % et 200 %) ; les tailles du site sont en `rem` et suivent | ✅ 200 % à 1280 px et 150 % à 390 px sur les 34 adresses ; ⚠️ 200 % à 390 px (constat n° 4, au-delà du critère) |
| Espacement du texte (1.4.12) | Interlignage 1,5, lettres 0,12 em, mots 0,16 em, paragraphes 2 em, à 390 px | ✅ aucun débordement ni texte rogné |
| Contraste des composants (1.4.11) | Couleurs calculées du formulaire, sans JavaScript (4 étapes visibles) | ✅ filet des champs encre 68 % sur ivoire ≈ 5,3:1 ; boutons radio et cases natifs `accent-sapin` (bordure grise de Chromium ≈ 3,9:1) |
| Mouvement réduit (2.3.3) | `prefers-reduced-motion: reduce` | ✅ aucune animation en cours, aucune vidéo |
| Titres (1.3.1) | Ordre des `h1` à `h6` visibles | ✅ un seul `h1` par page, aucun niveau sauté |
| Langue (3.1.1, 3.1.2) | `<html lang>`, liens de changement de langue | ✅ `lang` conforme à l'adresse ; liens FR · EN et suggestion de langue marqués dans leur langue |
| Aide cohérente (3.2.6) | Lien Contact de l'en-tête et du pied de page | ✅ même position dans l'en-tête sur toutes les pages, présent au pied de page partout |
| axe (CI) | `tests/a11y/pages.spec.ts` | ✅ 0 violation, 35 adresses |

Tests ajoutés : `tests/e2e/focus-non-masque.spec.ts` (sommaires collants, bouton pause de l'immersion, « Close » à 48 px). Ils échouaient avant la correction. **Restent manuels** : VoiceOver (macOS et iOS), NVDA, appareils mobiles réels, tests utilisateurs (5.4), Lighthouse des pages de la 3.10 (`/contact/appel/…`, avec une base).

## 0 ter. Relevé automatisé du 20/11/2026 (story 5.3, après les stories 2.16, 3.9 et 3.13)

Build de production de `main` (e50bafb, avant la typographie D76), agent `qa-a11y-perf`. Puis contrôles du texte agrandi et du reflux refaits sur `main` avec Inter (D76) et la correction D73.

| Contrôle | Résultat |
|---|---|
| axe (`npm run test:a11y`) | ✅ 43 sur 43, 0 violation ; les pages de la 3.9 (`/contact/appel`, `/envoye`, FR et EN) sont dans la liste |
| e2e sans base (`npm run test:e2e`) | ✅ 204 réussis, 2 ignorés (coffre, avec base) |
| Lighthouse 13, mobile et desktop | ✅ 100 partout en performance, accessibilité et bonnes pratiques sur l'accueil, Grand âge, La Maison, FAQ, Contact, demande de lien ; LCP mobile 0,9 s au plus (2,0 à 2,8 s le 18/11) ; CLS 0. ⛔ puis ✅ SEO 86 sur la demande de lien, 100 après correction (constat n° 7) |
| Reflux 320 × 800, 37 adresses | ✅ aucun défilement en largeur |
| 1280 px à 400 % (320 × 200, 320 × 256) | ⛔ puis ✅ : Territoires (constat n° 6) |
| 390 px, texte à 200 % | ⛔ puis ✅ : 9 pages avant D73, aucune après sur les 36 pages publiques (constat n° 4) |
| Cibles et focus du pied de page neuf (2.16) et des pages de demande de lien | ✅ cibles ≥ 48 × 48, anneau de 3 px, aucun focus masqué |
| Réseau et console | ✅ aucune requête tierce, aucune erreur, aucun cookie |

**Pas testé** (à cette date) : pages à jeton de la réservation (avec base), Lighthouse des autres pages publiques, INP et poids avant LCP, clavier complet page par page (fait sur 6 pages), VoiceOver, NVDA, appareils réels. Tout ce qui s'automatise a été fait le 01/12/2026 (§0 quater).

## 0 quater. Relevé automatisé du 01/12/2026 (story 5.3, fin de la partie automatisée)

Build de production de la branche `story/5.3-controles-auto` (`main` 8c0a3f7 fusionnée : suite de la 3.12, migration 0015, typographie D79), Chromium 159 de Playwright 1.65.1, Lighthouse 13.6.0, sur le poste de Sady (d'autres sessions tournaient en même temps : la performance mobile peut varier de quelques points d'un passage à l'autre). Pages à jeton : serveur branché sur une base jetable `maison_triona_qa_e2e_test`, préparée comme le projet Playwright `reservation` (base vidée, toutes les migrations, rôles ; liens d'accès posés en base par leur empreinte, réservations faites sans JavaScript par la page elle-même). Navigateur en anglais : la suggestion de langue s'affiche sur les pages françaises.

### Lighthouse 13, mobile et bureau, 50 pages

Colonne « Avant LCP » : octets transférés par les requêtes finies avant le LCP observé (`scripts/lighthouse.mjs`, nouvelle colonne) ; mesure sans ralentissement réseau, donc borne haute (des scripts chargés en asynchrone sont comptés). Budget : 320 Ko mobile, 360 Ko bureau. Rapports complets : `.lighthouse/` (non versionné).

| Page | Mobile : perf · a11y · SEO · BP | LCP | CLS | TBT | Avant LCP | Bureau : perf · a11y · SEO · BP | LCP | CLS | Avant LCP |
|---|---|---|---|---|---|---|---|---|---|
| `/fr` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 10 ms | 241 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 348 Ko |
| `/fr/accessibilite` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 212 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 212 Ko |
| `/fr/adresse-inconnue` | 100 · 100 · 71 · 96 | 0,8 s | 0 | 0 ms | 76 Ko | 100 · 100 · 71 · 96 | 0,2 s | 0 | 195 Ko |
| `/fr/comment-ca-se-passe` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 145 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 217 Ko |
| `/fr/comment-ca-se-passe/langage-simple` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 211 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 211 Ko |
| `/fr/confidentialite` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 10 ms | 223 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 223 Ko |
| `/fr/contact` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 254 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 254 Ko |
| `/fr/contact/appel` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 10 ms | 142 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 215 Ko |
| `/fr/contact/appel/‹jeton› (ne vaut plus)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 159 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 231 Ko |
| `/fr/contact/appel/‹jeton› (réservation)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 237 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 237 Ko |
| `/fr/contact/appel/envoye` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 138 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 210 Ko |
| `/fr/contact/appel/gerer/‹jeton› (appel à venir)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 236 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 236 Ko |
| `/fr/contact/appel/gerer/‹jeton› (appel annulé)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 231 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 231 Ko |
| `/fr/contact/appel/gerer/‹jeton› (ne vaut plus)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 230 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 230 Ko |
| `/fr/contact/appel/gerer/‹jeton›/annuler` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 227 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 227 Ko |
| `/fr/contact/merci` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 211 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 211 Ko |
| `/fr/faq` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 217 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 217 Ko |
| `/fr/la-maison` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 214 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 214 Ko |
| `/fr/mentions-legales` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 215 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 215 Ko |
| `/fr/notre-independance` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 212 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 212 Ko |
| `/fr/services` | 99 · 100 · 100 · 100 | 2,3 s | 0 | 10 ms | 253 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 269 Ko |
| `/fr/services/conciergerie` | 99 · 100 · 100 · 100 | 2,3 s | 0 | 10 ms | 237 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 264 Ko |
| `/fr/services/enfants` | 99 · 100 · 100 · 100 | 2,1 s | 0 | 10 ms | 160 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 244 Ko |
| `/fr/services/grand-age` | 99 · 100 · 100 · 100 | 2,1 s | 0 | 10 ms | 231 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 240 Ko |
| `/fr/territoires` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 235 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 235 Ko |
| `/en` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 10 ms | 280 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 348 Ko |
| `/en/accessibility` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 212 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 212 Ko |
| `/en/contact` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 254 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 254 Ko |
| `/en/contact/appel/‹jeton› (ne vaut plus)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 231 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 231 Ko |
| `/en/contact/appel/‹jeton› (réservation)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 237 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 237 Ko |
| `/en/contact/appel/gerer/‹jeton› (appel à venir)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 235 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 235 Ko |
| `/en/contact/appel/gerer/‹jeton› (appel annulé)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 231 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 231 Ko |
| `/en/contact/appel/gerer/‹jeton› (ne vaut plus)` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 230 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 230 Ko |
| `/en/contact/appel/gerer/‹jeton›/annuler` | 100 · 100 · 86 · 100 | 0,8 s | 0 | 10 ms | 227 Ko | 100 · 100 · 86 · 100 | 0,2 s | 0 | 227 Ko |
| `/en/contact/call` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 10 ms | 215 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 215 Ko |
| `/en/contact/call/sent` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 210 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 210 Ko |
| `/en/contact/merci` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 211 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 211 Ko |
| `/en/faq` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 217 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 217 Ko |
| `/en/how-it-works` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 217 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 217 Ko |
| `/en/how-it-works/easy-read` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 211 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 211 Ko |
| `/en/legal-notice` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 10 ms | 215 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 215 Ko |
| `/en/our-independence` | 100 · 100 · 100 · 100 | 0,8 s | 0 | 0 ms | 212 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 212 Ko |
| `/en/privacy` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 10 ms | 222 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 222 Ko |
| `/en/services` | 99 · 100 · 100 · 100 | 2,3 s | 0 | 10 ms | 242 Ko | 100 · 100 · 100 · 100 | 0,5 s | 0 | 170 Ko |
| `/en/services/childcare` | 99 · 100 · 100 · 100 | 2,1 s | 0 | 10 ms | 233 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 243 Ko |
| `/en/services/concierge` | 99 · 100 · 100 · 100 | 2,3 s | 0 | 10 ms | 236 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 264 Ko |
| `/en/services/later-life` | 99 · 100 · 100 · 100 | 2,1 s | 0 | 10 ms | 231 Ko | 100 · 100 · 100 · 100 | 0,6 s | 0 | 240 Ko |
| `/en/the-house` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 214 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 214 Ko |
| `/en/unknown-address` | 100 · 100 · 71 · 96 | 0,8 s | 0 | 0 ms | 40 Ko | 100 · 100 · 71 · 96 | 0,2 s | 0 | 122 Ko |
| `/en/where-we-work` | 100 · 100 · 100 · 100 | 0,9 s | 0 | 0 ms | 235 Ko | 100 · 100 · 100 · 100 | 0,2 s | 0 | 235 Ko |

- **Seuils du projet (≥ 95 en performance, accessibilité, SEO ; CLS 0)** : tenus sur les 30 pages du sitemap et les 6 pages de suite (merci, demande de lien, lien envoyé). **Accessibilité 100 et CLS 0 sur les 50 pages.**
- **SEO 86 sur les 12 pages à jeton** (réservation, gestion, annulation, appel annulé, lien qui ne vaut plus) : la seule cause, en plus du `noindex` voulu, est l'absence de meta description (constat n° 10).
- **404** : Lighthouse refuse par défaut une page en 404 ; mesurée avec `ignoreStatusCode`. SEO 71 (code 404 voulu, pas de meta description) et bonnes pratiques 96 (la console note le 404 du document) : causes inhérentes à une 404, rien à corriger (constat n° 11).
- **500** : pas mesurée (constat n° 12).
- **LCP mobile** : 0,8 à 0,9 s sur 42 pages ; **2,1 à 2,3 s sur l'immersion des services et les trois pages de service**, au-dessus du budget de 2,0 s (score de performance 99 malgré tout) : constat n° 9.
- **Avant LCP** : 40 à 280 Ko en mobile (budget 320), 122 à 348 Ko au bureau (budget 360 ; l'accueil, avec l'image des portes, est à 348 Ko, 12 Ko sous le budget).
- **TBT** : 0 à 10 ms en mobile (budget 150 ms).

### INP (interaction jusqu'à l'affichage suivant)

`scripts/inp.mjs` (nouveau) : Chromium, PerformanceObserver `event` (Event Timing, seuil de 16 ms), vraies entrées (toucher au téléphone, clic au bureau, clavier), téléphone 412 × 823 avec processeur ralenti quatre fois, bureau 1350 × 940. Pour chaque scénario, la plus longue interaction. Deux passages, valeurs identiques à 16 ms près ; le plus lent est retenu.

| Scénario | Page | Téléphone (CPU × 4) | Bureau |
|---|---|---|---|
| Menu mobile : ouvrir, puis Échap | `/fr/faq` | 32 ms | — |
| Entrée par besoin : choisir un service (lien) | `/fr` | 32 ms | 16 ms |
| Formulaire en étapes : besoin, Continuer, Continuer sans réponse (résumé d'erreurs), choix au clavier | `/fr/contact` | 32 ms | 40 ms |
| FAQ : ouvrir une question | `/fr/faq` | 32 ms | 48 ms |
| Suggestion de langue : fermer | `/fr/la-maison` | 32 ms | 48 ms |
| Bouton pause des vidéos | `/fr/services` | — (aucune vidéo en mobile) | 56 ms |
| Réservation : choisir un créneau, saisir le nom | `/fr/contact/appel/‹jeton›` | 32 ms | 64 ms |
| Gestion : « Déplacer l'appel » sans choix (réponse du serveur), puis un autre moment | `/fr/contact/appel/gerer/‹jeton›` | 40 ms | 40 ms |

✅ **INP de 64 ms au plus** (seuil 200 ms, visé < 100 ms).

### Clavier, page par page (tests durables)

`tests/e2e/clavier.spec.ts` (40 adresses FR et EN : les 36 pages publiques, les pages de suite, le lien qui ne vaut plus, la 404 ; bureau 1280 × 800 et téléphone 390 × 844) et `tests/e2e/clavier-reservation-parcours.spec.ts` (réservation, gestion, annulation, appel annulé, FR et EN, avec et sans JavaScript, projet `reservation`). Sur chaque page, tabulation jusqu'au retour au premier arrêt, et pour chaque arrêt :

| Contrôle | Résultat |
|---|---|
| Aucun piège (2.1.2) : la tabulation revient au premier arrêt | ✅ partout |
| Lien d'évitement en premier (2.4.1), et il mène au contenu (`#contenu` focalisé, l'arrêt suivant est dans `<main>`) | ✅ partout (la 404 globale n'a ni en-tête ni lien d'évitement, voulu) |
| Ordre logique (2.4.3) : aucun `tabindex` positif, jamais de retour en arrière dans le document, ordre en-tête, contenu, pied de page, puis suggestion de langue et barre mobile | ✅ partout |
| Anneau de 3 px sur chaque arrêt (2.4.7) | ✅ partout |
| Focus jamais masqué (2.4.11) : centre et coins à l'écran non recouverts | ✅ partout |
| Cibles ≥ 48 × 48 px (exigence du projet ; ligne entière pour un bouton radio ou une case ; liens dans une phrase exemptés, comme au critère 2.5.8) | ✅ partout |
| Sans JavaScript (accueil, contact, FAQ, services, Territoires ; pages à jeton) | ✅ ; menu mobile (`<details>`) ouvert et fermé au clavier, ses liens au focus visible |

### axe, reflux, zoom, mouvement réduit, pause

| Contrôle | Méthode | Résultat |
|---|---|---|
| axe WCAG 2.2 AA, pages de la 3.11 | `clavier-reservation-parcours.spec.ts` (8 pages à jeton) ; `tests/a11y/pages.spec.ts` (+ lien et lien de gestion qui ne valent plus) | ✅ 0 violation, dont l'annulation en anglais et la page d'un appel annulé, qui n'étaient pas couvertes. La page d'un appel au coffre (`/coffre/appels/<id>`) l'est déjà par `reservation-parcours.spec.ts` (compte de test TOTP) |
| Reflux (1.4.10) | `tests/e2e/reflux-mouvement.spec.ts` : 320 × 800, page parcourue de haut en bas, 38 adresses ; pages à jeton à 320 px | ✅ aucun défilement en largeur |
| Zoom 200 % (1.4.4) | 1280 × 800 à 200 % = 640 × 400, 38 adresses | ✅ aucun défilement en largeur |
| Mouvement réduit (2.3.3) | `prefers-reduced-motion: reduce`, page parcourue : aucun texte rendu invisible (opacité effective), aucune animation en cours, aucune vidéo demandée ni en lecture | ✅ 38 adresses (les `<video>` de l'immersion des services restent dans la page, vides et à l'arrêt) |
| Pause (2.2.2) | Bureau : toute vidéo en boucle ou de plus de 5 s a un bouton pause nommé et visible | ✅ ; l'ouverture des portes de l'accueil (V10, 5 s, jouée une fois) en est dispensée, comme prévu (`OuverturePortes.tsx`) |

**Correction** : image LCP des pages de service chargée tout de suite, en priorité haute (constat n° 9). **Tests ajoutés** : `tests/e2e/clavier.spec.ts`, `tests/e2e/clavier-reservation-parcours.spec.ts`, `tests/e2e/reflux-mouvement.spec.ts`, `tests/e2e/support/clavier.ts` ; trois adresses de plus dans `tests/a11y/pages.spec.ts`. **Outils** : `scripts/inp.mjs`, colonne « avantLcp » et `.lighthouse/resume.json` dans `scripts/lighthouse.mjs`.

**Pas testé (reste manuel)** : VoiceOver (macOS et iOS), NVDA, appareils mobiles réels (dont le constat n° 4 et le n° 8), tests utilisateurs (5.4) ; page 500 (constat n° 12).

## 1. Matrice de tests

Une ligne par page et par langue. ✅ conforme · ⛔ non conforme (avec lien vers le constat) · — non applicable.

| Page | Langue | axe (CI) | Lighthouse A11y | Clavier | VoiceOver (macOS / iOS) | NVDA (Windows) | Zoom 200 % | Texte agrandi | Reduced-motion | Mobile réel | Date | Testé par |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Banc d'essai `/demo` (interne, story 1.2) | FR | ✅ 0 violation | 100 (mobile et desktop) | ✅ ordre logique, focus visible sur lien, bouton, champs, liste | non testé | non testé | ✅ 720 px sans débordement | non testé | — (aucune animation) | non testé | 15/10/2026 | Claude (automatisé) |
| Accueil provisoire (story 1.1) | FR | ✅ 0 violation | 100 | — (aucun élément interactif) | non testé | non testé | — | non testé | — | non testé | 15/10/2026 | Claude (automatisé) |
| Accueil (entrée par besoin) | FR | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ⚠️ [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Accueil (entrée par besoin) | EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ⚠️ [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Services (immersion) | FR / EN | ✅ 0 violation | 100 | ✅ après [n° 2](#3-constats) | non testé | non testé | ✅ | ⚠️ [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Services · conciergerie | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ⚠️ FR [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Services · grand âge | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Services · enfants | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| La Maison | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Territoires | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ (carte : [n° 5](#3-constats)) | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| FAQ | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Comment ça se passe, langage simple | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Notre indépendance | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ⚠️ [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Contact (+ `?service=`) | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ⚠️ FR [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Confirmation, 404 | FR / EN | ✅ 0 violation | 100 (404 : SEO 71, [n° 11](#3-constats)) | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Mentions légales, confidentialité, accessibilité | FR / EN | ✅ 0 violation | 100 | ✅ après [n° 1](#3-constats) | non testé | non testé | ✅ | ⚠️ confidentialité FR [n° 4](#3-constats) | ✅ | non testé | 19/11/2026 | Claude (automatisé) |
| Demande de lien, lien envoyé, merci | FR / EN | ✅ 0 violation | 100 | ✅ | non testé | non testé | ✅ | ✅ | ✅ | non testé | 01/12/2026 | Claude (automatisé) |
| Réservation d'appel `/contact/appel/<jeton>` (3.10) | FR / EN | ✅ 0 violation | 100 (SEO 86 : [n° 10](#3-constats)) | ✅ avec et sans JavaScript | non testé | non testé | ✅ 320 px | non testé | — (aucune animation) | non testé | 01/12/2026 | Claude (automatisé) |
| Gestion d'un appel, annulation, appel annulé `/contact/appel/gerer/<jeton>` (3.11) | FR / EN | ✅ 0 violation | 100 (SEO 86 : [n° 10](#3-constats)) | ✅ avec et sans JavaScript | non testé | non testé | ✅ 320 px | non testé | — (aucune animation) | non testé | 01/12/2026 | Claude (automatisé) |
| Lien qui ne vaut plus (réservation ou gestion) | FR / EN | ✅ 0 violation | 100 (SEO 86 : [n° 10](#3-constats)) | ✅ | non testé | non testé | ✅ | non testé | ✅ | non testé | 01/12/2026 | Claude (automatisé) |
| 500 (`error.tsx`, `global-error.tsx`) | FR / EN | non mesuré ([n° 12](#3-constats)) | non mesuré | non testé | non testé | non testé | non testé | non testé | — | non testé | — | — |

## 2. Points de contrôle spécifiques

| Critère | Exigence du projet | Résultat |
|---|---|---|
| 1.4.3 / 1.4.6 Contraste | Texte courant ≥ 7:1 ; paires du tableau `docs/design-tokens.md` §2.2 uniquement | Ratios recalculés au build sur `/demo` (15/10/2026), identiques à `contrast-check.mjs` : encre/ivoire 14,33 ; sapin/ivoire 10,56 ; ivoire-80/sapin 7,37 ; encre-68/ivoire 5,34. Aides de champ et sous-libellés passés en encre (AAA) après relecture DA |
| 1.4.4 / 1.4.10 Agrandissement, reflux | 200 % et 320 px de large sans perte | `/demo` : aucun débordement à 320 et 720 px ; le tableau des contrastes défile dans une zone focalisable en mobile. 19/11/2026 : 34 adresses sans débordement à 320 et 640 px (§0 bis) |
| 1.4.11 Contraste des composants | Lignes de champs, focus, bordures ≥ 3:1 | 19/11/2026 : filet des champs ≈ 5,3:1, radios et cases natifs ≈ 3,9:1, anneau sapin sur ivoire 10,56:1, champagne sur sapin 6,47:1 |
| 1.4.12 Espacement du texte | Aucune perte avec les espacements du critère | 19/11/2026 : ✅ 34 adresses à 390 px |
| 2.1.1 / 2.1.2 Clavier, pas de piège | Y compris scrollytelling, menu mobile, vidéo | 19/11/2026 : ✅ parcours complet de chaque page jusqu'au retour au début, à 1280 et 390 px. 01/12/2026 : ✅ en tests durables, pages à jeton comprises, avec et sans JavaScript |
| 2.2.2 Pause | Bouton pause sur toute vidéo de plus de 5 s | 19/11/2026 : ✅ bouton présent et nommé sur l'immersion des services et les pages de service. 01/12/2026 : ✅ toutes les pages (`reflux-mouvement.spec.ts`) ; l'ouverture des portes de l'accueil (5 s, une fois) en est dispensée |
| 2.3.3 / reduced-motion | Version statique complète (photo + texte) | 19/11/2026 : ✅ aucune animation en cours, aucune vidéo |
| 2.4.1 Lien d'évitement | « Aller au contenu » en premier élément focalisable | 19/11/2026 : ✅ premier arrêt partout (sauf la 404 statique, sans en-tête), 153 × 48 px au focus |
| 2.4.3 Ordre du focus | Entrée par besoin → focus sur le titre de la scène choisie | 01/12/2026 : ✅ ordre en-tête, contenu, pied de page sur 40 adresses et 8 pages à jeton, sans `tabindex` positif ni retour en arrière (`clavier.spec.ts`) |
| 2.4.7 / 2.4.11 Focus visible et non masqué | Anneau 3 px ; jamais caché par l'en-tête, le mini-menu ou la barre mobile | 19/11/2026 : ✅ après correction des constats n° 1 et 2, suggestion de langue affichée ; test `focus-non-masque.spec.ts` |
| 2.5.8 Taille des cibles | ≥ 48 px (exigence projet, au-delà du minimum de 24 px) ; entrées mobiles ≥ 56 px | Composants de base mesurés : lien 48, bouton 52, champs 48, lignes d'entrée 85 à 97 px. 19/11/2026 : « Close » de la suggestion de langue porté à 48 px de large (constat n° 3) ; radios natifs de 24 px dans une ligne cliquable ≥ 48 px |
| 3.1.1 / 3.1.2 Langue | `<html lang>` correct ; `lang` sur les liens FR · EN | 19/11/2026 : ✅ |
| 3.2.6 Aide cohérente | Contact au même endroit sur chaque page | 19/11/2026 : ✅ en-tête (même position) et pied de page |
| 3.3.1 / 3.3.3 Erreurs | Messages près du champ, résumé en tête, focus sur le résumé | |
| 3.3.7 Pas de ressaisie | Valeurs conservées en cas d'erreur ou d'échec d'envoi | |
| 4.1.2 Nom, rôle, valeur | Liens d'entrée = vrais liens ; vidéo `aria-hidden` ; bouton pause nommé | |

## 3. Constats

| # | Date | Page | Critère | Constat | Gravité | Statut | Story |
|---|---|---|---|---|---|---|---|
| 1 | 19/11/2026 | `/fr/confidentialite` (1280 × 800) | 2.4.11 | Le sommaire collant, plus haut que la fenêtre, donnait le focus à ses trois derniers liens hors de l'écran, sans défilement possible | Important | Corrigé : sommaire limité à la place libre, qui défile seul (`sommaire-collant`, aussi sur La Maison) | 5.3 |
| 2 | 19/11/2026 | `/fr/services` (bureau, suggestion de langue affichée) | 2.4.11 | Le bouton pause de l'immersion, au pied de la scène collante, était entièrement masqué par la suggestion de langue | Important | Corrigé : bouton remonté de la hauteur du bandeau (`translate`, CLS 0) ; même protection pour le bouton des pages de service | 5.3 |
| 3 | 19/11/2026 | Toutes les pages, langue du navigateur différente | 2.5.8 (exigence 48 px du projet) | « Close » de la suggestion de langue mesurait 39 px de large (le minimum AA de 24 px était tenu) | Mineur | Corrigé | 5.3 |
| 4 | 19/11/2026 | Accueil, services, contact FR, Notre indépendance, conciergerie FR, confidentialité FR (390 px) | Au-delà de 1.4.4 | Avec le texte du navigateur à 200 % sur un téléphone, la page défile en largeur : un mot long d'un titre ne tient pas (« Accompagnement » en `title-h2`, 481 px), et le menu fermé déborde. Rien à 150 % | Mineur | **Corrigé le 20/11/2026** (D73) : coupure sans tiret des mots trop longs pour la ligne (`overflow-wrap: anywhere` sur `body`), sans césure ; plus aucun défilement en largeur sur les 36 pages publiques FR et EN (test `titres-texte-agrandi.spec.ts`), affichage normal inchangé (captures identiques). Le menu fermé n'était pas en cause (relevé du 20/11, §0 ter). À revoir sur un vrai téléphone | 5.3 |
| 5 | 19/11/2026 | `/fr/territoires`, `/en/where-we-work` (320 px) | — (visuel) | Étiquettes de la carte qui se chevauchent (« Suisse » sur une autre). La carte est `aria-hidden` et les pays sont repris en texte juste au-dessus : aucune information perdue | Mineur | Ouvert | 5.3 |
| 6 | 20/11/2026 | `/fr/territoires`, `/en/where-we-work` (1280 × 800 et 1280 × 1024 à 400 %, soit 320 px à l'horizontale) | 1.4.10 | La page défilait de 15 px en largeur : à l'horizontale, la carte et le texte passaient en deux colonnes de 128 px, trop étroites pour « Luxembourg » et « Switzerland ». La pré-passe ne mesurait 320 px qu'en portrait | Important | Corrigé le 20/11/2026 : deux colonnes à l'horizontale seulement dès 568 px de large (35,5 rem) ; une colonne en dessous (test dans `territoires-carte.spec.ts`) | 5.3 |
| 7 | 20/11/2026 | `/fr/contact/appel`, `/en/contact/call` (Lighthouse) | — (seuil SEO du projet) | SEO à 86 : pas de meta description (aussi `/contact/appel/envoye`, `/contact/call/sent`, `/contact/merci`), pages en `noindex` | Mineur | **Corrigé le 20/11/2026** : descriptions FR et EN ajoutées (`metaDescription` de `BookingLink.request`, `BookingLink.sent`, `ContactThanks`), en brouillon jusqu'à la validation de Cat (choix de Sady) ; Lighthouse SEO 100 sur ces pages ; test dans `seo.spec.ts` | 5.3 |
| 8 | 20/11/2026 | `/en/the-house`, `/fr/la-maison` | — (rendu) | Le prénom « Catriona », isolé dans un `<span data-nosnippet>`, s'affiche parfois avec un dessin différent du reste de la phrase sur les captures de Chromium, d'une capture à l'autre ; même police et même largeur mesurées à chaque fois | Mineur | Ouvert : à vérifier dans Safari et Chrome réels | 5.3 |
| 9 | 01/12/2026 | Pages de service et immersion des services, FR et EN (Lighthouse mobile) | — (budget LCP ≤ 2,0 s, `docs/architecture.md` §8) | (a) L'image des pages de service, élément LCP au bas du premier écran en mobile, était en `loading="lazy"` et en priorité basse (audit `lcp-discovery-insight` en échec) ; LCP mobile 2,1 à 2,8 s. (b) Après correction, LCP mobile encore de 2,1 à 2,3 s (performance 99) : la simulation de Lighthouse (4G lente) compte avant l'affichage de l'image le JavaScript initial, **≈ 196 Ko transférés** sur toutes les pages (React DOM ≈ 73 Ko, moteur de Next.js ≈ 47 Ko, le reste du site), pour un budget de 100 Ko gzip. Les pages sans image LCP restent à 0,8 à 0,9 s | Mineur | (a) **Corrigé** : `priority` sur l'image de `SceneService` quand le titre est en h1 (page de service), sans changement visuel. (b) **Arbitré (D82, 01/12/2026)** : budget LCP relevé à 2,5 s sur mobile (visé 2,0 s sur les pages de texte) et budget JavaScript compté hors cadre ; pas de story d'allègement. Constat d'origine : le budget JavaScript de 100 Ko n'est pas tenable avec Next.js 16 et React 19 seuls (≈ 120 Ko) ; soit relever le budget (et celui du LCP des pages à image), soit chercher à réduire le JavaScript du site (story à part) | 5.3 |
| 10 | 01/12/2026 | Pages à jeton : `/contact/appel/<jeton>`, `/contact/appel/gerer/<jeton>` (et `/annuler`), lien qui ne vaut plus, FR et EN | — (seuil SEO du projet) | SEO 86 : pas de meta description. Ces pages sont personnelles, `noindex`, jamais dans le sitemap ni partagées (jeton dans l'adresse, référent réduit à l'origine) : la meta description n'y sert à rien pour la recherche | Mineur | **Arbitré (D82, 01/12/2026)** : ces pages personnelles en `noindex` sont exemptées du seuil SEO ; aucune description ajoutée. Constat d'origine : non corrigé, car il faudrait un texte nouveau (brouillon à faire valider par Cat, qui ferait monter `check:content`). Deux voies : des descriptions en brouillon, comme pour le n° 7 ; ou exempter du seuil SEO les pages personnelles à jeton | 5.3 |
| 11 | 01/12/2026 | 404 globale (`/fr/adresse-inconnue`, `/en/unknown-address`) | — | Lighthouse refuse par défaut d'auditer une page qui répond 404 ; avec `ignoreStatusCode` : performance et accessibilité 100, SEO 71 (code 404 et pas de meta description), bonnes pratiques 96 (erreur 404 du document en console) | — | Justifié : une 404 doit répondre 404 et n'est pas indexée ; rien à corriger | 5.3 |
| 12 | 01/12/2026 | Page 500 (`src/app/[locale]/error.tsx`, `src/app/global-error.tsx`) | — | Non mesurée : aucune page publique ne lève d'erreur à la demande sans modifier le code (les lectures de la base des pages à jeton rattrapent leurs erreurs ; un `SITE_URL` absent en production n'est journalisé que dans les métadonnées, la page s'affiche) | Mineur | Ouvert : à vérifier en préproduction, ou par un déclencheur réservé aux tests, à décider par Sady. Relecture du code : titre `h1`, bouton et liens à `min-h-touch`, deux langues | 5.3 |
