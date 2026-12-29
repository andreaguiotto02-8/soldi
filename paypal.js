// PayPal: lettura del file CSV «Attività» e abbinamento con Trade Republic. Tutto sul telefono.
// La stessa spesa compare due volte (su PayPal e, come «PAYPAL *…», sul conto che l'ha pagata): si conta UNA volta sola,
// nella riga PayPal, che ha il nome vero del negozio e il giorno vero. La riga di Trade Republic resta, ma come «Trasferimento».
// Email, indirizzi, telefoni e messaggi del file NON vengono tenuti.
'use strict';
import { chiaveFissa } from './fisse.js';

const NOMI = {
  data: ['data', 'date'], ora: ['orario', 'ora', 'time'], fuso: ['fuso orario', 'time zone', 'timezone'], nome: ['nome', 'name'],
  tipo: ['tipo', 'type', 'descrizione', 'description'], stato: ['stato', 'status'], valuta: ['valuta', 'currency'],
  lordo: ['lordo', 'gross'], netto: ['netto', 'net'], id: ['codice transazione', 'transaction id'],
  rif: ['codice transazione di riferimento', 'reference txn id'], oggetto: ['titolo oggetto', 'item title'], impatto: ['impatto sul saldo', 'balance impact']
};
const colonne = intest => {
  const c = intest.map(x => String(x).replace(/^\uFEFF/, '').trim().toLowerCase().replace(/\s+/g, ' ')), m = {};
  for (const [k, nomi] of Object.entries(NOMI)) { const i = c.findIndex(x => nomi.includes(x)); if (i >= 0) m[k] = i; }
  return m;
};
export const eCSVPayPal = intest => { const m = colonne(intest); return ['data', 'tipo', 'valuta', 'lordo', 'netto', 'id'].every(k => m[k] != null); };

const RX_RICARICA = /bonifico bancario sul conto paypal|(versamento|deposito|ricarica).*(carta|conto|paypal)|bank deposit|card deposit|deposit to pp/i;
const RX_CONVERSIONE = /conversione di valuta|currency conversion/i;
const RX_USCITA_CONTO = /trasferimento avviato|prelievo|withdraw|trasferimento (sul|al) (conto|tuo conto)|transfer to bank/i;
const RX_NON_VERA = /blocco|autorizzazione|authori[sz]ation|\bhold\b|promemoria|\bmemo\b/i;
const RX_RIMBORSO = /rimborso|refund|storno|reversal|annullamento/i;
const RX_PERSONA = /cellulare|invi(o|a) (di )?denaro|send money|mobile payment|tra privati|amici/i;
const cent = n => Math.round(n * 100);
const due = n => String(n).padStart(2, '0');

function dataDi(s, ora, fuso, americana) {
  let m = String(s || '').trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/), a, me, g;
  if (m) { a = +m[3]; me = +(americana ? m[1] : m[2]); g = +(americana ? m[2] : m[1]); }
  else if ((m = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/))) { a = +m[1]; me = +m[2]; g = +m[3]; }
  else return null;
  const t = String(ora || '').match(/^(\d{1,2}):(\d{2})/);
  const d = new Date(Date.UTC(a, me - 1, g, t ? +t[1] : 12, t ? +t[2] : 0));
  if (d.getUTCMonth() !== me - 1 || d.getUTCDate() !== g) return null;
  if (t && /^(PST|PDT)$|Los_Angeles/i.test(String(fuso || '').trim())) d.setUTCHours(d.getUTCHours() + 9); // a volte PayPal scrive l'ora della California
  return d.getUTCFullYear() + '-' + due(d.getUTCMonth() + 1) + '-' + due(d.getUTCDate());
}

