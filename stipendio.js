// Stipendio e periodi «da stipendio a stipendio». Conta come stipendio SOLO il bonifico del datore di lavoro.
'use strict';

// Il codice è pubblico: il nome del datore di lavoro non è scritto qui, c'è solo la sua impronta.
const IMPRONTA = 3453190664, LUNGHEZZA = 11;
const SOGLIA_DIVERSO = 0.3, MINIMO = 400, MIN_GIORNI = 20;

export const soloLettere = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
export function impronta(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }

// «datore»: nome scelto a mano (usato anche dai dati finti); senza, vale l'impronta.
export function delDatore(m, datore) {
  const testo = soloLettere((m.chi || '') + ' ' + (m.descr || ''));
  const scelto = soloLettere(datore).replace(/(srl|spa|snc|sas)$/, '');
  if (scelto) return testo.includes(scelto);
  for (let i = 0; i + LUNGHEZZA <= testo.length; i++) if (impronta(testo.slice(i, i + LUNGHEZZA)) === IMPRONTA) return true;
  return false;
}

const giorno = iso => Number(iso.slice(8, 10));
const mediana = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const simile = (a, b) => Math.abs(a - b) <= b * SOGLIA_DIVERSO;
const tra = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

// l = bonifici in entrata del datore, in ordine di data. scelta(m) = 'si' | 'no' | null (risposta di Otto).
// Ritorna { stipendi, extra }.
export function dividiBonifici(l, scelta = () => null) {
  const candidati = l.filter(m => m.importo >= MINIMO);
  // importo «normale»: quello con più bonifici simili; a parità, il più alto
  let normale = 0, voti = 0;
  for (const m of candidati) {
    const n = candidati.filter(x => simile(x.importo, m.importo)).length;
    if (n > voti || (n === voti && m.importo > normale)) { normale = m.importo; voti = n; }
  }
  const stipendi = [], extra = [];
  for (const m of l) {
    const s = scelta(m);
    if (s === 'si') { stipendi.push(m); continue; }
    const ultimi = stipendi.slice(-3).map(x => x.importo);
    const rif = ultimi.length ? mediana(ultimi) : normale;
    // un aumento stabile non deve restare «strano» per sempre: vale anche l'importo normale
    const diverso = m.importo < MINIMO || !(simile(m.importo, rif) || simile(m.importo, normale));
    const troppoVicino = stipendi.length && tra(stipendi[stipendi.length - 1].data, m.data) < MIN_GIORNI;
    if (s === 'no' || diverso || troppoVicino) extra.push(m); else stipendi.push(m);
  }
  return { stipendi, extra };
}

// Giorno del mese in cui di solito arriva (a cavallo di fine mese: 30, 1, 2 -> circa 1).
export function giornoTipico(stipendi) {
  const v = stipendi.slice(-6).map(m => { const g = giorno(m.data); return g > 20 ? g - 30 : g; });
  const g = Math.round(mediana(v));
  return g < 1 ? g + 30 : g;
}
