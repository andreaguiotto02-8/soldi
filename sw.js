'use strict';
// Rende l'app utilizzabile anche senza rete. Cambiare VERSIONE a ogni aggiornamento dei file.
// Nota: qui passano solo i file dell'app; gli estratti conto non passano mai dalla rete.
// Le richieste a Claude (altro sito) non vengono toccate né salvate qui.
const VERSIONE = 'soldi-v1.28.1';
const FILE = ['./', './index.html', './style.css', './app.js', './motore.js', './testo.js', './controllo.js', './cifre.js', './consigli.js', './lettori.js', './trcsv.js', './portafoglio.js', './grafici.js', './finti.js', './fisse.js', './paypal.js', './grosse.js', './contanti.js', './amazon.js', './willy.js', './copia.js', './impara.js', './lezioni.js', './pac.js', './budget.js', './stipendio.js', './prezzi.js', './titoli.js', './uso.js', './manifest.webmanifest', './icona.svg', './novita.json', './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIONE).then(c => c.addAll(FILE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    // Solo le vecchie copie di questa app: sullo stesso sito vivono anche altre app della Centrale.
    .then(k => Promise.all(k.filter(x => x.startsWith('soldi-') && x !== VERSIONE).map(x => caches.delete(x))))
    .then(() => self.clients.claim()));
});
// Menu "Condividi" di Android: il file arriva qui (POST) e resta SOLO nella memoria privata del telefono
// (cache 'condiviso-soldi', mai sulla rete). L'app lo prende, lo legge e lo cancella subito.
const CACHE_CONDIVISO = 'condiviso-soldi';
async function riceviCondivisione(request) {
  try {
    const dati = await request.formData();
    const files = dati.getAll('estratto').filter(f => f && typeof f === 'object' && 'size' in f);
    const c = await caches.open(CACHE_CONDIVISO);
    for (const k of await c.keys()) await c.delete(k); // niente avanzi di condivisioni precedenti
    let i = 0;
    for (const f of files) {
      await c.put('./condiviso/' + (i++), new Response(f, { headers: { 'Content-Type': f.type || 'application/octet-stream', 'X-Nome': encodeURIComponent(f.name || 'estratto') } }));
    }
    return Response.redirect(new URL(files.length ? './?condiviso=1#dati' : './?condiviso=0#dati', self.registration.scope).href, 303);
  } catch (e) {
    return Response.redirect(new URL('./?condiviso=0#dati', self.registration.scope).href, 303);
  }
}
// Prima la rete (versione aggiornata), se manca la rete la copia salvata.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.origin === self.location.origin && url.href === new URL('./condividi', self.registration.scope).href) {
    e.respondWith(riceviCondivisione(e.request));
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.includes('/soldi/')) return;
  e.respondWith(
    fetch(e.request)
      .then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSIONE).then(x => x.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
