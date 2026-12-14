'use strict';

/* ============ Stockage ============ */
const KEY = 'suivi-nutrition-v1';
const blank = () => ({ profile: null, foods: {}, recents: [], diary: {}, weights: [] });
let S = load();

function load() {
  try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {}); }
  catch { return blank(); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

/* ============ Outils ============ */
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const r0 = (n) => Math.round(n || 0);
const r1 = (n) => Math.round((n || 0) * 10) / 10;
const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : 0; };
const dkey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dkey(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200);
}

function day(k) {
  if (!S.diary[k]) S.diary[k] = { meals: { breakfast: [], lunch: [], dinner: [], snack: [] }, sport: [] };
  return S.diary[k];
}

function currentWeight() {
  const w = [...S.weights].sort((a, b) => a.date.localeCompare(b.date)).pop();
  return w ? w.kg : S.profile?.weight || 70;
}

/* ============ Calcul de l'objectif ============ */
// BMR : équation de Mifflin-St Jeor ; dépense = BMR × niveau d'activité ; + écart selon l'objectif.
function computeGoal(p) {
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'm' ? 5 : -161);
  const goal = GOALS.find((g) => g.id === p.goal) || GOALS[1];
  return r0(bmr * p.activity + goal.delta);
}
function targets() {
  const p = S.profile;
  const kcal = p.kcalOverride || p.kcal;
  const [pp, cp, fp] = p.macroPct || [25, 45, 30];
  return { kcal, prot: r0((kcal * pp) / 100 / 4), carbs: r0((kcal * cp) / 100 / 4), fat: r0((kcal * fp) / 100 / 9) };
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
  const d = day(k);
  const all = Object.values(d.meals).flat();
  const t = sumEntries(all);
  t.sport = d.sport.reduce((a, s) => a + s.kcal, 0);
  return t;
}

/* ============ Navigation ============ */
let tab = 'journal';
let curDate = today();

function render() {
  if (!S.profile) { $('#tabbar').hidden = true; return renderOnboarding(); }
  $('#tabbar').hidden = false;
  document.querySelectorAll('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  if (tab === 'journal') renderJournal();
  else if (tab === 'resume') renderResume();
  else renderProfil();
}
$('#tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  tab = b.dataset.tab; render(); window.scrollTo(0, 0);
});

/* ============ Premier lancement ============ */
let ob = { step: 0, sex: 'm', age: '', height: '', weight: '', activity: 1.375, goal: 'maintain' };

