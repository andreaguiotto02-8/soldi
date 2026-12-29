// Fisse e abbonamenti (v1.18.0, riconoscimento più largo dalla v1.20.0): trova i pagamenti che tornano a cadenza regolare in TUTTO l'estratto.
// Solo fatti letti dai movimenti già sul telefono: niente rete, niente consigli, niente domande a Otto.
// Il nome del negozio si legge «largo»: maiuscole, codici, numeri, PayPal/Revolut davanti non contano; conta la prima parola vera.
'use strict';
import * as M from './motore.js';

const mediana = v => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const somma = v => v.reduce((a, b) => a + b, 0);

// cadenze riconosciute: intervallo tipico in giorni (largo: 28-35 giorni, mesi con 28/31, festivi), quante volte l'anno, quante occorrenze servono per essere sicuri
const CADENZE = [
  { id: 'sett', nome: 'ogni settimana', da: 6, a: 8, anno: 52, giorni: 7, min: 5 },
  { id: '2sett', nome: 'ogni 2 settimane', da: 13, a: 15, anno: 26, giorni: 14, min: 4 },
  { id: 'mese', nome: 'ogni mese', da: 25, a: 37, anno: 12, mesi: 1, min: 3 },
  { id: '2mesi', nome: 'ogni 2 mesi', da: 55, a: 67, anno: 6, mesi: 2, min: 3 },
  { id: '3mesi', nome: 'ogni 3 mesi', da: 82, a: 100, anno: 4, mesi: 3, min: 3 },
  { id: '6mesi', nome: 'ogni 6 mesi', da: 165, a: 200, anno: 2, mesi: 6, min: 2 },
  { id: 'anno', nome: 'ogni anno', da: 340, a: 390, anno: 1, mesi: 12, min: 2 }
];

const QUOTIDIANE = new Set(['Spesa alimentare', 'Ristoranti e bar', 'Carburante', 'Vizi', 'Trasporti', 'Salute', 'Acquisti', 'Abbigliamento', 'Cura personale']);

// Parole che non dicono chi è il negozio.
const RUMORE = new Set(['pagamento', 'payment', 'pos', 'carta', 'card', 'via', 'bonifico', 'bonifici', 'sepa', 'entrata', 'uscita', 'from', 'incoming', 'outgoing',
  'transfer', 'ordine', 'disposizione', 'istantaneo', 'instant', 'von', 'uberweisung', 'www', 'com', 'the', 'del', 'della', 'per', 'ref', 'riferimento', 'addebito',
  'sdd', 'rid', 'mandato', 'recurring', 'ricorrente', 'abbonamento', 'subscription', 'europe', 'europa', 'international', 'ltd', 'limited', 'srl', 'spa', 'gmbh',
  'inc', 'sarl', 'acquisto', 'purchase', 'online', 'transazione', 'transaction', 'con', 'the', 'and', 'eur']);
// Intermediari che compaiono davanti al nome vero («PayPal *Spotify», «Revolut*1234 Netflix»).
const INTERMEDIARI = new Set(['paypal', 'revolut', 'sumup', 'zettle', 'stripe', 'squareup', 'klarna', 'satispay', 'nexi', 'pay']);
// Modi abbreviati di scrivere lo stesso negozio.
const ALIAS = { amzn: 'amazon', amzon: 'amazon', mktp: 'amazon' };
const ABBONAMENTO = /netflix|spotify|disney|dazn|prime ?video|amazon ?prime|youtube|apple\.com\/bill|icloud|google ?(one|storage)|chatgpt|openai|anthropic|claude\.ai|adobe|microsoft|office ?365|dropbox|audible|nordvpn|expressvpn|paramount|now ?tv|\bsky\b|vodafone|windtre|iliad|fastweb|palestra|assicuraz|insurance|canone|affitto|condomin|enel|plenitude|edison|a2a|abbonament|subscription/i;