// righe = tabella già divisa in celle (la prima è l'intestazione); importoDi = lettore delle cifre
export function leggiPayPal(righe, importoDi) {
  const col = colonne(righe[0]);
  const prendi = (r, k) => col[k] == null ? '' : String(r[col[k]] ?? '').trim();
  const corpo = righe.slice(1).filter(r => prendi(r, 'data'));
  const americana = corpo.some(r => { const m = prendi(r, 'data').match(/^(\d{1,2})[/.-](\d{1,2})[/.-]\d{4}$/); return m && +m[2] > 12; });
  const R = [], scartate = [], avvisi = [], visti = new Set();
  let ripetute = 0, tecniche = 0;
  corpo.forEach(r => {
    const x = { tipo: prendi(r, 'tipo'), nome: prendi(r, 'nome'), stato: prendi(r, 'stato'), valuta: prendi(r, 'valuta').toUpperCase(), id: prendi(r, 'id'), rif: prendi(r, 'rif'), oggetto: prendi(r, 'oggetto'), impatto: prendi(r, 'impatto'),
      data: dataDi(prendi(r, 'data'), prendi(r, 'ora'), prendi(r, 'fuso'), americana), quando: prendi(r, 'data') + ' ' + prendi(r, 'ora'), importo: importoDi(prendi(r, 'netto')) };
    if (x.importo == null) x.importo = importoDi(prendi(r, 'lordo'));
    if (x.importo === 0) { tecniche++; return; }
    if (!x.data || x.importo == null || !x.id) { scartate.push({ data: x.data, descr: x.nome || x.tipo || 'Riga PayPal', motivo: !x.data ? 'non riesco a leggere la data' : x.importo == null ? 'non riesco a leggere l\'importo' : 'manca il codice dell\'operazione' }); return; }
    if (visti.has(x.id)) { ripetute++; return; }
    visti.add(x.id); R.push(x);
  });
  const perId = new Map(R.map(x => [x.id, x]));
  const saltata = x => RX_NON_VERA.test(x.tipo) || RX_NON_VERA.test(x.impatto) || /negat|annullat|rifiutat|scadut|rimoss|denied|cancel|expired|voided|failed|non riuscit/i.test(x.stato);
  for (const x of R) {
    if (RX_CONVERSIONE.test(x.tipo)) x.che = 'conversione';
    else if (saltata(x)) x.che = 'niente';
    else if (RX_RIMBORSO.test(x.tipo)) x.che = 'vera'; // prima delle ricariche: anche un rimborso ha il codice del pagamento
    else if (x.importo > 0 && (RX_RICARICA.test(x.tipo) || (!x.nome && perId.has(x.rif) && perId.get(x.rif).importo < 0))) x.che = 'ricarica';
    else if (RX_USCITA_CONTO.test(x.tipo) || (!x.nome && x.importo < 0 && RX_RICARICA.test(x.tipo))) x.che = 'uscita';
    else x.che = 'vera';
  }
  const legate = (x, che) => R.filter(y => y.che === che && y !== x && (y.rif === x.id || (x.rif && y.rif === x.rif)));
  const out = [];
  for (const x of R) {
    if (x.che !== 'vera') { tecniche++; continue; }
    let importo = x.importo, estera = null;
    if (x.valuta && x.valuta !== 'EUR') {
      let conv = legate(x, 'conversione').filter(y => y.valuta === 'EUR' && Math.sign(y.importo) === Math.sign(x.importo));
      if (!conv.length) conv = R.filter(y => y.che === 'conversione' && y.valuta === 'EUR' && y.quando === x.quando && Math.sign(y.importo) === Math.sign(x.importo));
      estera = Math.abs(x.importo).toFixed(2).replace('.', ',') + ' ' + x.valuta;
      if (conv.length !== 1) { scartate.push({ data: x.data, descr: x.nome || x.tipo, motivo: `è in ${x.valuta} e nel file non trovo quanto fa in euro` }); continue; }
      importo = conv[0].importo;
    }
    const nome = x.nome || x.oggetto || x.tipo || 'Pagamento PayPal';
    const m = { data: x.data, importo, genere: 'paypal', descr: nome.replace(/\s+/g, ' ').slice(0, 80), tipo: 'PayPal' + (estera ? ' · ' + estera : ''), saldo: null, idPP: x.id };
    if (RX_RIMBORSO.test(x.tipo)) m.rimborso = true;
    else if (RX_PERSONA.test(x.tipo)) m.persona = true;
    // quanto è stato preso dal conto o dalla carta per questa spesa (il resto era già su PayPal)
    const ric = legate(x, 'ricarica').filter(y => y.valuta === 'EUR');
    if (importo < 0 && ric.length) m.preso = Math.min(Math.abs(importo), ric.reduce((s, y) => s + cent(y.importo), 0) / 100);
    out.push(m);
  }
  if (!out.length && !scartate.length) throw new Error('Nel file di PayPal non ho trovato spese o entrate.');
  out.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  if (ripetute) avvisi.push(`${ripetute === 1 ? '1 riga di PayPal era scritta' : ripetute + ' righe di PayPal erano scritte'} due volte: contate una volta sola.`);
  const date = out.map(m => m.data);
  out.info = { paypal: true, scartate, avvisi, verificato: false, saldoFinale: null, nRighe: corpo.length, tecniche, ripetute, ultimaData: date[date.length - 1] || null, periodo: { da: date[0] || null, a: date[date.length - 1] || null } };
  return out;
}