function renderOnboarding() {
  const steps = [
    () => `
      <h1>Bienvenue 👋</h1>
      <p class="muted">Quelques questions pour calculer ton objectif de calories. Tout reste sur ton téléphone.</p>
      <h3>Ton objectif</h3>
      <div class="choices">${GOALS.map((g) => `<button class="choice ${ob.goal === g.id ? 'sel' : ''}" data-set="goal" data-v="${g.id}">${g.name}</button>`).join('')}</div>`,
    () => `
      <h1>Toi</h1>
      <h3>Sexe (pour le calcul du métabolisme)</h3>
      <div class="choices row">
        <button class="choice ${ob.sex === 'm' ? 'sel' : ''}" data-set="sex" data-v="m">Homme</button>
        <button class="choice ${ob.sex === 'f' ? 'sel' : ''}" data-set="sex" data-v="f">Femme</button>
      </div>
      <label>Âge<input id="ob-age" inputmode="numeric" value="${esc(ob.age)}" placeholder="ex. 30"></label>
      <label>Taille (cm)<input id="ob-height" inputmode="numeric" value="${esc(ob.height)}" placeholder="ex. 178"></label>
      <label>Poids (kg)<input id="ob-weight" inputmode="decimal" value="${esc(ob.weight)}" placeholder="ex. 75"></label>`,
    () => `
      <h1>Ton activité</h1>
      <p class="muted">Hors séances de sport notées dans le journal, ton quotidien est plutôt…</p>
      <div class="choices">${ACTIVITY_LEVELS.map((a) => `<button class="choice ${ob.activity === a.v ? 'sel' : ''}" data-set="activity" data-v="${a.v}"><b>${a.name}</b><small>${a.desc}</small></button>`).join('')}</div>`,
    () => {
      const p = toProfile();
      return `
      <h1>Ton objectif du jour</h1>
      <div class="bigkcal">${p.kcal}<span>kcal / jour</span></div>
      <p class="muted">Calcul : métabolisme de base (équation de Mifflin-St Jeor) × niveau d'activité${p.goal === 'lose' ? ', moins 500 kcal' : p.goal === 'gain' ? ', plus 300 kcal' : ''}. C'est une estimation : ajuste-la dans Profil après 2-3 semaines selon l'évolution de ton poids.</p>
      <p class="muted">Les calories de tes séances de sport s'ajoutent à ce budget le jour même.</p>`;
    },
  ];
  $('#app').innerHTML = `
    <div class="onb">
      <div class="dots">${steps.map((_, i) => `<i class="${i <= ob.step ? 'on' : ''}"></i>`).join('')}</div>
      ${steps[ob.step]()}
      <div class="onb-nav">
        ${ob.step > 0 ? '<button class="btn ghost" id="ob-back">Retour</button>' : '<span></span>'}
        <button class="btn" id="ob-next">${ob.step === steps.length - 1 ? "C'est parti" : 'Continuer'}</button>
      </div>
    </div>`;
  $('#app').querySelectorAll('[data-set]').forEach((b) => b.onclick = () => {
    keepObInputs();
    const k = b.dataset.set; ob[k] = k === 'activity' ? +b.dataset.v : b.dataset.v; renderOnboarding();
  });
  $('#ob-back') && ($('#ob-back').onclick = () => { keepObInputs(); ob.step--; renderOnboarding(); });
  $('#ob-next').onclick = () => {
    keepObInputs();
    if (ob.step === 1) {
      const a = num(ob.age), h = num(ob.height), w = num(ob.weight);
      if (a < 14 || a > 100 || h < 120 || h > 230 || w < 35 || w > 250) return toast('Vérifie âge, taille et poids');
    }
    if (ob.step < steps.length - 1) { ob.step++; return renderOnboarding(); }
    S.profile = toProfile();
    S.weights = S.weights.filter((x) => x.date !== today()).concat({ date: today(), kg: S.profile.weight });
    save(); render();
  };
}
function keepObInputs() {
  ['age', 'height', 'weight'].forEach((k) => { const i = $('#ob-' + k); if (i) ob[k] = i.value; });
}
function toProfile() {
  const p = { sex: ob.sex, age: num(ob.age), height: num(ob.height), weight: num(ob.weight), activity: ob.activity, goal: ob.goal, macroPct: [25, 45, 30] };
  p.kcal = computeGoal(p);
  return p;
}

/* ============ Journal ============ */
function dateLabel(k) {
  const t = today();
  const y = dkey(new Date(Date.now() - 864e5));
  if (k === t) return "Aujourd'hui";
  if (k === y) return 'Hier';
  const [Y, M, D] = k.split('-').map(Number);
  return new Date(Y, M - 1, D).toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' });
}
function parseKey(k) { const [Y, M, D] = k.split('-').map(Number); return new Date(Y, M - 1, D); }
function shiftDate(k, n) {
  const [Y, M, D] = k.split('-').map(Number);
  return dkey(new Date(Y, M - 1, D + n));
}

function ring(eaten, budget) {
  const R = 70, C = 2 * Math.PI * R;
  const pct = budget > 0 ? Math.min(eaten / budget, 1) : 0;
  const over = eaten > budget;
  return `<svg viewBox="0 0 170 170" class="ring">
    <circle cx="85" cy="85" r="${R}" class="ring-bg"/>
    <circle cx="85" cy="85" r="${R}" class="ring-fg ${over ? 'over' : ''}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" transform="rotate(-90 85 85)"/>
  </svg>`;
}
function bar(label, v, t) {
  const pct = t > 0 ? Math.min((v / t) * 100, 100) : 0;
  return `<div class="macro"><span>${label}</span><div class="mbar"><i style="width:${pct}%" class="${v > t ? 'over' : ''}"></i></div><small>${r0(v)} / ${t} g</small></div>`;
}

