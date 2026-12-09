// «Piano di accumulo»: strumento per capire. Fatti presi dai dati, esempi ipotetici e domande.
// Mai quale fondo scegliere o quanto versare. Tutto resta sul telefono (le risposte non vanno nemmeno nei consigli di Claude).
'use strict';
import * as M from './motore.js';
import { portafoglio, quoteDi } from './portafoglio.js';

export const RIGA_PAC = 'Questo strumento serve a capire, non è consulenza finanziaria.';

export const DOMANDE_PAC = [
  { id: 'obiettivo', titolo: 'Obiettivo', testo: 'A cosa ti servono questi soldi? Per esempio una cosa precisa, o solo metterli da parte per molto più avanti.', lezione: 'errori' },
  { id: 'tempo', titolo: 'Per quanto tempo', testo: 'Tra quanti anni pensi di averne bisogno? È il tuo «orizzonte di tempo».', lezione: 'tempo' },
  { id: 'emergenza', titolo: 'Fondo di emergenza', testo: 'Hai già dei soldi da parte, facili da prendere, per un imprevisto? Per quanti mesi di spese basterebbero?', lezione: 'emergenza' },
  { id: 'calo', titolo: 'Se il valore scende', testo: 'Se il valore scendesse del 20-30% (1.000 € diventano 800 o 700 €), cosa faresti? Come ti sentiresti?', lezione: 'rischio' },
  { id: 'costi', titolo: 'Costi', testo: 'Sai quanto costa ogni anno quello che compri, e quanto paghi per comprare e vendere?', lezione: 'costi' },
  { id: 'diversificazione', titolo: 'Diversificazione', testo: 'Sai cosa c\'è dentro ai tuoi fondi? Dipendono molto dalle stesse aziende, Paesi o settori?', lezione: 'diversificazione' },
  { id: 'prima', titolo: 'Se ti servono prima', testo: 'Se ti servissero i soldi prima del previsto, cosa faresti? Venderesti anche in perdita, o hai un\'altra riserva?', lezione: 'realizzato' }
];

const mediana = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const somma = (l, f) => l.reduce((s, x) => s + f(x), 0);

// Versamenti automatici del piano: acquisti «Piano di risparmio», senza quelli fatti con il bonus Saveback.
export function versamenti(A) {
  const piano = A.movsInv.filter(m => m.gruppo === 'investimento' && m.importo < 0 && /piano di risparmio|savings ?plan|sparplan/i.test((m.tipo || '') + ' ' + m.descr) && !/saveback|round.?up|arrotondament/i.test((m.tipo || '') + ' ' + m.descr));
  // il bonus Saveback viene investito con la stessa causale: lo riconosco perché ha la stessa cifra di un bonus ricevuto da poco
  const tolti = new Set();
  for (const b of A.movsInv.filter(m => m.gruppo === 'bonus' && m.importo > 0)) {
    const x = piano.find(m => !tolti.has(m) && Math.abs(-m.importo - b.importo) < 0.005 && Math.abs(M.giorniTra(b.data, m.data)) <= 7);
    if (x) tolti.add(x);
  }
  return { lista: piano.filter(m => !tolti.has(m)), saveback: tolti.size };
}

// Per ogni fondo: importo, ogni quanto e in che giorno, totale versato, numero di versamenti, prezzo medio.
export function mioPiano(A) {
  const { lista, saveback } = versamenti(A);
  const prendi = new Set(lista);
  const fondi = [];
  for (const p of A.inv.posizioni) {
    const l = p.movs.filter(m => prendi.has(m)).sort((a, b) => a.data < b.data ? -1 : 1);
    if (!l.length) continue;
    const ultimi = l.slice(-6);
    const passi = ultimi.slice(1).map((m, i) => M.giorniTra(ultimi[i].data, m.data)).filter(g => g > 0);
    const passo = passi.length ? mediana(passi) : null;
    const frequenza = passo == null ? null : passo <= 9 ? 'ogni settimana' : passo <= 20 ? 'ogni 2 settimane' : passo <= 45 ? 'ogni mese' : passo <= 135 ? 'ogni 3 mesi' : 'a intervalli lunghi';
    const ultimo = l[l.length - 1];
    const conQuote = l.filter(m => quoteDi(m));
    const quote = somma(conQuote, quoteDi);
    fondi.push({
      chiave: p.chiave, nome: p.nome, importo: -ultimo.importo, frequenza,
      giorno: passo != null && passo > 20 ? Math.round(mediana(ultimi.map(m => Number(m.data.slice(8, 10))))) : null,
      totale: -somma(l, m => m.importo), n: l.length, primo: l[0].data, ultimo: ultimo.data,
      prezzoMedio: conQuote.length === l.length && quote > 0 ? -somma(l, m => m.importo) / quote : null,
      fermo: passo != null && M.giorniTra(ultimo.data, A.fineDati || A.oggi) > passo * 1.6
    });
  }
  return { fondi: fondi.sort((a, b) => b.totale - a.totale), saveback };
}

