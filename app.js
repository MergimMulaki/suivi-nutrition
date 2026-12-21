'use strict';

/* ============ Stockage ============ */
const KEY = 'suivi-nutrition-v1';
const blank = () => ({ profile: null, foods: {}, recents: [], diary: {}, weights: [] });
let S = load();

function load() {
  try {
    const s = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {});
    if (s.profile) s.profile = migrate(s.profile);
    return s;
  } catch { return blank(); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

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
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
const fmt = (n) => r0(n).toLocaleString('fr-CH');
const dkey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dkey(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
function parseKey(k) { const [Y, M, D] = k.split('-').map(Number); return new Date(Y, M - 1, D); }
function shiftDate(k, n) { const d = parseKey(k); d.setDate(d.getDate() + n); return dkey(d); }

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200);
}

function day(k) {
  if (!S.diary[k]) S.diary[k] = { meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, sport: [] };
  return S.diary[k];
}
function peekDay(k) { return S.diary[k] || { meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, sport: [] }; }

function currentWeight() {
  const w = [...S.weights].sort((a, b) => a.date.localeCompare(b.date)).pop();
  return w ? w.kg : S.profile?.weight || 70;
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
  t.budget = targets().kcal + (S.profile.addSport ? t.sport : 0);
  return t;
}

/* ============ Thème clair / sombre ============ */
// Choix gardé sur l'appareil, hors sauvegarde JSON. Sans choix : réglage du téléphone.
const THEME_KEY = 'suivi-nutrition-theme';
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
function savedTheme() { try { return localStorage.getItem(THEME_KEY); } catch { return null; } }
function currentTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const bar = getComputedStyle(document.documentElement).getPropertyValue('--white').trim();
  $('meta[name="theme-color"]').setAttribute('content', bar);
  $('meta[name="color-scheme"]').setAttribute('content', t);
  $$('.themebtn').forEach((b) => {
    b.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
    b.setAttribute('aria-label', t === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre');
  });
}
function toggleTheme() {
  const t = currentTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, t); } catch {}
  applyTheme(t);
}
darkQuery.addEventListener('change', (e) => { if (!savedTheme()) applyTheme(e.matches ? 'dark' : 'light'); });
const themeBtn = () => '<button class="round themebtn" type="button"></button>';
document.addEventListener('click', (e) => { if (e.target.closest('.themebtn')) toggleTheme(); });

/* ============ Navigation ============ */
let tab = 'journal';
let curDate = today();

$$('#tabbar button').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.tab)));

function render() {
  if (!S.profile) { $('#tabbar').hidden = true; $('#askfab').hidden = true; return renderOnboarding(); }
  $('#tabbar').hidden = false; $('#askfab').hidden = false;
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'journal') renderJournal();
  else if (tab === 'resume') renderResume();
  else renderProfil();
  applyTheme(currentTheme());
}
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  tab = b.dataset.tab; render(); window.scrollTo(0, 0);
});

/* ============ Éléments communs ============ */
function segmented(id, opts, val) {
  return `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${String(v) === String(val) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
function actDesc(v) { const a = ACTIVITY_LEVELS.find((x) => x.v === v); return a ? `${a.name.toLowerCase()} (${a.desc.toLowerCase()})` : String(v); }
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
  const dAbs = Math.abs(num(ob.deficit));
  return {
    sex: ob.sex, age: num(ob.age), height: num(ob.height), weight: num(ob.weight), activity: ob.activity, goal: ob.goal,
    maintMode: ob.maintMode, maintManual: num(ob.maintManual), addSport: !(ob.maintMode === 'manual' && ob.sportIncluded),
    delta: ob.goal === 'maintain' ? 0 : ob.goal === 'gain' ? dAbs : -dAbs, protPerKg: g.prot,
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
      ${ob.step > 0 ? `<button class="btn plain" id="ob-back">${icon('left')}Retour</button>` : '<span></span>'}
      <button class="btn" id="ob-next">${last ? 'Commencer' : 'Continuer'}</button>
    </div>`;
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
  $('#ob-next').onclick = () => {
    keepOb();
    if (ob.step === 1) {
      const a = num(ob.age), h = num(ob.height), w = num(ob.weight);
      if (a < 14 || a > 100 || h < 120 || h > 230 || w < 35 || w > 250) return toast('Vérifie âge, taille et poids');
    }
    if (ob.step === 2 && ob.maintMode === 'manual' && (num(ob.maintManual) < 1000 || num(ob.maintManual) > 6000)) return toast('Indique ton maintien en kcal (1000-6000)');
    if (ob.step === 3 && ob.goal === 'maintain') ob.deficit = 0;
    if (!last) { ob.step++; if (ob.step === 3 && ob.goal === 'maintain') ob.step++; renderOnboarding(); return window.scrollTo(0, 0); }
    S.profile = obProfile();
    S.weights = S.weights.filter((x) => x.date !== today()).concat({ date: today(), kg: S.profile.weight });
    ob = null; save(); render();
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
    </div>
    ${belowBmrWarning(t)}
    <p class="note">Protéines : repère de l'ISSN (1,4 à 2,0 g/kg par jour pour les personnes qui s'entraînent). Lipides : 30 % des calories, glucides : le reste. Après 2-3 semaines, ajuste ton maintien selon l'évolution réelle de ton poids.</p>`;
}