function renderJournal() {
  const k = curDate, d = day(k), t = dayTotals(k), g = targets();
  const budget = g.kcal + t.sport;
  const left = budget - t.kcal;
  $('#app').innerHTML = `
    <header class="dayhead">
      <button class="icon" id="prev" aria-label="Jour précédent">‹</button>
      <button class="daytitle" id="today">${esc(dateLabel(k))}</button>
      <button class="icon" id="next" aria-label="Jour suivant">›</button>
    </header>
    <section class="card summary">
      <div class="sumrow">
        <div class="stat"><b>${r0(t.kcal)}</b><small>Mangé</small></div>
        <div class="ringwrap">${ring(t.kcal, budget)}<div class="ringtxt"><b>${r0(Math.abs(left))}</b><small>${left >= 0 ? 'kcal restantes' : 'kcal en trop'}</small></div></div>
        <div class="stat"><b>${r0(t.sport)}</b><small>Sport</small></div>
      </div>
      <div class="macros">${bar('Glucides', t.carbs, g.carbs)}${bar('Protéines', t.prot, g.prot)}${bar('Lipides', t.fat, g.fat)}</div>
    </section>
    ${MEALS.map((m) => mealCard(m, d.meals[m.id])).join('')}
    <section class="card meal">
      <div class="mealhead"><span class="mi">🏃</span><div><b>Sport</b><small>${r0(t.sport)} kcal dépensées</small></div><button class="add" data-sport aria-label="Ajouter du sport">+</button></div>
      ${d.sport.map((s) => `<button class="entry" data-sid="${s.id}"><span>${esc(s.name)}<small>${s.min ? s.min + ' min' : 'saisie manuelle'}</small></span><b>${r0(s.kcal)} kcal</b></button>`).join('')}
    </section>
    <p class="foot muted">Objectif ${g.kcal} kcal + sport ${r0(t.sport)} kcal = budget ${r0(budget)} kcal</p>`;
  $('#prev').onclick = () => { curDate = shiftDate(curDate, -1); render(); };
  $('#next').onclick = () => { curDate = shiftDate(curDate, 1); render(); };
  $('#today').onclick = () => { curDate = today(); render(); };
  $('#app').querySelectorAll('[data-meal]').forEach((b) => b.onclick = () => openFoodSearch(b.dataset.meal));
  $('#app').querySelectorAll('[data-eid]').forEach((b) => b.onclick = () => {
    const [meal, id] = b.dataset.eid.split('|');
    const e = day(curDate).meals[meal].find((x) => x.id === id);
    if (e) openPortion(e.food, meal, e);
  });
  $('#app').querySelector('[data-sport]').onclick = () => openSport();
  $('#app').querySelectorAll('[data-sid]').forEach((b) => b.onclick = () => openSport(d.sport.find((s) => s.id === b.dataset.sid)));
}

function mealCard(m, list) {
  const s = sumEntries(list);
  return `<section class="card meal">
    <div class="mealhead"><span class="mi">${m.icon}</span><div><b>${m.name}</b><small>${r0(s.kcal)} kcal</small></div><button class="add" data-meal="${m.id}" aria-label="Ajouter à ${m.name}">+</button></div>
    ${list.map((e) => `<button class="entry" data-eid="${m.id}|${e.id}"><span>${esc(e.food.name)}<small>${esc(e.food.brand ? e.food.brand + ' · ' : '')}${r0(e.grams)} g</small></span><b>${r0(entryValues(e).kcal)} kcal</b></button>`).join('')}
  </section>`;
}

/* ============ Feuille (bottom sheet) ============ */
function openSheet(html, onClose) {
  const sh = $('#sheet');
  sh.innerHTML = `<div class="grab"></div>${html}`;
  sh.hidden = false; $('#sheet-backdrop').hidden = false;
  document.body.classList.add('noscroll');
  openSheet.onClose = onClose;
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
  const sh = openSheet(`
    <div class="sheethead"><b>${m.icon} ${m.name}</b><button class="icon" data-close>✕</button></div>
    <form id="sform" class="searchbar">
      <input id="sq" type="search" placeholder="Rechercher un aliment ou une marque" autocomplete="off" enterkeyhint="search">
      <button class="btn small">OK</button>
    </form>
    <div class="actions">
      <button class="btn ghost" id="scan">📷 Scanner un code-barres</button>
      <button class="btn ghost" id="create">✏️ Créer un aliment</button>
    </div>
    <div id="sres"></div>`);
  sh.querySelector('[data-close]').onclick = closeSheet;
  $('#scan').onclick = () => openScanner();
  $('#create').onclick = () => openCreateFood({});
  $('#sform').onsubmit = (e) => { e.preventDefault(); doSearch($('#sq').value.trim()); };
  $('#sq').oninput = () => showLocal($('#sq').value.trim());
  showLocal('');
}

