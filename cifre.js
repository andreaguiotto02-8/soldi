// Controllo automatico delle cifre lette, solo sul telefono.
// Corregge da solo SOLO quando un secondo numero del file lo dimostra (saldo, oppure quote × prezzo): la cifra di
// prima resta in m.originale. In tutti gli altri casi non tocca niente e prepara una domanda.
'use strict';
import { chiaveEsercente, mese, piuMesi, euro } from './motore.js';

const cent = n => Math.round(n * 100);
const mediana = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const letto = m => m.fonte === 'pdf' || m.fonte === 'csv';
const TITOLI = new Set(['acquisto', 'vendita', 'regalo']);
// virgola o punto spostati: la cifra è 10, 100, 1000… volte più grande o più piccola
const spostata = (a, b) => [10, 100, 1000, 10000, 100000].some(f => Math.abs(Math.abs(a) - Math.abs(b) * f) <= f / 100 + 0.001 || Math.abs(Math.abs(b) - Math.abs(a) * f) <= f / 100 + 0.001);

function correggi(m, nuovo, perche, fatte) {
  if (m.originale == null) m.originale = m.importo;
  m.importo = cent(nuovo) / 100; m.corretta = perche;
  fatte.push(m);
}

// Cambia i movimenti passati (solo le correzioni evidenti) e restituisce { corrette, domande, mesiMancanti }.
// «dal»: i movimenti prima di questa data sono la banca dati (archivio storico): non si toccano e non generano domande.
export function controllaTutto(movimenti, dal = '0000-00-00') {
  const arch = movimenti.filter(m => m.data < dal).map(m => [m, ['importo', 'originale', 'corretta'].map(k => [k, k in m, m[k]])]);
  const r = controllaTuttoNucleo(movimenti);
  for (const [m, salvati] of arch) for (const [k, c, v] of salvati) { if (c) m[k] = v; else delete m[k]; }
  return { corrette: r.corrette.filter(m => m.data >= dal), domande: r.domande.filter(d => d.m.data >= dal), mesiMancanti: r.mesiMancanti.filter(k => k >= dal.slice(0, 7)) };
}
function controllaTuttoNucleo(movimenti) {
  const corrette = [], dubbi = new Map();
  const chiedi = (m, motivo, proposta) => { if (!m.cifraOk && !dubbi.has(m)) dubbi.set(m, { id: m.id, m, motivo, proposta: proposta ?? null }); };

  // 1) saldo: riga dopo riga dello stesso caricamento, il saldo deve cambiare della cifra letta
  const file = new Map();
  for (const m of movimenti) if (letto(m) && m.saldo != null) { const k = m.cid || m.fonte; if (!file.has(k)) file.set(k, []); file.get(k).push(m); }
  const confermate = new Set();
  for (const l of file.values()) {
    l.sort((a, b) => (a.ord || 0) - (b.ord || 0));
    const alContrario = l.length > 1 && l[0].data > l[l.length - 1].data;
    if (alContrario) l.reverse();
    for (let i = 1; i < l.length; i++) {
      const m = l[i];
      if ((m.ord || 0) !== (l[i - 1].ord || 0) + (alContrario ? -1 : 1)) continue; // in mezzo manca una riga: non si può dire
      const d = (cent(m.saldo) - cent(l[i - 1].saldo)) / 100;
      if (Math.abs(cent(d) - cent(m.importo)) <= 1) { confermate.add(m); continue; }
      if (m.cifraOk || m.originale != null) continue;
      if (Math.abs(cent(d) + cent(m.importo)) <= 1) correggi(m, d, 'entrata e uscita erano scambiate (lo dice il saldo)', corrette);
      else if (spostata(d, m.importo)) correggi(m, d, 'la virgola era nel posto sbagliato (lo dice il saldo)', corrette);
      else chiedi(m, 'La cifra non torna con il saldo del conto.', d);
    }
  }

  // 2) acquisti e vendite: quote × prezzo deve dare la cifra
  const perTitolo = new Map();
  for (const m of movimenti) if (TITOLI.has(m.genere)) { const k = chiaveEsercente(m.descr); if (!perTitolo.has(k)) perTitolo.set(k, []); perTitolo.get(k).push(m); }
  for (const l of perTitolo.values()) for (const m of l) {
    if (!(m.quote > 0 && m.prezzo > 0) || m.originale != null || m.cifraOk) continue;
    const extra = (m.comm || 0) + (m.tasse || 0), letta = Math.abs(m.importo - extra), attesa = m.quote * m.prezzo;
    if (Math.abs(letta - attesa) <= Math.max(1, attesa * 0.03)) { confermate.add(m); continue; }
    const nuovo = Math.sign(m.importo || -1) * attesa + extra;
    const solite = mediana(l.filter(x => x !== m).map(x => Math.abs(x.importo)));
    const lontano = v => Math.abs(Math.log((v || 0.01) / solite));
    if (spostata(cent(attesa) / 100, cent(letta) / 100) && solite && lontano(attesa) < lontano(letta)) correggi(m, nuovo, 'la virgola era nel posto sbagliato (lo dicono quote e prezzo)', corrette);
    else if (letta > attesa * 3 || letta < attesa / 3) chiedi(m, 'La cifra non torna con quote × prezzo.', nuovo);
  }

  // 3) cifre fuori scala, rispetto allo stesso negozio e a tutto il resto
  const veri = movimenti.filter(m => m.fonte !== 'manuale' && !confermate.has(m));
  const negozi = new Map();
  for (const m of movimenti) { const k = (m.importo < 0 ? '-' : '+') + chiaveEsercente(m.descr); if (!negozi.has(k)) negozi.set(k, []); negozi.get(k).push(m); }
  const tipica = mediana(movimenti.filter(m => m.importo < 0 && !TITOLI.has(m.genere)).map(m => Math.abs(m.importo)));
  const grandi = movimenti.map(m => Math.abs(m.importo)).filter(v => v >= 500).sort((a, b) => a - b);
  const quanteSimili = v => grandi.filter(x => x >= v * 0.7 && x <= v * 1.3).length;
  for (const m of veri) {
    const v = Math.abs(m.importo), segno = m.importo < 0 ? '-' : '+', k = chiaveEsercente(m.descr);
    const altri = (negozi.get(segno + k) || []).filter(x => x !== m).map(x => Math.abs(x.importo));
    const solito = altri.length >= 3 ? mediana(altri) : 0;
    const spesa = m.importo < 0 && !TITOLI.has(m.genere) && m.genere !== 'bonifico-out';
    const cifre = String(cent(v)), giorno = String(m.data || '');
    const date = [giorno.replace(/-/g, ''), giorno.slice(8, 10) + giorno.slice(5, 7) + giorno.slice(0, 4)];
    const interi = String(Math.trunc(v));
    if (v >= 20000 && (date.includes(interi) || date.includes(cifre) || (interi.length >= 6 && String(m.descr || '').replace(/\s/g, '').includes(interi)))) chiedi(m, 'La cifra è uguale a una data o a un numero di codice.');
    else if (solito && v >= 100 && v > solito * 20 && !altri.some(x => x > v / 3)) chiedi(m, `Qui di solito sono circa ${euro(solito)}.`, spostata(v, cent(v / 100) / 100) && Math.abs(v / 100 - solito) < solito ? Math.sign(m.importo) * v / 100 : null);
    else if (solito >= 20 && v < solito / 50) chiedi(m, `Qui di solito sono circa ${euro(solito)}: questa è piccolissima.`);
    else if (spesa && v >= 800 && v > tipica * 20 && quanteSimili(v) < 2) chiedi(m, `È molto più grande delle altre spese (di solito circa ${euro(tipica)}).`);
    else if (v >= 5000 && v > tipica * 100 && quanteSimili(v) < 2 && !TITOLI.has(m.genere)) chiedi(m, 'È una cifra enorme rispetto a tutto il resto.');
  }

  // 4) segno al contrario: stesso negozio, stessa cifra, ma sempre uscita le altre volte (o parole che lo dicono)
  for (const m of veri) {
    const testo = ((m.tipo || '') + ' ' + (m.descr || '')).toLowerCase();
    if (m.importo < 0 && /stipendio|in entrata|incoming/.test(testo) && !/impost|tax|ritenut|commission/.test(testo)) { chiedi(m, 'Sembra un\'entrata ma è segnata come uscita.', -m.importo); continue; }
    if (m.importo <= 0 || m.genere === 'carta') continue; // sulla carta un\'entrata è un rimborso: normale
    const uscite = (negozi.get('-' + chiaveEsercente(m.descr)) || []).filter(x => cent(-x.importo) === cent(m.importo));
    if (uscite.length >= 3) chiedi(m, 'Le altre volte questa cifra era un\'uscita, qui è un\'entrata.', -m.importo);
  }

  // 5) lo stesso movimento letto due volte (le righe del CSV hanno un codice proprio: lì sono due operazioni vere)
  const uguali = new Map();
  for (const m of movimenti) {
    if (!letto(m) || m.idTR || Math.abs(m.importo) < 30 || confermate.has(m)) continue;
    const k = m.data + '|' + cent(m.importo) + '|' + chiaveEsercente(m.descr);
    if (uguali.has(k)) chiedi(m, 'C\'è due volte lo stesso giorno. Se è un doppione tocca «No» e scrivi 0.'); else uguali.set(k, m);
  }

  // 6) mesi senza nessun movimento in mezzo ai dati
  const mesi = new Set(movimenti.filter(letto).map(m => mese(m.data)));
  const ord = [...mesi].sort(), mesiMancanti = [];
  for (let k = ord[0]; k && k < ord[ord.length - 1]; k = mese(piuMesi(k + '-01', 1, 1))) if (!mesi.has(k)) mesiMancanti.push(k);

  const domande = [...dubbi.values()].sort((a, b) => Math.abs(b.m.importo) - Math.abs(a.m.importo));
  return { corrette, domande, mesiMancanti };
}

// Da dove vengono i dati e che giorni coprono.
export function periodiPerFonte(movimenti) {
  const NOMI = { csv: 'Trade Republic (file CSV)', pdf: 'Trade Republic (PDF)', paypal: 'PayPal', manuale: 'Spese scritte da te', finto: 'Dati finti di prova' };
  const f = new Map();
  for (const m of movimenti) {
    const k = NOMI[m.fonte] || 'Altro', o = f.get(k) || { nome: k, da: m.data, a: m.data, n: 0 };
    if (m.data < o.da) o.da = m.data; if (m.data > o.a) o.a = m.data; o.n++; f.set(k, o);
  }
  return [...f.values()];
}
