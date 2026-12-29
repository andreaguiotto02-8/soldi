// Lettura del file CSV «Esportazione operazioni» di Trade Republic. Cifre già separate in colonne: niente da indovinare.
// IBAN, causali di pagamento e valute originali NON vengono tenuti.
'use strict';

const OBBLIGATORIE = ['datetime', 'date', 'category', 'type', 'name', 'amount', 'fee', 'tax', 'currency', 'description', 'transaction_id', 'mcc_code'];
export const eCSVTradeRepublic = intest => OBBLIGATORIE.every(c => intest.includes(c));

// Numero come lo scrive Trade Republic: punto decimale, niente migliaia. Vuoto = 0; qualsiasi altra cosa = illeggibile (null).
function numero(s) {
  const t = String(s ?? '').trim();
  if (!t) return 0;
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}
const cent = n => Math.round(n * 100);

// Nome del negozio sempre uguale: via il «null» in coda, i puntini di troncamento e gli spazi doppi.
export function pulisciNome(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim()
    .replace(/(\s*null)+$/i, '').replace(/…|\.{2,}/g, ' ')
    .replace(/\s+/g, ' ').replace(/[\s,;:\-–]+$/, '').trim();
}
const RX_IBAN = /\(?\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b\)?/g;
const senzaIban = s => String(s ?? '').replace(RX_IBAN, ' ').replace(/\s+/g, ' ').trim();
// "Incoming transfer from NOME (IBAN)" / "Outgoing transfer for NOME"
function controparte(nomeColonna, descr) {
  const c = pulisciNome(senzaIban(nomeColonna));
  if (c) return c;
  const m = senzaIban(descr).match(/\b(?:from|for|to|da|a|von|an)\s+(.+)$/i);
  return m ? pulisciNome(m[1]) : '';
}

const TIPI = {
  CARD_TRANSACTION: 'carta', CARD_TRANSACTION_INTERNATIONAL: 'carta',
  INTEREST_PAYMENT: 'interessi', DIVIDEND: 'dividendo', DISTRIBUTION: 'dividendo',
  TAX_OPTIMIZATION: 'tassa', STAMP_DUTY: 'tassa',
  CARD_ORDERING_FEE: 'costo-carta', BENEFITS_SAVEBACK: 'saveback',
  BUY: 'acquisto', SELL: 'vendita',
  TRANSFER_INSTANT_INBOUND: 'bonifico-in', TRANSFER_INBOUND: 'bonifico-in', CUSTOMER_INBOUND: 'bonifico-in',
  TRANSFER_INSTANT_OUTBOUND: 'bonifico-out', TRANSFER_OUTBOUND: 'bonifico-out', CUSTOMER_OUTBOUND_REQUEST: 'bonifico-out'
};
// Tipi di operazione che non conosco per nome: li riconosco dalle parole (SAVINGS_PLAN_EXECUTION, TRADE_BUY, STOCKPERK...).
const RX_REGALO = /STOCK_?PERK|GIFT|REFERRAL|INVIT|PROMO|REWARD|WELCOME|PRESENT|REGAL/i;
const RX_COMPRA = /BUY|PURCHASE|SAVINGS?_?PLAN|SPARPLAN|ROUND_?UP|ACCUMUL|KAUF|EXECUT/i;
const RX_VENDI = /SELL|SALE\b|VERKAUF|REDEMPTION|VENDIT/i;
const CLASSI_TITOLO = /^(FUND|ETF|STOCK|EQUITY|SHARE|BOND|CRYPTO|DERIVATIVE|ETC|ETN|SECURITY)/i;
const RX_ISIN_CSV = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
// Sembra un titolo? (categoria TRADING, classe di attivo, quote o codice ISIN)
function sembraTitolo(r) {
  return /TRADING|SECURITIES|INVEST/i.test(r.category) || CLASSI_TITOLO.test(r.asset_class) || RX_ISIN_CSV.test(r.symbol) || Math.abs(numero(r.shares) || 0) > 0;
}
// Ritorna il genere della riga, oppure null se è un titolo che non so classificare (finisce in «Righe non capite»).
function genereRiga(tipoTR, r, importo) {
  if (/MIGRATION/i.test(tipoTR) || /MIGRATION/i.test(r.category)) return 'altro';
  if (TIPI[tipoTR]) {
    // un BUY / SELL con scritto che è un regalo o un bonus non è un acquisto scelto da chi legge
    if ((tipoTR === 'BUY' || tipoTR === 'SELL') && (RX_REGALO.test(r.description) || RX_REGALO.test(r.category) || RX_REGALO.test(r.name))) return 'regalo';
    return TIPI[tipoTR];
  }
  if (RX_REGALO.test(tipoTR)) return 'regalo';
  if (/STAMP.?DUTY/i.test(r.description)) return 'tassa';
  const titolo = sembraTitolo(r);
  if (RX_VENDI.test(tipoTR) && !RX_COMPRA.test(tipoTR.replace(RX_VENDI, ''))) return 'vendita';
  if (RX_COMPRA.test(tipoTR)) return 'acquisto';
  if (/^TRADE/.test(tipoTR) || /^(ORDER|TRADING)/.test(tipoTR)) return importo > 0 ? 'vendita' : 'acquisto';
  if (titolo) {
    if (RX_REGALO.test(r.description)) return 'regalo';
    // soldi che escono per un titolo con delle quote: lo leggo come acquisto (e lo dico); il resto resta in «Righe non capite»
    if (importo < 0 && Math.abs(numero(r.shares) || 0) > 0) return 'acquisto';
    return null;
  }
  return 'altro';
}
export const NOMI_GENERE = {
  regalo: 'Regali e bonus (azioni regalate)', carta:'Pagamenti con carta', prelievo: 'Prelievi di contanti', interessi: 'Interessi', dividendo: 'Dividendi', tassa: 'Tasse',
  'costo-carta': 'Costo della carta', saveback: 'Bonus investito (saveback)', acquisto: 'Acquisti di titoli', vendita: 'Vendite di titoli',
  'bonifico-in': 'Bonifici ricevuti', 'bonifico-out': 'Bonifici inviati', altro: 'Tipi che non conosco'
};