function foodRow(f) {
  return `<button class="entry" data-fid="${esc(f.id)}"><span>${esc(f.name)}<small>${esc(f.brand || '')}${f.brand ? ' · ' : ''}${r0(f.kcal)} kcal / 100 g</small></span><b>+</b></button>`;
}
function bindRows(container, list) {
  container.querySelectorAll('[data-fid]').forEach((b) => b.onclick = () => {
    const f = list.find((x) => x.id === b.dataset.fid);
    if (f) openPortion(f, searchMeal);
  });
}
function localMatches(q) {
  const all = Object.values(S.foods);
  if (!q) return S.recents.map((id) => S.foods[id]).filter(Boolean).slice(0, 15);
  const n = q.toLowerCase();
  return all.filter((f) => (f.name + ' ' + (f.brand || '')).toLowerCase().includes(n)).slice(0, 15);
}
function showLocal(q) {
  const list = localMatches(q);
  const box = $('#sres');
  box.innerHTML = list.length
    ? `<h4>${q ? 'Mes aliments' : 'Récents'}</h4>${list.map(foodRow).join('')}${q ? '<p class="muted">Appuie sur OK pour chercher dans Open Food Facts.</p>' : ''}`
    : `<p class="muted">${q ? 'Rien dans tes aliments. Appuie sur OK pour chercher dans Open Food Facts.' : 'Tape un aliment puis OK, ou scanne un code-barres.'}</p>`;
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
  box.innerHTML = `${local.length ? '<h4>Mes aliments</h4>' + local.map(foodRow).join('') : ''}<h4>Open Food Facts</h4><p class="muted" id="loading">Recherche…</p>`;
  bindRows(box, local);
  try {
    let res = await offSearch(q, 'ch');           // d'abord les produits vendus en Suisse
    if (res.length < 5) {
      const more = await offSearch(q, 'world');
      const seen = new Set(res.map((f) => f.id));
      res = res.concat(more.filter((f) => !seen.has(f.id)));
    }
    if (!$('#sres')) return;
    const html = res.length ? res.map(foodRow).join('') : '<p class="muted">Aucun résultat. Essaie un autre mot, scanne le code-barres ou crée l\'aliment.</p>';
    $('#loading').outerHTML = `<div id="offres">${html}</div>`;
    bindRows($('#offres'), res);
  } catch (err) {
    $('#loading') && ($('#loading').textContent = 'Recherche impossible (pas de connexion ?). Tu peux créer l\'aliment à la main.');
  }
}

/* ============ Code-barres ============ */
let reader = null;
function stopScanner() { try { reader && reader.reset(); } catch {} reader = null; }

