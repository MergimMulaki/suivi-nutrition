'use strict';

/* ============ Stockage ============ */
const KEY = 'suivi-nutrition-v1';
const blank = () => ({ profile: null, foods: {}, recents: [], diary: {}, weights: [], plans: [], qty: {}, favs: [], combos: [] });
let S = blank();        // remplacé par load() au démarrage, tout en bas du fichier
let brokenCopy = '';     // '' : tout va bien ; 'ok' : données illisibles mais copiées à part ; 'non' : copie impossible
let brokenRaw = null;    // données illisibles pas encore copiées : save() demande avant de les écraser
let justFailed = false;  // le dernier enregistrement vient d'échouer : pas de message de réussite

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    return migrateState(raw ? JSON.parse(raw) : {});
  } catch {
    // Données illisibles : garder l'original à part, sinon le prochain enregistrement l'écraserait.
    if (raw) { brokenCopy = keepBroken(raw) ? 'ok' : 'non'; if (brokenCopy === 'non') brokenRaw = raw; }
    return blank();
  }
}
// Deux copies de secours au maximum : la première et la plus récente.
const RESCUE = [KEY + '-secours', KEY + '-secours-2'];
function keepBroken(raw) {
  try {
    const first = localStorage.getItem(RESCUE[0]);
    if (first !== raw) localStorage.setItem(first ? RESCUE[1] : RESCUE[0], raw);
    return true;
  } catch { return false; }
}
function rescueCopies() {
  let list = []; try { list = RESCUE.map((k) => localStorage.getItem(k)); } catch {}
  return list.concat(brokenRaw).filter(Boolean);
}
// Questionnaire en cours de reprise : le profil est mis de côté (ob.prev), il ne doit ni s'enregistrer ni se sauvegarder vide.
const fullState = () => (!S.profile && ob && ob.prev ? { ...S, profile: ob.prev } : S);
function save() {
  if (brokenRaw) {
    if (!confirm('Tes anciennes données sont illisibles et n\'ont pas pu être copiées à part. Continuer les effacera. As-tu envoyé la copie de secours ?')) return saveState(false);
    brokenRaw = null;
  }
  try { localStorage.setItem(KEY, JSON.stringify(fullState())); return saveState(true); }
  catch {
    if (!save.warned) { save.warned = true; setTimeout(() => alert('Ton téléphone refuse d\'enregistrer (mémoire pleine ?). Touche « Sauvegarder » en haut de l\'écran avant de fermer l\'app.'), 50); }
    return saveState(false);
  }
}
// Bandeau visible tant que l'enregistrement échoue ; il disparaît dès qu'il remarche.
function saveState(ok) {
  $('#savebar').hidden = ok;
  if (ok) save.warned = false; else { justFailed = true; setTimeout(() => { justFailed = false; }, 0); }
  return ok;
}

// Complète une sauvegarde plus ancienne sans rien effacer.
function migrateState(s) {
  s = Object.assign(blank(), s);
  if (s.profile) s.profile = migrate(s.profile);
  const dates = Object.keys(s.diary).sort();
  dates.forEach((k) => {
    const d = s.diary[k];
    d.meals = Object.assign({ breakfast: [], lunch: [], dinner: [], snack: [] }, d.meals);
    d.sport = d.sport || [];
  });
  // Dernière quantité mangée de chaque aliment, retrouvée dans le journal
  if (!Object.keys(s.qty).length) dates.forEach((k) => Object.values(s.diary[k].meals).flat().forEach((e) => { s.qty[e.food.id] = e.grams; }));
  // Objectif en vigueur jusqu'ici : appliqué aux jours passés, faute d'historique plus ancien
  if (s.profile && !s.plans.length) s.plans = [{ from: '0000-01-01', ...planOf(s.profile, currentWeight(s)) }];
  return s;
}

// Profils créés avec la version 1 → nouveau format (maintien + écart + protéines/kg)
function migrate(p) {
  if (p.maintMode) return p;
  const g = GOALS.find((x) => x.id === p.goal) || GOALS[2];
  p.maintMode = p.kcalOverride ? 'manual' : 'calc';
  if (p.kcalOverride) p.maintManual = p.kcalOverride - g.delta;
  p.delta = g.delta; p.protPerKg = g.prot; p.addSport = true;
  delete p.kcal; delete p.kcalOverride; delete p.macroPct;
  return p;
}

/* ============ Outils ============ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (n) => Math.round(n || 0);
const r1 = (n) => Math.round((n || 0) * 10) / 10;
// Lit « 1 200 », « 1'200 » et « 80,5 »
const num = (v) => { const n = parseFloat(String(v).replace(/[\s'’]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const fmt = (n) => r0(n).toLocaleString('fr-CH');
const f1 = (n) => r1(n).toLocaleString('fr-CH', { maximumFractionDigits: 1 });
const plural = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
const dkey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dkey(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
function parseKey(k) { const [Y, M, D] = k.split('-').map(Number); return new Date(Y, M - 1, D); }
function shiftDate(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dkey(d); }
const frDate = (k, o) => parseKey(k).toLocaleDateString('fr-CH', o);

// undo : fonction qui annule l'action ; le bouton « Annuler » reste 6 secondes.
function toast(msg, undo) {
  const t = $('#toast');
  if (justFailed) { msg = 'Pas enregistré sur le téléphone'; undo = null; }
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Annuler</button>' : ''}`;
  t.hidden = false;
  if (undo) t.querySelector('button').onclick = () => { t.hidden = true; undo(); if (sheetRedraw) sheetRedraw(); };
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), undo ? 6000 : 2400);
}

function day(k) {
  if (!S.diary[k]) S.diary[k] = { meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, sport: [] };
  return S.diary[k];
}
function peekDay(k) { return S.diary[k] || { meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, sport: [] }; }

const sortedWeights = (s = S) => [...s.weights].sort((a, b) => a.date.localeCompare(b.date));
function currentWeight(s = S) {
  const w = sortedWeights(s).pop();
  return w ? w.kg : s.profile?.weight || 70;
}

/* ============ Calculs de l'objectif ============ */
// Métabolisme de base : équation de Mifflin-St Jeor.
function bmrOf(p, kg) { return 10 * kg + 6.25 * p.height - 5 * p.age + (p.sex === 'm' ? 5 : -161); }
// Maintien : soit calculé (BMR × niveau d'activité), soit saisi à la main.
function maintenanceOf(p, kg) { return p.maintMode === 'manual' ? num(p.maintManual) : r0(bmrOf(p, kg) * p.activity); }
function targets(p = S.profile, kg = currentWeight()) {
  const maint = maintenanceOf(p, kg);
  const kcal = r0(maint + num(p.delta));
  const prot = r0(num(p.protPerKg) * kg);
  const fat = r0((kcal * 0.3) / 9);                       // 30 % des calories
  const carbs = Math.max(0, r0((kcal - prot * 4 - fat * 9) / 4)); // le reste
  return { maint, kcal, prot, carbs, fat, bmr: r0(bmrOf(p, kg)) };
}

// Chaque jour passé garde l'objectif qu'il avait : S.plans = [{ from, kcal, prot, carbs, fat, addSport }].
function planOf(p, kg) {
  const { kcal, prot, carbs, fat } = targets(p, kg);
  return { kcal, prot, carbs, fat, addSport: !!p.addSport };
}
// À appeler après tout changement de profil ou de poids, avant save().
function recordPlan() {
  const now = planOf(S.profile, currentWeight()), last = S.plans[S.plans.length - 1];
  if (last && Object.keys(now).every((k) => last[k] === now[k])) return;
  if (last && last.from === today()) S.plans.pop();
  S.plans.push({ from: today(), ...now });
}
function goalFor(k) {
  if (k >= today() || !S.plans.length) return planOf(S.profile, currentWeight());
  let g = S.plans[0];
  S.plans.forEach((x) => { if (x.from <= k) g = x; });
  return g;
}

/* ============ Totaux ============ */
function entryValues(e) {
  const f = e.food, k = e.grams / 100;
  return { kcal: f.kcal * k, prot: f.prot * k, carbs: f.carbs * k, fat: f.fat * k };
}
function sumEntries(list) {
  return list.reduce((a, e) => { const v = entryValues(e); a.kcal += v.kcal; a.prot += v.prot; a.carbs += v.carbs; a.fat += v.fat; return a; },
    { kcal: 0, prot: 0, carbs: 0, fat: 0 });
}
function dayTotals(k) {
  const d = peekDay(k);
  const t = sumEntries(Object.values(d.meals).flat());
  t.sport = d.sport.reduce((a, s) => a + s.kcal, 0);
  t.goal = goalFor(k);
  t.budget = t.goal.kcal + (t.goal.addSport ? t.sport : 0);
  return t;
}

/* ============ Thème clair / sombre ============ */
// Choix gardé sur l'appareil, hors sauvegarde JSON. « Auto » : pas de choix enregistré, on suit le téléphone.
const THEME_KEY = 'suivi-nutrition-theme';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function savedTheme() { try { return localStorage.getItem(THEME_KEY); } catch { return null; } }
function currentTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const bar = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  $('meta[name="theme-color"]').setAttribute('content', bar);
  $('meta[name="color-scheme"]').setAttribute('content', t);
}
function setTheme(mode) {
  try { if (mode === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, mode); } catch {}
  applyTheme(mode === 'auto' ? (darkQuery.matches ? 'dark' : 'light') : mode);
}
darkQuery.addEventListener('change', (e) => { if (!savedTheme()) applyTheme(e.matches ? 'dark' : 'light'); });

/* ============ Navigation ============ */
let tab = 'journal';
let curDate = today();

$$('#tabbar button').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.tab)));

function render() {
  $('#app').classList.toggle('day', !!S.profile && tab === 'journal');
  if (!S.profile) { $('#tabbar').hidden = true; return renderOnboarding(); }
  $('#tabbar').hidden = false;
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $('#tabbar [data-tab=profil]').classList.toggle('alerted', backupDue());
  if (tab === 'journal') renderJournal();
  else if (tab === 'resume') renderResume();
  else renderProfil();
}
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  showTab(b.dataset.tab);
});
function showTab(t) { tab = t; seen = null; render(); window.scrollTo(0, 0); }

const askBtn = () => `<button class="tap ask" type="button" aria-label="Demander à Claude">${icon('spark')}</button>`;
document.addEventListener('click', (e) => { if (e.target.closest('.ask')) openAsk(); });

// Passage de minuit : l'app reste ouverte des jours en arrière-plan sur iPhone.
// Sans cela, un petit-déjeuner noté le matin partirait sur la veille.
let seenDay = today(), hiddenAt = 0;
function rollDay() {
  if (document.hidden) return; // app en arrière-plan : on attend ton retour, pour savoir combien de temps tu es parti
  const away = hiddenAt && Date.now() - hiddenAt >= 3600000, open = !$('#sheet').hidden;
  if (today() === seenDay && !(away && curDate !== today())) return;
  if (open && !away) return; // saisie en cours (aller-retour rapide vers Claude, par exemple) : on attend qu'elle soit finie
  // App laissée plus d'une heure en arrière-plan : on revient à aujourd'hui, même si un ancien jour était affiché.
  if (away || curDate === seenDay) curDate = today();
  seenDay = today();
  if (open) closeSheet(); // une saisie laissée sur un ancien jour partirait à la mauvaise date
  if (S.profile) render();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now(); else { rollDay(); hiddenAt = 0; }
});
window.addEventListener('pageshow', rollDay);
window.addEventListener('focus', rollDay);
setInterval(rollDay, 20000);

/* ============ Éléments communs ============ */
function segmented(id, opts, val) {
  return `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
// Grand chiffre : une case fixe par caractère, pour que rien ne tremble quand il défile.
const digits = (n) => [...fmt(n)].map((c) => `<i${/\d/.test(c) ? (c === '1' ? ' class="un"' : '') : ' class="sp"'}>${c}</i>`).join('');
const bigNumber = (n) => `<span class="n" aria-hidden="true">${digits(n)}</span><span class="sr">${fmt(n)}</span>`;

/* Collines : le contour d'une couche déborde sur celle du dessus ; répété vers le bas, il donne les lignes de niveau. */
const EDGE = 26, OVERLAP = 18;
function hillArt(id, h) {
  const lines = [...Array(Math.ceil(h / 15) + 1)].map((_, i) => `<path transform="translate(0 ${i * 15 - 10})" d="${HILLS[id]}"/>`).join('');
  return `<svg class="edge" viewBox="0 0 393 ${EDGE}" preserveAspectRatio="none" aria-hidden="true"><path d="${HILLS[id]}V${EDGE}H0Z"/></svg><svg class="lines" viewBox="0 0 393 ${r0(h)}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>`;
}
// La vague dépasse sur la couche du dessus : la toucher vaut toucher sa propre couche.
// Le dessin reste hors du bouton : Safari peut couper ce qui dépasse d'un bouton.
const wireEdges = () => $$('.edge path').forEach((p) => p.onclick = () => { const b = p.closest('.hill').querySelector('.all'); if (b) b.click(); });