function dataValida(s) {
  const m = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? m[0] : null;
}

// righe = tabella già divisa in celle (la prima è l'intestazione).
export function leggiTradeRepublic(righe) {
  const intest = righe[0].map(c => c.trim().toLowerCase());
  const out = [], scartate = [], avvisi = [], visti = new Map(), tipiIgnoti = new Set(), nonCapite = [];
  let ultimaData = null, x_valoreRegalo = 0, tecniche = 0, ripetute = 0, nRighe = 0;
  for (const celle of righe.slice(1)) {
    nRighe++;
    const r = Object.fromEntries(intest.map((k, i) => [k, String(celle[i] ?? '').trim()]));
    const tipoTR = r.type.toUpperCase().replace(/[\s-]+/g, '_');
    const nomeRiga = pulisciNome(senzaIban(r.name || r.description)) || tipoTR || 'Movimento';
    const data = dataValida(r.date) || dataValida(r.datetime.slice(0, 10));
    if (data && (!ultimaData || data > ultimaData)) ultimaData = data;
    const scarta = motivo => scartate.push({ data, descr: nomeRiga, motivo });
    if (celle.length !== intest.length) { scarta('riga rovinata: il numero di colonne è sbagliato'); continue; }
    const parti = [numero(r.amount), numero(r.fee), numero(r.tax)];
    if (parti.includes(null)) { scarta('non riesco a leggere importo, commissione o tassa («' + [r.amount, r.fee, r.tax][parti.indexOf(null)].slice(0, 20) + '»)'); continue; }
    const mcc = r.mcc_code.replace(/\.0+$/, '');
    const quote = Math.abs(numero(r.shares) || 0), prezzo = Math.abs(numero(r.price) || 0);
    let genere = genereRiga(tipoTR, r, parti[0]);
    // titolo che non so classificare: NON sparisce, finisce in «Righe non capite» (con il numero di riga del file)
    const nonCapita = motivo => nonCapite.push({ riga: nRighe + 1, data, tipo: tipoTR || '(vuoto)', descr: nomeRiga, importo: parti[0] || null, motivo });
    if (genere === null) { nonCapita('tipo di operazione che non conosco (' + (tipoTR || 'vuoto') + '), ma sembra un titolo'); continue; }
    // acquisti e vendite: il segno lo decide il tipo (acquisto = soldi che escono, vendita = soldi che entrano) e, se l'importo manca, vale quote x prezzo
    if (genere === 'acquisto' || genere === 'vendita' || genere === 'regalo') {
      let base = Math.abs(parti[0]);
      if (!base && quote && prezzo) base = Math.round(quote * prezzo * 100) / 100;
      if (genere === 'regalo') { if (parti[0] === 0 && base) { x_valoreRegalo = base; } }
      else if (!base) { nonCapita('operazione su titolo senza importo né quote e prezzo (' + (tipoTR || 'vuoto') + ')'); continue; }
      else parti[0] = genere === 'acquisto' ? -base : base;
    }
    if (genere === 'acquisto' && !TIPI[tipoTR]) avvisi.push('Il tipo «' + tipoTR + '» l\'ho letto come acquisto di titoli.');
    if (genere === 'vendita' && !TIPI[tipoTR]) avvisi.push('Il tipo «' + tipoTR + '» l\'ho letto come vendita di titoli.');
    const importo = (cent(parti[0]) + cent(parti[1]) + cent(parti[2])) / 100;
    if (!importo && genere !== 'regalo') { tecniche++; continue; }
    if (!importo && genere === 'regalo' && !x_valoreRegalo) { nonCapita('regalo o bonus senza cifre'); continue; }
    if (!data) { scarta('data mancante o impossibile'); continue; }
    const idTR = r.transaction_id;
    const firma = [data, tipoTR, cent(importo), r.name, r.description].join('|');
    if (idTR) {
      if (visti.has(idTR)) {
        // stesso codice operazione: se è identica è un doppione, se è diversa la segnalo
        if (visti.get(idTR) === firma) ripetute++; else scarta('ha lo stesso codice di un\'altra operazione ma cifre o dati diversi');
        continue;
      }
      visti.set(idTR, firma);
    }
    if (genere === 'carta' && (mcc === '6011' || mcc === '6010') && importo < 0) genere = 'prelievo';
    if (genere === 'altro') tipiIgnoti.add(tipoTR || '(vuoto)');

    const x = { data, importo, genere, saldo: null, idTR: idTR || null, quando: r.datetime || data };
    if (parti[1]) x.comm = parti[1];
    if (parti[2]) x.tasse = parti[2];
    if (genere === 'acquisto' || genere === 'vendita' || genere === 'regalo') {
      if (quote) x.quote = quote;
      if (prezzo) x.prezzo = prezzo;
      // com'era scritta la riga nel file: serve a capire da dove viene (tipo e descrizione)
      x.tipoTR = tipoTR; x.nota = pulisciNome(senzaIban(r.description)).slice(0, 80);
      if (x_valoreRegalo) { x.valore = x_valoreRegalo; x_valoreRegalo = 0; }
    }
    if (mcc) x.mcc = mcc;
    if (genere === 'carta' || genere === 'prelievo') {
      x.descr = nomeRiga; x.tipo = genere === 'prelievo' ? 'Prelievo di contanti' : 'Transazione con carta';
    } else if (genere === 'bonifico-in' || genere === 'bonifico-out') {
      const chi = controparte(r.counterparty_name || r.name, r.description);
      x.chi = chi;
      x.descr = chi ? (genere === 'bonifico-in' ? 'Bonifico da ' : 'Bonifico a ') + chi : pulisciNome(senzaIban(r.description)) || 'Bonifico';
      x.tipo = genere === 'bonifico-in' ? 'Bonifico in entrata' : 'Bonifico in uscita';
      if (/\bintesa\b|san ?paolo/i.test(r.description + ' ' + r.payment_reference + ' ' + chi)) x.intesa = true;
    } else if (genere === 'acquisto' || genere === 'vendita' || genere === 'regalo') {
      const isin = RX_ISIN_CSV.test(r.symbol) ? r.symbol + ' ' : '';
      x.descr = isin + (pulisciNome(r.name) || (isin ? '' : r.symbol) || pulisciNome(senzaIban(r.description)) || 'Titolo');
      x.tipo = genere === 'regalo' ? 'Regalo o bonus' : genere === 'vendita' ? 'Vendita' : /savings ?plan|saveback|round.?up|sparplan/i.test(r.description + ' ' + tipoTR) ? 'Piano di risparmio' : 'Acquisto';
    } else {
      x.tipo = NOMI_GENERE[genere];
      x.descr = genere === 'altro' ? nomeRiga : NOMI_GENERE[genere] + (r.name ? ' · ' + pulisciNome(r.name) : '');
    }

    // importi plausibili: valuta e segno devono avere senso, altrimenti la riga resta fuori
    if (r.currency && r.currency.toUpperCase() !== 'EUR') x.dubbio = 'la valuta non è l\'euro (' + r.currency.slice(0, 5) + ')';
    else if ((genere === 'acquisto' || genere === 'bonifico-out' || genere === 'prelievo' || genere === 'costo-carta') && importo > 0) x.dubbio = 'dovrebbe essere un\'uscita ma ha il segno di un\'entrata';
    else if ((genere === 'bonifico-in' || genere === 'saveback') && importo < 0) x.dubbio = 'dovrebbe essere un\'entrata ma ha il segno di un\'uscita';
    out.push(x);
  }
  if (!out.length && !scartate.length && !nonCapite.length) throw new Error('Nel CSV di Trade Republic non ho trovato movimenti con un importo.');
  out.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : a.quando < b.quando ? -1 : a.quando > b.quando ? 1 : 0);
  for (const x of out) delete x.quando;
  if (ripetute) avvisi.push(`${ripetute === 1 ? '1 riga era scritta' : ripetute + ' righe erano scritte'} due volte nel file (stesso codice operazione): contate una volta sola.`);
  if (tipiIgnoti.size) avvisi.push('Nel file ci sono tipi di operazione che non conosco: ' + [...tipiIgnoti].slice(0, 5).join(', ') + '. Li ho contati come entrate o spese: controllali.');
  const date = out.map(x => x.data);
  out.info = { trcsv: true, ultimaData, scartate, nonCapite, avvisi, verificato: false, saldoFinale: null, nRighe, tecniche, ripetute, periodo: { da: date[0] || null, a: date[date.length - 1] || null } };
  return out;
}

