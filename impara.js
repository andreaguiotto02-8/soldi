// «Impara»: lezioni, quiz, glossario, simulatore e proposta settimanale. Tutto sul telefono, niente viene inviato.
// Regola: solo spiegazioni e fatti. Mai cosa comprare o vendere, mai quale fondo scegliere.
'use strict';
import * as M from './motore.js';
import { portafoglio } from './portafoglio.js';
import { paginaPiano } from './pac.js';
import { LEZIONI, GLOSSARIO, CONTROLLATO } from './lezioni.js';

export const RIGA_FISSA = 'Questa sezione serve a imparare, non è consulenza finanziaria.';
export const OGNI_GIORNI = 7;

let aperta = null, piano = false, semplice = false, risposte = {}, cerca = '';
export function chiudiPiano() { piano = false; }
export function apriPiano() { piano = true; }
export function chiudiLezione() { aperta = null; semplice = false; risposte = {}; }

const dati = stato => (stato.impara = Object.assign({ lette: {}, proposta: null, spento: false, sim: null }, stato.impara));

// Al massimo una proposta ogni 7 giorni. Ritorna la lezione da mostrare (o null); «cambiato» = va salvata.
export function proposta(stato, oggi) {
  const d = dati(stato);
  if (d.spento) return { lezione: null, cambiato: false };
  let cambiato = false;
  if (!d.proposta || M.giorniTra(d.proposta.il, oggi) >= OGNI_GIORNI) {
    const l = LEZIONI.find(x => !d.lette[x.id]);
    if (l) { d.proposta = { id: l.id, il: oggi, chiusa: false }; cambiato = true; }
  }
  const p = d.proposta;
  return { lezione: p && !p.chiusa && !d.lette[p.id] ? LEZIONI.find(x => x.id === p.id) || null : null, cambiato };
}