/* Animations : seulement ce qui vient de changer, et rien si le téléphone demande de réduire les animations. */
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
function move(el, frames, o) { if (el && el.animate && !calm.matches) el.animate(frames, { fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)', ...o }); }
const drawLines = (list, duration, delay) => list.forEach((p, i) => move(p, [{ strokeDasharray: '0 460' }, { strokeDasharray: '460 0' }], { duration, delay: delay + (i % 6) * 25, easing: 'ease-out' }));
function countTo(el, from, to, ms) {
  if (!el || calm.matches || from === to) return;
  const t0 = performance.now();
  (function step(t) {
    if (!el.isConnected) return;
    const x = Math.min(1, Math.max(0, (t - t0) / ms));
    el.innerHTML = digits(Math.abs(from + (to - from) * (1 - (1 - x) ** 3)));
    if (x < 1) requestAnimationFrame(step);
  })(t0);
}

function deltaLabel(goal) { return goal === 'gain' ? 'Surplus' : 'Déficit'; }
function belowBmrWarning(t) {
  return t.kcal < t.bmr
    ? `<p class="warn">Ton objectif (${fmt(t.kcal)} kcal) est sous ton métabolisme de base estimé (${fmt(t.bmr)} kcal). Un déficit plus petit est plus facile à tenir et protège mieux le muscle. En cas de doute, demande l'avis d'un·e diététicien·ne.</p>`
    : '';
}

/* ============ Premier lancement ============ */
let ob = null;
function freshOb() {
  return { step: 0, goal: 'recomp', sex: 'm', age: '', height: '', weight: '', activity: 1.375, maintMode: 'calc', maintManual: '', sportIncluded: false, deficit: 300 };
}
function obProfile() {
  const g = GOALS.find((x) => x.id === ob.goal);
  const dAbs = Math.abs(num(ob.deficit)), old = ob.prev;
  // Questionnaire refait : garder les protéines réglées à la main (même objectif) et le choix pour le sport.
  const addSport = ob.maintMode === 'manual' ? !ob.sportIncluded : old && old.maintMode === 'calc' ? !!old.addSport : true;
  return {
    sex: ob.sex, age: num(ob.age), height: num(ob.height), weight: num(ob.weight), activity: ob.activity, goal: ob.goal,
    maintMode: ob.maintMode, maintManual: num(ob.maintManual), addSport,
    delta: ob.goal === 'maintain' ? 0 : ob.goal === 'gain' ? dAbs : -dAbs, protPerKg: old && old.goal === ob.goal ? old.protPerKg : g.prot,
  };
}

function renderOnboarding() {
  if (!ob) ob = freshOb();
  const steps = [stepGoal, stepBody, stepMaint, stepDeficit, stepSummary];
  const last = ob.step === steps.length - 1;
  $('#app').innerHTML = `
    <div class="onb">
      <div class="progress"><i style="width:${((ob.step + 1) / steps.length) * 100}%"></i></div>
      ${steps[ob.step]()}
    </div>
    <div class="onb-nav">
      ${ob.step > 0 ? `<button class="btn plain" id="ob-back">${icon('left')}Retour</button>` : ob.prev ? '<button class="btn plain" id="ob-cancel">Annuler</button>' : '<label class="btn plain">J\'ai une sauvegarde<input type="file" id="ob-restore" accept="application/json,.json" hidden></label>'}
      <button class="btn" id="ob-next">${last ? 'Commencer' : 'Continuer'}</button>
    </div>`;
  if (ob.step === 0 && rescueCopies().length) $('.onb').insertAdjacentHTML('beforeend', '<button class="btn plain wide" data-rescue>Envoyer la copie de secours</button>');
  $('[data-rescue]') && ($('[data-rescue]').onclick = sendRescue);
  $$('[data-pick]').forEach((b) => b.onclick = () => {
    keepOb(); const k = b.dataset.pick; ob[k] = k === 'activity' ? +b.dataset.v : b.dataset.v;
    if (k === 'goal') ob.deficit = Math.abs(GOALS.find((g) => g.id === ob.goal).delta);
    renderOnboarding();
  });
  $$('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.onclick = () => {
    keepOb(); const k = sg.id.replace('seg-', ''); ob[k] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; renderOnboarding();
  }));
  $$('[data-def]').forEach((b) => b.onclick = () => { ob.deficit = +b.dataset.def; renderOnboarding(); });
  const live = $('#ob-deficit') || $('#ob-maintManual');
  if (live) live.oninput = () => { keepOb(); const t = $('#live'); if (t) t.innerHTML = liveLine(); };
  $('#ob-back') && ($('#ob-back').onclick = () => { keepOb(); ob.step--; if (ob.step === 3 && ob.goal === 'maintain') ob.step--; renderOnboarding(); });
  $('#ob-cancel') && ($('#ob-cancel').onclick = () => { S.profile = ob.prev; ob = null; render(); });
  $('#ob-restore') && ($('#ob-restore').onchange = (e) => restoreBackup(e.target));
  $('#ob-next').onclick = () => {
    keepOb();
    if (ob.step === 1) {
      const a = num(ob.age), h = num(ob.height), w = num(ob.weight);
      if (a < 14 || a > 100 || h < 120 || h > 230 || w < 35 || w > 250) return toast('Vérifie âge, taille et poids');
    }
    if (ob.step === 2 && ob.maintMode === 'manual' && (num(ob.maintManual) < 1000 || num(ob.maintManual) > 6000)) return toast('Indique ton maintien en kcal (1000-6000)');
    if (ob.step === 3 && ob.goal !== 'maintain' && Math.abs(num(ob.deficit)) > 1500) return toast('Écart de 1500 kcal au maximum');
    if (ob.step === 3 && ob.goal === 'maintain') ob.deficit = 0;
    if (!last) { ob.step++; if (ob.step === 3 && ob.goal === 'maintain') ob.step++; renderOnboarding(); return window.scrollTo(0, 0); }
    S.profile = obProfile();
    // Questionnaire refait sans changer le poids : ne pas inventer une pesée aujourd'hui.
    if (!S.weights.length || r1(currentWeight()) !== r1(S.profile.weight)) S.weights = S.weights.filter((x) => x.date !== today()).concat({ date: today(), kg: S.profile.weight });
    ob = null; recordPlan(); save(); render();
  };
}
function keepOb() {
  ['age', 'height', 'weight', 'maintManual', 'deficit'].forEach((k) => { const i = $('#ob-' + k); if (i) ob[k] = i.value; });
}
function liveLine() {
  const p = obProfile(); const t = targets(p, p.weight);
  return `Maintien ${fmt(t.maint)} ${p.delta <= 0 ? '−' : '+'} ${fmt(Math.abs(p.delta))} = <b>${fmt(t.kcal)} kcal / jour</b>`;
}
function stepGoal() {
  return `<h1>Ton objectif</h1>
    <p class="sub">Il fixe ton déficit de départ et tes protéines. Tout reste modifiable dans Profil.</p>
    <div class="list">${GOALS.map((g) => `<button class="row pick ${ob.goal === g.id ? 'sel' : ''}" data-pick="goal" data-v="${g.id}"><span><b>${g.name}</b><small>${g.desc}</small></span><i class="radio"></i></button>`).join('')}</div>`;
}
function stepBody() {
  return `<h1>À propos de toi</h1>
    <p class="sub">Pour estimer ton métabolisme de base et ton besoin en protéines.</p>
    ${segmented('seg-sex', [['m', 'Homme'], ['f', 'Femme']], ob.sex)}
    <div class="list form">
      <label class="field"><span>Âge</span><input id="ob-age" inputmode="numeric" value="${esc(ob.age)}" placeholder="30"><em>ans</em></label>
      <label class="field"><span>Taille</span><input id="ob-height" inputmode="numeric" value="${esc(ob.height)}" placeholder="178"><em>cm</em></label>
      <label class="field"><span>Poids</span><input id="ob-weight" inputmode="decimal" value="${esc(ob.weight)}" placeholder="80"><em>kg</em></label>
    </div>`;
}
function stepMaint() {
  const p = obProfile();
  const manual = ob.maintMode === 'manual';
  return `<h1>Ton maintien</h1>
    <p class="sub">Les calories que tu dépenses en une journée : métabolisme de base + marche + activité.</p>
    ${segmented('seg-maintMode', [['calc', 'Calculer pour moi'], ['manual', 'Je le connais']], ob.maintMode)}
    ${manual ? `
      <div class="list form">
        <label class="field"><span>Maintien</span><input id="ob-maintManual" inputmode="numeric" value="${esc(ob.maintManual)}" placeholder="2600"><em>kcal</em></label>
      </div>
      <p class="label">Ce chiffre inclut-il déjà tes séances de sport ?</p>
      ${segmented('seg-sportIncluded', [['false', 'Non'], ['true', 'Oui, déjà compris']], String(ob.sportIncluded))}
      <p class="note">${ob.sportIncluded
        ? 'Les séances notées dans le journal resteront visibles, mais ne s\'ajouteront pas à ton budget (sinon elles compteraient deux fois).'
        : 'Les séances notées dans le journal s\'ajouteront à ton budget du jour.'}</p>`
    : `
      <p class="label">Hors séances de sport, ton quotidien est plutôt…</p>
      <div class="list">${ACTIVITY_LEVELS.map((a) => `<button class="row pick ${ob.activity === a.v ? 'sel' : ''}" data-pick="activity" data-v="${a.v}"><span><b>${a.name}</b><small>${a.desc}</small></span><i class="radio"></i></button>`).join('')}</div>
      <p class="note">Estimation : ${fmt(targets(p, p.weight).bmr)} kcal de métabolisme de base (Mifflin-St Jeor) × ${ob.activity} = <b>${fmt(targets(p, p.weight).maint)} kcal</b>.</p>`}`;
}
function stepDeficit() {
  const label = deltaLabel(ob.goal);
  const chips = ob.goal === 'gain' ? [150, 250, 300, 400] : [200, 300, 400, 500];
  return `<h1>${label} par jour</h1>
    <p class="sub">${ob.goal === 'gain' ? 'Combien de calories au-dessus de ton maintien.' : 'Combien de calories sous ton maintien, chaque jour.'}</p>
    <div class="list form">
      <label class="field"><span>${label}</span><input id="ob-deficit" inputmode="numeric" value="${esc(ob.deficit)}"><em>kcal</em></label>
    </div>
    <div class="chips">${chips.map((c) => `<button class="chip ${num(ob.deficit) === c ? 'on' : ''}" data-def="${c}">${c}</button>`).join('')}</div>
    <p class="note" id="live">${liveLine()}</p>
    ${ob.goal === 'recomp' ? '<p class="note">Pour perdre du gras en gardant ou gagnant du muscle, un déficit modéré, des protéines élevées et de la musculation régulière vont ensemble.</p>' : ''}`;
}
function stepSummary() {
  const p = obProfile(); const t = targets(p, p.weight);
  return `<h1>Ton plan</h1>
    <div class="hero"><b>${fmt(t.kcal)}</b><span>kcal par jour</span></div>
    <div class="list">
      <div class="row"><span>Maintien</span><b>${fmt(t.maint)} kcal</b></div>
      <div class="row"><span>${deltaLabel(p.goal)}</span><b>${p.delta === 0 ? '—' : fmt(Math.abs(p.delta)) + ' kcal'}</b></div>
      <div class="row"><span>Protéines</span><b>${t.prot} g <small>(${p.protPerKg} g/kg)</small></b></div>
      <div class="row"><span>Glucides</span><b>${t.carbs} g</b></div>
      <div class="row"><span>Lipides</span><b>${t.fat} g</b></div>
      <div class="row"><span>Sport noté</span><b>${p.addSport ? 'ajouté au budget' : 'pas ajouté'}</b></div>
    </div>
    ${belowBmrWarning(t)}
    <p class="note">Protéines : repère de l'ISSN (1,4 à 2,0 g/kg par jour pour les personnes qui s'entraînent). Lipides : 30 % des calories, glucides : le reste. Après 2-3 semaines, ajuste ton maintien selon l'évolution réelle de ton poids.</p>`;
}

/* ============ Journal ============ */
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function dateTitle(k) {
  if (k === today()) return "Aujourd'hui";
  if (k === shiftDate(today(), -1)) return 'Hier';
  if (k === shiftDate(today(), 1)) return 'Demain';
  return cap(frDate(k, { weekday: 'long' }));
}
function dateSub(k) { return cap(frDate(k, { weekday: 'long', day: 'numeric', month: 'long' })); }

// Titre court : « Aujourd'hui mar. 22 déc. » ou « Mercredi 16 déc. »
function dayHeading(k) {
  const near = Math.abs(Math.round((parseKey(k) - parseKey(today())) / 864e5)) <= 1;
  return `<b>${esc(dateTitle(k))}</b> ${esc(frDate(k, { ...(near ? { weekday: 'short' } : {}), day: 'numeric', month: 'short' }))}`;
}
// Ce qu'il reste à manger. Dépasser ses protéines n'est pas une alerte ; dépasser glucides ou lipides, oui.
function macro(label, v, t, cls) {
  const left = t - v, pct = t > 0 ? Math.min((v / t) * 100, 100) : 0;
  const over = cls !== 'p' && v > t * 1.05;
  const txt = left >= 0.5 ? `${r0(left)} g` : cls === 'p' ? `${icon('check')}<span class="sr">atteint</span>` : over ? `+${r0(-left)} g<span class="sr"> en trop</span>` : '0 g';
  return `<div class="macro"><span>${label}</span><b class="${over ? 'overtxt' : ''}">${txt}</b><div class="mbar"><i class="${over ? 'over' : ''}" style="width:${pct}%"></i></div></div>`;
}
function weekStrip(k) {
  const d = parseKey(k); const monday = shiftDate(k, -((d.getDay() + 6) % 7));
  return `<div class="week">${[...Array(7)].map((_, i) => {
    const dk = shiftDate(monday, i), t = dayTotals(dk), pct = t.budget > 0 ? Math.min((t.kcal / t.budget) * 100, 100) : 0;
    return `<button class="wd ${dk === k ? 'cur' : ''} ${dk === today() ? 'tod' : ''} ${t.kcal > t.budget ? 'over' : ''}" data-day="${dk}" aria-label="${esc(dateSub(dk))}"${dk === k ? ' aria-current="date"' : ''}>${frDate(dk, { weekday: 'narrow' })} ${parseKey(dk).getDate()}<u><i style="width:${pct}%"></i></u></button>`;
  }).join('')}</div>`;
}

// Repas du moment, selon l'heure : son « + » est plein. S'il est déjà noté, c'est le suivant.
function mealNow(k) {
  if (k !== today()) return null;
  const n = new Date(), h = n.getHours() + n.getMinutes() / 60, d = peekDay(k);
  const order = h < 11 ? ['breakfast', 'lunch', 'snack', 'dinner'] : h < 14.5 ? ['lunch', 'snack', 'dinner'] : h < 17.5 ? ['snack', 'dinner'] : ['dinner', 'snack'];
  return order.find((id) => !d.meals[id].length) || null;
}
// Place gardée en bas d'une couche quand celle du dessous est notée : son contour déborde dessus.
const under = (d, i) => (i > 0 && d.meals[MEALS[i - 1].id].length ? OVERLAP : 0);
// Hauteur de chaque repas en proportion de ses kcal : la pile entière vaut le budget du jour.
function hillHeights(k, t, H) {
  const d = peekDay(k), scale = (H - 44) / Math.max(t.budget, t.kcal / 1.25, 1), h = {}, empty = [];
  let used = 0;
  MEALS.forEach((m, i) => {
    if (!d.meals[m.id].length) return empty.push([m.id, 50 + under(d, i)]);
    h[m.id] = Math.max(44 + under(d, i), sumEntries(d.meals[m.id]).kcal * scale); used += h[m.id];
  });
  empty.forEach(([id, min]) => { h[id] = Math.max(min, (H - used) / empty.length); });
  return { h, excess: Math.max(0, t.kcal - t.budget) * scale };
}
function mealHill(m, i, k, { h, excess }) {
  const d = peekDay(k), list = d.meals[m.id], gap = under(d, i), last = MEALS.filter((x) => d.meals[x.id].length).pop();
  // Part en trop : hachurée en haut du dernier repas noté, sans jamais couvrir son texte.
  const top = excess && last === m ? Math.max(8, Math.min(excess, h[m.id] - 44 - gap)) : 0;
  const box = `data-hill="${m.id}" style="height:${h[m.id].toFixed(1)}px;padding-top:${top.toFixed(1)}px;padding-bottom:${gap}px;z-index:${4 - i}"`;
  if (!list.length) {
    const prev = refreshed(peekDay(shiftDate(k, -1)).meals[m.id]);
    return `<section class="hill ${m.id} ${mealNow(k) === m.id ? 'now' : ''}" ${box}><button class="all" data-meal="${m.id}" aria-label="Ajouter à ${m.name}"></button>
      <div class="txt"><b>${m.name}</b>${prev.length ? `<button class="rep" data-again="${m.id}">Reprendre ${k === today() ? 'hier' : 'la veille'}, ${fmt(sumEntries(prev).kcal)} kcal</button>` : '<small>Rien de noté</small>'}</div><span class="plus">${icon('plus')}</span></section>`;
  }
  return `<section class="hill full ${m.id}" ${box}>${hillArt(m.id, h[m.id])}${top ? `<i class="excess" style="height:${top.toFixed(1)}px"></i>` : ''}
    <button class="all" data-open="${m.id}" aria-label="Voir ${m.name}"></button>
    <div class="txt"><b>${m.name}</b>${h[m.id] - top - gap >= 48 ? `<small>${esc(list.map((e) => e.food.name).join(', '))}</small>` : ''}</div><span class="v">${fmt(sumEntries(list).kcal)}</span><button class="plus" data-meal="${m.id}" aria-label="Ajouter à ${m.name}">${icon('plus')}</button></section>`;
}
function bodyRow(k, t) {
  const sport = peekDay(k).sport, w = sortedWeights().filter((x) => x.date <= k).pop();
  const when = !w ? 'pas encore noté' : w.date === k ? 'noté ce jour' : `noté le ${frDate(w.date, { day: 'numeric', month: 'short' })}`;
  return `<div class="base"><div class="body">
    <button data-sport><b>Sport</b>${sport.length ? `${fmt(t.sport)} kcal` : ''}<small>${sport.length ? (t.goal.addSport ? '' : 'Déjà dans ton maintien, ') + esc(sport.map((s) => s.name).join(', ')) : 'rien de noté'}</small></button>
    <button data-weight><b>Poids</b>${w ? `${f1(w.kg)} kg` : ''}<small>${when}</small></button></div></div>`;
}

