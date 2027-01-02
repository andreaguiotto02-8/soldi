// Soldi — spese e investimenti (prima versione, solo Trade Republic).
// I dati restano in questo browser (memoria del telefono), con una copia CHIUSA A CHIAVE nell'archivio privato (copia.js).
// In chiaro escono solo i totali per Willy (willy.js) e, solo se Otto preme il pulsante,
// i consigli sugli investimenti, che mandano a Claude un riassunto di soli totali arrotondati (vedi consigli.js).
'use strict';
import * as M from './motore.js';
import { controllaCifre } from './controllo.js';
import { leggiFile, SOGLIA_IMPORTO, COME_DIVIDERE } from './lettori.js';
import { estrattoFinto } from './finti.js';
import { NOMI_GENERE } from './trcsv.js';
import { portafoglio, cosaNoto, riepilogoTitoli } from './portafoglio.js';
import { linee, colonne, attivaGrafici } from './grafici.js';
import { interpreta, categoriePer } from './testo.js';
import { totaliPerConsigli, testoDomanda, chiediAClaude, rispostaInHtml } from './consigli.js';
import * as I from './impara.js';
import { leggiPiano, scriviRisposta } from './pac.js';
import * as BU from './budget.js';
import { delDatore } from './stipendio.js';
import * as PR from './prezzi.js';
import * as TI from './titoli.js';
import { controllaTutto, periodiPerFonte } from './cifre.js';
import * as FI from './fisse.js';
import * as GR from './grosse.js';
import * as CO from './contanti.js';
import * as AZ from './amazon.js';
import * as WI from './willy.js';
import * as CA from './copia.js';

export const VERSIONE = '1.28.1';
// solo per le prove: spegne il taglio del 1/11/2026 (le prove usano estratti finti del 2025)
if (new URLSearchParams(location.search).has('tutto')) M.OPZIONI.inizioDati = '0000-00-00';
// Finché non c'è un estratto che copre tutto dicembre 2026 l'app raccoglie e ordina i dati senza giudizi (decisione di Otto, 29/12/2026).
const analisi = () => M.analisiAttiva(stato);
const RACCOLTA = `<p><b>Si parte con l'estratto di dicembre.</b></p><p class="piccolo">Quando arriva lo stipendio, a inizio gennaio, carica l'estratto dal 1° dicembre a quel giorno: segno le spese di dicembre e preparo il budget di gennaio. Quello che c'è già resta come archivio.</p>`;
const LETTORE = 3; // versione del lettore: i movimenti letti da versioni precedenti vengono sostituiti quando si ricarica lo stesso periodo
const CHIAVE = 'soldi.dati.v1';
const CHIAVE_CLAUDE = 'soldi.chiave-claude'; // separata dai dati: non finisce mai nella copia di sicurezza
const chiaveClaude = () => { try { return localStorage.getItem(CHIAVE_CLAUDE) || ''; } catch { return ''; } };
let inAttesa = false;
const { euro, dataBreve, dataLunga, nomeMese } = M;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const AVVERTENZA = 'Queste sono informazioni e calcoli fatti sui tuoi dati, non consigli finanziari personalizzati. Prima di investire, valuta tu (o con un consulente) rischi e costi. L\'app non compra, non vende e non sposta mai soldi.';

// ---------- stato ----------
function vuoto() { return { movimenti: [], file: [], regole: {}, regoleEntrate: {}, mieCategorie: [], mieEntrate: [], note: {}, impostazioni: {}, obiettivi: [], valori: {}, saldoManuale: null, demo: false }; }
// le risposte date da Otto restano anche quando si ricomincia da capo (valgono per sempre per quel nome)
const vuotoConRisposte = s => { const r = s.regolePrima || s; return Object.assign(vuoto(), { regole: { ...r.regole }, regoleEntrate: { ...r.regoleEntrate }, mieCategorie: [...(s.mieCategorie || [])], mieEntrate: [...(s.mieEntrate || [])], note: { ...(s.note || {}) }, ...(s.budget ? { budget: s.budget } : {}), ...(s.impara ? { impara: s.impara } : {}), ...(s.pac ? { pac: s.pac } : {}), ...(s.grosse ? { grosse: s.grosse } : {}), ...(s.grosseSi ? { grosseSi: s.grosseSi } : {}), ...(s.grosseChieste ? { grosseChieste: s.grosseChieste } : {}), ...(s.rispostePayPal ? { rispostePayPal: s.rispostePayPal } : {}) }); };
const categorieSpesa = () => [...M.CATEGORIE, ...(stato.mieCategorie || [])];
const notaDi = m => (stato.note || {})[M.versoDi(m) + '|' + M.chiaveEsercente(m.descr)] || '';
let stato = carica();
// pulizia all'avvio: importi assurdi (letti male da versioni vecchie) e dati finti mischiati a quelli veri
let pulitiAvvio = 0, vecchiAvvio = 0;
(function pulisci() {
  const n0 = stato.movimenti.length;
  const veri = stato.movimenti.some(m => m.fonte !== 'finto' && m.fonte !== 'manuale');
  stato.movimenti = stato.movimenti.filter(m => !(veri && m.fonte === 'finto') && !(Math.abs(m.importo) > SOGLIA_IMPORTO));
  pulitiAvvio = n0 - stato.movimenti.length;
  vecchiAvvio = stato.movimenti.filter(m => (m.fonte === 'pdf' || m.fonte === 'csv') && (m.lv || 0) < LETTORE).length;
  if (pulitiAvvio) { if (veri) stato.demo = false; try { localStorage.setItem(CHIAVE, JSON.stringify(stato)); } catch {} }
})();
function carica() { try { return Object.assign(vuoto(), JSON.parse(localStorage.getItem(CHIAVE)) || {}); } catch { return vuoto(); } }
function salva() { try { localStorage.setItem(CHIAVE, JSON.stringify(stato)); totaliPerWilly(); CA.presto(); return true; } catch (e) { avviso('Memoria del telefono piena: non riesco a salvare.'); return false; } }

let A = null; // analisi corrente
let meseScelto = null, filtroCat = '', ultimaCat = ''; // ultimaCat: la categoria dell'ultima spesa segnata (così basta un tocco in meno)

// ---------- interfaccia ----------
const main = () => document.getElementById('principale');
// Conferma di una riga in basso. Se c'è «prima» (i dati di prima del salvataggio) compare «Annulla» per 5 secondi.
let primaAnnulla = null, testoAvviso = null;
function avviso(testo, prima = null) {
  testoAvviso = testo;
  const t = document.getElementById('toast'), a = document.getElementById('toast-annulla');
  document.getElementById('toast-t').textContent = testo; t.hidden = false;
  primaAnnulla = prima; a.hidden = !prima;
  clearTimeout(avviso.t); avviso.t = setTimeout(() => { t.hidden = true; primaAnnulla = null; }, prima ? 5000 : 4500);
}
function annullaUltimo() {
  if (!primaAnnulla) return;
  try { stato = Object.assign(vuoto(), JSON.parse(primaAnnulla)); } catch { return; }
  primaAnnulla = null; ultimaRisposta = null; salva(); disegna();
  try { Uso.tasto('annulla'); } catch {}
  avviso('Annullato: è tornato tutto come prima.');
}
// Esegue un'azione e, se ha cambiato i dati, mostra la conferma con «Annulla».
function conAnnulla(fn) {
  let prima = null;
  try { prima = JSON.stringify(stato); } catch {}
  testoAvviso = null; senzaConferma = false;
  const r = fn();
  let dopo = null;
  try { dopo = JSON.stringify(stato); } catch {}
  // (se è aperta la schermata sopra tutto, per esempio «Estratto letto», ha già il suo «Annulla»)
  if (prima && dopo !== prima && !senzaConferma && document.getElementById('conferma').hidden) avviso(testoAvviso || 'Salvato.', prima);
  return r;
}
function vista() { return (location.hash || '#oggi').slice(1).split('?')[0]; }

// dati letti da una versione vecchia dell'app: possono avere cifre sbagliate, vanno riletti
function avvisoVecchi(v) {
  const n = stato.movimenti.filter(m => (m.fonte === 'pdf' || m.fonte === 'csv') && (m.lv || 0) < LETTORE).length;
  if (!n) return '';
  const dove = v === 'dati' ? 'premi «Cancella tutti i dati e ricomincia» qui sotto' : 'vai in <a href="#dati">Dati</a> e premi «Cancella tutti i dati e ricomincia»';
  return scheda('Da rileggere', `<p class="esito-dubbio">Ci sono <b>${n}</b> movimenti letti da una versione vecchia di Soldi: alcune cifre potrebbero essere sbagliate. Per sicurezza ${dove}, poi condividi di nuovo l'estratto conto da Trade Republic.</p>`);
}

