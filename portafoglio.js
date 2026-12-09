// Investimenti: quote, costo, guadagni e valore. Solo calcoli sul telefono.
// Per le crypto il prezzo arriva da prezzi.js, per ETF e azioni da titoli.js (codice personale); altrimenti il valore lo scrive il proprietario.
'use strict';
import { mese, giorniTra, piuMesi, piuGiorni, classifica, nomeTitolo } from './motore.js';
import { cryptoDi, vecchio } from './prezzi.js';
import { vecchio as titoloVecchio } from './titoli.js';

export const GIORNI_VECCHIO = 35;
export const SCARTO_MAX = 0.3;
const POCO = 1e-6;

// Quote di un movimento: dalla colonna del CSV, oppure da «quantity: x» nella descrizione. null = non indicate.
export function quoteDi(m) {
  if (m.quote > 0) return m.quote;
  const t = String(m.descr || '').match(/(?:quantity|quantità|quantita|stück)\s*:?\s*(\d+(?:\.\d+)?)/i);
  return t && Number(t[1]) > 0 ? Number(t[1]) : null;
}

// Una posizione (fondo): costo medio, guadagno incassato con le vendite, commissioni e tasse.
export function posizione(p) {
  const movs = [...p.movs].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.ord || 0) - (b.ord || 0));
  let quote = 0, costo = 0, comprato = 0, incassato = 0, realizzato = 0, commissioni = 0, tasse = 0, completo = true, ultimoPrezzo = null;
  const passi = [];
  for (const m of movs) {
    const q = quoteDi(m), comm = -(m.comm || 0), tassa = -(m.tasse || 0);
    commissioni += comm; tasse += tassa;
    const lordo = m.importo + tassa; // le tasse si contano a parte, le commissioni fanno parte del prezzo
    if (m.importo < 0) {
      comprato += -lordo; costo += -lordo;
      if (q) quote += q; else completo = false;
    } else {
      incassato += lordo;
      if (q && quote > POCO && q <= quote * 1.001 + POCO) {
        const parte = Math.min(1, q / quote), tolto = costo * parte;
        realizzato += lordo - tolto; costo -= tolto; quote -= q;
        if (quote <= POCO) { quote = 0; costo = 0; }
      } else completo = false;
    }
    if (q) ultimoPrezzo = { prezzo: m.prezzo > 0 ? m.prezzo : Math.abs(m.importo) / q, data: m.data };
    passi.push({ data: m.data, quote, costo, prezzo: ultimoPrezzo && ultimoPrezzo.prezzo });
  }
  return {
    chiave: p.chiave, isin: p.isin, nome: p.nome, pianoMese: p.pianoMese, acquisti: p.acquisti, vendite: p.vendite, ultimo: p.ultimo, corretto: p.corretto || null, automatico: p.automatico,
    // se Otto ha corretto la cifra, quella vale come «pagato» (le quote restano quelle lette)
    completo, quote: completo ? quote : null, costo: p.corretto ? Math.max(0, p.versato) : completo ? costo : Math.max(0, p.versato), comprato, incassato,
    realizzato: completo ? realizzato : null, prezzoMedio: completo && quote > POCO ? costo / quote : null,
    commissioni, tasse, ultimoPrezzo, passi, posseduto: completo ? quote > POCO : p.versato > 0.005
  };
}

// Controlli su un valore scritto a mano: vecchio, precedente a un'operazione, troppo lontano dall'ultimo prezzo.
function controlla(valore, il, oggi, ultimaOperazione, stima) {
  const avvisi = [];
  const giorno = il ? il.slice(0, 10) : null;
  if (!giorno) avvisi.push('Non so quando è stato scritto: ricontrollalo e premi Ok.');
  else if (giorniTra(giorno, oggi) > GIORNI_VECCHIO) avvisi.push('È vecchio di più di un mese: ricontrollalo.');
  if (giorno && ultimaOperazione > giorno) avvisi.push('Dopo averlo scritto ci sono stati acquisti o vendite: aggiornalo.');
  if (stima > 0 && Math.abs(valore / stima - 1) > SCARTO_MAX) avvisi.push('È molto diverso da quanto mi aspettavo guardando l\'ultimo prezzo delle tue operazioni: controlla di aver scritto la cifra giusta.');
  return avvisi;
}