function renderJournal() {
  const k = curDate, t = dayTotals(k), g = t.goal, left = t.budget - t.kcal, now = k === today();
  // La pile prend la place qui reste entre le bloc du haut et les onglets.
  const free = window.innerHeight - $('#tabbar').offsetHeight - parseFloat(getComputedStyle($('#app')).paddingTop) - $('#savebar').offsetHeight - (now ? 364 : 412);
  const H = Math.max(now ? 330 : 286, Math.min(560, free)), hills = hillHeights(k, t, H);
  const tall = Math.max(H, Object.values(hills.h).reduce((a, x) => a + x, 0));
  $('#app').innerHTML = `
    <header class="head"><label class="datepick"><h1>${dayHeading(k)}</h1>${icon('chev')}<input type="date" id="godate" value="${k}" aria-label="Aller à une date"></label>
      <nav><button class="tap" id="prev" aria-label="Jour précédent">${icon('left')}</button><button class="tap" id="next" aria-label="Jour suivant">${icon('right')}</button>${askBtn()}</nav></header>
    ${now ? '' : '<button class="backtoday" id="gotoday">Revenir à aujourd\'hui</button>'}
    <section class="block ${left < 0 ? 'over' : ''}">
      ${weekStrip(k)}
      <div class="big">${bigNumber(Math.abs(left))}<p><b>${left >= 0 ? 'kcal restantes' : 'kcal en trop'}</b>${fmt(t.kcal)} sur ${fmt(t.budget)}${g.addSport && t.sport ? `<br>dont ${fmt(t.sport)} de sport` : ''}</p></div>
      <p class="left">Reste à manger${t.carbs > g.carbs * 1.05 || t.fat > g.fat * 1.05 ? ' (+ : en trop)' : ''}</p>
      <div class="macros">${macro('Protéines', t.prot, g.prot, 'p')}${macro('Glucides', t.carbs, g.carbs, 'c')}${macro('Lipides', t.fat, g.fat, 'f')}</div>
    </section>
    <div class="hills" style="height:${tall.toFixed(1)}px">${MEALS.map((m, i) => mealHill(m, i, k, hills)).join('')}</div>
    ${bodyRow(k, t)}`;
  const go = (d) => { curDate = d; render(); };
  $('#prev').onclick = () => go(shiftDate(k, -1));
  $('#next').onclick = () => go(shiftDate(k, 1));
  $('#gotoday') && ($('#gotoday').onclick = () => go(today()));
  $('#godate').onchange = (e) => { if (e.target.value) go(e.target.value); };
  $$('[data-day]').forEach((b) => b.onclick = () => go(b.dataset.day));
  $$('[data-meal]').forEach((b) => b.onclick = () => openAdd(b.dataset.meal));
  $$('[data-open]').forEach((b) => b.onclick = () => openMeal(b.dataset.open, k));
  $$('[data-again]').forEach((b) => b.onclick = () => {
    const meal = b.dataset.again, ids = copyEntries(refreshed(peekDay(shiftDate(k, -1)).meals[meal]), k, meal);
    render(); toast(`${plural(ids.length, 'aliment')} ajouté${ids.length > 1 ? 's' : ''}`, () => { removeEntries(ids, k, meal); render(); });
  });
  $('[data-sport]').onclick = () => (peekDay(k).sport.length ? openSportList(k) : openSport());
  $('[data-weight]').onclick = () => openWeight(k > today() ? today() : k);
  wireEdges();
  drawn = { k, h: hills.h, left, budget: t.budget, kcal: Object.fromEntries(MEALS.map((m) => [m.id, sumEntries(peekDay(k).meals[m.id]).kcal])) };
  playJournal();
}

// drawn : ce qui est à l'écran. seen : ce que tu as déjà vu (null : l'écran vient de s'ouvrir). L'écart entre les deux s'anime.
let drawn = null, seen = null;
function playJournal() {
  if (!drawn || tab !== 'journal' || !$('#sheet').hidden) return; // feuille ouverte : on montre le changement quand elle se ferme
  const was = seen, now = drawn, hill = (id) => $(`[data-hill=${id}]`); seen = now;
  if (was === now) return;
  if (!was) {
    MEALS.forEach((m, i) => move(hill(m.id), [{ height: 0, opacity: 0 }, { height: now.h[m.id] + 'px', opacity: 1 }], { duration: 340, delay: i * 40 }));
    drawLines($$('.lines path'), 520, 120);
    return countTo($('.big .n'), now.budget, now.left, 420);
  }
  MEALS.forEach(({ id }) => {
    const from = { height: was.h[id] + 'px' }, to = { height: now.h[id] + 'px' };
    if (was.k === now.k && now.kcal[id] > was.kcal[id]) { // repas ajouté : la colline se soulève, puis ses lignes se dessinent
      if (!was.kcal[id]) { from.clipPath = 'inset(100% 0 0 0)'; to.clipPath = 'inset(-40px 0 0 0)'; }
      move(hill(id), [from, to], { duration: 380, easing: 'cubic-bezier(.3,1.25,.5,1)' });
      drawLines($$('.lines path', hill(id)), 420, 80);
    } else if (Math.abs(was.h[id] - now.h[id]) > 0.5) move(hill(id), [from, to], { duration: 300 });
  });
  countTo($('.big .n'), was.left, now.left, 300);
}

/* Repas ou sport déjà notés : la liste, à corriger ou à compléter */
const dayTag = (k, more = '') => { const t = [k === today() ? '' : esc(dateTitle(k).toLowerCase()), more].filter(Boolean).join(', '); return t && ` <small>${t}</small>`; };
const macroLine = (v, f) => `<span><i class="dot p"></i>Protéines ${f(v.prot)} g</span><span><i class="dot c"></i>Glucides ${f(v.carbs)} g</span><span><i class="dot f"></i>Lipides ${f(v.fat)} g</span>`;
function openMeal(meal, k) {
  const m = MEALS.find((x) => x.id === meal), list = peekDay(k).meals[meal], s = sumEntries(list);
  const back = () => openMeal(meal, k);
  if (!list.length) return closeSheet(); // « Annuler » a retiré tout ce qu'il y avait
  openSheet(m.name + dayTag(k, `${fmt(s.kcal)} kcal`), `
    <div class="pm top">${macroLine(s, r0)}</div>
    <div class="list">${list.map((e) => `<button class="entry" data-eid="${esc(e.id)}"><span>${esc(e.food.name)}<small>${esc(e.food.brand ? e.food.brand + ', ' : '')}${f1(e.grams)} g</small></span><b>${fmt(entryValues(e).kcal)} kcal</b></button>`).join('')}</div>
    <button class="btn wide" id="mladd">Ajouter un aliment</button>
    <button class="btn plain wide" id="mlkeep">Garder comme repas type</button>`, { redraw: back });
  $$('[data-eid]').forEach((b) => b.onclick = () => { const e = peekDay(k).meals[meal].find((x) => x.id === b.dataset.eid); if (e) openPortion(e.food, { entry: e, meal, date: k, back }); });
  $('#mladd').onclick = () => openAdd(meal);
  $('#mlkeep').onclick = () => openKeepCombo(refreshed(list), back);
}
function openSportList(k) {
  const list = peekDay(k).sport, t = dayTotals(k);
  if (!list.length) return closeSheet();
  openSheet('Sport' + dayTag(k), `
    <p class="note">${fmt(t.sport)} kcal ${t.goal.addSport ? 'ajoutées à ton budget' : ': déjà dans ton maintien, donc pas ajoutées à ton budget'}.</p>
    <div class="list">${list.map((s) => `<button class="entry" data-sid="${esc(s.id)}"><span>${esc(s.name)}<small>${s.steps ? `${fmt(s.steps)} pas, environ ${s.min} min` : s.min ? s.min + ' min' : 'saisie manuelle'}</small></span><b>${fmt(s.kcal)} kcal</b></button>`).join('')}</div>
    <button class="btn wide" id="sladd">Ajouter du sport</button>`, { redraw: () => openSportList(k) });
  $$('[data-sid]').forEach((b) => b.onclick = () => openSport(peekDay(k).sport.find((s) => s.id === b.dataset.sid)));
  $('#sladd').onclick = () => openSport();
}

// Fiche actuelle d'un aliment copié dans le journal (food.from = id du produit d'origine, quand il a été corrigé).
const cardOf = (food) => Object.values(S.foods).find((x) => x.from === food.id) || S.foods[food.id] || food;
// Pour « Reprendre hier » et « Garder comme repas type » : la fiche si elle a été corrigée à la main, sinon la copie du jour telle quelle.
function latest(food) { const f = cardOf(food); return f.source === 'Saisie perso' ? f : food; }
// Enregistre une fiche. Les repas types qui contiennent cet aliment suivent ; les jours passés du journal gardent leurs valeurs.
function setCard(food, ids = [food.id]) {
  S.foods[food.id] = food;
  S.combos.forEach((c) => c.items.forEach((x) => { if (ids.includes(x.food.id)) x.food = food; }));
}
const refreshed = (list) => list.map((e) => ({ ...e, food: latest(e.food) }));

/* Ajouts et retraits d'entrées, toujours avec la date et le repas explicites */
function copyEntries(list, date, meal) {
  const copies = list.map((e) => ({ id: uid(), food: e.food, grams: e.grams }));
  day(date).meals[meal].push(...copies); save();
  return copies.map((e) => e.id);
}
function removeEntries(ids, date, meal) {
  const d = day(date); d.meals[meal] = d.meals[meal].filter((e) => !ids.includes(e.id)); save();
}

/* ============ Feuille (bottom sheet) ============ */
// o.back : fonction qui rouvre la feuille précédente (affiche la flèche de retour).
// o.onClose : ménage à la fermeture (caméra). o.tall : hauteur fixe, pour les listes.
// o.redraw : redessine la feuille après « Annuler », si elle montre ce qui vient de changer.
let sheetOnClose = null, sheetRedraw = null;
function openSheet(title, html, o = {}) {
  const sh = $('#sheet');
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
  sh.innerHTML = `<div class="sheettop"><div class="grab"></div><div class="sheethead">${o.back ? `<button class="close" data-back aria-label="Retour">${icon('left')}</button>` : ''}<b>${title}</b><button class="close" data-close aria-label="Fermer">${icon('close')}</button></div></div>${html}`;
  sh.classList.toggle('tall', !!o.tall);
  sh.style.transform = ''; sh.hidden = false; $('#sheet-backdrop').hidden = false;
  document.body.classList.add('noscroll');
  sh.scrollTop = 0;
  sheetOnClose = o.onClose || null; sheetRedraw = o.redraw || null;
  sh.querySelector('[data-close]').onclick = closeSheet;
  if (o.back) sh.querySelector('[data-back]').onclick = o.back;
  dragToClose(sh);
  return sh;
}
function closeSheet() {
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
  ses = null; sheetRedraw = null;
  $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = '';
  document.body.classList.remove('noscroll');
  hiddenAt = 0; rollDay(); playJournal();
}
$('#sheet-backdrop').onclick = closeSheet;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet(); });

// Glisser l'en-tête vers le bas ferme la feuille.
function dragToClose(sh) {
  const top = sh.querySelector('.sheettop');
  let y0 = null, dy = 0;
  top.addEventListener('pointerdown', (e) => { y0 = e.clientY; dy = 0; });
  top.addEventListener('pointermove', (e) => {
    if (y0 === null) return;
    dy = Math.max(0, e.clientY - y0);
    if (dy > 6 && !top.hasPointerCapture(e.pointerId)) top.setPointerCapture(e.pointerId);
    if (dy > 6) { sh.style.transition = 'none'; sh.style.transform = `translateY(${dy}px)`; }
  });
  const end = () => {
    if (y0 === null) return;
    y0 = null; sh.style.transition = '';
    if (dy > 90) closeSheet(); else sh.style.transform = '';
  };
  top.addEventListener('pointerup', end);
  top.addEventListener('pointercancel', () => { dy = 0; end(); });
}

/* ============ Recherche et ajout d'aliments ============ */
// Compare sans accents ni majuscules : « pate » trouve « Pâtes », « oeufs » trouve « Œuf ».
const plain = (t) => String(t || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const wordsOf = (t) => plain(t).split(/[^a-z0-9]+/).filter(Boolean);
const singular = (w) => (w.length > 3 ? w.replace(/s$/, '').replace(/([ae]u|ou)x$/, '$1') : w);
const SMALL_WORDS = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'a', 'au', 'aux', 'en', 'et', 'avec', 'un', 'une']);
// Mots courants → mots de la base suisse
const SAME_FOOD = { yaourt: 'yogourt', yoghourt: 'yogourt', cacahuete: 'arachide', patate: 'pomme terre', 'blanc poulet': 'poulet poitrine', 'filet poulet': 'poulet poitrine' };

function queryWords(q) {
  let w = wordsOf(q).map(singular);
  const useful = w.filter((x) => !SMALL_WORDS.has(x));
  return useful.length ? useful : w;
}
const indexed = (food, name, extra) => ({ food, name: wordsOf(name), head: wordsOf(name.split(',')[0]).map(singular).join(' '), extra: wordsOf(extra) });

// Note d'un aliment : 0 si aucun mot ne correspond. Tous les mots trouvés, début du nom et nom court passent devant.
function scoreOf(it, words) {
  let score = 0, found = 0;
  words.forEach((w) => {
    const i = it.name.findIndex((x) => x.startsWith(w));
    if (i >= 0) { found++; score += (singular(it.name[i]) === w ? 4 : 2) + (i === 0 ? 3 : 0); }
    else if (it.extra.some((x) => x.startsWith(w))) { found++; score += 2; }
  });
  if (!found) return { found, score: 0 };
  if (it.head === words.join(' ')) score += 4;
  if (it.name.some((x) => /^(prepare|maison)/.test(x))) score -= 2; // l'aliment simple avant le plat cuisiné
  if (it.name.some((x) => /^(sec|seche|secs|seches)$/.test(x))) score -= 3; // cuit avant sec : on pèse le plus souvent dans l'assiette
  return { found, score: score - it.name.length / 20 };
}
// full : true si tous les mots ont été trouvés. Sinon, list contient les aliments les plus proches.
function rank(items, q, max) {
  const typed = queryWords(q);
  let other = typed.join(' ');
  Object.entries(SAME_FOOD).forEach(([a, b]) => { other = other.replace(new RegExp(`\\b${a}\\b`), b); });
  const look = (words) => {
    const all = items.map((it) => ({ it, ...scoreOf(it, words) })).filter((x) => x.found);
    return { all, full: all.filter((x) => x.found === words.length) };
  };
  let r = look(typed);
  if (!r.full.length && other !== typed.join(' ')) r = look(other.split(' '));
  const list = r.full.length ? r.full : r.all;
  return { full: !!r.full.length, list: list.sort((a, b) => b.found - a.found || b.score - a.score).slice(0, max).map((x) => x.it.food) };
}