// Che tipo di voce è (per dividerle in Home → Spese fisse): abbonamento, spesa fissa di casa/bollette/rate, altro che si ripete.
const CASA_RATE = /affitto|condomin|enel|plenitude|edison|a2a|hera|iren|acea|sorgenia|eni ?gas|bollett|acqua|\btari\b|\brata\b|rate\b|finanziam|mutuo|prestito|leasing|compass|findomestic|agos|cofidis|younited|assicuraz|insurance|polizza|vodafone|windtre|\btim\b|iliad|fastweb|ho\. ?mobile|kena|very ?mobile|telefon/i;
const ABBON = /netflix|spotify|disney|dazn|prime ?video|amazon ?prime|youtube|apple\.com|icloud|google ?(one|storage|play)|chatgpt|openai|anthropic|claude|adobe|microsoft|office ?365|xbox|playstation|nintendo|dropbox|audible|kindle|nordvpn|expressvpn|paramount|now ?tv|\bsky\b|timvision|crunchyroll|twitch|patreon|onlyfans|duolingo|palestra|gym|fitness|abbonament|subscription|membership/i;
export function tipoFissa(m) {
  const t = String(m.descr || '');
  if (m.cat === 'Casa e bollette' || CASA_RATE.test(t)) return 'casa';
  if (m.cat === 'Abbonamenti e app' || ABBON.test(t)) return 'abbonamento';
  return 'altro';
}
export const TIPI_FISSA = [['abbonamento', 'Abbonamenti'], ['casa', 'Spese fisse (affitto, bollette, rate)'], ['altro', 'Altro che si ripete']];

// Chiave «larga» del negozio: la prima parola vera, senza accenti, codici, numeri, domini, PayPal/Revolut davanti.
export function chiaveFissa(descr) {
  const s = String(descr || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/https?:\/\/\S+/g, ' ').replace(/\.(com|it|de|eu|net|org|co|uk|io)\b/g, ' ').replace(/[^a-z& ]+/g, ' ');
  let t = s.split(/\s+/).filter(p => p.length >= 3 && !RUMORE.has(p));
  const vero = t.filter(p => !INTERMEDIARI.has(p));
  if (vero.length) t = vero;
  const k = t.length ? t[0] : (M.chiaveEsercente(descr) || '?');
  return ALIAS[k] || k;
}

// prossimo addebito stimato: il primo giorno della serie che non è prima di "da"
export function prossimoDopo(f, da) {
  let d = f.ultimo, giri = 0;
  const passo = () => f.giorni ? M.piuGiorni(d, f.giorni) : M.piuMesi(d, f.mesi, f.giorno);
  while (d < da && giri++ < 600) d = passo();
  if (d === f.ultimo) d = passo();
  return d;
}

// Somma i movimenti dello stesso giorno (due addebiti lo stesso giorno contano come uno).
function perGiorno(lista) {
  const l = [...lista].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0), giorni = [];
  for (const m of l) { const u = giorni[giorni.length - 1]; if (u && u.data === m.data) u.importo += -m.importo; else giorni.push({ data: m.data, importo: -m.importo, m }); }
  return giorni;
}

// Gruppi di importi vicini (±8%, almeno ±0,60 €): un abbonamento in mezzo ad acquisti sparsi dello stesso negozio.
function perImporto(lista) {
  const ord = [...lista].sort((a, b) => -a.importo - -b.importo), cl = [];
  for (const m of ord) {
    const v = -m.importo, u = cl[cl.length - 1];
    if (u && v - -u[0].importo <= Math.max(0.6, -u[0].importo * 0.08)) u.push(m); else cl.push([m]);
  }
  return cl.filter(c => c.length >= 2);
}

