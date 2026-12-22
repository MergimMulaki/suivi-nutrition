// Garde l'app utilisable hors connexion. À chaque mise à jour : changer VERSION ici ET les « ?v= » de index.html.
// Le ?v= distingue les fichiers de deux versions ; page() garantit qu'une page part toujours avec les fichiers de sa version.
const VERSION = 'v9';
const V = '?v=' + VERSION.slice(1);
const SHELL = ['./', 'index.html', 'style.css' + V, 'app.js' + V, 'data.js' + V, 'aliments-ch.js' + V, 'fonts/gabarito.woff2?v=1', 'vendor/zxing.min.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // Open Food Facts : toujours en ligne
  // Copies du téléphone inaccessibles : passer directement par le site
  e.respondWith((e.request.mode === 'navigate' ? page(e.request) : file(e.request)).catch(() => fetch(e.request)));
});

// Fichiers « ?v= » : copie du téléphone d'abord. Le site ignore ce numéro et enverrait le fichier de la dernière version.
// Le reste : réseau d'abord, copie gardée si hors connexion ou si le site renvoie une page d'erreur.
async function file(req) {
  const kept = await caches.open(VERSION);
  const same = /\?v=\d+$/.test(req.url) && await kept.match(req);
  if (same) return same;
  let r; try { r = await fetch(req); } catch { return (await kept.match(req)) || Response.error(); }
  if (!r.ok) return (await kept.match(req)) || r;
  kept.put(req, r.clone()).catch(() => {}); // téléphone plein : tant pis pour la copie
  return r;
}
// Une nouvelle page n'est affichée que si tous ses fichiers « ?v= » sont arrivés.
// Sinon (réseau coupé en pleine mise à jour), l'ancienne page s'ouvre avec ses anciens fichiers, et on réessaie la fois suivante.
async function page(req) {
  const kept = await caches.open(VERSION);
  const old = async () => (await kept.match(req, { ignoreSearch: true })) || kept.match('index.html');
  let r; try { r = await fetch(req); } catch { return (await old()) || Response.error(); }
  if (!r.ok) return (await old()) || r;
  const html = await r.clone().text();
  const files = [...html.matchAll(/(?:src|href)="([^"]+\?v=\d+)"/g)].map((m) => m[1]);
  try {
    await Promise.all(files.map(async (f) => {
      if (await kept.match(f)) return;
      const x = await fetch(f); if (!x.ok) throw new Error(f);
      await kept.put(f, x);
    }));
  } catch { return (await old()) || r; }
  await kept.put(req, r.clone()).catch(() => {}); // téléphone plein : afficher quand même la page
  return r;
}
