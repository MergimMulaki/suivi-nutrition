# Suivi nutrition

Web app personnelle de suivi des calories, des repas et du sport. Elle s'installe sur l'écran d'accueil de l'iPhone.

- Journal : objectif du jour, anneau des calories restantes, macros, 4 repas, sport.
- Aliments : recherche Open Food Facts (produits suisses d'abord), scan du code-barres, création d'aliments perso.
- Coller depuis Claude : dans un repas, « Coller depuis Claude » ajoute les aliments calculés par Claude. Format, une ligne par aliment, valeurs pour la quantité mangée : `Nom | 120 g | 172 kcal | P 15 | G 1 | L 12`.
- Sport : estimation MET × poids × durée (Compendium of Physical Activities), remplaçable par le chiffre de la montre.
- Données stockées uniquement sur l'appareil ; export/import d'une sauvegarde JSON dans Profil.

Mise en ligne : GitHub Pages (Settings → Pages → Deploy from branch → main / root).
Installation iPhone : ouvrir l'adresse dans Safari → Partager → « Sur l'écran d'accueil ».

Crédits : Open Food Facts (ODbL), ZXing (Apache 2.0, voir vendor/ZXING-LICENSE).
