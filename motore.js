// Motore dell'app Soldi: categorie, stipendio, spese fisse, avvisi, calcoli.
// Tutto gira nel browser: nessun dato esce dal telefono.
'use strict';
import { mesiContanti, righeResto } from './contanti.js';
import { abbinaAmazon, categoriaProdotti } from './amazon.js';
import { categoriaMcc, nomeNormale, indovinaNome } from './trcsv.js';
import { delDatore, dividiBonifici, giornoTipico } from './stipendio.js';
import { abbinaPayPal } from './paypal.js';
import { speseGrosse } from './grosse.js';

export const CATEGORIE = [
  'Spesa alimentare', 'Ristoranti e bar', 'Carburante', 'Trasporti', 'Casa e bollette', 'Abbonamenti e app', 'Vizi',
  'Acquisti', 'Abbigliamento', 'Salute', 'Sport', 'Svago e viaggi', 'Cura personale',
  'Contanti', 'Bonifici inviati', 'Tasse e commissioni', 'Altro'
];
export const DA_CONTROLLARE = 'Da controllare'; // categoria provvisoria finché Otto non risponde (o per sempre: nulla si blocca)
export const DA_INTESA = 'Trasferimento da Intesa'; // soldi propri che passano da un conto all'altro: né entrata né risparmio
export const TRASFERIMENTO = 'Trasferimento'; // soldi tuoi spostati (altri tuoi conti, PayPal): né spesa né entrata
export const BONUS = 'Bonus investito';
export const INIZIO_STIPENDIO = '2026-11-01'; // prima di questa data lo stipendio arrivava su Intesa
// Decisione di Otto (29/12/2026): i DATI dell'app (spese, entrate, budget, medie, avvisi, grafici) partono dal 1/12/2026 (prima: 1/11).
// Quello che è prima resta sul telefono come banca dati («Archivio storico», sola lettura), mai contato nei totali.
export const INIZIO_DATI = '2026-12-01';
export const INIZIO_TESTO = '1° dicembre 2026';
// (le prove vecchie, con dati del 2025, mettono OPZIONI.inizioDati = '0000-00-00' per provare il motore su tutto)
export const inArchivio = m => m.data < OPZIONI.inizioDati;
// Investimenti: contano tutti gli acquisti, anche prima del 1/11 (è la posizione reale), tenuti a parte dal conto spese.
const GRUPPI_POSIZIONE = new Set(['investimento', 'regalo', 'bonus']);
const RX_BONIFICO = /bonifico|trasferimento|transfer|überweisung|sepa|inbound|incoming/i;
const RX_INTESA = /\bintesa\b|sanpaolo|san paolo/i;

// Parole chiave -> categoria (l'ordine conta: la prima che combacia vince).
const PAROLE = [
  ['Abbonamenti e app', ['netflix', 'spotify', 'disney', 'prime video', 'amazon prime', 'primevideo', 'apple.com', 'itunes', 'google play', 'youtube', 'dazn', 'now tv', 'playstation', 'xbox', 'steam', 'nintendo', 'chatgpt', 'openai', 'icloud', 'microsoft', 'adobe', 'audible', 'patreon', 'twitch', 'crunchyroll', 'paramount']],
  ['Casa e bollette', ['enel', 'a2a', 'hera', 'iren', 'edison', 'plenitude', 'sorgenia', 'acea', 'vodafone', 'tim', 'iliad', 'windtre', 'wind tre', 'fastweb', 'ho mobile', 'ho. mobile', 'very mobile', 'kena', 'sky', 'affitto', 'condominio', 'ikea', 'leroy merlin', 'brico']],
  ['Spesa alimentare', ['esselunga', 'conad', 'coop', 'lidl', 'carrefour', 'eurospin', 'pam', 'penny', 'aldi', 'iper', 'famila', 'despar', 'spar', 'tigros', 'bennet', 'naturasi', 'supermerc', 'alimentari', 'unes', 'crai', 'sigma', 'todis', 'in\'s', 'md spa', 'il gigante', 'basko', 'prix', 'panificio', 'macelleria', 'fruttivendolo']],
  ['Ristoranti e bar', ['glovo', 'deliveroo', 'just eat', 'justeat', 'mcdonald', 'burger king', 'kfc', 'starbucks', 'autogrill', 'bar', 'caffe', 'caffè', 'ristorante', 'pizzeria', 'trattoria', 'osteria', 'sushi', 'poke', 'roadhouse', 'old wild west', 'pub', 'kebab', 'gelateria', 'pasticceria', 'bistro', 'bistrot', 'paninoteca', 'piadineria', 'burger']],
  ['Carburante', ['eni', 'enilive', 'q8', 'ip', 'tamoil', 'esso', 'shell', 'agip', 'carburant', 'benzin', 'distributore', 'keropetrol', 'repsol']],
  ['Vizi', ['tabac', 'sigar', 'svapo', 'vape', 'vaping', 'iqos', 'terea', 'smoke']],
  ['Trasporti', ['trenitalia', 'italo', 'atm', 'atac', 'gtt', 'uber', 'freenow', 'free now', 'taxi', 'telepass', 'autostrad', 'parcheggi', 'easypark', 'ryanair', 'easyjet', 'ita airways', 'wizz', 'flixbus', 'bolt', 'lime', 'dott', 'trenord', 'tper']],
  ['Acquisti', ['amazon', 'amzn', 'ebay', 'aliexpress', 'shein', 'temu', 'vinted', 'asos', 'zalando', 'mediaworld', 'unieuro', 'euronics', 'expert', 'trony', 'apple store', 'flying tiger', 'action']],
  ['Abbigliamento', ['zara', 'h&m', 'primark', 'nike', 'adidas', 'foot locker', 'ovs', 'uniqlo', 'bershka', 'pull&bear', 'stradivarius', 'calzedonia', 'intimissimi', 'jd sports', 'snipes']],
  ['Salute', ['farmacia', 'parafarmacia', 'medic', 'dentist', 'ospedale', 'sanitari', 'ottica', 'clinica', 'poliambulatorio']],
  ['Sport', ['palestra', 'gym', 'fitness', 'mcfit', 'virgin active', 'decathlon', 'piscina', 'sport']],
  ['Svago e viaggi', ['cinema', 'uci', 'the space', 'ticketone', 'vivaticket', 'concert', 'museo', 'booking', 'airbnb', 'hotel', 'expedia', 'discoteca', 'bowling', 'teatro', 'feltrinelli', 'mondadori', 'gamestop']],
  ['Cura personale', ['parrucch', 'barbier', 'estetist', 'sephora', 'douglas', 'acqua e sapone', 'tigotà', 'tigota', 'kiko', 'profumeria']],
  ['Contanti', ['prelievo', 'atm withdrawal', 'bancomat', 'cash withdrawal', 'geldautomat']]
];
// Le parole corte (es. "bar", "eni") devono essere parole intere; quelle lunghe bastano come inizio ("mcdonald" -> "MCDONALDS").
const RX_PAROLE = PAROLE.map(([cat, parole]) => [cat, new RegExp('(^|[^a-zà-ù0-9])(' + parole.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (p.length <= 4 ? '(?![a-zà-ù0-9])' : '')).join('|') + ')', 'i')]);

