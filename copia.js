// Copia automatica di Soldi nell'archivio PRIVATO online di Otto, CHIUSA A CHIAVE (sì di Otto, 30/12/2026).
// - I dati si chiudono sul telefono prima di partire (AES-256-GCM, chiave casuale nuova): nell'archivio arriva solo testo illeggibile.
// - La chiave dei dati è chiusa due volte: con la chiave della Centrale (così il ritorno è automatico) e con un codice di
//   recupero che sta solo su questo telefono e dove Otto lo scrive (serve se la chiave della Centrale cambia).
// - Non esce mai in chiaro niente: né movimenti, né quanti sono, né il codice. Le altre chiavi (Claude, prezzi) non entrano nella copia.
// - Una copia piena non viene mai sostituita da un'app vuota: la versione di prima, se si perde tanto, resta da parte in copie/.
'use strict';

const REPO = 'https://api.github.com/repos/andreaguiotto02-8/centrale-data', FILE = '/contents/soldi/copia.json';
const META = 'soldi.copia-automatica', ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const te = new TextEncoder(), td = new TextDecoder(), S = crypto.subtle;
const b64 = u => { let s = ''; u = new Uint8Array(u); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const da64 = s => Uint8Array.from(atob(String(s).replace(/\s/g, '')), c => c.charCodeAt(0));
const caso = n => crypto.getRandomValues(new Uint8Array(n));
const impronta = async t => b64(await S.digest('SHA-256', te.encode(t)));
const errore = codice => Object.assign(new Error('archivio ' + codice), { codice });
const centrale = () => { try { return localStorage.getItem('centrale_chiave') || ''; } catch { return ''; } };
const meta = () => { try { return JSON.parse(localStorage.getItem(META)) || {}; } catch { return {}; } };
const scriviMeta = m => localStorage.setItem(META, JSON.stringify(m));
const pulito = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

// ---------- chiusura e apertura (provate a parte) ----------
async function daSegreto(segreto, sale) {
  const k = await S.importKey('raw', te.encode(segreto), 'HKDF', false, ['deriveKey']);
  return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: sale, info: te.encode('soldi copia automatica 1') }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function chiudiChiave(dk, segreto) { const sale = caso(16), iv = caso(12); return { sale: b64(sale), iv: b64(iv), k: b64(await S.encrypt({ name: 'AES-GCM', iv }, await daSegreto(segreto, sale), da64(dk))) }; }
export async function apriChiave(b, segreto) { try { return b64(await S.decrypt({ name: 'AES-GCM', iv: da64(b.iv) }, await daSegreto(segreto, da64(b.sale)), da64(b.k))); } catch { return null; } }
const passa = async (dati, T) => new Uint8Array(await new Response(new Blob([dati]).stream().pipeThrough(new T('gzip'))).arrayBuffer());
const chiaveDati = dk => S.importKey('raw', da64(dk), 'AES-GCM', false, ['encrypt', 'decrypt']);
export async function chiudi(testo, dk) { const iv = caso(12); return { iv: b64(iv), dati: b64(await S.encrypt({ name: 'AES-GCM', iv }, await chiaveDati(dk), await passa(te.encode(testo), CompressionStream))) }; }
export async function apri(c, dk) { return td.decode(await passa(await S.decrypt({ name: 'AES-GCM', iv: da64(c.iv) }, await chiaveDati(dk), da64(c.dati)), DecompressionStream)); }
const codiceNuovo = () => [...caso(24)].map(x => ALFABETO[x % 32]).join('').replace(/(.{4})(?=.)/g, '$1-');

// ---------- archivio ----------
async function chiama(percorso, opz = {}) {
  return fetch(REPO + percorso + (opz.method ? '' : '?t=' + Date.now()), { method: opz.method || 'GET', body: opz.body, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(45000),
    headers: Object.assign({ Authorization: 'Bearer ' + centrale(), Accept: opz.testo ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }, opz.body ? { 'Content-Type': 'application/json' } : {}) });
}
async function leggiArchivio() { // { testo, sha } oppure null se la copia non c'è ancora
  const l = await chiama('/contents/soldi');
  if (l.status === 404) { const r = await chiama(''); if (!r.ok) throw errore(r.status); return null; }
  if (!l.ok) throw errore(l.status);
  const f = (await l.json()).find(x => x.name === 'copia.json'); if (!f) return null;
  const r = await chiama(FILE, { testo: true }); if (!r.ok) throw errore(r.status);
  return { sha: f.sha, testo: await r.text() };
}
async function manda(percorso, testo, sha, message) {
  const r = await chiama(percorso, { method: 'PUT', body: JSON.stringify(Object.assign({ message, content: b64(te.encode(testo)) }, sha ? { sha } : {})) });
  if (!r.ok) throw errore(r.status);
}
const daParte = async (testo, rev) => { try { await manda('/contents/soldi/copie/' + String(rev).replace(/[^\w-]/g, '') + '.json', testo, '', 'Soldi: copia di prima, chiusa a chiave'); } catch (e) { if (e.codice !== 422) throw e; } };

// ---------- giro ----------
let app = null, inCorso = null, timer = 0, stato = '', attesa = null; // attesa = copia dell'archivio che aspetta una scelta o il codice
const vuota = d => !d.movimenti.length && !d.file.length;

async function giro(scelta) {
  if (!centrale()) return 'nochiave';
  const m = meta(), qui = app.leggi(), f = await leggiArchivio(); attesa = null;
  let r = null;
  if (f) { try { r = JSON.parse(f.testo); } catch {} if (!r || r.app !== 'soldi' || !r.dati || !r.chiavi) return 'illeggibile'; }
  const mia = !r || (m.dk && (r.rev === m.rev || r.rev === m.prossima));
  if (!mia) { // copia scritta da un altro telefono, o da questo prima che la memoria venisse svuotata
    let dk = await apriChiave(r.chiavi.centrale, centrale());
    if (!dk && scelta && scelta.codice) dk = await apriChiave(r.chiavi.codice, pulito(scelta.codice));
    if (!dk && m.dk) { try { await apri(r, m.dk); dk = m.dk; } catch {} }
    if (!dk && !(scelta && scelta.nuova)) { attesa = { tipo: 'codice' }; return scelta && scelta.codice ? 'codice-sbagliato' : 'serve-codice'; }
    if (scelta && scelta.nuova) await daParte(f.testo, r.rev); // la copia di prima resta, chiusa, in copie/
    else {
      let d; try { d = JSON.parse(await apri(r, dk)); } catch { return 'illeggibile'; }
      if (!d || !d.stato || !Array.isArray(d.stato.movimenti)) return 'illeggibile';
      const codice = d.codice || codiceNuovo(), piena = !vuota(qui) && !qui.demo && !(scelta && scelta.riprendi);
      if (piena && !vuota(d.stato)) { attesa = { tipo: 'scegli', il: r.il, n: d.stato.movimenti.length }; return 'scegli'; }
      if (piena) Object.assign(m, { dk, codice, buste: null }); // là è vuota, qui no: si manda quella di qui
      else {
      if (!app.applica(d.stato)) return 'memoria';
      scriviMeta({ dk, codice, rev: r.rev, il: r.il, impronta: await impronta(JSON.stringify(app.leggi())), buste: r.chiavi, per: await impronta(centrale()), n: d.stato.movimenti.length, visto: true });
      return 'ripresa';
      }
    }
  }
  if (qui.demo) return 'demo'; // dati finti: non si copiano
  if (!r && vuota(qui)) return 'vuota';
  if (!m.dk || (scelta && scelta.nuova)) { m.dk = b64(caso(32)); m.codice = codiceNuovo(); m.buste = null; m.visto = false; }
  const per = await impronta(centrale()), testo = JSON.stringify(qui), imp = await impronta(testo);
  if (r && mia && imp === m.impronta && per === m.per) { m.rev = r.rev; m.il = m.il || r.il; scriviMeta(m); return 'ok'; }
  if (!m.buste || m.per !== per) { m.buste = { centrale: await chiudiChiave(m.dk, centrale()), codice: (m.buste && m.buste.codice) || await chiudiChiave(m.dk, pulito(m.codice)) }; m.per = per; }
  if (r && mia && qui.movimenti.length < (m.n || 0) * 0.7) await daParte(f.testo, r.rev); // sono spariti tanti movimenti: quella di prima si conserva
  const il = new Date().toISOString(); m.prossima = il.replace(/\D/g, '') + '-' + b64(caso(6)).replace(/\W/g, ''); scriviMeta(m); // segnata prima: se la risposta si perde per strada, la riconosco
  await manda(FILE, JSON.stringify({ app: 'soldi', v: 1, il, rev: m.prossima, chiavi: m.buste, ...await chiudi(JSON.stringify({ stato: qui, codice: m.codice }), m.dk) }), f && f.sha, 'Soldi: copia automatica, chiusa a chiave');
  scriviMeta(Object.assign(m, { rev: m.prossima, il, impronta: imp, n: qui.movimenti.length }));
  return 'ok';
}
export function sincronizza(scelta) {
  if (inCorso) return inCorso.then(() => scelta ? sincronizza(scelta) : stato);
  clearTimeout(timer); timer = 0;
  inCorso = (async () => {
    let s = 'rete';
    for (let i = 0; i < 3; i++) {
      try { s = await giro(scelta); break; }
      catch (e) { if ((e.codice === 409 || e.codice === 422) && i < 2) { await new Promise(ok => setTimeout(ok, 1200 * (i + 1))); continue; } s = e.codice === 401 ? 'chiavescaduta' : e.codice === 403 || e.codice === 404 ? 'noaccesso' : e.name === 'QuotaExceededError' ? 'memoria' : 'rete'; break; }
    }
    stato = s; inCorso = null; try { app.dopo(s); } catch {} return s;
  })();
  return inCorso;
}
export function presto() { if (app && !timer) timer = setTimeout(() => { timer = 0; sincronizza(); }, 20000); }
export function avvia(a) {
  app = a; if (!S || typeof CompressionStream === 'undefined') { stato = 'nonsipuo'; return; }
  addEventListener('online', () => { if (stato === 'rete') sincronizza(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden ? timer : /^(rete|nochiave|noaccesso|chiavescaduta)$/.test(stato)) sincronizza(); });
  sincronizza();
}
export const info = () => { const m = meta(); return { stato, attesa, il: m.il || '', codice: m.codice || '', visto: !!m.visto }; };
export const codiceVisto = () => { const m = meta(); if (m.dk) { m.visto = true; scriviMeta(m); } };