export function portafoglio(A, stato, prezzi = {}, titoli = {}) {
  const tutte = A.inv.posizioni.map(posizione);
  const date = stato.valoriData || {};
  const aperte = tutte.filter(p => p.posseduto), chiuse = tutte.filter(p => !p.posseduto);
  for (const p of aperte) {
    const v = (stato.valori || {})[p.chiave];
    p.valore = v == null ? null : Number(v);
    p.valoreIl = date[p.chiave] || null;
    p.stima = p.quote && p.ultimoPrezzo ? p.quote * p.ultimoPrezzo.prezzo : null;
    p.avvisi = p.valore == null ? [] : controlla(p.valore, p.valoreIl, A.oggi, p.ultimo, p.stima);
    // crypto: quote × ultimo prezzo letto, salvo un valore scritto a mano più di recente
    p.crypto = cryptoDi(p);
    const z = p.crypto && p.quote ? prezzi[p.crypto] : null;
    p.auto = null;
    if (z && !(p.valore != null && p.valoreIl > z.il)) {
      p.auto = z; p.valore = p.quote * z.prezzo; p.valoreIl = z.il;
      p.avvisi = vecchio(z.il) ? ['Il prezzo ha più di 2 ore: controlla la connessione e riapri Soldi.'] : [];
    }
    // ETF e azioni: prezzo di chiusura del titolo scelto, salvo un valore scritto a mano più di recente
    const t = !p.crypto && p.quote ? titoli[p.chiave] : null;
    if (t && !(p.valore != null && p.valoreIl > t.il)) {
      if (p.ultimoPrezzo && Math.abs(t.prezzo / p.ultimoPrezzo.prezzo - 1) > SCARTO_MAX) {
        // probabilmente è il titolo sbagliato: meglio non usarlo
        p.avvisi = [...p.avvisi, 'Il prezzo trovato è molto diverso da quello delle tue operazioni: forse ho il titolo sbagliato, quindi non lo uso. Premi «Cambia titolo».'];
      } else {
        p.auto = t; p.valore = p.quote * t.prezzo; p.valoreIl = t.il;
        p.avvisi = titoloVecchio(t.il) ? ['Il prezzo ha diversi giorni: controlla la connessione e riapri Soldi.'] : [];
      }
    }
  }
  const somma = (l, f) => l.reduce((s, x) => s + (f(x) || 0), 0);
  const costo = somma(aperte, p => p.costo);
  // valore totale: il più recente tra il totale scritto e la somma dei fondi (se li hai scritti tutti)
  const fondi = aperte.length && aperte.every(p => p.valore != null)
    ? { valore: somma(aperte, p => p.valore), il: aperte.map(p => p.valoreIl || '').sort()[0] || null, auto: aperte.some(p => p.auto), avvisi: [...new Set(aperte.flatMap(p => p.avvisi))], come: 'fondi' } : null;
  const T = stato.valoreTotale;
  let totale = null;
  if (T && aperte.length) {
    const stima = aperte.every(p => p.stima != null) ? somma(aperte, p => p.stima) : null;
    totale = { valore: T.valore, il: T.il, avvisi: controlla(T.valore, T.il, A.oggi, aperte.map(p => p.ultimo).sort().pop(), stima), come: 'totale' };
  }
  const attuale = totale && (!fondi || totale.il >= (fondi.il || '')) ? totale : fondi;
  const guadagno = attuale ? attuale.valore - costo : null;
  const saveback = A.movsInv.filter(m => m.gruppo === 'bonus').reduce((s, m) => s + m.importo, 0);
  return {
    aperte, chiuse, costo, attuale, guadagno, percento: guadagno != null && costo > 0 ? guadagno / costo * 100 : null,
    investito: Math.max(0, A.inv.posizioni.reduce((s, p) => s + p.versato, 0)), comprato: somma(tutte, p => p.comprato), incassato: somma(tutte, p => p.incassato),
    realizzato: somma(tutte, p => p.realizzato), commissioni: somma(tutte, p => p.commissioni), tasse: somma(tutte, p => p.tasse),
    saveback, completo: tutte.every(p => p.completo), mesi: andamento(tutte, A.oggi), regali: A.inv.regali || []
  };
}

// Mese per mese: quanto hai pagato per quello che avevi e quanto valeva ai prezzi delle tue stesse operazioni (stima).
export function andamento(tutte, oggi) {
  const usabili = tutte.filter(p => p.completo && p.passi.length);
  if (!usabili.length || usabili.length !== tutte.length) return [];
  let k = mese(usabili.map(p => p.passi[0].data).sort()[0]);
  const out = [];
  while (k <= mese(oggi) && out.length < 240) {
    let costo = 0, valore = 0;
    for (const p of usabili) {
      const s = p.passi.filter(x => mese(x.data) <= k).pop();
      if (s) { costo += s.costo; valore += s.quote * (s.prezzo || 0); }
    }
    out.push({ mese: k, costo, valore });
    k = mese(piuMesi(k + '-01', 1, 1));
  }
  return out;
}

