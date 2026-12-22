# Suivi nutrition

Web app personnelle de suivi des calories, des repas et du sport. Elle s'installe sur l'écran d'accueil de l'iPhone.

- Journal : calories restantes, protéines, glucides et lipides à manger, 4 repas (Matin, Midi, Soir, Collations), sport et poids.
- Journal en « collines » : chaque repas est une couche, d'autant plus épaisse qu'il apporte de calories. Toucher un repas noté ouvre sa liste.
- Ajout rapide : la fenêtre reste ouverte, « + » ajoute avec la dernière quantité, « Reprendre hier » recopie un repas. Favoris et repas types.
- Aliments : base suisse des valeurs nutritives (1216 aliments, hors connexion), produits de marque et code-barres via Open Food Facts, aliments perso.
- Coller depuis Claude : dans un repas, « Coller Claude » ajoute les aliments calculés par Claude. Format, une ligne par aliment, valeurs pour la quantité mangée : `Nom | 120 g | 172 kcal | P 15 | G 1 | L 12`.
- Sport : estimation MET × poids × durée (Compendium of Physical Activities), remplaçable par le chiffre de la montre.
- Résumé : calories par repas, courbe de poids, protéines et séances sur une semaine, un mois ou 3 mois. Toucher un jour de la semaine l'ouvre dans le Journal.
- Données stockées uniquement sur l'appareil ; sauvegarde et restauration JSON dans Profil.

Mise en ligne : GitHub Pages (Settings → Pages → Deploy from branch → main / root).
Installation iPhone : ouvrir l'adresse dans Safari → Partager → « Sur l'écran d'accueil ».

Crédits : Base de données suisse des valeurs nutritives V 7.1, OSAV (naehrwertdaten.ch), Open Food Facts (ODbL), ZXing (Apache 2.0, voir vendor/ZXING-LICENSE), police Gabarito (OFL 1.1, voir fonts/GABARITO-LICENSE).