// Quanto resta in media ogni mese. Le entrate contano solo da novembre 2026.
export function margine(A) {
  const mesiEntrate = A.mesiCompleti.filter(r => r.mese >= M.INIZIO_STIPENDIO.slice(0, 7));
  let entrate = null, fonte = null;
  if (mesiEntrate.length && A.entrateMedie > 0) { entrate = A.entrateMedie; fonte = 'entrate'; }
  else if (A.stip && A.stip.importo > 0) { entrate = A.stip.importo; fonte = A.stip.manuale ? 'scritto' : 'stipendio'; }
  const mesi = A.mesiCompleti.length;
  const spese = mesi ? A.speseMedie : null;
  const fisse = mesi ? Math.min(A.fisseMese, A.speseMedie) : null;
  return {
    entrate, fonte, mesi, mesiEntrate: mesiEntrate.length, spese, fisse, variabili: mesi ? spese - fisse : null,
    contanti: mesi ? somma(A.mesiCompleti, r => r.prelievi) / mesi : 0,
    resta: entrate != null && spese != null ? entrate - spese : null
  };
}

const dati = stato => (stato.pac = Object.assign({ mensile: null, anni: 10, fondi: [], risposte: {} }, stato.pac));

export function leggiPiano(stato, campi, scelti, numero) {
  const d = dati(stato);
  const m = numero(campi.mensile), a = numero(campi.anni);
  d.mensile = m == null || m <= 0 ? null : Math.min(100000, m);
  d.anni = a == null ? 10 : Math.round(Math.min(50, Math.max(1, a)));
  d.fondi = scelti;
}
export function scriviRisposta(stato, id, testo) {
  if (DOMANDE_PAC.some(q => q.id === id)) dati(stato).risposte[id] = String(testo).slice(0, 4000);
}