const RX_INVEST = /commercio|\btrade\b|handel|piano d[i']\s*(risparmio|accumulo|investimento)|savings.?plan|sparplan|\bacquisto\b|\bvendita\b|\bbuy\b|\bsell\b|\bkauf|verkauf|esecuzione|execution|saveback|round.?up|arrotondament|crypto|bitcoin/i;
export const REGALO = 'Regalo/bonus';
const RX_REGALO = /stock.?perk|\bgift|regalo|referral|invit|welcome|promo\b|reward/i;
const RX_RENDITA = /interess|interest|zins|dividend|rendiment|ertrag|cedol|distribuzion|bonus|premio/i;
const RX_TASSE = /impost|\btax|steuer|commission|\bfee\b|gebühr|bollo/i;
export const RX_ISIN = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/;

// ---------- utilità ----------
export const oggiISO = () => isoDi(new Date());
export function isoDi(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
export function dataDi(iso) { const [a, m, g] = iso.split('-').map(Number); return new Date(a, m - 1, g); }
export function giorniTra(a, b) { return Math.round((dataDi(b) - dataDi(a)) / 86400000); }
export function piuGiorni(iso, n) { const d = dataDi(iso); d.setDate(d.getDate() + n); return isoDi(d); }
export function piuMesi(iso, n, giorno) {
  const d = dataDi(iso); const g = giorno || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const ultimo = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(g, ultimo)); return isoDi(t);
}
export const mese = iso => iso.slice(0, 7);
const mediana = v => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const somma = v => v.reduce((a, b) => a + b, 0);
const arrot = (n, passo = 1) => Math.round(n / passo) * passo;

// Chiave "esercente": parole significative della descrizione, senza numeri e codici.
export function chiaveEsercente(descr) {
  const s = String(descr || '').toLowerCase()
    .replace(RX_ISIN, ' ').replace(/https?:\/\/\S+/g, ' ')
    .replace(/[0-9]+([.,][0-9]+)*/g, ' ').replace(/[^a-zà-ù&' ]+/g, ' ')
    .replace(/\b(www|com|it|de|eu|srl|spa|s r l|s p a|gmbh|ltd|inc|sa|the|di|da|del|della|per|ref|riferimento|carta|card|pagamento|payment|pos|via|bonifico|bonifici|sepa|in|entrata|uscita|a|al|from|to|incoming|outgoing|transfer|ordine|disposizione|istantaneo|instant|von|an|überweisung|eingang|ausgang)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const parole = s.split(' ').filter(p => p.length >= 2);
  return parole.slice(0, 2).join(' ') || s || '?';
}
// La stessa voce fissa scritta «PAYPAL *SPOTIFY» (Trade Republic) o «Spotify» (PayPal) è una serie sola.
export const chiaveSerie = descr => chiaveEsercente(String(descr || '').replace(/^\s*(paypal|pp)\s*\*\s*(?=\S)/i, ''));
export function nomeBello(descr) {
  const s = String(descr || '').replace(RX_ISIN, '').replace(/\s+/g, ' ').trim();
  return s.length > 40 ? s.slice(0, 38) + '…' : s;
}

// ---------- classificazione ----------
// Ordine delle regole (è lo stesso spiegato nella scheda «Come decido la categoria» dentro l'app).
// m.incerto = true: l'app non è sicura e può fare una domanda. m.perche = il motivo, in parole semplici.
// daIntesa = nomi (chiavi) dei bonifici in entrata che si ripetono ogni mese prima di INIZIO_STIPENDIO.
export function classifica(m, regole, regoleEntrate, daIntesa, mioNome) {
  if (m.genere === 'paypal') return classificaPayPal(m, regole, regoleEntrate);
  if (m.genere && m.genere !== 'altro') return classificaTR(m, regole, regoleEntrate, daIntesa, mioNome);
  const testo = (m.tipo || '') + ' ' + (m.descr || '');
  const isin = (testo.match(RX_ISIN) || [])[1] || null;
  const k = chiaveEsercente(m.descr);
  const prima = m.data < INIZIO_STIPENDIO;
  const esci = (gruppo, cat, perche, incerto = false) => { m.gruppo = gruppo; m.cat = cat; m.perche = perche; m.incerto = incerto; return m; };
  m.isin = isin;
  const sceltaEntrata = m.importo > 0 ? (m.catManuale || (regoleEntrate && regoleEntrate[k]) || null) : null;
  const eBonificoEntrata = m.importo > 0 && !isin && RX_BONIFICO.test(testo) && !/carta|card|karte/i.test(m.tipo || '') && !RX_RENDITA.test(testo);
  // bonifico dal proprio conto Intesa: si guarda prima di tutto (la causale può contenere «Trade Republic»)
  if (prima && eBonificoEntrata && !sceltaEntrata && RX_INTESA.test(testo)) return esci('trasferimento', DA_INTESA, 'bonifico dal tuo conto Intesa');
  const senzaNomeBanca = testo.replace(/trade\s*republic/ig, ' ');
  if ((isin || RX_INVEST.test(senzaNomeBanca)) && RX_REGALO.test(senzaNomeBanca) && !/carta|card|karte/i.test(m.tipo || '')) return esci('regalo', REGALO, 'azione o bonus regalato da Trade Republic: non l\'hai scelto tu');
  if (RX_INVEST.test(senzaNomeBanca) && (isin || /piano d|savings.?plan|sparplan|\btrade\b|commercio|handel|saveback|round.?up|arrotond|crypto|bitcoin/i.test(senzaNomeBanca)) && !/carta|card|karte/i.test(m.tipo || '')) {
    return esci('investimento', 'Investimenti', 'acquisto, vendita o piano di accumulo');
  }
  if (m.importo > 0) {
    if (sceltaEntrata === DA_INTESA && prima) return esci('trasferimento', DA_INTESA, 'lo hai detto tu');
    if (sceltaEntrata === TRASFERIMENTO) return esci('trasferimento', TRASFERIMENTO, 'lo hai detto tu');
    if (sceltaEntrata && sceltaEntrata !== DA_INTESA && !(prima && sceltaEntrata === 'Stipendio')) return esci('entrata', sceltaEntrata, 'lo hai detto tu');
    if (RX_RENDITA.test(testo)) return esci('entrata', 'Interessi e dividendi', 'è scritto che sono interessi, dividendi o un premio');
    if (/carta|card|karte|rimbors|refund|storno/i.test(testo)) return esci('entrata', 'Rimborsi', 'soldi tornati sulla carta o rimborso');
    if (prima && eBonificoEntrata && daIntesa && daIntesa.has(k)) return esci('trasferimento', DA_INTESA, 'bonifico che si ripete ogni mese prima di novembre 2026', true);
    // da novembre 2026 un bonifico che si ripete può essere lo stipendio: lo decide analizza()
    return esci('entrata', 'Entrate varie', 'bonifico o entrata che non riconosco', true);
  }
  m.gruppo = 'spesa';
  if ((m.catManuale || (regole && regole[k])) === TRASFERIMENTO) return esci('trasferimento', TRASFERIMENTO, 'lo hai detto tu');
  if (m.catManuale) return esci('spesa', m.catManuale, 'lo hai scelto tu per questo movimento');
  if (regole && regole[k]) return esci('spesa', regole[k], 'lo hai detto tu per questo nome');
  if (RX_TASSE.test(testo) && !/carta|card/i.test(m.tipo || '')) return esci('spesa', 'Tasse e commissioni', 'è scritto che è una tassa o commissione');
  for (const [cat, rx] of RX_PAROLE) {
    const trovata = (m.descr || '').match(rx) || (cat === 'Contanti' ? testo.match(rx) : null);
    if (trovata && cat === 'Contanti') return esci('prelievo', 'Contanti', 'prelievo di contanti: non è una spesa');
    if (trovata) return esci('spesa', cat, `il nome contiene «${trovata[2].toLowerCase()}»`);
  }
  return esci('spesa', DA_CONTROLLARE, RX_BONIFICO.test(m.tipo || '') ? 'bonifico inviato: non so a cosa serve' : 'nome che non conosco', true);
}

// Righe del CSV di PayPal: nome vero del negozio. m.gemella = la stessa spesa vista da Trade Republic (se c'è).
function classificaPayPal(m, regole, regoleEntrate) {
  const esci = (gruppo, cat, perche, incerto = false) => { m.gruppo = gruppo; m.cat = cat; m.perche = perche; m.incerto = incerto; m.isin = null; return m; };
  const g = m.gemella || {}, r = (m.importo > 0 ? regoleEntrate : regole) || {};
  const scelta = m.catManuale || r[chiaveEsercente(m.descr)] || g.catManuale || (g.descr && r[chiaveEsercente(g.descr)]) || null;
  if (scelta === TRASFERIMENTO) return esci('trasferimento', TRASFERIMENTO, 'lo hai detto tu');
  if (scelta) return esci(m.importo > 0 ? 'entrata' : 'spesa', scelta, 'lo hai detto tu');
  if (m.importo > 0) return m.rimborso ? esci('entrata', 'Rimborsi', 'rimborso arrivato su PayPal') : esci('entrata', 'Entrate varie', 'soldi ricevuti su PayPal', true);
  if (m.persona) return esci('spesa', 'Bonifici inviati', 'soldi mandati a una persona con PayPal', true);
  for (const [cat, rx] of RX_PAROLE) { const t = cat !== 'Contanti' && m.descr.match(rx); if (t) return esci('spesa', cat, `il nome contiene «${t[2].toLowerCase()}»`); }
  const perMcc = categoriaMcc(g.mcc);
  if (perMcc) return esci('spesa', perMcc, 'è il tipo di negozio scritto da Trade Republic');
  return esci('spesa', DA_CONTROLLARE, 'nome che non conosco', true);
}

// Righe del CSV di Trade Republic: il tipo di operazione è scritto chiaro, non va indovinato.
function classificaTR(m, regole, regoleEntrate, daIntesa, mioNome) {
  const k = chiaveEsercente(m.descr), prima = m.data < INIZIO_STIPENDIO, g = m.genere;
  const esci = (gruppo, cat, perche, incerto = false) => { m.gruppo = gruppo; m.cat = cat; m.perche = perche; m.incerto = incerto; return m; };
  m.isin = (m.descr.match(RX_ISIN) || [])[1] || null;
  if (g === 'regalo') return esci('regalo', REGALO, 'azione o bonus regalato da Trade Republic: non l\'hai scelto tu');
  if (g === 'acquisto' || g === 'vendita') return esci('investimento', 'Investimenti', g === 'vendita' ? 'vendita di titoli' : 'acquisto di titoli');
  if (g === 'prelievo') return esci('prelievo', 'Contanti', 'prelievo di contanti: non è una spesa');
  if (g === 'saveback') return esci('bonus', BONUS, 'bonus di Trade Republic che viene investito');
  if (g === 'interessi' || g === 'dividendo') return esci(m.importo > 0 ? 'entrata' : 'spesa', m.importo > 0 ? 'Interessi e dividendi' : 'Tasse e commissioni', 'interessi o dividendi');
  if (g === 'tassa' || g === 'costo-carta') return esci(m.importo > 0 ? 'entrata' : 'spesa', m.importo > 0 ? 'Rimborsi' : 'Tasse e commissioni', g === 'tassa' ? 'tassa' : 'costo della carta');
  const scelta = m.catManuale || ((m.importo > 0 ? regoleEntrate : regole) || {})[k] || null;
  const paypal = /paypal/i.test(m.descr);
  if (g === 'bonifico-in') {
    const mio = mioNome && nomeNormale(m.chi) === nomeNormale(mioNome);
    if (scelta === DA_INTESA && prima) return esci('trasferimento', DA_INTESA, 'lo hai detto tu');
    if (scelta === TRASFERIMENTO) return esci('trasferimento', TRASFERIMENTO, 'lo hai detto tu');
    if (scelta && scelta !== DA_INTESA && !(prima && scelta === 'Stipendio')) return esci('entrata', scelta, 'lo hai detto tu');
    if (prima && m.intesa) return esci('trasferimento', DA_INTESA, 'bonifico dal tuo conto Intesa');
    if (mio) return esci('trasferimento', TRASFERIMENTO, 'bonifico a tuo nome');
    if (paypal) return esci('trasferimento', TRASFERIMENTO, 'soldi che arrivano da PayPal');
    if (prima && daIntesa && daIntesa.has(k)) return esci('trasferimento', DA_INTESA, 'bonifico che si ripete ogni mese prima di novembre 2026', true);
    return esci('entrata', 'Entrate varie', 'bonifico che non riconosco', true);
  }
  if (g === 'bonifico-out') {
    if (scelta === TRASFERIMENTO) return esci('trasferimento', TRASFERIMENTO, 'lo hai detto tu');
    if (scelta) return esci('spesa', scelta, 'lo hai detto tu');
    if (mioNome && nomeNormale(m.chi) === nomeNormale(mioNome)) return esci('trasferimento', TRASFERIMENTO, 'bonifico a tuo nome');
    if (paypal) return esci('trasferimento', TRASFERIMENTO, 'soldi mandati a PayPal');
    return esci('spesa', 'Bonifici inviati', 'bonifico inviato: non so a cosa serve', true);
  }
  // carta
  if (scelta === TRASFERIMENTO) return esci('trasferimento', TRASFERIMENTO, 'lo hai detto tu');
  if (m.importo > 0) return esci('entrata', 'Rimborsi', 'soldi tornati sulla carta');
  if (scelta) return esci('spesa', scelta, 'lo hai detto tu');
  if (m.mcc === '4829') return esci('trasferimento', TRASFERIMENTO, 'invio di denaro (PayPal o simili)');
  const perMcc = categoriaMcc(m.mcc);
  if (perMcc) return esci('spesa', perMcc, 'è il tipo di negozio scritto da Trade Republic');
  for (const [cat, rx] of RX_PAROLE) { const t = cat !== 'Contanti' && m.descr.match(rx); if (t) return esci('spesa', cat, `il nome contiene «${t[2].toLowerCase()}»`); }
  return esci('spesa', DA_CONTROLLARE, 'nome che non conosco', true);
}

// Il proprio nome: quello scelto in Dati ('' = nessuno), altrimenti quello che si riconosce da solo.
export const nomeTitolare = stato => { const s = (stato.impostazioni || {}).mioNome; return s != null ? s : indovinaNome(stato.movimenti) || ''; };

// Riepilogo in chiaro di un estratto CSV (movimenti già classificati).
export function riepilogoEstratto(movs, stato) {
  const daIntesa = bonificiRicorrenti(movs), mio = nomeTitolare({ impostazioni: stato.impostazioni, movimenti: [...stato.movimenti, ...movs] });
  const l = movs.map(m => classifica({ ...m }, stato.regole, stato.regoleEntrate, daIntesa, mio));
  const cent = n => Math.round(n * 100);
  const tot = f => l.reduce((s, m) => s + (f(m) ? cent(m.importo) : 0), 0) / 100;
  const carta = new Map(), tipi = new Map();
  for (const m of l) {
    if (m.genere === 'carta' && m.gruppo !== 'trasferimento') carta.set(mese(m.data), (carta.get(mese(m.data)) || 0) - cent(m.importo));
    const t = tipi.get(m.genere) || { n: 0, c: 0 }; t.n++; t.c += cent(m.importo); tipi.set(m.genere, t);
  }
  const date = l.map(m => m.data).sort();
  return {
    da: date[0], a: date[date.length - 1],
    carta: [...carta].sort().map(([k, c]) => [k, c / 100]),
    tipi: [...tipi].map(([g, t]) => [g, t.n, t.c / 100]),
    entrate: tot(m => m.gruppo === 'entrata'),
    spostati: tot(m => m.gruppo === 'trasferimento' && m.importo > 0),
    investito: -tot(m => m.gruppo === 'investimento' && m.importo < 0),
    rientrato: tot(m => m.gruppo === 'investimento' && m.importo > 0),
    prelievi: -tot(m => m.gruppo === 'prelievo')
  };
}

// Prima di novembre 2026: i bonifici in entrata che si ripetono (almeno 2 mesi, almeno 200 €) vengono da Intesa.
export function bonificiRicorrenti(movs) {
  const g = new Map();
  for (const m of movs) {
    const testo = (m.tipo || '') + ' ' + (m.descr || '');
    if (m.data >= INIZIO_STIPENDIO || m.importo < 200 || m.fonte === 'manuale' || !RX_BONIFICO.test(testo) || RX_RENDITA.test(testo) || /carta|card|rimbors|refund|storno/i.test(testo)) continue;
    const k = chiaveEsercente(m.descr); if (!g.has(k)) g.set(k, new Set()); g.get(k).add(mese(m.data));
  }
  return new Set([...g].filter(([, mesi]) => mesi.size >= 2).map(([k]) => k));
}

// ---------- negozi ----------
export const versoDi = m => m.importo > 0 ? 'entrata' : 'spesa';
// tutti i movimenti dell'estratto con lo stesso nome (quelli su cui vale una risposta)
export const stessoNegozio = (movs, verso, k) => movs.filter(m => m.fonte !== 'manuale' && versoDi(m) === verso && chiaveEsercente(m.descr) === k);
// i dati di un negozio, nello stesso formato di una domanda (serve per cambiare una risposta già data)
export function schedaNegozio(movs, verso, k) {
  const l = stessoNegozio(movs, verso, k).sort((a, b) => a.data < b.data ? -1 : 1);
  if (!l.length) return null;
  const u = l[l.length - 1];
  return { id: verso + '|' + k, chiave: k, verso, movs: l, nome: nomeBello(u.descr), n: l.length, totale: somma(l.map(m => Math.abs(m.importo))), da: l[0].data, a: u.data, attuale: u.cat, perche: u.perche,
    puoIntesa: l[0].data < INIZIO_STIPENDIO, puoStipendio: u.data >= INIZIO_STIPENDIO };
}

// ---------- domande ----------
// Una domanda per nome (mai una per movimento). Le cifre minuscole viste una volta sola non valgono una domanda.
// Dal 2026-12-29 (decisione di Otto, supera quella del 9/12) l'app chiede di nuovo la categoria dei negozi che non conosce:
// una domanda alla volta, solo quando l'analisi è attiva, e la risposta vale per sempre per quel negozio.
export const OPZIONI = { chiediNegozi: true, inizioDati: INIZIO_DATI };
// Negozi che vendono di tutto: una risposta non può valere per sempre. Si chiede acquisto per acquisto, e solo da 50 € in su.
const RX_DI_TUTTO = /amazon|amzn|\bebay\b|\btemu\b|aliexpress|alibaba|\bvinted\b|subito\.it/i;
export const vendeDiTutto = descr => RX_DI_TUTTO.test(descr || '');
const SOGLIA_SINGOLO = 50;
// un movimento solo, nello stesso formato di una domanda
export function schedaMovimento(movs, id) {
  const m = movs.find(x => x.id === id); if (!m) return null;
  return { id: 'mov|' + m.id, singolo: true, chiave: chiaveEsercente(m.descr), verso: versoDi(m), movs: [m], nome: nomeBello(m.descr), n: 1, totale: Math.abs(m.importo), da: m.data, a: m.data, attuale: m.cat, perche: m.perche };
}
// L'analisi vera (abitudini, budget, avvisi, piano) parte quando c'è un estratto che copre tutto dicembre 2026 (Otto, 29/12):
// prima l'app raccoglie e ordina soltanto. «copre» = ultimo giorno dell'ultimo mese intero di quel file.
export const analisiAttiva = stato => !!stato.demo || OPZIONI.inizioDati < '2026' || (stato.file || []).some(f => f.copre >= '2026-12-31');

// ---------- solo mesi interi ----------
// Regola di Otto (29/12/2026): di un estratto si tengono le spese dei mesi FINITI. Del mese ancora in corso (i primi giorni,
// fino allo stipendio) si tiene solo lo stipendio: le altre righe arrivano col prossimo estratto, dal 1° all'ultimo giorno.
export const fineMese = k => piuGiorni(piuMesi(k + '-01', 1, 1), -1);
export function mesiInteri(movs, stato, oggi = oggiISO(), paypal = false) {
  const mesi = [...new Set(movs.map(m => mese(m.data)))].sort(), aMeta = new Set([mese(oggi)]);
  const ultimo = mesi[mesi.length - 1], fine = movs.reduce((a, m) => m.data > a ? m.data : a, '');
  // file vecchio, caricato in ritardo: finisce nei primi giorni di un mese (anche quello è a metà)
  if (!paypal && mesi.length > 1 && ultimo < mese(oggi) && Number(fine.slice(8, 10)) <= 10) aMeta.add(ultimo);
  const intero = m => mese(m.data) < mese(oggi) && !aMeta.has(mese(m.data)), datore = datoreDi(stato);
  const stipendio = m => m.importo > 0 && !paypal && delDatore(m, datore);
  const tieni = movs.filter(m => intero(m) || stipendio(m)), interi = mesi.filter(k => k < mese(oggi) && !aMeta.has(k));
  const lasciati = movs.filter(m => !intero(m) && !stipendio(m));
  return { tieni, lasciati, intero, copre: interi.length ? fineMese(interi[interi.length - 1]) : null, mesiAMeta: [...new Set(lasciati.map(m => mese(m.data)))].sort(), stipendio: movs.filter(m => !intero(m) && stipendio(m)) };
}
export function domande(movs) {
  if (!OPZIONI.chiediNegozi) return [];
  const g = new Map(), singoli = [];
  for (const m of movs) {
    if (m.fonte === 'manuale' || m.catManuale || m.rada || m.comprato) continue;
    if (m.gruppo === 'spesa' && vendeDiTutto(m.descr)) {
      if (-m.importo >= SOGLIA_SINGOLO && ['Acquisti', DA_CONTROLLARE].includes(m.cat)) singoli.push(schedaMovimento([m], m.id));
      continue;
    }
    if (!m.incerto) continue;
    const verso = m.importo > 0 ? 'entrata' : 'spesa';
    const k = chiaveEsercente(m.descr), id = verso + '|' + k;
    if (!g.has(id)) g.set(id, { id, chiave: k, verso, movs: [] });
    g.get(id).movs.push(m);
  }
  return [...singoli, ...[...g.values()].map(d => {
    const l = d.movs.sort((a, b) => a.data < b.data ? -1 : 1), u = l[l.length - 1];
    return { ...d, nome: nomeBello(u.descr), n: l.length, totale: somma(l.map(m => Math.abs(m.importo))), da: l[0].data, a: u.data, attuale: u.cat, perche: u.perche,
      puoIntesa: l[0].data < INIZIO_STIPENDIO, puoStipendio: u.data >= INIZIO_STIPENDIO };
  }).filter(d => d.n > 1 || d.totale >= 10)].sort((a, b) => b.totale - a.totale);
}

// ---------- stipendio ----------
export const EXTRA = 'Entrata straordinaria';
// Il datore di lavoro scelto a mano; i dati finti ne hanno uno inventato.
export const datoreDi = stato => (stato.impostazioni || {}).datore || (stato.demo ? 'Rossi Logistica' : '');

// Stipendio = solo i bonifici in entrata del datore di lavoro, da novembre 2026. Segna anche le categorie.
export function trovaStipendio(movs, stato) {
  const imp = stato.impostazioni || {}, datore = datoreDi(stato);
  const l = movs.filter(m => m.importo > 0 && m.fonte !== 'manuale' && m.data >= INIZIO_STIPENDIO && m.gruppo !== 'investimento' && delDatore(m, datore))
    .sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.ord || 0) - (b.ord || 0));
  const { stipendi, extra } = dividiBonifici(l, m => m.catManuale === 'Stipendio' ? 'si' : m.catManuale ? 'no' : null);
  for (const m of stipendi) Object.assign(m, { gruppo: 'entrata', cat: 'Stipendio', incerto: false, perche: 'bonifico del tuo datore di lavoro' });
  for (const m of extra) Object.assign(m, { gruppo: 'entrata', cat: m.catManuale || EXTRA, incerto: false, perche: m.catManuale ? 'lo hai detto tu' : 'bonifico del datore di lavoro diverso dal solito' });
  if (stipendi.length) {
    const ultimo = stipendi[stipendi.length - 1];
    return {
      trovato: true, chiave: chiaveEsercente(ultimo.descr), nome: nomeBello(ultimo.descr), importo: ultimo.importo,
      giorno: giornoTipico(stipendi), ultimo: ultimo.data, volte: stipendi.length,
      lista: stipendi.map(m => ({ data: m.data, importo: m.importo })), extra: extra.filter(m => !m.catManuale)
    };
  }
  if (imp.stipendioImporto > 0 && imp.stipendioGiorno >= 1) {
    return { trovato: false, manuale: true, nome: 'Stipendio (scritto da te)', importo: Number(imp.stipendioImporto), giorno: Number(imp.stipendioGiorno), ultimo: null, volte: 0, lista: [], extra };
  }
  return null;
}

// Primo giorno di stipendio atteso dopo l'ultimo arrivato (almeno 15 giorni dopo).
const attesoDopo = (stip, da) => prossimoStipendio(stip, piuGiorni(da, 15));
// Periodo in corso: dallo stipendio vero (se c'è) al prossimo atteso.
export function cicloDi(stip, oggi) {
  if (!stip) return { inizio: oggi.slice(0, 8) + '01', fine: piuMesi(oggi.slice(0, 8) + '01', 1, 1) };
  if (stip.ultimo && stip.ultimo <= oggi) {
    const atteso = attesoDopo(stip, stip.ultimo);
    if (atteso > oggi) return { inizio: stip.ultimo, fine: atteso };
  }
  const fine = prossimoStipendio(stip, oggi);
  let inizio = piuMesi(fine, -1, stip.giorno);
  if (stip.ultimo && inizio < stip.ultimo && stip.ultimo <= oggi) inizio = stip.ultimo;
  return { inizio, fine };
}

// Prossimo giorno di stipendio dopo "dal" (stesso giorno del mese).
export function prossimoStipendio(stip, dal) {
  if (!stip) return null;
  const d = dataDi(dal); let c = isoDi(new Date(d.getFullYear(), d.getMonth(), 1));
  c = piuMesi(c, 0, stip.giorno);
  while (c <= dal) c = piuMesi(c, 1, stip.giorno);
  return c;
}
export function ultimoStipendioTeorico(stip, oggi) {
  if (!stip) return null;
  let c = piuMesi(oggi.slice(0, 8) + '01', 0, stip.giorno);
  if (c > oggi) c = piuMesi(c, -1, stip.giorno);
  return c;
}

// ---------- spese fisse e abbonamenti ----------
export function trovaFisse(movs, fineDati) {
  const gruppi = new Map();
  for (const m of movs) {
    if (m.gruppo !== 'spesa' || m.cat === 'Contanti') continue;
    const k = chiaveSerie(m.descr); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(m);
  }
  const out = [];
  for (const [k, lista0] of gruppi) {
    if (lista0.length < 2) continue;
    const lista = [...lista0].sort((a, b) => a.data < b.data ? -1 : 1);
    const importi = lista.map(m => -m.importo);
    const med = mediana(importi);
    const tolleranza = ['Casa e bollette', 'Bonifici inviati'].includes(lista[0].cat) || RX_BONIFICO.test(lista[0].tipo || '') ? 0.35 : 0.2;
    const ultimi = lista.slice(-6);
    if (ultimi.some(m => Math.abs(-m.importo - mediana(ultimi.map(x => -x.importo))) > mediana(ultimi.map(x => -x.importo)) * tolleranza)) continue;
    const intervalli = []; for (let i = 1; i < ultimi.length; i++) intervalli.push(giorniTra(ultimi[i - 1].data, ultimi[i].data));
    const iv = mediana(intervalli);
    let freq = null, mesiPasso = 0;
    if (iv >= 25 && iv <= 35 && ultimi.length >= 3) { freq = 'ogni mese'; mesiPasso = 1; }
    else if (iv >= 25 && iv <= 35 && ultimi.length === 2 && Math.abs(importi[0] - importi[1]) < 0.01) { freq = 'ogni mese'; mesiPasso = 1; }
    else if (iv >= 80 && iv <= 100 && ultimi.length >= 2) { freq = 'ogni 3 mesi'; mesiPasso = 3; }
    else if (iv >= 350 && iv <= 380) { freq = 'ogni anno'; mesiPasso = 12; }
    if (!freq) continue;
    if (intervalli.some(x => x < iv * 0.6 || x > iv * 1.5)) continue;
    const ult = lista[lista.length - 1];
    if (fineDati && giorniTra(ult.data, fineDati) > iv * 1.6) continue; // non più attivo
    const giorno = Math.round(mediana(ultimi.map(m => dataDi(m.data).getDate())));
    const importo = -ult.importo;
    // ultimo cambio di prezzo: l'importo diverso più recente
    let prima = importo, dataCambio = null;
    for (let i = lista.length - 2; i >= 0; i--) if (Math.abs(-lista[i].importo - importo) > 0.009) { prima = -lista[i].importo; dataCambio = lista[i + 1].data; break; }
    out.push({
      chiave: k, nome: nomeBello(ult.descr), cat: ult.cat, importo, freq, mesiPasso, giorno,
      ultimo: ult.data, prossimo: piuMesi(ult.data, mesiPasso, giorno),
      aumento: importo > prima * 1.03 + 0.009 ? importo - prima : 0, prima, dataCambio,
      costoAnno: importo * 12 / mesiPasso
    });
  }
  return out.sort((a, b) => b.costoAnno - a.costoAnno);
}
// Scadenze (anche più di una per voce) tra "da" (escluso) e "a" (escluso).
export function scadenzeTra(fisse, da, a) {
  const out = [];
  for (const f of fisse) {
    let d = f.prossimo, giri = 0;
    while (d <= da && giri++ < 40) d = piuMesi(d, f.mesiPasso, f.giorno);
    while (d < a && giri++ < 80) { out.push({ ...f, data: d }); d = piuMesi(d, f.mesiPasso, f.giorno); }
  }
  return out.sort((x, y) => x.data < y.data ? -1 : 1);
}

// ---------- spese insolite ----------
export function speseInsolite(movs, fineDati, giorni = 30, chiaviFisse = new Set()) {
  const spese = movs.filter(m => m.gruppo === 'spesa' && !chiaviFisse.has(chiaveSerie(m.descr)));
  const inizio = piuGiorni(fineDati, -giorni);
  const out = [];
  const viste = new Map(); // esercente -> prima data
  for (const m of spese) { const k = chiaveEsercente(m.descr); if (!viste.has(k) || m.data < viste.get(k)) viste.set(k, m.data); }
  for (const m of spese) {
    if (m.data <= inizio) continue;
    const imp = -m.importo;
    const simili = spese.filter(x => x !== m && x.cat === m.cat).map(x => -x.importo);
    const med = mediana(simili);
    const nuovo = viste.get(chiaveEsercente(m.descr)) === m.data && spese.some(x => x.data < piuGiorni(m.data, -60));
    let motivo = null;
    if (m.cat !== DA_CONTROLLARE && simili.length >= 4 && imp >= 40 && imp > med * 3) motivo = `${Math.round(imp / med)} volte più del solito per ${m.cat.toLowerCase()}`;
    else if (nuovo && imp >= 150) motivo = 'spesa grande da un posto nuovo';
    if (motivo) out.push({ m, motivo });
  }
  return out.sort((a, b) => a.m.importo - b.m.importo).slice(0, 5);
}

// ---------- titoli nascosti ----------
// Titoli che Otto non ha mai comprato: spariscono da Investimenti, Regalo/bonus, totali, avvisi e prezzi, anche nelle righe di estratti futuri.
// Regole fisse (per nome, valgono finché non le ripristina in Altro → Titoli nascosti) + titoli nascosti da lui (stato.titoliNascosti).
export const NASCOSTI_BASE = [
  { id: 'base:liberty-f1', nome: 'Liberty Media Formula One', rx: /liberty\s*(media)?.{0,40}(formula|\bf1\b)|formula\s*(one|1)\s*(group|grp)?\b|\bfwon[ak]?\b/i }
];
const chiaveTitoloDi = m => (m.isin || nomeTitolo(m).toLowerCase());
const testoTitolo = m => [m.descr, m.isin, m.tipo, m.nome].filter(Boolean).join(' ');
// Ritorna una funzione m => true se il movimento (o la riga non capita) riguarda un titolo nascosto.
export function regolaNascosti(stato, movs = []) {
  const mostrati = new Set(stato.titoliMostrati || []);
  const basi = NASCOSTI_BASE.filter(b => !mostrati.has(b.id));
  const mie = stato.titoliNascosti || {};
  const nomiMiei = Object.values(mie).map(x => String(x.nome || '').toLowerCase()).filter(n => n.length >= 3);
  const perTesto = m => basi.some(b => b.rx.test(testoTitolo(m)));
  // un ISIN visto anche una sola volta col nome giusto nasconde tutte le righe con quell'ISIN (anche quelle senza nome)
  const isin = new Set(Object.keys(mie).filter(k => RX_ISIN.test(k)));
  for (const m of movs) if (m.isin && perTesto(m)) isin.add(m.isin);
  return m => {
    if (!m) return false;
    if (m.isin && isin.has(m.isin)) return true;
    if (perTesto(m)) return true;
    if (!nomiMiei.length && !Object.keys(mie).length) return false;
    const k = m.isin || (m.descr ? nomeTitolo(m).toLowerCase() : '');
    if (k && mie[k]) return true;
    const n = (m.descr ? nomeTitolo(m) : m.nome || '').toLowerCase();
    return !!n && nomiMiei.includes(n);
  };
}
export const chiaveTitolo = chiaveTitoloDi;

// ---------- investimenti ----------
// «corr» = cifre investite corrette a mano { chiave: { importo, il: 'AAAA-MM-GG' } }: la cifra scritta vale fino a quel giorno (compreso);
// da lì in avanti si aggiungono solo le operazioni con data DOPO quel giorno, quindi niente doppioni se si ricarica lo stesso estratto.
export function investimenti(movs, corr = {}) {
  const pos = new Map(), regaliMap = new Map();
  const interessiMese = new Map();
  let interessiTot = 0, dividendiTot = 0;
  for (const m of movs) {
    if (m.gruppo === 'regalo') {
      const nome = nomeTitolo(m), k = m.isin || nome.toLowerCase();
      if (!regaliMap.has(k)) regaliMap.set(k, { chiave: k, isin: m.isin || null, nome, valore: 0, movs: [], ultimo: null, probabile: false });
      const g = regaliMap.get(k); g.valore += Math.abs(m.importo) || m.valore || 0; g.movs.push(m);
      if (!g.ultimo || m.data > g.ultimo) g.ultimo = m.data;
    } else if (m.gruppo === 'investimento') {
      const isin = m.isin || null;
      const nome = nomeTitolo(m);
      const k = isin || nome.toLowerCase();
      if (!pos.has(k)) pos.set(k, { chiave: k, isin, nome, versato: 0, acquisti: 0, vendite: 0, piano: [], ultimo: null, movs: [] });
      const p = pos.get(k);
      p.versato += -m.importo; if (m.importo < 0) p.acquisti++; else p.vendite++;
      if (/piano|savings|sparplan|saveback|round|arrotond/i.test((m.tipo || '') + ' ' + m.descr) && m.importo < 0) p.piano.push(m);
      if (!p.ultimo || m.data > p.ultimo) p.ultimo = m.data;
      if (nome.length > p.nome.length && !RX_ISIN.test(nome)) p.nome = nome;
      p.movs.push(m);
    } else if (m.cat === 'Interessi e dividendi') {
      const t = (m.tipo || '') + ' ' + m.descr;
      if (/dividend|ertrag|cedol|distribuz/i.test(t)) dividendiTot += m.importo; else interessiTot += m.importo;
      interessiMese.set(mese(m.data), (interessiMese.get(mese(m.data)) || 0) + m.importo);
    }
  }
  const posizioni = [...pos.values()].map(p => {
    // quota al mese del piano di accumulo (anche se è ogni 2 settimane o ogni 3 mesi)
    const pr = p.piano.slice(-4); let pianoMese = 0;
    if (pr.length >= 2) { const iv = []; for (let i = 1; i < pr.length; i++) iv.push(giorniTra(pr[i - 1].data, pr[i].data)); const g = mediana(iv), q = mediana(pr.map(m => -m.importo)); pianoMese = arrot(g >= 25 && g <= 35 ? q : g >= 80 && g <= 100 ? q / 3 : g >= 55 && g <= 65 ? q / 2 : q * 30.44 / Math.max(7, g), 0.01); }
    return { ...p, pianoMese };
  }).sort((a, b) => b.versato - a.versato);
  // un solo acquisto minuscolo (meno di 1 euro), senza piano né vendite: quasi sempre un regalo o un bonus, non una scelta
  const veri = [];
  for (const p of posizioni) {
    if (p.acquisti === 1 && !p.vendite && p.versato < 1 && !p.piano.length && !corr[p.chiave]) regaliMap.set(p.chiave, { chiave: p.chiave, isin: p.isin, nome: p.nome, valore: p.versato, movs: p.movs, ultimo: p.ultimo, probabile: true });
    else veri.push(p);
  }
  for (const p of veri) {
    const c = corr[p.chiave];
    if (!c || !(c.importo >= 0)) continue;
    const dopo = p.movs.filter(m => m.data > c.il);
    p.automatico = p.versato; // quello che avrebbe calcolato l'app da sola
    p.versato = Math.round((c.importo - dopo.reduce((s, m) => s + m.importo, 0)) * 100) / 100;
    p.corretto = { importo: c.importo, il: c.il, nuove: dopo.length };
  }
  veri.sort((a, b) => b.versato - a.versato);
  // versato cumulato per mese
  const perMese = new Map(), regaliChiavi = new Set([...regaliMap.values()].filter(g => g.probabile).map(g => g.chiave));
  for (const m of movs) if (m.gruppo === 'investimento' && !regaliChiavi.has(m.isin || nomeTitolo(m).toLowerCase())) perMese.set(mese(m.data), (perMese.get(mese(m.data)) || 0) - m.importo);
  const mesi = [...perMese.keys()].sort(); let cum = 0;
  const cumulato = mesi.map(k => ({ mese: k, valore: (cum += perMese.get(k)) }));
  return { posizioni: veri, regali: [...regaliMap.values()], interessiTot, dividendiTot, interessiMese, cumulato };
}
export function nomeTitolo(m) {
  let s = String(m.descr || '');
  const i = m.isin ? s.indexOf(m.isin) : -1;
  if (i >= 0) s = s.slice(i + m.isin.length);
  s = s.replace(/,?\s*(quantity|quantità|quantita|qty|stück|stk|anzahl)\b.*$/i, '')
    .replace(/^(savings plan execution|esecuzione( del)? piano( di accumulo)?|buy trade|sell trade|acquisto|vendita|kauf|verkauf)\s*/i, '')
    .replace(/[,;:\s]+$/, '').trim();
  return s || m.isin || nomeBello(m.descr);
}

// Interesse composto con versamento mensile. Ritorna valori a fine di ogni anno.
export function interesseComposto(iniziale, mensile, tassoAnnuo, anni) {
  const r = tassoAnnuo / 100 / 12; let valore = iniziale, versato = iniziale; const anniOut = [{ anno: 0, versato, valore }];
  for (let a = 1; a <= anni; a++) {
    for (let k = 0; k < 12; k++) { valore = valore * (1 + r) + mensile; versato += mensile; }
    anniOut.push({ anno: a, versato, valore });
  }
  return anniOut;
}

// ---------- riepiloghi mensili ----------
export function perMese(movs) {
  const mesi = new Map();
  for (const m of movs) {
    const k = mese(m.data);
    if (!mesi.has(k)) mesi.set(k, { mese: k, daIntesa: 0, prelievi: 0, entrate: 0, stipendio: 0, spese: 0, investito: 0, cat: {} });
    const r = mesi.get(k);
    if (m.gruppo === 'spesa') { r.spese += -m.importo; r.cat[m.cat] = (r.cat[m.cat] || 0) - m.importo; }
    else if (m.gruppo === 'entrata') { r.entrate += m.importo; if (m.cat === 'Stipendio') r.stipendio += m.importo; }
    else if (m.gruppo === 'investimento') { if (!m.nascosto) r.investito += -m.importo; }
    else if (m.cat === DA_INTESA) r.daIntesa += m.importo;
    else if (m.gruppo === 'prelievo') r.prelievi += -m.importo;
  }
  return [...mesi.values()].sort((a, b) => a.mese < b.mese ? -1 : 1);
}

// ---------- saldo iniziale ----------
// Saldo del conto alle 00:00 del 1/11/2026, ricavato dall'estratto (reali = movimenti letti, in ordine):
// 1) saldo dopo l'ultima operazione prima del 1/11; 2) se manca, saldo dell'ultima riga meno tutte le operazioni da novembre.
// Ritorna { valore, come } oppure { valore: null, come } se non si può ricavare in modo sicuro.
export function saldoIniziale(reali) {
  const cent = n => Math.round(n * 100);
  let iPrima = -1, iUltima = -1;
  reali.forEach((m, i) => { if (m.saldo != null) { iUltima = i; if (m.data < OPZIONI.inizioDati) iPrima = i; } });
  if (iPrima >= 0) {
    const m = reali[iPrima];
    return { valore: m.saldo, data: m.data, come: `saldo scritto nell'estratto dopo l'ultima operazione del ${dataBreve(m.data)} (prima del ${INIZIO_TESTO})` };
  }
  if (iUltima >= 0) {
    const m = reali[iUltima];
    const dopo = reali.slice(0, iUltima + 1).filter(x => x.data >= OPZIONI.inizioDati);
    if (dopo.length) {
      const valore = (cent(m.saldo) - dopo.reduce((s, x) => s + cent(x.importo), 0)) / 100;
      return { valore, data: OPZIONI.inizioDati, come: `ricavato: saldo finale del ${dataBreve(m.data)} (${euro(m.saldo)}) meno le operazioni dal ${INIZIO_TESTO} (${dopo.length})` };
    }
  }
  return { valore: null, come: reali.length ? 'il file non riporta il saldo: non si può ricavare, lo puoi scrivere tu in «Home»' : 'nessun estratto caricato' };
}

// ---------- analisi completa ----------
export function analizza(stato, oggi = oggiISO()) {
  const movs = stato.movimenti;
  for (let i = movs.length - 1; i >= 0; i--) if (movs[i].resto) movs.splice(i, 1); // «Contanti non segnati» si ricalcola sempre
  const daIntesa = bonificiRicorrenti(movs);
  const mio = nomeTitolare(stato);
  // la stessa spesa su PayPal e su Trade Republic: conta solo la riga PayPal, l'altra diventa un trasferimento
  const { coppie, dubbi: doppie } = abbinaPayPal(movs, stato.rispostePayPal || {});
  const pagate = new Set([...coppie.values()].map(m => m.id));
  for (const m of movs) {
    if (m.fonte === 'paypal') { const t = coppie.get(m.id); if (t) m.gemella = { id: t.id, data: t.data, descr: t.descr, mcc: t.mcc, catManuale: t.catManuale }; else delete m.gemella; }
    classifica(m, stato.regole, stato.regoleEntrate, daIntesa, mio);
    if (pagate.has(m.id)) Object.assign(m, { gruppo: 'trasferimento', cat: TRASFERIMENTO, incerto: false, perche: 'pagata con PayPal: è già contata nella riga PayPal' });
  }
  // pagamenti Amazon collegati agli ordini: si sa cosa si è comprato, quindi niente domanda
  const comprati = abbinaAmazon(movs, stato.ordiniAmazon);
  for (const m of movs) {
    const l = comprati.get(m.id); if (!l) { delete m.comprato; continue; }
    m.comprato = l;
    if (m.gruppo === 'spesa' && !m.catManuale && ['Acquisti', DA_CONTROLLARE].includes(m.cat)) Object.assign(m, { cat: categoriaProdotti(l), incerto: false, perche: 'letto dalla mail del tuo ordine Amazon' });
  }
  // «Stipendio» è solo quello del datore di lavoro: una vecchia risposta su altri nomi vale come entrata normale
  for (const m of movs) if (m.gruppo === 'entrata' && m.cat === 'Stipendio' && !m.catManuale) m.cat = 'Entrate varie';
  const stip = trovaStipendio(movs, stato);
  const contanti = mesiContanti(movs, stato.conteContanti, (stato.file || []).map(f => f.copre || '').sort().pop() || null);
  movs.push(...righeResto(contanti));
  movs.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.ord || 0) - (b.ord || 0));
  const tutti = movs; // tutto quello che c'è sul telefono (banca dati)
  const archivio = tutti.filter(inArchivio);
  const dati = tutti.filter(m => !inArchivio(m)); // da qui in poi «movs» = solo i dati dal 1/11/2026
  // titoli nascosti (es. Liberty Media, mai comprato da Otto): fuori da investimenti, regali, totali e prezzi; restano solo nel saldo del conto
  const nasc = regolaNascosti(stato, tutti.filter(m => GRUPPI_POSIZIONE.has(m.gruppo)));
  for (const m of tutti) { if (GRUPPI_POSIZIONE.has(m.gruppo) && m.gruppo !== 'bonus' && nasc(m)) m.nascosto = true; else delete m.nascosto; }
  const movsInv = tutti.filter(m => !m.nascosto && (!inArchivio(m) || GRUPPI_POSIZIONE.has(m.gruppo))); // per gli investimenti contano anche gli acquisti prima del 1/11
  // il conto è quello di Trade Republic: le righe PayPal non ne cambiano saldo e periodo
  const realiTutti = tutti.filter(m => m.fonte !== 'manuale' && m.fonte !== 'paypal');
  const reali = dati.filter(m => m.fonte !== 'manuale' && m.fonte !== 'paypal');
  const fineDati = realiTutti.length ? realiTutti[realiTutti.length - 1].data : null;
  const inizioDati = reali.length ? reali[0].data : null;
  // spese fisse: si individuano su tutto l'archivio (serve la storia per capire cosa si ripete); si mostrano solo quelle ancora attive
  const fisse = trovaFisse(tutti.filter(m => m.fonte !== 'manuale'), fineDati);
  // spese grosse che tornano ogni 2, 3, 6 o 12 mesi: si mettono da parte un po' al mese e non pesano sul budget del mese in cui si pagano
  const grosse = speseGrosse(tutti, stato, fineDati, oggi);
  for (const m of tutti) if (grosse.pagate.has(m.id)) m.rada = true; else delete m.rada;
  const mesi = perMese(dati);
  const inv = investimenti(movsInv, stato.investCorretto || {});

  // saldo iniziale: il saldo del conto alle 00:00 del 1/11/2026
  let si = saldoIniziale(realiTutti);
  // il file (es. CSV) non ha saldi: il metodo più affidabile che resta è il saldo scritto da Otto, meno le operazioni da novembre fino a quella data
  const smi = stato.saldoManuale;
  if (si.valore == null && smi && smi.valore != null && smi.data) {
    const dopo = realiTutti.filter(x => x.data >= OPZIONI.inizioDati && x.data <= smi.data);
    si = { valore: Math.round((smi.valore * 100) - dopo.reduce((t, x) => t + Math.round(x.importo * 100), 0)) / 100, data: OPZIONI.inizioDati, come: `ricavato dal saldo che hai scritto tu il ${dataBreve(smi.data)} (${euro(smi.valore)}) meno le operazioni dal ${INIZIO_TESTO} (${dopo.length})` };
  }

  // saldo
  let saldoEstratto = null, dataSaldo = null;
  for (let i = realiTutti.length - 1; i >= 0; i--) if (realiTutti[i].saldo != null) { saldoEstratto = realiTutti[i].saldo; dataSaldo = realiTutti[i].data; break; }
  const manuali = dati.filter(m => m.fonte === 'manuale' && !m.contanti); // i contanti sono già usciti dal conto col prelievo
  let saldo = null, saldoNota = '';
  const sm = stato.saldoManuale;
  if (sm && (!dataSaldo || sm.data >= dataSaldo)) {
    saldo = sm.valore + somma(manuali.filter(m => m.il > sm.il).map(m => m.importo));
    saldoNota = `scritto da te il ${dataBreve(sm.data)}`;
  } else if (saldoEstratto != null) {
    saldo = saldoEstratto + somma(manuali.filter(m => m.data > dataSaldo).map(m => m.importo));
    saldoNota = `dall'estratto conto del ${dataBreve(dataSaldo)}` + (manuali.some(m => m.data > dataSaldo) ? ' + spese scritte da te' : '');
  }

  // ciclo (da stipendio a stipendio, altrimenti mese di calendario)
  const { inizio: inizioCiclo, fine: fineCiclo } = cicloDi(stip, oggi);
  const giorniRimasti = Math.max(1, giorniTra(oggi, fineCiclo));
  const lungCiclo = Math.max(1, giorniTra(inizioCiclo, fineCiclo));

  // medie (ultimi 6 mesi completi con dati)
  const meseOggi = mese(oggi);
  const mesiCompleti = mesi.filter(r => r.mese < meseOggi && (!inizioDati || r.mese >= mese(OPZIONI.inizioDati)) && (!fineDati || r.mese < mese(fineDati) || fineDati >= piuGiorni(piuMesi(r.mese + '-01', 1, 1), -3))).slice(-6);
  const fisseMese = somma(fisse.filter(f => f.mesiPasso === 1).map(f => f.importo));
  const speseMedie = mesiCompleti.length ? somma(mesiCompleti.map(r => r.spese)) / mesiCompleti.length : 0;
  // le entrate si contano solo da novembre 2026: prima lo stipendio non passava da qui
  const mesiEntrate = mesiCompleti.filter(r => r.mese >= mese(INIZIO_STIPENDIO));
  const entrateMedie = mesiEntrate.length ? somma(mesiEntrate.map(r => r.entrate)) / mesiEntrate.length : 0;
  const entrateNote = mesiEntrate.length > 0;
  const investMedio = mesiCompleti.length ? somma(mesiCompleti.map(r => r.investito)) / mesiCompleti.length : 0;
  const variabiliMedie = Math.max(0, speseMedie - fisseMese);

  // obiettivo di risparmio del mese
  const imp = stato.impostazioni || {};
  const risparmioSuggerito = stip ? arrot(stip.importo * 0.2, 10) : arrot(Math.max(0, investMedio), 10);
  const risparmioMese = imp.risparmioMese != null && imp.risparmioMese !== '' ? Number(imp.risparmioMese) : risparmioSuggerito;
  const messoDaParte = somma(dati.filter(m => m.gruppo === 'investimento' && !m.nascosto && m.data >= inizioCiclo && m.data <= oggi).map(m => -m.importo));
  const risparmioMancante = Math.max(0, risparmioMese - messoDaParte);

  // soldi per oggi
  const daQuando = fineDati && fineDati < oggi ? fineDati : oggi;
  const scadenze = scadenzeTra(fisse.filter(f => f.mesiPasso === 1), saldoNota.startsWith('scritto') ? oggi : daQuando, fineCiclo);
  const fisseDaPagare = somma(scadenze.map(s => s.importo));
  let perGiorno = null, liberi = null;
  if (saldo != null) { liberi = saldo - fisseDaPagare - risparmioMancante - grosse.daTenere; perGiorno = Math.max(0, liberi) / giorniRimasti; }
  const spesoOggi = -somma(dati.filter(m => m.data === oggi && m.gruppo === 'spesa').map(m => m.importo));
  const spesoCiclo = -somma(dati.filter(m => m.data >= inizioCiclo && m.data <= oggi && m.gruppo === 'spesa').map(m => m.importo));

  return { movs: dati, tutti, archivio, movsInv, nasc, saldoIniz: si, stip, fisse, grosse, mesi, inv, saldo, saldoNota, saldoEstratto, dataSaldo, fineDati, inizioDati, inizioCiclo, fineCiclo, giorniRimasti, lungCiclo,
    fisseMese, speseMedie, entrateMedie, investMedio, variabiliMedie, risparmioMese, risparmioSuggerito, messoDaParte, risparmioMancante,
    scadenze, fisseDaPagare, perGiorno, liberi, spesoOggi, spesoCiclo, mesiCompleti, entrateNote, domande: analisiAttiva(stato) ? domande(dati) : [], doppie, coppie, pagate, contanti, copre: (stato.file || []).map(f => f.copre || '').sort().pop() || null, oggi, inizioArchivio: archivio.length ? archivio[0].data : null };
}

