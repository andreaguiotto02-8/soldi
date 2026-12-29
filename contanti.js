// Contanti (regola di Otto, 29/12/2026): il prelievo va nel «portafoglio», non tra le spese.
// Durante il mese si segnano solo le spese che contano; a fine mese UNA domanda: «quanto ti è rimasto?».
// Quello che manca finisce in «Contanti non segnati», così il totale del mese torna sempre. Tutto sul telefono.
'use strict';

const cent = n => Math.round(n * 100);
const ultimoGiorno = k => { const [a, m] = k.split('-').map(Number); return k + '-' + String(new Date(a, m, 0).getDate()).padStart(2, '0'); };
export const CONTANTI_DAL = '2026-12';
export const VOCI = [['Vizi', 'Tabacco'], ['Ristoranti e bar', 'Bar e cibo'], ['Spesa alimentare', 'Supermercato'], ['Carburante', 'Carburante'], ['Svago e viaggi', 'Svago'], ['Altro', 'Altro']];

// Per ogni mese finito: quanto c'era, prelevato, segnato, rimasto e quanto non è stato segnato.
// movs = movimenti già classificati; copre = ultimo giorno coperto dagli estratti; conte = { 'AAAA-MM': euro rimasti }.
export function mesiContanti(movs, conte = {}, copre = null) {
  const g = new Map(), di = k => { if (!g.has(k)) g.set(k, { mese: k, prelevati: 0, segnati: 0 }); return g.get(k); };
  for (const m of movs) {
    const k = m.data.slice(0, 7); if (k < CONTANTI_DAL) continue;
    if (m.gruppo === 'prelievo') di(k).prelevati -= cent(m.importo);
    else if (m.contanti && !m.resto) di(k).segnati -= cent(m.importo);
  }
  for (const k in conte) if (k >= CONTANTI_DAL) di(k);
  const out = []; if (!g.size || !copre) return out;
  let c = 0;
  for (let k = CONTANTI_DAL; ultimoGiorno(k) <= copre; ) {
    const r = g.get(k) || { mese: k, prelevati: 0, segnati: 0 }, detto = conte[k] != null, attivo = r.prelevati || r.segnati || c > 0 || detto;
    if (attivo) {
      const x = { mese: k, inizio: c / 100, prelevati: r.prelevati / 100, segnati: r.segnati / 100, detto, resto: detto ? conte[k] : null, mancano: 0, inPiu: 0, atteso: Math.max(0, c + r.prelevati - r.segnati) / 100 };
      if (detto) { const d = c + r.prelevati - r.segnati - cent(conte[k]); x.mancano = Math.max(0, d) / 100; x.inPiu = Math.max(0, -d) / 100; }
      out.push(x);
      if (!detto) break; // si risponde in ordine: il mese dopo parte da quello che è rimasto
      c = cent(conte[k]);
    } else c = 0;
    const [a, m] = k.split('-').map(Number); k = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  }
  return out;
}
// Le righe «Contanti non segnati»: una per mese, sull'ultimo giorno. Si rifanno da zero a ogni calcolo.
export const righeResto = mesi => mesi.filter(x => x.mancano > 0).map(x => ({
  id: 'resto-' + x.mese, data: ultimoGiorno(x.mese), importo: -x.mancano, descr: 'Contanti non segnati', tipo: 'contanti', saldo: null, fonte: 'manuale', contanti: true, resto: true, catManuale: 'Contanti',
  gruppo: 'spesa', cat: 'Contanti', perche: 'soldi prelevati che non sono più nel portafoglio', incerto: false, isin: null, il: 0, ord: 1e9 }));
// Le ultime spese in contanti diverse, da ripetere con un tocco.
export function ripetibili(movs, n = 3) {
  const visti = new Set(), out = [];
  for (const m of movs.filter(m => m.contanti && !m.resto).sort((a, b) => b.il - a.il)) {
    const k = m.descr + '|' + cent(m.importo); if (visti.has(k)) continue;
    visti.add(k); out.push(m); if (out.length === n) break;
  }
  return out;
}