// ---------- categorie dal tipo di negozio (mcc) ----------
const MCC = {
  'Spesa alimentare': [5411, 5422, 5441, 5451, 5462, 5499],
  'Carburante': [5541, 5542, 5983],
  'Vizi': [5993],
  'Trasporti': [4111, 4112, 4121, 4131, 4784, 7523, 7538],
  'Ristoranti e bar': [5812, 5813, 5814],
  'Abbigliamento': [5611, 5621, 5631, 5641, 5651, 5655, 5661, 5691, 5699],
  'Sport': [5941, 7941, 7997],
  'Abbonamenti e app': [4899, 5815, 5816, 5817, 5818, 5968],
  'Casa e bollette': [4814, 4900, 5200, 5712],
  'Salute': [5912, 8011, 8021, 8043, 8062, 8099],
  'Cura personale': [5977, 7230, 7298],
  'Svago e viaggi': [4511, 5813, 7011, 7832, 7922, 7996, 7999],
  'Acquisti': [5311, 5732, 5942, 5945]
};
const PER_MCC = new Map();
for (const [cat, codici] of Object.entries(MCC)) for (const c of codici) if (!PER_MCC.has(String(c))) PER_MCC.set(String(c), cat);
export const categoriaMcc = mcc => PER_MCC.get(String(mcc || '')) || null;

// ---------- il proprio nome ----------
export const nomeNormale = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
// Chi compare sia nei bonifici ricevuti sia in quelli inviati ED è chi manda ogni mese i soldi (prima di nov. 2026) è quasi certamente il titolare.
export function indovinaNome(movs) {
  const g = new Map();
  for (const m of movs) {
    if (!m.chi || /paypal/i.test(m.chi)) continue;
    const k = nomeNormale(m.chi); if (!k.includes(' ')) continue;
    if (!g.has(k)) g.set(k, { nome: m.chi, mesi: new Set(), usciti: 0 });
    const o = g.get(k);
    if (m.genere === 'bonifico-out') o.usciti++;
    else if (m.genere === 'bonifico-in' && m.data < '2026-11-01' && m.importo >= 200) o.mesi.add(m.data.slice(0, 7));
  }
  const l = [...g.values()].filter(o => o.usciti && o.mesi.size >= 3);
  return l.length === 1 ? l[0].nome : null;
}