// Promemoria estratto (solo un promemoria, nessun accesso alla banca). Restituisce { testo } oppure null.
//  - dati fermi da piu di 35 giorni: «Dati fermi al <data>: carica l'estratto»
//  - dal 2 del mese, se mancano gli ultimi giorni del mese scorso: «Carica l'estratto di <mese>»
// Sparisce da solo appena l'estratto e' caricato (si guarda l'ultima data letta).
export function promemoriaEstratto(fineDati, oggi) {
  if (!fineDati || !oggi) return null;
  if (giorniTra(fineDati, oggi) > 45) return { testo: `Dati fermi al ${dataBreve(fineDati)}: carica l'estratto` };
  const ultimoScorso = piuGiorni(oggi.slice(0, 8) + '01', -1);
  if (Number(oggi.slice(8, 10)) >= 2 && fineDati < piuGiorni(ultimoScorso, -3))
    return { testo: `Quando arriva lo stipendio, carica l'estratto di ${nomeMese(ultimoScorso.slice(0, 7)).split(' ')[0].toLowerCase()}`, nuovo: true };
  return null;
}
// ---------- avvisi di oggi ----------
export function avvisiDiOggi(A, stato) {
  const out = [], oggi = A.oggi;
  if (!A.fineDati) return out;
  const vecchi = giorniTra(A.fineDati, oggi);
  if (vecchi > 35) out.push({ liv: 'attenzione', titolo: 'Carica l\'estratto conto nuovo', testo: `Gli ultimi dati sono del ${dataBreve(A.fineDati)} (${vecchi} giorni fa): i conti di oggi sono meno precisi.` });
  else if (dataDi(oggi).getDate() <= 7 && mese(A.fineDati) < mese(piuMesi(oggi.slice(0, 8) + '01', -1, 1)))
    out.push({ liv: 'info', titolo: 'È uscito l\'estratto conto del mese scorso', testo: 'Quando vuoi, scaricalo da Trade Republic e caricalo qui (Dati → Carica).' });

  // stipendio
  if (A.stip && A.stip.trovato) {
    const ultimoVero = A.stip.ultimo, fa = giorniTra(ultimoVero, oggi);
    if (fa >= 0 && fa <= 5) {
      const resto = Math.max(0, A.stip.importo - A.risparmioMese - A.fisseMese);
      out.push({ liv: 'buono', titolo: `È arrivato lo stipendio (${euro(A.stip.importo)})`, piano: true,
        testo: `Piano per questo mese: 1) metti da parte subito ${euro(A.risparmioMancante)} ` +
          `(lo fai tu nell'app Trade Republic, per esempio con un piano di accumulo il giorno dopo lo stipendio); ` +
          `2) lascia ${euro(A.fisseDaPagare)} per le spese fisse che devono ancora arrivare; ` +
          `3) il resto sono circa ${euro(resto / (A.lungCiclo / 7))} a settimana. Nei primi giorni vai piano: è lì che il mese si decide.` });
    }
  } else if (!A.stip) {
    out.push({ liv: 'info', titolo: 'Stipendio non ancora trovato', testo: 'Lo cerco da novembre 2026 (prima arrivava su Intesa). Quando caricherai l\'estratto conto con il bonifico del tuo datore di lavoro lo riconoscerò da solo. Intanto il periodo è il mese di calendario.' });
  }

  // ritmo di spesa nel ciclo
  if (A.stip && A.spesoCiclo > 0) {
    const budgetVariabile = Math.max(0, A.stip.importo - A.risparmioMese - A.fisseMese);
    const passati = Math.max(1, giorniTra(A.inizioCiclo, oggi) + 1);
    const atteso = budgetVariabile * passati / A.lungCiclo;
    const spesoVariabile = A.spesoCiclo - somma(A.movs.filter(m => m.data >= A.inizioCiclo && m.gruppo === 'spesa' && A.fisse.some(f => f.chiave === chiaveSerie(m.descr))).map(m => -m.importo));
    if (budgetVariabile > 0 && spesoVariabile > atteso * 1.2 && spesoVariabile - atteso > 30)
      out.push({ liv: 'attenzione', titolo: 'Stai spendendo più in fretta del previsto', testo: `In ${passati} giorni hai speso ${euro(spesoVariabile)} in spese non fisse; a questo punto del mese sarebbero ${euro(atteso)}.` });
  }

  // scadenze vicine
  const prossime = scadenzeTra(A.fisse, piuGiorni(oggi, -1), piuGiorni(oggi, 8));
  if (prossime.length) out.push({ liv: 'info', titolo: `Scadenze nei prossimi 7 giorni: ${euro(somma(prossime.map(s => s.importo)))}`,
    testo: prossime.map(s => `${dataBreve(s.data)} ${s.nome} ${euro(s.importo)}`).join(' · ') });
  for (const f of A.fisse.filter(f => f.aumento > 0 && f.dataCambio && giorniTra(f.dataCambio, A.fineDati) <= 130))
    out.push({ liv: 'attenzione', titolo: `${f.nome} è aumentato`, testo: `Dal ${dataBreve(f.dataCambio)} costa ${euro(f.importo)} invece di ${euro(f.prima)} (${euro(f.aumento * 12 / f.mesiPasso)} in più all'anno). Ti serve ancora?` });

  // spese insolite
  for (const s of speseInsolite(A.movs.filter(m => m.fonte !== 'manuale'), A.fineDati, 30, new Set(A.fisse.map(f => f.chiave))).slice(0, 3))
    out.push({ liv: 'attenzione', titolo: `Spesa insolita: ${nomeBello(s.m.descr)} ${euro(-s.m.importo)}`, testo: `Il ${dataBreve(s.m.data)}: ${s.motivo}. Se era prevista, nessun problema.` });

  if (A.perGiorno != null && A.liberi < 0) out.push({ liv: 'attenzione', titolo: 'Mese tirato', testo: `Dopo le spese fisse e il risparmio mancano ${euro(-A.liberi)} fino al prossimo stipendio.` });
  return out;
}

// ---------- formati ----------
const F_EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
const F_EURO0 = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const euro = (n, zero) => (zero ? F_EURO0 : F_EURO).format(Number(n) || 0);
const MESI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MESI_LUNGHI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export function dataBreve(iso) { if (!iso) return '—'; const d = dataDi(iso); return d.getDate() + ' ' + MESI[d.getMonth()]; }
export function dataLunga(iso) { if (!iso) return '—'; const d = dataDi(iso); return d.getDate() + ' ' + MESI_LUNGHI[d.getMonth()] + ' ' + d.getFullYear(); }
export function nomeMese(k, corto) { const [a, m] = k.split('-').map(Number); return (corto ? MESI[m - 1] : MESI_LUNGHI[m - 1]) + (corto ? ' ' + String(a).slice(2) : ' ' + a); }