// Noms officiels raccourcis à l'écran ; « sans graisse » reste, car l'huile ajoutée se compte à part.
const shortName = (n) => n.replace(/ \(sans adjonction de graisse[^)]*\)/, ' (sans graisse)').replace(/ \((sans adjonction de sel|sans sel|sel non iodé)\)/, '');
let baseIndex = null;
function searchBase(q) {
  baseIndex = baseIndex || (window.FOODS_CH || []).map(([id, name, syn, kcal, prot, carbs, fat]) =>
    indexed({ id: 'ch:' + id, name: shortName(name), brand: '', code: null, kcal, prot, carbs, fat, serving: null, source: 'Base suisse des valeurs nutritives (OSAV)' }, name, syn));
  return rank(baseIndex, q, 20);
}
function searchMine(q) { return rank(Object.values(S.foods).map((f) => indexed(f, f.name, f.brand)), q, 8); }

/* Ajout à un repas. ses = ajout en cours, null si la feuille est fermée. */
let ses = null;
function openAdd(meal) { ses = { meal, date: curDate, q: '', tab: 'recents', added: [], off: null }; showAdd(); }
function showAdd() {
  const m = MEALS.find((x) => x.id === ses.meal);
  openSheet(m.name + dayTag(ses.date), `
    <form id="sform" class="searchbar"><label class="sfield">${icon('search')}<input id="sq" type="search" value="${esc(ses.q)}" placeholder="Aliment ou marque" autocomplete="off" enterkeyhint="search" aria-label="Chercher un aliment"></label><button type="button" class="scanbtn" id="scan" aria-label="Scanner un code-barres">${icon('scan')}</button></form>
    <div id="sres"></div>
    <div class="actions">
      <button class="tile" id="create">${icon('edit')}<span>Créer</span></button>
      <button class="tile" id="fromclaude">${icon('spark')}<span>Coller Claude</span></button>
    </div>
    <div id="addbar" class="addbar" hidden></div>`, { tall: true, redraw: () => { if (ses) paintBar(); } });
  $('#scan').onclick = openScanner;
  $('#create').onclick = () => openCreateFood({ name: ses.q }, { back: showAdd });
  $('#fromclaude').onclick = () => openPasteClaude(ses.meal);
  $('#sq').oninput = () => { ses.q = $('#sq').value.trim(); ses.off = null; paintAdd(); };
  $('#sform').onsubmit = (e) => { e.preventDefault(); $('#sq').blur(); if (ses.q) searchOFF(); };
  $('#sres').onclick = onAddClick;
  paintAdd(); paintBar();
}

let shown = {}; // aliments affichés, par id
function foodRow(f) {
  shown[f.id] = f;
  const g = S.qty[f.id], on = ses.added.some((a) => a.fid === f.id);
  const brand = f.brand ? esc(f.brand) + ', ' : '';
  return `<div class="fr"><button class="t" data-food="${esc(f.id)}">${esc(f.name)}<small>${brand}${g ? `${f1(g)} g, ${fmt((f.kcal * g) / 100)} kcal` : `${fmt(f.kcal)} kcal pour 100 g`}</small></button>${quickBtn(f, g, on)}</div>`;
}
// Quantité déjà connue : « + » ajoute tout de suite. Sinon : la fiche s'ouvre pour choisir la quantité.
function quickBtn(f, g, on) {
  if (on) return `<button class="add on" data-quick="${esc(f.id)}" aria-label="Retirer ${esc(f.name)}">${icon('check')}</button>`;
  return `<button class="add" data-quick="${esc(f.id)}" aria-label="Ajouter ${esc(f.name)}">${icon(g ? 'plus' : 'chev')}</button>`;
}
const foodList = (list) => `<div class="list">${list.map(foodRow).join('')}</div>`;

function paintAdd() {
  const box = $('#sres'); shown = {};
  if (ses.q) {
    const m = searchMine(ses.q), c = searchBase(ses.q), exact = m.full || c.full;
    const mine = exact && !m.full ? [] : m.list, ids = new Set(mine.flatMap((f) => [f.id, f.from]));
    const base = exact && !c.full ? [] : c.list.filter((f) => !ids.has(f.id));
    box.innerHTML = `${mine.length ? `<p class="label">Mes aliments</p>${foodList(mine)}` : ''}
      ${base.length ? `<p class="label">Aliments de base</p>${foodList(base)}` : ''}
      ${!mine.length && !base.length ? '<p class="note center">Rien ici. Cherche dans les produits de marque.</p>' : ''}
      <div id="offres">${offHtml()}</div>`;
    return;
  }
  const tabs = [['recents', 'Récents'], ['favs', 'Favoris'], ['combos', 'Mes repas']];
  let body;
  if (ses.tab === 'favs') {
    const list = S.favs.map((id) => S.foods[id]).filter(Boolean);
    body = list.length ? foodList(list) : '<p class="note center">Ouvre un aliment et touche l\'étoile : il restera ici.</p>';
  } else if (ses.tab === 'combos') {
    body = S.combos.length ? `<div class="list">${S.combos.map((c) => `<div class="fr"><button class="t" data-combo="${esc(c.id)}">${esc(c.name)}<small>${plural(c.items.length, 'aliment')}, ${fmt(sumEntries(c.items).kcal)} kcal</small></button><button class="add" data-addcombo="${esc(c.id)}" aria-label="Ajouter ${esc(c.name)}">${icon('plus')}</button></div>`).join('')}</div>`
      : '<p class="note center">Dans le journal, touche un repas déjà noté, puis « Garder comme repas type ».</p>';
  } else {
    const list = S.recents.map((id) => S.foods[id]).filter(Boolean).slice(0, 20);
    const prev = refreshed(peekDay(shiftDate(ses.date, -1)).meals[ses.meal]);
    body = (prev.length && !ses.again ? `<button class="again" data-addprev><b>${againLabel()}</b><small>${esc(prev.map((e) => e.food.name).join(', '))}</small><span>${fmt(sumEntries(prev).kcal)} kcal</span></button>` : '')
      + (list.length ? foodList(list) : '<p class="note center">Tape un aliment, ou scanne un code-barres.</p>');
  }
  box.innerHTML = segmented('seg-addtab', tabs, ses.tab) + body;
}
function againLabel() {
  if (ses.date !== today()) return 'Reprendre la veille';
  return { breakfast: 'Reprendre hier matin', lunch: 'Reprendre hier midi', dinner: 'Reprendre hier soir', snack: 'Reprendre celles d\'hier' }[ses.meal];
}
function paintBar() {
  const ids = ses.added.map((a) => a.id), list = peekDay(ses.date).meals[ses.meal].filter((e) => ids.includes(e.id));
  const s = sumEntries(list), bar = $('#addbar'), t = dayTotals(ses.date), full = Math.max(t.kcal, t.budget, 1);
  const before = $$('.core i', bar).map((i) => i.style.width);
  bar.hidden = !list.length;
  // La feuille cache le bandeau « Rien ne s'enregistre » : le dire aussi ici.
  const text = $('#savebar').hidden ? `<b>${plural(list.length, 'aliment')} ajouté${list.length > 1 ? 's' : ''}</b><small>${fmt(s.kcal)} kcal, ${r0(s.prot)} g de protéines</small>`
    : '<b class="overtxt">Pas enregistré</b><small>Touche Terminé, puis Sauvegarder en haut.</small>';
  // La journée en coupe : une bande par repas, la largeur totale vaut le budget.
  bar.innerHTML = `<div class="core" aria-hidden="true">${MEALS.map((m) => `<i class="${m.id}" style="width:${((sumEntries(peekDay(ses.date).meals[m.id]).kcal / full) * 100).toFixed(1)}%"></i>`).join('')}</div><div>${text}</div><button class="btn" id="adddone">Terminé</button>`;
  $$('.core i', bar).forEach((i, n) => { if (before[n] && before[n] !== i.style.width) move(i, [{ width: before[n] }, { width: i.style.width }], { duration: 240 }); });
  $('#adddone').onclick = closeSheet;
}

let lastTap = { b: '', at: 0 };
function onAddClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const { v, food, quick, combo, addcombo } = b.dataset;
  if (v) { ses.tab = v; return paintAdd(); }
  if (food) return openPortion(shown[food], { back: showAdd });
  if (combo) return openCombo(S.combos.find((c) => c.id === combo));
  if (b.id === 'offgo') return searchOFF();
  // Un double toucher ne doit ni ajouter deux fois, ni ajouter puis retirer.
  const tapped = quick || addcombo || 'prev';
  if (lastTap.b === tapped && Date.now() - lastTap.at < 400) return;
  lastTap = { b: tapped, at: Date.now() };
  if (quick) return quickAdd(shown[quick], b);
  if (addcombo) return addMany(S.combos.find((c) => c.id === addcombo).items);
  if ('addprev' in b.dataset) { ses.again = true; addMany(refreshed(peekDay(shiftDate(ses.date, -1)).meals[ses.meal])); paintAdd(); }
}
function quickAdd(f, b) {
  const g = S.qty[f.id], on = ses.added.filter((a) => a.fid === f.id);
  if (on.length) {
    removeEntries(on.map((a) => a.id), ses.date, ses.meal);
    ses.added = ses.added.filter((a) => a.fid !== f.id); toast('Retiré');
  } else {
    if (!g) return openPortion(f, { back: showAdd });
    addEntry(f, g);
  }
  b.outerHTML = quickBtn(f, g, !on.length); paintBar(); render();
}
// Ajoute un aliment au repas en cours et retient la quantité pour la prochaine fois.
function addEntry(food, grams) {
  const e = { id: uid(), food, grams };
  S.foods[food.id] = food; S.qty[food.id] = grams;
  S.recents = [food.id, ...S.recents.filter((x) => x !== food.id)].slice(0, 30);
  day(ses.date).meals[ses.meal].push(e); save();
  ses.added.push({ id: e.id, fid: food.id });
}
function addMany(items) {
  const { date, meal } = ses, ids = copyEntries(items, date, meal), mine = ses;
  ids.forEach((id, i) => mine.added.push({ id, fid: items[i].food.id }));
  paintBar(); render();
  toast(`${plural(ids.length, 'aliment')} ajouté${ids.length > 1 ? 's' : ''}`, () => {
    removeEntries(ids, date, meal); mine.added = mine.added.filter((a) => !ids.includes(a.id)); mine.again = false; render();
    if (ses === mine && $('#addbar')) { paintAdd(); paintBar(); }
  });
}

/* Repas types : S.combos = [{ id, name, items: [{ food, grams }] }] */
function openKeepCombo(list, back) {
  openSheet('Garder ce repas', `
    <p class="note">${plural(list.length, 'aliment')}, ${fmt(sumEntries(list).kcal)} kcal. Tu le retrouveras dans « Mes repas » au moment d'ajouter.</p>
    <form id="kf"><div class="list form"><label class="field"><span>Nom</span><input id="kname" required placeholder="Porridge du matin"></label></div><button class="btn wide">Garder</button></form>`, { back });
  $('#kf').onsubmit = (e) => {
    e.preventDefault();
    const name = $('#kname').value.trim(); if (!name) return toast('Donne un nom à ce repas');
    if (S.combos.some((c) => plain(c.name) === plain(name))) return toast('Tu as déjà un repas avec ce nom');
    S.combos.push({ id: uid(), name, items: list.map((x) => ({ food: x.food, grams: x.grams })) });
    save(); closeSheet(); toast('Repas gardé');
  };
}
function openCombo(c) {
  openSheet(esc(c.name), `
    <div class="list">${c.items.map((x) => `<div class="entry"><span>${esc(x.food.name)}<small>${f1(x.grams)} g</small></span><b>${fmt(entryValues(x).kcal)} kcal</b></div>`).join('')}</div>
    <button class="btn wide" id="cuse">Ajouter au repas, ${fmt(sumEntries(c.items).kcal)} kcal</button>
    <button class="btn plain danger wide" id="cdel">Supprimer ce repas type</button>`, { back: showAdd });
  $('#cuse').onclick = () => { showAdd(); addMany(c.items); };
  $('#cdel').onclick = () => {
    const i = S.combos.indexOf(c); S.combos.splice(i, 1); save(); showAdd();
    toast('Repas type supprimé', () => { S.combos.splice(i, 0, c); save(); if (ses && $('#addbar')) paintAdd(); });
  };
}

/* Open Food Facts : produits de marque */
const OFF_FIELDS = 'code,product_name,product_name_fr,generic_name_fr,brands,nutriments,serving_quantity';
const maxWait = (ms) => (AbortSignal.timeout ? { signal: AbortSignal.timeout(ms) } : {});
function fromOFF(p) {
  const n = p.nutriments || {};
  let kcal = n['energy-kcal_100g'];
  if (kcal == null && n['energy-kj_100g'] != null) kcal = n['energy-kj_100g'] / 4.184;
  if (kcal == null && n.energy_100g != null) kcal = n.energy_100g / 4.184; // energy_100g est en kJ
  const name = p.product_name_fr || p.product_name || p.generic_name_fr;
  if (!name || kcal == null) return null;
  return {
    id: 'off:' + p.code, code: p.code, name: name.trim(), brand: (p.brands || '').split(',')[0].trim(),
    kcal: +kcal, prot: +(n.proteins_100g || 0), carbs: +(n.carbohydrates_100g || 0), fat: +(n.fat_100g || 0),
    partial: [n.proteins_100g, n.carbohydrates_100g, n.fat_100g].some((x) => x == null),
    serving: p.serving_quantity ? +p.serving_quantity : null, source: 'Open Food Facts',
  };
}
async function offSearch(q, host) {
  const url = `https://${host}.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&lc=fr&fields=${OFF_FIELDS}`;
  const r = await fetch(url, maxWait(15000));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return (j.products || []).map(fromOFF).filter(Boolean);
}
function offHtml() {
  const o = ses.off;
  if (!o) return `<button class="btn plain wide" id="offgo">Chercher « ${esc(ses.q)} » dans les marques</button>`;
  const title = '<p class="label">Produits de marque (Open Food Facts)</p>';
  if (o === 'wait') return title + '<p class="note center"><span class="spinner"></span> Recherche…</p>';
  if (o === 'error') return title + `<p class="note center">${navigator.onLine ? 'Open Food Facts ne répond pas : le service limite parfois les recherches. Réessaie dans une minute, ou scanne le code-barres.' : 'Pas de connexion. Les aliments de base et les tiens marchent sans réseau.'}</p><button class="btn plain wide" id="offgo">Réessayer</button>`;
  return title + (o.length ? foodList(o) : '<p class="note center">Aucun produit. Essaie un autre mot, scanne le code-barres ou crée l\'aliment.</p>');
}
async function searchOFF() {
  const mine = ses, q = ses.q;
  const show = (v) => { if (ses !== mine || ses.q !== q) return; ses.off = v; const box = $('#offres'); if (box) box.innerHTML = offHtml(); };
  show('wait');
  try {
    let res = await offSearch(q, 'ch'); // d'abord les produits vendus en Suisse
    if (res.length < 5) {
      const more = await offSearch(q, 'world').catch(() => []);
      const seen = new Set(res.map((f) => f.id));
      res = res.concat(more.filter((f) => !seen.has(f.id)));
    }
    show(res);
  } catch { show('error'); }
}

/* ============ Code-barres ============ */
let reader = null;
function stopScanner() { try { reader && reader.reset(); } catch {} reader = null; }