function openScanner() {
  const sh = openSheet(`
    <div class="sheethead"><b>📷 Scanner</b><button class="icon" data-close>✕</button></div>
    <div class="scanbox"><video id="vid" playsinline muted></video><div class="scanline"></div></div>
    <p class="muted center" id="scanmsg">Vise le code-barres du produit.</p>
    <form id="manual" class="searchbar"><input id="code" inputmode="numeric" placeholder="ou tape le numéro du code-barres"><button class="btn small">OK</button></form>`, stopScanner);
  sh.querySelector('[data-close]').onclick = closeSheet;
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
  const sh = openSheet(`<div class="sheethead"><b>Recherche du produit…</b><button class="icon" data-close>✕</button></div><p class="muted">Code ${esc(code)}</p>`);
  sh.querySelector('[data-close]').onclick = closeSheet;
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
function openCreateFood(pre) {
  const f = pre || {};
  const sh = openSheet(`
    <div class="sheethead"><b>✏️ ${f.id ? 'Modifier' : 'Nouvel'} aliment</b><button class="icon" data-close>✕</button></div>
    <p class="muted">Recopie le tableau nutritionnel de l'étiquette (valeurs pour 100 g ou 100 ml).</p>
    <form id="cf" class="form">
      <label>Nom<input name="name" required value="${esc(f.name)}" placeholder="ex. Yogourt nature"></label>
      <label>Marque<input name="brand" value="${esc(f.brand)}" placeholder="facultatif"></label>
      <div class="grid2">
        <label>Énergie (kcal)<input name="kcal" inputmode="decimal" required value="${f.kcal ?? ''}"></label>
        <label>Protéines (g)<input name="prot" inputmode="decimal" value="${f.prot ?? ''}"></label>
        <label>Glucides (g)<input name="carbs" inputmode="decimal" value="${f.carbs ?? ''}"></label>
        <label>Lipides (g)<input name="fat" inputmode="decimal" value="${f.fat ?? ''}"></label>
      </div>
      <p class="muted small">Si l'étiquette n'indique que des kJ : kcal = kJ ÷ 4,184.</p>
      <label>Portion habituelle (g)<input name="serving" inputmode="decimal" value="${f.serving ?? ''}" placeholder="facultatif, ex. 150"></label>
      <label>Code-barres<input name="code" inputmode="numeric" value="${esc(f.code)}" placeholder="facultatif"></label>
      <button class="btn wide">Enregistrer</button>
    </form>`);
  sh.querySelector('[data-close]').onclick = closeSheet;
  $('#cf').onsubmit = (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (num(d.kcal) <= 0) return toast('Indique les kcal pour 100 g');
    const food = {
      id: f.id && f.id.startsWith('me:') ? f.id : 'me:' + uid(), name: d.name.trim(), brand: d.brand.trim(), code: d.code.replace(/\D/g, '') || null,
      kcal: num(d.kcal), prot: num(d.prot), carbs: num(d.carbs), fat: num(d.fat), serving: num(d.serving) || null, source: 'Saisie perso',
    };
    S.foods[food.id] = food; save();
    openPortion(food, searchMeal);
  };
}

/* ============ Portion ============ */
function openPortion(food, meal, entry) {
  let grams = entry ? entry.grams : food.serving || 100;
  let mealSel = meal;
  const sh = openSheet(`
    <div class="sheethead"><b>${esc(food.name)}</b><button class="icon" data-close>✕</button></div>
    <p class="muted">${esc(food.brand || '')}${food.brand ? ' · ' : ''}${r0(food.kcal)} kcal / 100 g · source : ${esc(food.source || '')}</p>
    <div class="portion">
      <div class="bigkcal" id="pk"></div>
      <div class="pm" id="pm"></div>
      <label>Quantité (g)<input id="pg" inputmode="decimal" value="${r1(grams)}"></label>
      <div class="chips">${[50, 100, 150, 200, 250].map((g) => `<button class="chip" data-g="${g}">${g} g</button>`).join('')}${food.serving ? `<button class="chip" data-g="${food.serving}">1 portion (${r0(food.serving)} g)</button>` : ''}</div>
      <label>Repas<select id="pmeal">${MEALS.map((m) => `<option value="${m.id}" ${m.id === meal ? 'selected' : ''}>${m.name}</option>`).join('')}</select></label>
      <button class="btn wide" id="padd">${entry ? 'Mettre à jour' : 'Ajouter au journal'}</button>
      ${entry ? '<button class="btn danger wide" id="pdel">Supprimer</button>' : ''}
      ${food.id.startsWith('me:') ? '<button class="btn ghost wide" id="pedit">Modifier l\'aliment</button>' : ''}
    </div>`);
  sh.querySelector('[data-close]').onclick = closeSheet;
  const upd = () => {
    const k = grams / 100;
    $('#pk').innerHTML = `${r0(food.kcal * k)}<span>kcal</span>`;
    $('#pm').innerHTML = `<span>P ${r1(food.prot * k)} g</span><span>G ${r1(food.carbs * k)} g</span><span>L ${r1(food.fat * k)} g</span>`;
  };
  upd();
  $('#pg').oninput = () => { grams = num($('#pg').value); upd(); };
  sh.querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { grams = +b.dataset.g; $('#pg').value = r1(grams); upd(); });
  $('#pmeal').onchange = () => (mealSel = $('#pmeal').value);
  $('#padd').onclick = () => {
    if (grams <= 0) return toast('Indique une quantité');
    S.foods[food.id] = food;
    S.recents = [food.id, ...S.recents.filter((x) => x !== food.id)].slice(0, 30);
    const d = day(curDate);
    if (entry) d.meals[meal] = d.meals[meal].filter((x) => x.id !== entry.id);
    d.meals[mealSel].push({ id: entry ? entry.id : uid(), food, grams });
    save(); closeSheet(); render(); toast(entry ? 'Mis à jour' : 'Ajouté ✓');
  };
  $('#pdel') && ($('#pdel').onclick = () => {
    const d = day(curDate); d.meals[meal] = d.meals[meal].filter((x) => x.id !== entry.id);
    save(); closeSheet(); render(); toast('Supprimé');
  });
  $('#pedit') && ($('#pedit').onclick = () => openCreateFood(food));
}

