// Valeurs MET : 2024 Adult Compendium of Physical Activities (pacompendium.com),
// sauf la marche, tirée du Compendium 2011 (Ainsworth et al.). Code entre parenthèses.
// Calories estimées = MET × poids (kg) × durée (h).
window.ACTIVITIES = [
  { id: 'muscu', name: 'Musculation (séries 8-15 répétitions)', met: 3.5, src: '2024 · 02054' },
  { id: 'muscu-int', name: 'Musculation intense (lourd)', met: 6.0, src: '2024 · 02050' },
  { id: 'pdc', name: 'Poids du corps (pompes, squats…)', met: 3.0, src: '2024 · 02056' },
  { id: 'pdc-int', name: 'Poids du corps, haute intensité', met: 6.5, src: '2024 · 02057' },
  { id: 'circuit', name: 'Circuit training, modéré', met: 5.0, src: '2024 · 02035' },
  { id: 'hiit', name: 'HIIT intense (burpees, Tabata…)', met: 11.0, src: '2024 · 02214' },
  { id: 'course', name: 'Course à pied, allure libre', met: 10.5, src: '2024 · 12145' },
  { id: 'marche', name: 'Marche, allure modérée (~5 km/h)', met: 3.5, src: '2011 · 17190' },
  { id: 'marche-rapide', name: 'Marche rapide (~5,6 km/h)', met: 4.3, src: '2011 · 17200' },
  { id: 'velo', name: 'Vélo, général', met: 7.0, src: '2024 · 01014' },
  { id: 'velo-app', name: "Vélo d'appartement, général", met: 6.8, src: '2024 · 01200' },
  { id: 'spinning', name: 'Cours de spinning', met: 9.0, src: '2024 · 01270' },
  { id: 'elliptique', name: 'Elliptique, modéré', met: 5.0, src: '2024 · 02048' },
  { id: 'rameur', name: 'Rameur, modéré (<100 W)', met: 5.0, src: '2024 · 02071' },
  { id: 'corde', name: 'Corde à sauter', met: 11.0, src: '2024 · 02068' },
  { id: 'yoga', name: 'Yoga, général', met: 2.3, src: '2024 · 02175' },
  { id: 'pilates', name: 'Pilates, général', met: 2.8, src: '2024 · 02105' },
  { id: 'zumba', name: 'Zumba, cours', met: 6.5, src: '2024 · 02310' },
];

window.MEALS = [
  { id: 'breakfast', name: 'Petit-déjeuner', icon: '☕' },
  { id: 'lunch', name: 'Déjeuner', icon: '🥗' },
  { id: 'dinner', name: 'Dîner', icon: '🍲' },
  { id: 'snack', name: 'Collations', icon: '🍎' },
];

window.ACTIVITY_LEVELS = [
  { v: 1.2, name: 'Sédentaire', desc: 'Bureau, peu de marche' },
  { v: 1.375, name: 'Légèrement actif', desc: 'Marche régulière, sport 1-2×/sem.' },
  { v: 1.55, name: 'Actif', desc: 'Sport 3-5×/sem.' },
  { v: 1.725, name: 'Très actif', desc: 'Sport intense presque tous les jours' },
];

window.GOALS = [
  { id: 'lose', name: 'Perdre du poids', delta: -500 },
  { id: 'maintain', name: 'Maintenir mon poids', delta: 0 },
  { id: 'gain', name: 'Prendre du muscle', delta: 300 },
];
