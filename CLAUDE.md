# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Projet

Web app personnelle (PWA) de suivi des calories, des repas et du sport, installée sur l'écran d'accueil d'un iPhone. Interface, commentaires et messages de commit en **français** (ton tutoiement dans l'UI). Formats de nombres et dates : `fr-CH`.

## Règle de communication

Le propriétaire du projet n'est pas développeur. **Avant chaque changement**, lui expliquer en français simple, sans jargon, ce qui va changer, pourquoi, et ce que ça change pour lui dans l'app. Si un terme technique est inévitable, l'expliquer en une phrase.

## Commandes

Aucun build, aucune dépendance npm, aucun test, aucun linter : HTML/CSS/JS vanilla servis tels quels.

- Lancer en local : `python3 -m http.server 8000` puis ouvrir `http://localhost:8000`. Le service worker ne s'enregistre qu'en `https:` (voir fin de `app.js`), donc pas de cache hors connexion en local.
- Vérifier la syntaxe après une modification : `node --check app.js && node --check data.js && node --check aliments-ch.js && node --check sw.js`.
- Tester dans un vrai navigateur : Playwright est disponible (`require('playwright')`), utile pour cliquer dans l'app et vérifier un rendu.
- Déploiement : GitHub Pages depuis `main` / racine. Un merge sur `main` met en ligne.

## Règle de mise à jour obligatoire

**À chaque changement d'un fichier servi, incrémenter `VERSION` dans `sw.js`** (`'v9'` → `'v10'`…) **et les quatre `?v=9` de `index.html`** (même numéro). La police (`fonts/gabarito.woff2?v=1`) ne change jamais : son numéro reste à 1 dans `index.html`, `style.css` et `sw.js`. Sinon les iPhones gardent l'ancien cache, ou mélangent la nouvelle page et l'ancien `app.js` : écran vide. À partir de la v8, `page()` dans `sw.js` n'affiche une nouvelle page que si tous ses fichiers `?v=` sont arrivés, et un fichier `?v=` déjà gardé n'est plus jamais redemandé : sans nouveau numéro, la modification n'apparaît pas ; le bouton caché `#askfab` de `index.html` protège le passage depuis la v7 : le garder tant qu'un téléphone peut encore avoir la v7. Si un nouveau fichier doit marcher hors connexion, l'ajouter à `SHELL`.

## Relecture après chaque modification

Après tout changement de code, lancer le sous-agent `relecteur-app` (`.claude/agents/relecteur-app.md`, lecture seule) avant d'annoncer que c'est terminé, puis corriger ou expliquer chaque problème signalé.

## Architecture

Scripts chargés en `defer` dans cet ordre : `vendor/zxing.min.js` → `data.js` → `aliments-ch.js` → `app.js`.

- **`data.js`** : constantes globales sur `window` (`ACTIVITIES` avec valeurs MET sourcées du Compendium, `MEALS`, `ACTIVITY_LEVELS`, `GOALS`, `ICONS` en tracés SVG 24×24, `HILLS` : contour de chaque colline). Toute nouvelle valeur chiffrée doit garder sa source en commentaire, comme les existantes.
- **`aliments-ch.js`** : `FOODS_CH`, les 1216 aliments génériques de la Base de données suisse des valeurs nutritives (OSAV, version et source en tête de fichier). Ne pas modifier les valeurs à la main ; la source doit rester citée dans l'app (fiche et Profil).
- **`app.js`** : toute la logique, découpée en sections `/* ============ Titre ============ */`. Pas de framework : chaque écran est une fonction `renderX()` qui remplace `#app.innerHTML` par une template string, puis branche les événements. `render()` aiguille entre onboarding (si `S.profile` est vide), Journal, Résumé et Profil.
- **Style « Collines »** : chaque repas est une couche (`.hill`), Matin en bas, dont l'épaisseur suit ses kcal ; la pile entière vaut le budget du jour (`hillHeights()`, `mealHill()`, `hillArt()`). Même principe dans Résumé (`relief()`, `smooth()`) et dans Profil (`planHills()`). Toucher une couche notée ouvre la liste du repas (`openMeal()`), toucher une couche vide ouvre l'ajout ; la vague qui dépasse compte pour sa propre couche (`wireEdges()`). Maquette de référence : `maquettes/collines.html`.
- **Animations** : `render()` recrée tout l'écran, donc les transitions CSS ne jouent pas. `move()` anime après coup, et ne fait rien si le téléphone demande de réduire les animations. Dans le Journal, `drawn` (ce qui est à l'écran) et `seen` (ce que tu as déjà vu) sont comparés par `playJournal()` ; feuille ouverte, l'animation attend sa fermeture. Changer d'onglet avec `showTab()`.
- **Feuilles (bottom sheets)** : `openSheet(title, html, { back, onClose, tall, redraw })` / `closeSheet()` sur `#sheet`. `back` affiche la flèche de retour, `redraw` redessine la feuille après « Annuler ». Toutes les saisies passent par là. `title` est inséré tel quel : l'échapper avec `esc()` s'il vient de l'utilisateur ou d'Open Food Facts.
- **Ajout à un repas** : `openAdd(meal)` crée `ses` (repas, date, recherche, entrées ajoutées) et `showAdd()` redessine la feuille ; `ses` vaut `null` dès que la feuille se ferme. Écrire avec `ses.date`, jamais avec `curDate`, pour ne pas changer de jour à minuit.
- **Annuler** : toute suppression appelle `toast(message, fonctionQuiAnnule)`.
- **Passage de minuit** : `rollDay()` avance `curDate` quand l'app reste ouverte ; il attend la fin d'une saisie en cours. Après plus d'une heure en arrière-plan, il revient toujours à aujourd'hui.
- **`style.css`** : variables CSS dans `:root` et `:root[data-theme="dark"]`. Utiliser les variables (`--brand`, `--ink`, `--block`, `--hill1` à `--hill4`…), jamais de couleurs en dur, pour que le mode sombre suive. Une seule famille de verts, plus `--alert` ; pas d'autre couleur sans l'accord du propriétaire. Pas de `color-mix()` : les iPhone avant iOS 16.2 ne le connaissent pas. `--bg` est répété dans `index.html` et `manifest.webmanifest`. Le thème est appliqué avant le premier affichage par le script inline de `index.html` ; garder ce script et `applyTheme()` (dans `app.js`) synchrones.