// ---------- la stessa spesa su PayPal e su Trade Republic ----------
const giorni = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const passaDaPayPal = m => /\bpaypal\b|^pp\s?\*/i.test((m.descr || '') + ' ' + (m.chi || '')) || /^pp\s?\*/i.test(m.descr || '');
const PRIMA = -1, DOPO = 7; // Trade Republic può segnarla fino a 7 giorni dopo PayPal
const cifraPP = m => cent(m.preso != null ? m.preso : Math.abs(m.importo));

// Ritorna { coppie: Map(idPayPal -> movimento di Trade Republic), dubbi: [{ pp, tr, uguale }] }. Non cambia i movimenti.
// risposte = { idPayPal: { tr: id, si: true|false } } (quelle di Otto). Il risultato non dipende dall'ordine in cui si caricano i file.
export function abbinaPayPal(movs, risposte = {}) {
  const pp = movs.filter(m => m.fonte === 'paypal').sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.id < b.id ? -1 : 1);
  const coppie = new Map(), dubbi = [];
  if (!pp.length) return { coppie, dubbi };
  const tr = movs.filter(m => (m.fonte === 'csv' || m.fonte === 'pdf') && !['acquisto', 'vendita', 'regalo', 'saveback', 'prelievo', 'interessi', 'dividendo'].includes(m.genere));
  const perId = new Map(tr.map(m => [m.id, m])), presi = new Set(), no = (p, t) => { const r = risposte[p.id]; return !!r && !r.si && r.tr === t.id; };
  for (const p of pp) { const r = risposte[p.id]; if (r && r.si && perId.has(r.tr) && !presi.has(r.tr)) { coppie.set(p.id, perId.get(r.tr)); presi.add(r.tr); } }
  const perCifra = new Map();
  for (const t of tr) { const k = cent(t.importo); if (!perCifra.has(k)) perCifra.set(k, []); perCifra.get(k).push(t); }
  const stessoNome = (p, t) => { const a = chiaveFissa(p.descr), b = chiaveFissa(t.descr); return a !== '?' && a.length >= 3 && (a === b || (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b))); };
  const candidati = (p, vale, dopo) => (perCifra.get(Math.sign(p.importo) * cifraPP(p)) || [])
    .filter(t => { const g = giorni(p.data, t.data); return g >= PRIMA && g <= dopo && vale(t) && !no(p, t); })
    .sort((a, b) => (stessoNome(p, b) - stessoNome(p, a)) || Math.abs(giorni(p.data, a.data)) - Math.abs(giorni(p.data, b.data)) || (a.id < b.id ? -1 : 1));
  // 1) sicure: su Trade Republic c'è scritto PayPal, stessa cifra, giorni vicini. Si cerca il massimo numero di coppie.
  const di = new Map(); // id Trade Republic -> movimento PayPal
  const prova = (p, visti) => {
    for (const t of candidati(p, passaDaPayPal, DOPO)) {
      if (presi.has(t.id) || visti.has(t.id)) continue;
      visti.add(t.id);
      if (!di.has(t.id) || prova(di.get(t.id), visti)) { di.set(t.id, p); return true; }
    }
    return false;
  };
  const liberi = pp.filter(p => !coppie.has(p.id));
  for (const p of [...liberi.filter(p => p.preso != null), ...liberi.filter(p => p.preso == null)]) prova(p, new Set());
  for (const [id, p] of di) { coppie.set(p.id, perId.get(id)); presi.add(id); }
  // 2) dubbie: stessa cifra e giorni vicini, ma su Trade Republic non c'è scritto PayPal. Decide Otto; intanto vale il nome.
  for (const p of pp) {
    if (coppie.has(p.id)) continue;
    const l = candidati(p, t => !presi.has(t.id) && (!t.genere || t.genere === 'carta' || t.genere === 'altro' || t.genere === 'bonifico-out') && !passaDaPayPal(t), 4);
    const t = l.find(t => stessoNome(p, t)) || (p.preso != null ? l[0] : null);
    if (!t) continue;
    const uguale = stessoNome(p, t);
    dubbi.push({ pp: p, tr: t, uguale }); presi.add(t.id);
    if (uguale) coppie.set(p.id, t); // stesso nome, stessa cifra, stessi giorni: fino alla risposta la conto una volta sola
  }
  return { coppie, dubbi };
}
