// Spese grosse: quelle che tornano ogni 2, 3, 6 o 12 mesi (assicurazione, bollo, bollette…).
// Dice quanto mettere via OGNI mese per avere i soldi pronti prima della scadenza (regola di Otto, 29/12/2026):
// - spesa annuale divisa per 12, ogni 6 mesi per 6, ogni 3 mesi per 3;
// - il PRIMO giro si divide per i mesi che mancano davvero, altrimenti alla scadenza i soldi non bastano.
// Le riconosce da sole dall'estratto; quelle che non trova le scrive Otto (stato.grosse). Tutto sul telefono.
'use strict';
import * as M from './motore.js';
import * as FI from './fisse.js';

export const INIZIO = '2027-01'; // primo mese in cui si mette da parte
export const OGNI = [[12, 'una volta l\'anno'], [6, 'ogni 6 mesi'], [3, 'ogni 3 mesi'], [2, 'ogni 2 mesi']];
// Una domanda alla volta, solo se nell'estratto non c'è già qualcosa di simile.
export const DOMANDE = [
  { id: 'assicurazione', nome: 'Assicurazione auto', testo: 'Paghi l\'assicurazione dell\'auto?', rx: /assicuraz|insurance|polizza|unipol|allianz|generali|\baxa\b|genertel|prima\.it|verti|zurich|conte\.it|linear|quixa/i },
  { id: 'bollo', nome: 'Bollo auto', testo: 'Paghi il bollo dell\'auto?', rx: /\bbollo\b|\baci\b|regione lombardia|tassa automobil|pagopa/i },
  { id: 'tagliando', nome: 'Tagliando e gomme', testo: 'Fai tagliando o gomme ogni anno?', rx: /tagliando|gomm|pneumatic|autofficina/i },
  { id: 'vacanze', nome: 'Vacanze', testo: 'Fai una vacanza ogni anno?', rx: /(?!)/ }
];
const mesiTra = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
const MESI_CADENZA = { '2mesi': 2, '3mesi': 3, '6mesi': 6, anno: 12 };

// Quanto mettere via per una spesa. da = primo mese in cui si mette da parte per questo giro.
export function quotaDi({ importo, ogni, prossimo, da }, oggi) {
  const scad = M.mese(prossimo), adesso = M.mese(oggi) < da ? da : M.mese(oggi);
  const n = Math.max(1, mesiTra(da, scad)), passati = mesiTra(da, adesso);
  const quota = Math.ceil(importo / n * 100) / 100, regime = Math.ceil(importo / ogni * 100) / 100;
  return { mesi: n, quota: passati >= n ? 0 : quota, regime, messi: M.mese(oggi) < da ? 0 : Math.min(importo, Math.round(quota * Math.min(n, passati + 1) * 100) / 100), pronta: passati >= n };
}

export function speseGrosse(movs, stato, fineDati, oggi) {
  const no = stato.fisseNascoste || {}, si = stato.grosseSi || {}, primo = M.mese(oggi) + '-01';
  const voci = [], forse = [], pagate = new Set(), usate = new Set();
  const spese = movs.filter(m => m.gruppo === 'spesa');
  // scritte da Otto: la scadenza passata va avanti da sola
  for (const g of stato.grosse || []) {
    let prossimo = g.prossimo, ultimo = null, giri = 0;
    const simile = m => g.chiave ? FI.chiaveFissa(m.descr) === g.chiave && Math.abs(-m.importo - g.importo) <= g.importo * 0.35 : Math.abs(-m.importo - g.importo) <= g.importo * 0.1 && Math.abs(M.giorniTra(prossimo, m.data)) <= 20;
    if (g.chiave) usate.add(g.chiave);
    for (;;) {
      for (const m of spese) if (!pagate.has(m.id) && m.importo < 0 && simile(m)) { pagate.add(m.id); if (!ultimo || m.data > ultimo) ultimo = m.data; }
      const pagataOra = ultimo && Math.abs(M.giorniTra(prossimo, ultimo)) <= 45;
      if ((prossimo < primo || pagataOra) && giri++ < 200) { if (!ultimo || prossimo > ultimo) ultimo = pagataOra ? ultimo : prossimo; prossimo = M.piuMesi(g.prossimo, g.ogni * giri); } else break;
    }
    voci.push({ id: g.id, nome: g.nome, importo: g.importo, ogni: g.ogni, prossimo, ultimo, mia: true, da: [INIZIO, g.da, ultimo ? M.mese(ultimo) : INIZIO].sort().pop() });
  }
  for (const f of FI.trovaRicorrenti(movs, fineDati)) {
    const ogni = MESI_CADENZA[f.cadenza], k = f.id.split('#')[0];
    if (!ogni || f.fermo || no[f.id] || usate.has(k)) continue;
    // la scadenza di questo mese resta finché il mese non è finito: l'estratto che la mostra pagata arriva il mese dopo
    const v = { id: f.id, nome: f.nome, importo: f.importo, ogni, prossimo: FI.prossimoDopo(f, primo), ultimo: f.ultimo, da: [INIZIO, M.mese(f.ultimo)].sort().pop() };
    if (!f.certa && !si[f.id]) { forse.push(v); continue; }
    voci.push(v);
    const giorni = new Set(f.giorniUsati);
    for (const m of spese) if (giorni.has(m.data) && FI.chiaveFissa(m.descr) === k && (!f.id.includes('#') || Math.abs(-m.importo - f.importo) <= f.importo * 0.35)) pagate.add(m.id);
  }
  for (const v of voci) Object.assign(v, quotaDi(v, oggi));
  voci.sort((a, b) => a.prossimo < b.prossimo ? -1 : 1);
  const chieste = stato.grosseChieste || {}, nomi = [...voci, ...forse].map(v => v.nome).join(' | ');
  const domanda = DOMANDE.find(d => !chieste[d.id] && !d.rx.test(nomi)) || null;
  const tot = k => Math.round(voci.reduce((s, v) => s + v[k], 0) * 100) / 100;
  return { voci, forse, pagate, domanda, quota: tot('quota'), daTenere: tot('messi') };
}
