'use strict';
// Rende l'app utilizzabile anche senza rete. Cambiare VERSIONE a ogni aggiornamento dei file.
// Nota: qui passano solo i file dell'app; gli estratti conto non passano mai dalla rete.
// Le richieste a Claude (altro sito) non vengono toccate né salvate qui.
const VERSIONE = 'soldi-v1.1.0';
const FILE = ['./', './index.html', './style.css', './app.js', './motore.js', './consigli.js', './lettori.js', './grafici.js', './finti.js', './manifest.webmanifest', './icona.svg', './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    // Solo le vecchie copie di questa app: sullo stesso sito vivono anche altre app della Centrale.
    .then(k => Promise.all(k.filter(x => x.startsWith('soldi-') && x !== VERSIONE).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
// Prima la rete (versione aggiornata), se manca la rete la copia salvata.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.includes('/soldi/')) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSIONE).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
