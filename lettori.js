// Lettura degli estratti conto Trade Republic (PDF o CSV), tutto dentro il browser.
'use strict';

const MESI = {
  gen: 1, jan: 1, feb: 2, mar: 3, 'mär': 3, apr: 4, mag: 5, may: 5, mai: 5, giu: 6, jun: 6, lug: 7, jul: 7,
  ago: 8, aug: 8, set: 9, sep: 9, sept: 9, ott: 10, oct: 10, okt: 10, nov: 11, dic: 12, dec: 12, dez: 12
};

export const SOGLIA_IMPORTO = 100000; // un singolo movimento oltre questa cifra non si somma: va controllato a mano

export function leggiImporto(s) {
  if (s == null) return null;
  let t = String(s).replace(/ /g, ' ').replace(/[€\s]|EUR/gi, '').trim();
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (/^[-−–—‐-‒﹣－]/.test(t)) { neg = true; t = t.slice(1); }
  if (/^\+/.test(t)) t = t.slice(1);
  if (/[-−–—‐-‒﹣－]$/.test(t)) { neg = true; t = t.slice(0, -1); }
  if (!/^[\d.,']+$/.test(t)) return null;
  const ultimaV = t.lastIndexOf(','), ultimoP = t.lastIndexOf('.');
  if (ultimaV >= 0 && ultimoP >= 0) t = ultimaV > ultimoP ? t.replace(/[.']/g, '').replace(',', '.') : t.replace(/[,']/g, '');
  else if (ultimaV >= 0) t = (t.length - ultimaV - 1 <= 2) ? t.replace(/[.']/g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (ultimoP >= 0) t = (t.length - ultimoP - 1 <= 2 && (t.match(/\./g) || []).length === 1) ? t.replace(/'/g, '') : t.replace(/[.']/g, '');
  const n = Number(t);
  if (!isFinite(n)) return null;
  return Math.round((neg ? -n : n) * 100) / 100;
}

export function leggiData(s, annoDefault) {
  if (!s) return null;
  const t = String(s).trim().toLowerCase().replace(/\s+/g, ' ');
  let m;
  if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return iso(+m[1], +m[2], +m[3]);
  if ((m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/))) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  if ((m = t.match(/^(\d{1,2})\.?\s*([a-zä]{3,})\.?\s*(\d{4})?/))) {
    const mm = MESI[m[2].slice(0, 3)] || MESI[m[2].slice(0, 4)];
    if (mm) return iso(m[3] ? +m[3] : annoDefault, mm, +m[1]);
  }
  return null;
}
function iso(a, m, g) {
  if (!a || !m || !g || m > 12 || g > 31) return null;
  return a + '-' + String(m).padStart(2, '0') + '-' + String(g).padStart(2, '0');
}
const RX_INIZIO_DATA = /^(\d{1,2})\.?\s*(gen|feb|mar|apr|mag|giu|lug|ago|set|ott|nov|dic|jan|may|jun|jul|aug|sep|oct|dec|mär|mai|okt|dez)[a-z]*\.?(\s+\d{4})?$|^\d{1,2}[./]\d{1,2}[./]\d{2,4}$|^\d{4}-\d{2}-\d{2}$|^\d{1,2}$/i;
const RX_IMPORTO = /^[-−–—‐-‒﹣－+]?\s*€?\s*[\d.,']*\d[.,]\d{2}\s*(€|EUR)?$/i;

import { eCSVTradeRepublic, leggiTradeRepublic } from './trcsv.js';
import { eCSVPayPal, leggiPayPal } from './paypal.js';

// ---------- CSV ----------
function dividiCSV(testo) {
  testo = testo.replace(/^﻿/, '');
  const primaRiga = testo.split(/\r?\n/).find(r => r.trim()) || '';
  const sep = [';', ',', '\t', '|'].map(c => [c, primaRiga.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const righe = []; let riga = [], cella = '', virg = false;
  for (let i = 0; i < testo.length; i++) {
    const c = testo[i];
    if (virg) {
      if (c === '"') { if (testo[i + 1] === '"') { cella += '"'; i++; } else virg = false; }
      else cella += c;
    } else if (c === '"') virg = true;
    else if (c === sep) { riga.push(cella); cella = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && testo[i + 1] === '\n') i++;
      riga.push(cella); cella = ''; if (riga.some(x => x.trim())) righe.push(riga); riga = [];
    } else cella += c;
  }
  riga.push(cella); if (riga.some(x => x.trim())) righe.push(riga);
  return righe;
}
const COLONNE = {
  data: ['data', 'date', 'datum', 'booking date', 'data contabile', 'data operazione', 'data valuta', 'value date', 'timestamp', 'buchungsdatum', 'data/ora', 'datetime'],
  importo: ['importo', 'amount', 'betrag', 'value', 'valore', 'totale', 'total', 'importo (eur)', 'amount (eur)'],
  entrata: ['in entrata', 'entrate', 'entrata', 'money in', 'credit', 'avere', 'zahlungseingang', 'eingang', 'accrediti', 'incoming'],
  uscita: ['in uscita', 'uscite', 'uscita', 'money out', 'debit', 'dare', 'zahlungsausgang', 'ausgang', 'addebiti', 'outgoing'],
  descr: ['descrizione', 'description', 'beschreibung', 'name', 'nome', 'merchant', 'esercente', 'controparte', 'counterparty', 'details', 'causale', 'note', 'title', 'titolo', 'payee', 'beneficiario'],
  tipo: ['tipo', 'type', 'typ', 'transaction type', 'tipo operazione', 'category', 'categoria'],
  saldo: ['saldo', 'balance', 'kontostand', 'saldo (eur)'],
  descr2: ['name', 'counterparty_name', 'counterparty', 'payee', 'nome', 'merchant'],
  simbolo: ['symbol', 'isin']
};
export function leggiCSV(testo) {
  const righe = dividiCSV(testo);
  if (righe.length < 2) throw new Error('Il file CSV sembra vuoto.');
  if (eCSVTradeRepublic(righe[0].map(c => c.trim().toLowerCase()))) return leggiTradeRepublic(righe);
  if (eCSVPayPal(righe[0])) return leggiPayPal(righe, leggiImporto);
  let idxIntest = -1, mappa = null;
  for (let r = 0; r < Math.min(10, righe.length); r++) {
    const intest = righe[r].map(c => c.trim().toLowerCase().replace(/\s+/g, ' '));
    const m = {};
    for (const [campo, nomi] of Object.entries(COLONNE)) {
      let i = -1;
      for (const n of nomi) { const k = intest.indexOf(n); if (k >= 0 && !Object.values(m).includes(k)) { i = k; break; } } // prima il nome più atteso
      if (i < 0) i = intest.findIndex((c, k) => !Object.values(m).includes(k) && nomi.some(n => n.length > 3 && c.includes(n)));
      if (i >= 0 && !Object.values(m).includes(i)) m[campo] = i;
    }
    if (m.data != null && (m.importo != null || m.entrata != null || m.uscita != null)) { idxIntest = r; mappa = m; break; }
  }
  if (!mappa) throw new Error('Non trovo le colonne "data" e "importo" nel CSV.');
  const out = []; const scartate = [];
  for (const r of righe.slice(idxIntest + 1)) {
    const data = leggiData(r[mappa.data]);
    if (!data) continue;
    let importo = mappa.importo != null ? leggiImporto(r[mappa.importo]) : null;
    if (importo == null) {
      const e = mappa.entrata != null ? leggiImporto(r[mappa.entrata]) : null;
      const u = mappa.uscita != null ? leggiImporto(r[mappa.uscita]) : null;
      if (e) importo = Math.abs(e); else if (u) importo = -Math.abs(u);
    }
    if (importo == null) {
      // c'è una data ma l'importo non si legge: lo dico, non lo invento
      const grezzo = [mappa.importo, mappa.entrata, mappa.uscita].filter(k => k != null).map(k => String(r[k] || '').trim()).find(Boolean);
      if (grezzo) scartate.push({ data, descr: String(r[mappa.descr2 != null ? mappa.descr2 : mappa.descr] || '').trim() || 'Movimento', motivo: 'non riesco a leggere l\'importo «' + grezzo.slice(0, 20) + '»' });
      continue;
    }
    if (importo === 0) continue;
    const tipo = mappa.tipo != null ? String(r[mappa.tipo] || '').trim().replace(/_/g, ' ') : '';
    let descr = mappa.descr != null ? String(r[mappa.descr] || '').trim() : '';
    if (!descr && mappa.descr2 != null) descr = String(r[mappa.descr2] || '').trim();
    const sim = mappa.simbolo != null ? String(r[mappa.simbolo] || '').trim() : '';
    if (/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(sim) && !descr.includes(sim)) descr = (descr + ' ' + sim).trim();
    if (!descr) descr = tipo || 'Movimento';
    out.push({ data, importo, descr, tipo, saldo: mappa.saldo != null ? leggiImporto(r[mappa.saldo]) : null });
  }
  if (!out.length && !scartate.length) throw new Error('Nel CSV non ho trovato movimenti con data e importo.');
  const ultimo = out.length ? out[out.length - 1].saldo : null;
  out.info = { scartate, avvisi: [], verificato: false, saldoFinale: ultimo != null ? ultimo : null };
  return out;
}

// ---------- PDF ----------
let pdfjsPromessa = null;
async function caricaPdfjs() {
  if (!pdfjsPromessa) pdfjsPromessa = import('./vendor/pdf.min.mjs').then(p => {
    p.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', import.meta.url).href; return p;
  });
  return pdfjsPromessa;
}

export const MAX_PAGINE = 400;          // oltre questo il telefono rischia di non farcela: si chiede di dividere per anno
export const MAX_BYTE = 40 * 1024 * 1024;
export class ErroreLettura extends Error { constructor(msg, codice) { super(msg); this.name = 'ErroreLettura'; this.codice = codice; } }
export const COME_DIVIDERE = 'Da Trade Republic scarica un estratto per ogni anno (dal 1 gennaio al 31 dicembre) e caricali uno alla volta: Soldi li mette insieme da solo.';
const pausa = () => new Promise(r => setTimeout(r, 0)); // lascia respirare il telefono tra una pagina e l'altra

// Righe di testo del PDF: [{pagina, y, celle:[{s,x,x2}]}]
export async function righePDF(buffer, { progresso, annulla } = {}) {
  const pdfjs = await caricaPdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useWorkerFetch: false, stopAtErrors: false }).promise;
  const tutte = [];
  tutte.numPagine = doc.numPages;
  if (doc.numPages > MAX_PAGINE) {
    try { await doc.destroy(); } catch {}
    throw new ErroreLettura(`Questo estratto ha ${doc.numPages} pagine: è troppo lungo per essere letto su un telefono. ${COME_DIVIDERE}`, 'lungo');
  }
  for (let p = 1; p <= doc.numPages; p++) {
    if (annulla && annulla.annullato) { try { await doc.destroy(); } catch {} throw new ErroreLettura('Lettura interrotta: non ho salvato niente.', 'interrotto'); }
    if (progresso) progresso({ fase: 'lettura', pagina: p, di: doc.numPages });
    const pag = await doc.getPage(p);
    const tc = await pag.getTextContent();
    const pezzi = tc.items.filter(it => it.str && it.str.trim()).map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8 }));
    pezzi.sort((a, b) => b.y - a.y || a.x - b.x);
    const righe = [];
    for (const z of pezzi) {
      const r = righe.find(r => Math.abs(r.y - z.y) <= Math.max(2, z.h * 0.3));
      if (r) r.pezzi.push(z); else righe.push({ y: z.y, pezzi: [z] });
    }
    righe.sort((a, b) => b.y - a.y);
    for (const r of righe) {
      r.pezzi.sort((a, b) => a.x - b.x);
      const celle = [];
      for (const z of r.pezzi) {
        const c = celle[celle.length - 1];
        const spazio = c ? z.x - c.x2 : 99;
        const confineImporti = c && /€\s*$|^\s*[-−–—]?[\d.,]+\d[.,]\d{2}\s*$/.test(c.s) && /^\s*[-−–—+€\d]/.test(z.s) && RX_IMPORTO.test(c.s.trim());
        if (c && !confineImporti && spazio < Math.max(4, z.h * 0.6)) { c.s += (spazio > z.h * 0.12 && !c.s.endsWith(' ') && !z.s.startsWith(' ') ? ' ' : '') + z.s; c.x2 = Math.max(c.x2, z.x + z.w); }
        else celle.push({ s: z.s, x: z.x, x2: z.x + z.w });
      }
      for (const c of celle) c.s = c.s.replace(/\s+/g, ' ').trim();
      // due importi attaccati nella stessa cella ("29,90 €1.822,71 €"): si dividono in proporzione
      const divise = [];
      for (const c of celle) {
        const parti = c.s.match(/[-−–—+]?\s?€?\s?\d[\d.,']*[.,]\d{2}\s?€?/g);
        if (parti && parti.length >= 2 && parti.join('').replace(/\s/g, '') === c.s.replace(/\s/g, '')) {
          let x = c.x; const tot = c.s.length;
          for (const s of parti) { const w = (c.x2 - c.x) * s.length / tot; divise.push({ s: s.trim(), x, x2: x + w }); x += w; }
        } else divise.push(c);
      }
      tutte.push({ pagina: p, y: r.y, celle: divise.filter(c => c.s) });
    }
    try { pag.cleanup(); } catch {}
    await pausa();
  }
  try { await doc.destroy(); } catch {}
  return tutte;
}

const RX_H = {
  data: /^(data|date|datum)$/i,
  tipo: /^(tipo|type|typ)$/i,
  descr: /^(descrizione|description|beschreibung)$/i,
  entrata: /^(in entrata|money in|zahlungseingang|entrata|entrate|eingang)$/i,
  uscita: /^(in uscita|money out|zahlungsausgang|uscita|uscite|ausgang)$/i,
  saldo: /^(saldo|balance|kontostand)$/i
};
const RX_ENTRATA_USCITA = /^(in entrata|money in|zahlungseingang)\s+(in uscita|money out|zahlungsausgang)$/i;
function cercaIntestazione(riga, rigaDopo) {
  let celle = [...riga.celle];
  // "IN ENTRATA IN USCITA" scritto come un solo blocco: lo divido a metà
  celle = celle.flatMap(c => {
    const m = c.s.match(RX_ENTRATA_USCITA);
    if (!m) return [c];
    const mezzo = c.x + (c.x2 - c.x) * m[1].length / c.s.length;
    return [{ s: m[1], x: c.x, x2: mezzo }, { s: c.s.slice(m[1].length).trim(), x: mezzo, x2: c.x2 }];
  });
  if (rigaDopo && Math.abs(rigaDopo.y - riga.y) < 14) for (const c of rigaDopo.celle) {
    const vicina = celle.find(k => Math.abs(k.x - c.x) < 12 || (c.x >= k.x - 2 && c.x <= k.x2 + 2));
    if (vicina && !RX_H.data.test(c.s)) vicina.s2 = c.s; // es. "IN" / "ENTRATA"
  }
  const col = {};
  for (const c of celle) {
    const nomi = [c.s, c.s2 ? c.s + ' ' + c.s2 : null].filter(Boolean);
    for (const [k, rx] of Object.entries(RX_H)) if (col[k] == null && nomi.some(n => rx.test(n.trim()))) col[k] = { x: c.x, x2: Math.max(c.x2, c.x + 10), cx: (c.x + c.x2) / 2 };
  }
  if (col.data && col.saldo && (col.descr || col.tipo) && (col.entrata || col.uscita)) return col;
  return null;
}

// Fine della tabella dei movimenti (riepiloghi, note legali...) e riepilogo con saldo iniziale/finale.
const RX_FINE_TABELLA = /^(PANORAMICA DEL (SALDO|CONTO)|RIEPILOGO|NOTE SULL|FONDI DEL MERCATO|FONDI MONETARI|BALANCE OVERVIEW|CASH SUMMARY|BARMITTEL|HINWEISE|TRANSAKTIONS|INFORMAZIONI|NOTE LEGALI)/;
const RX_APERTURA = /saldo\s+(iniziale|di apertura|apertura)|opening balance|anfangssaldo|saldo precedente/i;
const RX_CHIUSURA = /saldo\s+(finale|di chiusura|chiusura)|closing balance|endsaldo|saldo attuale/i;
function leggiPanoramica(righe) {
  const aperture = [], chiusure = [];
  for (let i = 0; i < righe.length; i++) {
    const t = righe[i].celle.map(c => c.s).join(' ');
    if (!(RX_APERTURA.test(t) && RX_CHIUSURA.test(t))) continue;
    for (let j = i + 1; j < Math.min(righe.length, i + 8); j++) {
      if (righe[j].pagina !== righe[i].pagina) break;
      const v = righe[j].celle.filter(c => RX_IMPORTO.test(c.s)).map(c => leggiImporto(c.s)).filter(x => x != null);
      if (v.length >= 3) { aperture.push(v[0]); chiusure.push(v[v.length - 1]); }
    }
  }
  return { aperture, chiusure };
}

function periodoDelDocumento(righe) {
  for (const r of righe.slice(0, 60)) {
    const t = r.celle.map(c => c.s).join(' ');
    const m = t.match(/(\d{1,2})[ .]+([a-zä]{3,})\.?[ ]+(\d{4})\s*[-–]\s*(\d{1,2})[ .]+([a-zä]{3,})\.?[ ]+(\d{4})/i);
    if (m) return { anno: +m[6], inizio: leggiData(m[1] + ' ' + m[2] + ' ' + m[3]), fine: leggiData(m[4] + ' ' + m[5] + ' ' + m[6]) };
    const n = t.match(/(\d{1,2}[./]\d{1,2}[./]\d{4})\s*[-–]\s*(\d{1,2}[./]\d{1,2}[./]\d{4})/);
    if (n) { const f = leggiData(n[2]); return { anno: f ? +f.slice(0, 4) : null, inizio: leggiData(n[1]), fine: f }; }
  }
  for (const r of righe.slice(0, 60)) {
    const m = r.celle.map(c => c.s).join(' ').match(/\b(20\d{2})\b/);
    if (m) return { anno: +m[1], fine: null };
  }
  return { anno: new Date().getFullYear(), fine: null };
}
const menoUnAnno = iso => (+iso.slice(0, 4) - 1) + iso.slice(4);
const arr2 = n => Math.round(n * 100) / 100;
const virg = n => n.toFixed(2).replace('.', ',');

// Controllo dei conti: ogni movimento deve far tornare il saldo. Modifica 'righe' sul posto.
// Ogni riga può avere più "ipotesi" di lettura (r.cand: importo + saldo): si sceglie quella che fa tornare il saldo.
// Le righe che non tornano ricevono .dubbio = motivo (e non vengono aggiunte all'app).
const candidatiDi = r => (r.cand && r.cand.length ? r.cand : [{ importo: r.importo, saldo: r.saldo }]);
export function verificaConti(righe, panoramica = { aperture: [], chiusure: [] }) {
  const info = { avvisi: [], scartate: [], verificato: false, saldoFinale: null, saldoIniziale: null, controllate: 0, differenza: null, somma: null };
  const T = 0.015;
  for (const r of righe) { const c = candidatiDi(r)[0]; r.importo = c.importo; r.saldo = c.saldo; }
  // ordine del documento: se i saldi tornano meglio dall'ultima riga alla prima, il documento è scritto al contrario
  let avanti = 0, indietro = 0;
  for (let i = 1; i < righe.length; i++) {
    const a = righe[i - 1], b = righe[i];
    if (a.saldo == null || b.saldo == null) continue;
    if (b.importo != null && Math.abs(a.saldo + b.importo - b.saldo) < T) avanti++;
    if (a.importo != null && Math.abs(b.saldo + a.importo - a.saldo) < T) indietro++;
  }
  if (indietro > avanti) righe.reverse();
  let prev = null;
  let da = 0;
  const prima = righe[0];
  if (prima && prima.saldo != null && prima.importo != null) {
    const c = panoramica.aperture.find(x => Math.abs(x + prima.importo - prima.saldo) < T);
    if (c != null) { prev = c; info.saldoIniziale = c; }
  }
  // senza riepilogo: la prima riga non ha un "prima" con cui confrontarsi. La scelgo guardando se la seconda torna.
  if (prev == null && righe.length) {
    const r0 = righe[0], r1 = righe[1];
    let scelta = null;
    if (r1) for (const c0 of candidatiDi(r0)) {
      if (c0.saldo == null) continue;
      if (candidatiDi(r1).some(c1 => c1.saldo != null && c1.importo != null && Math.abs(Math.abs(arr2(c1.saldo - c0.saldo)) - Math.abs(c1.importo)) < T)) { scelta = c0; break; }
    }
    if (!scelta) scelta = candidatiDi(r0)[0];
    r0.importo = scelta.importo; r0.saldo = scelta.saldo; r0.dubbio = r0.dubbioLettura || null;
    if (r0.saldo != null) { prev = r0.saldo; if (r0.importo != null) info.saldoIniziale = arr2(r0.saldo - r0.importo); }
    else if (r0.importo == null && !r0.dubbio) r0.dubbio = 'non trovo l\'importo';
    if (r0.saldo != null && r0.importo == null && !r0.dubbio) r0.dubbio = 'è la prima riga: non posso ricavare l\'importo dai saldi';
    da = 1;
  }
  let controllate = 0, giuste = 0;
  for (let i = da; i < righe.length; i++) {
    const r = righe[i];
    r.dubbio = r.dubbioLettura || null;
    if (r.dubbioLettura) {
      // già in dubbio dalla lettura: se i saldi lo permettono ricavo comunque la cifra, ma resta da controllare
      const c = candidatiDi(r).find(x => x.saldo != null);
      if (c && prev != null) { r.saldo = c.saldo; r.importo = arr2(c.saldo - prev); controllate++; }
    } else if (prev != null) {
      const cs = candidatiDi(r);
      let scelto = null, importo = null;
      for (const c of cs) {
        if (c.saldo == null || c.importo == null) continue;
        const diff = arr2(c.saldo - prev);
        if (Math.abs(diff - c.importo) < T) { scelto = c; importo = c.importo; break; }
        if (Math.abs(diff + c.importo) < T) { scelto = c; importo = -c.importo; break; } // segno al contrario
      }
      controllate++;
      if (scelto) { r.importo = importo; r.saldo = scelto.saldo; giuste++; }
      else {
        const senzaImporto = cs.find(c => c.saldo != null && c.importo == null);
        if (senzaImporto) { // niente colonna sicura: l'importo si ricava dalla differenza dei saldi
          r.saldo = senzaImporto.saldo; const d = arr2(r.saldo - prev); r.importo = Math.abs(d) < T ? 0 : d; giuste++;
        } else {
          const c = cs.find(x => x.saldo != null && x.importo != null) || cs[0]; r.importo = c.importo; r.saldo = c.saldo;
          if (c.saldo == null && c.importo != null) r.dubbio = 'non trovo il saldo di questa riga, quindi non posso controllarla';
          else if (c.importo == null) r.dubbio = 'non trovo l\'importo';
          else {
            const diff = arr2(c.saldo - prev), e = arr2(diff - c.importo);
            r.dubbio = `l'importo letto (${virg(c.importo)}) non torna con il saldo, che cambia di ${virg(diff)}: ci sono ${virg(Math.abs(e))} € che non so spiegare (forse manca un movimento o una cifra è letta male)`;
          }
        }
      }
    } else if (r.importo == null) {
      r.dubbio = 'non trovo l\'importo';
    }
    if (r.saldo != null) prev = r.saldo; else if (prev != null && r.importo != null) prev = arr2(prev + r.importo);
  }
  const ultimo = [...righe].reverse().find(r => r.saldo != null);
  info.saldoFinale = ultimo ? ultimo.saldo : null;
  if (panoramica.chiusure.length && info.saldoFinale != null) {
    if (panoramica.chiusure.some(x => Math.abs(x - info.saldoFinale) < T)) info.chiusuraTorna = true;
    else info.saldoFinaleDiverso = true;
  }
  if (panoramica.aperture.length && info.saldoIniziale == null && righe.length) info.saldoInizialeDiverso = true;
  // quadratura: saldo iniziale + tutti i movimenti sicuri deve dare il saldo finale
  const sicure = righe.filter(r => !r.dubbio && r.importo != null);
  info.somma = arr2(sicure.reduce((s, r) => s + r.importo, 0));
  if (info.saldoIniziale != null && info.saldoFinale != null) info.differenza = arr2(info.saldoFinale - info.saldoIniziale - info.somma);
  info.controllate = controllate;
  info.verificato = controllate > 0 && giuste === controllate && righe.every(r => !r.dubbio) && !info.avvisi.length && !info.saldoFinaleDiverso && !info.saldoInizialeDiverso && (info.differenza == null || Math.abs(info.differenza) < T);
  return info;
}

// ---- lettura delle righe della tabella ----
const RX_PIEDE = /^(trade republic bank|pagina\s+\d|page\s+\d|seite\s+\d|\d+\s*(\/|di|of|von)\s*\d+$|brunnenstra)/i;
const RX_RIPORTO = /^(saldo\s+(riportato|precedente|iniziale|finale|di apertura|di chiusura|attuale|a riporto)|riporto|totale|subtotale|total\b|brought forward|carried forward|übertrag|zwischensumme)/i;
const eMese = s => !!(MESI[s.toLowerCase().replace('.', '').slice(0, 3)] || MESI[s.toLowerCase().replace('.', '').slice(0, 4)]);
const pezzoData = s => RX_INIZIO_DATA.test(s) || /^\d{4}$/.test(s) || (/^[a-zä]{3,9}\.?(\s+\d{4})?$/i.test(s) && eMese(s.split(/[\s.]/)[0]));

// Tutte le ipotesi ragionevoli su "quale cifra è l'importo e quale è il saldo" in una riga.
function ipotesi(celle, col, amountCols) {
  const cs = celle.map(c => ({ c, v: leggiImporto(c.s) })).filter(x => x.v != null).sort((a, b) => (a.c.x + a.c.x2) - (b.c.x + b.c.x2));
  const vicina = (c, ammesse) => {
    const cx = (c.x + c.x2) / 2; let best = null, d = 1e9;
    for (const k of ammesse) {
      const dd = Math.min(Math.abs(cx - col[k].cx), Math.abs(c.x2 - col[k].x2), Math.abs(c.x - col[k].x));
      if (dd < d) { d = dd; best = k; }
    }
    return best;
  };
  const segno = x => { // + se è nella colonna delle entrate, - se in quella delle uscite
    const amm = ['entrata', 'uscita'].filter(k => col[k]);
    if (!amm.length) return 1;
    return vicina(x.c, amm) === 'uscita' ? -1 : 1;
  };
  const out = []; const aggiungi = (importo, saldo) => { if (!out.some(o => o.importo === importo && o.saldo === saldo)) out.push({ importo, saldo }); };
  // 1) secondo le colonne dell'intestazione
  let entrata = null, uscita = null, saldo = null;
  for (const x of cs) {
    const k = vicina(x.c, amountCols);
    if (k === 'entrata' && entrata == null) entrata = Math.abs(x.v);
    else if (k === 'uscita' && uscita == null) uscita = Math.abs(x.v);
    else if (k === 'saldo' && saldo == null) saldo = x.v;
  }
  // entrata e uscita insieme nella stessa riga non può essere: una delle due cifre è stata messa nella colonna sbagliata.
  // In quel caso questa ipotesi non vale e decide l'ordine nella riga (sotto), controllato con i saldi.
  if (!(entrata != null && uscita != null)) aggiungi(entrata != null ? entrata : uscita != null ? -uscita : null, saldo);
  // 2) secondo l'ordine nella riga: l'ultima cifra è il saldo, quella prima è l'importo
  if (cs.length >= 2) {
    const sal = cs[cs.length - 1];
    for (let j = cs.length - 2; j >= 0; j--) aggiungi(Math.abs(cs[j].v) * segno(cs[j]), sal.v);
  }
  // 3) colonne scambiate: il saldo viene prima dell'importo
  if (cs.length === 2) aggiungi(Math.abs(cs[1].v) * segno(cs[1]), cs[0].v);
  return { cand: out, doppio: false };
}

export async function leggiPDF(buffer, opz = {}) {
  const righe = await righePDF(buffer, opz);
  if (!righe.length) throw new Error('Il PDF non contiene testo leggibile (forse è una foto o una scansione).');
  const inizioTesto = righe.slice(0, 60).map(r => r.celle.map(c => c.s).join(' ')).join(' ');
  if (/paypal/i.test(inizioTesto) && !/trade\s*republic/i.test(righe.map(r => r.celle.map(c => c.s).join(' ')).join(' '))) throw new ErroreLettura('è il PDF di PayPal, che non so leggere: da PayPal scarica lo stesso periodo in formato CSV.', 'paypal');
  const { anno: annoDoc, inizio: inizioDoc, fine: fineDoc } = periodoDelDocumento(righe);
  const panoramica = leggiPanoramica(righe);
  let col = null, inTabella = false, corrente = null, ultimaY = null, ultimaPag = null;
  const grezzi = [];
  const pagineConRighe = new Set();
  let intestazioni = 0;
  const chiudi = () => { if (corrente) grezzi.push(corrente); corrente = null; };
  const haImporti = c => c && c.importi.length > 0;

  for (let i = 0; i < righe.length; i++) {
    const r = righe[i];
    const h = cercaIntestazione(r, righe[i + 1] && righe[i + 1].pagina === r.pagina ? righe[i + 1] : null);
    if (h) {
      // intestazione ripetuta a ogni pagina: non è un movimento. Una riga rimasta a metà tra due pagine resta aperta.
      if (haImporti(corrente) || (corrente && r.pagina === ultimaPag)) chiudi();
      col = h; inTabella = true; ultimaY = null; ultimaPag = r.pagina; intestazioni++;
      if (righe[i + 1] && righe[i + 1].pagina === r.pagina && Math.abs(righe[i + 1].y - r.y) < 14 && righe[i + 1].celle.every(c => !RX_INIZIO_DATA.test(c.s))) i++;
      continue;
    }
    if (!inTabella) continue;
    if (r.pagina !== ultimaPag) { if (haImporti(corrente)) chiudi(); ultimaPag = r.pagina; ultimaY = null; }
    const prima = r.celle[0];
    const limiteData = col.tipo ? col.tipo.x - 2 : col.descr.x - 2;
    if (prima && prima.x < limiteData + 2 && RX_FINE_TABELLA.test(prima.s.toUpperCase())) { chiudi(); inTabella = false; continue; }
    // piè di pagina e totali/riporti ripetuti: non sono movimenti e non vanno attaccati al movimento sopra
    if (prima && prima.x < limiteData + 2 && RX_PIEDE.test(prima.s.trim())) { if (haImporti(corrente)) chiudi(); ultimaY = null; continue; }
    // una nuova operazione inizia con la data nella prima colonna (anche "01" da solo, con mese e anno sulle righe sotto)
    const inizia = prima && prima.x < limiteData && RX_INIZIO_DATA.test(prima.s);
    if (!inizia && prima && RX_RIPORTO.test(prima.s.trim()) && r.celle.some(c => RX_IMPORTO.test(c.s))) { if (haImporti(corrente)) chiudi(); ultimaY = null; continue; }
    if (inizia) {
      chiudi();
      corrente = { date: [], tipo: [], descr: [], importi: [], pagina: r.pagina };
      pagineConRighe.add(r.pagina);
    } else if (!corrente) {
      continue;
    } else if (ultimaY != null && ultimaY - r.y > 22) {
      // riga troppo lontana: fine della tabella (es. piè di pagina o nuova sezione)
      chiudi(); if (prima && prima.x < limiteData && !/^\d{4}$/.test(prima.s)) inTabella = false; continue;
    }
    if (!corrente) continue;
    ultimaY = r.y;
    for (const c of r.celle) {
      if (/^(€|EUR)$/.test(c.s)) continue;
      if (RX_IMPORTO.test(c.s) && c.x > (col.descr ? col.descr.x + 20 : limiteData)) { corrente.importi.push(c); continue; }
      if (c.x < limiteData) { if (pezzoData(c.s)) corrente.date.push(c.s); }
      else if (col.tipo && col.descr && c.x < col.descr.x - 2) corrente.tipo.push(c.s);
      else if (col.tipo && !col.descr) corrente.tipo.push(c.s);
      else corrente.descr.push(c.s);
    }
  }
  chiudi();
  if (!col) return leggiPDFsenzaColonne(righe, annoDoc, fineDoc, panoramica);
  if (opz.progresso) opz.progresso({ fase: 'controllo', righe: grezzi.length });

  const amountCols = ['entrata', 'uscita', 'saldo'].filter(k => col[k]);
  const out = []; const scartate = [];
  for (const g of grezzi) {
    const testoData = g.date.join(' ');
    let data = leggiData(testoData, annoDoc);
    const descrTesto = g.descr.join(' ').replace(/\s+/g, ' ').trim() || g.tipo.join(' ');
    if (!data) { scartate.push({ data: null, descr: descrTesto || '(riga senza descrizione)', motivo: 'non riesco a leggere la data' + (testoData ? ' «' + testoData.slice(0, 20) + '»' : ''), pagina: g.pagina }); continue; }
    if (fineDoc && !/\d{4}/.test(testoData) && data > fineDoc) data = menoUnAnno(data); // "dic" senza anno in un estratto dic–gen
    const ip = ipotesi(g.importi, col, amountCols);
    const x = { data, importo: null, tipo: g.tipo.join(' ').trim(), descr: descrTesto, saldo: null, cand: ip.cand, pagina: g.pagina };
    if (!ip.cand.length) x.cand = [{ importo: null, saldo: null }];
    out.push(x);
  }
  if (!out.length && !scartate.length) throw new Error('Ho trovato la tabella ma nessun movimento: il formato di questo PDF è diverso da quello che conosco.');
  const info = verificaConti(out, panoramica);
  info.scartate.push(...scartate);
  info.pagine = righe.numPagine || null;
  info.periodo = { da: inizioDoc || null, a: fineDoc || null };
  info.righeTabella = grezzi.length;
  // pagine in mezzo al documento senza nessun movimento: potrebbero essere state saltate
  info.pagineSenzaMovimenti = [];
  if (info.pagine) {
    const prime = Math.min(...pagineConRighe), ultime = Math.max(...pagineConRighe);
    for (let p = prime; p <= ultime; p++) if (!pagineConRighe.has(p)) info.pagineSenzaMovimenti.push(p);
  }
  if (info.pagine > 150) info.avvisi.push(`È un estratto molto lungo (${info.pagine} pagine). Per le prossime volte è più comodo e più veloce caricare un anno per volta.`);
  const finali = out.filter(x => x.importo !== 0).map(({ cand, ...resto }) => resto);
  finali.info = info;
  return finali;
}

// Riserva (formato che non conosco): righe che iniziano con una data e finiscono con importi (ultimo = saldo).
// L'importo si ricava dalla differenza dei saldi; se manca il saldo la riga resta in dubbio.
function leggiPDFsenzaColonne(righe, annoDoc, fineDoc, panoramica) {
  const out = [];
  for (let i = 0; i < righe.length; i++) {
    const celle = righe[i].celle; if (!celle.length) continue;
    const testo = celle.map(c => c.s).join(' ');
    const m = testo.match(/^(\d{1,2}[./]\d{1,2}[./]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}\.?\s+[a-zä]{3,}\.?(\s+\d{4})?)\s+(.*)$/i);
    if (!m) continue;
    let data = leggiData(m[1], annoDoc); if (!data) continue;
    if (fineDoc && !/\d{4}/.test(m[1]) && data > fineDoc) data = menoUnAnno(data);
    const importi = celle.filter(c => RX_IMPORTO.test(c.s)).map(c => leggiImporto(c.s)).filter(v => v != null);
    if (!importi.length) continue;
    const descr = celle.filter(c => !RX_IMPORTO.test(c.s)).map(c => c.s).join(' ').replace(m[1], '').trim();
    out.push({ data, importo: null, tipo: '', descr: descr || m[3] || '', saldo: importi.length >= 2 ? importi[importi.length - 1] : null, dubbioLettura: importi.length >= 2 ? null : 'questa riga non ha il saldo: non posso controllarla' });
  }
  if (!out.length) throw new Error('Non riesco a leggere i movimenti di questo PDF. Prova con il file CSV (esportazione delle transazioni).');
  const info = verificaConti(out, panoramica);
  info.avvisi.push('Questo PDF ha un formato che non conosco bene: ho letto i movimenti dalla differenza dei saldi.');
  info.verificato = false;
  const finali = out.filter(x => x.importo !== 0);
  finali.info = info;
  return finali;
}

// ---------- ingresso unico ----------
// opz.progresso({fase:'lettura', pagina, di}) per la barra di avanzamento; opz.annulla = {annullato:true} per interrompere.
export async function leggiFile(file, opz = {}) {
  const nome = file.name || 'file';
  const pdf = /\.pdf$/i.test(nome) || file.type === 'application/pdf';
  if (file.size > MAX_BYTE) throw new ErroreLettura(`Il file pesa ${Math.round(file.size / 1048576)} MB: è troppo grande per essere letto su un telefono. ${COME_DIVIDERE}`, 'lungo');
  const grezzi = pdf ? await leggiPDF(await file.arrayBuffer(), opz) : leggiCSV(await file.text());
  // identificatore stabile: stessi dati -> stesso id (così due estratti che si sovrappongono non duplicano)
  const visti = new Map();
  const out = grezzi.map((g, i) => {
    const base = [g.data, g.importo == null ? '?' : g.importo.toFixed(2), (g.descr || '').toLowerCase().replace(/\s+/g, ' '), g.saldo == null ? '' : g.saldo.toFixed(2)].join('|');
    const n = (visti.get(base) || 0) + 1; visti.set(base, n);
    const { dubbioLettura, idTR, idPP, ...resto } = g;
    if (!resto.dubbio && resto.importo != null && Math.abs(resto.importo) > SOGLIA_IMPORTO) resto.dubbio = `importo troppo grande (${virg(Math.abs(resto.importo))} €): da controllare, non lo sommo`;
    return { ...resto, id: idPP ? 'pp-' + idPP : idTR ? 'tr-' + idTR : hash(base + '#' + n), ord: i, fonte: idPP ? 'paypal' : pdf ? 'pdf' : 'csv' };
  });
  out.info = grezzi.info || { scartate: [], avvisi: [], verificato: false, saldoFinale: null };
  return out;
}
function hash(s) { let h1 = 0x811c9dc5, h2 = 0; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 + c, 31) | 0; } return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36); }