/* ============ Sport ============ */
function openSport(existing) {
  const kg = currentWeight();
  let act = existing ? ACTIVITIES.find((a) => a.id === existing.act) : ACTIVITIES[0];
  let manual = existing && !existing.act;
  const sh = openSheet(`
    <div class="sheethead"><b>🏃 ${existing ? 'Modifier la séance' : 'Ajouter du sport'}</b><button class="icon" data-close>✕</button></div>
    <div class="choices row"><button class="choice ${manual ? '' : 'sel'}" id="m-list">Depuis la liste</button><button class="choice ${manual ? 'sel' : ''}" id="m-man">Chiffre de ma montre</button></div>
    <form id="spf" class="form">
      <div id="sp-list" ${manual ? 'hidden' : ''}>
        <label>Activité<select id="sact">${ACTIVITIES.map((a) => `<option value="${a.id}" ${act && a.id === act.id ? 'selected' : ''}>${a.name}</option>`).join('')}</select></label>
        <label>Durée (min)<input id="smin" inputmode="numeric" value="${existing?.min || 45}"></label>
        <p class="muted small" id="sinfo"></p>
      </div>
      <div id="sp-man" ${manual ? '' : 'hidden'}>
        <label>Nom<input id="sname" value="${esc(manual ? existing.name : '')}" placeholder="ex. Foot avec des amis"></label>
      </div>
      <label>Calories dépensées (kcal)<input id="skcal" inputmode="numeric" value="${existing ? r0(existing.kcal) : ''}"></label>
      <button class="btn wide">${existing ? 'Mettre à jour' : 'Ajouter'}</button>
      ${existing ? '<button type="button" class="btn danger wide" id="sdel">Supprimer</button>' : ''}
    </form>`);
  sh.querySelector('[data-close]').onclick = closeSheet;
  let kcalTouched = !!existing;
  const calc = () => {
    act = ACTIVITIES.find((a) => a.id === $('#sact').value);
    const min = num($('#smin').value);
    const est = r0(act.met * kg * (min / 60));
    $('#sinfo').textContent = `Estimation : ${act.met} MET × ${r1(kg)} kg × ${min} min = ${est} kcal (Compendium ${act.src}). Remplace par le chiffre de ta montre si tu l'as.`;
    if (!kcalTouched && !manual) $('#skcal').value = est;
  };
  calc();
  $('#sact').onchange = () => { kcalTouched = false; calc(); };
  $('#smin').oninput = () => { kcalTouched = false; calc(); };
  $('#skcal').oninput = () => (kcalTouched = true);
  $('#m-list').onclick = () => { manual = false; $('#m-list').classList.add('sel'); $('#m-man').classList.remove('sel'); $('#sp-list').hidden = false; $('#sp-man').hidden = true; kcalTouched = false; calc(); };
  $('#m-man').onclick = () => { manual = true; $('#m-man').classList.add('sel'); $('#m-list').classList.remove('sel'); $('#sp-list').hidden = true; $('#sp-man').hidden = false; };
  $('#spf').onsubmit = (e) => {
    e.preventDefault();
    const kcal = num($('#skcal').value);
    if (kcal <= 0) return toast('Indique les calories');
    const d = day(curDate);
    const item = manual
      ? { id: existing?.id || uid(), act: null, name: $('#sname').value.trim() || 'Sport', min: null, kcal }
      : { id: existing?.id || uid(), act: act.id, name: act.name, min: num($('#smin').value), kcal };
    d.sport = d.sport.filter((s) => s.id !== item.id).concat(item);
    save(); closeSheet(); render(); toast('Séance enregistrée 💪');
  };
  $('#sdel') && ($('#sdel').onclick = () => { const d = day(curDate); d.sport = d.sport.filter((s) => s.id !== existing.id); save(); closeSheet(); render(); });
}

