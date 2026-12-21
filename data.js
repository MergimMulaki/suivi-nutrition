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

// Matin / Midi / Soir : en Suisse romande, « dîner » désigne souvent le repas de midi.
window.MEALS = [
  { id: 'breakfast', name: 'Matin', icon: 'breakfast' },
  { id: 'lunch', name: 'Midi', icon: 'lunch' },
  { id: 'dinner', name: 'Soir', icon: 'dinner' },
  { id: 'snack', name: 'Collations', icon: 'snack' },
];

// Quotidien HORS séances de sport : les séances sont notées dans le journal et s'ajoutent au budget.
// Si la description parlait de sport, il serait compté deux fois (ici et dans le journal).
window.ACTIVITY_LEVELS = [
  { v: 1.2, name: 'Sédentaire', desc: 'Travail assis, peu de marche' },
  { v: 1.375, name: 'Légèrement actif', desc: 'Travail assis, marche ou vélo chaque jour' },
  { v: 1.55, name: 'Actif', desc: 'Travail debout ou beaucoup de déplacements à pied' },
  { v: 1.725, name: 'Très actif', desc: 'Travail physique (chantier, manutention)' },
];

// delta = écart de départ par rapport au maintien (kcal/jour), modifiable ensuite.
// prot = protéines de départ en g par kg de poids (ISSN 2017 : 1,4-2,0 g/kg/j pour les personnes
// qui s'entraînent ; jusqu'à 2,3-3,1 g/kg/j en déficit chez les pratiquants de musculation).
window.GOALS = [
  { id: 'lose', name: 'Perdre du poids', desc: 'Déficit calorique', delta: -500, prot: 1.8 },
  { id: 'recomp', name: 'Perdre du gras et prendre du muscle', desc: 'Déficit modéré, protéines élevées, musculation', delta: -300, prot: 2.0 },
  { id: 'maintain', name: 'Maintenir mon poids', desc: 'Manger autant que je dépense', delta: 0, prot: 1.6 },
  { id: 'gain', name: 'Prendre du muscle', desc: 'Léger surplus calorique', delta: 300, prot: 1.8 },
];

// Icônes au trait (style iOS), 24×24
window.ICONS = {
  journal: '<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18"/><path d="M10 8h5M10 12h5"/>',
  resume: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  profil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  breakfast: '<path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v3M4.9 8.9l2 2M19.1 8.9l-2 2"/>',
  lunch: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dinner: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  snack: '<path d="M12 7c-1-2-4-3-6-1.5S3 11 4.5 15s4 6 5.5 6 1.5-.7 2-.7 .5.7 2 .7 4-2 5.5-6S20 7 18 5.5 13 5 12 7z"/><path d="M12 7c0-2 1-3.5 3-4"/>',
  sport: '<path d="M12 2c1 3 4 5 4 9a4 4 0 0 1-8 0c0-2 1-3 1-3s.5 2 2 2c0-3-1-5 1-8z"/><path d="M8 15a4 4 0 0 0 8 0"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 8v8M10 8v8M13 8v8M17 8v8"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  spark: '<path d="M12 3l1.8 4.9L19 9.7l-5.2 1.8L12 16.5l-1.8-5L5 9.7l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  scale: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M8 9.5a6 6 0 0 1 8 0M12 12.5l1.5-3"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
};
