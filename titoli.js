// Prezzi di ETF e azioni, letti dal telefono da Alpha Vantage con il codice gratuito personale del proprietario (uso privato).
// Parte solo ciò che serve: la parola cercata (quando si preme «Cerca») e la sigla del titolo scelto. Mai quote, importi o date.
// Il codice e le sigle scelte stanno fuori dai dati: non finiscono nella copia di sicurezza.
'use strict';

export const SITO = 'https://www.alphavantage.co';
export const ISCRIZIONE = SITO + '/support/#api-key';
const CHIAVE = 'soldi.chiave-prezzi';
const TITOLI = 'soldi.titoli'; // { chiavePosizione: { sigla, nome } }
const PREZZI = 'soldi.prezzi-titoli'; // { sigla: { prezzo, il, chiesto } }
const VERIFICATA = 'soldi.chiave-prezzi-ok'; // il codice ha già risposto con dei dati
const STATO = 'soldi.titoli-stato'; // { ultimo, limite, codiceNo, rete, vuoti: { sigla: giorno } } (mai importi né quote)
const PAUSA_MS = 1300; // il servizio gratuito vuole al massimo circa una richiesta al secondo
const GIORNI_VECCHIO = 5; // copre fine settimana e feste

const leggi = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch { return def; } };
const scrivi = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const chiave = () => { try { return (localStorage.getItem(CHIAVE) || '').trim(); } catch { return ''; } };
export const codiceValido = k => /^[A-Za-z0-9]{8,40}$/.test(k);
export const verificata = () => !!chiave() && leggi(VERIFICATA, '') === chiave();
export function salvaChiave(k) { try { localStorage.removeItem(VERIFICATA); localStorage.removeItem(STATO); localStorage.setItem(CHIAVE, String(k).trim()); return true; } catch { return false; } }
export const stato = () => leggi(STATO, {});
const segna = patch => scrivi(STATO, { ...stato(), ...patch });
export const scelti = () => leggi(TITOLI, {});
export function scegli(pos, sigla, nome, valuta) {
  const t = scelti();
  if (sigla) t[pos] = valuta ? { sigla, nome, valuta } : { sigla, nome }; else delete t[pos];
  return scrivi(TITOLI, t);
}
export function dimentica() { try { for (const k of [CHIAVE, TITOLI, PREZZI, VERIFICATA, STATO]) localStorage.removeItem(k); } catch {} }

// Parole da proporre nella ricerca: il nome senza le sigle tecniche che il servizio non capisce.
export const parole = nome => String(nome || '').replace(/\([^)]*\)/g, ' ').replace(/\b(UCITS|ETF|USD|EUR|Acc|Dist)\b/gi, ' ').replace(/\s+/g, ' ').trim();

// Che cosa vuol dire la risposta di Alpha Vantage quando al posto dei dati c'è un avviso.
export function leggiAvviso(j) {
  const t = String((j && (j.Information || j.Note || j['Error Message'])) || '');
  if (!t) return null;
  if (/rate limit|per day|per minute|requests per|call frequency|calls per/i.test(t)) return 'limite';
  if (/premium/i.test(t)) return 'premium';
  if (/api ?key|apikey|demo/i.test(t)) return 'codice';
  if (/thank you for using/i.test(t)) return 'limite';
  if (j['Error Message']) return 'vuoto';
  return 'altro';
}
export const TESTI = {
  limite: 'Limite giornaliero raggiunto: i prezzi riprovano domani.',
  codice: 'Codice non valido: controlla di averlo incollato tutto e senza spazi.',
  rete: 'Non riesco a collegarmi ai prezzi: controlla la connessione.',
  premium: 'Questo titolo non è nel servizio gratuito: scrivi il valore a mano.',
  altro: 'Il servizio dei prezzi ha risposto in modo strano: riprovo più tardi.'
};
async function chiedi(parametri, prendi) {
  const url = `${SITO}/query?${new URLSearchParams({ ...parametri, apikey: chiave() })}`;
  let j;
  try {
    const r = await prendi(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!r.ok) throw 0;
    j = await r.json();
  } catch { segna({ rete: true }); return { errore: TESTI.rete, tipo: 'rete' }; }
  if (!j || typeof j !== 'object') { segna({ rete: true }); return { errore: TESTI.altro, tipo: 'altro' }; }
  // limite superato o codice non accettato: il servizio risponde con un avviso al posto dei dati
  const av = leggiAvviso(j);
  if (av === 'limite') { segna({ limite: new Date().toDateString(), rete: false }); return { errore: TESTI.limite, tipo: 'limite' }; }
  if (av === 'codice') { segna({ codiceNo: true, rete: false }); return { errore: TESTI.codice, tipo: 'codice' }; }
  if (av === 'premium' || av === 'altro') { segna({ rete: false }); return { errore: TESTI[av], tipo: av }; }
  if (av !== 'vuoto') { scrivi(VERIFICATA, chiave()); segna({ codiceNo: false, limite: null, rete: false }); }
  return { j, vuoto: av === 'vuoto' };
}