/* ============ Résumé (version simple, sera enrichie) ============ */
function renderResume() {
  const g = targets();
  const days = [...Array(7)].map((_, i) => shiftDate(today(), i - 6));
  const vals = days.map((k) => ({ k, ...dayTotals(k) }));
  const max = Math.max(g.kcal * 1.2, ...vals.map((v) => v.kcal));
  const logged = vals.filter((v) => v.kcal > 0);
  const avg = logged.length ? r0(logged.reduce((a, v) => a + v.kcal, 0) / logged.length) : 0;
  const sessions = vals.reduce((a, v) => a + day(v.k).sport.length, 0);
  const streak = (() => { let n = 0, k = today(); if (!dayTotals(k).kcal) k = shiftDate(k, -1); while (dayTotals(k).kcal > 0) { n++; k = shiftDate(k, -1); } return n; })();
  $('#app').innerHTML = `
    <h1 class="ptitle">Résumé</h1>
    <section class="card">
      <h3>7 derniers jours</h3>
      <div class="bars">${vals.map((v) => `<div class="bcol"><div class="btrack"><i style="height:${(v.kcal / max) * 100}%" class="${v.kcal > g.kcal + v.sport ? 'over' : ''}"></i><em style="bottom:${(g.kcal / max) * 100}%"></em></div><small>${parseKey(v.k).toLocaleDateString('fr-CH', { weekday: 'narrow' })}</small></div>`).join('')}</div>
      <p class="muted small">Trait : ton objectif (${g.kcal} kcal)</p>
    </section>
    <section class="card kpis">
      <div><b>${avg}</b><small>kcal / jour en moyenne (jours notés)</small></div>
      <div><b>${sessions}</b><small>séances de sport sur 7 jours (but : 2-3/sem.)</small></div>
      <div><b>${streak}</b><small>jours notés d'affilée (défi : 14)</small></div>
    </section>
    <p class="muted center">Graphiques du poids et du mois : prochaine étape.</p>`;
}

/* ============ Profil ============ */
function renderProfil() {
  const p = S.profile, g = targets();
  const w = [...S.weights].sort((a, b) => b.date.localeCompare(a.date));
  $('#app').innerHTML = `
    <h1 class="ptitle">Profil</h1>
    <section class="card">
      <h3>Objectif du jour</h3>
      <p><b>${g.kcal} kcal</b> · P ${g.prot} g · G ${g.carbs} g · L ${g.fat} g</p>
      <p class="muted small">Calculé : ${p.kcal} kcal (${GOALS.find((x) => x.id === p.goal).name.toLowerCase()}).</p>
      <form id="kf" class="searchbar"><input id="kover" inputmode="numeric" placeholder="Fixer mon objectif à la main (kcal)" value="${p.kcalOverride || ''}"><button class="btn small">OK</button></form>
      <button class="btn ghost wide" id="redo">Refaire le questionnaire</button>
    </section>
    <section class="card">
      <h3>Poids</h3>
      <form id="wf" class="searchbar"><input id="wkg" inputmode="decimal" placeholder="Poids du jour (kg)"><button class="btn small">Noter</button></form>
      ${w.slice(0, 5).map((x) => `<div class="entry static"><span>${esc(dateLabel(x.date))}</span><b>${r1(x.kg)} kg</b></div>`).join('')}
    </section>
    <section class="card">
      <h3>Sauvegarde</h3>
      <p class="muted small">Tes données sont uniquement sur ce téléphone. Exporte une sauvegarde chaque semaine (dans Fichiers ou iCloud Drive).</p>
      <button class="btn wide" id="exp">⬇️ Exporter une sauvegarde</button>
      <label class="btn ghost wide filebtn">⬆️ Restaurer une sauvegarde<input type="file" id="imp" accept="application/json,.json" hidden></label>
      <p class="muted small">Dernière sauvegarde : ${S.lastBackup ? esc(dateLabel(S.lastBackup)) : 'jamais'}</p>
    </section>
    <p class="muted small center">Données aliments : Open Food Facts (licence ODbL). Dépense sportive : Compendium of Physical Activities.</p>`;
  $('#kf').onsubmit = (e) => { e.preventDefault(); const v = num($('#kover').value); p.kcalOverride = v >= 1000 ? r0(v) : null; save(); render(); toast(v >= 1000 ? 'Objectif mis à jour' : 'Objectif calculé rétabli'); };
  $('#redo').onclick = () => { ob = { step: 0, sex: p.sex, age: p.age, height: p.height, weight: currentWeight(), activity: p.activity, goal: p.goal }; S.profile = null; render(); };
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
      S = Object.assign(blank(), data); save(); render(); toast('Sauvegarde restaurée');
    } catch { toast('Fichier de sauvegarde invalide'); }
  };
}

/* ============ Démarrage ============ */
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
render();
