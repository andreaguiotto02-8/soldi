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
const PAUSA_MS = 1300; // il servizio gratuito vuole al massimo circa una richiesta al secondo
const GIORNI_VECCHIO = 5; // copre fine settimana e feste

const leggi = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) || def; } catch { return def; } };
const scrivi = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

export const chiave = () => { try { return localStorage.getItem(CHIAVE) || ''; } catch { return ''; } };
export const codiceValido = k => /^[A-Za-z0-9]{8,40}$/.test(k);
export const verificata = () => !!chiave() && leggi(VERIFICATA, '') === chiave();
export function salvaChiave(k) { try { localStorage.removeItem(VERIFICATA); localStorage.setItem(CHIAVE, k); return true; } catch { return false; } }
export const scelti = () => leggi(TITOLI, {});
export function scegli(pos, sigla, nome, valuta) {
  const t = scelti();
  if (sigla) t[pos] = valuta ? { sigla, nome, valuta } : { sigla, nome }; else delete t[pos];
  return scrivi(TITOLI, t);
}
export function dimentica() { try { for (const k of [CHIAVE, TITOLI, PREZZI, VERIFICATA]) localStorage.removeItem(k); } catch {} }

// Parole da proporre nella ricerca: il nome senza le sigle tecniche che il servizio non capisce.
export const parole = nome => String(nome || '').replace(/\([^)]*\)/g, ' ').replace(/\b(UCITS|ETF|USD|EUR|Acc|Dist)\b/gi, ' ').replace(/\s+/g, ' ').trim();

async function chiedi(parametri, prendi) {
  const url = `${SITO}/query?${new URLSearchParams({ ...parametri, apikey: chiave() })}`;
  let j;
  try {
    const r = await prendi(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
    if (!r.ok) throw 0;
    j = await r.json();
  } catch { return { errore: 'Non riesco a collegarmi ad Alpha Vantage. Controlla la connessione.' }; }
  // limite superato o codice non accettato: il servizio risponde con un avviso al posto dei dati
  if (j.Information || j.Note) return { errore: 'Alpha Vantage non ha risposto con i dati: di solito vuol dire che le 25 richieste gratuite di oggi sono finite (riprova domani) o che il codice non è giusto.' };
  scrivi(VERIFICATA, chiave());
  return { j };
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
// Legge al massimo una volta al giorno ogni titolo scelto. Restituisce { nuovi, errore }.
export async function aggiorna(posizioni, prendi = (...a) => fetch(...a), pausa = PAUSA_MS, oggi = new Date().toDateString()) {
  if (inCorso || !chiave()) return { nuovi: false };
  const t = scelti();
  const sigle = [...new Set(posizioni.map(p => t[p] && t[p].sigla).filter(Boolean))].filter(s => (salvati()[s] || {}).chiesto !== oggi);
  if (!sigle.length) return { nuovi: false };
  inCorso = true;
  let nuovi = false;
  try {
    for (let i = 0; i < sigle.length; i++) {
      if (i) await new Promise(r => setTimeout(r, pausa));
      const r = await chiedi({ function: 'GLOBAL_QUOTE', symbol: sigle[i] }, prendi);
      if (r.errore) return { nuovi, errore: r.errore };
      const q = r.j['Global Quote'] || {}, prezzo = Number(q['05. price']), giorno = q['07. latest trading day'];
      const tutti = salvati();
      const z = { ...tutti[sigle[i]], chiesto: oggi };
      // è il prezzo di chiusura di quel giorno
      if (prezzo > 0 && /^\d{4}-\d\d-\d\d$/.test(giorno)) { Object.assign(z, { prezzo, il: giorno + 'T18:00:00.000Z' }); nuovi = true; }
      tutti[sigle[i]] = z;
      if (!scrivi(PREZZI, tutti)) break;
    }
  } finally { inCorso = false; }
  return { nuovi };
}