// Cerca un titolo. Prima quelli in euro, gli unici che si possono usare (Soldi non converte le valute).
export async function cerca(testo, prendi = (...a) => fetch(...a)) {
  const r = await chiedi({ function: 'SYMBOL_SEARCH', keywords: testo }, prendi);
  if (r.errore) return r;
  const trovati = (r.j.bestMatches || []).map(x => ({ sigla: x['1. symbol'], nome: x['2. name'], borsa: x['4. region'], valuta: x['8. currency'] })).filter(x => x.sigla);
  return { trovati: trovati.sort((a, b) => (b.valuta === 'EUR') - (a.valuta === 'EUR')) };
}

// Una ricerca di prova (parola fissa, niente di tuo) per sapere se il codice risponde.
export const verifica = (prendi = (...a) => fetch(...a)) => chiedi({ function: 'SYMBOL_SEARCH', keywords: 'IBM' }, prendi);

export const salvati = () => leggi(PREZZI, {});

// Prezzi pronti per il portafoglio: { chiavePosizione: { prezzo, il, sigla } }
export function perPosizione() {
  const p = salvati(), out = {};
  for (const [pos, t] of Object.entries(scelti())) {
    const z = p[t.sigla];
    if (z && z.prezzo) out[pos] = { prezzo: z.prezzo, il: z.il, sigla: t.sigla };
  }
  return out;
}

export const vecchio = (il, ora = Date.now()) => ora - Date.parse(il) > GIORNI_VECCHIO * 86400000;

let inCorso = false;
// Legge al massimo una volta al giorno ogni titolo scelto. Restituisce { nuovi, errore, tipo }.
export async function aggiorna(posizioni, prendi = (...a) => fetch(...a), pausa = PAUSA_MS, oggi = new Date().toDateString()) {
  if (inCorso || !chiave()) return { nuovi: false };
  if (stato().limite === oggi) return { nuovi: false, errore: TESTI.limite, tipo: 'limite' };
  const t = scelti();
  const sigle = [...new Set(posizioni.map(p => t[p] && t[p].sigla).filter(Boolean))].filter(s => (salvati()[s] || {}).chiesto !== oggi);
  if (!sigle.length) return { nuovi: false };
  inCorso = true;
  let nuovi = false;
  try {
    for (let i = 0; i < sigle.length; i++) {
      if (i) await new Promise(r => setTimeout(r, pausa));
      const r = await chiedi({ function: 'GLOBAL_QUOTE', symbol: sigle[i] }, prendi);
      if (r.errore) return { nuovi, errore: r.errore, tipo: r.tipo };
      const q = r.j['Global Quote'] || {}, prezzo = Number(q['05. price']), giorno = q['07. latest trading day'];
      const tutti = salvati();
      const z = { ...tutti[sigle[i]], chiesto: oggi };
      // è il prezzo di chiusura di quel giorno
      if (prezzo > 0 && /^\d{4}-\d\d-\d\d$/.test(giorno)) {
        Object.assign(z, { prezzo, il: giorno + 'T18:00:00.000Z' }); nuovi = true;
        const v = { ...stato().vuoti }; delete v[sigle[i]]; segna({ ultimo: new Date().toISOString(), vuoti: v });
      } else segna({ vuoti: { ...stato().vuoti, [sigle[i]]: oggi } }); // il servizio non ha il prezzo di questo titolo
      tutti[sigle[i]] = z;
      if (!scrivi(PREZZI, tutti)) break;
    }
  } finally { inCorso = false; }
  return { nuovi };
}