// Valuta una serie di giorni: restituisce la voce (certa o «forse») oppure null.
function valuta(giorni, id, fineDati) {
  if (giorni.length < 2) return null;
  const iv = []; for (let i = 1; i < giorni.length; i++) iv.push(M.giorniTra(giorni[i - 1].data, giorni[i].data));
  const med = mediana(iv);
  const cad = CADENZE.find(c => med >= c.da && med <= c.a);
  if (!cad) return null;
  // regolarità: quanti intervalli stanno vicini al tipico (±25%, almeno ±5 giorni); con 2 pagamenti c'è un solo intervallo e basta che sia in cadenza
  const vicini = iv.filter(x => Math.abs(x - med) <= Math.max(5, med * 0.25)).length;
  if (iv.length >= 3 && vicini / iv.length < 0.6) return null;
  if (iv.length === 2 && vicini < 2 && !CADENZE.find(c => Math.min(...iv) >= c.da && Math.max(...iv) <= c.a)) return null;
  const ult6 = giorni.slice(-6), imp6 = ult6.map(x => x.importo), med6 = mediana(imp6);
  const scarto = Math.max(...imp6.map(x => Math.abs(x - med6))) / (med6 || 1);
  const corta = cad.anno >= 26; // settimanale: solo importi quasi uguali, altrimenti è spesa casuale
  const ult = giorni[giorni.length - 1];
  const spesaComune = QUOTIDIANE.has(ult.m.cat); // supermercato, bar, benzina, farmacia...: fissa solo con importo identico
  let certa = giorni.length >= cad.min && scarto <= (corta ? 0.1 : 0.2);
  let forse = false;
  if (!certa) {
    if (corta) forse = giorni.length >= 3 && scarto <= 0.1;
    else forse = giorni.length >= 2 && scarto <= (giorni.length === 2 ? (cad.id === 'anno' ? 0.5 : 0.35) : 0.6);
  }
  if (spesaComune) {
    if (scarto > 0.01) return null;
    if (!certa) { forse = giorni.length >= 3; }
  }
  if (!certa && !forse) return null;
  const giorno = Math.round(mediana(ult6.map(x => M.dataDi(x.data).getDate())));
  const importo = ult.importo;
  // ultimo cambio di prezzo
  let prima = importo, dataCambio = null;
  for (let i = giorni.length - 2; i >= 0; i--) if (Math.abs(giorni[i].importo - importo) > 0.009) { prima = giorni[i].importo; dataCambio = giorni[i + 1].data; break; }
  const recente = dataCambio && fineDati && M.giorniTra(dataCambio, fineDati) <= 366;
  const aumento = recente && importo > prima * 1.03 + 0.009 ? importo - prima : 0;
  // fermo: nessun addebito da molto più del solito
  const sosta = fineDati ? M.giorniTra(ult.data, fineDati) : 0;
  const fermo = !!fineDati && sosta > Math.max(med * 1.6, med + 30);
  const base = { id, chiave: id, nome: M.nomeBello(ult.m.descr), cat: ult.m.cat, tipo: tipoFissa(ult.m), pagamenti: giorni.map(g => ({ data: g.data, importo: g.importo })), importo, cadenza: cad.id, freq: cad.nome, perAnno: cad.anno, giorni: cad.giorni || 0, mesi: cad.mesi || 0, giorno, ultimo: ult.data, dal: giorni[0].data, volte: giorni.length, certa, fermo, sosta, aumento, prima, dataCambio, nelMese: importo * cad.anno / 12, giorniUsati: giorni.map(g => g.data) };
  base.prossimo = fermo ? null : prossimoDopo(base, ult.data);
  return base;
}

