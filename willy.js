// Totali per Willy, l'assistente di Otto (richiesta di Otto, 29/12/2026).
// Partono SOLO i totali di spesa per categoria e per mese, da dicembre 2026. Mai movimenti, negozi, saldi, entrate, investimenti, date o nomi.
// Il collegamento è quello che Willy ha già salvato su questo telefono: se non c'è, non parte niente.
'use strict';

const ACCESSO = 'assistente-accesso', INVIATO = 'soldi.willy-inviato', DAL = '2026-12', RIPROVA_MS = 10 * 60000;
const RX_SERVER = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,200}\/exec$/;

export function collegamento() {
  try { const a = JSON.parse(localStorage.getItem(ACCESSO)); return a && RX_SERVER.test(a.server) && typeof a.codice === 'string' && a.codice ? { server: a.server, codice: a.codice } : null; } catch { return null; }
}
// mesi = A.mesi; copre = ultimo giorno coperto dagli estratti; note = categorie dell'app (quelle create da Otto vanno in «Altro»)
export function totali(mesi, copre, note) {
  const out = {};
  for (const r of mesi.filter(r => r.mese >= DAL).slice(-13)) {
    const c = {};
    for (const [k, v] of Object.entries(r.cat)) { const n = note.includes(k) ? k : 'Altro'; c[n] = (c[n] || 0) + v; }
    for (const k in c) { c[k] = Math.round(c[k] * 100) / 100; if (!(c[k] > 0)) delete c[k]; }
    if (Object.keys(c).length) out[r.mese] = { chiuso: !!copre && r.mese <= copre.slice(0, 7), categorie: c };
  }
  return out;
}
const ultimo = () => { try { return JSON.parse(localStorage.getItem(INVIATO)) || null; } catch { return null; } };
let provato = 0, inCorso = false;
// Manda tutto solo quando qualcosa è cambiato; {} cancella quello che Willy sapeva. Errori in silenzio: si riprova più tardi.
export async function manda(mesi, prendi = (...a) => fetch(...a)) {
  const a = collegamento(), u = ultimo(), testo = JSON.stringify(mesi), vuoto = testo === '{}';
  if (!a || inCorso || (vuoto && (!u || u.testo === '{}')) || (u && u.testo === testo && u.server === a.server) || Date.now() - provato < (testo === manda.fallito ? RIPROVA_MS : 0)) return false;
  inCorso = true; provato = Date.now();
  try {
    const r = await prendi(a.server, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ codice: a.codice, azione: 'totali', mesi }), referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(25000) });
    if (!(await r.json()).ok) throw 0;
    localStorage.setItem(INVIATO, JSON.stringify({ server: a.server, testo, il: new Date().toISOString() })); manda.fallito = null; return true;
  } catch { manda.fallito = testo; return false; } finally { inCorso = false; }
}
export const quando = () => { const u = ultimo(); return u && u.testo !== '{}' ? u.il : null; };
