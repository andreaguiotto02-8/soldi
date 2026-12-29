// «Controllo cifre»: dopo la lettura di un estratto ricontrolla i numeri per conto suo, in centesimi,
// senza fidarsi del giudizio del lettore. Non cambia né toglie niente: dice solo quali righe guardare.
'use strict';
import { chiaveEsercente, mese, nomeBello, nomeMese, euro, dataLunga, oggiISO, piuGiorni } from './motore.js';
import { NOMI_GENERE } from './trcsv.js';

const cent = n => Math.round(n * 100);
const mediana = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const testoDi = m => ((m.tipo || '') + ' ' + (m.descr || '')).toLowerCase();

// righe: TUTTE le righe lette (anche quelle dubbie), nell'ordine del file. info: saldi e periodo letti dal file.
// giaSalvati: movimenti caricati prima (per trovare righe entrate due volte da file diversi).
export function controllaCifre(righe, info = {}, giaSalvati = [], oggi = oggiISO()) {
  if (info.trcsv) return controllaCSV(righe, info, oggi);
  if (info.paypal) { // ogni riga ha il suo codice: restano da guardare solo quelle non lette
    const male = (info.scartate || []).map(x => ({ data: x.data, descr: nomeBello(x.descr), importo: x.importo, motivo: x.motivo }));
    return { stato: male.length ? 'guarda' : 'ok', righe: male.slice(0, 40), nRighe: male.length, voci: [{ nome: 'PayPal', esito: male.length ? 'guarda' : 'ok', testo: male.length ? `${male.length} righe da guardare.` : 'Ogni operazione ha il suo codice: nessuna contata due volte.' }] };
  }
  const voci = [], segnate = new Map();
  const segna = (m, motivo) => { const v = segnate.get(m) || []; v.push(motivo); segnate.set(m, v); };
  const voce = (nome, esito, testo) => voci.push({ nome, esito, testo });
  let l = righe.filter(m => m.data && m.importo != null);
  // file scritto dal più recente al più vecchio: si gira (non è un errore)
  let su = 0, giu = 0;
  for (let i = 1; i < l.length; i++) { if (l[i].data > l[i - 1].data) su++; else if (l[i].data < l[i - 1].data) giu++; }
  if (giu > su) l = [...l].reverse();
  const buoni = l.filter(m => !m.dubbio);

  // 1) saldo iniziale + movimenti = saldo finale
  const conSaldo = l.filter(m => m.saldo != null);
  const primo = l[0];
  const iniziale = info.saldoIniziale != null ? info.saldoIniziale : primo && primo.saldo != null ? (cent(primo.saldo) - cent(primo.importo)) / 100 : null;
  const finale = conSaldo.length ? conSaldo[conSaldo.length - 1].saldo : null;
  let quadra = null;
  if (iniziale == null || finale == null) voce('Saldo', 'nonposso', 'Il file non ha i saldi: non posso verificare che non manchi niente.');
  else {
    const diff = cent(finale) - cent(iniziale) - buoni.reduce((s, m) => s + cent(m.importo), 0);
    quadra = Math.abs(diff) <= 1 && !info.saldoFinaleDiverso && !info.saldoInizialeDiverso;
    voce('Saldo', quadra ? 'ok' : 'guarda', quadra
      ? `Saldo iniziale ${euro(iniziale)} + movimenti = saldo finale ${euro(finale)}.`
      : Math.abs(diff) > 1 ? `Saldo iniziale ${euro(iniziale)} + movimenti non dà il saldo finale ${euro(finale)}: differenza ${euro(Math.abs(diff) / 100)}.`
        : 'I saldi scritti nel riepilogo non coincidono con il primo o l\'ultimo movimento: potrebbe mancare qualcosa.');
  }
  // riga per riga: ogni importo deve spiegare il cambio di saldo
  const confermate = new Set();
  let prima = iniziale, rotte = 0;
  for (const m of l) {
    if (m.saldo == null) { prima = prima == null ? null : (cent(prima) + cent(m.importo)) / 100; continue; }
    if (prima != null) {
      const d = cent(m.saldo) - cent(prima);
      if (Math.abs(d - cent(m.importo)) <= 1) confermate.add(m);
      else { rotte++; segna(m, Math.abs(d + cent(m.importo)) <= 1 ? 'segno al contrario (entrata e uscita scambiate)' : `l'importo non spiega il cambio di saldo (${euro(d / 100)})`); }
    }
    prima = m.saldo;
  }

  // 2) importi fuori scala
  const med = mediana(l.map(m => Math.abs(m.importo)));
  const tutti = [...l, ...giaSalvati];
  let assurdi = 0;
  for (const m of l) {
    const v = Math.abs(m.importo);
    if (v < 1000 || v <= med * 15) continue;
    if (tutti.some(x => x !== m && (x.id == null || x.id !== m.id) && Math.sign(x.importo) === Math.sign(m.importo) && Math.abs(Math.abs(x.importo) - v) <= v * 0.3)) continue; // cifra che si è già vista (es. stipendio, affitto)
    assurdi++; segna(m, `cifra molto più grande del solito (di solito circa ${euro(med)})`);
  }
  voce('Importi', assurdi ? 'guarda' : 'ok', assurdi ? `${assurdi} ${assurdi === 1 ? 'cifra è molto più grande' : 'cifre sono molto più grandi'} delle altre.` : 'Nessuna cifra fuori scala.');

  // 3) date
  const per = info.periodo || {};
  let date = 0;
  for (let i = 0; i < l.length; i++) {
    const m = l[i];
    let perche = null;
    if (m.data > piuGiorni(oggi, 1)) perche = 'data nel futuro';
    else if (m.data < '2015-01-01') perche = 'data troppo vecchia';
    else if ((per.da && m.data < per.da) || (per.a && m.data > per.a)) perche = 'data fuori dal periodo dell\'estratto';
    else if (i > 0 && m.data < l[i - 1].data && (i + 1 >= l.length || l[i + 1].data >= l[i - 1].data)) perche = 'data fuori ordine';
    if (perche) { date++; segna(m, perche); }
  }
  voce('Date', date ? 'guarda' : 'ok', date ? `${date} ${date === 1 ? 'data non torna' : 'date non tornano'}.` : l.length ? `Tutte in ordine, dal ${dataLunga(l[0].data)} al ${dataLunga(l[l.length - 1].data)}.` : 'Nessuna data.');

  // 4) doppioni: stesso giorno + importo + descrizione
  const firma = m => m.data + '|' + cent(m.importo) + '|' + String(m.descr || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const gruppi = new Map();
  for (const m of l) { const f = firma(m); if (!gruppi.has(f)) gruppi.set(f, []); gruppi.get(f).push(m); }
  let doppi = 0, plausibili = 0;
  for (const g of gruppi.values()) {
    if (g.length < 2) continue;
    // plausibile: il saldo conferma ogni copia, oppure senza saldi è una piccola spesa (due caffè)
    if (g.every(m => confermate.has(m)) || (g.every(m => m.saldo == null) && Math.abs(g[0].importo) < 30 && g.length === 2)) { plausibili++; continue; }
    doppi++; for (const m of g.slice(1)) segna(m, 'possibile doppione (stesso giorno, cifra e descrizione)');
  }
  // la stessa operazione già caricata da un altro file (es. prima il CSV e poi il PDF)
  const ids = new Set(giaSalvati.map(m => m.id));
  const vecchi = new Map();
  for (const m of giaSalvati) { const k = m.data + '|' + cent(m.importo) + '|' + chiaveEsercente(m.descr); vecchi.set(k, (vecchi.get(k) || 0) + 1); }
  for (const m of buoni) {
    if (m.id != null && ids.has(m.id)) continue;
    const k = m.data + '|' + cent(m.importo) + '|' + chiaveEsercente(m.descr);
    if (vecchi.get(k) > 0) { vecchi.set(k, vecchi.get(k) - 1); doppi++; segna(m, 'forse già caricata con un altro file'); }
  }
  voce('Doppioni', doppi ? 'guarda' : 'ok', doppi ? `${doppi} ${doppi === 1 ? 'possibile doppione' : 'possibili doppioni'}.` : plausibili ? `Nessuno strano (${plausibili} righe uguali ma credibili).` : 'Nessun doppione.');

  // 5) segni
  let segni = 0;
  for (const m of l) {
    const t = testoDi(m);
    let perche = null;
    if (m.importo < 0 && /in entrata|incoming|inbound|stipendio|pagamento degli interessi|interest payment|\bdividend/.test(t) && !/impost|tax|steuer|ritenut|commission|fee/.test(t)) perche = 'sembra un\'entrata ma è segnata come uscita';
    else if (m.importo > 0 && /in uscita|outgoing|outbound|prelievo|savings plan execution|buy trade/.test(t) && !/rimbors|storno|refund/.test(t)) perche = 'sembra un\'uscita ma è segnata come entrata';
    if (perche) { segni++; segna(m, perche); }
  }
  const segniSaldo = [...segnate.values()].filter(v => v.some(x => x.startsWith('segno al contrario'))).length;
  voce('Entrate e uscite', segni || segniSaldo ? 'guarda' : 'ok', segni || segniSaldo ? 'Qualche riga potrebbe avere il segno sbagliato.' : 'I segni sono coerenti.');

  // 6) totali mese per mese contro il saldo
  if (iniziale == null || !conSaldo.length) voce('Mesi', 'nonposso', 'Senza saldi non posso confrontare i totali dei mesi.');
  else {
    const mesi = new Map();
    for (const m of l) { const k = mese(m.data); if (!mesi.has(k)) mesi.set(k, { somma: 0, fine: null }); const o = mesi.get(k); if (!m.dubbio) o.somma += cent(m.importo); if (m.saldo != null) o.fine = cent(m.saldo); }
    let inizio = cent(iniziale); const storti = [];
    for (const [k, o] of [...mesi].sort()) { const fine = o.fine != null ? o.fine : inizio + o.somma; if (Math.abs(inizio + o.somma - fine) > 1) storti.push(nomeMese(k)); inizio = fine; }
    voce('Mesi', storti.length ? 'guarda' : 'ok', storti.length ? `Non tornano con il saldo: ${storti.slice(0, 6).join(', ')}${storti.length > 6 ? '…' : ''}.` : `${mesi.size} ${mesi.size === 1 ? 'mese torna' : 'mesi tornano'} con il saldo.`);
  }
  if (rotte && !voci.some(v => v.esito === 'guarda')) voce('Righe', 'guarda', `${rotte} righe non tornano con il saldo.`);

  const elenco = [...segnate].map(([m, motivi]) => ({ data: m.data, descr: nomeBello(m.descr || m.tipo || 'Movimento'), importo: m.importo, motivo: motivi.join('; ') }));
  const daGuardare = elenco.length > 0 || voci.some(v => v.esito === 'guarda');
  const parziale = voci.some(v => v.esito === 'nonposso');
  return { stato: daGuardare ? 'guarda' : parziale ? 'parziale' : 'ok', voci, righe: elenco.slice(0, 40), nRighe: elenco.length };
}

// CSV di Trade Republic: il file non ha il saldo, quindi si controllano date, doppioni, importi e somme per tipo.
function controllaCSV(righe, info, oggi) {
  const voci = [], elenco = [];
  const voce = (nome, esito, testo) => voci.push({ nome, esito, testo });
  const riga = (m, motivo) => elenco.push({ data: m.data, descr: nomeBello(m.descr || 'Movimento'), importo: m.importo, motivo });
  for (const x of info.scartate || []) riga(x, x.motivo);
  for (const m of righe) if (m.dubbio) riga(m, m.dubbio);
  voce('Saldo', 'nonposso', 'Il file CSV non ha il saldo: il controllo «saldo iniziale + movimenti» non si può fare. Faccio gli altri.');
  let date = 0;
  for (const m of righe) if (m.data > piuGiorni(oggi, 1) || m.data < '2015-01-01') { date++; riga(m, m.data > oggi ? 'data nel futuro' : 'data troppo vecchia'); }
  const senzaData = (info.scartate || []).filter(x => !x.data).length;
  voce('Date', date || senzaData ? 'guarda' : 'ok', date || senzaData ? `${date + senzaData} date non tornano.` : `Tutte nel periodo dal ${dataLunga(info.periodo.da)} al ${dataLunga(info.periodo.a)}.`);
  const codici = righe.map(m => m.id).filter(Boolean), doppi = codici.length - new Set(codici).size;
  voce('Doppioni', doppi ? 'guarda' : 'ok', doppi ? `${doppi} operazioni ripetute.` : 'Ogni operazione ha il suo codice: nessuna contata due volte.' + (info.ripetute ? ` (${info.ripetute} ripetute nel file, tenute una volta.)` : ''));
  const med = mediana(righe.map(m => Math.abs(m.importo)));
  let strani = 0;
  for (const m of righe) {
    if (m.dubbio) continue;
    const v = Math.abs(m.importo);
    // solo carta e prelievi: bonifici e titoli possono essere grandi
    if ((m.genere === 'carta' || m.genere === 'prelievo') && v >= 1000 && v > med * 15) { strani++; riga(m, `cifra molto più grande del solito (di solito circa ${euro(med)})`); }
  }
  const male = strani + righe.filter(m => m.dubbio).length + (info.scartate || []).length - senzaData;
  voce('Importi', male ? 'guarda' : 'ok', male ? `${male} righe da guardare.` : 'Cifre, segni e valuta plausibili.');
  const tipi = new Map();
  for (const m of righe) if (!m.dubbio) { const t = tipi.get(m.genere) || { n: 0, c: 0 }; t.n++; t.c += cent(m.importo); tipi.set(m.genere, t); }
  voce('Somme per tipo', tipi.has('altro') ? 'guarda' : 'ok', [...tipi].map(([g, t]) => `${NOMI_GENERE[g]} (${t.n}) ${euro(t.c / 100)}`).join(' · '));
  const stato = elenco.length || voci.some(v => v.esito === 'guarda') ? 'guarda' : 'ok';
  return { stato, voci, righe: elenco.slice(0, 40), nRighe: elenco.length };
}
