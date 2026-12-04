// Estratto conto FINTO (inventato) per provare l'app senza dati veri.
'use strict';
import { isoDi } from './motore.js';

function generatore(seme) { let s = seme >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 12 mesi fino a "fine" (ISO). Ritorna movimenti nel formato dei lettori (data, importo, tipo, descr, saldo).
export function estrattoFinto(fine = '2026-11-30', mesi = 12) {
  const rnd = generatore(20261201);
  const tra = (a, b) => a + rnd() * (b - a);
  const sce = l => l[Math.floor(rnd() * l.length)];
  const [fa, fm, fg] = fine.split('-').map(Number);
  const f = new Date(fa, fm - 1, fg);
  const inizio = new Date(f.getFullYear(), f.getMonth() - mesi + 1, 1);
  const lista = [];
  const add = (d, importo, tipo, descr) => lista.push({ data: isoDi(d), importo: Math.round(importo * 100) / 100, tipo, descr });
  const carta = 'Transazione con carta';
  for (let d = new Date(inizio); d <= f; d.setDate(d.getDate() + 1)) {
    const g = d.getDate(), m = d.getMonth();
    const dopoStip = (g >= 27) || (g <= 3);
    if (g === 1) add(d, tra(2.1, 3.9), 'Pagamento degli interessi', 'Your interest payment');
    if (g === 1) add(d, -29.90, carta, 'MCFIT MILANO');
    if (g === 2) add(d, -100, 'Piano di risparmio', 'Savings plan execution IE00B4L5Y983 iShares Core MSCI World USD (Acc), quantity: ' + tra(0.9, 1.1).toFixed(6));
    if (g === 2 && m % 3 === 0) add(d, -25, 'Piano di risparmio', 'Savings plan execution IE00BK5BQT80 Vanguard FTSE All-World USD (Acc), quantity: ' + tra(0.18, 0.22).toFixed(6));
    if (g === 3) add(d, -400, 'Bonifico', 'Bonifico a Mario Rossi affitto stanza');
    if (g === 5) add(d, -9.99, carta, 'ILIAD ITALIA');
    if (g === 12) add(d, -10.99, carta, 'SPOTIFY P2F9A7');
    if (g === 18) add(d, (d >= new Date(f.getFullYear(), f.getMonth() - 3, 1)) ? -15.99 : -13.99, carta, 'NETFLIX.COM');
    if (g === 27) add(d, 1650, 'Bonifico', isoDi(d) < '2026-11-01' ? 'Bonifico in entrata da conto INTESA SANPAOLO' : 'Bonifico in entrata da ROSSI LOGISTICA SRL stipendio');
    if (g === 15) add(d, -tra(18, 24), carta, 'OFFICINA LA RUOTA');
    // spesa alimentare
    if (rnd() < 0.32) add(d, -tra(12, 68), carta, sce(['ESSELUNGA MILANO', 'CONAD CITY', 'LIDL ITALIA', 'CARREFOUR EXPRESS']));
    // bar e ristoranti (più spesso dopo lo stipendio)
    if (rnd() < (dopoStip ? 0.75 : 0.22)) add(d, -tra(3, dopoStip ? 48 : 22), carta, sce(['BAR CENTRALE', 'PIZZERIA DA GINO', 'MCDONALDS', 'GLOVO', 'SUSHI ZEN']));
    if (rnd() < 0.07) add(d, -tra(15, 85), carta, sce(['AMAZON EU SARL', 'AMZN MKTP IT', 'ZALANDO SE']));
    if (rnd() < 0.06) add(d, -tra(35, 55), carta, sce(['ENI STATION', 'Q8 EASY']));
    if (rnd() < 0.03) add(d, -tra(9, 39), carta, 'TRENITALIA');
    if (rnd() < 0.025) add(d, -tra(25, 90), carta, sce(['ZARA ITALIA', 'H&M', 'DECATHLON']));
    if (rnd() < 0.02) add(d, -50, 'Transazione con carta', 'Prelievo contanti ATM');
    if (rnd() < 0.015) add(d, -tra(6, 30), carta, 'FARMACIA COMUNALE');
    if (rnd() < 0.02) add(d, -tra(8, 25), carta, sce(['UCI CINEMAS', 'TICKETONE']));
  }
  // qualche movimento speciale
  const g8 = new Date(f); g8.setDate(f.getDate() - 8);
  add(g8, -649, carta, 'MEDIAWORLD ONLINE');
  add(new Date(f.getFullYear(), f.getMonth() - 4, 14), 120, 'Bonifico', 'Bonifico in entrata da Marco Bianchi regalo');
  add(new Date(f.getFullYear(), f.getMonth() - 2, 9), -500, 'Commercio', 'Buy trade US0378331005 Apple Inc., quantity: 2.4');
  add(new Date(f.getFullYear(), f.getMonth() - 1, 20), 1.42, 'Rendimento', 'Dividend IE00BK5BQT80 Vanguard FTSE All-World');
  lista.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  let saldo = 1850;
  for (const x of lista) { saldo = Math.round((saldo + x.importo) * 100) / 100; x.saldo = saldo; }
  return lista;
}
