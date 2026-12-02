// Motore dell'app Soldi: categorie, stipendio, spese fisse, avvisi, calcoli.
// Tutto gira nel browser: nessun dato esce dal telefono.
'use strict';

export const CATEGORIE = [
  'Spesa alimentare', 'Ristoranti e bar', 'Trasporti', 'Casa e bollette', 'Abbonamenti e app',
  'Acquisti', 'Abbigliamento', 'Salute', 'Sport', 'Svago e viaggi', 'Cura personale',
  'Contanti', 'Bonifici inviati', 'Tasse e commissioni', 'Altro'
];
export const CAT_ENTRATE = ['Stipendio', 'Entrate varie', 'Rimborsi', 'Interessi e dividendi'];

// Parole chiave -> categoria (l'ordine conta: la prima che combacia vince).
const PAROLE = [
  ['Abbonamenti e app', ['netflix', 'spotify', 'disney', 'prime video', 'amazon prime', 'primevideo', 'apple.com', 'itunes', 'google play', 'youtube', 'dazn', 'now tv', 'playstation', 'xbox', 'steam', 'nintendo', 'chatgpt', 'openai', 'icloud', 'microsoft', 'adobe', 'audible', 'patreon', 'twitch', 'crunchyroll', 'paramount']],
  ['Casa e bollette', ['enel', 'a2a', 'hera', 'iren', 'edison', 'plenitude', 'sorgenia', 'acea', 'vodafone', 'tim', 'iliad', 'windtre', 'wind tre', 'fastweb', 'ho mobile', 'ho. mobile', 'very mobile', 'kena', 'sky', 'affitto', 'condominio', 'ikea', 'leroy merlin', 'brico']],
  ['Spesa alimentare', ['esselunga', 'conad', 'coop', 'lidl', 'carrefour', 'eurospin', 'pam', 'penny', 'aldi', 'iper', 'famila', 'despar', 'spar', 'tigros', 'bennet', 'naturasi', 'supermerc', 'alimentari', 'unes', 'crai', 'sigma', 'todis', 'in\'s', 'md spa', 'il gigante', 'basko', 'prix', 'panificio', 'macelleria', 'fruttivendolo']],
  ['Ristoranti e bar', ['glovo', 'deliveroo', 'just eat', 'justeat', 'mcdonald', 'burger king', 'kfc', 'starbucks', 'autogrill', 'bar', 'caffe', 'caffè', 'ristorante', 'pizzeria', 'trattoria', 'osteria', 'sushi', 'poke', 'roadhouse', 'old wild west', 'pub', 'kebab', 'gelateria', 'pasticceria', 'bistro', 'bistrot', 'paninoteca', 'piadineria', 'burger']],
  ['Trasporti', ['eni', 'q8', 'ip', 'tamoil', 'esso', 'shell', 'agip', 'carburant', 'benzin', 'trenitalia', 'italo', 'atm', 'atac', 'gtt', 'uber', 'freenow', 'free now', 'taxi', 'telepass', 'autostrad', 'parcheggi', 'easypark', 'ryanair', 'easyjet', 'ita airways', 'wizz', 'flixbus', 'bolt', 'lime', 'dott', 'trenord', 'tper']],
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
export function nomeBello(descr) {
  const s = String(descr || '').replace(RX_ISIN, '').replace(/\s+/g, ' ').trim();
  return s.length > 40 ? s.slice(0, 38) + '…' : s;
}

// ---------- classificazione ----------
export function classifica(m, regole) {
  const testo = (m.tipo || '') + ' ' + (m.descr || '');
  const isin = (testo.match(RX_ISIN) || [])[1] || null;
  m.isin = isin;
  if (RX_INVEST.test(testo) && (isin || /piano d|savings.?plan|sparplan|\btrade\b|commercio|handel|saveback|round.?up|arrotond|crypto|bitcoin/i.test(testo)) && !/carta|card|karte/i.test(m.tipo || '')) {
    m.gruppo = 'investimento'; m.cat = 'Investimenti'; return m;
  }
  if (m.importo > 0) {
    m.gruppo = 'entrata';
    if (RX_RENDITA.test(testo)) m.cat = 'Interessi e dividendi';
    else if (/carta|card|karte|rimbors|refund|storno/i.test(testo)) m.cat = 'Rimborsi';
    else m.cat = 'Entrate varie';
    if (m.catManuale && CAT_ENTRATE.includes(m.catManuale)) m.cat = m.catManuale;
    return m;
  }
  m.gruppo = 'spesa';
  if (m.catManuale) { m.cat = m.catManuale; return m; }
  const k = chiaveEsercente(m.descr);
  if (regole && regole[k]) { m.cat = regole[k]; return m; }
  if (RX_TASSE.test(testo) && !/carta|card/i.test(m.tipo || '')) { m.cat = 'Tasse e commissioni'; return m; }
  for (const [cat, rx] of RX_PAROLE) if (rx.test(m.descr || '') || (cat === 'Contanti' && rx.test(testo))) { m.cat = cat; return m; }
  if (/bonifico|trasferimento|transfer|überweisung|sepa/i.test(m.tipo || '')) { m.cat = 'Bonifici inviati'; return m; }
  m.cat = 'Altro'; return m;
}

// ---------- stipendio ----------
export function trovaStipendio(movs, imp) {
  const gruppi = new Map();
  for (const m of movs) {
    if (m.gruppo !== 'entrata' || m.importo < 400 || m.cat === 'Interessi e dividendi' || m.cat === 'Rimborsi') continue;
    const k = chiaveEsercente(m.descr); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(m);
  }
  let migliore = null;
  for (const [k, lista] of gruppi) {
    const med = mediana(lista.map(m => m.importo));
    const buoni = lista.filter(m => Math.abs(m.importo - med) <= med * 0.3);
    const mesi = new Set(buoni.map(m => mese(m.data)));
    if (mesi.size < 2) continue;
    const tot = somma(buoni.map(m => m.importo));
    if (!migliore || tot > migliore.tot) migliore = { k, lista: buoni, tot };
  }
  if (migliore) {
    const l = migliore.lista.sort((a, b) => a.data < b.data ? -1 : 1);
    const ultimo = l[l.length - 1];
    return {
      trovato: true, chiave: migliore.k, nome: nomeBello(ultimo.descr), importo: arrot(mediana(l.slice(-3).map(m => m.importo)), 1),
      giorno: Math.round(mediana(l.map(m => dataDi(m.data).getDate()))), ultimo: ultimo.data, volte: l.length
    };
  }
  if (imp && imp.stipendioImporto > 0 && imp.stipendioGiorno >= 1) {
    return { trovato: false, manuale: true, nome: 'Stipendio (scritto da te)', importo: Number(imp.stipendioImporto), giorno: Number(imp.stipendioGiorno), ultimo: null, volte: 0 };
  }
  return null;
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
    const k = chiaveEsercente(m.descr); if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(m);
  }
  const out = [];
  for (const [k, lista0] of gruppi) {
    if (lista0.length < 2) continue;
    const lista = [...lista0].sort((a, b) => a.data < b.data ? -1 : 1);
    const importi = lista.map(m => -m.importo);
    const med = mediana(importi);
    const tolleranza = ['Casa e bollette', 'Bonifici inviati'].includes(lista[0].cat) ? 0.35 : 0.2;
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
  const spese = movs.filter(m => m.gruppo === 'spesa' && !chiaviFisse.has(chiaveEsercente(m.descr)));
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
    if (simili.length >= 4 && imp >= 40 && imp > med * 3) motivo = `${Math.round(imp / med)} volte più del solito per ${m.cat.toLowerCase()}`;
    else if (nuovo && imp >= 150) motivo = 'spesa grande da un posto nuovo';
    if (motivo) out.push({ m, motivo });
  }
  return out.sort((a, b) => a.m.importo - b.m.importo).slice(0, 5);
}