// ---------- esempi presi dai dati di chi usa l'app (solo fatti) ----------
export function esempio(id, { A, stato, euro, esc }) {
  if (!stato.movimenti.length) return null;
  const P = portafoglio(A, stato);
  const nomi = l => l.map(p => `<b>${esc(p.nome)}</b>`).join(', ');
  const ha = P.aperte.length > 0;
  const elenco = l => `<ul class="punti">${l.map(t => `<li>${t}</li>`).join('')}</ul>`;
  const conValori = ha && P.aperte.every(p => p.valore != null);
  if (id === 'etf') return ha ? `Nei tuoi dati ${P.aperte.length === 1 ? 'c\'è 1 posizione' : 'ci sono ' + P.aperte.length + ' posizioni'}:${elenco(P.aperte.map(p => `<b>${esc(p.nome)}</b>${p.quote != null ? `: ${p.quote.toLocaleString('it-IT', { maximumFractionDigits: 4 })} quote` : ''}, pagate ${euro(p.costo)}`))}Se sono fondi, azioni o altro è scritto nei documenti di ciascuno.` : null;
  if (id === 'acc') {
    const acc = P.aperte.filter(p => /\(acc\)|\bacc\b|accumulat/i.test(p.nome)), dist = P.aperte.filter(p => /\(dist\)|\bdist\b|distribut/i.test(p.nome));
    if (!ha) return null;
    const t = [];
    if (acc.length) t.push(`Nel nome c'è «Acc»: ${nomi(acc)}.`);
    if (dist.length) t.push(`Nel nome c'è «Dist»: ${nomi(dist)}.`);
    const altri = P.aperte.filter(p => !acc.includes(p) && !dist.includes(p));
    if (altri.length) t.push(`Il nome non lo dice: ${nomi(altri)}. Lo trovi nel documento del prodotto.`);
    return t.join('<br>');
  }
  if (id === 'indice') return ha ? `I nomi dei tuoi investimenti: ${nomi(P.aperte)}. Il nome non basta per sapere cosa c'è dentro: cerca la scheda del fondo con il suo codice ISIN.` : null;
  if (id === 'rischio') {
    const l = P.aperte.map(p => { const x = p.passi.map(s => s.prezzo).filter(v => v > 0); return x.length > 1 && Math.max(...x) > Math.min(...x) ? `<b>${esc(p.nome)}</b>: nelle tue operazioni il prezzo di una quota è andato da ${euro(Math.min(...x))} a ${euro(Math.max(...x))}` : null; }).filter(Boolean);
    return l.length ? elenco(l) + 'Sono solo i prezzi dei giorni in cui hai fatto operazioni: nel mezzo può essere salito o sceso di più.' : null;
  }
  if (id === 'diversificazione') {
    const di = p => conValori ? p.valore : p.costo;
    const tot = P.aperte.reduce((s, p) => s + di(p), 0);
    return tot > 0 ? `Peso di ogni posizione ${conValori ? 'sul valore che hai scritto' : 'su quanto hai pagato'}:${elenco(P.aperte.map(p => `<b>${esc(p.nome)}</b>: ${Math.round(di(p) / tot * 100)}%`))}` : null;
  }
  if (id === 'costi') {
    if (!ha && !P.chiuse.length) return null;
    const val = P.attuale ? P.attuale.valore : P.costo;
    return `Nei file caricati: commissioni su acquisti e vendite <b>${euro(P.commissioni)}</b>, tasse su quelle operazioni <b>${euro(P.tasse)}</b>${vociTasse(A, euro)}.<br>Solo come calcolo: lo 0,2% di ${euro(val)} (${P.attuale ? 'il valore che hai scritto' : 'quanto hai pagato'}) è circa ${euro(val * 0.002)} all'anno. L'importo vero dipende dal valore alla data del calcolo.`;
  }
  if (id === 'pac') {
    const piani = P.aperte.filter(p => p.pianoMese > 0);
    return piani.length ? elenco(piani.map(p => `<b>${esc(p.nome)}</b>: circa ${euro(p.pianoMese)} al mese${p.prezzoMedio ? `, prezzo medio pagato ${euro(p.prezzoMedio)} a quota` : ''} (${p.acquisti} acquisti)`)) : null;
  }
  if (id === 'tempo') {
    const mese = P.aperte.reduce((s, p) => s + p.pianoMese, 0);
    return mese > 0 ? `Versi circa <b>${euro(mese)}</b> al mese: in 10 anni sono ${euro(mese * 120, true)} versati, prima di qualsiasi guadagno o perdita. Nel simulatore puoi provare le ipotesi.` : null;
  }
  if (id === 'tasse') return ha || P.chiuse.length ? `Nei file caricati le tasse su acquisti e vendite sono <b>${euro(P.tasse)}</b>${vociTasse(A, euro)}. Per sapere quanto è dovuto davvero fanno fede i documenti fiscali di Trade Republic.` : null;
  if (id === 'realizzato') {
    if (!ha && !P.chiuse.length) return null;
    return [P.completo ? `Incassato con le vendite finora: <b>${euro(P.realizzato)}</b>.` : 'L\'incassato non è calcolabile: mancano le quote di alcune operazioni.',
      P.guadagno != null ? `Non incassato (sul valore che hai scritto): <b>${euro(P.guadagno)}</b>.` : 'Per il non incassato serve il valore di oggi, che puoi scrivere in Investimenti.'].join('<br>');
  }
  if (id === 'inflazione') return A.saldo > 0 ? `Sul conto risultano ${euro(A.saldo)}. Se restassero fermi 10 anni con prezzi in salita del 2% all'anno (ipotesi), comprerebbero quanto circa ${euro(A.saldo / Math.pow(1.02, 10), true)} oggi. Non conto eventuali interessi.` : null;
  if (id === 'emergenza') return A.speseMedie > 0 ? `Le tue spese medie nei dati sono circa <b>${euro(A.speseMedie, true)}</b> al mese: 6 mesi sono ${euro(A.speseMedie * 6, true)}.${A.saldo > 0 ? ` Sul conto risultano ${euro(A.saldo)}, pari a circa ${(A.saldo / A.speseMedie).toFixed(1).replace('.', ',')} mesi di spese (non so se hai altri conti).` : ''}` : null;
  if (id === 'errori') {
    const v = A.movsInv.filter(m => m.gruppo === 'investimento' && m.importo > 0).length, c = A.movsInv.filter(m => m.gruppo === 'investimento' && m.importo < 0).length;
    return c ? `Nei file caricati: ${c} acquisti e ${v} vendite. È solo un conteggio: i numeri da soli non dicono perché.` : null;
  }
  return null;
}
function vociTasse(A, euro) {
  const t = A.movs.filter(m => m.genere === 'tassa');
  return t.length ? `; altre voci di tasse nel file (per esempio bollo o conguagli): ${t.length}, saldo <b>${euro(t.reduce((s, m) => s + m.importo, 0))}</b>` : '';
}