export function paginaPiano({ A, stato, euro, esc, scheda, riga }, scenari) {
  const d = dati(stato);
  const impara = (id, testo) => `<button class="btn" data-az="lezione" data-id="${id}">Lezione: ${testo}</button>`;
  const pct = t => String(t).replace('.', ',') + '%';
  const ci = stato.movimenti.length > 0;

  // 1. il mio piano ora
  const P = ci ? mioPiano(A) : { fondi: [], saveback: 0 };
  const quando = f => !f.frequenza ? 'un solo versamento finora' : f.frequenza + (f.giorno ? `, di solito intorno al giorno ${f.giorno}` : '');
  const ora = scheda('1. Il mio piano ora', (P.fondi.length
    ? P.fondi.map(f => `<h3>${esc(f.nome)}</h3>${riga('Ultimo versamento', `${euro(f.importo)} il ${M.dataLunga(f.ultimo)}`)}${riga('Ogni quanto', quando(f))}${riga('Versato in tutto', euro(f.totale))}${riga('Numero di versamenti', f.n)}${riga('Prezzo medio di una quota', f.prezzoMedio ? euro(f.prezzoMedio) : 'non calcolabile (mancano le quote)')}${f.fermo ? '<p class="nota">Negli ultimi tempi non vedo altri versamenti su questo fondo.</p>' : ''}`).join('')
      + `<p class="nota">Contati nei file caricati, dal ${M.dataLunga(P.fondi.map(f => f.primo).sort()[0])}. Solo i versamenti automatici.${P.saveback ? ` Ho lasciato fuori ${P.saveback} acquisti fatti con il bonus Saveback.` : ''}</p>`
    : `<p>Nei dati caricati non trovo versamenti automatici.</p>${ci ? '' : '<p class="piccolo">Carica il file di Trade Republic in <a href="#dati">Dati</a>.</p>'}`)
    + impara('pac', 'piano di accumulo'));

  // 2. pianificatore
  const elenco = ci ? portafoglio(A, stato) : { aperte: [] };
  const scelti = elenco.aperte.filter(p => d.fondi.includes(p.chiave));
  let effetto = '<p class="piccolo">Scrivi un importo per vedere gli esempi.</p>';
  if (d.mensile) {
    const r = scenari(d.mensile, d.anni, 4);
    effetto = `${riga('Verseresti in tutto', euro(r[0].versato, true))}
      ${r.map(x => riga(`Esempio ${x.nome.toLowerCase()} (${pct(x.tasso)} all'anno)`, `${euro(x.valore, true)} (${x.valore >= x.versato ? '+' : '−'}${euro(Math.abs(x.valore - x.versato), true)})`)).join('')}
      <p class="nota">Sono <b>esempi didattici con numeri inventati, non previsioni</b>. Tra parentesi la differenza rispetto al versato. Il rendimento è immaginato uguale ogni anno: nella realtà va su e giù e può andare peggio dell'esempio difficile. Non conto costi, tasse e inflazione.</p>
      ${scelti.length ? `<h3>I fondi che hai segnato</h3><ul class="punti">${scelti.map(p => `<li><b>${esc(p.nome)}</b>: finora pagato ${euro(p.costo)}${p.prezzoMedio ? `, prezzo medio ${euro(p.prezzoMedio)}` : ''}</li>`).join('')}</ul><p class="nota">Gli esempi sono gli stessi qualunque fondo segni: non dicono come andrà un fondo in particolare. Come dividere l'importo lo decidi tu.</p>` : ''}`;
  }
  const piano = scheda('2. Pianificatore', `<form data-form="pac" class="form griglia2">
      <label>Importo al mese (€)<input name="mensile" inputmode="decimal" value="${d.mensile ? String(d.mensile).replace('.', ',') : ''}"></label>
      <label>Per quanti anni<input name="anni" inputmode="numeric" value="${d.anni}"></label>
      ${elenco.aperte.length ? `<fieldset class="pac-fondi"><legend>I tuoi fondi (facoltativo)</legend>${elenco.aperte.map(p => `<label><input type="checkbox" name="fondo" value="${esc(p.chiave)}"${d.fondi.includes(p.chiave) ? ' checked' : ''}> ${esc(p.nome)}</label>`).join('')}</fieldset>` : ''}
      <button class="btn pri">Mostra</button></form>${effetto}${impara('tempo', 'tempo e interesse composto')}${impara('rischio', 'rischio')}`);

  // 3. quanto mi resta
  const g = ci ? margine(A) : null;
  let resta;
  if (!g || g.spese == null) resta = '<p>Per questo conto serve almeno un mese intero di movimenti caricati.</p>';
  else {
    const speseRighe = `${riga('Spese fisse (media al mese)', euro(g.fisse))}${riga('Altre spese (media al mese)', euro(g.variabili))}`;
    const base = `<p class="nota">Spese: media di ${g.mesi === 1 ? '1 mese intero' : g.mesi + ' mesi interi'} caricati.${g.contanti > 0.5 ? ` Non sono contati i contanti prelevati: in media ${euro(g.contanti)} al mese.` : ''} Le spese pagate da altri conti non le vedo.</p>`;
    if (g.entrate == null) resta = `${speseRighe}<p>Non ho ancora entrate da novembre 2026, quindi non posso dire quanto resta. Puoi scrivere lo stipendio in <a href="#dati">Dati</a>.</p>${base}`;
    else {
      const da = g.fonte === 'entrate' ? `Entrate vere: media di ${g.mesiEntrate === 1 ? '1 mese' : g.mesiEntrate + ' mesi'} da novembre 2026.` : g.fonte === 'scritto' ? 'Entrate: lo stipendio che hai scritto tu.' : 'Entrate: lo stipendio trovato nei movimenti.';
      let confronto = '<p class="piccolo">Scrivi un importo nel pianificatore per confrontarlo con questo margine.</p>';
      if (d.mensile) confronto = g.resta > 0
        ? `<p>${euro(d.mensile)} al mese sono il <b>${Math.round(d.mensile / g.resta * 100)}%</b> di quello che in media resta.${d.mensile > g.resta ? ' È più di quanto resta in media.' : ''}</p>`
        : `<p>In media non resta niente: ${euro(d.mensile)} al mese non si può esprimere in percentuale di questo margine.</p>`;
      resta = `${riga('Entrate (al mese)', euro(g.entrate))}${speseRighe}${riga('Resta in media', euro(g.resta), 'totale')}${confronto}<p class="nota">${da}${g.mesiEntrate < 3 ? ' I dati sono ancora pochi: la media può cambiare molto.' : ''}</p>${base}`;
    }
  }
  const margineScheda = scheda('3. Quanto mi resta', resta + impara('emergenza', 'fondo di emergenza'));

  // 4. domande
  const domande = scheda('4. Domande da farsi prima di decidere', `<p class="piccolo">Non ci sono risposte giuste. Quello che scrivi resta salvato solo su questo dispositivo (e nella tua copia di sicurezza).</p>`
    + DOMANDE_PAC.map((q, i) => `<div class="pac-domanda"><h3>${i + 1}. ${q.titolo}</h3><p class="piccolo">${q.testo}</p><textarea rows="3" maxlength="4000" data-pac="${q.id}" aria-label="La tua risposta: ${q.titolo}" placeholder="La tua risposta">${esc(d.risposte[q.id] || '')}</textarea>${impara(q.lezione, 'per capire')}</div>`).join(''));

  return `<p class="avvertenza">${RIGA_PAC}</p><button class="btn" data-az="pac-chiudi">‹ Torna a Impara</button>` + ora + piano + margineScheda + domande;
}
