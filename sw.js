// Garde l'app utilisable hors connexion. À chaque mise à jour : changer VERSION ici ET les « ?v= » de index.html.
// Le ?v= évite de mélanger une nouvelle page avec un ancien app.js gardé par le téléphone (écran vide).
const VERSION = 'v8';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'data.js', 'aliments-ch.js', 'vendor/zxing.min.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return; // Open Food Facts : toujours en ligne
  // Réseau d'abord (mises à jour visibles), cache si hors connexion
  const cached = () => caches.match(e.request, { ignoreSearch: true });
  e.respondWith(fetch(e.request).then((r) => {
    if (!r.ok) return cached().then((c) => c || r); // page d'erreur du site : garder la bonne copie
    const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r;
  }).catch(cached));
});