// Per ogni titolo senza simbolo (premuto «Trova i simboli»): cerca il nome, e se il primo risultato in euro ha lo stesso nome lo collega da solo.
// Restituisce { collegati, daScegliere: [{ chiave, testo, trovati }], errore }. Al servizio va solo il nome del titolo cercato.
export async function trovaSimboli(titoli, prendi = (...a) => fetch(...a), pausa = PAUSA_MS) {
  const out = { collegati: 0, daScegliere: [] };
  const liberi = titoli.filter(t => !scelti()[t.chiave]);
  for (let i = 0; i < liberi.length; i++) {
    if (i) await new Promise(r => setTimeout(r, pausa));
    const testo = parole(liberi[i].nome), r = await cerca(testo, prendi);
    if (r.errore) return { ...out, errore: r.errore, tipo: r.tipo };
    const prima = testo.toLowerCase().split(' ')[0];
    const euro = r.trovati.filter(x => x.valuta === 'EUR');
    const chiaro = euro.find(x => prima && String(x.nome).toLowerCase().includes(prima));
    if (chiaro) { scegli(liberi[i].chiave, chiaro.sigla, chiaro.nome, 'EUR'); out.collegati++; }
    else out.daScegliere.push({ chiave: liberi[i].chiave, testo, trovati: r.trovati });
  }
  return out;
}

const QUANDO = iso => { const d = new Date(iso); return `${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} alle ${d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`; };
// Cosa dire a Otto sui prezzi di ETF e azioni. titoli = posizioni aperte non crypto [{ chiave, nome }].
// Restituisce { riga, livello: 'ok'|'manca'|'problema'|'niente', problemi: [{ chiave, nome, motivo, azione }] }
export function diagnosi(titoli, oggi = new Date().toDateString(), ora = new Date()) {
  if (!titoli.length) return { riga: '', livello: 'niente', problemi: [] };
  if (!chiave()) return { riga: 'Prezzo non automatico: aggiungi il codice', livello: 'manca', problemi: [] };
  const st = stato(), sc = scelti(), pz = salvati();
  const problemi = [];
  for (const t of titoli) {
    const x = sc[t.chiave];
    if (!x) { problemi.push({ chiave: t.chiave, nome: t.nome, motivo: 'Titolo non trovato: scegli il simbolo', azione: 'cerca' }); continue; }
    if (x.valuta && x.valuta !== 'EUR') { problemi.push({ chiave: t.chiave, nome: t.nome, motivo: 'Il prezzo è in ' + x.valuta + ' e non lo converto: scrivi il valore a mano', azione: 'mano' }); continue; }
    const z = pz[x.sigla] || {};
    if (!z.prezzo && st.vuoti && st.vuoti[x.sigla]) problemi.push({ chiave: t.chiave, nome: t.nome, motivo: 'Titolo non trovato: scegli il simbolo. Il servizio gratuito non copre molti ETF europei: se non c\'è, scrivi il valore a mano', azione: 'cerca' });
    else if (z.prezzo && z.il && vecchio(z.il)) problemi.push({ chiave: t.chiave, nome: t.nome, motivo: 'Prezzo fermo al ' + z.il.slice(8, 10) + '/' + z.il.slice(5, 7) + ': scrivi il valore a mano se serve', azione: 'mano' });
  }
  const ultimo = st.ultimo ? ` ultimo aggiornamento ${QUANDO(st.ultimo)}` : ' aspetto il primo aggiornamento';
  if (st.codiceNo) return { riga: TESTI.codice.replace(/:.*/, ''), livello: 'problema', problemi, dettaglio: TESTI.codice };
  if (st.limite === oggi) return { riga: 'Limite giornaliero raggiunto', livello: 'problema', problemi, dettaglio: TESTI.limite };
  if (st.rete) return { riga: 'Non riesco a collegarmi ai prezzi', livello: 'problema', problemi, dettaglio: TESTI.rete };
  if (problemi.length === titoli.length) return { riga: problemi[0].motivo.split('. ')[0], livello: 'problema', problemi };
  return { riga: `Prezzi: attivi,${ultimo}`, livello: problemi.length ? 'parziale' : 'ok', problemi };
}