function openScanner() {
  openSheet('Scanner', `
    <div class="scanbox"><video id="vid" playsinline muted></video><div class="frame"></div></div>
    <p class="note center" id="scanmsg">Place le code-barres dans le cadre.</p>
    <form id="manual" class="searchbar"><label class="sfield"><input id="code" inputmode="numeric" placeholder="ou tape le numéro" aria-label="Numéro du code-barres"></label><button class="btn small">OK</button></form>`, { onClose: stopScanner, back: showAdd });
  $('#manual').onsubmit = (e) => { e.preventDefault(); const c = $('#code').value.replace(/\D/g, ''); if (c) lookupBarcode(c); };
  if (!window.ZXing || !navigator.mediaDevices?.getUserMedia) {
    $('#scanmsg').textContent = 'Caméra indisponible ici. Tape le numéro du code-barres.';
    return;
  }
  const hints = new Map();
  hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8, ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E]);
  reader = new ZXing.BrowserMultiFormatReader(hints);
  reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, 'vid', (res) => {
    if (res && reader) { const c = res.getText(); stopScanner(); navigator.vibrate && navigator.vibrate(60); lookupBarcode(c); }
  }).catch(() => { $('#scanmsg') && ($('#scanmsg').textContent = 'Accès à la caméra refusé. Autorise-le dans Réglages > Safari, ou tape le numéro.'); });
}