### État et données

- Un seul objet global `S`, stocké en JSON dans `localStorage['suivi-nutrition-v1']` via `save()`. Forme : `{ profile, foods, recents, diary, weights, plans, qty, favs, combos }`. `S` est rempli par `load()` tout en bas de `app.js`.
  - `foods` : aliments connus, indexés par `id` (`off:<code>` pour Open Food Facts, `ch:<id>` pour la base suisse, `me:<uid>` pour les aliments perso ou corrigés). Valeurs **pour 100 g** : `kcal, prot, carbs, fat`, plus `serving` éventuel.
  - `diary[YYYY-MM-DD]` : `{ meals: { breakfast, lunch, dinner, snack }, sport: [] }`. Une entrée de repas contient une **copie** de l'aliment (`entry.food`) et `entry.grams`. Modifier ou supprimer un aliment ne change donc pas les anciennes entrées, sauf si le code met à jour l'entrée explicitement (« Modifier l'aliment » depuis le journal, via `{ entry, meal, date }`). Un aliment corrigé garde l'id d'origine dans `from` ; `cardOf()` donne la fiche actuelle (base de « Modifier l'aliment »), `latest()` / `refreshed()` la fiche corrigée à la main pour « Reprendre hier » et « Garder comme repas type ». Écrire une fiche avec `setCard()` : les repas types suivent.
  - `weights` : `[{ date, kg }]` ; `currentWeight()` prend le plus récent. Passer par `setWeights()`.
  - `plans` : `[{ from, kcal, prot, carbs, fat, addSport }]`, l'historique des objectifs. Un jour passé garde le sien (`goalFor(k)`). Appeler `recordPlan()` avant `save()` après tout changement de profil ou de poids.
  - `qty` : dernière quantité mangée par aliment. `favs` : ids favoris. `combos` : repas types `[{ id, name, items: [{ food, grams }] }]`.
- `day(k)` crée le jour s'il n'existe pas ; `peekDay(k)` lit sans créer (à utiliser pour l'affichage).
- Changement de format : l'ajouter dans `migrateState()` (ou `migrate()` pour le profil), appelé au chargement et à la restauration, sans casser les sauvegardes JSON existantes (export/import dans Profil).
- Données illisibles au chargement : l'original est copié dans `suivi-nutrition-v1-secours` (puis `-secours-2` pour la plus récente) avant tout nouvel enregistrement ; « Envoyer la copie de secours » l'exporte.
- Enregistrement refusé par le téléphone : `save()` renvoie `false`, affiche le bandeau `#savebar` et remplace le message de réussite. Toujours appeler `save()` **avant** `toast()`.
- Le choix du thème est dans une clé séparée (`suivi-nutrition-theme`, absente en mode auto), hors sauvegarde JSON.

### Calculs (à ne pas modifier sans source)

- Métabolisme de base : Mifflin-St Jeor (`bmrOf`). Maintien = BMR × niveau d'activité, ou saisi à la main (`maintMode`).
- Objectif = maintien + `delta` (négatif = déficit). Protéines = `protPerKg` × poids ; lipides = 30 % des kcal ; glucides = le reste (`targets()`).
- Sport en dépense **nette** : `(MET − 1) × kg × h` (`netKcal`), car le repos est déjà dans le maintien. Pas → minutes à 100 pas/min, 3 MET.
- Les niveaux d'activité décrivent le quotidien **hors sport** : le sport du journal s'ajoute au budget si `profile.addSport`. Ne pas réintroduire de séances dans ces descriptions (double comptage, corrigé dans un commit précédent).

### Services externes

- **Open Food Facts** : seulement à la demande (bouton ou touche « rechercher »), car le service limite les recherches. Recherche sur `ch.openfoodfacts.org` d'abord, complétée par `world` si moins de 5 résultats ; code-barres via ZXing (`vendor/`). `fromOFF()` convertit les kJ en kcal si besoin. Les requêtes externes ne passent pas par le cache du service worker.
- **Claude, sans API** : « Demander à Claude » copie un contexte texte (`contextText()`) dans le presse-papiers et ouvre `claude.ai/new`. « Coller depuis Claude » lit des lignes `Nom | 120 g | 172 kcal | P 15 | G 1 | L 12` (valeurs pour la quantité mangée, `parseClaude()`) et les reconvertit en valeurs pour 100 g. Si ce format change, mettre à jour ensemble le parseur, le texte d'aide de la feuille et le README.

## Données

Tout reste sur l'appareil (`localStorage`). Pas de serveur, pas de compte, pas de clé d'API à ajouter.