/* ============ Journal ============ */
function dateTitle(k) {
  if (k === today()) return "Aujourd'hui";
  if (k === shiftDate(today(), -1)) return 'Hier';
  if (k === shiftDate(today(), 1)) return 'Demain';
  return cap(parseKey(k).toLocaleDateString('fr-CH', { weekday: 'long' }));
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
function dateSub(k) { return cap(parseKey(k).toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' })); }

function ring(eaten, budget, size = 184, stroke = 14) {
  const R = (size - stroke) / 2, C = 2 * Math.PI * R;
  const pct = budget > 0 ? Math.min(eaten / budget, 1) : 0;
  return `<svg viewBox="0 0 ${size} ${size}" class="ring" width="${size}" height="${size}">
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--brand-light)"/><stop offset="1" style="stop-color:var(--brand)"/></linearGradient></defs>
    <circle cx="${size / 2}" cy="${size / 2}" r="${R}" class="ring-bg" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${R}" class="ring-fg ${eaten > budget ? 'over' : ''}" stroke-width="${stroke}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>`;
}
function miniRing(pct, over) {
  const R = 15, C = 2 * Math.PI * R;
  return `<svg viewBox="0 0 36 36" class="mini"><circle cx="18" cy="18" r="${R}" class="ring-bg" stroke-width="3.5"/><circle cx="18" cy="18" r="${R}" class="ring-fg ${over ? 'over' : ''}" stroke-width="3.5" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(pct, 1))}" transform="rotate(-90 18 18)"/></svg>`;
}
function macro(label, v, t, cls) {
  const pct = t > 0 ? Math.min((v / t) * 100, 100) : 0;
  return `<div class="macro"><small>${label}</small><div class="mbar"><i class="${cls} ${v > t * 1.05 ? 'over' : ''}" style="width:${pct}%"></i></div><span><b>${r0(v)}</b> / ${t} g</span></div>`;
}
function weekStrip(k) {
  const d = parseKey(k); const monday = shiftDate(k, -((d.getDay() + 6) % 7));
  return `<div class="week">${[...Array(7)].map((_, i) => {
    const dk = shiftDate(monday, i); const t = dayTotals(dk);
    const pct = t.budget ? t.kcal / t.budget : 0;
    return `<button class="wd ${dk === k ? 'cur' : ''} ${dk === today() ? 'tod' : ''}" data-day="${dk}">
      <small>${parseKey(dk).toLocaleDateString('fr-CH', { weekday: 'narrow' })}</small>
      <span class="wr">${miniRing(pct, t.kcal > t.budget)}<em>${parseKey(dk).getDate()}</em></span></button>`;
  }).join('')}</div>`;
}

function renderJournal() {
  const k = curDate, d = peekDay(k), t = dayTotals(k), g = targets();
  const left = t.budget - t.kcal;
  $('#app').innerHTML = `
    <header class="largetitle">
      <div><small>${esc(dateSub(k))}</small><h1>${esc(dateTitle(k))}</h1></div>
      <div class="navbtns">${themeBtn()}<button class="round" id="prev" aria-label="Jour précédent">${icon('left')}</button><button class="round" id="next" aria-label="Jour suivant">${icon('right')}</button></div>
    </header>
    ${weekStrip(k)}
    <section class="card summary">
      <div class="sumrow">
        <div class="stat"><b>${fmt(t.kcal)}</b><small>Mangé</small></div>
        <div class="ringwrap">${ring(t.kcal, t.budget)}<div class="ringtxt"><b>${fmt(Math.abs(left))}</b><small>${left >= 0 ? 'restantes' : 'en trop'}</small></div></div>
        <div class="stat"><b>${fmt(t.sport)}</b><small>Sport</small></div>
      </div>
      <div class="macros">${macro('Glucides', t.carbs, g.carbs, 'c')}${macro('Protéines', t.prot, g.prot, 'p')}${macro('Lipides', t.fat, g.fat, 'f')}</div>
    </section>
    <h2 class="section">Repas</h2>
    ${MEALS.map((m) => mealCard(m, d.meals[m.id])).join('')}
    <h2 class="section">Activité</h2>
    <section class="card meal">
      <div class="mealhead"><span class="mi">${icon('sport')}</span><div><b>Sport</b><small>${fmt(t.sport)} kcal${S.profile.addSport ? '' : ' · déjà dans ton maintien'}</small></div><button class="add" data-sport aria-label="Ajouter du sport">${icon('plus')}</button></div>
      ${d.sport.map((s) => `<button class="entry" data-sid="${s.id}"><span>${esc(s.name)}<small>${s.steps ? fmt(s.steps) + ' pas · ~' + s.min + ' min' : s.min ? s.min + ' min' : 'saisie manuelle'}</small></span><b>${fmt(s.kcal)} kcal</b></button>`).join('')}
    </section>
    <p class="foot">Objectif ${fmt(g.kcal)}${S.profile.addSport ? ` + sport ${fmt(t.sport)}` : ''} = budget ${fmt(t.budget)} kcal</p>`;
  $('#prev').onclick = () => { curDate = shiftDate(curDate, -1); render(); };
  $('#next').onclick = () => { curDate = shiftDate(curDate, 1); render(); };
  $$('[data-day]').forEach((b) => b.onclick = () => { curDate = b.dataset.day; render(); });
  $$('[data-meal]').forEach((b) => b.onclick = () => openFoodSearch(b.dataset.meal));
  $$('[data-eid]').forEach((b) => b.onclick = () => {
    const [meal, id] = b.dataset.eid.split('|');
    const e = day(curDate).meals[meal].find((x) => x.id === id);
    if (e) openPortion(e.food, meal, e);
  });
  $('[data-sport]').onclick = () => openSport();
  $$('[data-sid]').forEach((b) => b.onclick = () => openSport(d.sport.find((s) => s.id === b.dataset.sid)));
}

function mealCard(m, list) {
  const s = sumEntries(list);
  return `<section class="card meal">
    <div class="mealhead"><span class="mi">${icon(m.icon)}</span><div><b>${m.name}</b><small>${fmt(s.kcal)} kcal</small></div><button class="add" data-meal="${m.id}" aria-label="Ajouter à ${m.name}">${icon('plus')}</button></div>
    ${list.map((e) => `<button class="entry" data-eid="${m.id}|${e.id}"><span>${esc(e.food.name)}<small>${esc(e.food.brand ? e.food.brand + ' · ' : '')}${r0(e.grams)} g</small></span><b>${fmt(entryValues(e).kcal)} kcal</b></button>`).join('')}
  </section>`;
}

/* ============ Feuille (bottom sheet) ============ */
function openSheet(title, html, onClose) {
  const sh = $('#sheet');
  sh.innerHTML = `<div class="grab"></div><div class="sheethead"><b>${title}</b><button class="close" data-close aria-label="Fermer">${icon('close')}</button></div>${html}`;
  sh.hidden = false; $('#sheet-backdrop').hidden = false;
  document.body.classList.add('noscroll');
  openSheet.onClose = onClose;
  sh.querySelector('[data-close]').onclick = closeSheet;
  return sh;
}
function closeSheet() {
  if (openSheet.onClose) { openSheet.onClose(); openSheet.onClose = null; }
  $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet').innerHTML = '';
  document.body.classList.remove('noscroll');
}
$('#sheet-backdrop').onclick = closeSheet;

/* ============ Recherche d'aliments ============ */
let searchMeal = 'breakfast';

function openFoodSearch(meal) {
  searchMeal = meal;
  const m = MEALS.find((x) => x.id === meal);
  openSheet(m.name, `
    <form id="sform" class="searchbar">
      <label class="sfield">${icon('search')}<input id="sq" type="search" placeholder="Aliment ou marque" autocomplete="off" enterkeyhint="search"></label>
      <button class="btn small">Chercher</button>
    </form>
    <div class="actions">
      <button class="tile" id="scan">${icon('scan')}<span>Scanner</span></button>
      <button class="tile" id="create">${icon('edit')}<span>Créer un aliment</span></button>
      <button class="tile span2" id="fromclaude">${icon('spark')}<span>Coller depuis Claude</span></button>
    </div>
    <div id="sres"></div>`);
  $('#scan').onclick = () => openScanner();
  $('#create').onclick = () => openCreateFood({});
  $('#fromclaude').onclick = () => openPasteClaude(meal);
  $('#sform').onsubmit = (e) => { e.preventDefault(); $('#sq').blur(); doSearch($('#sq').value.trim()); };
  $('#sq').oninput = () => showLocal($('#sq').value.trim());
  showLocal('');
}

function foodRow(f) {
  return `<button class="entry" data-fid="${esc(f.id)}"><span>${esc(f.name)}<small>${esc(f.brand || '')}${f.brand ? ' · ' : ''}${fmt(f.kcal)} kcal / 100 g</small></span><i class="addmini">${icon('plus')}</i></button>`;
}
function bindRows(container, list) {
  container.querySelectorAll('[data-fid]').forEach((b) => b.onclick = () => {
    const f = list.find((x) => x.id === b.dataset.fid);
    if (f) openPortion(f, searchMeal);
  });
}
function localMatches(q) {
  if (!q) return S.recents.map((id) => S.foods[id]).filter(Boolean).slice(0, 15);
  const n = q.toLowerCase();
  return Object.values(S.foods).filter((f) => (f.name + ' ' + (f.brand || '')).toLowerCase().includes(n)).slice(0, 15);
}
function showLocal(q) {
  const list = localMatches(q);
  const box = $('#sres');
  box.innerHTML = list.length
    ? `<p class="label">${q ? 'Mes aliments' : 'Récents'}</p><div class="list">${list.map(foodRow).join('')}</div>${q ? '<p class="note">Touche « Chercher » pour chercher dans Open Food Facts.</p>' : ''}`
    : `<p class="note center">${q ? 'Rien dans tes aliments. Touche « Chercher » pour chercher dans Open Food Facts.' : 'Tape un aliment, ou scanne un code-barres.'}</p>`;
  bindRows(box, list);
}

const OFF_FIELDS = 'code,product_name,product_name_fr,generic_name_fr,brands,nutriments,serving_quantity';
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
    serving: p.serving_quantity ? +p.serving_quantity : null, source: 'Open Food Facts',
  };
}
async function offSearch(q, host) {
  const url = `https://${host}.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=25&lc=fr&fields=${OFF_FIELDS}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  return (j.products || []).map(fromOFF).filter(Boolean);
}
async function doSearch(q) {
  if (!q) return;
  const box = $('#sres');
  const local = localMatches(q);
  box.innerHTML = `${local.length ? '<p class="label">Mes aliments</p><div class="list">' + local.map(foodRow).join('') + '</div>' : ''}<p class="label">Open Food Facts</p><div id="offres"><p class="note center"><span class="spinner"></span> Recherche…</p></div>`;
  bindRows(box, local);
  try {
    let res = await offSearch(q, 'ch'); // d'abord les produits vendus en Suisse
    if (res.length < 5) {
      const more = await offSearch(q, 'world');
      const seen = new Set(res.map((f) => f.id));
      res = res.concat(more.filter((f) => !seen.has(f.id)));
    }
    const out = $('#offres'); if (!out) return;
    out.innerHTML = res.length ? `<div class="list">${res.map(foodRow).join('')}</div>` : '<p class="note center">Aucun résultat. Essaie un autre mot, scanne le code-barres ou crée l\'aliment.</p>';
    bindRows(out, res);
  } catch {
    const out = $('#offres'); if (out) out.innerHTML = '<p class="note center">Recherche impossible (pas de connexion ?). Tu peux créer l\'aliment à la main.</p>';
  }
}

/* ============ Code-barres ============ */
let reader = null;
function stopScanner() { try { reader && reader.reset(); } catch {} reader = null; }

function openScanner() {
  openSheet('Scanner', `
    <div class="scanbox"><video id="vid" playsinline muted></video><div class="frame"></div></div>
    <p class="note center" id="scanmsg">Place le code-barres dans le cadre.</p>
    <form id="manual" class="searchbar"><label class="sfield"><input id="code" inputmode="numeric" placeholder="ou tape le numéro du code-barres"></label><button class="btn small">OK</button></form>`, stopScanner);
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
  stopScanner();
  const known = Object.values(S.foods).find((f) => f.code === code);
  if (known) return openPortion(known, searchMeal);
  openSheet('Recherche…', `<p class="note center"><span class="spinner"></span> Code ${esc(code)}</p>`);
  try {
    const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
    const j = await r.json();
    const f = j.status === 1 && j.product ? fromOFF({ ...j.product, code }) : null;
    if (f) return openPortion(f, searchMeal);
    toast('Produit inconnu : recopie l\'étiquette une fois');
    openCreateFood({ code });
  } catch {
    toast('Pas de connexion : saisie manuelle');
    openCreateFood({ code });
  }
}

/* ============ Créer un aliment ============ */
// ctx = { meal, entry } : repas et entrée du journal d'où l'on vient, pour corriger cette entrée
// au lieu d'en ajouter une nouvelle.
function openCreateFood(pre, ctx = {}) {
  const f = pre || {};
  openSheet(f.id ? 'Modifier l\'aliment' : 'Nouvel aliment', `
    <p class="note">Recopie le tableau nutritionnel de l'étiquette, valeurs pour 100 g (ou 100 ml).</p>
    <form id="cf">
      <div class="list form">
        <label class="field"><span>Nom</span><input name="name" required value="${esc(f.name)}" placeholder="Yogourt nature"></label>
        <label class="field"><span>Marque</span><input name="brand" value="${esc(f.brand)}" placeholder="Facultatif"></label>
      </div>
      <p class="label">Pour 100 g</p>
      <div class="list form">
        <label class="field"><span>Énergie</span><input name="kcal" inputmode="decimal" required value="${f.kcal ?? ''}" placeholder="0"><em>kcal</em></label>
        <label class="field"><span>Protéines</span><input name="prot" inputmode="decimal" value="${f.prot ?? ''}" placeholder="0"><em>g</em></label>
        <label class="field"><span>Glucides</span><input name="carbs" inputmode="decimal" value="${f.carbs ?? ''}" placeholder="0"><em>g</em></label>
        <label class="field"><span>Lipides</span><input name="fat" inputmode="decimal" value="${f.fat ?? ''}" placeholder="0"><em>g</em></label>
      </div>
      <p class="note">Si l'étiquette n'indique que des kJ : kcal = kJ ÷ 4,184.</p>
      <div class="list form">
        <label class="field"><span>Portion</span><input name="serving" inputmode="decimal" value="${f.serving ?? ''}" placeholder="Facultatif"><em>g</em></label>
        <label class="field"><span>Code-barres</span><input name="code" inputmode="numeric" value="${esc(f.code)}" placeholder="Facultatif"></label>
      </div>
      <button class="btn wide">Enregistrer</button>
    </form>`);
  $('#cf').onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (num(d.kcal) <= 0) return toast('Indique les kcal pour 100 g');
    const food = {
      id: f.id && f.id.startsWith('me:') ? f.id : 'me:' + uid(), name: d.name.trim(), brand: d.brand.trim(), code: d.code.replace(/\D/g, '') || null,
      kcal: num(d.kcal), prot: num(d.prot), carbs: num(d.carbs), fat: num(d.fat), serving: num(d.serving) || null, source: 'Saisie perso',
    };
    S.foods[food.id] = food; save();
    openPortion(food, ctx.meal || searchMeal, ctx.entry);
  };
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

function openPasteClaude(meal) {
  let mealSel = meal, parsed = { items: [], bad: [] };
  const sh = openSheet('Coller depuis Claude', `
    <p class="note">Colle le bloc que Claude t'a donné. Une ligne par aliment :<br><b>Nom | 120 g | 172 kcal | P 15 | G 1 | L 12</b></p>
    <button class="btn plain wide" id="cpaste">${icon('copy')}&nbsp;Coller le presse-papiers</button>
    <div class="list form"><textarea id="ctext" rows="5" placeholder="…ou colle le texte ici"></textarea></div>
    <div id="cprev"></div>
    <p class="label">Repas</p>
    ${segmented('seg-cmeal', MEALS.map((m) => [m.id, m.name.replace('Petit-déjeuner', 'Matin').replace('Collations', 'Collation')]), meal)}
    <button class="btn wide" id="cadd" disabled>Ajouter au journal</button>`);
  const upd = () => {
    parsed = parseClaude($('#ctext').value);
    const { items, bad } = parsed;
    const tot = items.reduce((a, x) => ({ kcal: a.kcal + x.kcal, prot: a.prot + x.prot, carbs: a.carbs + x.carbs, fat: a.fat + x.fat }), { kcal: 0, prot: 0, carbs: 0, fat: 0 });
    $('#cprev').innerHTML = (items.length ? `<div class="list">${items.map((x) => `<div class="entry"><span>${esc(x.name)}<small>${r0(x.grams)} g · P ${r1(x.prot)} · G ${r1(x.carbs)} · L ${r1(x.fat)}</small></span><b>${fmt(x.kcal)} kcal</b></div>`).join('')}</div>
      <p class="note"><b>Total ${fmt(tot.kcal)} kcal</b> · P ${r0(tot.prot)} g · G ${r0(tot.carbs)} g · L ${r0(tot.fat)} g</p>` : '')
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
    const d = day(curDate);
    items.forEach((x) => {
      const k = 100 / x.grams;
      const food = { id: 'me:' + uid(), name: x.name, brand: '', code: null, kcal: x.kcal * k, prot: x.prot * k, carbs: x.carbs * k, fat: x.fat * k, serving: x.grams, source: 'Calcul Claude' };
      S.foods[food.id] = food;
      S.recents = [food.id, ...S.recents.filter((id) => id !== food.id)].slice(0, 30);
      d.meals[mealSel].push({ id: uid(), food, grams: x.grams });
    });
    save(); closeSheet(); render(); toast(`${items.length} aliment${items.length > 1 ? 's' : ''} ajouté${items.length > 1 ? 's' : ''}`);
  };
}

/* ============ Portion ============ */
function openPortion(food, meal, entry) {
  let grams = entry ? entry.grams : food.serving || 100;
  let mealSel = meal;
  const sh = openSheet(esc(food.name), `
    <p class="note">${esc(food.brand || '')}${food.brand ? ' · ' : ''}${fmt(food.kcal)} kcal / 100 g · ${esc(food.source || '')}</p>
    <div class="hero small"><b id="pk"></b><span>kcal</span></div>
    <div class="pm" id="pm"></div>
    <div class="list form">
      <label class="field"><span>Quantité</span><input id="pg" inputmode="decimal" value="${r1(grams)}"><em>g</em></label>
    </div>
    <div class="chips">${[50, 100, 150, 200, 250].map((g) => `<button class="chip" data-g="${g}">${g} g</button>`).join('')}${food.serving ? `<button class="chip" data-g="${food.serving}">1 portion · ${r0(food.serving)} g</button>` : ''}</div>
    <p class="label">Repas</p>
    ${segmented('seg-meal', MEALS.map((m) => [m.id, m.name.replace('Petit-déjeuner', 'Matin').replace('Collations', 'Collation')]), meal)}
    <button class="btn wide" id="padd">${entry ? 'Mettre à jour' : 'Ajouter au journal'}</button>
    ${entry ? '<button class="btn plain danger wide" id="pdel">Supprimer</button>' : ''}
    ${food.id.startsWith('me:') ? '<button class="btn plain wide" id="pedit">Modifier l\'aliment</button>' : ''}`);
  const upd = () => {
    const k = grams / 100;
    $('#pk').textContent = fmt(food.kcal * k);
    $('#pm').innerHTML = `<span><i class="dot p"></i>Prot. ${r1(food.prot * k)} g</span><span><i class="dot c"></i>Gluc. ${r1(food.carbs * k)} g</span><span><i class="dot f"></i>Lip. ${r1(food.fat * k)} g</span>`;
  };
  upd();
  $('#pg').oninput = () => { grams = num($('#pg').value); upd(); };
  sh.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { grams = +b.dataset.g; $('#pg').value = r1(grams); upd(); });
  sh.querySelectorAll('#seg-meal button').forEach((b) => b.onclick = () => {
    mealSel = b.dataset.v; sh.querySelectorAll('#seg-meal button').forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#padd').onclick = () => {
    if (grams <= 0) return toast('Indique une quantité');
    S.foods[food.id] = food;
    S.recents = [food.id, ...S.recents.filter((x) => x !== food.id)].slice(0, 30);
    const d = day(curDate);
    if (entry) d.meals[meal] = d.meals[meal].filter((x) => x.id !== entry.id);
    d.meals[mealSel].push({ id: entry ? entry.id : uid(), food, grams });
    save(); closeSheet(); render(); toast(entry ? 'Mis à jour' : 'Ajouté');
  };
  $('#pdel') && ($('#pdel').onclick = () => {
    const d = day(curDate); d.meals[meal] = d.meals[meal].filter((x) => x.id !== entry.id);
    save(); closeSheet(); render(); toast('Supprimé');
  });
  $('#pedit') && ($('#pedit').onclick = () => openCreateFood(food, { meal, entry }));
}

/* ============ Sport ============ */
// Dépense NETTE = (MET − 1) × kg × h : le « 1 MET » de repos est déjà compté dans le maintien.
// Pas : ~100 pas/min ≈ marche d'intensité modérée (3 MET) — Tudor-Locke et al., BJSM 2018.
const STEP_CADENCE = 100, STEP_MET = 3.0;
const netKcal = (met, kg, min) => r0(Math.max(met - 1, 0) * kg * (min / 60));

function openSport(existing) {
  const kg = currentWeight();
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
      $('#sinfo').textContent = `Estimation : (${act.met} − 1) MET × ${r1(kg)} kg × ${min} min = ${est} kcal en plus de ton maintien (Compendium ${act.src}).`;
      if (!kcalTouched) $('#skcal').value = est;
    } else if (mode === 'steps') {
      const steps = num($('#ssteps').value);
      const min = r0(steps / STEP_CADENCE);
      const est = netKcal(STEP_MET, kg, min);
      $('#stinfo').textContent = `≈ ${min} min de marche (${STEP_CADENCE} pas/min) → (${STEP_MET} − 1) MET × ${r1(kg)} kg = ${est} kcal. Repère : Tudor-Locke et al., BJSM 2018.`;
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
    const d = day(curDate);
    d.sport = d.sport.filter((s) => s.id !== item.id).concat(item);
    save(); closeSheet(); render(); toast('Activité enregistrée');
  };
  $('#sdel') && ($('#sdel').onclick = () => { const d = day(curDate); d.sport = d.sport.filter((s) => s.id !== existing.id); save(); closeSheet(); render(); });
}

/* ============ Résumé ============ */
function renderResume() {
  const g = targets();
  const days = [...Array(7)].map((_, i) => shiftDate(today(), i - 6));
  const vals = days.map((k) => ({ k, ...dayTotals(k) }));
  const max = Math.max(g.kcal * 1.25, ...vals.map((v) => v.kcal));
  const logged = vals.filter((v) => v.kcal > 0);
  const avg = logged.length ? r0(logged.reduce((a, v) => a + v.kcal, 0) / logged.length) : 0;
  const sessions = vals.reduce((a, v) => a + peekDay(v.k).sport.length, 0);
  let streak = 0; { let k = today(); if (!dayTotals(k).kcal) k = shiftDate(k, -1); while (dayTotals(k).kcal > 0) { streak++; k = shiftDate(k, -1); } }
  $('#app').innerHTML = `
    <header class="largetitle"><div><small>7 derniers jours</small><h1>Résumé</h1></div><div class="navbtns">${themeBtn()}</div></header>
    <section class="card">
      <p class="label in">Calories</p>
      <div class="bars">${vals.map((v) => `<div class="bcol ${v.k === today() ? 'tod' : ''}"><div class="btrack"><i style="height:${(v.kcal / max) * 100}%" class="${v.kcal > v.budget ? 'over' : ''}"></i><em style="bottom:${(g.kcal / max) * 100}%"></em></div><small>${parseKey(v.k).toLocaleDateString('fr-CH', { weekday: 'narrow' })}</small></div>`).join('')}</div>
      <p class="note">Ligne pointillée : ton objectif (${fmt(g.kcal)} kcal)</p>
    </section>
    <div class="kpis">
      <section class="card kpi"><b>${fmt(avg)}</b><small>kcal / jour<br>en moyenne</small></section>
      <section class="card kpi"><b>${sessions}<span>/3</span></b><small>séances<br>sur 7 jours</small></section>
      <section class="card kpi wide"><b>${streak}<span>/14</span></b><small>jours notés d'affilée · défi des 14 jours</small><div class="mbar"><i class="p" style="width:${Math.min(streak / 14, 1) * 100}%"></i></div></section>
    </div>
    <p class="note center">Graphique du poids et vue mensuelle : prochaine étape.</p>`;
}

/* ============ Profil ============ */
function renderProfil() {
  const p = S.profile, t = targets();
  const w = [...S.weights].sort((a, b) => b.date.localeCompare(a.date));
  const goal = GOALS.find((x) => x.id === p.goal);
  $('#app').innerHTML = `
    <header class="largetitle"><div><small>${esc(goal.name)}</small><h1>Profil</h1></div><div class="navbtns">${themeBtn()}</div></header>
    <section class="card plan">
      <div class="hero small"><b>${fmt(t.kcal)}</b><span>kcal par jour</span></div>
      <div class="pm"><span><i class="dot p"></i>Prot. ${t.prot} g</span><span><i class="dot c"></i>Gluc. ${t.carbs} g</span><span><i class="dot f"></i>Lip. ${t.fat} g</span></div>
    </section>
    <p class="label">Mon objectif</p>
    <form id="pf">
      <div class="list form">
        <label class="field stack"><span>Objectif</span><select name="goal">${GOALS.map((g) => `<option value="${g.id}" ${g.id === p.goal ? 'selected' : ''}>${g.name}</option>`).join('')}</select></label>
      </div>
      <p class="label">Maintien</p>
      ${segmented('seg-pmaint', [['calc', 'Calculé'], ['manual', 'Manuel']], p.maintMode)}
      <div class="list form">
        <label class="field" id="f-manual" ${p.maintMode === 'manual' ? '' : 'hidden'}><span>Maintien</span><input name="maintManual" inputmode="numeric" value="${p.maintMode === 'manual' ? r0(p.maintManual) : t.maint}"><em>kcal</em></label>
        <label class="field stack" id="f-act" ${p.maintMode === 'manual' ? 'hidden' : ''}><span>Activité</span><select name="activity">${ACTIVITY_LEVELS.map((a) => `<option value="${a.v}" ${a.v === p.activity ? 'selected' : ''}>${a.name}</option>`).join('')}</select></label>
        <label class="field toggle"><span>Ajouter le sport du journal au budget</span><input type="checkbox" name="addSport" ${p.addSport ? 'checked' : ''}><i class="sw"></i></label>
      </div>
      <p class="note" id="maintnote">${p.maintMode === 'manual' ? 'Désactive « Ajouter le sport » si ton maintien inclut déjà tes séances.' : `Calculé : ${fmt(t.bmr)} kcal (métabolisme de base) × ${p.activity} = ${fmt(t.maint)} kcal. Niveau choisi pour ton quotidien hors sport : ${esc(actDesc(p.activity))}.`}</p>
      <p class="label">Écart et protéines</p>
      <div class="list form">
        <label class="field"><span id="dlabel">${deltaLabel(p.goal)} / jour</span><input name="delta" inputmode="numeric" value="${Math.abs(r0(p.delta))}"><em>kcal</em></label>
        <label class="field"><span>Protéines</span><input name="protPerKg" inputmode="decimal" value="${p.protPerKg}"><em>g/kg</em></label>
      </div>
      <p class="note">Maintien ${fmt(t.maint)} ${p.delta <= 0 ? '−' : '+'} ${fmt(Math.abs(p.delta))} = ${fmt(t.kcal)} kcal. Protéines : ${p.protPerKg} g × ${r1(currentWeight())} kg = ${t.prot} g (repère ISSN : 1,4-2,0 g/kg).</p>
      ${belowBmrWarning(t)}
      <button class="btn wide">Enregistrer</button>
    </form>
    <p class="label">Poids</p>
    <form id="wf" class="list form">
      <label class="field"><span>Aujourd'hui</span><input id="wkg" inputmode="decimal" placeholder="${r1(currentWeight())}"><em>kg</em><button class="inline">Noter</button></label>
      ${w.slice(0, 5).map((x) => `<div class="row"><span>${esc(dateSub(x.date))}</span><b>${r1(x.kg)} kg</b></div>`).join('')}
    </form>
    <p class="label">Sauvegarde</p>
    <div class="list">
      <button class="row link" id="exp"><span>Exporter une sauvegarde</span>${icon('chev')}</button>
      <label class="row link"><span>Restaurer une sauvegarde</span>${icon('chev')}<input type="file" id="imp" accept="application/json,.json" hidden></label>
    </div>
    <p class="note">Tes données sont uniquement sur ce téléphone. Dernière sauvegarde : ${S.lastBackup ? esc(dateSub(S.lastBackup)) : 'jamais'}.</p>
    <div class="list"><button class="row link" id="redo"><span>Refaire le questionnaire</span>${icon('chev')}</button></div>
    <p class="note center">Aliments : Open Food Facts (ODbL) · Sport : Compendium of Physical Activities · Protéines : ISSN 2017</p>`;

  const pf = $('#pf');
  let mode = p.maintMode;
  pf.querySelectorAll('#seg-pmaint button').forEach((b) => b.onclick = () => {
    mode = b.dataset.v;
    pf.querySelectorAll('#seg-pmaint button').forEach((x) => x.classList.toggle('on', x === b));
    $('#f-manual').hidden = mode !== 'manual'; $('#f-act').hidden = mode === 'manual';
  });
  pf.activity.onchange = () => {
    const kg = currentWeight(), m = r0(bmrOf(p, kg) * +pf.activity.value);
    $('#maintnote').textContent = `Calculé : ${fmt(bmrOf(p, kg))} kcal (métabolisme de base) × ${pf.activity.value} = ${fmt(m)} kcal. Niveau choisi pour ton quotidien hors sport : ${actDesc(+pf.activity.value)}. Touche Enregistrer pour l'appliquer.`;
  };
  pf.goal.onchange = () => { $('#dlabel').textContent = deltaLabel(pf.goal.value) + ' / jour'; };
  pf.onsubmit = (e) => {
    e.preventDefault();
    const goalId = pf.goal.value;
    const maintManual = num(pf.maintManual.value);
    if (mode === 'manual' && (maintManual < 1000 || maintManual > 6000)) return toast('Maintien entre 1000 et 6000 kcal');
    const prot = num(pf.protPerKg.value);
    if (prot < 0.8 || prot > 3.5) return toast('Protéines entre 0,8 et 3,5 g/kg');
    const dAbs = Math.abs(num(pf.delta.value));
    Object.assign(p, {
      goal: goalId, maintMode: mode, maintManual: mode === 'manual' ? maintManual : p.maintManual, activity: +pf.activity.value,
      addSport: pf.addSport.checked, delta: goalId === 'maintain' ? 0 : goalId === 'gain' ? dAbs : -dAbs, protPerKg: prot,
    });
    save(); render(); toast('Objectif enregistré');
  };
  $('#wf').onsubmit = (e) => {
    e.preventDefault(); const kg = num($('#wkg').value); if (kg < 30 || kg > 300) return toast('Poids invalide');
    S.weights = S.weights.filter((x) => x.date !== today()).concat({ date: today(), kg }); save(); render(); toast('Poids noté');
  };
  $('#exp').onclick = () => {
    S.lastBackup = today(); save();
    const blob = new Blob([JSON.stringify(S)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `suivi-nutrition-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000); render();
  };
  $('#imp').onchange = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.profile || !data.diary) throw new Error();
      if (!confirm('Remplacer les données actuelles par cette sauvegarde ?')) return;
      S = Object.assign(blank(), data); S.profile = migrate(S.profile); save(); render(); toast('Sauvegarde restaurée');
    } catch { toast('Fichier de sauvegarde invalide'); }
  };
  $('#redo').onclick = () => {
    if (!confirm('Refaire le questionnaire ? Ton journal est conservé.')) return;
    ob = Object.assign(freshOb(), { goal: p.goal, sex: p.sex, age: p.age, height: p.height, weight: currentWeight(), activity: p.activity, maintMode: p.maintMode, maintManual: p.maintManual || '', sportIncluded: !p.addSport, deficit: Math.abs(p.delta) });
    S.profile = null; render();
  };
}

/* ============ Demander à Claude (gratuit : copier le contexte + ouvrir Claude) ============ */
$('#askfab').innerHTML = icon('spark');
$('#askfab').onclick = () => openAsk();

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
    if (list.length) lines.push(`- ${m.name} : ${list.map((e) => `${e.food.name}${e.food.brand ? ' (' + e.food.brand + ')' : ''} ${r0(e.grams)} g = ${fmt(entryValues(e).kcal)} kcal`).join(' ; ')}`);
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
    <div class="chips">${ASK_IDEAS.map((q, i) => `<button class="chip" data-idea="${i}">${esc(q)}</button>`).join('')}</div>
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
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
render();
