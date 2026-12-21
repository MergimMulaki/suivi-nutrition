# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projet

Web app personnelle (PWA) de suivi des calories, des repas et du sport, installée sur l'écran d'accueil d'un iPhone. Interface, commentaires et messages de commit en **français** (ton tutoiement dans l'UI). Formats de nombres et dates : `fr-CH`.

## Règle de communication

Le propriétaire du projet n'est pas développeur. **Avant chaque changement**, lui expliquer en français simple, sans jargon, ce qui va changer, pourquoi, et ce que ça change pour lui dans l'app. Si un terme technique est inévitable, l'expliquer en une phrase.

## Commandes

Aucun build, aucune dépendance npm, aucun test, aucun linter : HTML/CSS/JS vanilla servis tels quels.

- Lancer en local : `python3 -m http.server 8000` puis ouvrir `http://localhost:8000`. Le service worker ne s'enregistre qu'en `https:` (voir fin de `app.js`), donc pas de cache hors connexion en local.
- Vérifier la syntaxe après une modification : `node --check app.js && node --check data.js && node --check sw.js`.
- Tester dans un vrai navigateur : Playwright est disponible (`require('playwright')`), utile pour cliquer dans l'app et vérifier un rendu.
- Déploiement : GitHub Pages depuis `main` / racine. Un merge sur `main` met en ligne.

## Règle de mise à jour obligatoire

**À chaque changement d'un fichier servi, incrémenter `VERSION` dans `sw.js`** (`'v7'` → `'v8'`…). Sinon les iPhones gardent l'ancien cache. Si un nouveau fichier doit marcher hors connexion, l'ajouter à `SHELL`.

## Architecture

Quatre fichiers, chargés en `defer` dans cet ordre : `vendor/zxing.min.js` → `data.js` → `app.js`.

- **`data.js`** : constantes globales sur `window` (`ACTIVITIES` avec valeurs MET sourcées du Compendium, `MEALS`, `ACTIVITY_LEVELS`, `GOALS`, `ICONS` en tracés SVG 24×24). Toute nouvelle valeur chiffrée doit garder sa source en commentaire, comme les existantes.
- **`app.js`** : toute la logique, découpée en sections `/* ============ Titre ============ */`. Pas de framework : chaque écran est une fonction `renderX()` qui remplace `#app.innerHTML` par une template string, puis branche les événements. `render()` aiguille entre onboarding (si `S.profile` est vide), Journal, Résumé et Profil.
- **Feuilles (bottom sheets)** : `openSheet(title, html, onClose)` / `closeSheet()` sur `#sheet`. Toutes les saisies (recherche d'aliment, portion, création d'aliment, sport, coller depuis Claude, demander à Claude) passent par là. `title` est inséré tel quel : l'échapper avec `esc()` s'il vient de l'utilisateur ou d'Open Food Facts.
- **`style.css`** : variables CSS dans `:root` et `:root[data-theme="dark"]`. Utiliser les variables (`--brand`, `--ink`, `--sand`…), jamais de couleurs en dur, pour que le mode sombre suive. Le thème est appliqué avant le premier affichage par le script inline de `index.html` ; garder ce script et `applyTheme()` (dans `app.js`) synchrones.

### État et données

- Un seul objet global `S`, stocké en JSON dans `localStorage['suivi-nutrition-v1']` via `save()`. Forme : `{ profile, foods, recents, diary, weights }`.
  - `foods` : aliments connus, indexés par `id` (`off:<code>` pour Open Food Facts). Valeurs **pour 100 g** : `kcal, prot, carbs, fat`, plus `serving` éventuel.
  - `diary[YYYY-MM-DD]` : `{ meals: { breakfast, lunch, dinner, snack }, sport: [] }`. Une entrée de repas contient une **copie** de l'aliment (`entry.food`) et `entry.grams`. Modifier un aliment ne change donc pas les anciennes entrées, sauf si le code met à jour l'entrée explicitement (cas « Modifier l'aliment » depuis le journal, via `ctx = { meal, entry }`).
  - `weights` : `[{ date, kg }]` ; `currentWeight()` prend le plus récent.
- `day(k)` crée le jour s'il n'existe pas ; `peekDay(k)` lit sans créer (à utiliser pour l'affichage).
- Changement de format du profil : l'ajouter dans `migrate()` (appelé au chargement), sans casser les sauvegardes JSON existantes (export/import dans Profil).
- Le choix du thème est dans une clé séparée (`suivi-nutrition-theme`), hors sauvegarde JSON.

### Calculs (à ne pas modifier sans source)

- Métabolisme de base : Mifflin-St Jeor (`bmrOf`). Maintien = BMR × niveau d'activité, ou saisi à la main (`maintMode`).
- Objectif = maintien + `delta` (négatif = déficit). Protéines = `protPerKg` × poids ; lipides = 30 % des kcal ; glucides = le reste (`targets()`).
- Sport en dépense **nette** : `(MET − 1) × kg × h` (`netKcal`), car le repos est déjà dans le maintien. Pas → minutes à 100 pas/min, 3 MET.
- Les niveaux d'activité décrivent le quotidien **hors sport** : le sport du journal s'ajoute au budget si `profile.addSport`. Ne pas réintroduire de séances dans ces descriptions (double comptage, corrigé dans un commit précédent).

### Services externes

- **Open Food Facts** : recherche sur `ch.openfoodfacts.org` d'abord, complétée par `world` si moins de 5 résultats ; code-barres via ZXing (`vendor/`). `fromOFF()` convertit les kJ en kcal si besoin. Les requêtes externes ne passent pas par le cache du service worker.
- **Claude, sans API** : « Demander à Claude » copie un contexte texte (`contextText()`) dans le presse-papiers et ouvre `claude.ai/new`. « Coller depuis Claude » lit des lignes `Nom | 120 g | 172 kcal | P 15 | G 1 | L 12` (valeurs pour la quantité mangée, `parseClaude()`) et les reconvertit en valeurs pour 100 g. Si ce format change, mettre à jour ensemble le parseur, le texte d'aide de la feuille et le README.

## Données

Tout reste sur l'appareil (`localStorage`). Pas de serveur, pas de compte, pas de clé d'API à ajouter.