// Restituisce { voci, candidati, nOperazioni, gruppi }.
export function analisiRicorrenti(movs, fineDati) {
  const gruppi = new Map(); let nOperazioni = 0;
  for (const m of movs) {
    if (m.gruppo !== 'spesa' || m.fonte === 'manuale' || m.cat === 'Contanti' || !(m.importo < 0)) continue;
    const k = chiaveFissa(m.descr); if (!k || k === '?') continue;
    nOperazioni++;
    if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(m);
  }
  const voci = [], candidati = [];
  for (const [k, lista] of gruppi) {
    let trovate = [];
    // 1) tutto il negozio insieme (regge gli aumenti di prezzo)
    const tutto = valuta(perGiorno(lista), k, fineDati);
    if (tutto && tutto.certa) trovate = [tutto];
    else {
      // 2) un abbonamento in mezzo ad altri acquisti dello stesso negozio: si separano per importo
      // (per spesa, bar, benzina, farmacia, acquisti: importi simili per caso non fanno un abbonamento mensile, valgono solo quelli semestrali o annuali)
      const comune = lista.some(m => QUOTIDIANE.has(m.cat));
      const sub = perImporto(lista).map(c => valuta(perGiorno(c), k + '#' + Math.round(-c[0].importo * 100), fineDati))  .filter(f => f && (!comune || f.cadenza === 'anno' || f.cadenza === '6mesi'));
      const sicure = sub.filter(f => f.certa);
      if (sicure.length) trovate = sicure;
      else if (tutto) trovate = [tutto];
      else if (sub.length) trovate = [sub.sort((a, b) => b.volte - a.volte)[0]];
    }
    voci.push(...trovate);
    if (!trovate.length) {
      const g = perGiorno(lista), ult = g[g.length - 1];
      if (g.length >= 2) candidati.push({ id: k, nome: M.nomeBello(ult.m.descr), volte: g.length, ultimo: ult.data, importo: ult.importo, medio: somma(g.map(x => x.importo)) / g.length, perche: 'Torna, ma senza un ritmo regolare.' });
      else if (ABBONAMENTO.test(String(ult.m.descr || ''))) candidati.push({ id: k, nome: M.nomeBello(ult.m.descr), volte: 1, ultimo: ult.data, importo: ult.importo, medio: ult.importo, perche: 'Visto una volta sola: di solito è un abbonamento.' });
    }
  }
  candidati.sort((a, b) => b.volte - a.volte || (a.ultimo < b.ultimo ? 1 : -1));
  return { voci: voci.sort((a, b) => b.nelMese - a.nelMese), candidati, nOperazioni, gruppi: gruppi.size };
}
export const trovaRicorrenti = (movs, fineDati) => analisiRicorrenti(movs, fineDati).voci;

// Calcola tutto quello che serve alla schermata e agli avvisi.
export function riepilogo(A, stato, oggi) {
  const nascoste = new Set(Object.keys(stato.fisseNascoste || {}));
  const an = analisiRicorrenti(A.tutti, A.fineDati);
  const tutte = an.voci.map(f => ({ ...f, nascosta: nascoste.has(f.id) }));
  // il prossimo addebito stimato non può essere nel passato: se i dati sono vecchi si va avanti nella serie
  for (const f of tutte) if (f.prossimo && f.prossimo < oggi) f.prossimo = prossimoDopo(f, oggi);
  const attive = tutte.filter(f => !f.nascosta);
  const sicure = attive.filter(f => f.certa && !f.fermo);
  const mensili = sicure.filter(f => f.cadenza === 'mese');
  const altre = sicure.filter(f => f.cadenza !== 'mese');
  const forse = attive.filter(f => !f.certa && !f.fermo);
  const ferme = attive.filter(f => f.fermo);
  const totaleMese = somma(sicure.map(f => f.nelMese));
  const stip = A.stip && A.stip.lista && A.stip.lista.length ? somma(A.stip.lista.map(x => x.importo)) / A.stip.lista.length : (A.stip && A.stip.importo) || null;
  const reali = A.tutti.filter(m => m.fonte !== 'manuale');
  const da = reali.length ? reali.map(m => m.data).sort()[0] : null, a = A.fineDati || null;
  const giaTrovati = new Set(tutte.map(f => f.id.split('#')[0]));
  return { tutte, mensili, altre, forse, ferme, nascoste: tutte.filter(f => f.nascosta), totaleMese, totaleMensili: somma(mensili.map(f => f.nelMese)), totaleAltre: somma(altre.map(f => f.nelMese)), stipendio: stip, resta: stip != null ? stip - totaleMese : null,
    candidati: an.candidati.filter(c => !giaTrovati.has(c.id)).slice(0, 12), nOperazioni: an.nOperazioni, periodo: { da, a, mesi: da && a ? Math.max(1, Math.round(M.giorniTra(da, a) / 30.4)) : 0 } };
}

// Avvisi per «Oggi»: prossimo addebito entro 5 giorni (solo fatti; voci nascoste e ferme escluse).
export function avvisiFisse(R, oggi) {
  const limite = M.piuGiorni(oggi, 5);
  return [...R.mensili, ...R.altre].filter(f => f.prossimo && f.prossimo >= oggi && f.prossimo <= limite)
    .sort((a, b) => a.prossimo < b.prossimo ? -1 : 1).map(f => ({ ...f, tra: M.giorniTra(oggi, f.prossimo) }));
}