async function lookupBarcode(code) {
  // Ta version corrigée d'un produit passe avant celle d'Open Food Facts.
  const known = Object.values(S.foods).filter((f) => f.code === code).sort((a, b) => b.id.startsWith('me:') - a.id.startsWith('me:'))[0];
  if (known) return openPortion(known, { back: showAdd });
  openSheet('Recherche…', `<p class="note center" id="looking"><span class="spinner"></span> Code ${esc(code)}</p>`, { back: showAdd });
  const mark = $('#looking'), gone = () => !mark.isConnected; // feuille fermée ou changée entre-temps
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`, maxWait(15000));
    const j = await r.json();
    if (gone()) return;
    const f = j.status === 1 && j.product ? fromOFF({ ...j.product, code }) : null;
    if (f) return openPortion(f, { back: showAdd });
    openCreateFood({ code }, { back: showAdd });
    toast('Produit inconnu : recopie l\'étiquette une fois');
  } catch {
    if (gone()) return;
    openCreateFood({ code }, { back: showAdd });
    toast('Produit introuvable sans connexion : saisie manuelle');
  }
}

/* ============ Créer un aliment ============ */
// o.entry : entrée du journal d'où l'on vient, pour la corriger au lieu d'en ajouter une nouvelle.
// o.changed : la fiche a été modifiée depuis l'entrée d'où l'on vient. o.back : retour sans enregistrer. o.done : retour de la fiche ouverte après l'enregistrement.
function openCreateFood(pre, o = {}) {
  const f = pre || {}, val = (x) => (x == null ? '' : r1(x));
  openSheet(f.id ? 'Modifier l\'aliment' : 'Nouvel aliment', `
    ${o.changed ? '<p class="warn">Cette fiche a changé depuis : voici ses valeurs actuelles.</p>' : ''}
    <p class="note">Recopie le tableau nutritionnel de l'étiquette, valeurs pour 100 g (ou 100 ml).</p>
    <form id="cf">
      <div class="list form">
        <label class="field"><span>Nom</span><input name="name" required value="${esc(f.name)}" placeholder="Yogourt nature"></label>
        <label class="field"><span>Marque</span><input name="brand" value="${esc(f.brand)}" placeholder="Facultatif"></label>
      </div>
      <p class="label">Pour 100 g</p>
      <div class="list form">
        <label class="field"><span>Énergie</span><input name="kcal" inputmode="decimal" required value="${val(f.kcal)}" placeholder="0"><em>kcal</em></label>
        <label class="field"><span>Protéines</span><input name="prot" inputmode="decimal" value="${val(f.prot)}" placeholder="0"><em>g</em></label>
        <label class="field"><span>Glucides</span><input name="carbs" inputmode="decimal" value="${val(f.carbs)}" placeholder="0"><em>g</em></label>
        <label class="field"><span>Lipides</span><input name="fat" inputmode="decimal" value="${val(f.fat)}" placeholder="0"><em>g</em></label>
      </div>
      <p class="note">Si l'étiquette n'indique que des kJ : kcal = kJ ÷ 4,184.</p>
      <div class="list form">
        <label class="field"><span>Portion</span><input name="serving" inputmode="decimal" value="${val(f.serving)}" placeholder="Facultatif"><em>g</em></label>
        <label class="field"><span>Code-barres</span><input name="code" inputmode="numeric" value="${esc(f.code)}" placeholder="Facultatif"></label>
      </div>
      <button class="btn wide">Enregistrer</button>
    </form>`, { back: o.back });
  $('#cf').onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    const kcal = num(d.kcal), prot = num(d.prot), carbs = num(d.carbs), fat = num(d.fat);
    if (!d.name.trim()) return toast('Donne un nom à l\'aliment');
    if (kcal <= 0) return toast('Indique les kcal pour 100 g');
    if (kcal > 950) return toast('Plus de 950 kcal pour 100 g : ce sont sûrement des kJ');
    if (prot < 0 || carbs < 0 || fat < 0 || prot + carbs + fat > 105) return toast('Plus de 100 g de nutriments pour 100 g : vérifie');
    const food = {
      id: f.id && f.id.startsWith('me:') ? f.id : 'me:' + uid(), name: d.name.trim(), brand: d.brand.trim(), code: d.code.replace(/\D/g, '') || null,
      kcal, prot, carbs, fat, serving: num(d.serving) || null, source: 'Saisie perso',
    };
    const from = f.id && f.id !== food.id ? f.id : f.from;
    if (from) food.from = from;
    if (f.id && f.id !== food.id) replaceFoodId(f.id, food.id); // produit corrigé : ta version prend sa place
    setCard(food, [f.id, food.id, from]); save(); render(); // « Reprendre hier » affiche tout de suite les bonnes calories
    openPortion(food, { ...o, back: o.done === undefined ? o.back : o.done });
  };
}
function replaceFoodId(from, to) {
  delete S.foods[from];
  const swap = (list) => list.map((id) => (id === from ? to : id));
  S.recents = swap(S.recents); S.favs = swap(S.favs);
  if (S.qty[from]) { S.qty[to] = S.qty[from]; delete S.qty[from]; }
}
// Retire l'aliment des listes. Le journal n'est pas touché : chaque entrée garde sa propre copie.
function deleteFood(food) {
  const old = { recents: S.recents, favs: S.favs, qty: S.qty[food.id] };
  delete S.foods[food.id]; delete S.qty[food.id];
  S.recents = S.recents.filter((id) => id !== food.id); S.favs = S.favs.filter((id) => id !== food.id);
  save();
  return () => { S.foods[food.id] = food; S.recents = old.recents; S.favs = old.favs; if (old.qty) S.qty[food.id] = old.qty; save(); };
}

/* ============ Coller depuis Claude ============ */
// Une ligne par aliment, valeurs pour la quantité mangée (pas pour 100 g) :
// Nom | 120 g | 172 kcal | P 15 | G 1 | L 12
// Les lignes qui ne suivent pas ce format sont ignorées (titre, texte autour).
function parseClaude(text) {
  const items = [], bad = [];
  const n = '(\\d+(?:[.,]\\d+)?)';
  const re = new RegExp(`^(.+?)\\|\\s*${n}\\s*(?:g|ml)?\\s*\\|\\s*${n}\\s*kcal\\s*\\|\\s*P\\s*${n}\\s*g?\\s*\\|\\s*G\\s*${n}\\s*g?\\s*\\|\\s*L\\s*${n}\\s*g?\\s*\\|?\\s*$`, 'i');
  text.split(/\r?\n/).forEach((raw) => {
    const line = raw.replace(/^[\s\-*•`]+|[\s`]+$/g, '');
    if (!line.includes('|')) return;
    const m = line.match(re);
    if (!m) { bad.push(line); return; }
    const [name, grams, kcal, prot, carbs, fat] = [m[1].trim(), ...m.slice(2).map(num)];
    if (!name || grams <= 0) { bad.push(line); return; }
    items.push({ name, grams, kcal, prot, carbs, fat });
  });
  return { items, bad };
}

// Même nom qu'une fiche déjà créée : on la reprend au lieu de faire un doublon.
// Fiche venue de Claude : ses valeurs sont mises à jour. Fiche saisie à la main : réutilisée si les valeurs concordent (2 %).
function claudeFood(x) {
  const k = 100 / x.grams, v = { kcal: x.kcal * k, prot: x.prot * k, carbs: x.carbs * k, fat: x.fat * k };
  const close = (f) => Object.keys(v).every((n) => Math.abs(f[n] - v[n]) <= Math.max(0.5, v[n] * 0.02));
  const same = Object.values(S.foods).filter((f) => plain(f.name) === plain(x.name));
  const twin = same.find(close);
  if (twin) return twin;
  const old = same.find((f) => f.source === 'Calcul Claude');
  return { id: old ? old.id : 'me:' + uid(), name: x.name, brand: '', code: null, ...v, serving: x.grams, source: 'Calcul Claude' };
}

function openPasteClaude(meal) {
  const { date } = ses;
  let mealSel = meal, parsed = { items: [], bad: [] };
  const sh = openSheet('Coller depuis Claude', `
    <p class="note">Colle le bloc que Claude t'a donné. Une ligne par aliment :<br><b>Nom | 120 g | 172 kcal | P 15 | G 1 | L 12</b></p>
    <button class="btn plain wide" id="cpaste">${icon('copy')}&nbsp;Coller le presse-papiers</button>
    <div class="list form"><textarea id="ctext" rows="5" placeholder="…ou colle le texte ici"></textarea></div>
    <div id="cprev"></div>
    <p class="label">Repas</p>
    ${segmented('seg-cmeal', MEALS.map((m) => [m.id, m.name]), meal)}
    <button class="btn wide" id="cadd" disabled>Ajouter au journal</button>`, { back: showAdd });
  const upd = () => {
    parsed = parseClaude($('#ctext').value);
    const { items, bad } = parsed;
    const tot = items.reduce((a, x) => ({ kcal: a.kcal + x.kcal, prot: a.prot + x.prot, carbs: a.carbs + x.carbs, fat: a.fat + x.fat }), { kcal: 0, prot: 0, carbs: 0, fat: 0 });
    $('#cprev').innerHTML = (items.length ? `<div class="list">${items.map((x) => `<div class="entry"><span>${esc(x.name)}<small>${f1(x.grams)} g, P ${f1(x.prot)}, G ${f1(x.carbs)}, L ${f1(x.fat)}</small></span><b>${fmt(x.kcal)} kcal</b></div>`).join('')}</div>
      <p class="note"><b>Total ${fmt(tot.kcal)} kcal</b>, P ${r0(tot.prot)} g, G ${r0(tot.carbs)} g, L ${r0(tot.fat)} g</p>` : '')
      + (bad.length ? `<p class="note">${bad.length} ligne${bad.length > 1 ? 's' : ''} non reconnue${bad.length > 1 ? 's' : ''} : ${bad.map(esc).join(' ; ')}</p>` : '');
    $('#cadd').disabled = !items.length;
    $('#cadd').textContent = items.length ? `Ajouter ${items.length} aliment${items.length > 1 ? 's' : ''} au journal` : 'Ajouter au journal';
  };
  $('#ctext').oninput = upd;
  $('#cpaste').onclick = async () => {
    try { $('#ctext').value = await navigator.clipboard.readText(); upd(); if (!parsed.items.length) toast('Aucun aliment reconnu'); }
    catch { toast('Accès refusé : colle le texte dans la case'); $('#ctext').focus(); }
  };
  sh.querySelectorAll('#seg-cmeal button').forEach((b) => b.onclick = () => {
    mealSel = b.dataset.v; sh.querySelectorAll('#seg-cmeal button').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#cadd').onclick = () => {
    const { items } = parsed; if (!items.length) return;
    // Pour « Annuler » : fiche et dernière quantité d'avant, et valeurs gardées dans chaque repas type
    const before = {}, inCombos = S.combos.flatMap((c) => c.items.map((x) => [x, x.food]));
    const ids = items.map((x) => {
      const food = claudeFood(x), e = { id: uid(), food, grams: x.grams };
      before[food.id] = before[food.id] || { food, old: S.foods[food.id], qty: S.qty[food.id] };
      setCard(food); S.qty[food.id] = x.grams;
      S.recents = [food.id, ...S.recents.filter((id) => id !== food.id)].slice(0, 30);
      day(date).meals[mealSel].push(e);
      return e.id;
    });
    save(); closeSheet(); render();
    toast(`${plural(ids.length, 'aliment')} ajouté${ids.length > 1 ? 's' : ''}`, () => {
      Object.values(before).forEach(({ food, old, qty }) => {
        if (!old) return deleteFood(food); // aliment nouveau : il n'existait pas avant
        S.foods[food.id] = old; if (qty) S.qty[food.id] = qty; else delete S.qty[food.id];
      });
      inCombos.forEach(([x, f]) => { x.food = f; });
      removeEntries(ids, date, mealSel); render();
      if (ses && $('#addbar')) paintAdd();
    });
  };
}

/* ============ Portion ============ */
// o.entry (+ o.meal, o.date) : modifier une entrée du journal. Sinon : ajouter au repas en cours (ses).
function openPortion(food, o = {}) {
  const { entry, meal, date } = o, last = S.qty[food.id];
  let grams = entry ? entry.grams : last || food.serving || 100;
  let mealSel = meal;
  const chips = [], seen = new Set();
  [[last, 'Dernière fois, '], [food.serving, '1 portion, '], [50, ''], [100, ''], [150, ''], [200, '']].forEach(([g, l]) => {
    if (g && !seen.has(r1(g))) { seen.add(r1(g)); chips.push(`<button class="chip" data-g="${g}">${l}${f1(g)} g</button>`); }
  });
  const known = !!S.foods[food.id], mine = food.id.startsWith('me:');
  const sh = openSheet(esc(food.name), `
    <div class="fav"><p class="note">${food.brand ? esc(food.brand) + ', ' : ''}${fmt(food.kcal)} kcal pour 100 g${food.source ? `<br>Source : ${esc(food.source)}` : ''}</p><button class="star" id="pfav" aria-label="Favori" aria-pressed="false">${icon('star')}</button></div>
    ${food.partial ? '<p class="warn">Il manque des valeurs sur cette fiche (protéines, glucides ou lipides) : elles comptent pour 0. Avec l\'étiquette sous la main, touche « Corriger les valeurs ».</p>' : ''}
    <div class="hero small"><b id="pk"></b><span>kcal</span></div>
    <div class="pm" id="pm"></div>
    <div class="list form"><label class="field"><span>Quantité</span><input id="pg" inputmode="decimal" value="${r1(grams)}"><em>g</em></label></div>
    <div class="chips">${chips.join('')}</div>
    ${entry ? `<p class="label">Repas</p>${segmented('seg-meal', MEALS.map((m) => [m.id, m.name]), meal)}` : ''}
    <button class="btn wide" id="padd">${entry ? 'Mettre à jour' : 'Ajouter'}</button>
    ${entry ? '<button class="btn plain danger wide" id="pdel">Supprimer</button>' : ''}
    <button class="btn plain wide" id="pedit">${mine ? 'Modifier l\'aliment' : 'Corriger les valeurs'}</button>
    ${known && !entry ? '<button class="btn plain danger wide" id="pforget">Supprimer de mes aliments</button>' : ''}`, { back: o.back });
  const upd = () => {
    const k = grams / 100;
    $('#pk').textContent = fmt(food.kcal * k);
    $('#pm').innerHTML = macroLine(entryValues({ food, grams }), f1);
  };
  const star = () => { const on = S.favs.includes(food.id); $('#pfav').classList.toggle('on', on); $('#pfav').setAttribute('aria-pressed', on); };
  upd(); star();
  $('#pfav').onclick = () => {
    if (S.favs.includes(food.id)) S.favs = S.favs.filter((id) => id !== food.id);
    else { S.favs.unshift(food.id); S.foods[food.id] = S.foods[food.id] || food; }
    save(); star(); toast(S.favs.includes(food.id) ? 'Ajouté aux favoris' : 'Retiré des favoris');
  };
  $('#pg').oninput = () => { grams = num($('#pg').value); upd(); };
  sh.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { grams = +b.dataset.g; $('#pg').value = r1(grams); upd(); });
  sh.querySelectorAll('#seg-meal button').forEach((b) => b.onclick = () => {
    mealSel = b.dataset.v; sh.querySelectorAll('#seg-meal button').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#padd').onclick = () => {
    if (grams <= 0) return toast('Indique une quantité');
    if (grams > 5000) return toast('Plus de 5 kg : vérifie la quantité');
    if (!entry) { addEntry(food, grams); showAdd(); render(); return; }
    const d = day(date), next = { id: entry.id, food, grams };
    if (mealSel === meal) d.meals[meal] = d.meals[meal].map((x) => (x.id === entry.id ? next : x));
    else { d.meals[meal] = d.meals[meal].filter((x) => x.id !== entry.id); d.meals[mealSel].push(next); }
    S.qty[food.id] = grams;
    save(); closeSheet(); render(); toast('Mis à jour');
  };
  $('#pdel') && ($('#pdel').onclick = () => {
    const i = day(date).meals[meal].findIndex((x) => x.id === entry.id), old = day(date).meals[meal][i];
    removeEntries([entry.id], date, meal); closeSheet(); render();
    toast('Aliment supprimé', () => { if (old) { day(date).meals[meal].splice(i, 0, old); save(); render(); } });
  });
  $('#pedit').onclick = () => {
    const now = cardOf(food), changed = ['kcal', 'prot', 'carbs', 'fat'].some((n) => r1(now[n]) !== r1(food[n]));
    openCreateFood(now, { ...o, changed, back: () => openPortion(food, o), done: entry ? null : o.back || null }); // fiche corrigée depuis le journal : pas de retour, il reste à toucher « Mettre à jour »
  };
  $('#pforget') && ($('#pforget').onclick = () => {
    const undo = deleteFood(food); showAdd();
    toast('Supprimé de tes aliments', () => { undo(); if (ses && $('#addbar')) paintAdd(); });
  });
}

/* ============ Sport ============ */
// Dépense NETTE = (MET − 1) × kg × h : le « 1 MET » de repos est déjà compté dans le maintien.
// Pas : ~100 pas/min ≈ marche d'intensité modérée (3 MET) — Tudor-Locke et al., BJSM 2018.
const STEP_CADENCE = 100, STEP_MET = 3.0;
const netKcal = (met, kg, min) => r0(Math.max(met - 1, 0) * kg * (min / 60));

function openSport(existing) {
  const kg = currentWeight(), date = curDate;
  let act = existing?.act && existing.act !== 'pas' ? ACTIVITIES.find((a) => a.id === existing.act) : ACTIVITIES[0];
  let mode = !existing ? 'list' : existing.act === 'pas' ? 'steps' : existing.act ? 'list' : 'man';
  const sh = openSheet(existing ? 'Modifier la séance' : 'Ajouter du sport', `
    ${segmented('seg-mode', [['list', 'Activité'], ['steps', 'Pas'], ['man', 'Ma montre']], mode)}
    <form id="spf">
      <div id="sp-list" ${mode === 'list' ? '' : 'hidden'}>
        <div class="list form">
          <label class="field stack"><span>Activité</span><select id="sact">${ACTIVITIES.map((a) => `<option value="${a.id}" ${act && a.id === act.id ? 'selected' : ''}>${a.name}</option>`).join('')}</select></label>
          <label class="field"><span>Durée</span><input id="smin" inputmode="numeric" value="${existing?.act && existing.act !== 'pas' ? existing.min : 45}"><em>min</em></label>
        </div>
        <p class="note" id="sinfo"></p>
      </div>
      <div id="sp-steps" ${mode === 'steps' ? '' : 'hidden'}>
        <div class="list form">
          <label class="field"><span>Nombre de pas</span><input id="ssteps" inputmode="numeric" value="${existing?.steps || ''}" placeholder="8000"><em>pas</em></label>
        </div>
        <p class="note" id="stinfo"></p>
        <p class="note">Note seulement une marche faite en plus de ton quotidien. Tes pas de tous les jours sont déjà dans ton maintien : les ajouter les compterait deux fois.</p>
      </div>
      <div id="sp-man" ${mode === 'man' ? '' : 'hidden'}>
        <div class="list form"><label class="field"><span>Nom</span><input id="sname" value="${esc(mode === 'man' ? existing.name : '')}" placeholder="Foot entre amis"></label></div>
        <p class="note">Si ta montre affiche « calories actives », c'est ce chiffre qu'il faut, pas le total.</p>
      </div>
      <div class="list form"><label class="field"><span>Dépense</span><input id="skcal" inputmode="numeric" value="${existing ? r0(existing.kcal) : ''}"><em>kcal</em></label></div>
      <button class="btn wide">${existing ? 'Mettre à jour' : 'Ajouter'}</button>
      ${existing ? '<button type="button" class="btn plain danger wide" id="sdel">Supprimer</button>' : ''}
    </form>`);
  let kcalTouched = !!existing;
  const calc = () => {
    if (mode === 'list') {
      act = ACTIVITIES.find((a) => a.id === $('#sact').value);
      const min = num($('#smin').value);
      const est = netKcal(act.met, kg, min);
      $('#sinfo').textContent = `Estimation : (${act.met} − 1) MET × ${f1(kg)} kg × ${min} min = ${est} kcal en plus de ton maintien (Compendium ${act.src}).`;
      if (!kcalTouched) $('#skcal').value = est;
    } else if (mode === 'steps') {
      const steps = num($('#ssteps').value);
      const min = r0(steps / STEP_CADENCE);
      const est = netKcal(STEP_MET, kg, min);
      $('#stinfo').textContent = `≈ ${min} min de marche (${STEP_CADENCE} pas/min) → (${STEP_MET} − 1) MET × ${f1(kg)} kg = ${est} kcal. Repère : Tudor-Locke et al., BJSM 2018.`;
      if (!kcalTouched) $('#skcal').value = steps ? est : '';
    }
  };
  calc();
  $('#sact').onchange = () => { kcalTouched = false; calc(); };
  $('#smin').oninput = () => { kcalTouched = false; calc(); };
  $('#ssteps').oninput = () => { kcalTouched = false; calc(); };
  $('#skcal').oninput = () => (kcalTouched = true);
  sh.querySelectorAll('#seg-mode button').forEach((b) => b.onclick = () => {
    mode = b.dataset.v;
    sh.querySelectorAll('#seg-mode button').forEach((x) => x.classList.toggle('on', x === b));
    $('#sp-list').hidden = mode !== 'list'; $('#sp-steps').hidden = mode !== 'steps'; $('#sp-man').hidden = mode !== 'man';
    kcalTouched = false; if (mode === 'man') $('#skcal').value = ''; else calc();
  });
  $('#spf').onsubmit = (e) => {
    e.preventDefault();
    const kcal = num($('#skcal').value);
    if (kcal <= 0) return toast('Indique les calories');
    const id = existing?.id || uid();
    let item;
    if (mode === 'man') item = { id, act: null, name: $('#sname').value.trim() || 'Sport', min: null, kcal };
    else if (mode === 'steps') {
      const steps = r0(num($('#ssteps').value));
      if (steps <= 0) return toast('Indique le nombre de pas');
      item = { id, act: 'pas', name: 'Marche', steps, min: r0(steps / STEP_CADENCE), kcal };
    } else item = { id, act: act.id, name: act.name, min: num($('#smin').value), kcal };
    const d = day(date), i = d.sport.findIndex((s) => s.id === item.id);
    if (i >= 0) d.sport[i] = item; else d.sport.push(item);
    save(); closeSheet(); render(); toast('Activité enregistrée');
  };
  $('#sdel') && ($('#sdel').onclick = () => {
    const d = day(date), i = d.sport.findIndex((s) => s.id === existing.id);
    d.sport.splice(i, 1); save(); closeSheet(); render();
    toast('Activité supprimée', () => { day(date).sport.splice(i, 0, existing); save(); render(); });
  });
}

/* ============ Poids ============ */
function openWeight(date = today()) {
  const list = sortedWeights().reverse(), here = S.weights.find((x) => x.date === date);
  openSheet('Poids', `
    <form id="wf">
      <div class="list form">
        <label class="field"><span>Date</span><input type="date" id="wdate" value="${date}" max="${today()}" required></label>
        <label class="field"><span>Poids</span><input id="wkg" inputmode="decimal" value="${here ? r1(here.kg) : ''}" placeholder="${f1(currentWeight())}"><em>kg</em></label>
      </div>
      <button class="btn wide">Noter</button>
    </form>
    ${list.length ? `<p class="label">Pesées</p><div class="list">${list.map((x) => `<div class="fr"><span class="t">${f1(x.kg)} kg<small>${esc(cap(frDate(x.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })))}</small></span><button class="add quiet" data-wdel="${x.date}" aria-label="Supprimer cette pesée">${icon('trash')}</button></div>`).join('')}</div>` : ''}`);
  $('#wdate').onchange = () => { const w = S.weights.find((x) => x.date === $('#wdate').value); $('#wkg').value = w ? r1(w.kg) : ''; };
  $('#wf').onsubmit = (e) => {
    e.preventDefault();
    const kg = num($('#wkg').value), d = $('#wdate').value;
    if (!d || d > today()) return toast('Choisis une date passée ou aujourd\'hui');
    if (kg < 30 || kg > 300) return toast('Indique ton poids en kg');
    setWeights(S.weights.filter((x) => x.date !== d).concat({ date: d, kg }));
    closeSheet(); toast('Poids noté');
  };
  $$('[data-wdel]').forEach((b) => b.onclick = () => {
    const w = S.weights.find((x) => x.date === b.dataset.wdel);
    // Le poids du profil sert de secours quand il n'y a plus de pesée.
    if (S.weights.length === 1) S.profile.weight = w.kg;
    setWeights(S.weights.filter((x) => x !== w)); openWeight(date);
    toast('Pesée supprimée', () => { setWeights(S.weights.filter((x) => x.date !== w.date).concat(w)); if ($('#wf')) openWeight(date); });
  });
}
function setWeights(list) { S.weights = list; recordPlan(); save(); render(); }

/* ============ Résumé ============ */
const PERIODS = { week: [7, 'Semaine'], month: [30, 'Mois'], quarter: [91, '3 mois'] };
let period = 'week';
const isWalk = (s) => ['pas', 'marche', 'marche-rapide'].includes(s.act) || (!s.act && /^(marche|promenade|balade)/.test(plain(s.name)));
const mean = (list, f) => (list.length ? list.reduce((a, x) => a + f(x), 0) / list.length : 0);

function renderResume() {
  const end = today(), g = goalFor(end), n = PERIODS[period][0];
  const vals = [...Array(n)].map((_, i) => shiftDate(end, i - n + 1)).map((k) => ({ k, ...dayTotals(k) }));
  const logged = vals.filter((v) => v.kcal > 0), past = logged.filter((v) => v.k !== end);
  const base = past.length ? past : logged; // la journée en cours fausserait la moyenne
  const over = base.filter((v) => v.kcal > v.budget).length, reached = base.filter((v) => v.prot >= v.goal.prot - 0.5).length;
  const sport = vals.flatMap((v) => peekDay(v.k).sport), walks = sport.filter(isWalk).length, sessions = sport.length - walks;
  let streak = 0; { let k = end; if (!dayTotals(k).kcal) k = shiftDate(k, -1); while (dayTotals(k).kcal > 0) { streak++; k = shiftDate(k, -1); } }
  const shortDate = (k, o = {}) => frDate(k, { day: 'numeric', month: 'short', ...o });
  const range = `${vals[0].k.slice(0, 7) === end.slice(0, 7) ? parseKey(vals[0].k).getDate() : shortDate(vals[0].k)} au ${shortDate(end)}`;
  const average = mean(base, (v) => v.kcal), days = base.length > 1 ? `${base.length} jours notés` : '1 jour noté';
  $('#app').innerHTML = `
    <header class="head"><h1><b>Résumé</b> ${range}</h1><nav>${askBtn()}</nav></header>
    <section class="block">
      ${segmented('seg-period', Object.entries(PERIODS).map(([v, x]) => [v, x[1]]), period)}
      ${base.length ? `<div class="big">${bigNumber(average)}<p><b>kcal par jour</b>en moyenne${!past.length ? '<br>aujourd\'hui seulement' : logged.length > past.length ? '<br>sans aujourd\'hui' : ''}<br>objectif ${fmt(g.kcal)}</p></div>
      <p class="verdict">${over ? plural(over, 'jour') : 'Aucun jour'} au-dessus du budget, sur ${days}</p>` : '<p class="verdict">Rien de noté sur cette période.</p>'}
    </section>
    ${base.length ? relief(vals) : ''}
    <div class="base">${base.length ? reliefAxis(vals) : ''}${weightCurve(vals[0].k)}</div>
    <section class="stat"><div><h2>Protéines</h2>${base.length ? `<strong>${r0(mean(base, (v) => v.prot))} g</strong>` : ''}</div><small>${base.length ? `par jour, cible ${g.prot} g, atteinte ${plural(reached, 'jour')} sur ${base.length}` : 'Rien de noté'}</small>
      <div class="mbar"><i style="width:${g.prot > 0 ? Math.min((mean(base, (v) => v.prot) / g.prot) * 100, 100) : 0}%"></i></div></section>
    <section class="stat"><div><h2>Séances</h2><strong>${period === 'week' ? `${sessions} <small>sur 3</small>` : sessions}</strong></div><small>${period === 'week' ? 'sur 7 jours' : `soit ${f1((sessions * 7) / n)} par semaine`}, ${walks ? `${plural(walks, 'marche')} à part` : 'marches non comptées'}</small>${period === 'week' ? pips(sessions, 3) : ''}</section>
    <section class="stat"><div><h2>Régularité</h2><strong>${streak} <small>sur 14</small></strong></div><small>${streak > 1 ? 'jours notés' : 'jour noté'} d'affilée, défi des 14 jours</small>${pips(streak, 14)}</section>
    <div class="end"></div>`;
  $$('#seg-period button').forEach((b) => b.onclick = () => { period = b.dataset.v; seenAverage = average; render(); });
  $$('[data-goday]').forEach((b) => b.onclick = () => { curDate = b.dataset.goday; showTab('journal'); });
  $('#wmore').onclick = () => openWeight();
  // À l'ouverture et au changement de période : le paysage se découvre de gauche à droite, dans le sens du temps.
  if (seen !== 'resume' || seenAverage !== null) {
    move($('.relief svg'), [{ clipPath: 'inset(-4px 100% 0 0)' }, { clipPath: 'inset(-4px 0 0 0)' }], { duration: 460 });
    if (base.length) countTo($('.big .n'), seenAverage || 0, average, 400);
    seen = 'resume'; seenAverage = null;
  }
}
let seenAverage = null; // moyenne affichée juste avant de changer de période
const pips = (n, of) => `<div class="pips" aria-hidden="true">${[...Array(of)].map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div>`;

// 7 ou 30 jours ; sur 3 mois, une valeur par semaine (moyenne des jours notés, sans aujourd'hui).
function reliefDays(vals) {
  const end = today(), withMeals = vals.map((v) => ({ ...v, meals: MEALS.map((m) => sumEntries(peekDay(v.k).meals[m.id]).kcal) }));
  if (period !== 'quarter') return withMeals.map((v) => ({ ...v, running: v.k === end }));
  return [...Array(13)].map((_, i) => {
    const w = withMeals.slice(i * 7, i * 7 + 7), l = w.filter((v) => v.kcal > 0 && v.k !== end);
    return { k: w[0].k, kcal: mean(l, (v) => v.kcal), budget: mean(l.length ? l : w, (v) => v.budget), meals: MEALS.map((_, x) => mean(l, (v) => v.meals[x])) };
  });
}
// Courbe qui passe exactement par chaque valeur, sans jamais la dépasser entre deux jours.
function smooth(p) {
  const n = p.length, slope = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const m = p.map((_, i) => (i === 0 || i === n - 1 || slope[i - 1] * slope[i] <= 0 ? 0 : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i])));
  return p.slice(1).map((q, i) => { const h = (q[0] - p[i][0]) / 3; return `C${[p[i][0] + h, p[i][1] + m[i] * h, q[0] - h, q[1] - m[i + 1] * h, q[0], q[1]].map((v) => v.toFixed(1)).join(' ')}`; }).join('');
}
// Le paysage de la période : les 4 repas empilés, le trait du budget, et la part en trop hachurée.
function relief(vals) {
  const W = 393, H = 196, cols = reliefDays(vals), L = W / cols.length;
  const max = Math.max(...cols.map((c) => Math.max(c.kcal, c.budget)), 1) * 1.03, y = (v) => H - (Math.max(v, 0) / max) * H;
  const runs = []; let run = null, id = 0; // suites de jours notés : un jour vide coupe le paysage, le jour en cours est à part
  cols.forEach((c, i) => {
    if (!(c.kcal > 0)) { run = null; return; }
    if (!run || c.running) runs.push(run = { days: [], running: c.running });
    run.days.push([c, i]);
  });
  const shape = (days, x) => {
    const p = days.map(([c, i]) => [(i + 0.5) * L, y(c.meals.slice(0, x + 1).reduce((a, b) => a + b, 0))]), x0 = p[0][0] - L / 2, x1 = p[p.length - 1][0] + L / 2;
    const line = `M${x0.toFixed(1)} ${p[0][1].toFixed(1)}H${p[0][0].toFixed(1)}${smooth(p)}H${x1.toFixed(1)}`;
    return { line, area: `${line}V${H + 1}H${x0.toFixed(1)}Z` };
  };
  const layers = runs.map((r) => `<g class="${r.running ? 'running' : ''}">${[3, 2, 1, 0].map((x) => {
    const s = shape(r.days, x), clip = `rc${id++}`;
    return `<g class="${MEALS[x].id}"><path fill="var(--c)" d="${s.area}"/>${r.running ? '' : `<clipPath id="${clip}"><path d="${s.area}"/></clipPath><g clip-path="url(#${clip})"><g class="niv">${[1, 2, 3, 4, 5, 6].map((q) => `<path d="${s.line}" transform="translate(0 ${q * 13})"/>`).join('')}</g></g>`}</g>`;
  }).join('')}</g>`).join('');
  const excess = runs.map((r) => {
    const days = r.days.filter(([c]) => c.kcal > c.budget), clip = `rc${id++}`;
    return days.length ? `<clipPath id="${clip}"><path d="${shape(r.days, 3).area}"/></clipPath><g clip-path="url(#${clip})">${days.map(([c, i]) => `<rect x="${(i * L).toFixed(1)}" y="0" width="${L.toFixed(1)}" height="${y(c.budget).toFixed(1)}" fill="url(#hatch)"/>`).join('')}</g>` : '';
  }).join('');
  const inset = period === 'week' ? 3 : 0;
  const says = period === 'week' ? cols.map((c) => `${frDate(c.k, { weekday: 'long' })} ${c.kcal ? fmt(c.kcal) + ' sur ' + fmt(c.budget) : 'rien de noté'}`).join(', ') : period === 'month' ? 'jour par jour' : 'moyenne par semaine';
  return `<div class="legend">${MEALS.map((m) => `<span class="${m.id}"><i></i>${m.name}</span>`).join('')}<span><i class="bud"></i>Budget</span></div>
    <div class="relief" role="img" aria-label="Calories comparées au budget : ${esc(says)}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <defs><pattern id="hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="2.5" height="8" fill="var(--alert)"/></pattern></defs>
      ${cols.map((c, i) => (c.kcal > 0 ? '' : `<path class="none" d="M${(i * L + 2).toFixed(1)} ${H - 1}h${(L - 4).toFixed(1)}"/>`)).join('')}${layers}${excess}
      <path class="budget" d="${cols.map((c, i) => `M${(i * L + inset).toFixed(1)} ${y(c.budget).toFixed(1)}h${(L - 2 * inset).toFixed(1)}`).join('')}"/></svg></div>`;
}
// Sous le paysage : les jours de la semaine s'ouvrent dans le Journal ; sinon quelques dates repères.
function reliefAxis(vals) {
  const n = period === 'quarter' ? 13 : vals.length;
  const marks = period === 'week'
    ? vals.map((v) => `<button data-goday="${v.k}" class="${v.k === today() ? 'tod' : ''}" aria-label="Voir ${esc(dateSub(v.k).toLowerCase())}">${frDate(v.k, { weekday: 'narrow' })}</button>`)
    : [...Array(n)].map((_, i) => ((period === 'month' ? i % 7 === 3 : i % 4 === 1) ? `<span style="grid-column:${i + 1}">${frDate(vals[period === 'month' ? i : i * 7].k, { day: 'numeric', month: 'numeric' })}</span>` : ''));
  return `<div class="axis" style="grid-template-columns:repeat(${n},minmax(0,1fr))">${marks.join('')}</div>`;
}

// Courbe de poids : pesées de la période, plus la dernière d'avant comme point de départ.
function weightCurve(from) {
  const all = sortedWeights(), inside = all.filter((x) => x.date >= from), before = all.filter((x) => x.date < from).slice(-1);
  const pts = before.concat(inside), last = pts[pts.length - 1];
  const button = `<button id="wmore">${all.length ? 'Voir et noter mes pesées' : 'Noter mon poids'}</button>`;
  if (!last) return `<section class="weight"><h2>Poids</h2><p>Aucune pesée. Une fois par semaine, le matin, suffit pour voir la tendance.</p>${button}</section>`;
  const first = pts[0], diff = r1(last.kg - first.kg), d = (k) => frDate(k, { day: 'numeric', month: 'short' });
  const text = pts.length < 2 ? 'Encore une pesée pour voir la tendance' : `${diff === 0 ? 'Stable' : `${f1(Math.abs(diff))} kg de ${diff < 0 ? 'moins' : 'plus'}`} depuis le ${d(first.date)}`;
  let chart = '';
  if (pts.length > 1) {
    const x0 = parseKey(first.date), span = parseKey(last.date) - x0, kgs = pts.map((p) => p.kg);
    const mid = (Math.max(...kgs) + Math.min(...kgs)) / 2, half = Math.max(0.5, (Math.max(...kgs) - Math.min(...kgs)) / 2);
    const X = (p) => (6 + ((parseKey(p.date) - x0) / span) * 349).toFixed(1), Y = (p) => (32 - ((p.kg - mid) / half) * 16).toFixed(1);
    const dot = (p) => `<circle cx="${X(p)}" cy="${Y(p)}" r="5.5"/>`;
    chart = `<svg viewBox="0 0 361 88" role="img" aria-label="Courbe de poids, ${esc(text)}"><polyline points="${pts.map((p) => X(p) + ',' + Y(p)).join(' ')}"/>${dot(first)}${dot(last)}
      <text x="0" y="${+Y(first) + (first.kg >= mid ? -11 : 21)}">${f1(first.kg)} kg</text><text x="0" y="84">${d(first.date)}</text><text x="361" y="84" text-anchor="end">${d(last.date)}</text></svg>`;
  }
  return `<section class="weight"><div><h2>Poids</h2><strong>${f1(last.kg)} kg</strong></div><p>${text}</p>${chart}${button}</section>`;
}

/* ============ Profil ============ */
const setRow = (attr, label, value) => `<button class="set" ${attr}><span>${label}</span><span>${value}${icon('chev')}</span></button>`;
const GOAL_SHORT = { lose: 'Perdre du poids', recomp: 'Gras en moins, muscle en plus', maintain: 'Maintenir', gain: 'Prendre du muscle' };

function renderProfil() {
  const p = S.profile, t = targets();
  const gap = Math.abs(p.delta), backup = S.lastBackup ? frDate(S.lastBackup, { day: 'numeric', month: 'short' }) : 'jamais';
  const mine = (id, label, value) => `<button data-set="${id}"><small>${label}</small>${value}</button>`;
  $('#app').innerHTML = `
    <header class="head"><h1><b>Profil</b></h1><nav>${askBtn()}</nav></header>
    ${backupDue() ? `<div class="due"><span><b>${S.lastBackup ? 'Sauvegarde ancienne' : 'Aucune sauvegarde'}</b>${S.lastBackup ? `Dernière : ${esc(dateSub(S.lastBackup).toLowerCase())}.` : 'Téléphone perdu ou app supprimée = journal perdu.'}</span><button class="btn small" data-backup>Sauvegarder</button></div>` : ''}
    <section class="block">
      <button class="goal" data-set="goal"><span>Objectif</span><b>${GOAL_SHORT[p.goal]}${icon('chev')}</b></button>
      <div class="big">${bigNumber(t.kcal)}<p><b>kcal par jour</b>${p.delta ? `${fmt(t.maint)} ${p.delta < 0 ? '−' : '+'} ${fmt(gap)}` : 'ton maintien'}</p></div>
    </section>
    <button class="set sum" data-set="maint"><span>Maintien<small>ce que tu dépenses en une journée</small></span><span>${fmt(t.maint)} kcal${icon('chev')}</span></button>
    ${p.goal === 'gain' ? `<button class="set sum" data-set="delta"><span>Surplus<small>ce que tu manges en plus</small></span><span>${fmt(gap)} kcal${icon('chev')}</span></button>` : ''}
    ${planHills(p, t)}
    <div class="base me">${mine('weight', 'Poids', f1(currentWeight()) + ' kg')}${mine('body', 'Âge', p.age + ' ans')}${mine('body', 'Taille', p.height + ' cm')}${mine('body', 'Sexe', p.sex === 'm' ? 'Homme' : 'Femme')}</div>
    ${belowBmrWarning(t)}
    <p class="note">Tes jours passés gardent l'objectif qu'ils avaient.</p>
    <div class="set" style="margin-top:8px"><span>Apparence</span>${segmented('seg-theme', [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']], savedTheme() || 'auto')}</div>
    ${setRow('data-backup', 'Sauvegarder mes données', backup)}
    <label class="set"><span>Restaurer une sauvegarde</span><span>${icon('chev')}</span><input type="file" id="imp" accept="application/json,.json" hidden></label>
    ${rescueCopies().length ? setRow('data-rescue', 'Envoyer la copie de secours', '') : ''}
    ${setRow('id="redo"', 'Refaire le questionnaire', '')}
    <p class="note">Tes données sont uniquement sur ce téléphone.</p>
    <p class="note">Aliments de base : Base de données suisse des valeurs nutritives V 7.1 (OSAV). Produits : Open Food Facts (ODbL). Sport : Compendium of Physical Activities. Protéines : ISSN 2017.</p>
    <div class="end"></div>`;
  if (seen !== 'profil') { // à l'ouverture seulement
    $$('.plan .hill').forEach((x, i) => move(x, [{ height: 0, opacity: 0 }, { height: x.style.height, opacity: 1 }], { duration: 340, delay: i * 40 }));
    drawLines($$('.plan .lines path'), 520, 120); countTo($('.big .n'), t.maint, t.kcal, 420); seen = 'profil';
  }
  $$('[data-set]').forEach((b) => b.onclick = () => SETTINGS[b.dataset.set]());
  wireEdges();
  $$('[data-backup]').forEach((b) => b.onclick = exportBackup);
  $$('#seg-theme button').forEach((b) => b.onclick = () => { setTheme(b.dataset.v); render(); });
  $('[data-rescue]') && ($('[data-rescue]').onclick = sendRescue);
  $('#imp').onchange = (e) => restoreBackup(e.target);
  $('#redo').onclick = () => {
    ob = Object.assign(freshOb(), { prev: p, goal: p.goal, sex: p.sex, age: p.age, height: p.height, weight: r1(currentWeight()), activity: p.activity, maintMode: p.maintMode, maintManual: p.maintManual || '', sportIncluded: !p.addSport, deficit: Math.abs(p.delta) });
    S.profile = null; render(); window.scrollTo(0, 0);
  };
}
// L'objectif en coupe : l'épaisseur de chaque couche suit ses kcal. Le déficit reste vide, en pointillé.
function planHills(p, t) {
  const kcal = { breakfast: t.prot * 4, lunch: t.carbs * 4, dinner: t.fat * 9 }, scale = 316 / Math.max(t.maint, kcal.breakfast + kcal.lunch + kcal.dinner, 1);
  const layer = (id, i, name, detail, value, set) => {
    const pad = i ? OVERLAP : 0, h = Math.max(48 + pad, kcal[id] * scale);
    return `<section class="hill full ${id}" style="height:${h.toFixed(1)}px;padding-bottom:${pad}px;z-index:${4 - i}">${hillArt(id, h)}${set ? `<button class="all" data-set="${set}" aria-label="Régler : ${name}, ${value}"></button>` : ''}<div class="txt"><b>${name}</b><small>${fmt(kcal[id])} kcal, ${detail}</small></div><span class="v">${value}</span>${set ? icon('chev') : '<i class="gap"></i>'}</section>`;
  };
  const deficit = p.goal === 'lose' || p.goal === 'recomp' ? `<section class="hill snack" style="height:${Math.max(50 + OVERLAP, Math.abs(p.delta) * scale + OVERLAP).toFixed(1)}px;padding-bottom:${OVERLAP}px"><button class="all" data-set="delta" aria-label="Régler le déficit"></button><div class="txt"><b>Déficit</b></div><span class="v">${fmt(Math.abs(p.delta))} kcal</span>${icon('chev')}</section>` : '';
  return `<div class="hills plan"${deficit ? '' : ' style="margin-top:34px"'}>${layer('breakfast', 0, 'Protéines', `${f1(p.protPerKg)} g par kilo`, `${t.prot} g`, 'prot')}${layer('lunch', 1, 'Glucides', 'le reste', `${t.carbs} g`)}${layer('dinner', 2, 'Lipides', '30 % de l\'objectif', `${t.fat} g`)}${deficit}</div>`;
}
// Applique un réglage, retient l'objectif du jour et ferme la feuille.
function applyProfile(change) {
  Object.assign(S.profile, change); recordPlan(); save(); closeSheet(); render(); toast('Enregistré');
}
const planLine = (p) => { const t = targets(p, currentWeight()); return `Maintien ${fmt(t.maint)} ${p.delta <= 0 ? '−' : '+'} ${fmt(Math.abs(p.delta))} = <b>${fmt(t.kcal)} kcal par jour</b>`; };

const SETTINGS = {
  weight: () => openWeight(),
  goal() {
    const p = S.profile;
    openSheet('Objectif', `<div class="list">${GOALS.map((g) => `<button class="row pick ${g.id === p.goal ? 'sel' : ''}" data-goal="${g.id}"><span><b>${g.name}</b><small>${g.desc}</small></span><i class="radio"></i></button>`).join('')}</div>
      <p class="note">Changer d'objectif remet l'écart de calories et les protéines conseillés pour celui-ci. Tu peux les ajuster ensuite.</p>`);
    $$('[data-goal]').forEach((b) => b.onclick = () => {
      const g = GOALS.find((x) => x.id === b.dataset.goal);
      if (g.id === p.goal) return closeSheet();
      applyProfile({ goal: g.id, delta: g.delta, protPerKg: g.prot });
    });
  },
  maint() {
    const p = S.profile, kg = currentWeight();
    let mode = p.maintMode, level = p.activity;
    openSheet('Maintien', `
      <p class="note">Les calories que tu dépenses en une journée, avant déficit ou surplus.</p>
      ${segmented('seg-maint', [['calc', 'Calculé'], ['manual', 'Je le connais']], mode)}
      <div id="m-calc"><p class="label">Hors séances de sport, ton quotidien</p><div class="list">${ACTIVITY_LEVELS.map((a) => `<button type="button" class="row pick ${a.v === level ? 'sel' : ''}" data-level="${a.v}"><span><b>${a.name}</b><small>${a.desc}</small></span><i class="radio"></i></button>`).join('')}</div><p class="note" id="mnote"></p></div>
      <div id="m-manual"><div class="list form"><label class="field"><span>Maintien</span><input id="mkcal" inputmode="numeric" value="${p.maintManual ? r0(p.maintManual) : targets().maint}"><em>kcal</em></label></div></div>
      <div class="list form" style="margin-top:12px"><label class="field toggle"><span>Ajouter le sport du journal au budget</span><input type="checkbox" id="msport" ${p.addSport ? 'checked' : ''}><i class="sw"></i></label></div>
      <p class="note">Désactive-le seulement si ton maintien compte déjà tes séances, sinon elles manqueraient ou compteraient deux fois.</p>
      <button class="btn wide" id="mok">Enregistrer</button>`);
    const upd = () => {
      $('#m-calc').hidden = mode !== 'calc'; $('#m-manual').hidden = mode !== 'manual';
      $('#mnote').innerHTML = `${fmt(bmrOf(p, kg))} kcal de métabolisme de base × ${String(level).replace('.', ',')} = <b>${fmt(bmrOf(p, kg) * level)} kcal</b>`;
    };
    upd();
    $$('#seg-maint button').forEach((b) => b.onclick = () => { mode = b.dataset.v; $$('#seg-maint button').forEach((x) => x.classList.toggle('on', x === b)); upd(); });
    $$('[data-level]').forEach((b) => b.onclick = () => { level = +b.dataset.level; $$('[data-level]').forEach((x) => x.classList.toggle('sel', x === b)); upd(); });
    $('#mok').onclick = () => {
      const kcal = num($('#mkcal').value);
      if (mode === 'manual' && (kcal < 1000 || kcal > 6000)) return toast('Maintien entre 1000 et 6000 kcal');
      applyProfile({ maintMode: mode, activity: level, addSport: $('#msport').checked, ...(mode === 'manual' ? { maintManual: kcal } : {}) });
    };
  },
  delta() {
    const p = S.profile, up = p.goal === 'gain', name = deltaLabel(p.goal);
    const trial = () => { const v = Math.abs(num($('#dv').value)); return { ...p, delta: up ? v : -v }; };
    openSheet(`${name} par jour`, `
      <form id="df"><div class="list form"><label class="field"><span>${name}</span><input id="dv" inputmode="numeric" value="${Math.abs(r0(p.delta))}"><em>kcal</em></label></div>
      <div class="chips">${(up ? [150, 250, 300, 400] : [200, 300, 400, 500]).map((c) => `<button type="button" class="chip" data-dv="${c}">${c}</button>`).join('')}</div>
      <p class="note" id="dline"></p><div id="dwarn"></div><button class="btn wide">Enregistrer</button></form>`);
    const upd = () => { const x = trial(); $('#dline').innerHTML = planLine(x); $('#dwarn').innerHTML = belowBmrWarning(targets(x, currentWeight())); };
    upd(); $('#dv').oninput = upd;
    $$('[data-dv]').forEach((b) => b.onclick = () => { $('#dv').value = b.dataset.dv; upd(); });
    $('#df').onsubmit = (e) => { e.preventDefault(); const x = trial(); if (Math.abs(x.delta) > 1500) return toast('Écart de 1500 kcal au maximum'); applyProfile({ delta: x.delta }); };
  },
  prot() {
    const p = S.profile, kg = currentWeight();
    openSheet('Protéines', `<form id="prf"><div class="list form"><label class="field"><span>Protéines</span><input id="prv" inputmode="decimal" value="${p.protPerKg}"><em>g/kg</em></label></div><p class="note" id="prline"></p><button class="btn wide">Enregistrer</button></form>`);
    const upd = () => { const v = num($('#prv').value); $('#prline').innerHTML = `${f1(v)} g × ${f1(kg)} kg = <b>${r0(v * kg)} g par jour</b>. Repère de l'ISSN : 1,4 à 2,0 g/kg pour les personnes qui s'entraînent.`; };
    upd(); $('#prv').oninput = upd;
    $('#prf').onsubmit = (e) => { e.preventDefault(); const v = num($('#prv').value); if (v < 0.8 || v > 3.5) return toast('Protéines entre 0,8 et 3,5 g/kg'); applyProfile({ protPerKg: v }); };
  },
  body() {
    const p = S.profile; let sex = p.sex;
    openSheet('Moi', `<p class="note">Sert à estimer ton métabolisme de base.</p><form id="bf">${segmented('seg-bsex', [['m', 'Homme'], ['f', 'Femme']], sex)}
      <div class="list form"><label class="field"><span>Âge</span><input id="bage" inputmode="numeric" value="${p.age}"><em>ans</em></label><label class="field"><span>Taille</span><input id="bheight" inputmode="numeric" value="${p.height}"><em>cm</em></label></div>
      <button class="btn wide">Enregistrer</button></form>`);
    $$('#seg-bsex button').forEach((b) => b.onclick = () => { sex = b.dataset.v; $$('#seg-bsex button').forEach((x) => x.classList.toggle('on', x === b)); });
    $('#bf').onsubmit = (e) => {
      e.preventDefault(); const age = num($('#bage').value), height = num($('#bheight').value);
      if (age < 14 || age > 100 || height < 120 || height > 230) return toast('Vérifie âge et taille');
      applyProfile({ sex, age, height });
    };
  },
};

/* Sauvegarde */
function backupDue() {
  const used = Object.values(S.diary).some((d) => Object.values(d.meals).some((m) => m.length));
  return used && (!S.lastBackup || S.lastBackup < shiftDate(today(), -30));
}
async function exportBackup() {
  const how = await sendFile(`suivi-nutrition-${today()}.json`, JSON.stringify({ ...fullState(), lastBackup: today() }), 'application/json');
  if (!how) return toast('Sauvegarde annulée');
  S.lastBackup = today(); save(); justFailed = false; // le fichier, lui, est bien parti
  if (!S.profile) keepOb(); // questionnaire en cours : garder ce qui vient d'être tapé
  render(); toast(how === 'share' ? 'Sauvegarde faite' : 'Vérifie que le fichier est dans tes téléchargements');
}
// Données qui n'ont pas pu être lues : envoyées telles quelles, pour essayer de les réparer.
async function sendRescue() {
  const how = await sendFile(`suivi-nutrition-secours-${today()}.txt`, rescueCopies().join('\n\n'), 'text/plain');
  toast(how === 'share' ? 'Copie de secours envoyée' : how ? 'Vérifie que le fichier est dans tes téléchargements' : 'Envoi annulé');
}
// Menu de partage sur iPhone, téléchargement ailleurs. Renvoie 'share', 'file' ou null si annulé.
async function sendFile(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    // iPhone : menu de partage, puis « Enregistrer dans Fichiers »
    try { await navigator.share({ files: [file] }); return 'share'; }
    catch (e) { if (e.name === 'AbortError') return null; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'file';
}
async function restoreBackup(input) {
  const file = input.files[0]; input.value = ''; if (!file) return;
  let data = null; try { data = JSON.parse(await file.text()); } catch {}
  if (!data || !data.profile || !data.diary) return toast('Fichier de sauvegarde invalide');
  if (S.profile && !confirm('Remplacer les données actuelles par cette sauvegarde ?')) return;
  const before = S;
  try { S = migrateState(data); } catch { S = before; return toast('Sauvegarde illisible : rien n\'a changé'); }
  ob = null; save(); render();
  toast('Sauvegarde restaurée', before.profile ? () => { S = before; save(); render(); } : null);
}

/* ============ Demander à Claude (gratuit : copier le contexte + ouvrir Claude) ============ */
function contextText(question) {
  const p = S.profile, t = targets(), k = curDate, d = peekDay(k), tot = dayTotals(k);
  const goal = GOALS.find((g) => g.id === p.goal).name;
  const lines = [];
  lines.push('Voici mes données de suivi (app perso). Réponds en français, de façon concrète et chiffrée.');
  lines.push('');
  lines.push('PROFIL');
  lines.push(`- ${p.sex === 'm' ? 'Homme' : 'Femme'}, ${p.age} ans, ${p.height} cm, ${r1(currentWeight())} kg`);
  lines.push(`- Objectif : ${goal}`);
  lines.push(`- Maintien : ${fmt(t.maint)} kcal (${p.maintMode === 'manual' ? 'saisi à la main' : 'calculé : Mifflin-St Jeor × ' + p.activity})`);
  lines.push(`- ${p.delta < 0 ? 'Déficit' : p.delta > 0 ? 'Surplus' : 'Écart'} : ${fmt(Math.abs(p.delta))} kcal/jour → objectif ${fmt(t.kcal)} kcal`);
  lines.push(`- Cibles : protéines ${t.prot} g (${p.protPerKg} g/kg), glucides ${t.carbs} g, lipides ${t.fat} g`);
  lines.push(`- Sport du journal ${p.addSport ? 'ajouté au budget' : 'déjà inclus dans le maintien'} ; dépense sport estimée en net (MET − 1)`);
  lines.push('');
  lines.push(`JOURNAL DU ${dateSub(k).toUpperCase()}`);
  lines.push(`- Mangé ${fmt(tot.kcal)} kcal / budget ${fmt(tot.budget)} · P ${r0(tot.prot)} g · G ${r0(tot.carbs)} g · L ${r0(tot.fat)} g`);
  MEALS.forEach((m) => {
    const list = d.meals[m.id];
    if (list.length) lines.push(`- ${m.name} : ${list.map((e) => `${e.food.name}${e.food.brand ? ' (' + e.food.brand + ')' : ''} ${f1(e.grams)} g = ${fmt(entryValues(e).kcal)} kcal`).join(' ; ')}`);
  });
  if (d.sport.length) lines.push(`- Sport : ${d.sport.map((s) => `${s.name}${s.steps ? ' ' + fmt(s.steps) + ' pas' : s.min ? ' ' + s.min + ' min' : ''} = ${fmt(s.kcal)} kcal`).join(' ; ')}`);
  lines.push('');
  lines.push('7 DERNIERS JOURS');
  const days = [...Array(7)].map((_, i) => shiftDate(k, i - 6));
  const logged = days.map((x) => ({ x, ...dayTotals(x) })).filter((v) => v.kcal > 0);
  lines.push(`- Jours notés : ${logged.length}/7${logged.length ? ` · moyenne ${fmt(logged.reduce((a, v) => a + v.kcal, 0) / logged.length)} kcal` : ''}`);
  const sessions = days.flatMap((x) => peekDay(x).sport.map((s) => `${parseKey(x).toLocaleDateString('fr-CH', { weekday: 'short' })} ${s.name}${s.steps ? ' ' + fmt(s.steps) + ' pas' : s.min ? ' ' + s.min + ' min' : ''}`));
  lines.push(`- Séances : ${sessions.length ? sessions.join(' ; ') : 'aucune'}`);
  const w = [...S.weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-6);
  if (w.length) lines.push(`- Poids : ${w.map((x) => `${x.date.slice(5).split('-').reverse().join('.')} ${r1(x.kg)} kg`).join(' · ')}`);
  lines.push('');
  lines.push('MA QUESTION');
  lines.push(question || '(écris ta question ici)');
  return lines.join('\n');
}

const ASK_IDEAS = [
  'Ma journée est-elle cohérente avec mon objectif ?',
  'Que manger ce soir pour atteindre mes protéines ?',
  'Mon déficit est-il adapté à mon objectif ?',
  'Propose-moi une séance de musculation de 45 min.',
];

function openAsk() {
  const sh = openSheet('Demander à Claude', `
    <p class="note">Gratuit : l'app copie tes chiffres et ta question, puis ouvre Claude. Tu n'as plus qu'à coller.</p>
    <div class="list form"><textarea id="askq" rows="3" placeholder="Ta question…"></textarea></div>
    <div class="chips">${ASK_IDEAS.map((q, i) => `<button class="chip" data-idea="${i}">${esc(q).replace(' ?', '&nbsp;?')}</button>`).join('')}</div>
    <button class="btn wide" id="askgo">${icon('copy')}&nbsp;Copier et ouvrir Claude</button>
    <details class="peek"><summary>Voir ce qui sera copié</summary><pre id="askpre"></pre></details>
    <p class="note">Rien n'est envoyé automatiquement. Le texte ne contient ni ton nom ni ton e-mail.</p>`);
  const upd = () => { $('#askpre').textContent = contextText($('#askq').value.trim()); };
  upd();
  $('#askq').oninput = upd;
  sh.querySelectorAll('[data-idea]').forEach((b) => b.onclick = () => { $('#askq').value = ASK_IDEAS[+b.dataset.idea]; upd(); });
  $('#askgo').onclick = async () => {
    const text = contextText($('#askq').value.trim());
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {}
    if (!ok) {
      $('#askpre').closest('details').open = true;
      const r = document.createRange(); r.selectNodeContents($('#askpre'));
      const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
      return toast('Copie auto impossible : sélectionne le texte et copie-le');
    }
    toast('Copié ! Colle-le dans Claude');
    setTimeout(() => { window.location.href = 'https://claude.ai/new'; }, 600);
  };
}

/* ============ Démarrage ============ */
// Créé ici et non dans index.html : l'app démarre même si le téléphone garde encore l'ancienne page.
document.body.insertAdjacentHTML('afterbegin', '<div id="savebar" class="savebar" role="alert" hidden><span><b>Rien ne s\'enregistre.</b> Sauvegarde avant de fermer l\'app.</span><button class="btn small" type="button">Sauvegarder</button></div>');
$('#savebar button').onclick = exportBackup;
S = load();
applyTheme(currentTheme());
render();
if (brokenCopy) alert('Tes données n\'ont pas pu être lues. ' + (brokenCopy === 'ok' ? 'Une copie est gardée sur ce téléphone. ' : 'La copie automatique a échoué : touche d\'abord « Envoyer la copie de secours ». ') + 'Si tu as une sauvegarde, touche ensuite « J\'ai une sauvegarde ».');
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