// «Cosa noto»: solo fatti e spiegazioni. Nessuna indicazione su cosa comprare o vendere.
export function cosaNoto(P, A, euro) {
  const out = [];
  const dice = (titolo, testo) => out.push({ titolo, testo });
  const pct = x => Math.round(x) + '%';
  if (P.aperte.length) {
    const conValori = P.aperte.every(p => p.valore != null);
    const di = p => conValori ? p.valore : p.costo;
    const tot = P.aperte.reduce((s, p) => s + di(p), 0);
    if (tot > 0) dice('Quanto pesa ogni fondo', [...P.aperte].sort((a, b) => di(b) - di(a)).map(p => `${p.nome}: ${pct(di(p) / tot * 100)}`).join(' · ') + (conValori ? ' (sul valore che hai scritto).' : ' (su quanto hai pagato).') + ' Più un fondo pesa, più il totale segue i suoi alti e bassi.');
  }
  // regolarità: mesi con almeno un acquisto negli ultimi 12 mesi finiti
  const acquisti = A.movsInv.filter(m => m.gruppo === 'investimento' && m.importo < 0);
  if (acquisti.length) {
    const fine = mese(A.fineDati || A.oggi), primo = mese(acquisti[0].data);
    const mesi = [];
    for (let i = 12; i >= 1; i--) { const k = mese(piuMesi(fine + '-01', -i, 1)); if (k >= primo) mesi.push(k); }
    if (mesi.length >= 2) {
      const con = mesi.filter(k => acquisti.some(m => mese(m.data) === k)).length;
      dice('Regolarità', `Hai comprato in ${con} degli ultimi ${mesi.length} mesi completi. Versare a intervalli fissi vuol dire comprare a volte a prezzi alti e a volte a prezzi bassi.`);
    }
  }
  dice('Commissioni e tasse finora', `Sugli acquisti e sulle vendite: commissioni ${euro(P.commissioni)}, tasse ${euro(P.tasse)}. Sono soldi che riducono il risultato.`);
  if (P.saveback > 0) dice('Bonus Saveback', `Hai ricevuto ${euro(P.saveback)} di bonus da Trade Republic. Quello che viene investito è già dentro gli acquisti.`);
  const investito = P.attuale ? P.attuale.valore : P.costo;
  if (A.saldo != null && A.saldo + investito > 0) dice('Investito e contanti', `Sul conto ci sono ${euro(A.saldo)} e negli investimenti ${euro(investito)}: è investito il ${pct(investito / (A.saldo + investito) * 100)} del totale dei due. I soldi sul conto non cambiano di valore con i mercati; quelli investiti sì.`);
  else dice('Investito e contanti', 'Per confrontarli mi serve il saldo del conto: puoi scriverlo in «Oggi».');
  dice('Guadagno incassato e non incassato', `Incassato è quello delle vendite già fatte${P.completo ? ` (finora ${euro(P.realizzato)})` : ''}. Non incassato è quello di ciò che possiedi ancora: sale e scende finché non vendi.`);
  dice('Da ricordare', 'Come è andata in passato non garantisce come andrà in futuro. Si può anche perdere.');
  return out;
}

// «Cosa ho letto»: ultima data, acquisti e vendite, euro investiti, titoli trovati, regali/bonus. Funziona sia sulle righe appena lette sia su quelle salvate.
export function riepilogoTitoli(movs, nonCapite = [], ultimaFile = null) {
  let ultima = ultimaFile || null, nA = 0, nV = 0, eA = 0, eV = 0;
  const tit = new Map(), regali = [];
  for (const m of movs) {
    if (m.fonte === 'manuale') continue;
    if (m.data && (!ultima || m.data > ultima)) ultima = m.data;
    const gruppo = m.gruppo || classifica({ ...m }, {}, {}, new Set(), null).gruppo;
    const tipo = m.genere === 'acquisto' || m.genere === 'vendita' || m.genere === 'regalo' ? m.genere
      : gruppo === 'investimento' ? (m.importo < 0 ? 'acquisto' : 'vendita') : gruppo === 'regalo' ? 'regalo' : null;
    if (!tipo) continue;
    const isin = m.isin || (String(m.descr || '').match(/\b([A-Z]{2}[A-Z0-9]{9}\d)\b/) || [])[1] || null;
    const nome = nomeTitolo({ ...m, isin }) || m.tipo || 'Titolo';
    const k = isin || nome.toLowerCase();
    if (tipo === 'regalo') { regali.push({ nome, isin, euro: Math.abs(m.importo) || m.valore || 0, data: m.data, tipoTR: m.tipoTR || m.tipo || '', nota: m.nota || '', probabile: false }); continue; }
    if (!tit.has(k)) tit.set(k, { nome, isin, nA: 0, nV: 0, eA: 0, eV: 0, piano: false });
    const t = tit.get(k), e = Math.abs(m.importo);
    if (tipo === 'acquisto') { t.nA++; t.eA += e; if (/piano|savings|sparplan|saveback|round/i.test((m.tipo || '') + ' ' + (m.descr || ''))) t.piano = true; } else { t.nV++; t.eV += e; }
  }
  const titoli = [];
  for (const t of tit.values()) {
    if (t.nA === 1 && !t.nV && t.eA < 1 && !t.piano) { regali.push({ nome: t.nome, isin: t.isin, euro: t.eA, data: null, tipoTR: '', nota: '', probabile: true }); continue; }
    nA += t.nA; nV += t.nV; eA += t.eA; eV += t.eV; titoli.push(t);
  }
  return { ultima, nA, nV, eA, eV, titoli, regali, nonCapite };
}