// MODELLO COMUNE (DESIGN.md §16): barra in basso con 4 voci, sempre uguale: Home · Spese · Investimenti · Altro.
const SEZIONI = [
  { id: 'oggi', nome: 'Home', icona: '<path d="M3 11l9-8 9 8v10H3z"/>' },
  { id: 'spese', nome: 'Spese', icona: '<path d="M4 6h16M4 12h16M4 18h10"/>' },
  { id: 'investimenti', nome: 'Investimenti', icona: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>' },
  { id: 'altro', nome: 'Altro', icona: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>' }
];
// «Fisse» è una scheda dentro Spese: la voce Spese resta accesa
const SOTTO = { fisse: 'spese', fissa: 'spese' };
// pagine secondarie: freccia «Indietro» in alto a sinistra, che porta qui
const GENITORE = { budget: 'altro', impara: 'altro', domande: 'altro', obiettivi: 'altro', archivio: 'altro', dati: 'altro', impostazioni: 'altro', novita: 'altro', nascosti: 'altro', grosse: 'altro', contanti: 'oggi', doppie: 'oggi', cifre: 'oggi', spendere: 'oggi', controlla: 'oggi', fissa: 'fisse' };
const TITOLI = { oggi: 'Home', spese: 'Spese', fisse: 'Spese fisse', investimenti: 'Investimenti', altro: 'Altro', budget: 'Budget', impara: 'Impara', domande: 'Domande', obiettivi: 'Obiettivi', archivio: 'Archivio', dati: 'Dati', impostazioni: 'Impostazioni', novita: 'Novità', cifre: 'Da controllare', spendere: 'Quanto posso spendere', controlla: 'Da controllare', fissa: 'Spesa fissa', nascosti: 'Titoli nascosti', grosse: 'Spese grosse', contanti: 'Contanti', doppie: 'È la stessa spesa?' };
// Arrivati toccando un blocco della Home (Investimenti, Fisse…): in alto c'è «Indietro» che riporta alla Home.
let tornaA = null; // { da, a }
const genitoreDi = v => GENITORE[v] || (tornaA && tornaA.a === v ? tornaA.da : null);
function disegnaMenu(v) {
  const n = A.domande.length;
  try { if (navigator.setAppBadge) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {}); } catch {}
  const acceso = SOTTO[v] || GENITORE[v] || v;
  // su «Altro» solo un pallino (novità o domande): il numero sta sulla riga giusta dentro Altro
  const pallino = s => s.id === 'altro' && (n || novitaNuova()) ? '<i class="pallino" aria-label="C\'è qualcosa di nuovo in Altro"></i>' : '';
  document.getElementById('menu-tel').innerHTML = SEZIONI.map(s => `<button class="tab" data-vai="${s.id}"${s.id === acceso ? ' aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${s.icona}</svg>${s.nome}${pallino(s)}</button>`).join('');
}

let ultimaVista = '';
export function disegna() {
  const pagine = { fisse: pFisse, budget: pBudget, impara: pImpara, oggi: pOggi, spese: pSpese, domande: pDomande, investimenti: pInvestimenti, obiettivi: pObiettivi, archivio: pArchivio, dati: pDati, altro: pAltro, impostazioni: pImpostazioni, novita: pNovita, cifre: pCifre,
    spendere: pSpendere, controlla: pControlla, fissa: pFissa, nascosti: pNascosti, grosse: pGrosse, contanti: pContanti, doppie: pDoppie };
  const v = pagine[vista()] ? vista() : 'oggi';
  if (v === 'novita') { try { localStorage.setItem(CHIAVE_NOVITA, VERSIONE); } catch {} }
  controllaDati();
  A = M.analizza(stato);
  disegnaMenu(v);
  document.getElementById('titolo').textContent = TITOLI[v];
  if (tornaA && tornaA.a !== v && !GENITORE[v]) tornaA = null;
  document.getElementById('indietro').hidden = !genitoreDi(v);
  document.getElementById('banner-finti').hidden = !stato.demo;
  main().innerHTML = (v === 'dati' ? avvisoVecchi(v) : '') + pagine[v]();
  attivaGrafici(main());
  if (v === 'novita') mostraNovita();
  if (v !== ultimaVista) { ultimaVista = v; try { Uso.schermata(v); } catch {} }
}
document.getElementById('indietro').addEventListener('click', () => { const g = genitoreDi(vista()); location.hash = '#' + (g || 'oggi'); });
// un blocco della Home ricorda da dove si arriva; la barra in basso no (lì non serve «Indietro»)
document.addEventListener('click', e => { const a = e.target.closest('a[data-da]'); if (a) tornaA = { da: a.dataset.da, a: (a.getAttribute('href') || '').slice(1).split('?')[0] }; else if (e.target.closest('[data-vai]')) tornaA = null; }, true);

const scheda = (titolo, corpo, classe = '') => `<section class="scheda ${classe}">${titolo ? `<h2>${titolo}</h2>` : ''}${corpo}</section>`;
const riga = (sx, dx, classe = '') => `<div class="riga ${classe}"><span>${sx}</span><b>${dx}</b></div>`;
const etichette = { attenzione: 'Attenzione', info: 'Info', buono: 'Bene' };

// Il tasto «Carica estratto» (sceglie il file dal telefono). È il bottone pieno arancione dell'app.
const ACCETTA = '.pdf,.csv,.txt,application/pdf,text/csv';
const bottoneCarica = (testo = 'Carica estratto', classe = 'btn pri grande') => `<label class="${classe}">${testo}<input type="file" accept="${ACCETTA}" multiple data-carica hidden></label>`;
// Stato vuoto (R14): perché è vuoto + cosa fare + il tasto che lo fa.
function statoVuoto(ico, frase, cosa, { finti = false, aiuto = false, tasto = null } = {}) {
  return `<div class="vuoto"><div class="ico" aria-hidden="true">${ico}</div><p class="frase">${frase}</p><p class="cosa">${cosa}</p>
    ${tasto == null ? bottoneCarica() : tasto}${finti ? '<button class="btn grande" data-az="finti">Prova con dati finti</button>' : ''}${aiuto ? comeScaricare() : ''}</div>`;
}
// Pagine senza dati: ognuna dice cosa manca
function benvenuto(frase = 'Nessun dato ancora.', cosa = 'Carica l\'estratto di Trade Republic.') {
  return statoVuoto('💶', frase, cosa, { finti: true, aiuto: true });
}
function comeScaricare() {
  return `<details class="aiuto"><summary>Come scarico l'estratto?</summary>
    <ol><li>In Trade Republic tocca il tuo <b>profilo</b>.</li>
    <li>Apri <b>Estratti conto</b> → <b>Esportazione operazioni</b>.</li>
    <li>Scegli il periodo: dal <b>1° all'ultimo giorno del mese scorso</b>. Se lo <b>stipendio</b> è arrivato dopo, fino a quel giorno.</li>
    <li>Torna qui e tocca <b>Carica estratto</b>. Va bene anche <b>Condividi → Soldi</b>.</li></ol>
    <p class="nota">Tengo le spese dei mesi finiti; dei primi giorni del mese nuovo solo lo stipendio. I giorni ripetuti non contano due volte.</p></details>
    <details class="aiuto"><summary>E PayPal?</summary>
    <ol><li>Apri <b>paypal.com</b> dal browser ed entra.</li><li>Vai in <b>Attività</b> e scegli <b>Scarica</b> (rapporto attività).</li><li>Stesso periodo, tutte le operazioni, formato <b>CSV</b>.</li><li>Quando è pronto scaricalo e caricalo qui, anche insieme all'altro file.</li></ol>
    <p class="nota">Le spese che ci sono anche su Trade Republic le conto una volta sola.</p></details>
    <details class="aiuto"><summary>Non trovo «Esportazione operazioni»</summary>
    <p>Va bene anche l'<b>estratto conto</b> in PDF: condividilo con Soldi o caricalo qui. È un po' meno preciso.</p></details>`;
}

// ---------- controllo delle cifre (cifre.js) ----------
let esitoCifre = { corrette: [], domande: [], mesiMancanti: [] };
const cifreDopo = new Set(); // «Dopo»: solo finché l'app è aperta
let scrivoCifra = null;
function controllaDati() {
  const nasc = M.regolaNascosti(stato, stato.movimenti.filter(m => m.isin));
  esitoCifre = controllaTutto(stato.movimenti.filter(m => !((m.isin || ['acquisto', 'vendita', 'regalo'].includes(m.genere)) && nasc(m))), M.OPZIONI.inizioDati);
  if (esitoCifre.corrette.length) salva();
}
function schedaCifre() {
  const tutte = esitoCifre.domande, d = tutte.find(x => !cifreDopo.has(x.id));
  const corrette = stato.movimenti.filter(m => m.corretta && m.corretta !== 'scritta da te' && m.data >= M.OPZIONI.inizioDati);
  const mancano = esitoCifre.mesiMancanti;
  const note = (mancano.length ? `<p class="esito-dubbio">Mancano i dati di ${mancano.slice(0, 6).map(k => nomeMese(k)).join(', ')}${mancano.length > 6 ? '…' : ''}: se hai quell'estratto, caricalo.</p>` : '')
    + (corrette.length ? `<details class="aiuto"><summary>Ho corretto ${corrette.length === 1 ? '1 cifra letta male' : corrette.length + ' cifre lette male'}</summary><ul class="movimenti">${corrette.slice(0, 20).map(m => `<li><div><b>${esc(M.nomeBello(m.descr))}</b><small>${gmA(m.data)} · era ${euro(m.originale)} · ${esc(m.corretta)}</small></div><span>${euro(m.importo)}</span></li>`).join('')}</ul></details>` : '');
  if (d) return scheda('Da controllare', `<p class="piccolo">${tutte.length === 1 ? '1 cifra da guardare' : tutte.length + ' cifre da guardare'}, una alla volta.</p>
    <p><b>${esc(M.nomeBello(d.m.descr))}</b> · ${gmA(d.m.data)}</p>
    <p class="numerone">${euroSegno(d.m.importo)}</p>
    <p class="piccolo">${esc(d.motivo)}${d.proposta != null ? ` Forse è ${euroSegno(d.proposta)}.` : ''}</p>
    <p><b>La cifra è giusta?</b></p>
    ${scrivoCifra === d.id ? `<form data-form="cifra" data-id="${esc(d.id)}" class="form in-linea"><label>La cifra giusta (0 = non contarla)<input name="importo" inputmode="decimal" required value="${d.proposta != null ? campo(Math.abs(arr(d.proposta))) : ''}"></label><button class="btn pri">Salva</button></form>` : ''}
    <div class="scelte tre">${bt('cifra-si', 'Sì', `data-id="${esc(d.id)}"`, 'btn pri')}${bt('cifra-no', 'No, scrivo io', `data-id="${esc(d.id)}"`)}${bt('cifra-dopo', 'Dopo', `data-id="${esc(d.id)}"`)}</div>${note}`, 'evidenza');
  const testo = tutte.length ? `<p class="piccolo">${tutte.length === 1 ? '1 cifra rimandata' : tutte.length + ' cifre rimandate'}: te la richiedo alla prossima apertura.</p>`
    : corrette.length || mancano.length ? '<p class="piccolo">Cifre controllate.</p>' : '<p class="esito-ok">Cifre controllate: nessun problema</p>';
  return `<div class="stato-cifre">${testo}${note}</div>`;
}
function schedaPeriodo() {
  const f = periodiPerFonte(stato.movimenti);
  if (!f.length) return '';
  const da = f.map(x => x.da).sort()[0], al = f.map(x => x.a).sort().pop();
  return `<div class="periodo-dati"><p><b>Estratto caricato dal ${dataLunga(da)} al ${dataLunga(al)}</b></p>${f.map(x => `<small>${x.nome}: dal ${gmA(x.da)} al ${gmA(x.a)}</small>`).join('')}</div>`;
}
// ---------- HOME ----------
const grande = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ' €';
// La Home (modello comune): UN numero grande («Posso spendere oggi»), il tasto arancione «Carica estratto»,
// due tessere (Spese, Investimenti) e al massimo una scheda «Da fare». Il resto è sotto «Altro».
// Ogni blocco della Home è un tasto: tutta l'area si tocca (almeno 48 px) e la freccia › a destra lo fa capire.
const FRECCIA = '<i class="freccia" aria-hidden="true">›</i>';
function numeroOggi() {
  if (analisi() && A.saldo == null) return `<a class="cima tocca" href="#spendere" data-da="oggi"><span class="et">Posso spendere oggi</span><p class="gran">—</p>
    <p class="sub">Tocca e scrivi quanto hai sul conto: lo calcolo.</p>${FRECCIA}</a>`;
  if (analisi()) {
    const fine = A.stip ? `fino allo stipendio del ${dataBreve(A.fineCiclo)}` : 'fino a fine mese';
    return `<a class="cima tocca" href="#spendere" data-da="oggi"><span class="et">Posso spendere oggi</span>
      <p class="gran ${A.liberi < 0 ? 'rosso' : ''}">${grande(A.perGiorno)}</p>
      <p class="sub">${fine} · ${A.giorniRimasti} ${A.giorniRimasti === 1 ? 'giorno' : 'giorni'}${A.spesoOggi ? ` · oggi segnato ${euro(A.spesoOggi)}` : ''}</p>${FRECCIA}</a>`;
  }
  // prima del 28/12/2026 (decisione di Otto) niente calcolo: solo quanto hai speso questo mese
  const r = A.mesi.filter(x => x.spese > 0).pop();
  return `<a class="cima tocca" href="#spendere" data-da="oggi"><span class="et">${r ? 'Speso a ' + nomeMese(r.mese).split(' ')[0].toLowerCase() : 'Speso questo mese'}</span>
    <p class="gran">${r ? grande(r.spese) : '—'}</p>
    <p class="sub">«Posso spendere oggi» parte con l'estratto di dicembre.</p>${FRECCIA}</a>`;
}
function tessereHome() {
  const r = A.mesi.filter(x => x.spese > 0).pop();
  const P = portafoglio(A, stato, PR.salvati(), TI.perPosizione());
  const F = fisseR(), nF = F.mensili.length + F.altre.length;
  return `<div class="tessere-home">
    ${bottoneCarica('<span class="ico" aria-hidden="true">📄</span><span>Carica estratto</span><small>una volta al mese</small>', 'tessera pri larga')}
    <a class="tessera" href="#spese" data-da="oggi"><span class="ico" aria-hidden="true">🧾</span><span>Spese</span><small>${r ? nomeMese(r.mese).split(' ')[0] + ': ' + grande(r.spese) : 'mese per mese'}</small>${FRECCIA}</a>
    <a class="tessera" href="#investimenti" data-da="oggi"><span class="ico" aria-hidden="true">📈</span><span>Quanto ho investito</span><small>${P.investito ? grande(P.investito) : 'nessun acquisto letto'}</small>${FRECCIA}</a>
    <a class="tessera larga" href="#contanti" data-da="oggi"><span class="ico" aria-hidden="true">💶</span><span>Contanti</span><small>segna una spesa in due tocchi</small>${FRECCIA}</a>
    <a class="tessera larga" href="#fisse" data-da="oggi"><span class="ico" aria-hidden="true">📅</span><span>Spese fisse al mese</span><small>${nF ? grande(F.totaleMese) + ' · ' + (nF === 1 ? '1 voce' : nF + ' voci') : F.forse.length ? (F.forse.length === 1 ? '1 possibile' : F.forse.length + ' possibili') + ', da guardare' : 'abbonamenti, bollette, rate'}</small>${FRECCIA}</a>
  </div>`;
}
// Saldo del conto alle 00:00 del 1/11/2026 (punto di partenza del saldo) e come è stato ricavato, in una riga.
const rigaSaldoIniz = () => {
  const s = A.saldoIniz;
  return s && s.valore != null ? `Saldo al ${M.INIZIO_TESTO} (ore 00:00): <b>${euro(s.valore)}</b> — ${esc(s.come)}.` : `Saldo al ${M.INIZIO_TESTO}: non ricavabile — ${esc(s && s.come || '')}.`;
};
// Le cose da guardare (cifre dubbie, addebiti in arrivo, domande…): [pagina, testo, azione].
function bloccoEstratto() {
  const pe = A && A.fineDati ? M.promemoriaEstratto(A.copre > A.fineDati ? A.copre : A.fineDati, A.oggi) : null;
  if (!pe) return '';
  return `<a class="blocco-tocca" href="#dati" data-da="oggi"><span class="et">Promemoria</span>
    <b>${esc(pe.testo)}</b><small>${pe.nuovo ? 'Dal 1° all’ultimo giorno del mese scorso. Se lo stipendio è arrivato dopo, fino a quel giorno. Se usi PayPal, anche il suo file CSV.' : 'Condividi il file da Trade Republic a Soldi, oppure tocca qui.'}</small>${FRECCIA}</a>`;
}
function coseDaControllare() {
  const v = [];
  const nd = esitoCifre.domande.filter(x => !cifreDopo.has(x.id)).length;
  if (nd) v.push(['cifre', nd === 1 ? '1 cifra da controllare' : nd + ' cifre da controllare', 'Controlla']);
  if (A.doppie.length) v.push(['doppie', A.doppie.length === 1 ? '1 spesa forse doppia' : A.doppie.length + ' spese forse doppie', 'Rispondi']);
  const cont = analisi() && A.contanti.find(x => !x.detto);
  if (cont) v.push(['contanti', `Quanti contanti ti sono rimasti a fine ${nomeMese(cont.mese).split(' ')[0].toLowerCase()}?`, 'Rispondi']);
  if (analisi() && !stato.demo) {
    const daMettere = A.movs.filter(m => m.gruppo === 'spesa' && m.cat === M.DA_CONTROLLARE).length;
    if (daMettere && !A.domande.length) v.push(['spese', daMettere === 1 ? '1 spesa senza categoria' : daMettere + ' spese senza categoria', 'Scegli la categoria']);
    // soldi andati su PayPal senza il suo file: non si sa cosa si è comprato e la spesa non viene contata
    const alBuio = A.movs.filter(m => m.importo < 0 && m.fonte !== 'paypal' && m.gruppo === 'trasferimento' && /paypal/i.test(m.descr) && !A.pagate.has(m.id));
    if (alBuio.length) v.push(['dati', `${euro(alBuio.reduce((s, m) => s - m.importo, 0))} pagati con PayPal: non so per cosa`, 'Carica il file di PayPal']);
    if (A.grosse.forse.length || A.grosse.domanda) v.push(['grosse', '1 domanda sulle spese grosse', 'Rispondi']);
  }
  const arrivo = FI.avvisiFisse(fisseR(), A.oggi)[0];
  if (arrivo) v.push(['fisse', `${arrivo.nome} ${euro(arrivo.importo)} ${arrivo.tra === 0 ? 'oggi' : arrivo.tra === 1 ? 'domani' : 'tra ' + arrivo.tra + ' giorni'}`, 'Guarda']);
  const nv = stato.movimenti.filter(m => (m.fonte === 'pdf' || m.fonte === 'csv') && (m.lv || 0) < LETTORE).length;
  if (nv) v.push(['dati', `${nv} movimenti letti da una versione vecchia`, 'Rileggi']);
  if (A.domande.length) v.push(['domande', A.domande.length === 1 ? '1 domanda sulle categorie' : A.domande.length + ' domande sulle categorie', 'Rispondi']);
  const nc = nonCapiteVisibili().length;
  if (nc) v.push(['investimenti', nc === 1 ? '1 riga dell\'estratto non capita' : nc + ' righe dell\'estratto non capite', 'Guarda']);
  if (esitoCifre.mesiMancanti.length) v.push(['dati', `Mancano i dati di ${esitoCifre.mesiMancanti.slice(0, 2).map(k => nomeMese(k)).join(', ')}${esitoCifre.mesiMancanti.length > 2 ? '…' : ''}`, 'Carica']);
  if (analisi()) {
    const l = BU.calcola(A, stato).righe.filter(r => r.livello && r.budget > 0);
    if (l.length) v.push(['budget', l.length === 1 ? '1 voce del budget quasi finita' : l.length + ' voci del budget quasi finite', 'Guarda']);
  }
  return v;
}
// In Home «Da controllare» è UN blocco toccabile: apre la pagina con l'elenco completo.
function bloccoControllare() {
  const v = coseDaControllare();
  if (!v.length) return '';
  return `<a class="blocco-tocca" href="#controlla" data-da="oggi"><span class="et">Da controllare</span>
    <b>${v.length === 1 ? '1 cosa da guardare' : v.length + ' cose da guardare'}</b>
    <small>${v.slice(0, 2).map(x => esc(x[1])).join(' · ')}${v.length > 2 ? ' …' : ''}</small>${FRECCIA}</a>`;
}
function pControlla() {
  const v = stato.movimenti.length ? coseDaControllare() : [];
  if (!v.length) return statoVuoto('✅', 'Niente da controllare.', 'Quando c\'è qualcosa da guardare lo trovi qui.', { tasto: '<a class="btn grande" href="#oggi">Torna alla Home</a>' });
  return `<ul class="da-fare">${v.map(([id, t, az]) => `<li><a class="riga-altro" href="#${id}"><span><b>${esc(t)}</b><small>${az}</small></span>${FRECCIA}</a></li>`).join('')}</ul>`;
}
// Righe dell'estratto non capite, senza quelle dei titoli nascosti (es. Liberty Media)
function nonCapiteVisibili() {
  const nz = A && A.nasc ? A.nasc : M.regolaNascosti(stato, stato.movimenti.filter(m => m.isin));
  return stato.file.flatMap(f => f.nonCapite || []).filter(r => !nz(r));
}
// ---------- QUANTO POSSO SPENDERE (dettaglio del numero grande in Home) ----------
function pSpendere() {
  if (!stato.movimenti.length) return benvenuto();
  const r = A.mesi.filter(x => x.spese > 0 || x.entrate > 0).pop();
  const mese = r ? r.mese : A.oggi.slice(0, 7);
  const delMese = A.movs.filter(m => m.data.slice(0, 7) === mese);
  const entrate = delMese.filter(m => m.gruppo === 'entrata' && m.importo > 0);
  const totE = entrate.reduce((s, m) => s + m.importo, 0);
  const spese = delMese.filter(m => m.gruppo === 'spesa');
  const totS = -spese.reduce((s, m) => s + m.importo, 0);
  const perCat = new Map();
  for (const m of spese) perCat.set(m.cat, (perCat.get(m.cat) || 0) - m.importo);
  const F = fisseR();
  const nomeM = nomeMese(mese);
  let testa;
  if (analisi() && A.saldo != null) {
    testa = scheda('', `<span class="et">Posso spendere oggi</span><p class="gran ${A.liberi < 0 ? 'rosso' : ''}">${grande(A.perGiorno)}</p>
      <div class="conto">${riga('Sul conto', euro(A.saldo))}
        ${A.saldoIniz && A.saldoIniz.valore != null ? riga('Partenza: saldo al 1° dicembre', euro(A.saldoIniz.valore)) : ''}
        <div class="nota">${esc(A.saldoNota)}</div>
        ${riga('− spese fisse in arrivo', euro(A.fisseDaPagare))}
        ${riga('− risparmio ancora da mettere da parte', euro(A.risparmioMancante))}
        ${A.grosse.daTenere ? riga('− messi via per le spese grosse', euro(A.grosse.daTenere)) : ''}
        ${riga('= liberi da spendere', euro(A.liberi), 'totale')}
        ${riga(`÷ ${A.giorniRimasti} ${A.giorniRimasti === 1 ? 'giorno' : 'giorni'}`, euro(A.perGiorno) + ' al giorno')}</div>${formSaldo()}`, 'blocco');
  } else if (analisi()) {
    testa = scheda('', `<span class="et">Posso spendere oggi</span><p class="gran">—</p><p class="piccolo">Scrivi quanto hai sul conto e lo calcolo.</p>${formSaldo()}`, 'blocco');
  } else {
    testa = scheda('', `<span class="et">Speso a ${esc(nomeM.split(' ')[0].toLowerCase())}</span><p class="gran">${grande(totS)}</p><p class="piccolo">«Posso spendere oggi» parte con l'estratto di dicembre: per ora ti mostro solo i fatti del mese.</p>`, 'blocco');
  }
  const elE = entrate.length ? `<ul class="movimenti">${entrate.slice(-8).reverse().map(m => `<li><div><b>${esc(M.nomeBello(m.descr))}</b><small>${dataBreve(m.data)} · ${esc(m.cat)}</small></div><span class="verde">+${euro(m.importo)}</span></li>`).join('')}</ul>` : '<p class="piccolo">Nessuna entrata letta in questo mese.</p>';
  const schedaE = scheda(`Entrate di ${esc(nomeM)}`, `<p class="numerone verde">${euro(totE)}</p>${elE}`);
  const nF = F.mensili.length + F.altre.length;
  const schedaF = scheda('Spese fisse', `<a class="riga-altro" href="#fisse"><span><b>${nF ? grande(F.totaleMese) + ' al mese' : 'Nessuna sicura'}</b><small>${nF ? (nF === 1 ? '1 voce' : nF + ' voci') : F.forse.length ? F.forse.length + ' possibili da guardare' : 'abbonamenti, bollette, rate'}</small></span>${FRECCIA}</a>`);
  let schedaB;
  if (analisi()) {
    const B = BU.calcola(A, stato);
    const righe = B.righe.filter(x => x.budget > 0 || x.speso > 0);
    schedaB = scheda('Budget per voce', righe.length ? `<ul class="budget-mini">${righe.map(x => `<li><div class="riga"><span>${esc(x.nome)}</span><b>${euro(x.speso)}${x.budget > 0 ? ' di ' + euro(x.budget) : ''}</b></div>${x.budget > 0 ? barra(x) : ''}</li>`).join('')}</ul><a class="link" href="#budget">Cambia il budget →</a>` : '<p class="piccolo">Nessun budget scelto.</p><a class="link" href="#budget">Scegli il budget →</a>');
  } else {
    const l = [...perCat.entries()].sort((a, b) => b[1] - a[1]);
    schedaB = scheda(`Spese di ${esc(nomeM)} per voce`, l.length ? l.map(([c, v]) => riga(esc(c), euro(v))).join('') + '<p class="nota">Il budget per voce parte con l\'estratto di dicembre.</p>' : '<p class="piccolo">Nessuna spesa letta.</p>');
  }
  return testa + schedaE + schedaF + schedaB;
}
// Pagina «Da controllare»: le cifre lette male, una alla volta
function pCifre() {
  if (!stato.movimenti.length) return benvenuto();
  if (!esitoCifre.domande.length) return statoVuoto('✅', 'Nessuna cifra da controllare.', 'Le cifre lette sono a posto.', { tasto: '<a class="btn grande" href="#oggi">Torna alla Home</a>' });
  return schedaCifre();
}
// ---------- ALTRO ----------
// Sempre in quest'ordine (DESIGN.md §16): Come funziona · Novità · Impostazioni · le funzioni rare di Soldi.
function pAltro() {
  const n = A.domande.length, nuove = novitaNuova();
  const voci = [
    ['tutorial', 'Come funziona', 'rivedi le 3 schede'],
    ['novita', 'Novità', nuove ? 'c\'è una versione nuova' : 'cosa è cambiato', nuove ? '<i class="pallino" aria-label="nuovo"></i>' : ''],
    ['impostazioni', 'Impostazioni', 'stipendio, il tuo nome, privacy'],
    ['fisse', 'Fisse', 'pagamenti che tornano ogni mese'],
    ['budget', 'Budget', analisi() ? 'quanto spendere per ogni cosa' : 'parte con l\'estratto di dicembre'],
    ['impara', 'Impara', 'lezioni brevi sui soldi'],
    ['domande', 'Domande', n ? (n === 1 ? '1 da rispondere' : n + ' da rispondere') : 'nessuna in attesa', n ? `<i class="num">${n > 99 ? '99+' : n}</i>` : ''],
    ['obiettivi', 'Obiettivi', 'quanto mettere da parte'],
    ['grosse', 'Spese grosse', A.grosse.quota ? euro(A.grosse.quota) + ' da mettere via questo mese' : 'assicurazione, bollo, bollette…'],
    ['archivio', 'Archivio', 'movimenti prima di dicembre 2026'],
    ['nascosti', 'Titoli nascosti', 'titoli che non hai mai comprato'],
    ['dati', 'Dati', 'estratti caricati e copia di sicurezza']
  ];
  return `<div class="righe-altro">${voci.map(([id, nome, cosa, segno = '']) => id === 'tutorial'
    ? `<button class="riga-altro" data-az="tutorial"><span><b>${nome}</b><small>${cosa}</small></span>${segno}<i class="freccia" aria-hidden="true">›</i></button>`
    : `<a class="riga-altro" href="#${id}"><span><b>${nome}</b><small>${cosa}</small></span>${segno}<i class="freccia" aria-hidden="true">›</i></a>`).join('')}</div>
    <p class="versione-piede">Soldi ${VERSIONE} · Trade Republic e PayPal · i dati restano su questo telefono</p>`;
}

// ---------- SPESE GROSSE ----------
// Quanto mettere via ogni mese per quelle che tornano ogni 3, 6 o 12 mesi (grosse.js).
const meseAnno = iso => nomeMese(M.mese(iso));
const nOgni = n => (GR.OGNI.find(o => o[0] === n) || [, `ogni ${n} mesi`])[1];
function bloccoGrosse() {
  const G = A.grosse;
  if (!analisi() || !G.voci.length) return '';
  const p = G.voci.find(v => !v.pronta) || G.voci[0];
  return `<a class="blocco-tocca" href="#grosse" data-da="oggi"><span class="et">Da mettere via questo mese</span>
    <b>${euro(G.quota)} per le spese grosse</b><small>La prossima: ${esc(p.nome)}, ${euro(p.importo, true)} a ${esc(meseAnno(p.prossimo))}.</small>${FRECCIA}</a>`;
}
const mesiProssimi = () => Array.from({ length: 12 }, (_, i) => M.mese(M.piuMesi(A.oggi.slice(0, 8) + '01', i, 1)));
function formGrossa({ nome = '', importo = '', ogni = 12, chiave = '', id = '', mese = '' } = {}) {
  return `<form data-form="grossa" class="form" data-chiave="${esc(chiave)}" data-domanda="${esc(id)}">
    <label>Che spesa è<input name="nome" maxlength="40" required value="${esc(nome)}" placeholder="es. Assicurazione auto"></label>
    <label>Quanto costa (€)<input name="importo" inputmode="decimal" required value="${esc(importo)}" placeholder="600"></label>
    <label>Ogni quanto<select name="ogni">${GR.OGNI.map(([n, t]) => `<option value="${n}" ${n === ogni ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>La prossima volta<select name="mese">${mesiProssimi().map(k => `<option value="${k}" ${k === mese ? 'selected' : ''}>${nomeMese(k)}</option>`).join('')}</select></label>
    <button class="btn pri">Aggiungi</button></form>`;
}
function pGrosse() {
  const G = A.grosse, q = new URLSearchParams((location.hash.split('?')[1] || '')).get('mov');
  const mov = q && stato.movimenti.find(m => m.id === q);
  if (mov) return scheda('Questa spesa torna?', `<p class="piccolo">Se torna ogni 3, 6 o 12 mesi la divido sui mesi e ti dico quanto mettere via.</p>${formGrossa({ nome: M.nomeBello(mov.descr), importo: campo(arr(-mov.importo)), chiave: FI.chiaveFissa(mov.descr) })}<a class="btn" href="#spese">No, è capitata una volta</a>`, 'evidenza');
  const testa = G.voci.length ? scheda('', `<span class="et">Da mettere via questo mese</span><p class="gran">${euro(G.quota)}</p>
    <p class="piccolo">Così quando arriva la spesa grossa i soldi ci sono già.${G.daTenere ? ` Finora dovresti averne da parte <b>${euro(G.daTenere)}</b>.` : ''}</p>
    <ul class="movimenti">${G.voci.map(v => `<li><div><b>${esc(v.nome)}</b><small>${euro(v.importo)} ${nOgni(v.ogni)} · prossima: ${esc(meseAnno(v.prossimo))}</small>
      <small>${v.pronta ? `Questo mese la paghi con i soldi messi via.` : `${euro(v.quota)} al mese per ${v.mesi === 1 ? '1 mese' : v.mesi + ' mesi'}${Math.abs(v.regime - v.quota) > 0.02 ? `, poi ${euro(v.regime)} al mese` : ''}.`}</small></div>
      <button class="mini" data-az="grossa-togli" data-k="${esc(v.id)}">togli</button></li>`).join('')}</ul>`, 'blocco')
    : scheda('', '<p>Non ho ancora trovato spese che tornano ogni 3, 6 o 12 mesi.</p>');
  let domanda = '';
  const f = G.forse[0], d = G.domanda;
  if (f) domanda = scheda('Una domanda', `<p><b>${esc(f.nome)}</b>, ${euro(f.importo)}: è una spesa che torna ${nOgni(f.ogni)}?</p><div class="scelte">${bt('grossa-si', 'Sì', `data-k="${esc(f.id)}"`, 'btn pri')}${bt('grossa-togli', 'No', `data-k="${esc(f.id)}"`)}</div>`, 'evidenza');
  else if (d && analisi()) domanda = scheda('Una domanda', `<p><b>${esc(d.testo)}</b></p>${formGrossa({ nome: d.nome, id: d.id })}${bt('grossa-no', 'No, non ce l\'ho', `data-k="${d.id}"`)}`, 'evidenza');
  return testa + domanda + voce('grossa-nuova', 'Aggiungi una spesa grossa', formGrossa()) + '<p class="nota">Il primo giro si divide per i mesi che mancano davvero; dal giro dopo per 12, 6 o 3. L\'app non sposta soldi: li metti via tu.</p>';
}

// ---------- LA STESSA SPESA SU PAYPAL E TRADE REPUBLIC? ----------
// Solo i casi dubbi, uno alla volta. Quelli sicuri si uniscono da soli.
// ---------- CONTANTI ----------
let importoContanti = '';
function pContanti() {
  const nomeM = k => nomeMese(k).split(' ')[0].toLowerCase(), daDire = analisi() && A.contanti.find(x => !x.detto), rip = CO.ripetibili(stato.movimenti);
  const questo = stato.movimenti.filter(m => m.contanti && !m.resto && M.mese(m.data) >= M.mese(A.oggi)).sort((a, b) => b.il - a.il);
  const conto = x => [x.inizio ? `avevi ${euro(x.inizio)}` : '', x.prelevati ? `prelevati ${euro(x.prelevati)}` : '', x.segnati ? `segnati ${euro(x.segnati)}` : ''].filter(Boolean).join(' · ');
  const domanda = daDire ? scheda('Una domanda', `<p><b>Quanti contanti ti erano rimasti a fine ${nomeM(daDire.mese)}?</b></p><p class="piccolo">${maiuscolaPrima(conto(daDire))}. Va bene anche circa.</p>
    <form data-form="contanti-resto" data-mese="${daDire.mese}" class="form in-linea"><label>Rimasti (€)<input name="resto" inputmode="decimal" required placeholder="${daDire.atteso.toFixed(0)}"></label><button class="btn pri">Salva</button></form>
    ${bt('contanti-zero', 'Niente, spesi tutti', `data-mese="${daDire.mese}"`)}<p class="nota">Quello che manca lo segno come «Contanti non segnati».</p>`, 'evidenza') : '';
  const fatti = A.contanti.filter(x => x.detto).reverse();
  return domanda + scheda('Ho speso in contanti', `<form data-form="contanti" class="form"><button name="voce" value="" hidden></button><label>Quanto (€)<input name="importo" inputmode="decimal" required placeholder="6" value="${esc(importoContanti)}" autocomplete="off"></label>
      <p class="piccolo">Poi tocca per cosa: è già segnata.</p>
      <div class="scelte">${CO.VOCI.map(([c, n]) => `<button class="btn" name="voce" value="${esc(c)}|${esc(n)}">${esc(n)}</button>`).join('')}</div></form>
      ${rip.length ? `<p class="piccolo">Di nuovo la stessa:</p><div class="scelte">${rip.map(m => bt('contanti-ripeti', `${esc(m.descr)} ${euro(-m.importo)}`, `data-id="${esc(m.id)}"`)).join('')}</div>` : ''}`)
    + (questo.length ? scheda('Segnati questo mese', `${riga('In tutto', euro(-questo.reduce((s, m) => s + m.importo, 0)))}<ul class="movimenti">${questo.map(m => `<li><div><b>${esc(m.descr)}</b><small>${dataLunga(m.data)} · ${esc(m.cat || m.catManuale)}</small></div><span>${euro(-m.importo)} ${bt('togli', 'togli', `data-id="${esc(m.id)}"`, 'mini')}</span></li>`).join('')}</ul>`) : '')
    + (fatti.length ? scheda('Mesi chiusi', `<ul class="movimenti">${fatti.map(x => `<li><div><b>${esc(nomeMese(x.mese))}</b><small>${conto(x)} · rimasti ${euro(x.resto)}${x.mancano ? ' · <b>non segnati ' + euro(x.mancano) + '</b>' : x.inPiu ? ' (più del previsto: va bene così)' : ''}</small></div><span>${bt('contanti-cambia', 'cambia', `data-mese="${x.mese}"`, 'mini')}</span></li>`).join('')}</ul>`) : '')
    + '<p class="nota">Il prelievo va nel portafoglio, non tra le spese. Non serve segnare tutto: a fine mese ti chiedo quanto è rimasto e il conto torna.</p>';
}
const maiuscolaPrima = s => s.charAt(0).toUpperCase() + s.slice(1);
function segnaContanti(importo, cat, nome) {
  stato.movimenti.push({ id: 'con-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), data: M.oggiISO(), importo: -Math.round(Math.abs(importo) * 100) / 100, descr: nome, tipo: 'contanti', saldo: null, fonte: 'manuale', contanti: true, catManuale: cat, il: Date.now(), ord: 1e9 });
  importoContanti = ''; salva(); disegna(); avviso(`Segnata: ${nome}, ${euro(Math.abs(importo))}.`);
}
function rispostaContanti(mese, valore) { stato.conteContanti = Object.assign({}, stato.conteContanti, { [mese]: valore }); if (valore == null) delete stato.conteContanti[mese]; salva(); disegna(); }

function pDoppie() {
  const l = A.doppie, x = l[0];
  if (!x) return statoVuoto('✅', 'Nessuna spesa doppia.', 'Quelle uguali su PayPal e Trade Republic le ho contate una volta sola.', { tasto: '<a class="btn grande" href="#oggi">Torna alla Home</a>' });
  const una = (dove, m) => `<li><div><b>${esc(M.nomeBello(m.descr))}</b><small>${dove} · ${dataLunga(m.data)}</small></div><span>${euro(m.importo)}</span></li>`;
  const dati = `data-pp="${esc(x.pp.id)}" data-tr="${esc(x.tr.id)}"`;
  return scheda('', `<p class="piccolo">${l.length === 1 ? 'Ne resta 1' : 'Ne restano ' + l.length}, una alla volta.</p><p><b>È la stessa spesa?</b></p>
    <ul class="movimenti">${una('PayPal', x.pp)}${una('Trade Republic', x.tr)}</ul>
    <div class="scelte">${bt('doppia-si', 'Sì, è la stessa', dati, 'btn pri')}${bt('doppia-no', 'No, sono due', dati)}</div>
    <p class="nota">Finché non rispondi ${x.uguale ? 'la conto una volta sola' : 'le conto tutte e due'}.</p>`, 'evidenza');
}

// ---------- TITOLI NASCOSTI ----------
// Titoli che Otto non ha mai comprato (es. Liberty Media Formula One): ignorati per sempre, anche negli estratti futuri.
function pNascosti() {
  const mostrati = new Set(stato.titoliMostrati || []);
  const basi = M.NASCOSTI_BASE.filter(b => !mostrati.has(b.id)), riaperti = M.NASCOSTI_BASE.filter(b => mostrati.has(b.id));
  const mie = Object.entries(stato.titoliNascosti || {});
  const n = (A.tutti || []).filter(m => m.nascosto).length + nonCapiteTutte().length - nonCapiteVisibili().length;
  const riga1 = (nome, k, cosa) => `<li class="fissa"><div><b>${esc(nome)}</b><small>${cosa}</small></div><button class="mini" data-az="titolo-ripristina" data-k="${esc(k)}">Ripristina</button></li>`;
  const elenco = [...basi.map(b => riga1(b.nome, b.id, 'non l\'hai mai comprato: regola fissa')), ...mie.map(([k, x]) => riga1(x.nome || k, k, `nascosto da te${x.il ? ' il ' + esc(dataLunga(x.il)) : ''}`))];
  const testa = elenco.length
    ? scheda('', `<p>Questi titoli non contano in Investimenti, Regalo/bonus, totali, avvisi e prezzi, <b>anche se compaiono in estratti nuovi</b>.</p><p class="piccolo">${n ? (n === 1 ? '1 riga dell\'estratto ignorata' : n + ' righe dell\'estratto ignorate') : 'Per ora nessuna riga dei tuoi estratti li riguarda'}. Restano solo nel saldo del conto, che è quello vero.</p><ul class="movimenti fisse">${elenco.join('')}</ul>`)
    : statoVuoto('🙈', 'Nessun titolo nascosto.', 'Per nascondere un titolo: Investimenti → il titolo → Dettagli → «Non l\'ho mai comprato».', { tasto: '<a class="btn grande" href="#investimenti">Vai a Investimenti</a>' });
  const di = riaperti.length ? scheda('Rimessi da te', `<ul class="movimenti fisse">${riaperti.map(b => `<li class="fissa"><div><b>${esc(b.nome)}</b><small>di nuovo visibile</small></div><button class="mini" data-az="titolo-rinascondi" data-k="${esc(b.id)}">Nascondi di nuovo</button></li>`).join('')}</ul>`) : '';
  return testa + di + '<p class="nota">«Ripristina» rimette il titolo e tutte le sue righe. Non cancella niente.</p>';
}
const nonCapiteTutte = () => stato.file.flatMap(f => f.nonCapite || []);
function pOggi() {
  if (!stato.movimenti.length) return benvenuto();
  return numeroOggi() + tessereHome() + bloccoGrosse() + bloccoEstratto() + bloccoControllare();
}
const segnaSpesa = () => `<form data-form="spesa" class="form">
      <label>Ho speso (€)<input name="importo" inputmode="decimal" required placeholder="12,50"></label>
      <label>Per cosa (facoltativo)<input name="descr" placeholder="es. pizza"></label>
      <label>Categoria<select name="cat">${categorieSpesa().map(c => `<option ${c === ultimaCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <button class="btn pri">Segna la spesa</button>
    </form><p class="nota">Sparisce da sola quando carichi l'estratto di quei giorni.</p>`;
function formSaldo() {
  return `<form data-form="saldo" class="form in-linea"><label>Saldo di oggi (€)<input name="saldo" inputmode="decimal" required placeholder="${A && A.saldo != null ? A.saldo.toFixed(2).replace('.', ',') : '1.234,56'}"></label><button class="btn">Salva</button></form>`;
}
function giornoPerGiorno() {
  const fine = A.oggi, inizio = M.piuGiorni(fine, -59);
  // saldo a fine giornata, ultimi 60 giorni
  const perGiorno = new Map();
  let saldo = null;
  const conSaldo = A.movs.filter(m => m.saldo != null || (m.fonte === 'manuale' && !m.contanti));
  if (!conSaldo.length) return '';
  const punti = [], spese = [];
  let i = 0; const movs = A.movs;
  // saldo prima dell'inizio
  for (const m of movs) { if (m.data >= inizio) break; if (m.saldo != null) saldo = m.saldo; else if (m.fonte === 'manuale' && !m.contanti && saldo != null) saldo += m.importo; }
  for (let d = inizio; d <= fine; d = M.piuGiorni(d, 1)) {
    let speso = 0;
    for (const m of movs) if (m.data === d) { if (m.saldo != null) saldo = m.saldo; else if (m.fonte === 'manuale' && !m.contanti && saldo != null) saldo += m.importo; if (m.gruppo === 'spesa') speso += -m.importo; }
    if (saldo != null && (!A.fineDati || d <= A.fineDati || movs.some(m => m.fonte === 'manuale' && !m.contanti && m.data <= d))) punti.push({ e: dataBreve(d), v: saldo });
    spese.push({ e: dataBreve(d), ec: '', v: speso });
    i++;
  }
  if (punti.length < 2) return '';
  const fmt = (v, pieno) => pieno ? euro(v) : euro(v, true);
  const quanti = punti.length;
  const sp30 = spese.slice(-30);
  const media = sp30.reduce((a, b) => a + b.v, 0) / 30;
  return scheda('Giorno per giorno', `
    <h3>Soldi sul conto</h3>
    ${linee([{ nome: 'Saldo', classe: 's1', punti }], { fmt, etichetteX: [[0, punti[0].e], [quanti - 1, punti[quanti - 1].e]] })}
    <h3>Spese di ogni giorno (ultimi 30)</h3>
    ${colonne(sp30.map((s, k) => ({ ...s, ec: k === 0 || k === 29 ? s.e : '', classe: A.perGiorno && s.v > A.perGiorno * 2 ? 's2' : 's1' })), { fmt, etichetteX: [[0, sp30[0].e], [29, sp30[29].e]] })}
    <p class="nota">In media ${euro(media)} al giorno${A.perGiorno != null ? `; oggi il tetto è ${euro(A.perGiorno)}. In giallo i giorni oltre il doppio del tetto.` : '.'}</p>`);
}
function ultimi() {
  const l = A.movs.slice(-6).reverse();
  return scheda('Ultimi movimenti', listaMov(l) + `<a class="link" href="#spese">Tutte le spese →</a>`);
}
function listaMov(l, conCategoria) {
  return `<ul class="movimenti">${l.map(m => `<li>
    <div><b>${esc(M.nomeBello(m.descr))}</b><small>${dataBreve(m.data)} · ${conCategoria && m.gruppo === 'spesa'
      ? `<select data-cat="${esc(m.id)}" aria-label="Categoria">${[...new Set([...(m.cat === M.DA_CONTROLLARE ? [M.DA_CONTROLLARE] : []), ...categorieSpesa(), M.TRASFERIMENTO, m.cat])].map(c => `<option ${c === m.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>`
      : esc(m.cat)}${m.fonte !== 'manuale' && notaDi(m) ? ' · «' + esc(notaDi(m)) + '»' : ''}${m.resto ? ' · <a href="#contanti">contanti</a>' : m.fonte === 'manuale' ? ' · scritta da te <button class="mini" data-az="togli" data-id="' + esc(m.id) + '">togli</button>' : ''}${m.gemella ? ' · PayPal' : ''}${m.comprato ? ' · ' + esc(AZ.nomeCorto(m.comprato)) : ''}${conCategoria && m.gruppo === 'spesa' && m.importo <= -50 ? (m.rada ? ' · spesa grossa' : ` · <a class="mini" href="#grosse?mov=${encodeURIComponent(m.id)}">torna ogni tanto?</a>`) : ''}</small></div>
    <span class="${m.importo > 0 && m.gruppo === 'entrata' ? 'verde' : ''}">${m.importo > 0 ? '+' : ''}${euro(m.importo)}</span></li>`).join('')}</ul>`;
}

// ---------- FISSE E ABBONAMENTI ----------
// Solo fatti letti dall'estratto, che resta sul telefono. Niente consigli, niente domande: l'incerto va in «Forse fisso».
const fisseR = () => FI.riepilogo(A, stato, A.oggi);
const quandoF = d => dataBreve(d) + (d.slice(0, 4) !== A.oggi.slice(0, 4) ? ' ' + d.slice(0, 4) : '');
function avvisoFisse(conLink = true) {
  if (!stato.movimenti.length) return '';
  const l = FI.avvisiFisse(fisseR(), A.oggi);
  if (!l.length) return '';
  const tra = f => f.tra === 0 ? 'oggi' : f.tra === 1 ? 'domani' : `tra ${f.tra} giorni (${dataBreve(f.prossimo)})`;
  return scheda('Addebiti in arrivo', l.map(f => `<p class="avv-budget"><b>${esc(f.nome)}</b> ${euro(f.importo)} · ${tra(f)}</p>`).join('') + '<p class="nota">Data stimata dai pagamenti passati.</p>' + (conLink ? '<a class="link" href="#fisse">Fisse e abbonamenti →</a>' : ''));
}
function segniFissa(f) {
  const s = [];
  if (f.aumento > 0) s.push(`<span class="segno su">▲ aumentato di ${euro(f.aumento)} dal ${esc(quandoF(f.dataCambio))}</span>`);
  if (f.fermo) { const m = Math.max(1, Math.round(f.sosta / 30)); s.push(`<span class="segno fermo">⏸ fermo da ${m} ${m === 1 ? 'mese' : 'mesi'} (ultimo ${esc(quandoF(f.ultimo))})</span>`); }
  return s.join(' ');
}
// Ogni voce si tocca e apre il dettaglio con lo storico dei pagamenti (#fissa?k=…); «Nascondi» resta un tasto a parte.
function rigaFissa(f, azione = 'fissa-nascondi', testo = 'Nascondi') {
  return `<li class="fissa"><a class="apri-fissa" href="#fissa?k=${encodeURIComponent(f.id)}"><div><b>${esc(f.nome)}</b><small>${esc(f.freq)} · ${f.prossimo ? 'prossimo addebito circa ' + esc(quandoF(f.prossimo)) : 'ultimo ' + esc(quandoF(f.ultimo))}</small>${segniFissa(f) ? `<small>${segniFissa(f)}</small>` : ''}</div>
    <span class="imp">${euro(f.importo)}</span>${FRECCIA}</a><button class="mini" data-az="${azione}" data-k="${esc(f.id)}" aria-label="${testo} ${esc(f.nome)}">${testo}</button></li>`;
}
// Dettaglio di una spesa fissa: importo, cadenza, prossimo addebito e storico dei pagamenti
function pFissa() {
  const k = new URLSearchParams((location.hash.split('?')[1] || '')).get('k') || '';
  const f = stato.movimenti.length ? fisseR().tutte.find(x => x.id === k) : null;
  if (!f) return statoVuoto('📅', 'Questa voce non c\'è più.', 'Forse l\'estratto nuovo l\'ha cambiata.', { tasto: '<a class="btn grande" href="#fisse">Torna alle fisse</a>' });
  const tipo = (FI.TIPI_FISSA.find(t => t[0] === f.tipo) || [, 'Altro che si ripete'])[1];
  const pag = (f.pagamenti || []).slice().reverse();
  const tot = pag.reduce((s, p) => s + Math.abs(p.importo || 0), 0);
  return scheda('', `<span class="et">${esc(tipo)}</span><h2 class="nome-fissa">${esc(f.nome)}</h2><p class="gran">${euro(f.importo)}</p>
      <p class="piccolo">${esc(f.freq)}${f.nelMese && f.cadenza !== 'mese' ? ' · circa ' + euro(f.nelMese) + ' al mese' : ''}</p>
      ${riga('Prossimo addebito', f.prossimo && !f.fermo ? 'circa ' + esc(quandoF(f.prossimo)) : '—')}
      ${riga('Ultimo pagamento', esc(quandoF(f.ultimo)))}${riga('Pagato dal', esc(quandoF(f.dal)))}
      ${riga('Stato', f.nascosta ? 'nascosta (non conta)' : f.fermo ? 'ferma (non conta)' : f.certa ? 'nel totale' : 'forse fissa (non conta)')}
      ${segniFissa(f) ? `<p>${segniFissa(f)}</p>` : ''}`, 'blocco') +
    scheda(`Storico dei pagamenti (${pag.length})`, `<ul class="movimenti">${pag.map(p => `<li><div><b>${esc(dataLunga(p.data))}</b></div><span>${euro(-Math.abs(p.importo))}</span></li>`).join('')}</ul><p class="nota">In tutto ${euro(tot)} nei dati caricati. Data del prossimo addebito stimata dai pagamenti passati.</p>`) +
    (f.nascosta ? bt('fissa-ripristina', 'Rimettila nel totale', `data-k="${esc(f.id)}"`, 'btn grande') : bt('fissa-nascondi', 'Non è una spesa fissa: nascondi', `data-k="${esc(f.id)}"`, 'btn grande'));
}
// Le voci divise in Abbonamenti / Spese fisse (affitto, bollette, rate) / Altro che si ripete
function gruppiFisse(l) {
  return FI.TIPI_FISSA.map(([id, nome]) => {
    const g = l.filter(f => (f.tipo || 'altro') === id);
    if (!g.length) return '';
    const tot = g.reduce((s, f) => s + f.nelMese, 0);
    return scheda(`${nome} · ${euro(tot, true)} al mese`, elencoFisse(g));
  }).join('');
}
const elencoFisse = l => `<ul class="movimenti fisse">${l.map(f => rigaFissa(f)).join('')}</ul>`;
const schedeSpese = v => `<div class="schede-tab" role="tablist"><a role="tab" href="#spese" aria-selected="${v === 'spese'}">Del mese</a><a role="tab" href="#fisse" aria-selected="${v === 'fisse'}">Fisse</a></div>`;
function pFisse() { return schedeSpese('fisse') + pFisseDentro(); }
function pFisseDentro() {
  if (!stato.movimenti.length) return statoVuoto('📅', 'Nessuna spesa fissa ancora.', 'Carica l\'estratto: trovo da solo gli abbonamenti.');
  const R = fisseR();
  const n = R.mensili.length + R.altre.length;
  const resta = R.stipendio != null ? `<p>Stipendio medio <b>${euro(R.stipendio, true)}</b> · dopo le fisse restano <b class="${R.resta < 0 ? 'rosso' : ''}">${euro(R.resta, true)}</b> al mese</p>` : '';
  const p = R.periodo, quanto = p.da ? ` L'estratto va dal ${dataLunga(p.da)} al ${dataLunga(p.a)} (circa ${p.mesi} ${p.mesi === 1 ? 'mese' : 'mesi'}).` : '';
  const perche = R.forse.length ? `Nessun pagamento sicuro, ma ${R.forse.length} ${R.forse.length === 1 ? 'possibile' : 'possibili'}: li vedi qui sotto.`
    : `Ho cercato in ${R.nOperazioni} operazioni e non ho trovato pagamenti ripetuti.${p.mesi && p.mesi < 3 ? ' Con pochi mesi di estratto ne servono almeno 2 uguali a distanza regolare: caricando più storia ne trovo di più.' : ''}${quanto}`;
  const testa = scheda('', `<span class="et">Spese fisse al mese</span><p class="gran">${n ? grande(R.totaleMese) : '—'}</p>
    ${n ? `<p class="piccolo">${R.mensili.length ? 'Ogni mese ' + euro(R.totaleMensili, true) : ''}${R.mensili.length && R.altre.length ? ' + ' : ''}${R.altre.length ? 'annuali e altri ' + euro(R.totaleAltre, true) + ' (divisi per 12)' : ''}</p>` : `<p class="piccolo">${perche}</p>`}${resta}`, 'blocco');
  const righeC = R.candidati.map(c => `<li class="fissa"><div><b>${esc(c.nome)}</b><small>${c.volte === 1 ? 'una volta sola' : c.volte + ' volte'} · ultimo ${esc(quandoF(c.ultimo))}</small><small>${esc(c.perche)}</small></div><span class="imp">${euro(c.medio)}</span></li>`).join('');
  const testoForse = '<p class="piccolo">Tornano, ma con importi diversi o poche volte (anche solo 2): non li metto nel totale.</p>' + elencoFisse(R.forse);
  const forse = !R.forse.length ? '' : n ? voce('fisse-forse', `Forse fisso (${R.forse.length})`, testoForse) : scheda(`Forse fisso (${R.forse.length})`, testoForse);
  const cand = !R.candidati.length ? (n || R.forse.length ? '' : scheda('Possibili candidati', '<p class="piccolo">Nessun candidato: non ci sono pagamenti ripetuti, nemmeno a ritmo irregolare.</p>'))
    : n || R.forse.length ? voce('fisse-candidati', `Altri possibili (${R.candidati.length})`, '<p class="piccolo">Si ripetono senza un ritmo chiaro, o li ho visti una volta sola. Non li metto nel totale.</p><ul class="movimenti fisse">' + righeC + '</ul>')
      : scheda('Possibili candidati', '<p class="piccolo">Si ripetono senza un ritmo chiaro, o li ho visti una volta sola. Non li metto nel totale.</p><ul class="movimenti fisse">' + righeC + '</ul>');
  return testa + avvisoFisse(false) + (n ? '' : forse + cand) +
    gruppiFisse([...R.mensili, ...R.altre]) +
    (R.ferme.length ? voce('fisse-ferme', `Ferme da un po' (${R.ferme.length})`, '<p class="piccolo">Non tornano da più del solito: non contano nel totale.</p>' + elencoFisse(R.ferme)) : '') +
    (n ? forse + cand : '') +
    (R.nascoste.length ? voce('fisse-nascoste', `Nascosti (${R.nascoste.length})`, '<p class="piccolo">Non contano nel totale. Puoi rimetterli quando vuoi.</p><ul class="movimenti fisse">' + R.nascoste.map(f => rigaFissa(f, 'fissa-ripristina', 'Ripristina')).join('') + '</ul>') : '') +
    `<p class="nota">Letti dall'estratto, solo sul tuo telefono. «Nascondi» non cancella niente.</p>`;
}

// ---------- DOMANDE ----------
// Una alla volta, risposta con un tocco, ricordata per quel nome. Non risponde? Nulla si blocca.
const rimandate = new Set(); // «Dopo»: vanno in fondo (solo finché l'app è aperta)
let ultimaRisposta = null;
let modifica = null; // risposta già data che si sta cambiando: { verso, chiave }
let dubbio = null; // testo scritto non chiaro: { id, scritto, perche, nota, scelte }
const bt = (az, testo, extra = '', classe = 'btn') => `<button class="${classe}" data-az="${az}" ${extra}>${testo}</button>`;
const quantiMov = n => n === 1 ? '1 movimento' : n + ' movimenti';
// la domanda mostrata adesso: quella che si sta cambiando, altrimenti la prima in coda
const schedaDi = (verso, chiave) => verso === 'mov' ? M.schedaMovimento(A.movs, chiave) : M.schedaNegozio(A.movs, verso, chiave);
function domandaDi(id) {
  if (modifica && modifica.verso + '|' + modifica.chiave === id) return schedaDi(modifica.verso, modifica.chiave);
  return A.domande.find(x => x.id === id);
}
function pDomande() {
  if (!stato.movimenti.length) return benvenuto('Nessuna domanda.', 'Quando carichi l\'estratto, se ho un dubbio te lo chiedo qui.');
  const coda = [...A.domande.filter(d => !rimandate.has(d.id)), ...A.domande.filter(d => rimandate.has(d.id))];
  const inModifica = modifica && schedaDi(modifica.verso, modifica.chiave);
  const d = inModifica || coda[0];
  const u = ultimaRisposta;
  const annulla = u ? `<p class="nota ultima">Ultima risposta: «${esc(u.nome)}» → ${esc(u.cat)}. ${u.verso === 'mov' ? 'Vale solo per questo acquisto.' : `Vale per <b>${quantiMov(u.n)}</b> di questo negozio e per i prossimi.`}${u.nuova ? ' Ho creato la categoria nuova: da ora te la propongo.' : ''}${u.nota ? ' Nota: «' + esc(u.nota) + '».' : ''} ${bt('cambia', 'Cambia', `data-chiave="${esc(u.chiave)}" data-verso="${u.verso}"`, 'mini')} ${bt('annulla-risposta', 'Annulla', '', 'mini')}</p>` : '';
  let carta;
  if (!d) carta = statoVuoto('✅', 'Nessuna domanda in attesa.', 'Le categorie sono a posto: guarda le tue spese.', { tasto: '<a class="btn grande" href="#spese">Guarda le spese</a>' }) + annulla;
  else {
    const nota = (stato.note || {})[d.id];
    const incerto = dubbio && dubbio.id === d.id ? dubbio : null;
    const data = `data-id="${esc(d.id)}"`;
    carta = scheda(inModifica ? 'Cambia risposta' : 'Domande', `
      ${inModifica ? '' : `<p class="piccolo">${A.domande.length === 1 ? 'Ne resta 1' : 'Ne restano ' + A.domande.length}, prima le cifre più grosse.</p>`}
      <p class="domanda-nome">${esc(d.nome)}</p>
      <p>${d.verso === 'spesa' ? 'Hai speso' : 'Hai ricevuto'} <b>${euro(d.totale)}</b> ${d.n === 1 ? `il ${dataLunga(d.a)}` : `in ${d.n} volte, dal ${dataBreve(d.da)} al ${dataLunga(d.a)}`}.</p>
      <p class="piccolo">${d.singolo ? 'Qui si compra di tutto: la risposta vale solo per questo acquisto.' : `La risposta vale per <b>${quantiMov(d.n)}</b> di questo negozio e per i prossimi.`}</p>
      <p><b>${d.singolo ? 'Cosa hai comprato?' : d.verso === 'spesa' ? 'Che spesa è?' : 'Che soldi sono?'}</b></p>
      <div class="scelte">${categoriePer(d, stato).map(c => bt('rispondi', esc(c), `${data} data-cat-r="${esc(c)}"`, c === d.attuale ? 'btn pri' : 'btn')).join('')}</div>
      <form data-form="scrivi" ${data} class="form in-linea scrivi"><label>Scrivi tu<input name="testo" type="text" maxlength="120" autocomplete="off" enterkeyhint="send" placeholder="una categoria o due parole" value="${esc(incerto ? incerto.scritto : '')}" required></label><button class="btn">Invia</button></form>
      ${incerto ? `<div class="esito-dubbio dubbio-testo" role="alert"><p><b>${esc(incerto.perche)}</b> Tocca quello giusto, oppure riscrivi.</p>
        <div class="scelte">${incerto.scelte.map((s, i) => bt('scegli-dubbio', (s.nuova ? 'Nuova: ' : '') + esc(s.cat), `data-i="${i}"`)).join('')}</div></div>` : ''}
      <p class="nota">Ora è in «${esc(d.attuale)}» (${esc(d.perche)}).${nota ? ' La tua nota: «' + esc(nota) + '».' : ''}</p>
      ${inModifica ? bt('fine-modifica', 'Lascia com\'è') : coda.length > 1 ? bt('dopo', 'Dopo', data) : ''}
      ${annulla}`);
  }
  return carta + tueRisposte() + comeDecido();
}
function tueRisposte() {
  const risposte = [...Object.entries(stato.regole || {}).map(([k, c]) => [k, c, 'spesa']), ...Object.entries(stato.regoleEntrate || {}).map(([k, c]) => [k, c, 'entrata'])].sort();
  return voce('risposte', `Le tue risposte (${risposte.length})`, risposte.length ? `<ul class="movimenti">${risposte.map(([k, c, v]) => {
    const n = M.stessoNegozio(A.movs, v, k).length, nota = (stato.note || {})[v + '|' + k];
    const chi = `data-chiave="${esc(k)}" data-verso="${v}"`;
    return `<li><div><b>${esc(k)}</b><small>${esc(c)} · ${quantiMov(n)}${nota ? ' · «' + esc(nota) + '»' : ''}</small></div><span>${n ? bt('cambia', 'cambia', chi, 'mini') : ''} ${bt('dimentica', 'dimentica', chi, 'mini')}</span></li>`;
  }).join('')}</ul>` : '<p class="piccolo">Ancora nessuna.</p>');
}
function comeDecido() {
  return voce('come', 'Come decido la categoria', `
    <p>Guardo il <b>nome del negozio</b> (o la descrizione) e il tipo di operazione scritti nell'estratto. Vale la prima regola che si applica:</p>
    <ol class="punti">
      <li><b>Soldi tra i tuoi conti:</b> prima di novembre 2026, un bonifico in entrata con scritto «Intesa» o «Sanpaolo» è un «${M.DA_INTESA}». Non è un'entrata di lavoro.</li>
      <li><b>Esportazione operazioni:</b> il tipo di operazione è scritto da Trade Republic; per la carta uso il tipo di negozio (supermercato, carburante, bar…). I prelievi non sono spese. I bonifici a tuo nome sono «Trasferimento».</li>
      <li><b>PayPal:</b> la stessa spesa compare su PayPal e su Trade Republic: la conto una volta sola, nella riga PayPal, che ha il nome vero del negozio.</li>
      <li><b>Investimenti:</b> acquisti, vendite e piani di accumulo (c'è il codice del titolo o parole come «piano di accumulo»).</li>
      <li><b>Entrate:</b> prima conta quello che hai risposto tu; poi interessi e dividendi; poi rimborsi sulla carta. Un bonifico di almeno 200 € che si ripete in 2 mesi prima di novembre 2026 lo considero da Intesa (e te lo chiedo).</li>
      <li><b>Stipendio:</b> solo da novembre 2026 e solo il bonifico del tuo datore di lavoro. Se è molto diverso dal solito lo conto come entrata straordinaria.</li>
      <li><b>Spese corrette da te:</b> se hai cambiato la categoria o risposto a una domanda, vale quello.</li>
      <li><b>Tasse e commissioni:</b> quando è scritto (imposta, commissione…).</li>
      <li><b>Parole note nel nome:</b> per esempio «Esselunga» è spesa alimentare, «Netflix» abbonamento, «Trenitalia» trasporti, «farmacia» salute.</li>
      <li>Se niente di questo si applica, resta in <b>«${M.DA_CONTROLLARE}»</b> e te lo chiedo, una domanda alla volta. La risposta vale per sempre per quel negozio.</li>
      <li><b>Negozi che vendono di tutto</b> (per esempio Amazon): se trovo l'ordine nelle tue mail leggo da lì cosa hai comprato; altrimenti da 50 € in su te lo chiedo.</li>
    </ol>
    <p class="nota">Sono regole semplici e possono sbagliare: per correggere cambia la categoria in «Spese». L'intelligenza artificiale non legge i tuoi movimenti.</p>`);
}
// Salva la risposta per quel negozio: vale per tutti i suoi movimenti, anche quelli corretti a mano uno per uno.
function rispondi(id, cat, { nota = '', nuova = false } = {}) {
  const d = domandaDi(id); if (!d) return;
  if (d.singolo) return rispondiSingolo(d, cat, { nota, nuova });
  const campo = d.verso === 'spesa' ? 'regole' : 'regoleEntrate';
  const mie = d.verso === 'spesa' ? 'mieCategorie' : 'mieEntrate';
  stato[campo] = stato[campo] || {}; stato.note = stato.note || {}; stato[mie] = stato[mie] || [];
  const movs = M.stessoNegozio(stato.movimenti, d.verso, d.chiave);
  const creata = nuova && !categoriePer(d, stato).includes(cat);
  ultimaRisposta = { campo, mie, id: d.id, chiave: d.chiave, verso: d.verso, nome: d.nome, cat, n: movs.length, nuova: creata, nota,
    prima: stato[campo][d.chiave], notaPrima: stato.note[d.id], manuali: movs.filter(m => m.catManuale).map(m => [m.id, m.catManuale]) };
  if (creata) stato[mie].push(cat);
  stato[campo][d.chiave] = cat;
  if (nota) stato.note[d.id] = nota;
  for (const m of movs) delete m.catManuale;
  rimandate.delete(id); modifica = null; dubbio = null;
  salva(); disegna(); avviso(`Ok: «${d.nome}» → ${cat} (${quantiMov(movs.length)}).`);
}
// Negozi che vendono di tutto: la risposta resta solo su quell'acquisto.
function rispondiSingolo(d, cat, { nota, nuova }) {
  const m = stato.movimenti.find(x => 'mov|' + x.id === d.id); if (!m) return;
  const creata = nuova && !categoriePer(d, stato).includes(cat);
  stato.note = stato.note || {}; stato.mieCategorie = stato.mieCategorie || [];
  ultimaRisposta = { mie: 'mieCategorie', id: d.id, chiave: m.id, verso: 'mov', nome: d.nome, cat, n: 1, nuova: creata, nota, notaPrima: stato.note[d.id], manuali: [[m.id, m.catManuale]] };
  if (creata) stato.mieCategorie.push(cat);
  m.catManuale = cat;
  if (nota) stato.note[d.id] = nota;
  rimandate.delete(d.id); modifica = null; dubbio = null;
  salva(); disegna(); avviso(`Ok: questo acquisto su «${d.nome}» → ${cat}.`);
}
function scrivi(id, testo) {
  const d = domandaDi(id); if (!d) return;
  const r = interpreta(testo, d, stato);
  if (r.tipo === 'chiedi') { dubbio = { id, scritto: testo.trim(), ...r }; disegna(); return; }
  rispondi(id, r.cat, { nota: r.nota, nuova: r.tipo === 'nuova' });
}
function annullaRisposta() {
  const u = ultimaRisposta; if (!u) return;
  if (u.verso === 'mov') { /* nessuna regola da togliere */ }
  else if (u.prima === undefined) delete stato[u.campo][u.chiave]; else stato[u.campo][u.chiave] = u.prima;
  if (u.notaPrima === undefined) delete stato.note[u.id]; else stato.note[u.id] = u.notaPrima;
  if (u.nuova) stato[u.mie] = stato[u.mie].filter(c => c !== u.cat);
  for (const [id, c] of u.manuali) { const m = stato.movimenti.find(x => x.id === id); if (m) { if (c) m.catManuale = c; else delete m.catManuale; } }
  ultimaRisposta = null; modifica = null; dubbio = null; salva(); disegna();
}
function dimentica(chiave, verso) {
  delete (stato[verso === 'spesa' ? 'regole' : 'regoleEntrate'] || {})[chiave];
  delete (stato.note || {})[verso + '|' + chiave];
  for (const m of M.stessoNegozio(stato.movimenti, verso, chiave)) delete m.catManuale;
  ultimaRisposta = null; modifica = null; dubbio = null; salva(); disegna();
}
const avvisoDomande = () => A.domande.length ? scheda('', `<p><b>${A.domande.length === 1 ? 'Ho 1 domanda' : 'Ho ' + A.domande.length + ' domande'}</b> per sistemare le categorie. Un tocco o due parole, quando vuoi.</p><a class="btn pri" href="#domande">Rispondi</a>`, 'evidenza') : '';

// ---------- periodi: prima e dopo lo stipendio su Trade Republic ----------
function periodi() {
  const blocco = (titolo, nota, mesi, colonna, campo) => mesi.length ? `<h3>${titolo}</h3><p class="piccolo">${nota}</p>
    <table class="per-anno"><tr><th>Mese</th><th>Spese</th><th>${colonna}</th></tr>${mesi.map(r => `<tr><td>${nomeMese(r.mese)}</td><td>${euro(r.spese)}</td><td>${euro(r[campo])}</td></tr>`).join('')}</table>` : '';
  const soglia = M.mese(M.INIZIO_STIPENDIO);
  return scheda('Periodi', blocco('Fino a ottobre 2026 · stipendio su Intesa', 'In questo periodo non c\'è nessuno stipendio. I bonifici da Intesa sono soldi tuoi spostati: non contano come entrate né come risparmio. Le spese contano tutte (categorie, abbonamenti, spese fisse).', A.mesi.filter(r => r.mese < soglia), 'Da Intesa', 'daIntesa')
    + blocco('Da novembre 2026 · stipendio su Trade Republic', 'Entrate e stipendio si contano da qui.', A.mesi.filter(r => r.mese >= soglia), 'Entrate', 'entrate'));
}

// ---------- riquadro «Controllo cifre» ----------
const SEGNO = { ok: '✓', guarda: '!', nonposso: '?' };
function riquadroControllo(nome, c) {
  if (!c) return '';
  const titolo = c.stato === 'ok' ? 'tutto ok' : c.stato === 'parziale' ? 'niente di strano, ma non ho potuto verificare tutto' : c.nRighe ? `${c.nRighe === 1 ? '1 riga' : c.nRighe + ' righe'} da guardare` : 'qualcosa non torna';
  return `<div class="controllo ${c.stato}"><b>Controllo cifre: ${titolo}</b>${nome ? `<small>${esc(nome)}</small>` : ''}
    <ul class="punti">${c.voci.map(v => `<li class="${v.esito}"><i>${SEGNO[v.esito]}</i> <b>${v.nome}:</b> ${esc(v.testo)}</li>`).join('')}</ul>
    ${c.righe.length ? `<ul class="movimenti dubbi">${c.righe.map(r => `<li><div><b>${esc(r.descr)}</b><small>${gmA(r.data)} · ${esc(r.motivo)}</small></div><span>${euroSegno(r.importo)}</span></li>`).join('')}</ul>${c.nRighe > c.righe.length ? `<p class="nota">…e altre ${c.nRighe - c.righe.length}.</p>` : ''}` : ''}</div>`;
}

// ---------- riepilogo di un estratto CSV ----------
function bloccoRiepilogo(r, righe) {
  if (!r) return '';
  return `<p>Periodo: <b>${gmA(r.da)} – ${gmA(r.a)}</b>${righe ? ` · righe nel file: <b>${righe}</b>` : ''}</p>
    ${riga('Totale entrate', euro(r.entrate))}${riga('Totale investito', euro(r.investito))}
    ${r.rientrato ? riga('Rientrato da vendite', euro(r.rientrato)) : ''}${r.spostati ? riga('Soldi tuoi arrivati da altri conti (non sono entrate)', euro(r.spostati)) : ''}${r.prelievi ? riga('Prelievi in contanti (non sono spese)', euro(r.prelievi)) : ''}
    <table class="per-anno"><tr><th>Mese</th><th>Spese con carta</th></tr>${r.carta.map(([k, v]) => `<tr><td>${nomeMese(k)}</td><td>${euro(v)}</td></tr>`).join('')}</table>
    <details class="aiuto"><summary>Somme per tipo di operazione</summary><table class="per-anno"><tr><th>Tipo</th><th>Righe</th><th>Somma</th></tr>${r.tipi.map(([g, n, v]) => `<tr><td>${NOMI_GENERE[g]}</td><td>${n}</td><td>${euro(v)}</td></tr>`).join('')}</table></details>`;
}
// quale dei nomi nei bonifici sono io (resta solo sul telefono)
function sceltaNome() {
  const n = new Map();
  for (const m of stato.movimenti) if (m.chi && !/paypal/i.test(m.chi)) n.set(m.chi, (n.get(m.chi) || 0) + 1);
  const mio = M.nomeTitolare(stato);
  const nomi = [...n].sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
  return `<div class="scelte">${nomi.map(x => bt('mio-nome', esc(x), `data-nome="${esc(x)}"`, x === mio ? 'btn pri' : 'btn')).join('')}${bt('mio-nome', 'Nessuno di questi', 'data-nome=""')}</div>`;
}

// ---------- SPESE ----------
function pSpese() { return schedeSpese('spese') + pSpeseDentro(); }
function pSpeseDentro() {
  if (!stato.movimenti.length) return statoVuoto('🧾', 'Nessuna spesa ancora.', 'Carica l\'estratto del conto e le vedi qui.', { aiuto: true });
  const mesi = A.mesi.filter(r => r.spese > 0 || r.entrate > 0 || r.daIntesa > 0 || r.prelievi > 0);
  if (!mesi.length) return statoVuoto('🧾', 'Nessuna spesa in questo estratto.', 'Carica un estratto più recente.');
  const k = meseScelto && mesi.some(r => r.mese === meseScelto) ? meseScelto : mesi[mesi.length - 1].mese;
  const r = mesi.find(x => x.mese === k);
  const altri = A.mesiCompleti.filter(x => x.mese !== k);
  const mediaCat = c => altri.length ? altri.reduce((s, x) => s + (x.cat[c] || 0), 0) / altri.length : null;
  const mediaTot = altri.length ? altri.reduce((s, x) => s + x.spese, 0) / altri.length : null;
  const cats = Object.entries(r.cat).sort((a, b) => b[1] - a[1]);
  const max = Math.max(...cats.map(c => c[1]), 1);
  const barre = cats.map(([c, v]) => {
    const med = mediaCat(c); const diff = med ? (v - med) / med : null;
    const nota = diff == null ? '' : Math.abs(diff) < 0.15 ? 'come al solito' : diff > 0 ? `+${Math.round(diff * 100)}% del solito` : `${Math.round(diff * 100)}% del solito`;
    return `<button class="barra-cat ${filtroCat === c ? 'scelta' : ''}" data-az="filtro" data-cat-f="${esc(c)}">
      <span class="nome">${esc(c)}</span><span class="val">${euro(v, true)}</span>
      <span class="traccia"><span style="width:${(v / max * 100).toFixed(1)}%"></span></span>
      <small class="${diff > 0.3 ? 'arancio' : ''}">${nota}</small></button>`;
  }).join('');
  const lista = A.movs.filter(m => M.mese(m.data) === k && (!filtroCat || m.cat === filtroCat)).reverse();
  const ultimi12 = A.mesi.slice(-12);
  return scheda('', `
      <label class="scegli-mese">Mese <select data-az-change="mese">${mesi.map(x => `<option value="${x.mese}" ${x.mese === k ? 'selected' : ''}>${nomeMese(x.mese)}</option>`).join('')}</select></label>
      <p class="numerone">${euro(r.spese, true)}<small> spesi</small></p>
      <p class="piccolo">${mediaTot ? `Di solito ${euro(mediaTot, true)} al mese. ` : ''}${k < M.mese(M.INIZIO_STIPENDIO) ? `Da Intesa ${euro(r.daIntesa, true)} (non è un\'entrata)` : `Entrate ${euro(r.entrate, true)}`}${r.investito ? ` · investiti ${euro(r.investito, true)}` : ''}${r.prelievi ? ` · prelevati in contanti ${euro(r.prelievi, true)} (non contati nelle spese)` : ''}</p>
      <div class="categorie">${barre}</div>
      <p class="nota">Tocca una categoria per vedere solo quelle spese.</p>`) +
    voce('segna', 'Segna una spesa a mano', segnaSpesa()) +
    voce('mov', `Movimenti di ${nomeMese(k)}${filtroCat ? ' · ' + esc(filtroCat) : ''}`,
      (filtroCat ? '<button class="mini" data-az="filtro" data-cat-f="">Mostra tutti</button>' : '') + listaMov(lista, true) + '<p class="nota">Se una categoria è sbagliata cambiala: l\'app se lo ricorda per quel negozio.</p>') +
    voce('permese', 'Confronto tra i mesi', periodi() + scheda('Spese per mese', colonne(ultimi12.map(x => ({ e: nomeMese(x.mese), ec: nomeMese(x.mese, true).split(' ')[0], v: x.spese, classe: x.mese === k ? 's3' : 's1' })), { fmt: (v, p) => euro(v, !p) }))) +
    voce('grafici', 'Giorno per giorno e ultimi movimenti', giornoPerGiorno() + ultimi());
}

// ---------- ARCHIVIO STORICO ----------
// Banca dati: i movimenti prima del 1/11/2026. Sola lettura, nessun totale, nessun conteggio nei dati dell'app.
function pArchivio() {
  const l = A.archivio;
  if (!l.length) return stato.movimenti.length
    ? statoVuoto('🗄️', 'Nessun movimento prima del 1° dicembre 2026.', 'Se ne hai di più vecchi, carica l\'estratto con tutta la storia.')
    : benvenuto('Archivio vuoto.', 'Carica l\'estratto: qui finiscono i movimenti più vecchi.');
  const perMese = new Map();
  for (const m of l) { const k = M.mese(m.data); if (!perMese.has(k)) perMese.set(k, []); perMese.get(k).push(m); }
  const riga1 = m => `<li><div><b>${esc(M.nomeBello(m.descr) || m.tipo || 'Movimento')}</b><small>${dataBreve(m.data)} · ${esc(m.cat || '')}</small></div><span>${euroSegno(m.importo)}</span></li>`;
  const mesi = [...perMese.keys()].sort().reverse();
  return scheda('Archivio storico', `<p class="piccolo"><b>${l.length} movimenti</b> dal ${dataLunga(l[0].data)} al ${dataLunga(l[l.length - 1].data)}. Restano sul telefono come banca dati: non vengono contati nei totali, nel budget né nelle spese fisse. Sola lettura.</p>`) +
    mesi.map(k => voce('arc-' + k, `${nomeMese(k)} (${perMese.get(k).length})`, `<ul class="movimenti">${[...perMese.get(k)].reverse().map(riga1).join('')}</ul>`)).join('');
}

// ---------- INVESTIMENTI ----------
const NON_CONSULENTE = 'Soldi mostra i numeri, non è un consulente finanziario.';
const quando = il => !il ? 'in una data che non so' : `il ${dataLunga(il.slice(0, 10))}${il.length > 10 ? ' alle ' + new Date(il).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) : ''}`;
const conSegno = n => (n > 0.004 ? '+' : '') + euro(n);
const colore = n => n >= 0 ? 'verde' : 'rosso';
const percentoTesto = p => (p > 0 ? '+' : '') + p.toFixed(1).replace('.', ',') + '%';
const avvisiValore = l => l.map(t => `<p class="esito-dubbio">${t}</p>`).join('');
const campo = (v) => v != null ? String(v).replace('.', ',') : '';

// Prezzi crypto: si ridisegna solo se non stai scrivendo in un campo.
function aggiornaPrezzi() {
  PR.aggiorna().then(nuovi => { if (nuovi && location.hash === '#investimenti' && !document.activeElement.matches('input, textarea, select')) disegna(); });
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && location.hash === '#investimenti') disegna(); });
setInterval(() => { if (!document.hidden && location.hash === '#investimenti' && !document.activeElement.matches('input, textarea, select')) disegna(); }, PR.OGNI_MS + 1000);

let erroreTitoli = '', fermoTitoli = 0;
const ricerche = {}; // risultati delle ricerche, solo finché l'app è aperta
const stoScrivendo = () => document.activeElement && document.activeElement.matches && document.activeElement.matches('input, textarea, select');
function aggiornaTitoli(chiavi) {
  if (Date.now() < fermoTitoli) return;
  TI.aggiorna(chiavi).then(r => {
    const prima = erroreTitoli;
    if (r.errore) { erroreTitoli = r.errore; fermoTitoli = Date.now() + (r.tipo === 'limite' ? 3 * 3600000 : PR.OGNI_MS); } else if (r.nuovi) erroreTitoli = '';
    if ((r.nuovi || erroreTitoli !== prima) && ['#investimenti', '#oggi', ''].includes(location.hash) && !stoScrivendo()) disegna();
  });
}
// All'apertura (e quando torni sull'app): i prezzi di ETF e azioni partono da soli, senza aprire Investimenti. Al massimo una lettura al giorno per titolo.
function prezziAllAvvio() {
  try {
    if (!A || !stato.movimenti.length || !TI.chiave()) return;
    const P = portafoglio(A, stato, PR.salvati(), TI.perPosizione());
    const chiavi = [...P.aperte.filter(p => !p.crypto && p.quote).map(p => p.chiave), ...chiaviSeguite()];
    if (chiavi.length) aggiornaTitoli(chiavi);
    if (P.aperte.some(p => p.crypto)) aggiornaPrezzi();
  } catch {}
}
// ordini Amazon dall'archivio privato (solo se c'è la chiave): si aggiungono a quelli già sul telefono
function ordiniAllAvvio() {
  PR.ordiniAmazon().then(l => {
    if (!l || stato.demo || inLettura || inSospeso || !AZ.unisci(stato, l)) return;
    salva(); if (!document.activeElement.matches('input, textarea, select')) disegna();
  }).catch(() => {});
}
// totali per Willy: partono qualche secondo dopo l'ultimo cambiamento, solo con l'estratto vero di dicembre
let attesaWilly = 0;
function totaliPerWilly() {
  clearTimeout(attesaWilly);
  attesaWilly = setTimeout(() => {
    if (stato.demo || inLettura || inSospeso) return;
    const si = stato.impostazioni.willy !== false && A && analisi();
    WI.manda(si ? WI.totali(A.mesi, A.copre, M.CATEGORIE.concat(M.DA_CONTROLLARE)) : {}).catch(() => {});
  }, 4000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { prezziAllAvvio(); ordiniAllAvvio(); totaliPerWilly(); } });
async function cercaTitolo(pos, testo) {
  ricerche[pos] = { testo, attesa: true }; disegna();
  ricerche[pos] = { testo, ...await TI.cerca(testo) }; disegna();
}
function collegaTitolo(p) {
  if (p.crypto || !TI.chiave() || !p.quote) return '';
  const t = TI.scelti()[p.chiave];
  if (t) return `<p class="nota">Prezzo automatico: ${esc(t.nome)} (${esc(t.sigla)})${p.auto ? '' : TI.perPosizione()[p.chiave] ? '' : ', in attesa del primo prezzo'}. <button class="mini" data-az="cambia-titolo" data-chiave="${esc(p.chiave)}">Cambia titolo</button></p>`;
  const r = ricerche[p.chiave] || {};
  const lista = !r.trovati ? '' : !r.trovati.length ? '<p class="esito-dubbio">Non ho trovato niente. Prova con meno parole o con la sigla di borsa.</p>'
    : `<ul class="movimenti">${r.trovati.map(x => `<li><div><b>${esc(x.nome)}</b><small>${esc(x.sigla)} · ${esc(x.borsa)} · ${esc(x.valuta)}</small></div><span>${x.valuta === 'EUR' ? `<button class="btn piccolo" data-az="scegli-titolo" data-chiave="${esc(p.chiave)}" data-sigla="${esc(x.sigla)}" data-nome="${esc(x.nome)}">È questo</button>` : '<small>non in euro</small>'}</span></li>`).join('')}</ul>${r.trovati.some(x => x.valuta === 'EUR') ? '' : '<p class="esito-dubbio">Nessuno di questi è in euro: prova con la sigla di borsa, oppure scrivi il valore a mano.</p>'}`;
  return `<form data-form="cerca-titolo" data-chiave="${esc(p.chiave)}" class="form in-linea"><label>Cerca questo titolo (nome o sigla)<input name="testo" value="${esc(r.testo ?? TI.parole(p.nome))}"></label><button class="btn piccolo" ${r.attesa ? 'disabled' : ''}>${r.attesa ? 'Cerco…' : 'Cerca'}</button></form>${r.errore ? `<p class="esito-dubbio">${esc(r.errore)}</p>` : ''}${lista}`;
}
// Riga di stato dei prezzi (sotto la cifra grande): dice se il prezzo si aggiorna da solo e, se no, perché.
let passiAperti = false, trovaInCorso = false;
function rigaPrezzi(P) {
  const titoli = P.aperte.filter(p => !p.crypto && p.quote).map(p => ({ chiave: p.chiave, nome: p.nome }));
  const cr = P.aperte.some(p => p.crypto) ? '<p class="nota">Crypto: prezzo automatico, si aggiorna da solo ogni 15 minuti.</p>' : '';
  const d = TI.diagnosi(titoli);
  if (d.livello === 'niente') return cr;
  const ok = d.livello === 'ok';
  let h = `<p class="nota stato-prezzi ${ok ? 'prezzi-ok' : 'prezzi-no'}"><b>${ok ? '✓ ' : ''}${esc(d.riga)}</b>${d.livello === 'manca' ? ' <button class="mini" data-az="passi-codice">Come si fa (3 passi)</button>' : ''}${d.dettaglio ? `<br>${esc(d.dettaglio)}` : ''}</p>`;
  if (d.livello === 'manca') h += (passiAperti ? `<div class="aiuto-aperto"><p class="piccolo"><b>Ci vogliono 3 passi, gratis e senza carta:</b></p>${PASSI_CODICE()}<button class="btn pri" data-az="incolla-codice">Ho il codice: incollalo</button>${incollaAMano ? formCodice() : ''}</div>` : '') +
    '<p class="nota">ETF e azioni: il prezzo si legge una volta al giorno, solo con il codice gratuito di Alpha Vantage. Senza codice scrivi tu il valore (in «Quanto valgono oggi»).</p>';
  else if (d.problemi.length) {
    h += `<ul class="movimenti prezzi-problemi">${d.problemi.slice(0, 5).map(x => `<li><div><b>${esc(x.nome)}</b><small>${esc(x.motivo)}</small></div></li>`).join('')}</ul>`;
    const senza = d.problemi.some(x => x.azione === 'cerca' && !TI.scelti()[x.chiave]);
    h += `<div class="scelte">${senza ? `<button class="btn" data-az="trova-simboli" ${trovaInCorso ? 'disabled' : ''}>${trovaInCorso ? 'Cerco…' : 'Trova i simboli'}</button>` : ''}<button class="btn" data-az="a-mano">Scrivi il valore a mano</button></div>`;
    if (senza) h += '<p class="nota">«Trova i simboli» manda ad Alpha Vantage solo i nomi di questi titoli, mai quote né soldi.</p>';
    h += '<p class="nota">Il servizio gratuito copre bene le azioni e gli ETF di Stati Uniti e Germania, ma non molti ETF europei: se un titolo non c’è, il valore a mano è il ripiego.</p>';
  }
  return cr + h;
}
async function trovaSimboli() {
  const P = portafoglio(A, stato, PR.salvati(), TI.perPosizione());
  const titoli = P.aperte.filter(p => !p.crypto && p.quote).map(p => ({ chiave: p.chiave, nome: p.nome }));
  trovaInCorso = true; disegna();
  const r = await TI.trovaSimboli(titoli);
  trovaInCorso = false;
  for (const x of r.daScegliere) ricerche[x.chiave] = { testo: x.testo, trovati: x.trovati };
  if (r.errore) { erroreTitoli = r.errore; fermoTitoli = Date.now() + (r.tipo === 'limite' ? 3 * 3600000 : PR.OGNI_MS); }
  else { erroreTitoli = ''; fermoTitoli = 0; }
  if (r.daScegliere.length) for (const x of r.daScegliere) aperte.add('t-' + x.chiave);
  disegna();
  avviso(r.errore ? r.errore : r.collegati ? `Collegati ${r.collegati} titoli: il prezzo arriva tra un attimo.` : r.daScegliere.length ? 'Non riesco a scegliere da solo: apri «Dettagli» del titolo e premi «È questo».' : 'Fatto.');
  if (r.collegati) prezziAllAvvio();
}
// In cima: il codice (manca / attivo) e un solo campo per cercare.
let incollaAMano = false, provaCodice = false, daAbbinare = null;
const PASSI_CODICE = () => `<ol class="piccolo"><li>Tocca «Apri l'iscrizione» qui sotto (la pagina è in inglese).</li><li>Scegli «Investor», in «Organization» scrivi «personal», poi la tua email.</li><li>Premi «GET FREE API KEY» e copia il codice. Non serve nessuna carta.</li></ol><a class="btn" href="${TI.ISCRIZIONE}" target="_blank" rel="noopener noreferrer">Apri l'iscrizione</a>`;
const formCodice = () => `<form data-form="chiave-prezzi" class="form in-linea"><label>Codice di Alpha Vantage<input name="chiave" type="password" autocomplete="off" placeholder="incolla qui"></label><button class="btn piccolo">Salva</button></form>`;
function statoCodice() {
  if (!TI.chiave()) return scheda('Manca il codice dei prezzi', `<p>Con un codice gratuito i prezzi arrivano da soli.</p>
    <button class="btn pri grande" data-az="incolla-codice">Incolla il codice</button>
    ${incollaAMano ? formCodice() : ''}
    <details class="aiuto"><summary>Non ho il codice</summary>${PASSI_CODICE()}</details>`, 'evidenza');
  if (erroreTitoli) return `<p class="esito-dubbio">${esc(erroreTitoli)}</p>`;
  return `<p class="codice-ok">${TI.verificata() ? '✓ Codice attivo' : provaCodice ? 'Provo il codice…' : '✓ Codice salvato'}</p>`;
}
function verificaCodice() {
  if (!TI.chiave() || TI.verificata() || provaCodice || Date.now() < fermoTitoli) return;
  provaCodice = true;
  TI.verifica().then(r => {
    provaCodice = false;
    if (r.errore) { erroreTitoli = r.errore; fermoTitoli = Date.now() + PR.OGNI_MS; } else erroreTitoli = '';
    if (location.hash === '#investimenti' && !document.activeElement.matches('input, textarea, select')) disegna();
  });
}
async function incollaCodice() {
  let t = '';
  try { t = (await navigator.clipboard.readText()).trim(); } catch {}
  if (TI.codiceValido(t)) return salvaCodice(t);
  incollaAMano = true; disegna();
  const i = document.querySelector('[data-form="chiave-prezzi"] input'); if (i) i.focus();
  avviso('Tieni premuto nella casella e scegli «Incolla».');
}
function salvaCodice(k) {
  if (!TI.salvaChiave(k)) return avviso('Non riesco a salvare il codice.');
  erroreTitoli = ''; fermoTitoli = 0; incollaAMano = false; disegna(); avviso('Codice salvato solo su questo telefono.');
}
const aMano = () => '<button class="btn" data-az="a-mano">Scrivi il valore a mano</button>';
function ricercaTitolo(aperteP) {
  const r = ricerche.alto || {};
  let esito = '';
  if (r.errore) esito = `<p class="esito-dubbio">${esc(r.errore)}</p>${aMano()}`;
  else if (r.trovati && !r.trovati.length) esito = `<div class="esito-dubbio"><b>Non ho trovato «${esc(r.testo)}».</b><p>Prova con una parola sola o con il simbolo (per esempio VWCE). Oppure scrivi tu quanto vale.</p></div>${aMano()}`;
  else if (r.trovati) esito = `<ul class="movimenti">${r.trovati.slice(0, 6).map(x => `<li><div><b>${esc(x.nome)}</b><small>${esc(x.sigla)} · ${esc(x.borsa)} · ${esc(x.valuta)}</small></div><span><button class="btn piccolo" data-az="aggiungi-titolo" data-sigla="${esc(x.sigla)}" data-nome="${esc(x.nome)}" data-valuta="${esc(x.valuta)}">Aggiungi</button></span></li>`).join('')}</ul>`;
  if (daAbbinare) {
    const liberi = aperteP.filter(p => !p.crypto && p.quote && !TI.scelti()[p.chiave]);
    esito = `<div class="esito-dubbio"><b>${esc(daAbbinare.nome)}: è uno di quelli che hai?</b></div>
      <div class="scelte">${liberi.map(p => `<button class="btn" data-az="abbina-titolo" data-chiave="${esc(p.chiave)}">Sì: ${esc(p.nome)}</button>`).join('')}<button class="btn" data-az="segui-titolo">No, voglio solo seguirlo</button></div>`;
  }
  return scheda('Cerca un titolo', `<form data-form="cerca-titolo" data-chiave="alto" class="form cerca-grande"><input name="testo" aria-label="Cerca un titolo: nome o simbolo" placeholder="Nome o simbolo" value="${esc(r.testo || '')}" ${TI.chiave() ? '' : 'disabled'}><button class="btn" ${r.attesa || !TI.chiave() ? 'disabled' : ''}>${r.attesa ? 'Cerco…' : 'Cerca'}</button></form>
    ${TI.chiave() ? '' : '<p class="nota">Per cercare serve il codice qui sopra.</p>'}${esito}`);
}
const SEGUI = 'segui:';
const chiaviSeguite = () => Object.keys(TI.scelti()).filter(k => k.startsWith(SEGUI));
function seguiti() {
  const p = TI.perPosizione(), t = TI.scelti();
  const l = chiaviSeguite();
  if (!l.length) return '';
  return scheda('Titoli che segui', `<ul class="movimenti">${l.map(k => { const x = t[k], z = p[k];
    return `<li><div><b>${esc(x.nome)}</b><small>${esc(x.sigla)}${z ? ` · chiusura del ${dataLunga(z.il.slice(0, 10))}` : ' · aspetto il prezzo'} <button class="mini" data-az="smetti-titolo" data-chiave="${esc(k)}">togli</button></small></div><span class="prezzo">${z ? z.prezzo.toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + esc(x.valuta === 'EUR' || !x.valuta ? '€' : x.valuta) : '—'}</span></li>`; }).join('')}</ul>`);
}

function pInvestimenti() {
  if (!stato.movimenti.length) return statoVuoto('📈', 'Nessun investimento ancora.', 'Carica l\'estratto di Trade Republic e li vedi qui.', { aiuto: true });
  verificaCodice();
  const I = A.inv, P = portafoglio(A, stato, PR.salvati(), TI.perPosizione());
  if (P.aperte.some(p => p.crypto)) aggiornaPrezzi();
  aggiornaTitoli([...P.aperte.filter(p => !p.crypto).map(p => p.chiave), ...chiaviSeguite()]);
  const versato = I.posizioni.reduce((s, p) => s + p.versato, 0);
  const pianoMese = I.posizioni.reduce((s, p) => s + p.pianoMese, 0);
  const anno = M.piuGiorni(A.oggi, -365);
  const interessi12 = A.movs.filter(m => m.cat === 'Interessi e dividendi' && m.data > anno).reduce((s, m) => s + m.importo, 0);
  const fmt = (v, p) => euro(v, !p);
  const V = P.attuale;
  const formValore = `<form data-form="valore-totale" class="form in-linea"><label>Valore di oggi di tutti gli investimenti<input name="valore" inputmode="decimal" value="${campo(stato.valoreTotale && stato.valoreTotale.valore)}" placeholder="€"></label><button class="btn piccolo">Ok</button></form>`;
  const notaValore = V ? `<p class="nota">${V.auto ? 'Somma dei fondi: dove c\'è il prezzo automatico uso quello, il resto è scritto da te.' : `Valore scritto da te ${quando(V.il)} (${V.come === 'totale' ? 'totale' : 'somma dei fondi'}).`}</p>${avvisiValore(V.avvisi)}` : '';
  const riassunto = !P.aperte.length && !P.chiuse.length ? '<p>Nell\'estratto conto non ho trovato acquisti.</p>' : `
    <div class="tessere">
      <div><small>Investito</small><b>${euro(P.investito)}</b></div>
      <div><small>Valore attuale</small><b>${V ? euro(V.valore) : '—'}</b></div>
      <div><small>Pagato per quello che hai</small><b>${euro(P.costo)}</b></div>
      <div><small>${P.guadagno != null && P.guadagno < 0 ? 'Perdita' : 'Guadagno'} non incassato</small><b class="${P.guadagno != null ? colore(P.guadagno) : ''}">${P.guadagno != null ? conSegno(P.guadagno) : '—'}</b></div>
      <div><small>In percentuale</small><b class="${P.percento != null ? colore(P.percento) : ''}">${P.percento != null ? percentoTesto(P.percento) : '—'}</b></div>
    </div>
    ${riga('Versato in tutto (acquisti)', euro(P.comprato))}${riga('Rientrato dalle vendite', euro(P.incassato))}
    ${riga('Guadagno incassato con le vendite', P.completo ? conSegno(P.realizzato) : 'non calcolabile')}
    ${riga('Commissioni pagate', euro(P.commissioni))}${riga('Tasse su acquisti e vendite', euro(P.tasse))}${riga('Bonus Saveback ricevuto', euro(P.saveback))}
    ${riga('Piani di accumulo', euro(pianoMese) + ' al mese')}${riga('Interessi e dividendi (12 mesi)', euro(interessi12))}
    ${P.completo ? '' : '<p class="esito-dubbio">Per alcuni fondi mi mancano le quote: carica di nuovo l\'esportazione operazioni di Trade Republic con tutta la storia.</p>'}`;

  const m = P.mesi;
  const etichette = l => [[0, nomeMese(l[0].mese, true)], [l.length - 1, nomeMese(l[l.length - 1].mese, true)]];
  const serie = (nome, classe, l, f) => ({ nome, classe, punti: l.map(c => ({ e: nomeMese(c.mese), v: f(c) })) });
  const cum = I.cumulato;
  const andamento = m.length >= 2
    ? scheda('Andamento mese per mese', linee([serie('Pagato', 's1', m, c => c.costo), serie('Valore stimato', 's2', m, c => c.valore)], { fmt, zero: true, etichetteX: etichette(m) }) +
      '<p class="nota">È una stima: usa il prezzo dell\'ultima volta che hai comprato o venduto ogni fondo, non il prezzo di mercato di fine mese.</p>')
    : cum.length >= 2 ? scheda('Quanto hai versato, mese per mese', linee([serie('Versato', 's1', cum, c => c.valore)], { fmt, zero: true, etichetteX: etichette(cum) })) : '';

  const di = p => P.aperte.every(x => x.valore != null) ? p.valore : p.costo;
  const totPeso = P.aperte.reduce((s, p) => s + di(p), 0);
  const fondi = P.aperte.length ? `<ul class="posizioni">${P.aperte.map(p => {
    const diff = p.valore != null ? p.valore - p.costo : null;
    const peso = totPeso > 0 ? Math.max(0, Math.min(100, di(p) / totPeso * 100)) : 0;
    const prezzo = p.auto ? p.auto.prezzo : null;
    return `<li><div class="testa"><b>${esc(p.nome)}</b><span class="valore-titolo">${p.valore != null ? euro(p.valore) : euro(p.costo)}</span></div>
      <small>${p.valore != null ? 'vale oggi' : 'pagato'}${p.valore != null ? ` · pagato ${euro(p.costo)}` : ''}${p.quote != null ? ` · ${p.quote.toLocaleString('it-IT', { maximumFractionDigits: 4 })} quote` : ''}</small>
      ${diff != null ? `<p class="${colore(diff)} esito-titolo">${diff >= 0 ? 'Guadagno' : 'Perdita'} ${euro(Math.abs(diff))}${p.costo > 0 ? ` (${percentoTesto(diff / p.costo * 100)})` : ''}</p>` : ''}
      <details class="aiuto det" data-k="t-${esc(p.chiave)}"${aperte.has('t-' + p.chiave) ? ' open' : ''}><summary>Dettagli</summary>
      <div class="peso"><i style="width:${peso.toFixed(1)}%"></i></div>
      <small>${Math.round(peso)}% del totale${p.quote != null ? ` · ${p.quote.toLocaleString('it-IT', { maximumFractionDigits: 6 })} quote` : ''}${p.prezzoMedio ? ` · prezzo medio ${euro(p.prezzoMedio)}` : ''}</small>
      <small>${p.ultimoPrezzo ? `Ultimo prezzo di una tua operazione: ${euro(p.ultimoPrezzo.prezzo)} il ${dataLunga(p.ultimoPrezzo.data)}` : ''}${p.isin ? ` · codice ${esc(p.isin)}` : ''}</small>
      <form data-form="valore" data-chiave="${esc(p.chiave)}" class="form in-linea"><label>Valore di oggi di questo fondo<input name="valore" inputmode="decimal" value="${campo(p.auto ? (stato.valori || {})[p.chiave] : p.valore)}" placeholder="€"></label><button class="btn piccolo">Ok</button></form>
      ${diff != null ? `<p class="nota">${p.auto && p.auto.sigla ? `Prezzo di chiusura del ${dataLunga(p.auto.il.slice(0, 10))}: ${euro(p.auto.prezzo)} (Alpha Vantage).` : p.auto ? `${PR.quandoPrezzo(p.auto.il)}: ${euro(p.auto.prezzo)} (<a href="https://coinpaprika.com" target="_blank" rel="noopener noreferrer">Powered by CoinPaprika</a>).` : `Scritto ${quando(p.valoreIl)}.`}</p>` : ''}
      ${collegaTitolo(p)}<button class="mini" data-az="titolo-nascondi" data-k="${esc(p.isin || p.chiave)}" data-nome="${esc(p.nome)}">Non l'ho mai comprato: nascondi</button></details>${avvisiValore(p.avvisi || [])}</li>`;
  }).join('')}</ul>` : '<p>Non hai ancora titoli nei dati caricati. <a href="#dati">Carica il file di Trade Republic</a> per vederli qui.</p>';
  const venduti = P.chiuse.length ? `<h3>Venduti del tutto</h3>${P.chiuse.map(p => riga(esc(p.nome), p.realizzato != null ? conSegno(p.realizzato) : '—')).join('')}` : '';
  const noto = scheda('Cosa noto', cosaNoto(P, A, euro).map(o => `<h3>${o.titolo}</h3><p class="piccolo">${esc(o.testo)}</p>`).join('') + `<p class="avvertenza">${NON_CONSULENTE}</p>`);
  const intMesi = [...I.interessiMese.entries()].sort().slice(-12);
  const grafInt = intMesi.length >= 2 ? scheda('Interessi e dividendi ricevuti', colonne(intMesi.map(([k, v]) => ({ e: nomeMese(k), ec: nomeMese(k, true).split(' ')[0], v })), { fmt: (v, p) => euro(v, false) }) +
    `<p class="nota">Totale nei dati caricati: interessi ${euro(I.interessiTot)}, dividendi ${euro(I.dividendiTot)}.</p>`) : '';
  let proiezione = '';
  if (pianoMese > 0) {
    const r = t => M.interesseComposto(versato, pianoMese, t, 10).pop().valore;
    proiezione = scheda('Se continui così per 10 anni', `<p class="piccolo">Con ${euro(pianoMese)} al mese e quello che hai già versato (${euro(versato, true)}), dopo 10 anni avresti versato ${euro(versato + pianoMese * 120, true)}. Il valore dipende dal rendimento, che <b>non è garantito</b>:</p>
      ${riga('se rende il 2% all\'anno', euro(r(2), true))}${riga('se rende il 5% all\'anno', euro(r(5), true))}${riga('se rende il 7% all\'anno', euro(r(7), true))}
      <p class="nota">Esempi di calcolo, non previsioni: i mercati possono anche scendere.</p>`);
  }
  const gestisci = TI.chiave() ? voce('codice', 'Il codice dei prezzi', `<p class="piccolo">Il prezzo di chiusura si legge una volta al giorno. Al massimo 25 richieste al giorno.</p>${formCodice()}<button class="mini" data-az="togli-chiave-prezzi">togli il codice</button>`) : '';
  const ultimaFile = stato.file.map(f => f.ultima || f.a || '').sort().pop() || null;
  const R = riepilogoTitoli(A.movsInv, nonCapiteVisibili(), ultimaFile);
  const hero = !P.aperte.length && !P.chiuse.length && !I.posizioni.length
    ? scheda('', `<span class="et">Hai investito</span><p class="gran">—</p><p class="piccolo">Nell'estratto non ho trovato acquisti.${(R.nonCapite || []).length ? ` Ci sono ${(R.nonCapite || []).length} righe che non ho capito: guarda «Estratto letto» qui sotto.` : ' Carica l\'esportazione operazioni con tutta la storia.'}</p>${bottoneCarica('Carica estratto', 'btn grande')}`, 'blocco')
    : scheda('', `<span class="et">Hai investito</span><p class="gran">${grande(P.investito)}</p>
      <p class="piccolo">${V ? `Oggi valgono <b>${euro(V.valore, true)}</b> (<span class="${colore(P.guadagno)}">${conSegno(P.guadagno)}</span>)` : `Acquisti meno vendite${R.ultima ? ', fino al ' + dataLunga(R.ultima) : ''}.`}</p>
      ${pianoMese > 0 ? `<p class="piccolo">Piano di accumulo: ${euro(pianoMese, true)} al mese</p>` : ''}
      ${V ? '' : '<p class="nota">Il valore di oggi non lo so: puoi scriverlo in «Quanto valgono oggi».</p>'}`, 'blocco');
  const fine = R.ultima;
  const arrivaFino = fine && M.giorniTra(fine, A.oggi) >= 2 ? `<p class="nota">L'estratto arriva fino al ${dataLunga(fine)}. </p><a class="link" href="#dati">Carica uno più recente</a>` : '';
  const regali = P.regali.length ? scheda('Regalo/bonus', `<p class="piccolo">Non sono investimenti scelti da te: sembrano regali di Trade Republic. Non li conto.</p><ul class="posizioni">${P.regali.map(g => `<li><div class="testa"><b>${esc(g.nome)}</b><span class="valore-titolo">${g.valore ? euro(g.valore) : '—'}</span></div></li>`).join('')}</ul>`) : '';
  const nonCapite = (R.nonCapite || []).length;
  const estratto = scheda('Estratto letto', `<ul class="estratto">
      <li><span>Ultima data letta</span><b>${R.ultima ? dataLunga(R.ultima) : '—'}</b></li>
      <li><span>Acquisti letti</span><b>${R.nA}${R.nV ? ` (e ${R.nV} ${R.nV === 1 ? 'vendita' : 'vendite'})` : ''}</b></li>
      <li><span>Euro investiti</span><b>${euro(R.eA)}${R.nV ? ` − ${euro(R.eV)}` : ''}</b></li>
      <li><span>Righe non capite</span><b class="${nonCapite ? 'rosso' : ''}">${nonCapite}</b></li></ul><p class="nota">${rigaSaldoIniz()}</p>${arrivaFino}
      ${nonCapite ? '<p class="nota">Le righe non capite sono qui sotto, in «Titoli letti, uno per uno». Non spariscono.</p>' : ''}`);
  const corretti = I.posizioni.filter(p => p.corretto);
  const correggi = I.posizioni.length ? voce('correggi', 'Correggi la cifra', `<p class="piccolo">Controlla la cifra investita per ogni titolo e, se non è giusta, scrivi quella vera. Da quel giorno l'app si aggiorna da sola: aggiunge solo le operazioni nuove (dopo quella data), senza toccare la cifra corretta e senza contare due volte.</p>
    <ul class="posizioni">${I.posizioni.map(p => `<li><div class="testa"><b>${esc(p.nome)}</b><span class="valore-titolo">${euro(p.versato)}</span></div>
      ${p.corretto ? `<p class="nota"><b>Corretto a mano il ${dataLunga(p.corretto.il)}</b>: ${euro(p.corretto.importo)}${p.corretto.nuove ? ` + ${p.corretto.nuove} ${p.corretto.nuove === 1 ? 'operazione nuova' : 'operazioni nuove'} dopo quel giorno` : ''}. Il calcolo automatico darebbe ${euro(p.automatico)}.</p>` : `<p class="nota">Calcolato dall'estratto.</p>`}
      <form data-form="inv-corretto" data-chiave="${esc(p.chiave)}" class="form in-linea"><label>Correggi la cifra investita<input name="importo" inputmode="decimal" value="${campo(p.corretto ? p.corretto.importo : '')}" placeholder="€"></label><button class="btn piccolo">Ok</button></form>
      ${p.corretto ? `<button class="mini" data-az="inv-auto" data-chiave="${esc(p.chiave)}">Torna al calcolo automatico</button>` : ''}</li>`).join('')}</ul>`) : '';
  return hero + rigaPrezzi(P) + (corretti.length ? `<p class="nota">Cifra corretta a mano il ${corretti.map(p => dataLunga(p.corretto.il)).filter((x, i, a) => a.indexOf(x) === i).join(', ')}.</p>` : '') + (P.aperte.length ? scheda('I tuoi titoli', fondi) : '') + regali + correggi + estratto +
    voce('valore', 'Quanto valgono oggi', notaValore + formValore) +
    voce('letto', 'Titoli letti, uno per uno', bloccoTitoli(R)) +
    voce('prezzi', 'Prezzi automatici (facoltativo)', statoCodice() + ricercaTitolo(P.aperte) + seguiti()) +
    voce('numeri', 'Tutti i numeri', riassunto + venduti) +
    (andamento ? voce('andamento', 'Andamento nel tempo', andamento + grafInt + proiezione) : grafInt + proiezione ? voce('andamento', 'Andamento nel tempo', grafInt + proiezione) : '') +
    voce('noto', 'Cosa noto', noto) +
    voce('piano', 'Piano di accumulo', '<p class="piccolo">Il tuo piano di ora, esempi, quanto ti resta e domande per capire.</p><button class="btn" data-az="vai-piano">Apri</button>') +
    voce('claude', 'Consigli di Claude', consigliClaude()) + gestisci +
    `<p class="avvertenza">${NON_CONSULENTE}</p>`;
}

function consigliClaude() {
  const domanda = testoDomanda(totaliPerConsigli(A, stato));
  const ultimo = stato.consiglio;
  const ha = !!chiaveClaude();
  const risposta = ultimo ? `<div class="risposta-claude"><p class="nota">Risposta del ${dataLunga(ultimo.data)}${ultimo.domanda !== domanda ? ' (i tuoi numeri nel frattempo sono cambiati: puoi chiedere di nuovo)' : ''}</p>${rispostaInHtml(ultimo.testo, esc)}</div>` : '';
  return scheda('Consigli di Claude (facoltativo)', `
    <p class="piccolo">Claude, un'intelligenza artificiale, legge un <b>riassunto con soli totali arrotondati</b> e ti dà qualche spunto sui tuoi investimenti e sul risparmio.</p>
    <p class="privacy">Non escono: movimenti, negozi, nomi dei titoli, date, nomi degli obiettivi, dati del conto. Parte qualcosa solo quando premi il pulsante.</p>
    <details class="aiuto"><summary>Leggi esattamente cosa viene mandato</summary><pre class="domanda">${esc(domanda)}</pre></details>
    ${risposta}
    ${ha ? `<button class="btn pri" data-az="chiedi-claude" ${inAttesa ? 'disabled' : ''}>${inAttesa ? 'Claude sta pensando…' : ultimo ? 'Chiedi di nuovo a Claude' : 'Chiedi a Claude'}</button>` : ''}
    <details class="aiuto" ${ha ? '' : 'open'}><summary>${ha ? 'Altro modo, o cambia la chiave' : 'Come si usa'}</summary>
      <p><b>Modo gratis:</b> copia il riassunto, apri l'app o il sito di Claude e incollalo in una nuova chat.</p>
      <button class="btn" data-az="copia-domanda">Copia il riassunto</button>
      <a class="btn" href="https://claude.ai/new" target="_blank" rel="noopener noreferrer">Apri Claude</a>
      <p><b>Modo diretto (dentro l'app):</b> serve una chiave personale di Claude, creata su console.anthropic.com. Ogni domanda costa pochi centesimi, pagati dal credito che ricarichi lì. La chiave resta solo su questo telefono e non va nella copia di sicurezza.</p>
      <form data-form="chiave-claude" class="form in-linea"><label>Chiave di Claude<input name="chiave" type="password" autocomplete="off" placeholder="${ha ? 'salvata ✓ (scrivine una nuova per cambiarla)' : 'sk-ant-…'}"></label><button class="btn piccolo">Salva</button>${ha ? '<button type="button" class="mini" data-az="togli-chiave">togli la chiave</button>' : ''}</form>
    </details>
    <p class="nota">Le risposte di Claude possono sbagliare: sono spunti per ragionare, non consigli finanziari personalizzati. L'app non compra e non vende mai niente.</p>`);
}

async function chiediConsiglio() {
  if (inAttesa) return;
  const domanda = testoDomanda(totaliPerConsigli(A, stato));
  inAttesa = true; disegna();
  try {
    const testo = await chiediAClaude(chiaveClaude(), domanda);
    stato.consiglio = { testo, domanda, data: M.oggiISO() };
    salva(); avviso('Ecco i consigli di Claude.');
  } catch (err) { avviso(err.message || 'Qualcosa è andato storto.'); }
  finally { inAttesa = false; if (vista() === 'investimenti') disegna(); }
}

// ---------- IMPARA ----------
const pImpara = () => I.pagina({ A, stato, euro, esc, scheda, riga });
function avvisoLezione() {
  const p = I.proposta(stato, M.oggiISO());
  if (p.cambiato) salva();
  return p.lezione ? scheda('', `<p>Una lezione da 2 minuti: <b>${p.lezione.titolo}</b></p><button class="btn pri" data-az="vai-lezione" data-id="${p.lezione.id}">Leggi</button><button class="btn" data-az="impara-dopo">Non ora</button><button class="mini" data-az="impara-avvisi">non propormele più</button>`) : '';
}

// ---------- BUDGET ----------
// Stipendio letto: scritta informativa; si chiede qualcosa solo se il bonifico è strano o non arriva da 40 giorni.
function schedaStipendio() {
  const s = A.stip, oggi = A.oggi;
  let h = '';
  if (s && s.trovato) h += `<p class="piccolo stip-letto">Stipendio letto: <b>${euro(s.importo)}</b> del ${dataLunga(s.ultimo)}.</p>`;
  if (!analisi()) return h; // niente domande né richiami fino all'analisi vera
  for (const m of (s && s.extra) || []) {
    if (M.giorniTra(m.data, oggi) > 90) continue;
    h += scheda('', `<p>Il ${dataLunga(m.data)} è arrivato un bonifico del datore di lavoro di <b>${euro(m.importo)}</b>, diverso dal solito. L'ho contato come <b>entrata straordinaria</b>.</p>${bt('extra-ok', 'Va bene così', `data-id="${esc(m.id)}"`)}${bt('extra-stipendio', 'Era lo stipendio', `data-id="${esc(m.id)}"`)}`, 'evidenza');
  }
  const ultimo = s && s.ultimo;
  if (!stato.demo && (ultimo ? M.giorniTra(ultimo, oggi) > 40 : !s && M.giorniTra(M.INIZIO_STIPENDIO, oggi) > 40))
    h += `<p class="esito-dubbio">Da più di 40 giorni non vedo lo stipendio${ultimo ? ` (l'ultimo è del ${dataLunga(ultimo)})` : ''}. Se è arrivato, carica l'estratto conto aggiornato.</p>`;
  return h;
}
const STATI = { quasi: 'Sei oltre l\'80%', pieno: 'Budget raggiunto' };
const statoVoce = r => r.speso > r.budget + 0.005 ? `Oltre di ${euro(r.speso - r.budget)}` : STATI[r.livello] || (r.tipo === 'scelta' ? '' : `Restano ${euro(r.budget - r.speso)}`);
function avvisoBudget() {
  if (!analisi()) return '';
  const B = BU.calcola(A, stato);
  const l = B.righe.filter(r => r.livello && r.budget > 0);
  if (!l.length) return '';
  return scheda('Budget', l.map(r => `<p class="avv-budget ${r.livello}"><b>${esc(r.nome)}</b>: ${euro(r.speso)} di ${euro(r.budget)} · ${statoVoce(r)}</p>`).join('') + '<a class="link" href="#budget">Vai al budget →</a>');
}
const cifra = n => String(Math.round(n * 100) / 100).replace('.', ',');
const restaTesto = B => B.resta == null ? 'Lo stipendio non è ancora noto.' : B.resta >= 0 ? `Restano <b>${euro(B.resta)}</b> da decidere.` : `<span class="neg">I budget superano lo stipendio di <b>${euro(-B.resta)}</b>.</span>`;
const barra = r => `<span class="traccia bud ${r.livello}"><span style="width:${Math.min(100, r.quota * 100).toFixed(1)}%"></span></span>`;
const quotaStip = r => A.stip && A.stip.importo && r.budget > 0 ? Math.round(r.budget / A.stip.importo * 100) + '% dello stipendio' : '';
const notaVoce = r => r.id === 'grosse' ? (r.budget > 0 ? quotaStip(r) + ' · <a href="#grosse">vedi quali</a>' : '<a href="#grosse">Aggiungi le spese che tornano ogni tanto</a>') : [quotaStip(r), r.budget > 0 || r.speso > 0 ? statoVoce(r) : ''].filter(Boolean).join(' · ') + (r.scelto && r.tipo !== 'scelta' ? ` · scelto da te (proposta ${euro(r.proposta, true)})` : '');
function pBudget() {
  if (!stato.movimenti.length) return benvenuto('Nessun budget ancora.', 'Carica l\'estratto: ti propongo quanto spendere per ogni cosa.');
  if (!analisi()) return scheda('Budget', RACCOLTA + '<p class="nota">Soldi propone, decidi tu. Non è consulenza finanziaria.</p>', 'evidenza') + schedaStipendio();
  const B = BU.calcola(A, stato);
  const ultimoGiorno = M.piuGiorni(B.fine, -1);
  const spese = B.righe.filter(r => r.tipo !== 'scelta'), scelte = B.righe.filter(r => r.tipo === 'scelta');
  const voceRiga = r => `<li data-v="${r.id}">
    <div class="testa"><b>${esc(r.nome)}</b><small>${r.id === 'grosse' ? 'al mese' : (r.tipo === 'scelta' ? 'messi ' : 'speso ') + euro(r.speso)}</small></div>
    <div class="importo">${bt('bud-meno', '−', `data-id="${r.id}" aria-label="Meno 10 euro: ${esc(r.nome)}"`)}
      <input data-bud="${r.id}" inputmode="decimal" value="${cifra(r.budget)}" aria-label="Budget ${esc(r.nome)}">
      ${bt('bud-piu', '+', `data-id="${r.id}" aria-label="Più 10 euro: ${esc(r.nome)}"`)}</div>
    <span class="barra-v">${r.budget > 0 || r.speso > 0 ? barra(r) : ''}</span>
    <small class="stato ${r.livello}">${notaVoce(r)}</small></li>`;
  const testa = scheda('Budget del periodo', `
    <p class="piccolo">Dal <b>${dataLunga(B.da)}</b> al <b>${dataLunga(ultimoGiorno)}</b>${B.mesi ? '' : ' (da stipendio a stipendio)'}.</p>
    ${B.stipendio != null ? riga(B.stimato ? 'Stipendio (stima: l\'ultimo)' : 'Stipendio del periodo', euro(B.stipendio)) : ''}
    <p class="piccolo">Puoi ancora spendere oggi circa</p>
    <p class="numerone">${euro(B.oggiResta, true)}</p>
    <p class="nota">Spese di tutti i giorni (senza casa e abbonamenti): ${euro(B.spesoG)} su ${euro(B.budgetG)}, ${B.rimasti} ${B.rimasti === 1 ? 'giorno' : 'giorni'} alla fine.${B.mesi ? ' Le spese di questo mese entrano con il prossimo estratto; intanto conto quelle segnate a mano.' : A.fineDati && A.fineDati < A.oggi ? ` Conto i movimenti fino al ${dataBreve(A.fineDati)} e le spese segnate a mano.` : ''}</p>`, 'evidenza');
  const settimane = scheda('Settimana per settimana', `
    <p class="piccolo">Il budget di tutti i giorni diviso sul periodo, per non finire tirato.</p>
    <table class="per-anno"><tr><th>Settimana</th><th>Budget</th><th>Speso</th></tr>${B.settimane.map(s => `<tr class="${s.adesso ? 'adesso' : ''}"><td>${dataBreve(s.da)} – ${dataBreve(s.a)}${s.adesso ? ' · ora' : ''}</td><td>${euro(s.budget, true)}</td><td class="${s.speso > s.budget + 0.5 ? 'arancio' : ''}">${s.da > A.oggi ? '—' : euro(s.speso, true)}</td></tr>`).join('')}</table>`);
  const modi = scheda('Proposta', `
    <div class="scelte modi">${BU.MODI.map(m => bt('bud-modo', m.nome, `data-id="${m.id}" aria-pressed="${m.id === B.modo}"`, m.id === B.modo ? 'btn pri' : 'btn')).join('')}</div>
    <p class="nota">${BU.MODI.find(m => m.id === B.modo).testo} ${B.periodi.length ? `Media di ${B.periodi.length === 1 ? '1 periodo' : B.periodi.length + ' periodi'}.` : 'Non ho ancora un periodo intero: la media è una stima.'}</p>
    ${B.righe.some(r => r.scelto) ? bt('bud-proposta', 'Togli le mie cifre e torna alla proposta') : ''}`);
  const elenco = scheda('Le tue voci', `<ul class="budget">${spese.map(voceRiga).join('')}</ul>
    <h3>Da parte: scegli tu</h3>
    <p class="piccolo" id="bud-dopo">${B.stipendio != null ? `Dopo i budget di spesa restano ${euro(B.stipendio - B.totSpese)}.` : ''}</p>
    <ul class="budget">${scelte.map(voceRiga).join('')}</ul>
    <div class="totali">${riga('Totale budget', `<span id="bud-totale">${euro(B.totale)}</span>`, 'totale')}<p id="bud-resta">${restaTesto(B)}</p></div>
    <p class="nota">Tocca − o + (10 €) oppure scrivi la cifra.</p>`);
  const medieScheda = voce('bud-medie', 'Quanto spendi di solito', B.periodi.length ? `<table class="per-anno"><tr><th>Voce</th><th>Media</th><th>Più basso</th><th>Più alto</th></tr>${B.righe.filter(r => r.media > 0).map(r => `<tr><td>${esc(r.nome)}</td><td>${euro(r.media, true)}</td><td>${euro(r.basso.val, true)}<small>${esc(r.basso.nome)}</small></td><td>${euro(r.alto.val, true)}<small>${esc(r.alto.nome)}</small></td></tr>`).join('')}</table>` : '<p>Serve almeno un periodo intero di movimenti.</p>');
  const rv = (stato.budget || {}).revolut;
  const revolut = voce('bud-revolut', 'Saldo del conto Revolut', `<p class="piccolo">Revolut non è nel file di Trade Republic: il saldo lo scrivi tu.${rv ? ` Scritto il ${dataLunga(rv.il)}: <b>${euro(rv.saldo)}</b>.` : ''}</p>
    <form data-form="revolut" class="form in-linea"><label>Saldo di oggi (€)<input name="saldo" inputmode="decimal" value="${rv ? cifra(rv.saldo) : ''}"></label><button class="btn">Salva</button></form>`);
  const tolte = BU.tolte(stato);
  const gestisci = voce('bud-voci', 'Cambia le voci', `<ul class="movimenti">${B.righe.map(r => `<li><div><form data-form="bud-nome" data-id="${r.id}" class="form in-linea"><label>Nome<input name="nome" maxlength="40" required value="${esc(r.nome)}"></label><button class="btn piccolo">Ok</button></form></div><span>${r.id === 'altro' ? '' : bt('bud-togli', 'togli', `data-id="${r.id}"`, 'mini')}</span></li>`).join('')}</ul>
    ${tolte.map(v => bt('bud-rimetti', 'Rimetti ' + v.nome, `data-id="${v.id}"`)).join('')}
    <form data-form="bud-nuova" class="form in-linea"><label>Nuova voce<input name="nome" maxlength="40" required placeholder="es. Regali"></label><button class="btn">Aggiungi</button></form>
    <p class="nota">Le spese di una voce tolta finiscono in «Altro». Per riempire una voce nuova, in «Domande» o in «Spese» usa una categoria con lo stesso nome (anche scrivendola).</p>`);
  const fine = B.riepilogo ? scheda(`Com'è andata: ${esc(B.riepilogo.nome)}`, B.riepilogo.righe.map(t => `<p class="riepilogo">${esc(t)}</p>`).join('')) : '';
  return `<p class="avvertenza">${BU.RIGA_BUDGET}</p>` + schedaStipendio() + testa + settimane + modi + elenco + fine + medieScheda + revolut + gestisci + '<a class="btn" href="#obiettivi">Obiettivi di risparmio e calcolatore</a>';
}
function scegliImporto(id, v) {
  const b = BU.dati(stato); b.importi = b.importi || {};
  if (v == null) delete b.importi[id]; else b.importi[id] = Math.max(0, Math.round(v * 100) / 100);
  salva();
}
// mentre si scrive: totale e resto cambiano subito, senza ridisegnare (il cursore resta dov'è)
function totaliBudget() {
  const B = BU.calcola(A, stato);
  const metti = (id, h) => { const e = document.getElementById(id); if (e) e.innerHTML = h; };
  metti('bud-totale', euro(B.totale)); metti('bud-resta', restaTesto(B));
  for (const r of B.righe) {
    const li = document.querySelector(`ul.budget li[data-v="${r.id}"]`); if (!li) continue;
    li.querySelector('.barra-v').innerHTML = r.budget > 0 || r.speso > 0 ? barra(r) : '';
    const s = li.querySelector('.stato'); s.className = 'stato ' + r.livello; s.innerHTML = notaVoce(r);
  }
  if (B.stipendio != null) metti('bud-dopo', `Dopo i budget di spesa restano ${euro(B.stipendio - B.totSpese)}.`);
}
function azioneBudget(az, id) {
  const b = BU.dati(stato);
  if (az === 'bud-meno' || az === 'bud-piu') { const r = BU.calcola(A, stato).righe.find(x => x.id === id); if (r) scegliImporto(id, r.budget + (az === 'bud-piu' ? 10 : -10)); }
  else if (az === 'bud-modo') b.modo = id;
  else if (az === 'bud-proposta') { const tieni = {}; for (const k of ['investimenti', 'revolut']) if (b.importi && b.importi[k] != null) tieni[k] = b.importi[k]; b.importi = tieni; }
  else if (az === 'bud-togli') { if ((b.mie || []).some(v => v.id === id)) b.mie = b.mie.filter(v => v.id !== id); else b.tolte = [...new Set([...(b.tolte || []), id])]; if (b.importi) delete b.importi[id]; }
  else if (az === 'bud-rimetti') b.tolte = (b.tolte || []).filter(x => x !== id);
  salva(); disegna();
}
function rispostaExtra(id, cat) {
  const m = stato.movimenti.find(x => x.id === id); if (!m) return;
  m.catManuale = cat; salva(); disegna(); avviso(cat === 'Stipendio' ? 'Ok: è lo stipendio.' : 'Ok: entrata straordinaria.');
}

// ---------- OBIETTIVI ----------
function pObiettivi() {
  const ha = stato.movimenti.length > 0;
  const media = A.mesiCompleti.length;
  const entrate = A.stip ? A.stip.importo : A.entrateMedie;
  const senzaEntrate = !A.stip && !A.entrateNote;
  const avanzo = entrate - A.speseMedie;
  const mesetipo = ha && media ? scheda('Il tuo mese tipo', `
    <p class="piccolo">Media degli ultimi ${media} mesi completi.</p>
    ${senzaEntrate ? '<p class="nota">Lo stipendio fino a ottobre 2026 arrivava su Intesa: qui ci sono solo le spese. Entrate e avanzo compariranno con i mesi da novembre 2026.</p>' : riga(A.stip ? 'Stipendio' : 'Entrate', euro(entrate, true))}
    ${riga('Spese fisse e abbonamenti', euro(A.fisseMese, true))}
    ${riga('Altre spese', euro(A.variabiliMedie, true))}
    ${senzaEntrate ? riga('Spese in un mese tipo', euro(A.speseMedie, true), 'totale') : riga(avanzo >= 0 ? 'Ti avanza' : 'Ti manca', euro(Math.abs(avanzo), true), 'totale')}
    ${A.investMedio > 0 ? `<p class="nota">Di questo, in media metti ${euro(A.investMedio, true)} al mese negli investimenti.</p>` : ''}
    ${entrate > 0 ? `<h3>Regola semplice 50/30/20</h3>
    <p class="piccolo">Un modo diffuso per dividere lo stipendio: 50% cose necessarie, 30% cose che ti piacciono, 20% risparmio.</p>
    ${riga('Risparmio consigliato dalla regola (20%)', euro(entrate * 0.2, true))}
    ${riga('Tetto per le spese non necessarie (30%)', euro(entrate * 0.3, true))}` : ''}`) : '';
  const fondo = A.speseMedie * 3;
  const formRisp = scheda('Quanto vuoi mettere da parte ogni mese', `
    <form data-form="risparmio" class="form in-linea"><label>Risparmio al mese (€)<input name="risparmio" inputmode="decimal" value="${String(A.risparmioMese).replace('.', ',')}"></label><button class="btn">Salva</button></form>
    <p class="nota">${stato.impostazioni.risparmioMese != null ? 'Cifra scelta da te.' : `Cifra proposta dall'app (${A.stip ? '20% dello stipendio' : 'quanto investi di solito'}).`} La schermata Oggi la tiene già da parte quando calcola quanto puoi spendere. Il modo più facile: un piano di accumulo o un trasferimento automatico il giorno dopo lo stipendio, che imposti tu nell'app Trade Republic.</p>
    ${fondo > 0 ? `<p class="piccolo"><b>Fondo per le emergenze:</b> conviene avere da parte circa 3 mesi di spese, cioè ${euro(fondo, true)}.</p>` : ''}`);
  const obi = stato.obiettivi.map(o => {
    const manca = Math.max(0, o.cifra - (o.messi || 0));
    const mesiRest = o.data ? Math.max(1, Math.ceil(M.giorniTra(A.oggi, o.data) / 30.44)) : null;
    const alMese = mesiRest ? manca / mesiRest : null;
    const pct = Math.min(100, (o.messi || 0) / o.cifra * 100);
    return `<li><div class="testa"><b>${esc(o.nome)}</b><span>${euro(o.messi || 0, true)} di ${euro(o.cifra, true)}</span></div>
      <span class="traccia obi"><span style="width:${pct.toFixed(1)}%"></span></span>
      <small>${manca <= 0 ? 'Raggiunto!' : alMese ? `Mancano ${euro(manca, true)}: ${euro(alMese, true)} al mese fino a ${dataLunga(o.data)}${A.risparmioMese && alMese > A.risparmioMese ? ' — più del risparmio del mese che hai scelto' : ''}.` : `Mancano ${euro(manca, true)}.`}</small>
      <form data-form="messi" data-id="${esc(o.id)}" class="form in-linea"><label>Messi da parte finora (€)<input name="messi" inputmode="decimal" value="${String(o.messi || 0).replace('.', ',')}"></label><button class="btn piccolo">Ok</button><button type="button" class="mini" data-az="togli-obiettivo" data-id="${esc(o.id)}">elimina</button></form></li>`;
  }).join('');
  const obiettivi = scheda('Obiettivi', `${obi ? `<ul class="posizioni">${obi}</ul>` : statoVuoto('🎯', 'Nessun obiettivo ancora.', 'Scrivine uno, per esempio «Vacanza 800 €».', { tasto: '<button class="btn grande" data-az="nuovo-obiettivo">Scrivi un obiettivo</button>' })}
    <details class="aiuto" ${obi ? '' : 'open'}><summary>Nuovo obiettivo</summary><form data-form="obiettivo" class="form">
    <label>Nome<input name="nome" required placeholder="es. Vacanza"></label>
    <label>Cifra (€)<input name="cifra" inputmode="decimal" required placeholder="800"></label>
    <label>Entro il<input name="data" type="date"></label>
    <button class="btn pri">Aggiungi</button></form></details>`);
  const c = stato.calcolo || { iniziale: Math.round(A.inv.posizioni.reduce((s, p) => s + p.versato, 0)) || 0, mensile: A.risparmioMese || 100, tasso: 5, anni: 10 };
  const serie = M.interesseComposto(c.iniziale, c.mensile, c.tasso, c.anni);
  const ult = serie[serie.length - 1];
  const fmt = (v, p) => euro(v, !p);
  const calc = voce('calc', 'Calcolatore dell\'interesse composto', `
    <p class="piccolo">L'interesse composto: i guadagni producono altri guadagni. Più tempo lasci i soldi, più conta.</p>
    <form data-form="calcolo" class="form griglia2">
      <label>Parto con (€)<input name="iniziale" inputmode="decimal" value="${c.iniziale}"></label>
      <label>Ogni mese (€)<input name="mensile" inputmode="decimal" value="${c.mensile}"></label>
      <label>Rendimento all'anno (%)<input name="tasso" inputmode="decimal" value="${String(c.tasso).replace('.', ',')}"></label>
      <label>Per quanti anni<input name="anni" inputmode="numeric" value="${c.anni}"></label>
      <button class="btn">Calcola</button></form>
    <p class="numerone">${euro(ult.valore, true)}<small> dopo ${c.anni} anni</small></p>
    <p class="piccolo">Avrai versato ${euro(ult.versato, true)}; gli interessi composti aggiungono ${euro(ult.valore - ult.versato, true)}.</p>
    ${linee([{ nome: 'Valore', classe: 's1', punti: serie.map(s => ({ e: 'Anno ' + s.anno, v: s.valore })) }, { nome: 'Versato', classe: 's2', punti: serie.map(s => ({ e: 'Anno ' + s.anno, v: s.versato })) }], { fmt, zero: true, etichetteX: [[0, 'oggi'], [serie.length - 1, 'anno ' + c.anni]] })}
    <details class="aiuto"><summary>Vedi la tabella anno per anno</summary><table><tr><th>Anno</th><th>Versato</th><th>Valore</th></tr>${serie.slice(1).map(s => `<tr><td>${s.anno}</td><td>${euro(s.versato, true)}</td><td>${euro(s.valore, true)}</td></tr>`).join('')}</table></details>
    <p class="nota">${AVVERTENZA}</p>`);
  return obiettivi + formRisp + mesetipo + calc;
}

// ---------- DATI ----------
// voce che si apre (DESIGN.md §9.2): si ricorda quali sono aperte quando la pagina si ridisegna
const aperte = new Set();
const voce = (k, titolo, corpo) => `<details class="det" data-k="${k}"${aperte.has(k) ? ' open' : ''}><summary>${titolo}</summary><div class="dentro">${corpo}</div></details>`;
let esitoArchivio = ''; // risultato dell'ultima prova della chiave
const NUOVA_CHIAVE = 'https://github.com/settings/personal-access-tokens/new?name=Soldi+prezzi&contents=read&expires_in=366';
function corpoArchivio() {
  const ha = PR.chiaveArchivio();
  return `<p class="piccolo">Il tuo PC salva i prezzi delle crypto in un archivio privato. Questo è <b>facoltativo</b>: senza chiave le crypto si aggiornano lo stesso. ETF e fondi lì non ci sono.</p>
    ${ha ? '' : `<ol class="piccolo"><li>Tocca «Apri la pagina della chiave» qui sotto (è in inglese) ed entra con il tuo account GitHub.</li><li>In «Repository access» scegli «Only select repositories» e poi solo «soldi-prezzi».</li><li>Controlla che in «Permissions» ci sia «Contents: Read-only» e nient'altro da aggiungere.</li><li>Premi «Generate token», copia la chiave e incollala qui.</li></ol><a class="btn" href="${NUOVA_CHIAVE}" target="_blank" rel="noopener noreferrer">Apri la pagina della chiave</a>`}
    ${esitoArchivio ? `<p class="${esitoArchivio.startsWith('Funziona') ? 'nota' : 'esito-dubbio'}">${esc(esitoArchivio)}</p>` : ''}
    <form data-form="chiave-archivio" class="form in-linea"><label>Chiave dell'archivio<input name="chiave" type="password" autocomplete="off" placeholder="${ha ? 'salvata ✓' : 'incolla qui'}"></label><button class="btn piccolo">Salva e prova</button>${ha ? '<button type="button" class="mini" data-az="togli-chiave-archivio">togli la chiave</button>' : ''}</form>
    <p class="nota">La chiave resta solo su questo telefono, va solo a GitHub e non entra nella copia di sicurezza. Scade dopo un anno. Usane una che legge soltanto «soldi-prezzi».</p>`;
}
async function provaArchivio() {
  esitoArchivio = 'Provo…'; disegna();
  const r = await PR.dallArchivio();
  const date = Object.values(r.prezzi || {}).map(z => z.il).sort();
  esitoArchivio = r.errore || (!date.length ? 'La chiave apre l’archivio, ma non ci sono prezzi.' : `Funziona. ${PR.quandoPrezzo(date[date.length - 1])}.`);
  disegna();
}
// Copia automatica chiusa a chiave: a che punto è, il codice di recupero, e la scelta quando ce ne sono due.
function corpoCopia() {
  const c = CA.info(), quando = i => new Date(i).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }), fino = c.il ? ` Ultima copia: ${esc(quando(c.il))}.` : '';
  const testo = {
    ok: '<b>Copia automatica attiva.</b>' + fino, ripresa: '<b>Copia automatica attiva.</b> Ho ripreso i tuoi dati da lì.' + fino, vuota: 'Copia automatica pronta: parte quando carichi l\'estratto.', demo: 'I dati finti non vengono copiati.',
    nochiave: 'Copia automatica spenta: apri la Centrale su questo telefono e metti la sua chiave.', chiavescaduta: 'Copia automatica ferma: la chiave della Centrale è scaduta.' + fino, noaccesso: 'Copia automatica ferma: la chiave della Centrale non apre l\'archivio.' + fino,
    rete: 'Copia automatica in attesa di internet.' + fino, illeggibile: 'Copia automatica ferma: la copia nell\'archivio non si legge e non la tocco.', memoria: 'Memoria del telefono piena: non riesco a riprendere la copia.', nonsipuo: 'Questo browser non sa fare la copia automatica.',
    'serve-codice': 'C\'è una copia, ma per aprirla serve il codice di recupero.', 'codice-sbagliato': 'Il codice non apre la copia: ricontrollalo.', scegli: 'Ci sono due versioni dei tuoi dati: scegli quale tenere.'
  }[c.stato] || 'Copia automatica: la preparo…';
  return `<p>${testo}</p>` +
    (c.attesa && c.attesa.tipo === 'scegli' ? `<p class="piccolo">Nell'archivio: ${c.attesa.n} movimenti, copia del ${esc(quando(c.attesa.il))}. Qui: ${stato.movimenti.length} movimenti.</p><button class="btn" data-az="copia-riprendi">Riprendi quella dell'archivio</button><button class="btn" data-az="copia-nuova">Tieni quella di questo telefono</button><p class="nota">Quella dell'archivio, se non la scegli, resta da parte. Quella del telefono no.</p>` : '') +
    (c.attesa && c.attesa.tipo === 'codice' ? `<form data-form="copia-codice" class="form"><label>Codice di recupero<input name="codice" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-…"></label><button class="btn">Apri la copia</button></form><button class="btn" data-az="copia-nuova">Non ho il codice: comincia una copia nuova</button>` : '') +
    `<p class="piccolo">La copia sta nel tuo archivio privato online e parte già chiusa: senza la chiave della Centrale o il codice di recupero non si legge.</p>` +
    (c.codice ? `<details><summary>Codice di recupero</summary><p><b style="word-break:break-all;user-select:all">${esc(c.codice)}</b></p><p class="nota">Serve solo se perdi la chiave della Centrale. Salvalo dove tieni le password, mai in una chat.</p></details>` : '');
}
// Dati: gli estratti caricati, la copia di sicurezza, ricominciare. (Stipendio, nome e privacy sono in Impostazioni.)
function pDati() {
  const files = stato.file.length ? `<ul class="movimenti">${stato.file.map(f => `<li><div><b>${esc(f.nome)}</b><small>dal ${dataBreve(f.da)} al ${dataLunga(f.a)} · caricato il ${dataBreve(f.il.slice(0, 10))}</small></div><span>${f.n} mov.${f.cid ? ` <button class="mini" data-az="togli-file" data-cid="${esc(f.cid)}">Togli</button>` : ""}</span></li>`).join('')}</ul>` : '';
  const carica = stato.movimenti.length || stato.file.length
    ? scheda('Carica l\'estratto', `${bottoneCarica()}<p class="nota">Una volta al mese. Il file resta su questo telefono.</p>${comeScaricare()}
      ${stato.demo ? '<button class="btn" data-az="togli-finti">Togli i dati finti</button>' : ''}`)
    : statoVuoto('📄', 'Nessun estratto caricato.', 'Carica l\'estratto di Trade Republic.', { finti: true, aiuto: true });
  return schedaPeriodo() + carica +
    (stato.file.length ? voce('file', 'Estratti caricati', files + stato.file.filter(f => f.riepilogo).map(f => `<h3>${esc(f.nome)}</h3>${bloccoRiepilogo(f.riepilogo, f.righe)}`).join('')) : '') +
    (stato.file.some(f => f.controllo) ? voce('controllo', 'Controllo cifre', stato.file.filter(f => f.controllo).map(f => riquadroControllo(f.nome, f.controllo)).join('')) : '') +
    voce('copia', 'Copia di sicurezza', corpoCopia() + `<p class="piccolo">In più puoi salvarne una in un file.</p>
      <button class="btn" data-az="esporta">Salva una copia</button>
      <label class="btn">Ripristina una copia<input type="file" accept=".json,application/json" data-ripristina hidden></label>`) +
    voce('condividi', 'Dal menu «Condividi»', `<p class="piccolo">In Trade Republic apri l'estratto, tocca <b>Condividi</b> e scegli <b>Soldi</b>: lo leggo subito.</p><p class="nota">Serve Soldi installata sul telefono (Chrome → ⋮ → «Aggiungi a schermata Home»). Il file viene tolto appena letto.</p>`) +
    voce('reset', 'Ricominciare da capo', `<p class="nota">Se le cifre non ti sembrano giuste: cancella tutto e ricarica l'estratto.</p><button class="btn ko" data-az="cancella">Cancella tutti i dati</button>${pulitiAvvio ? `<p class="esito-dubbio">All'apertura ho tolto ${pulitiAvvio} movimenti con cifre non credibili o dati finti.</p>` : ''}`);
}
// Impostazioni: stipendio, il tuo nome nei bonifici, prezzi dal PC, privacy, cosa conta l'app.
function pImpostazioni() {
  const imp = stato.impostazioni;
  return voce('stipendio', 'Stipendio', A.stip && A.stip.trovato
      ? `<p>Stipendio letto: <b>${euro(A.stip.importo)}</b> del ${dataLunga(A.stip.ultimo)}, da <b>${esc(A.stip.nome)}</b> (${A.stip.volte === 1 ? '1 volta' : A.stip.volte + ' volte'}).</p>`
      : `<p class="piccolo">Non ancora trovato: cerco il bonifico del tuo datore di lavoro da novembre 2026. Intanto puoi scriverlo tu.</p>
        <form data-form="stipendio" class="form griglia2"><label>Quanto (€)<input name="importo" inputmode="decimal" value="${imp.stipendioImporto || ''}"></label>
        <label>Che giorno del mese<input name="giorno" inputmode="numeric" value="${imp.stipendioGiorno || ''}"></label><button class="btn">Salva lo stipendio</button></form>`) +
    voce('nome', 'I tuoi bonifici', stato.movimenti.some(m => m.chi)
      ? `<p class="piccolo">${M.nomeTitolare(stato) ? `I bonifici da e verso <b>${esc(M.nomeTitolare(stato))}</b> sono soldi tuoi spostati.` : 'Tocca il tuo nome: i bonifici da e verso quel nome non contano come entrate o spese.'}</p>${sceltaNome()}`
      : '<p class="piccolo">Qui sceglierai il tuo nome, quando l\'estratto avrà dei bonifici.</p><a class="btn" href="#dati">Vai a Dati</a>') +
    voce('archivio', 'Prezzi dal tuo PC (facoltativo)', corpoArchivio()) +
    voce('willy', 'Willy', `<label class="riga-si"><input type="checkbox" data-willy ${imp.willy !== false ? 'checked' : ''}> <b>Willy può sapere i totali</b></label>
      <p class="piccolo">Gli arriva solo <b>quanto hai speso per ogni categoria, mese per mese</b>, da dicembre 2026. Mai singole spese, negozi, saldo, stipendio o investimenti. Willy per rispondere usa Gemini di Google.</p>
      <p class="nota">${!WI.collegamento() ? 'Su questo telefono non trovo Willy: per ora non parte niente.' : !analisi() ? 'Parte con l\'estratto di dicembre.' : WI.quando() ? 'Ultimo invio: ' + esc(new Date(WI.quando()).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '.' : 'Ancora niente inviato.'} Se lo spegni, cancello anche quello che Willy sa già.</p>`) +
    voce('privacy', 'Privacy e limiti', `<ul class="punti">
      <li>Gli estratti conto vengono letti <b>solo su questo telefono</b>. L'app non ha un server e non manda i tuoi movimenti a nessuno (è bloccata anche tecnicamente: parla solo con il proprio sito, con Claude, con i siti dei prezzi (CoinPaprika e Alpha Vantage), con il tuo archivio privato su GitHub e con Willy).</li>
      <li>Nel tuo <b>archivio privato</b> va da sola una copia di sicurezza, chiusa a chiave prima di partire: lì nessuno può leggerla senza la tua chiave.</li>
      <li>A <b>Willy</b> arrivano solo i totali di spesa per categoria e per mese. Puoi spegnerlo qui sopra.</li>
      <li>Solo se premi «Chiedi a Claude» in Investimenti, parte un riassunto di <b>soli totali arrotondati</b>, che puoi leggere prima. Niente movimenti, negozi, nomi o date.</li>
      <li>L'app non entra nel conto e non muove soldi: legge solo il file che carichi tu.</li>
      <li>Niente notifiche sul telefono: gli avvisi li trovi nella <b>Home</b>, nella scheda «Da fare».</li>
      <li>Se hai crypto, in Investimenti il telefono legge i prezzi da CoinPaprika: chiede sempre lo stesso elenco di 14 crypto e non manda nulla di tuo (il sito vede solo la connessione).</li>
      <li>ETF e azioni: solo se salvi il tuo codice di Alpha Vantage. Gli arrivano le parole che cerchi (anche il nome dei tuoi titoli, se premi «Trova i simboli»), le sigle dei titoli scelti e il codice: può sapere quali titoli segui, mai quante quote o quanti soldi. Senza codice il valore lo scrivi tu.</li>
      <li>${AVVERTENZA}</li></ul>`) +
    voce('uso', 'Cosa conta l\'app', `<p class="piccolo">Per capire cosa migliorare, Soldi conta solo <b>quali schermate apri e quali tasti tocchi</b>, giorno per giorno.</p>
      <p class="nota">Mai cifre, nomi, negozi o testi. I conteggi restano su questo telefono e non vanno da nessuna parte.</p>`);
}
// Novità: una pagina in Altro (niente finestra che copre la Home). Aprendola si spegne il pallino.
function pNovita() {
  return '<div id="novita" class="novita">…</div>';
}
async function mostraNovita() {
  const el = document.getElementById('novita'); if (!el) return;
  try {
    const l = await (await fetch('./novita.json')).json();
    el.innerHTML = l.map(n => `<p><b>v${esc(n.ver)}</b> · ${esc(n.il)}</p><ul class="punti">${n.cosa.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`).join('');
  } catch { el.textContent = 'Non riesco a leggere le novità.'; }
}

// ---------- azioni ----------
const numero = s => { const n = Number(String(s ?? '').replace(/\s|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return isFinite(n) ? n : null; };

// ---------- caricamento di un estratto conto + schermata di conferma ----------
let ultimoPrima = null; // copia dei dati di prima dell'ultimo caricamento (solo in memoria): serve a «Annulla questo caricamento»
const gm = iso => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '—';
const euroSegno = n => (n > 0 ? '+' : '') + euro(n);
const gmA = iso => iso ? gm(iso) + '/' + iso.slice(0, 4) : '—';

function conferma(html) {
  const el = document.getElementById('conferma'); if (!el) return;
  el.innerHTML = `<div class="conferma-scheda" role="dialog" aria-modal="true">${html}</div>`;
  el.hidden = false; el.scrollTop = 0;
}
function chiudiConferma() { const el = document.getElementById('conferma'); if (el) { el.hidden = true; el.innerHTML = ''; } }

let inSospeso = null; // estratto letto ma NON ancora salvato: aspetta la scelta di Otto (quando i conti non tornano)
let inLettura = null; // permette di interrompere una lettura lunga
const TOLL = 0.015;
const preciso = n => euro(n); // con i centesimi

// totali per anno (solo le righe che entrano in Soldi)
function tabellaAnni(movs) {
  const anni = {};
  for (const m of movs) { const a = m.data.slice(0, 4); const o = anni[a] || (anni[a] = { n: 0, e: 0, u: 0 }); o.n++; if (m.importo > 0) o.e += m.importo; else o.u -= m.importo; }
  const righe = Object.entries(anni).sort((x, y) => x[0] < y[0] ? -1 : 1);
  return `<table class="per-anno"><tr><th>Anno</th><th>Movimenti</th><th>Entrate</th><th>Uscite</th></tr>${righe.map(([a, o]) => `<tr><td>${a}</td><td>${o.n}</td><td class="pos">${preciso(o.e)}</td><td class="neg">${preciso(o.u)}</td></tr>`).join('')}</table>
    <p class="nota">Le uscite comprendono anche i soldi che hai messo negli investimenti.</p>`;
}
// la quadratura: saldo iniziale + movimenti = saldo finale
function bloccoConti(r) {
  const i = r.info; if (i.saldoIniziale == null || i.saldoFinale == null || i.somma == null) return '';
  const torna = i.differenza != null && Math.abs(i.differenza) < TOLL;
  return `<p class="conti">Saldo all'inizio <b>${preciso(i.saldoIniziale)}</b> + movimenti sicuri <b>${preciso(i.somma)}</b> = <b>${preciso(arr(i.saldoIniziale + i.somma))}</b>.<br>Il saldo finale scritto nell'estratto è <b>${preciso(i.saldoFinale)}</b>. ${torna ? '<span class="esito-ok">Torna.</span>' : `<span class="neg"><b>Non torna: differenza di ${preciso(Math.abs(i.differenza))}.</b></span>`}</p>`;
}
const arr = n => Math.round(n * 100) / 100;
// in parole semplici: cosa NON è stato letto
function nonLetto(risultati, errori) {
  const dubbi = risultati.flatMap(r => r.dubbi);
  const p = [];
  if (dubbi.length) {
    const con = dubbi.filter(d => d.importo != null);
    const ent = con.filter(d => d.importo > 0).reduce((s, d) => s + d.importo, 0), usc = con.filter(d => d.importo < 0).reduce((s, d) => s - d.importo, 0);
    p.push(`${dubbi.length === 1 ? '1 riga lasciata fuori' : dubbi.length + ' righe lasciate fuori'} perché non sono sicuro delle cifre${con.length ? ` (valgono circa ${usc ? preciso(usc) + ' di uscite' : ''}${usc && ent ? ' e ' : ''}${ent ? preciso(ent) + ' di entrate' : ''})` : ''}.`);
  }
  const senzaData = dubbi.filter(d => !d.data).length;
  if (senzaData) p.push(`${senzaData} ${senzaData === 1 ? 'riga senza una data leggibile' : 'righe senza una data leggibile'}.`);
  const vuote = risultati.flatMap(r => r.info.pagineSenzaMovimenti || []);
  if (vuote.length) p.push(`Nelle pagine ${vuote.slice(0, 10).join(', ')}${vuote.length > 10 ? '…' : ''} non ho trovato nessun movimento: potrebbero essere state saltate.`);
  for (const r of risultati) if (r.info.saldoFinaleDiverso) p.push(`Nel file «${r.nome}» il saldo finale che leggo non è quello scritto nel riepilogo: potrebbero mancare dei movimenti alla fine.`);
  for (const r of risultati) if (r.info.saldoInizialeDiverso) p.push(`Nel file «${r.nome}» il saldo iniziale scritto nel riepilogo non coincide con il primo movimento: potrebbero mancare dei movimenti all'inizio.`);
  for (const e of errori) p.push(`${e.nome}: ${e.msg}`);
  return p;
}

async function importa(files) {
  const annulla = { annullato: false }; inLettura = annulla; inSospeso = null;
  conferma(`<h2>Sto leggendo…</h2><p>${files.map(f => '<b>' + esc(f.name || 'file') + '</b>').join(', ')}</p>
    <progress id="avanz" max="100" value="2"></progress>
    <p id="avanz-testo" class="grande-riga">Preparo la lettura…</p>
    <p class="nota">Il file viene letto su questo telefono, una pagina alla volta: se è lungo ci vuole qualche secondo, puoi aspettare tranquillo. Non viene salvato e non va da nessuna parte.</p>
    <button class="btn" data-az="interrompi">Interrompi</button>`);
  const prima = JSON.stringify(stato);
  const risultati = []; const errori = [];
  // per scoprire righe già entrate con un altro file (non le letture vecchie, che vengono sostituite)
  const giaSalvati = stato.demo ? [] : stato.movimenti.filter(m => (m.fonte === 'pdf' || m.fonte === 'csv') && (m.lv || 0) >= LETTORE);
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const progresso = p => {
      const b = document.getElementById('avanz'), t = document.getElementById('avanz-testo'); if (!b || !t) return;
      const quota = p.fase === 'lettura' ? (p.pagina - 1) / p.di : 1;
      b.value = Math.max(2, Math.min(98, Math.round(((i + quota * 0.9) / files.length) * 100)));
      t.textContent = (files.length > 1 ? `File ${i + 1} di ${files.length}: ` : '') + (p.fase === 'lettura' ? `pagina ${p.pagina} di ${p.di}` : `controllo i conti (${p.righe} movimenti)…`);
    };
    try {
      if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|heic)$/i.test(f.name || '')) throw new Error('è una foto, non un estratto conto: da Trade Republic condividi il file PDF dell\'estratto.');
      const movs = await leggiFile(f, { progresso, annulla });
      const info = movs.info || { scartate: [], avvisi: [], verificato: false };
      const dubbi = [
        ...movs.filter(m => m.dubbio).map(m => ({ data: m.data, descr: m.descr, importo: m.importo, motivo: m.dubbio })),
        ...(info.scartate || [])
      ];
      const tutti = movs.filter(m => !m.dubbio && m.importo != null);
      // solo mesi interi: dei primi giorni del mese nuovo si tiene lo stipendio e basta
      const parte = M.mesiInteri(tutti, stato, M.oggiISO(), !!info.paypal), buoni = parte.tieni;
      for (let k = dubbi.length - 1; k >= 0; k--) if (dubbi[k].data && !parte.intero(dubbi[k])) dubbi.splice(k, 1);
      const controllo = controllaCifre(movs, info, giaSalvati);
      giaSalvati.push(...buoni);
      const riepilogo = info.trcsv && buoni.length ? M.riepilogoEstratto(buoni, stato) : null;
      risultati.push({ nome: f.name || 'file', buoni, dubbi, info, controllo, riepilogo, parte });
    } catch (e) { errori.push({ nome: f.name || 'file', msg: messaggioErrore(e), codice: e && e.codice }); }
    await new Promise(r => setTimeout(r, 0));
  }
  inLettura = null;
  if (annulla.annullato) {
    try { Uso.abbandono('carica'); } catch {}
    conferma(`<h2>Lettura interrotta</h2><p>Non ho salvato niente: i tuoi dati sono rimasti com'erano.</p><button class="btn pri grande" data-az="chiudi-conferma">Ok, ho capito</button>`);
    return;
  }
  const totBuoni = risultati.reduce((n, r) => n + r.buoni.length, 0);
  if (!totBuoni) {
    try { Uso.errore('lettura'); } catch {}
    // niente di affidabile: non si tocca nulla e lo si dice chiaramente
    const dubbi = risultati.flatMap(r => r.dubbi);
    const lungo = errori.some(e => e.codice === 'lungo');
    if (!dubbi.length && !errori.length && risultati.some(r => r.parte.lasciati.length)) {
      conferma(`<h2>Il mese non è ancora finito</h2><p>In questo file ci sono solo spese di ${esc([...new Set(risultati.flatMap(r => r.parte.mesiAMeta))].map(k => nomeMese(k)).join(' e '))}. Le segno quando carichi l'estratto del mese intero.</p><p class="nota">I tuoi dati sono rimasti com'erano.</p><button class="btn pri grande" data-az="chiudi-conferma">Ok, ho capito</button>`);
      return;
    }
    conferma(`<h2>Non ho caricato niente</h2>
      ${errori.map(e => `<p><b>${esc(e.nome)}</b>: ${esc(e.msg)}</p>`).join('')}
      ${dubbi.length ? `<p>Non sono riuscito a leggere in modo affidabile ${dubbi.length === 1 ? 'la riga' : 'le ' + dubbi.length + ' righe'} di questo file, quindi non ho aggiunto nulla (meglio niente che cifre sbagliate).</p>${elencoDubbi(dubbi)}` : ''}
      <p class="nota">I tuoi dati sono rimasti com'erano. ${lungo ? '' : 'Se il file è di Trade Republic o di PayPal e continua a non andare, prova con l\'esportazione operazioni di Trade Republic, oppure con un estratto più corto (un anno per volta).'}</p>
      <button class="btn pri grande" data-az="chiudi-conferma">Ok, ho capito</button>`);
    return;
  }
  // i conti devono tornare: altrimenti non salvo nulla senza che Otto lo sappia
  const dubbiTot = risultati.reduce((n, r) => n + r.dubbi.length, 0);
  const nonQuadra = risultati.some(r => (r.info.differenza != null && Math.abs(r.info.differenza) >= TOLL) || r.info.saldoFinaleDiverso || r.info.saldoInizialeDiverso);
  if (dubbiTot || nonQuadra) {
    inSospeso = { risultati, errori, prima };
    schermataSospeso();
    return;
  }
  salvaRisultati(risultati, errori, prima);
}

function schermataSospeso() {
  const { risultati, errori } = inSospeso;
  const sicure = risultati.reduce((n, r) => n + r.buoni.length, 0);
  const dubbi = risultati.flatMap(r => r.dubbi);
  conferma(`
    <h2>${risultati.every(r => r.info.trcsv || r.info.paypal) ? 'Qualcosa non mi convince' : 'I conti non tornano'}: non ho ancora salvato niente</h2>
    <p class="grande-riga">Ho letto <b>${sicure + dubbi.filter(d => d.importo != null).length} movimenti</b>, ma <b>${dubbi.length} ${dubbi.length === 1 ? 'riga non mi convince' : 'righe non mi convincono'}</b>. Preferisco dirtelo invece di salvare cifre che potrebbero essere sbagliate.</p>
    ${risultati.map(r => bloccoConti(r) + bloccoRiepilogo(r.riepilogo, r.info.nRighe)).join('')}
    ${risultati.map(r => riquadroControllo(risultati.length > 1 ? r.nome : '', r.controllo)).join('')}
    <div class="esito-dubbio"><b>Cosa non ho letto bene</b><ul class="punti">${nonLetto(risultati, errori).map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>
    ${dubbi.length ? `<h3>Le righe sospette</h3>${elencoDubbi(dubbi)}` : ''}
    <p class="nota">Se salvi solo le righe sicure, i totali saranno un po' più bassi o più alti del vero della differenza qui sopra. Se invece non salvi niente puoi provare con un estratto più corto (un anno per volta) o con l'esportazione operazioni.</p>
    <div class="azioni-conferma">
      <button class="btn pri grande" data-az="salva-sicure">Salva le ${sicure} righe sicure</button>
      <button class="btn" data-az="scarta-sospeso">Non salvare niente</button>
    </div>`);
}

function salvaRisultati(risultati, errori, prima) {
  inSospeso = null;
  ultimoPrima = prima;
  const cid = 'c' + Date.now().toString(36);
  if (stato.demo) { const s = vuotoConRisposte(stato); Object.assign(stato, { movimenti: [], file: [], regole: s.regole, regoleEntrate: s.regoleEntrate, demo: false }); delete stato.regolePrima; }
  const idsPrima = new Set(stato.movimenti.map(m => m.id));
  // movimenti letti da una versione precedente del lettore nello stesso periodo: si rileggono (altrimenti restano doppioni o cifre sbagliate)
  let sostituiti = 0, giaNelCsv = 0;
  // il CSV è più preciso: lo salvo per primo, e nei suoi giorni PDF e CSV non si sommano
  risultati.sort((a, b) => !!b.info.trcsv - !!a.info.trcsv);
  // (nei file caricati prima della 1.24.0 l'ultimo giorno poteva essere a metà: quello si confronta riga per riga)
  const coperti = stato.file.filter(f => f.riepilogo).map(f => f.copre ? [f.da, f.copre] : [f.da, M.piuGiorni(f.a, -1), f.a]);
  const perGiorno = new Map();
  for (const m of stato.movimenti) if (m.fonte === 'csv') { const k = m.data + '|' + Math.round(m.importo * 100); perGiorno.set(k, (perGiorno.get(k) || 0) + 1); }
  const giaCoperto = m => {
    if (coperti.some(([x, y]) => m.data >= x && m.data <= y)) return true;
    if (!coperti.some(([, , z]) => z === m.data)) return false;
    const k = m.data + '|' + Math.round(m.importo * 100), n = perGiorno.get(k) || 0;
    if (n) perGiorno.set(k, n - 1);
    return n > 0;
  };
  for (const r of risultati) {
    if (r.info.trcsv) { if (r.parte.copre) coperti.push([r.info.periodo.da, r.parte.copre]); }
    else if (!r.info.paypal) { const n = r.buoni.length; r.buoni = r.buoni.filter(m => !giaCoperto(m)); giaNelCsv += n - r.buoni.length; }
  }
  // lo stipendio compare in due estratti di fila: se è già salvato (anche da un file di tipo diverso) resta uno solo
  const datore = M.datoreDi(stato);
  for (const r of risultati) if (!r.info.paypal) {
    const prima = stato.movimenti.filter(m => (m.fonte === 'csv' || m.fonte === 'pdf') && m.importo > 0 && delDatore(m, datore)), via = new Set();
    r.buoni = r.buoni.filter(m => {
      if (!(m.importo > 0 && delDatore(m, datore)) || prima.some(x => x.id === m.id)) return true;
      const x = prima.find(x => !via.has(x.id) && !!x.genere !== !!m.genere && Math.round(x.importo * 100) === Math.round(m.importo * 100) && Math.abs(M.giorniTra(x.data, m.data)) <= 3);
      if (!x) return true;
      if (!m.genere) return false; // il CSV già salvato è più preciso del PDF
      via.add(x.id); if (x.catManuale) m.catManuale = x.catManuale; return true;
    });
    if (via.size) stato.movimenti = stato.movimenti.filter(m => !via.has(m.id));
  }
  for (const r of risultati) {
    if (!r.buoni.length) continue;
    const date = r.buoni.map(m => m.data).sort();
    r.da = date[0]; r.a = date[date.length - 1];
    if (r.info.paypal || !r.parte.copre) continue;
    const n0 = stato.movimenti.length, al = r.parte.copre;
    stato.movimenti = stato.movimenti.filter(m => !((m.fonte === 'pdf' || m.fonte === 'csv') && ((m.lv || 0) < LETTORE || (r.info.trcsv && !m.genere)) && m.data >= r.da && m.data <= al));
    sostituiti += n0 - stato.movimenti.length;
    // le spese segnate a mano nei giorni coperti dal file ora sono nel file: si tolgono (quelle in contanti nel file non ci sono: restano)
    stato.movimenti = stato.movimenti.filter(m => !(m.fonte === 'manuale' && !m.contanti && m.catManuale !== 'Contanti' && m.data >= r.da && m.data <= al));
  }
  const ids = new Set(stato.movimenti.map(m => m.id));
  const ordBase = stato.movimenti.reduce((mx, m) => Math.max(mx, m.ord || 0), 0) + 1;
  let aggiunti = 0, nuovi = 0;
  for (const r of risultati) {
    r.nuovi = 0;
    for (const m of r.buoni) {
      if (ids.has(m.id)) {
        // già salvato: se ora il file dice anche quote, prezzo, commissioni e tasse, li aggiungo
        const g = stato.movimenti.find(x => x.id === m.id);
        if (g) for (const k of ['quote', 'prezzo', 'comm', 'tasse']) if (m[k] != null) g[k] = m[k];
        continue;
      }
      ids.add(m.id); aggiunti++;
      if (!idsPrima.has(m.id)) { nuovi++; r.nuovi++; }
      const { dubbio, pagina, ...pulito } = m; // si tiene solo ciò che serve
      stato.movimenti.push({ ...pulito, ord: ordBase + m.ord, lv: LETTORE, cid });
    }
    if (r.buoni.length) stato.file.push({ nome: r.nome, da: r.da, a: r.a, n: r.buoni.length, il: new Date().toISOString(), cid, controllo: r.controllo, riepilogo: r.riepilogo, copre: r.info.paypal ? null : r.parte.copre, righe: r.info.nRighe, nonCapite: (r.info.nonCapite || []).slice(0, 40), ultima: r.info.ultimaData || null });
  }
  if (!salva()) {
    // memoria del telefono piena: si torna indietro, senza lasciare mezzi dati
    try { stato = Object.assign(vuoto(), JSON.parse(prima)); } catch { stato = vuoto(); }
    ultimoPrima = null;
    conferma(`<h2>Non c'è abbastanza spazio</h2><p>Il telefono non ha spazio per tenere tutti questi movimenti insieme. Non ho cambiato niente.</p><p>${esc(COME_DIVIDERE)}</p><button class="btn pri grande" data-az="chiudi-conferma">Ok, ho capito</button>`);
    return;
  }
  cifreDopo.clear(); location.hash = '#oggi'; disegna();
  try { Uso.ok('carica'); } catch {}
  if (!risultati.some(r => r.buoni.length)) {
    conferma(`<h2>Niente di nuovo</h2><p>Questi giorni li avevo già dall'esportazione operazioni, che è più precisa: non ho aggiunto niente.</p><button class="btn pri grande" data-az="chiudi-conferma">Ok, ho capito</button>`);
    return;
  }

  // ---- schermata «Estratto letto» ----
  const tutti = risultati.flatMap(r => r.buoni);
  const dubbi = risultati.flatMap(r => r.dubbi);
  const avvisi = risultati.flatMap(r => r.info.avvisi || []);
  const date = tutti.map(m => m.data).sort();
  const da = date[0], a = date[date.length - 1];
  const ultimoR = risultati.filter(r => r.buoni.length).pop();
  const saldoBuono = [...ultimoR.buoni].reverse().find(m => m.saldo != null);
  const saldoTesto = saldoBuono ? euro(saldoBuono.saldo) : 'non indicato nel file';
  const soloCsv = risultati.every(r => r.info.trcsv || r.info.paypal);
  const verificati = (soloCsv ? risultati.every(r => r.controllo.stato === 'ok') : risultati.every(r => r.info.verificato)) && !dubbi.length;
  const primi = tutti.slice(0, 8);
  const mancante = nonLetto(risultati, errori);
  conferma(`
    <h2>${verificati ? "Estratto letto" : "Estratto letto, con qualche dubbio"}</h2>
    <p class="grande-riga"><b>${tutti.length} movimenti</b>, <b>${nuovi} nuovi</b>, dal <b>${gmA(da)}</b> al <b>${gmA(a)}</b>${soloCsv ? '' : `, saldo <b>${saldoTesto}</b>`}</p>
    ${bloccoMese(risultati)}
    <p class="piccolo">${rigaSaldoIniz()}${A.archivio.length ? ` I ${A.archivio.length} movimenti prima del ${M.INIZIO_TESTO} stanno nell'«Archivio storico» (non contano nei totali).` : ''}</p>
    ${(() => { const nz = M.regolaNascosti(stato, tutti.filter(m => m.isin)); const tit = m => m.isin || ['acquisto', 'vendita', 'regalo'].includes(m.genere) || ['investimento', 'regalo'].includes(m.gruppo);
      return bloccoTitoli(riepilogoTitoli(tutti.filter(m => !(tit(m) && nz(m))), risultati.flatMap(r => r.info.nonCapite || []).filter(r => !nz(r)), risultati.map(r => r.info.ultimaData || '').sort().pop() || null)); })()}
    <p class="${esitoCifre.domande.length || dubbi.length || risultati.some(r => r.controllo.stato === 'guarda') ? 'esito-dubbio' : 'esito-ok'}">${esitoCifre.domande.length ? `${esitoCifre.domande.length === 1 ? 'C\'è 1 cifra' : 'Ci sono ' + esitoCifre.domande.length + ' cifre'} da controllare: te la chiedo nella Home.` : esitoCifre.corrette.length ? `Ho corretto ${esitoCifre.corrette.length === 1 ? '1 cifra letta male' : esitoCifre.corrette.length + ' cifre lette male'}.` : dubbi.length || risultati.some(r => r.controllo.stato === 'guarda') ? 'Qualche riga da guardare: apri «Tutti i dettagli» qui sotto.' : 'Cifre controllate: nessun problema'}</p>
    <div class="azioni-conferma"><button class="btn pri grande" data-az="chiudi-conferma">Va bene</button></div>
    <details class="aiuto"><summary>Tutti i dettagli della lettura</summary>
    <p class="nota">${risultati.filter(r => r.buoni.length).map(r => esc(r.nome)).join(', ')} — il file non è stato salvato né mandato da nessuna parte.</p>
    ${verificati ? `<p class="esito-ok">${soloCsv ? 'Controllo fatto: date, doppioni, importi e tipi sono a posto.' : 'Controllo fatto: ogni importo torna con il saldo scritto nell\'estratto.'}</p>` : ''}
    ${risultati.map(r => r.buoni.length ? bloccoConti(r) : '').join('')}
    ${risultati.map(r => r.buoni.length ? riquadroControllo(risultati.length > 1 ? r.nome : '', r.controllo) : '').join('')}
    ${!soloCsv && !verificati && !dubbi.length && !avvisi.length ? `<p class="nota">Non ho potuto controllare tutti gli importi con i saldi del file: dai un'occhiata ai totali qui sotto.</p>` : ''}
    ${risultati.map(r => r.buoni.length ? bloccoRiepilogo(r.riepilogo, r.info.nRighe) : '').join('')}
    ${soloCsv && stato.impostazioni.mioNome == null && !M.nomeTitolare(stato) && tutti.some(m => m.chi) ? `<div class="esito-dubbio"><b>Quale di questi nomi sei tu?</b> I bonifici da e verso il tuo nome non contano come entrate o spese.${sceltaNome()}</div>` : ''}
    ${giaNelCsv ? `<p class="nota">${giaNelCsv} righe del PDF non aggiunte: quei giorni sono già nell'esportazione operazioni.</p>` : ''}
    ${soloCsv ? '' : `<h3>Anno per anno</h3>
    ${tabellaAnni(tutti)}`}
    ${notaIntesa(cid)}
    ${A.domande.length ? `<p><a class="btn" href="#domande" data-az="chiudi-conferma">${A.domande.length === 1 ? 'Ho 1 domanda' : 'Ho ' + A.domande.length + ' domande'} sulle categorie</a></p>` : ''}
    <h3>Cosa non ho letto</h3>
    ${mancante.length ? `<div class="esito-dubbio"><ul class="punti">${mancante.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : '<p class="esito-ok">Niente: ho letto tutte le righe e non ci sono avvisi.</p>'}
    ${avvisi.map(t => `<p class="esito-dubbio">${esc(t)}</p>`).join('')}
    ${sostituiti ? `<p class="nota">Ho rimesso a posto ${sostituiti} movimenti dello stesso periodo che erano stati letti prima in modo meno preciso.</p>` : ''}
    ${dubbi.length ? `<div class="esito-dubbio"><b>Righe non capite: ${dubbi.length}</b> (non sono sicuro di ${dubbi.length === 1 ? 'questa riga' : 'queste righe'}): le ho lasciate fuori, così i totali non sono falsati. Se servono, scrivile a mano da «Oggi».${elencoDubbi(dubbi)}</div>` : ''}
    <h3>Primi movimenti letti</h3>
    <ul class="movimenti">${primi.map(m => `<li><div><b>${esc(M.nomeBello(m.descr) || m.tipo || 'Movimento')}</b><small>${gm(m.data)}${m.tipo ? ' · ' + esc(m.tipo) : ''}</small></div><span class="${m.importo < 0 ? 'neg' : 'pos'}">${euroSegno(m.importo)}</span></li>`).join('')}</ul>
    ${tutti.length > primi.length ? `<p class="nota">…e altri ${tutti.length - primi.length}.</p>` : ''}
    </details>
    <div class="azioni-conferma">
      <button class="btn" data-az="annulla-caricamento">Annulla questo caricamento</button>
    </div>`);
}
// Cosa è successo in parole semplici: spese del mese finito, stipendio, doppioni con PayPal, budget del mese nuovo.
function bloccoMese(risultati) {
  const conto = risultati.filter(r => !r.info.paypal), copre = conto.map(r => r.parte.copre || '').sort().pop();
  const p = [], lasciati = risultati.reduce((n, r) => n + r.parte.lasciati.length, 0), aMeta = [...new Set(risultati.flatMap(r => r.parte.mesiAMeta))];
  const r = copre && A.mesi.find(x => x.mese === M.mese(copre));
  if (r) p.push(`Spese di ${nomeMese(r.mese)}: <b>${euro(r.spese)}</b>.`);
  const letti = new Set(risultati.flatMap(r => r.buoni.map(m => m.id))), doppie = A.movs.filter(m => m.gemella && (letti.has(m.id) || letti.has(m.gemella.id))).length;
  if (doppie) p.push(`${doppie === 1 ? '1 spesa era' : doppie + ' spese erano'} sia su PayPal sia su Trade Republic: ${doppie === 1 ? 'contata' : 'contate'} una volta sola.`);
  const stip = conto.flatMap(r => r.parte.stipendio).pop();
  if (stip) p.push(`Stipendio trovato: <b>${euro(stip.importo)}</b> del ${dataBreve(stip.data)}.`);
  else if (conto.length && lasciati && aMeta.includes(M.mese(A.oggi))) p.push(`Nei primi giorni di ${nomeMese(M.mese(A.oggi))} non ho trovato lo stipendio: il budget usa l'ultimo che conosco.`);
  if (lasciati) p.push(`${lasciati === 1 ? '1 movimento' : lasciati + ' movimenti'} di ${aMeta.map(k => nomeMese(k)).join(' e ')} li segno col prossimo estratto.`);
  return p.length ? `<ul class="punti">${p.map(t => `<li>${t}</li>`).join('')}</ul>${A.doppie.length ? `<a class="btn" href="#doppie" data-az="chiudi-conferma">${A.doppie.length === 1 ? '1 spesa forse doppia' : A.doppie.length + ' spese forse doppie'}: dimmi tu</a>` : ''}${analisi() && conto.length ? `<a class="btn" href="#budget" data-az="chiudi-conferma">Guarda il budget di ${nomeMese(M.mese(A.oggi)).split(' ')[0]}</a>` : ''}` : '';
}
// Cosa ho letto sui titoli: ultima data, acquisti, vendite, euro investiti, elenco titoli, regali/bonus, righe non capite.
function bloccoTitoli(R) {
  const n = R.nonCapite || [];
  const titoli = R.titoli.length ? `<ul class="punti">${R.titoli.map(t => `<li>${esc(t.nome)}${t.isin ? ' <small>' + esc(t.isin) + '</small>' : ''}: ${t.nA} ${t.nA === 1 ? 'acquisto' : 'acquisti'}, ${euro(t.eA)}${t.nV ? `; ${t.nV} ${t.nV === 1 ? 'vendita' : 'vendite'}, ${euro(t.eV)}` : ''}</li>`).join('')}</ul>` : '<p class="piccolo">Nessun titolo trovato.</p>';
  const regali = R.regali.length ? `<div class="esito-dubbio"><b>Regalo/bonus</b> (non è un investimento scelto da te)<ul class="punti">${R.regali.map(g => `<li>${esc(g.nome)}${g.euro ? ' · ' + euro(g.euro) : ''}${g.probabile ? ' · importo piccolissimo: probabilmente un regalo o un bonus di Trade Republic' : ''}${g.tipoTR || g.nota ? `<br><small>nel file: tipo ${esc(g.tipoTR || '—')}${g.nota ? ', descrizione «' + esc(g.nota) + '»' : ''}</small>` : ''}</li>`).join('')}</ul></div>` : '';
  const capite = n.length ? `<div class="esito-dubbio"><b>Righe non capite: ${n.length}</b> (le ho tenute da parte, non spariscono)<ul class="punti">${n.slice(0, 15).map(r => `<li>riga ${r.riga}${r.data ? ' · ' + gm(r.data) : ''} · ${esc(r.tipo)} · ${esc(M.nomeBello(r.descr))}${r.importo != null ? ' · ' + euroSegno(r.importo) : ''}<br><small>${esc(r.motivo)}</small></li>`).join('')}</ul>${n.length > 15 ? `<p class="nota">…e altre ${n.length - 15}.</p>` : ''}</div>` : '<p class="nota">Righe non capite: 0.</p>';
  return `<div class="blocco-titoli">
    <p class="grande-riga">Ultima data letta: <b>${R.ultima ? dataLunga(R.ultima) : 'nessuna'}</b></p>
    <p class="grande-riga">Acquisti: <b>${R.nA}</b> · Vendite: <b>${R.nV}</b> · Euro investiti: <b>${euro(R.eA)}</b>${R.nV ? ` (venduti per ${euro(R.eV)})` : ''}</p>
    <h3>Titoli trovati</h3>${titoli}${regali}${capite}</div>`;
}
function notaIntesa(cid) {
  const l = stato.movimenti.filter(m => m.cid === cid && !m.genere && m.cat === M.DA_INTESA);
  return l.length ? `<p class="privacy">Nelle entrate qui sopra ci sono <b>${preciso(l.reduce((s, m) => s + m.importo, 0))}</b> di bonifici da Intesa (${l.length}): sono soldi tuoi spostati, <b>non stipendio</b>, e non contano nei calcoli.</p>` : '';
}
function messaggioErrore(e) {
  const m = String((e && e.message) || e || ''), n = (e && e.name) || '';
  if (n === 'PasswordException') return 'il PDF è protetto da password: aprilo e salvalo senza password.';
  if (n === 'InvalidPDFException' || n === 'MissingPDFException' || /Invalid PDF|Missing PDF|XRef/i.test(m)) return 'il file non è un PDF valido oppure è rovinato.';
  return m;
}
function elencoDubbi(dubbi) {
  return `<ul class="movimenti dubbi">${dubbi.slice(0, 12).map(d => `<li><div><b>${esc(M.nomeBello(d.descr) || 'Riga')}</b><small>${d.data ? gm(d.data) + ' · ' : ''}${esc(d.motivo)}</small></div><span>${d.importo != null ? euroSegno(d.importo) : '?'}</span></li>`).join('')}</ul>${dubbi.length > 12 ? `<p class="nota">…e altre ${dubbi.length - 12}.</p>` : ''}`;
}
function annullaCaricamento() {
  try { Uso.abbandono('carica'); } catch {}
  if (ultimoPrima == null) { chiudiConferma(); return; }
  try { stato = Object.assign(vuoto(), JSON.parse(ultimoPrima)); } catch { stato = vuoto(); }
  ultimoPrima = null; salva(); chiudiConferma(); disegna();
  avviso('Caricamento annullato: i dati sono tornati come prima.');
}

function segui() {
  if (!daAbbinare) return;
  TI.scegli(SEGUI + daAbbinare.sigla, daAbbinare.sigla, daAbbinare.nome, daAbbinare.valuta);
  daAbbinare = null; delete ricerche.alto; disegna(); avviso('Aggiunto ai titoli che segui.');
}
function caricaFinti() {
  const ieri = M.piuGiorni(M.oggiISO(), -1);
  const lista = estrattoFinto(ieri, 12).map((m, i) => ({ ...m, id: 'finto-' + i, ord: i, fonte: 'finto' }));
  const r = vuotoConRisposte(stato);
  stato = Object.assign(r, { regolePrima: { regole: { ...r.regole }, regoleEntrate: { ...r.regoleEntrate } }, movimenti: lista, demo: true, file: [{ nome: 'Estratto conto FINTO', da: lista[0].data, a: lista[lista.length - 1].data, n: lista.length, il: new Date().toISOString() }] });
  salva(); location.hash = '#oggi'; disegna(); avviso('Caricati 12 mesi di dati FINTI per provare.');
}

// Azioni che hanno già il loro modo di tornare indietro (o che non salvano niente): niente «Annulla» in basso.
const SENZA_ANNULLA = new Set(['annulla-caricamento', 'annulla-risposta', 'chiudi-conferma', 'interrompi', 'salva-sicure', 'scarta-sospeso', 'esporta', 'chiedi-claude', 'copia-domanda']);
let senzaConferma = false; // le lezioni di Impara: aprire o segnare una lezione non è un «salvataggio»
document.addEventListener('click', e => {
  const b = e.target.closest('[data-az]'); if (!b) return;
  try { Uso.tasto(b.dataset.az); } catch {}
  if (b.dataset.az === 'tutorial') { tutorial(0); return; }
  if (SENZA_ANNULLA.has(b.dataset.az)) { azioneClick(b); return; }
  conAnnulla(() => azioneClick(b));
});
function azioneClick(b) {
  const az = b.dataset.az;
  if (az === 'vai-piano') { location.hash = '#impara'; setTimeout(() => { I.apriPiano(); disegna(); }, 30); return; }
  if (az === 'vai-lezione') { location.hash = '#impara'; setTimeout(() => { I.azione('lezione', b, stato, M.oggiISO()); disegna(); }, 30); return; }
  if (I.azione(az, b, stato, M.oggiISO())) {
    senzaConferma = az !== 'impara-avvisi';
    if (az === 'impara-avvisi') avviso(stato.impara.spento ? 'Non ti propongo più lezioni. Le trovi sempre in «Impara».' : 'Proposta settimanale riaccesa.');
    salva(); disegna(); if (az === 'lezione' || az === 'letta' || az === 'impara-indice' || az === 'pac-apri' || az === 'pac-chiudi') window.scrollTo(0, 0);
    return;
  }
  if (az.startsWith('bud-')) azioneBudget(az, b.dataset.id);
  else if (az === 'doppia-si' || az === 'doppia-no') { stato.rispostePayPal = Object.assign({}, stato.rispostePayPal, { [b.dataset.pp]: { tr: b.dataset.tr, si: az === 'doppia-si' } }); salva(); disegna(); }
  else if (az === 'contanti-ripeti') { const m = stato.movimenti.find(x => x.id === b.dataset.id); if (m) segnaContanti(m.importo, m.catManuale, m.descr); }
  else if (az === 'contanti-zero') rispostaContanti(b.dataset.mese, 0);
  else if (az === 'contanti-cambia') rispostaContanti(b.dataset.mese, null);
  else if (az === 'grossa-si') { stato.grosseSi = Object.assign({}, stato.grosseSi, { [b.dataset.k]: true }); salva(); disegna(); }
  else if (az === 'grossa-no') { stato.grosseChieste = Object.assign({}, stato.grosseChieste, { [b.dataset.k]: true }); salva(); disegna(); }
  else if (az === 'grossa-togli') {
    const k = b.dataset.k;
    if ((stato.grosse || []).some(g => g.id === k)) stato.grosse = stato.grosse.filter(g => g.id !== k); else stato.fisseNascoste = Object.assign({}, stato.fisseNascoste, { [k]: true });
    salva(); disegna();
  }
  else if (az === 'extra-ok') rispostaExtra(b.dataset.id, M.EXTRA);
  else if (az === 'extra-stipendio') rispostaExtra(b.dataset.id, 'Stipendio');
  else if (az === 'chiudi-conferma') chiudiConferma();
  else if (az === 'cifra-si') { const m = stato.movimenti.find(x => x.id === b.dataset.id); if (m) m.cifraOk = true; scrivoCifra = null; salva(); disegna(); }
  else if (az === 'cifra-no') { scrivoCifra = b.dataset.id; disegna(); const i = document.querySelector('[data-form="cifra"] input'); if (i) i.focus(); }
  else if (az === 'cifra-dopo') { cifreDopo.add(b.dataset.id); scrivoCifra = null; disegna(); }
  else if (az === 'incolla-codice') incollaCodice();
  else if (az === 'passi-codice') { passiAperti = !passiAperti; disegna(); }
  else if (az === 'trova-simboli') trovaSimboli();
  else if (az === 'aggiungi-titolo') {
    const x = { sigla: b.dataset.sigla, nome: b.dataset.nome, valuta: b.dataset.valuta };
    const liberi = x.valuta === 'EUR' ? portafoglio(A, stato).aperte.filter(p => !p.crypto && p.quote && !TI.scelti()[p.chiave]) : [];
    daAbbinare = x; if (liberi.length) disegna(); else segui();
  }
  else if (az === 'abbina-titolo') { if (daAbbinare) { TI.scegli(b.dataset.chiave, daAbbinare.sigla, daAbbinare.nome); daAbbinare = null; delete ricerche.alto; disegna(); avviso('Aggiunto: il prezzo arriva tra un attimo.'); } }
  else if (az === 'segui-titolo') segui();
  else if (az === 'inv-auto') { if (stato.investCorretto) delete stato.investCorretto[b.dataset.chiave]; salva(); disegna(); avviso('Torno al calcolo automatico.'); }
  else if (az === 'smetti-titolo') { TI.scegli(b.dataset.chiave, null); disegna(); }
  else if (az === 'a-mano') { aperte.add('numeri'); disegna(); const i = document.querySelector('[data-form="valore-totale"] input'); if (i) { i.scrollIntoView({ block: 'center' }); i.focus(); } else avviso('Prima carica il file di Trade Republic in «Dati».'); }
  else if (az === 'fissa-nascondi') { stato.fisseNascoste = Object.assign({}, stato.fisseNascoste, { [b.dataset.k]: true }); salva(); disegna(); avviso('Nascosta. La ritrovi in «Nascosti», in fondo.'); }
  else if (az === 'titolo-ripristina') {
    const k = b.dataset.k;
    if (k.startsWith('base:')) stato.titoliMostrati = [...new Set([...(stato.titoliMostrati || []), k])];
    else { const x = Object.assign({}, stato.titoliNascosti); delete x[k]; stato.titoliNascosti = x; }
    salva(); disegna(); testoAvviso = 'Titolo rimesso: torna in Investimenti.';
  }
  else if (az === 'titolo-rinascondi') { stato.titoliMostrati = (stato.titoliMostrati || []).filter(x => x !== b.dataset.k); salva(); disegna(); testoAvviso = 'Nascosto di nuovo.'; }
  else if (az === 'titolo-nascondi') {
    if (confirm(`Nascondo «${b.dataset.nome}» da Investimenti, totali e prezzi, anche negli estratti futuri? Lo puoi rimettere da Altro → Titoli nascosti.`)) {
      stato.titoliNascosti = Object.assign({}, stato.titoliNascosti, { [b.dataset.k]: { nome: b.dataset.nome, il: M.oggiISO() } });
      salva(); disegna(); testoAvviso = 'Nascosto. Lo ritrovi in Altro → Titoli nascosti.';
    }
  }
  else if (az === 'fissa-ripristina') { const x = Object.assign({}, stato.fisseNascoste); delete x[b.dataset.k]; stato.fisseNascoste = x; salva(); disegna(); }
  else if (az === 'interrompi') { if (inLettura) inLettura.annullato = true; b.textContent = 'Mi fermo…'; b.disabled = true; }
  else if (az === 'salva-sicure') { if (inSospeso) salvaRisultati(inSospeso.risultati, inSospeso.errori, inSospeso.prima); }
  else if (az === 'scarta-sospeso') { try { Uso.abbandono('carica'); } catch {} inSospeso = null; chiudiConferma(); avviso('Non ho salvato niente.'); }
  else if (az === 'annulla-caricamento') annullaCaricamento();
  else if (az === 'togli-file') { if (confirm('Tolgo da Soldi i movimenti di questo file? (Il file originale non viene toccato.)')) { const c = b.dataset.cid; stato.movimenti = stato.movimenti.filter(m => m.cid !== c); stato.file = stato.file.filter(f => f.cid !== c); salva(); disegna(); avviso('Movimenti di quel file tolti.'); } }
  else if (az === 'finti') caricaFinti();
  else if (az === 'nuovo-obiettivo') { const i = document.querySelector('[data-form="obiettivo"] input[name="nome"]'); if (i) { i.closest('details').open = true; i.scrollIntoView({ block: 'center' }); i.focus(); } }
  else if (az === 'mio-nome') { stato.impostazioni.mioNome = b.dataset.nome; salva(); disegna(); chiudiConferma(); avviso(b.dataset.nome ? 'Ok: quei bonifici sono soldi tuoi spostati.' : 'Ok, nessun nome.'); }
  else if (az === 'rispondi') rispondi(b.dataset.id, b.dataset.catR);
  else if (az === 'dopo') { rimandate.delete(b.dataset.id); rimandate.add(b.dataset.id); dubbio = null; disegna(); }
  else if (az === 'scegli-dubbio') { const s = dubbio && dubbio.scelte[Number(b.dataset.i)]; if (s) rispondi(dubbio.id, s.cat, { nota: dubbio.nota, nuova: s.nuova }); }
  else if (az === 'cambia') { modifica = { verso: b.dataset.verso, chiave: b.dataset.chiave }; dubbio = null; disegna(); window.scrollTo(0, 0); }
  else if (az === 'fine-modifica') { modifica = null; dubbio = null; disegna(); }
  else if (az === 'annulla-risposta') annullaRisposta();
  else if (az === 'dimentica') dimentica(b.dataset.chiave, b.dataset.verso);
  else if (az === 'togli-finti') { if (confirm('Tolgo i dati finti?')) { stato = vuotoConRisposte(stato); ultimaRisposta = null; salva(); disegna(); } }
  else if (az === 'filtro') { filtroCat = b.dataset.catF === filtroCat ? '' : b.dataset.catF; if (filtroCat) aperte.add('mov'); disegna(); }
  else if (az === 'togli') { stato.movimenti = stato.movimenti.filter(m => m.id !== b.dataset.id); salva(); disegna(); }
  else if (az === 'togli-obiettivo') { stato.obiettivi = stato.obiettivi.filter(o => o.id !== b.dataset.id); salva(); disegna(); }
  else if (az === 'esporta') {
    const blob = new Blob([JSON.stringify(stato)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `soldi-copia-${M.oggiISO()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } else if (az === 'cancella') {
    if (confirm('Cancello tutti i dati di questa app da questo telefono? Restano solo le risposte sulle categorie e, nell\'archivio privato, la copia di prima chiusa a chiave. (Gli estratti conto originali non vengono toccati.)')) { stato = vuotoConRisposte(stato); ultimaRisposta = null; salva(); try { localStorage.removeItem(CHIAVE_CLAUDE); } catch {} TI.dimentica(); PR.togliChiaveArchivio(); location.hash = '#oggi'; disegna(); avviso('Dati cancellati.'); }
  } else if (az === 'chiedi-claude') chiediConsiglio();
  else if (az === 'copia-riprendi') { if (confirm('Riprendo i dati dell\'archivio? Prendono il posto di quelli su questo telefono.')) CA.sincronizza({ riprendi: true }); }
  else if (az === 'copia-nuova') CA.sincronizza({ nuova: true });
  else if (az === 'togli-chiave') { try { localStorage.removeItem(CHIAVE_CLAUDE); } catch {} disegna(); avviso('Chiave tolta da questo telefono.'); }
  else if (az === 'togli-chiave-archivio') { PR.togliChiaveArchivio(); esitoArchivio = ''; disegna(); avviso('Chiave tolta da questo telefono.'); }
  else if (az === 'togli-chiave-prezzi') { TI.dimentica(); erroreTitoli = ''; disegna(); avviso('Codice tolto da questo telefono.'); }
  else if (az === 'scegli-titolo') { TI.scegli(b.dataset.chiave, b.dataset.sigla, b.dataset.nome); delete ricerche[b.dataset.chiave]; disegna(); }
  else if (az === 'cambia-titolo') { TI.scegli(b.dataset.chiave, null); disegna(); }
  else if (az === 'copia-domanda') {
    const t = testoDomanda(totaliPerConsigli(A, stato));
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => avviso('Riassunto copiato: incollalo in una chat con Claude.'), () => avviso('Non riesco a copiare: apri «Leggi esattamente cosa viene mandato» e copialo a mano.'));
  }
}
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.matches('[data-carica]') && t.files.length) { try { Uso.inizia('carica'); } catch {} await importa([...t.files]); t.value = ''; }
  else if (t.matches('[data-ripristina]') && t.files.length) {
    const prima = JSON.stringify(stato);
    try { const d = JSON.parse(await t.files[0].text()); if (!Array.isArray(d.movimenti)) throw 0; stato = Object.assign(vuoto(), d); salva(); disegna(); avviso('Copia ripristinata.', prima); }
    catch { avviso('Questo file non è una copia di Soldi.'); }
  } else if (t.matches('[data-az-change="mese"]')) { meseScelto = t.value; filtroCat = ''; disegna(); }
  else if (t.matches('[data-willy]')) { stato.impostazioni.willy = t.checked; salva(); avviso(t.checked ? 'Willy può sapere i totali.' : 'Spento: cancello i totali che Willy sapeva.'); }
  else if (t.matches('select[data-cat]')) conAnnulla(() => {
    const m = stato.movimenti.find(x => x.id === t.dataset.cat); if (!m) return;
    const k = M.chiaveEsercente(m.descr);
    if (t.value === M.DA_CONTROLLARE) return;
    m.catManuale = t.value;
    if (M.vendeDiTutto(m.descr)) { salva(); disegna(); avviso(`Ok: questo acquisto va in ${t.value}.`); return; }
    stato.regole[k] = t.value;
    const altri = stato.movimenti.filter(x => x !== m && !x.catManuale && M.chiaveEsercente(x.descr) === k).length;
    salva(); disegna(); avviso(`Ok: «${M.nomeBello(m.descr)}» va in ${t.value}${altri ? ` (anche le altre ${altri})` : ''}.`);
  });
});
document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  try { Uso.tasto('modulo-' + f.dataset.form); } catch {}
  if (f.dataset.form === 'contanti') f.dataset.voce = (e.submitter && e.submitter.value) || '';
  conAnnulla(() => inviaModulo(f));
});
function inviaModulo(f) {
  const d = Object.fromEntries(new FormData(f));
  const tipo = f.dataset.form;
  if (tipo === 'copia-codice') { CA.sincronizza({ codice: d.codice }); return; }
  if (tipo === 'cerca-titolo') { if (String(d.testo || '').trim()) daAbbinare = null; cercaTitolo(f.dataset.chiave, String(d.testo).trim()); return; }
  if (tipo === 'chiave-archivio') {
    const k = String(d.chiave || '').trim();
    if (!PR.chiaveValida(k)) return avviso('Serve una chiave che comincia con «github_pat_» (quella a permessi limitati).');
    if (!PR.salvaChiaveArchivio(k)) return avviso('Non riesco a salvare la chiave.');
    provaArchivio(); return;
  }
  if (tipo === 'chiave-prezzi') {
    const k = String(d.chiave || '').trim();
    if (!TI.codiceValido(k)) return avviso('Non sembra un codice di Alpha Vantage (solo lettere e numeri).');
    return salvaCodice(k);
  }
  if (tipo === 'cifra') {
    const v = numero(d.importo), m = stato.movimenti.find(x => x.id === f.dataset.id);
    if (v == null || !m) return avviso('Scrivi un numero.');
    if (m.originale == null) m.originale = m.importo;
    // il segno resta quello di prima, salvo che tu scriva + o -
    const segno = /^\s*[+-]/.test(d.importo) ? Math.sign(v) : Math.sign(m.importo) || -1;
    m.importo = arr(Math.abs(v) * segno); m.corretta = 'scritta da te'; m.cifraOk = true; scrivoCifra = null; salva(); disegna(); return avviso('Cifra salvata.');
  }
  if (tipo === 'contanti') {
    const v = numero(d.importo), [cat, nome] = String(f.dataset.voce || '').split('|');
    if (!v || v < 0) return avviso('Scrivi quanto hai speso.');
    if (!cat) { document.activeElement && document.activeElement.blur(); return avviso('Ora tocca per cosa li hai spesi.'); }
    segnaContanti(v, cat, nome); return;
  }
  if (tipo === 'contanti-resto') {
    const v = numero(d.resto); if (v == null || v < 0) return avviso('Scrivi quanti contanti ti erano rimasti.');
    rispostaContanti(f.dataset.mese, Math.round(v * 100) / 100); return;
  }
  if (tipo === 'scrivi') { if (String(d.testo || '').trim()) scrivi(f.dataset.id, String(d.testo)); return; }
  if (tipo === 'saldo') { const v = numero(d.saldo); if (v == null) return avviso('Scrivi un numero.'); stato.saldoManuale = { valore: v, data: M.oggiISO(), il: Date.now() }; avviso('Saldo salvato.'); }
  else if (tipo === 'spesa') {
    const v = numero(d.importo); if (!v) return avviso('Scrivi quanto hai speso.');
    stato.movimenti.push({ id: 'man-' + Date.now(), data: M.oggiISO(), importo: -Math.abs(v), descr: d.descr || d.cat, tipo: 'manuale', saldo: null, fonte: 'manuale', catManuale: d.cat, il: Date.now(), ord: 1e9 });
    ultimaCat = d.cat; avviso('Spesa segnata.'); try { Uso.ok('segna-spesa'); } catch {}
  } else if (tipo === 'valore') {
    const v = numero(d.valore), k = f.dataset.chiave; stato.valoriData = stato.valoriData || {};
    if (v != null && v < 0) return avviso('Il valore non può essere negativo.');
    if (v == null || !String(d.valore).trim()) { delete stato.valori[k]; delete stato.valoriData[k]; } else { stato.valori[k] = v; stato.valoriData[k] = new Date().toISOString(); avviso('Valore salvato.'); }
  }
  else if (tipo === 'inv-corretto') {
    const v = numero(d.importo), k = f.dataset.chiave;
    if (v == null || !String(d.importo).trim()) return avviso('Scrivi la cifra investita (in euro).');
    if (v < 0) return avviso('La cifra non può essere negativa.');
    stato.investCorretto = stato.investCorretto || {};
    stato.investCorretto[k] = { importo: Math.round(v * 100) / 100, il: M.oggiISO() }; avviso('Cifra corretta.');
  }
  else if (tipo === 'valore-totale') {
    const v = numero(d.valore);
    if (v != null && v < 0) return avviso('Il valore non può essere negativo.');
    if (v == null || !String(d.valore).trim()) delete stato.valoreTotale; else { stato.valoreTotale = { valore: v, il: new Date().toISOString() }; avviso('Valore salvato.'); }
  }
  else if (tipo === 'revolut') { const v = numero(d.saldo); if (v == null || !String(d.saldo).trim()) return avviso('Scrivi un numero.'); BU.dati(stato).revolut = { saldo: v, il: M.oggiISO() }; avviso('Saldo salvato.'); }
  else if (tipo === 'bud-nome' || tipo === 'bud-nuova') {
    const nome = String(d.nome || '').trim(); if (!nome) return avviso('Scrivi un nome.');
    const b = BU.dati(stato);
    if (tipo === 'bud-nuova') b.mie = [...(b.mie || []), { id: 'v' + Date.now().toString(36), nome }];
    else { const mia = (b.mie || []).find(v => v.id === f.dataset.id); if (mia) mia.nome = nome; else b.nomi = { ...b.nomi, [f.dataset.id]: nome }; }
    avviso('Salvato.');
  }
  else if (tipo === 'risparmio') { const v = numero(d.risparmio); stato.impostazioni.risparmioMese = v == null ? null : Math.max(0, v); avviso('Salvato.'); }
  else if (tipo === 'stipendio') { stato.impostazioni.stipendioImporto = numero(d.importo); stato.impostazioni.stipendioGiorno = Math.min(31, Math.max(1, parseInt(d.giorno) || 0)) || null; avviso('Salvato.'); }
  else if (tipo === 'obiettivo') { const c = numero(d.cifra); if (!c) return avviso('Scrivi la cifra.'); stato.obiettivi.push({ id: 'o' + Date.now(), nome: d.nome, cifra: c, data: d.data || null, messi: 0 }); }
  else if (tipo === 'messi') { const o = stato.obiettivi.find(x => x.id === f.dataset.id); if (o) o.messi = numero(d.messi) || 0; }
  else if (tipo === 'grossa') {
    const v = numero(d.importo), nome = String(d.nome || '').trim(), ogni = Number(d.ogni);
    if (!v || v < 0 || !nome) return avviso('Scrivi il nome e quanto costa.');
    stato.grosse = [...(stato.grosse || []), { id: 'g' + Date.now().toString(36), nome, importo: Math.round(v * 100) / 100, ogni, prossimo: d.mese + '-15', da: A.oggi.slice(0, 7), ...(f.dataset.chiave ? { chiave: f.dataset.chiave } : {}) }];
    if (f.dataset.domanda) stato.grosseChieste = Object.assign({}, stato.grosseChieste, { [f.dataset.domanda]: true });
    avviso('Aggiunta: ora conta in quanto mettere via.');
    if (location.hash !== '#grosse') location.hash = '#grosse';
  }
  else if (tipo === 'pac') leggiPiano(stato, d, new FormData(f).getAll('fondo'), numero);
  else if (tipo === 'simulatore') I.leggiSimulatore(stato, d, numero);
  else if (tipo === 'chiave-claude') {
    const k = String(d.chiave || '').trim();
    if (!/^sk-ant-[\w-]{20,}$/.test(k)) return avviso('Non sembra una chiave di Claude (inizia con sk-ant-).');
    try { localStorage.setItem(CHIAVE_CLAUDE, k); avviso('Chiave salvata solo su questo telefono.'); } catch { return avviso('Non riesco a salvare la chiave.'); }
  }
  else if (tipo === 'calcolo') { stato.calcolo = { iniziale: numero(d.iniziale) || 0, mensile: numero(d.mensile) || 0, tasso: Math.min(30, Math.max(-10, numero(d.tasso) || 0)), anni: Math.min(60, Math.max(1, parseInt(d.anni) || 10)) }; }
  salva(); disegna();
}
document.addEventListener('input', e => { if (e.target.matches('input[data-bud]')) { const v = e.target.value.trim() === '' ? null : numero(e.target.value); if (v != null || e.target.value.trim() === '') { scegliImporto(e.target.dataset.bud, v); totaliBudget(); } } else if (e.target.matches('[data-cerca]')) I.filtra(e.target); else if (e.target.matches('[data-pac]')) { scriviRisposta(stato, e.target.dataset.pac, e.target.value); salva(); } });
window.addEventListener('hashchange', () => { I.chiudiLezione(); I.chiudiPiano(); modifica = null; dubbio = null; disegna(); window.scrollTo(0, 0); });
// menu (barra in alto sul PC, in basso sul telefono)
document.addEventListener('click', e => {
  const b = e.target.closest('[data-vai]'); if (!b) return;
  if (location.hash === '#' + b.dataset.vai) window.scrollTo(0, 0); else location.hash = '#' + b.dataset.vai;
});
// ricorda le voci aperte in Dati e nel calcolatore
document.addEventListener('toggle', e => {
  const d = e.target; if (!d.matches || !d.matches('details.det[data-k]')) return;
  if (d.open) aperte.add(d.dataset.k); else aperte.delete(d.dataset.k);
}, true);

// ---------- Novità: niente finestra sopra la Home, solo un pallino su «Altro» finché non apri Altro → Novità ----------
const CHIAVE_NOVITA = 'soldi.novita-vista'; // fuori dai dati: non finisce nella copia di sicurezza
function novitaNuova() {
  let vista = null;
  try { vista = localStorage.getItem(CHIAVE_NOVITA); } catch { return false; }
  if (vista === VERSIONE) return false;
  // chi apre Soldi per la prima volta non ha niente di «nuovo» da vedere
  if (vista === null && !stato.movimenti.length && !stato.file.length) { try { localStorage.setItem(CHIAVE_NOVITA, VERSIONE); } catch {} return false; }
  return true;
}

// ---------- Primo avvio: mini-tutorial di 3 schede (con «Salta»), una volta sola. «Come funziona» in Altro lo riapre ----------
const CHIAVE_TUTORIAL = 'soldi.tutorial-visto';
const SCHEDE_T = [
  ['💶', 'A cosa serve', 'Leggo l\'estratto di Trade Republic e ti dico quanto puoi spendere oggi.'],
  ['📄', 'La cosa che fai di più', 'In Home vedi il numero del giorno. Il tasto arancione carica l\'estratto.'],
  ['⋯', 'Dove trovi il resto', 'Fisse, Budget, Impara e il resto sono in «Altro». Lì c\'è anche «Come funziona».']
];
let schedaT = 0;
function tutorial(i) {
  schedaT = i; const s = SCHEDE_T[i];
  document.getElementById('tutorial').hidden = false;
  document.getElementById('t-ico').textContent = s[0];
  document.getElementById('t-tit').textContent = s[1];
  document.getElementById('t-txt').textContent = s[2];
  document.getElementById('t-punti').innerHTML = SCHEDE_T.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('');
  document.getElementById('t-avanti').textContent = i === SCHEDE_T.length - 1 ? 'Ho capito' : 'Avanti';
  document.getElementById('t-salta').hidden = i === SCHEDE_T.length - 1;
  try { Uso.schermata('tutorial-' + (i + 1)); } catch {}
}
function chiudiTutorial(saltato) {
  document.getElementById('tutorial').hidden = true;
  try { localStorage.setItem(CHIAVE_TUTORIAL, '1'); } catch {}
  try { if (saltato) Uso.abbandono('tutorial'); else Uso.ok('tutorial'); } catch {}
  ultimaVista = ''; disegna();
}
document.getElementById('t-avanti').addEventListener('click', () => { if (schedaT < SCHEDE_T.length - 1) tutorial(schedaT + 1); else chiudiTutorial(false); });
document.getElementById('t-salta').addEventListener('click', () => chiudiTutorial(true));
document.getElementById('aiuto').addEventListener('click', () => { try { Uso.tasto('aiuto'); } catch {} tutorial(0); });
document.getElementById('toast-annulla').addEventListener('click', annullaUltimo);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.getElementById('tutorial').hidden) chiudiTutorial(true); });
function tutorialAllAvvio() {
  let visto = false;
  try { visto = localStorage.getItem(CHIAVE_TUTORIAL) === '1'; } catch {}
  // non sopra la lettura di un estratto arrivato da «Condividi»
  if (visto || new URLSearchParams(location.search).has('condiviso')) return;
  tutorial(0);
}

// misura anonima (d03): solo nomi di schermate e tasti, mai cifre o testi; i conteggi restano sul telefono
try { Uso.init({ app: 'soldi', versione: VERSIONE }); } catch {}
disegna();

// File arrivato dal menu "Condividi" di Android: lo prendo dalla memoria privata del telefono, lo leggo e lo cancello.
function nessunFile() {
  conferma('<h2>Non ho ricevuto nessun file</h2><p>Riprova a condividere l\'estratto conto da Trade Republic: nessun dato è stato cambiato.</p><button class="btn pri grande" data-az="chiudi-conferma">Ok, ho capito</button>');
}
async function riceviCondivisi() {
  const q = new URLSearchParams(location.search).get('condiviso');
  if (q === null) return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (q !== '1' || !('caches' in window)) { nessunFile(); return; }
  const files = [];
  try {
    const c = await caches.open('condiviso-soldi');
    for (const k of await c.keys()) {
      const r = await c.match(k);
      const nome = decodeURIComponent(r.headers.get('X-Nome') || 'estratto');
      files.push(new File([await r.blob()], nome, { type: r.headers.get('Content-Type') || '' }));
    }
    for (const k of await c.keys()) await c.delete(k);
  } catch {}
  if (!files.length) { nessunFile(); return; }
  await importa(files);
}
riceviCondivisi();
tutorialAllAvvio();
prezziAllAvvio(); ordiniAllAvvio(); totaliPerWilly();
try { navigator.storage.persist().catch(() => {}); } catch {} // il telefono non deve togliere i dati da solo
CA.avvia({
  leggi: () => stato,
  applica: d => { stato = Object.assign(vuoto(), d); return salva(); },
  dopo: s => {
    if (s === 'ripresa') { disegna(); avviso('Ho ripreso i tuoi dati dalla copia automatica.'); }
    else if (vista() === 'dati' && !inLettura && !inSospeso) disegna();
    if ((s === 'scegli' || (s === 'serve-codice' && !stato.movimenti.length)) && vista() !== 'dati') avviso('C\'è una tua copia nell\'archivio: vai in Dati › Copia di sicurezza.');
  }
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