// ---------- investimenti ----------
export function investimenti(movs) {
  const pos = new Map();
  const interessiMese = new Map();
  let interessiTot = 0, dividendiTot = 0;
  for (const m of movs) {
    if (m.gruppo === 'investimento') {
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
  // versato cumulato per mese
  const perMese = new Map();
  for (const m of movs) if (m.gruppo === 'investimento') perMese.set(mese(m.data), (perMese.get(mese(m.data)) || 0) - m.importo);
  const mesi = [...perMese.keys()].sort(); let cum = 0;
  const cumulato = mesi.map(k => ({ mese: k, valore: (cum += perMese.get(k)) }));
  return { posizioni, interessiTot, dividendiTot, interessiMese, cumulato };
}
function nomeTitolo(m) {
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
    if (!mesi.has(k)) mesi.set(k, { mese: k, entrate: 0, stipendio: 0, spese: 0, investito: 0, cat: {} });
    const r = mesi.get(k);
    if (m.gruppo === 'spesa') { r.spese += -m.importo; r.cat[m.cat] = (r.cat[m.cat] || 0) - m.importo; }
    else if (m.gruppo === 'entrata') { r.entrate += m.importo; if (m.cat === 'Stipendio') r.stipendio += m.importo; }
    else if (m.gruppo === 'investimento') r.investito += -m.importo;
  }
  return [...mesi.values()].sort((a, b) => a.mese < b.mese ? -1 : 1);
}

// ---------- analisi completa ----------
export function analizza(stato, oggi = oggiISO()) {
  const movs = stato.movimenti;
  for (const m of movs) classifica(m, stato.regole);
  const stip = trovaStipendio(movs, stato.impostazioni);
  if (stip && stip.trovato) for (const m of movs) if (m.gruppo === 'entrata' && chiaveEsercente(m.descr) === stip.chiave && Math.abs(m.importo - stip.importo) <= stip.importo * 0.3 && !m.catManuale) m.cat = 'Stipendio';
  movs.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.ord || 0) - (b.ord || 0));
  const reali = movs.filter(m => m.fonte !== 'manuale');
  const fineDati = reali.length ? reali[reali.length - 1].data : null;
  const inizioDati = reali.length ? reali[0].data : null;
  const fisse = trovaFisse(reali, fineDati);
  const mesi = perMese(movs);
  const inv = investimenti(movs);

  // saldo
  let saldoEstratto = null, dataSaldo = null;
  for (let i = reali.length - 1; i >= 0; i--) if (reali[i].saldo != null) { saldoEstratto = reali[i].saldo; dataSaldo = reali[i].data; break; }
  const manuali = movs.filter(m => m.fonte === 'manuale');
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
  const inizioCiclo = stip ? ultimoStipendioTeorico(stip, oggi) : oggi.slice(0, 8) + '01';
  const fineCiclo = stip ? prossimoStipendio(stip, oggi) : piuMesi(oggi.slice(0, 8) + '01', 1, 1);
  const giorniRimasti = Math.max(1, giorniTra(oggi, fineCiclo));
  const lungCiclo = Math.max(1, giorniTra(inizioCiclo, fineCiclo));

  // medie (ultimi 6 mesi completi con dati)
  const meseOggi = mese(oggi);
  const mesiCompleti = mesi.filter(r => r.mese < meseOggi && (!inizioDati || r.mese > mese(inizioDati)) && (!fineDati || r.mese < mese(fineDati) || fineDati >= piuGiorni(piuMesi(r.mese + '-01', 1, 1), -3))).slice(-6);
  const fisseMese = somma(fisse.map(f => f.importo / f.mesiPasso));
  const speseMedie = mesiCompleti.length ? somma(mesiCompleti.map(r => r.spese)) / mesiCompleti.length : 0;
  const entrateMedie = mesiCompleti.length ? somma(mesiCompleti.map(r => r.entrate)) / mesiCompleti.length : 0;
  const investMedio = mesiCompleti.length ? somma(mesiCompleti.map(r => r.investito)) / mesiCompleti.length : 0;
  const variabiliMedie = Math.max(0, speseMedie - fisseMese);

  // obiettivo di risparmio del mese
  const imp = stato.impostazioni || {};
  const risparmioSuggerito = stip ? arrot(stip.importo * 0.2, 10) : arrot(Math.max(0, investMedio), 10);
  const risparmioMese = imp.risparmioMese != null && imp.risparmioMese !== '' ? Number(imp.risparmioMese) : risparmioSuggerito;
  const messoDaParte = somma(movs.filter(m => m.gruppo === 'investimento' && m.data >= inizioCiclo && m.data <= oggi).map(m => -m.importo));
  const risparmioMancante = Math.max(0, risparmioMese - messoDaParte);

  // soldi per oggi
  const daQuando = fineDati && fineDati < oggi ? fineDati : oggi;
  const scadenze = scadenzeTra(fisse, saldoNota.startsWith('scritto') ? oggi : daQuando, fineCiclo);
  const fisseDaPagare = somma(scadenze.map(s => s.importo));
  let perGiorno = null, liberi = null;
  if (saldo != null) { liberi = saldo - fisseDaPagare - risparmioMancante; perGiorno = Math.max(0, liberi) / giorniRimasti; }
  const spesoOggi = -somma(movs.filter(m => m.data === oggi && m.gruppo === 'spesa').map(m => m.importo));
  const spesoCiclo = -somma(movs.filter(m => m.data >= inizioCiclo && m.data <= oggi && m.gruppo === 'spesa').map(m => m.importo));

  return { movs, stip, fisse, mesi, inv, saldo, saldoNota, saldoEstratto, dataSaldo, fineDati, inizioDati, inizioCiclo, fineCiclo, giorniRimasti, lungCiclo,
    fisseMese, speseMedie, entrateMedie, investMedio, variabiliMedie, risparmioMese, risparmioSuggerito, messoDaParte, risparmioMancante,
    scadenze, fisseDaPagare, perGiorno, liberi, spesoOggi, spesoCiclo, mesiCompleti, oggi };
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
    out.push({ liv: 'info', titolo: 'Stipendio non ancora trovato', testo: 'Quando arriverà su Trade Republic e caricherai l\'estratto conto, l\'app lo riconoscerà da sola (servono 2 mesi). Se vuoi, puoi scriverlo subito in Dati.' });
  }

  // ritmo di spesa nel ciclo
  if (A.stip && A.spesoCiclo > 0) {
    const budgetVariabile = Math.max(0, A.stip.importo - A.risparmioMese - A.fisseMese);
    const passati = Math.max(1, giorniTra(A.inizioCiclo, oggi) + 1);
    const atteso = budgetVariabile * passati / A.lungCiclo;
    const spesoVariabile = A.spesoCiclo - somma(A.movs.filter(m => m.data >= A.inizioCiclo && m.gruppo === 'spesa' && A.fisse.some(f => f.chiave === chiaveEsercente(m.descr))).map(m => -m.importo));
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