// ---------- simulatore: ipotesi, non previsioni ----------
export function scenari(mensile, anni, z) {
  return [['Prudente', Math.max(0, z - 2)], ['Medio', z], ['Difficile', z - 6]].map(([nome, tasso]) => {
    const serie = M.interesseComposto(0, mensile, tasso, anni);
    return { nome, tasso, versato: serie[serie.length - 1].versato, valore: serie[serie.length - 1].valore };
  });
}
export function leggiSimulatore(stato, campi, numero) {
  const lim = (v, min, max, se) => v == null ? se : Math.min(max, Math.max(min, v));
  dati(stato).sim = { mensile: lim(numero(campi.mensile), 0, 100000, 0), anni: Math.round(lim(numero(campi.anni), 1, 50, 10)), z: lim(numero(campi.z), -5, 12, 4) };
}

// ---------- pagina ----------
export function pagina(ctx) {
  const { stato, euro, scheda, riga, esc } = ctx;
  const d = dati(stato);
  const fissa = `<p class="avvertenza">${RIGA_FISSA}</p>`;
  const l = LEZIONI.find(x => x.id === aperta);
  if (l) return fissa + lezione(l, ctx, piano);
  if (piano) return paginaPiano(ctx, scenari);
  const invito = scheda('Piano di accumulo', `<p class="piccolo">Quattro passi per capire come si costruisce: il tuo piano di ora, gli esempi, quanto ti resta e le domande da farti.</p><button class="btn" data-az="pac-apri">Apri il piano</button>`, 'evidenza');
  const lette = LEZIONI.filter(x => d.lette[x.id]).length;
  const elenco = scheda('Lezioni', `<p class="piccolo">2-3 minuti l'una. Lette ${lette} di ${LEZIONI.length}.</p><ul class="lezioni">${LEZIONI.map((x, i) => `<li><button data-az="lezione" data-id="${x.id}"><span>${i + 1}. ${x.titolo}</span><i>${d.lette[x.id] ? '✓' : '›'}</i></button></li>`).join('')}</ul>`);
  const s = d.sim || { mensile: Math.round(portafoglio(ctx.A, stato).aperte.reduce((a, p) => a + p.pianoMese, 0)) || 100, anni: 10, z: 4 };
  const r = scenari(s.mensile, s.anni, s.z);
  const pct = t => String(t).replace('.', ',') + '%';
  const sim = scheda('Simulatore', `<p class="piccolo">«Se versassi una cifra al mese per alcuni anni…». Sono <b>esempi con numeri ipotetici, non previsioni</b>.</p>
    <form data-form="simulatore" class="form griglia2">
      <label>Al mese (€)<input name="mensile" inputmode="decimal" value="${String(s.mensile).replace('.', ',')}"></label>
      <label>Per quanti anni<input name="anni" inputmode="numeric" value="${s.anni}"></label>
      <label>Rendimento ipotetico all'anno (%)<input name="z" inputmode="decimal" value="${String(s.z).replace('.', ',')}"></label>
      <button class="btn pri">Calcola</button></form>
    <p class="piccolo">Versato in tutto: <b>${euro(r[0].versato, true)}</b></p>
    ${r.map(x => riga(`Esempio ${x.nome.toLowerCase()} (${pct(x.tasso)} all'anno)`, euro(x.valore, true))).join('')}
    <p class="nota">Il rendimento è immaginato uguale ogni anno: nella realtà va su e giù, e può andare peggio dell'esempio difficile. Non sono contati costi, tasse e inflazione.</p>`);
  const gloss = scheda('Glossario', `<label class="cerca">Cerca una parola<input type="search" data-cerca value="${esc(cerca)}" autocomplete="off"></label>
    <dl class="glossario">${GLOSSARIO.map(([p, t]) => `<div${trova(p + ' ' + t, cerca) ? '' : ' hidden'}><dt>${p}</dt><dd>${t}</dd></div>`).join('')}</dl><p class="nota" data-nessuna hidden>Nessuna parola trovata.</p>`);
  const avvisi = scheda('Proposta della settimana', `<p class="piccolo">Al massimo una volta a settimana ti propongo una lezione non ancora letta, dentro l'app (in «Oggi»). Niente notifiche sul telefono.</p>
    <button class="btn" data-az="impara-avvisi">${d.spento ? 'Riaccendi la proposta' : 'Spegni la proposta'}</button>`);
  return fissa + invito + elenco + sim + gloss + avvisi;
}

function lezione(l, ctx, dalPiano) {
  const { scheda } = ctx;
  const i = LEZIONI.indexOf(l), dopo = LEZIONI[i + 1];
  const es = esempio(l.id, ctx);
  const testo = (semplice ? l.semplice : l.testo).map(p => `<p>${p}</p>`).join('');
  const quiz = l.quiz.map(([d, r, ok, perche], q) => {
    const data = risposte[q];
    return `<div class="quiz"><p><b>${d}</b></p><div class="scelte">${r.map((t, k) => `<button class="btn${data != null && k === ok ? ' ok' : data === k ? ' ko' : ''}" data-az="quiz" data-q="${q}" data-k="${k}">${data != null && k === ok ? '✓ ' : data === k ? '✗ ' : ''}${t}</button>`).join('')}</div>${data != null ? `<p class="piccolo" role="status">${data === ok ? 'Giusto.' : 'Non proprio.'} ${perche}</p>` : ''}</div>`;
  }).join('');
  return `<button class="btn" data-az="impara-indice">‹ ${dalPiano ? 'Torna al piano di accumulo' : 'Tutte le lezioni'}</button>`
    + scheda(`${i + 1}. ${l.titolo}`, `${semplice ? '<p class="nota">Detto più semplice:</p>' : ''}${testo}
      <button class="btn" data-az="semplice">${semplice ? 'Torna alla spiegazione completa' : 'Non ho capito'}</button>`)
    + (es ? scheda(ctx.stato.demo ? 'Esempio con i dati finti' : 'Nei tuoi dati', `<div class="piccolo">${es}</div><p class="nota">Solo fatti: cosa fare lo decidi tu.</p>`) : '')
    + scheda('Mini-quiz', quiz)
    + scheda('', `<details class="aiuto"><summary>Fonti</summary><ul class="punti">${l.fonti.map(([n, u]) => `<li><a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a></li>`).join('')}</ul></details>
      <p class="nota">${l.legge ? `Dipende dalla legge: regole controllate il ${CONTROLLATO}.` : `Contenuti controllati il ${CONTROLLATO}.`}</p>
      ${dopo ? `<button class="btn pri grande" data-az="lezione" data-id="${dopo.id}">Ho letto: prossima lezione</button>` : ''}
      <button class="btn grande" data-az="letta">Ho letto: torna ${dalPiano ? 'al piano di accumulo' : "all'elenco"}</button>`);
}

// Ritorna true se l'azione era di «Impara» (poi l'app salva e ridisegna).
export function azione(az, b, stato, oggi) {
  const d = dati(stato);
  const segna = () => { if (aperta) d.lette[aperta] = oggi; };
  if (az === 'lezione') {
    if (aperta && b.dataset.id !== aperta) segna();
    chiudiLezione(); aperta = b.dataset.id;
  } else if (az === 'letta') { segna(); chiudiLezione(); }
  else if (az === 'impara-indice') chiudiLezione();
  else if (az === 'pac-apri') { chiudiLezione(); piano = true; }
  else if (az === 'pac-chiudi') piano = false;
  else if (az === 'semplice') semplice = !semplice;
  else if (az === 'quiz') risposte[b.dataset.q] = Number(b.dataset.k);
  else if (az === 'impara-avvisi') d.spento = !d.spento;
  else if (az === 'impara-dopo') { if (d.proposta) d.proposta.chiusa = true; }
  else return false;
  return true;
}

const piatto = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const trova = (testo, q) => piatto(testo).includes(piatto(q).trim());
export function filtra(campo) {
  cerca = campo.value;
  const voci = [...campo.closest('section').querySelectorAll('.glossario > div')];
  for (const v of voci) v.hidden = !trova(v.textContent, cerca);
  campo.closest('section').querySelector('[data-nessuna]').hidden = voci.some(v => !v.hidden);
}
