// Budget per periodo (da stipendio a stipendio, altrimenti mese di calendario). Solo calcoli: tutto sul telefono.
// Soldi propone, decide Otto.
'use strict';
import * as M from './motore.js';

export const RIGA_BUDGET = 'Soldi propone, decidi tu. Non è consulenza finanziaria.';

// tipo: 'fissa' (bollette, abbonamenti), 'spesa' (di tutti i giorni), 'scelta' (soldi messi da parte: decide solo Otto)
const BASE = [
  { id: 'fisse', nome: 'Casa e spese fisse', tipo: 'fissa', cats: ['Casa e bollette', 'Tasse e commissioni'], serve: true },
  { id: 'abbonamenti', nome: 'Abbonamenti', tipo: 'fissa', cats: ['Abbonamenti e app'], serve: true },
  { id: 'carburante', nome: 'Carburante', tipo: 'spesa', cats: ['Carburante'], serve: true },
  { id: 'spesa', nome: 'Spesa (supermercato)', tipo: 'spesa', cats: ['Spesa alimentare'], serve: true },
  { id: 'fuori', nome: 'Cibo fuori (ristoranti, bar, delivery)', tipo: 'spesa', cats: ['Ristoranti e bar'] },
  { id: 'shopping', nome: 'Shopping e cose da comprare', tipo: 'spesa', cats: ['Acquisti', 'Abbigliamento'] },
  { id: 'vizi', nome: 'Vizi (sigarette, svapo, tabacchi)', tipo: 'spesa', cats: ['Vizi', 'Tabacchi', 'Sigarette'] },
  { id: 'sport', nome: 'Sport', tipo: 'spesa', cats: ['Sport'] },
  { id: 'contanti', nome: 'Contanti', tipo: 'spesa', cats: ['Contanti'] },
  { id: 'altro', nome: 'Altro', tipo: 'spesa', cats: ['Altro'] },
  { id: 'grosse', nome: 'Da parte per le spese grosse', tipo: 'scelta', cats: [] },
  { id: 'investimenti', nome: 'Investimenti (piano di accumulo)', tipo: 'scelta', cats: [] },
  { id: 'revolut', nome: 'Conto risparmio Revolut', tipo: 'scelta', cats: [] }
];
export const MODI = [
  { id: 'stipendio', nome: 'Sul tuo stipendio', testo: 'Parto da quanto spendi di solito e ci sto dentro: prima metto da parte il risparmio del mese, poi le spese fisse, poi il resto. Se non basta, scendono per prime le voci meno necessarie.' },
  { id: 'ora', nome: 'Come spendo ora', testo: 'Ogni budget è la tua media.' },
  { id: 'meno', nome: 'Un po\' meno', testo: 'Spese fisse e abbonamenti restano uguali, le altre voci scendono del 10%.' },
  { id: 'piano', nome: 'Piano risparmio', testo: 'Esempio ispirato al metodo 50/30/20 (non è una regola): casa, abbonamenti, supermercato e carburante restano alla media, il resto delle spese insieme sta entro il 30% dello stipendio.' }
];

const RX_TABACCHI = /tabac|sigar|svapo|\bvape|vaping|\biqos\b|terea|\bsmoke/i;
const RX_CARBURANTE = /(^|[^a-z])(eni(?![a-z])|enilive|q8|ip(?![a-z])|tamoil|esso(?![a-z])|shell|agip|api(?![a-z])|carburant|benzin|distributore|keropetrol|repsol|conad self|self ?service)/i;

export const dati = stato => stato.budget || (stato.budget = {});
export function voci(stato) {
  const b = stato.budget || {}, tolte = new Set(b.tolte || []), nomi = b.nomi || {};
  const base = BASE.filter(v => v.id === 'altro' || !tolte.has(v.id)).map(v => ({ ...v, nome: nomi[v.id] || v.nome }));
  const mie = (b.mie || []).map(v => ({ id: v.id, nome: v.nome, tipo: 'spesa', cats: [], mia: true }));
  const i = base.findIndex(v => v.id === 'altro');
  base.splice(i, 0, ...mie);
  return base;
}
export const tolte = stato => BASE.filter(v => ((stato.budget || {}).tolte || []).includes(v.id));

// In quale voce di budget va un movimento (null = non è una spesa né un accantonamento).
export function voceDi(m, elenco, chiaviFisse = new Set()) {
  if (m.rada) return null; // pagata con i soldi messi da parte: vedi «Spese grosse»
  const c = e => e && elenco.some(v => v.id === e) ? e : 'altro';
  if (/revolut/i.test((m.descr || '') + ' ' + (m.chi || '')) && m.gruppo !== 'investimento') {
    return elenco.some(v => v.id === 'revolut') && (m.gruppo === 'spesa' || m.gruppo === 'trasferimento' || m.gruppo === 'entrata') ? 'revolut' : null;
  }
  if (m.gruppo === 'investimento') return m.nascosto ? null : m.importo < 0 && elenco.some(v => v.id === 'investimenti') ? 'investimenti' : null;
  if (m.gruppo === 'prelievo') return c('contanti');
  if (m.gruppo !== 'spesa') return null;
  const cat = String(m.cat || '').toLowerCase();
  const mia = elenco.find(v => v.nome.toLowerCase() === cat);
  if (mia) return mia.id;
  if ((m.mcc === '5993' || RX_TABACCHI.test(m.descr)) && [M.DA_CONTROLLARE, 'Acquisti', 'Altro'].includes(m.cat)) return c('vizi');
  if (m.cat === 'Trasporti' && (m.mcc === '5541' || m.mcc === '5542' || RX_CARBURANTE.test(m.descr))) return c('carburante');
  const perCat = BASE.find(v => v.cats.some(x => x.toLowerCase() === cat));
  if (perCat) return c(perCat.id);
  // le altre spese che si ripetono ogni mese (affitto con bonifico, rate…) sono spese fisse
  if (chiaviFisse.has(M.chiaveSerie(m.descr))) return c('fisse');
  return 'altro';
}

export function speso(movs, elenco, chiaviFisse, da, a) {
  const out = Object.fromEntries(elenco.map(v => [v.id, 0]));
  for (const m of movs) {
    if (m.data < da || m.data > a) continue;
    // il bonus investito (saveback) non è un soldo messo da Otto
    if (m.gruppo === 'bonus' && 'investimenti' in out) { out.investimenti -= m.importo; continue; }
    const id = voceDi(m, elenco, chiaviFisse);
    if (id) out[id] -= m.importo; // positivo = speso o messo da parte
  }
  for (const k in out) out[k] = Math.max(0, Math.round(out[k] * 100) / 100);
  return out;
}

// Lo stipendio arriva di solito nei primi giorni del mese e paga quel mese: il budget va dal 1° all'ultimo giorno (Otto, 29/12/2026).
// Se arriva a fine mese paga il mese dopo. Se arriva a metà mese, il periodo va da stipendio a stipendio.
export const aMesi = A => !A.stip || A.stip.giorno <= 10 || A.stip.giorno > 20;
const meseDelloStipendio = s => Number(s.data.slice(8, 10)) > 20 ? M.mese(M.piuMesi(M.mese(s.data) + '-01', 1, 1)) : M.mese(s.data);

// Periodi chiusi usati per le medie.
export function periodiChiusi(A) {
  const out = [];
  if (!A.inizioDati) return out;
  const stip = (A.stip && A.stip.lista) || [];
  if (aMesi(A)) {
    for (let k = M.mese(A.inizioDati); k < M.mese(A.oggi); k = M.mese(M.piuMesi(k + '-01', 1, 1))) {
      const da = k + '-01', a = M.fineMese(k);
      if (A.inizioDati > M.piuGiorni(da, 6) || (A.copre ? a > A.copre : A.fineDati < M.piuGiorni(a, -3))) continue; // solo mesi interi
      const s = stip.filter(x => meseDelloStipendio(x) === k).pop();
      out.push({ da, a, nome: M.nomeMese(k), stipendio: s ? s.importo : null });
    }
    return out.slice(-12);
  }
  for (let i = 0; i + 1 < stip.length; i++) {
    const da = stip[i].data, a = M.piuGiorni(stip[i + 1].data, -1);
    // se tra due stipendi ne manca uno, il tratto è troppo lungo per fare media
    if (M.giorniTra(da, a) > 45 || A.inizioDati > M.piuGiorni(da, 3)) continue;
    out.push({ da, a, nome: `${M.dataBreve(da)} – ${M.dataBreve(a)}`, stipendio: stip[i].importo });
  }
  return out.slice(-12);
}

export function medie(A, elenco) {
  const chiavi = new Set(A.fisse.map(f => f.chiave));
  const periodi = periodiChiusi(A).map(p => ({ ...p, voci: speso(A.movs, elenco, chiavi, p.da, p.a) }));
  const per = {};
  for (const v of elenco) {
    const l = periodi.map(p => ({ val: p.voci[v.id], nome: p.nome }));
    const ord = [...l].sort((x, y) => x.val - y.val);
    per[v.id] = l.length ? { media: l.reduce((s, x) => s + x.val, 0) / l.length, basso: ord[0], alto: ord[ord.length - 1] } : { media: 0, basso: null, alto: null };
  }
  // senza un periodo intero: si usa quello che c'è, dichiarandolo
  let parziale = false;
  if (!periodi.length && A.inizioDati) {
    parziale = true;
    const giorni = Math.max(30, M.giorniTra(A.inizioDati, A.fineDati) + 1);
    const tot = speso(A.movs, elenco, chiavi, A.inizioDati, A.fineDati);
    for (const v of elenco) per[v.id].media = tot[v.id] * 30 / giorni;
  }
  return { periodi, per, parziale };
}

const su5 = n => n > 0.5 ? Math.ceil((n - 0.5) / 5) * 5 : 0;

// Proposta per ogni voce di spesa (le spese grosse: un pezzetto al mese). Investimenti e Revolut non vengono mai proposti: partono da zero.
export function proposta(modo, elenco, per, A, stipendio) {
  const out = {};
  const base = v => {
    let m = per[v.id].media;
    // si parte dalle spese fisse in corso: il budget non può stare sotto quello che si ripete ogni mese
    if (v.tipo === 'fissa') {
      const chiavi = new Set(A.fisse.map(f => f.chiave));
      const ricorrenti = A.fisse.filter(f => f.mesiPasso === 1 && voceDi({ gruppo: 'spesa', cat: f.cat, descr: f.nome }, elenco, chiavi) === v.id).reduce((s, f) => s + f.importo / f.mesiPasso, 0);
      m = Math.max(m, ricorrenti);
    }
    return m;
  };
  const libere = elenco.filter(v => v.tipo === 'spesa' && !v.serve);
  const totLibere = libere.reduce((s, v) => s + base(v), 0);
  const fattore = stipendio && totLibere > 0 ? Math.min(1, stipendio * 0.3 / totLibere) : 0.8;
  if (modo === 'stipendio' && stipendio) {
    // risparmio e spese fisse prima; quello che resta si divide secondo le abitudini, tagliando prima il non necessario (mai sotto metà)
    const b = Object.fromEntries(elenco.filter(v => v.tipo !== 'scelta').map(v => [v.id, su5(base(v))]));
    const tot = f => elenco.filter(v => v.tipo !== 'scelta' && f(v)).reduce((s, v) => s + b[v.id], 0);
    const taglia = (f, minimo) => {
      const troppo = tot(() => true) - Math.max(0, stipendio - (A.risparmioMese || 0) - A.grosse.quota), t = tot(f);
      if (troppo <= 0 || t <= 0) return;
      const q = Math.max(minimo, 1 - troppo / t);
      for (const v of elenco) if (v.tipo !== 'scelta' && f(v)) b[v.id] = Math.floor(b[v.id] * q / 5) * 5;
    };
    taglia(v => v.tipo === 'spesa' && !v.serve, 0.5);
    taglia(v => v.tipo === 'spesa' && v.serve, 0.7);
    taglia(v => v.tipo === 'spesa' && !v.serve, 0);
    for (const v of elenco) out[v.id] = v.tipo !== 'scelta' ? b[v.id] : v.id === 'grosse' ? A.grosse.quota : 0;
    return out;
  }
  for (const v of elenco) {
    if (v.tipo === 'scelta') { out[v.id] = v.id === 'grosse' ? A.grosse.quota : 0; continue; }
    let m = base(v);
    if (modo === 'meno' && v.tipo !== 'fissa') m *= 0.9;
    if (modo === 'piano' && v.tipo === 'spesa' && !v.serve) m = Math.floor(m * fattore / 5) * 5;
    out[v.id] = su5(m);
  }
  return out;
}

// Tutto quello che serve alla schermata.
export function calcola(A, stato) {
  const b = stato.budget || {};
  const modo = MODI.some(m => m.id === b.modo) ? b.modo : 'stipendio';
  const elenco = voci(stato);
  const { periodi, per, parziale } = medie(A, elenco);
  const chiavi = new Set(A.fisse.map(f => f.chiave));

  // periodo in corso e stipendio che lo finanzia
  const mesi = aMesi(A), k = M.mese(A.oggi);
  const da = mesi ? k + '-01' : A.inizioCiclo, fine = mesi ? M.piuMesi(k + '-01', 1, 1) : A.fineCiclo; // fine = primo giorno del periodo dopo
  const lista = (A.stip && A.stip.lista) || [];
  const apertura = (mesi ? lista.filter(m => meseDelloStipendio(m) === k).pop() : lista.find(m => m.data === da)) || null;
  const stipendio = apertura ? apertura.importo : A.stip ? A.stip.importo : null;
  const stimato = !apertura;

  const prop = proposta(modo, elenco, per, A, stipendio);
  const importi = b.importi || {};
  const speseOra = speso(A.movs, elenco, chiavi, da, M.piuGiorni(fine, -1));
  const righe = elenco.map(v => {
    const scelto = importi[v.id] != null;
    const budget = scelto ? importi[v.id] : prop[v.id];
    const s = speseOra[v.id];
    const quota = budget > 0 ? s / budget : s > 0 ? 2 : 0;
    const livello = v.tipo === 'scelta' || s <= 0 ? '' : quota >= 1 ? 'pieno' : quota >= 0.8 ? 'quasi' : '';
    return { ...v, budget, scelto, proposta: prop[v.id], speso: s, quota, livello, ...per[v.id] };
  });
  const totale = righe.reduce((s, r) => s + r.budget, 0);
  const totSpese = righe.filter(r => r.tipo !== 'scelta').reduce((s, r) => s + r.budget, 0);

  // spese di tutti i giorni: quanto oggi e settimana per settimana
  const giornaliere = righe.filter(r => r.tipo === 'spesa');
  const budgetG = giornaliere.reduce((s, r) => s + r.budget, 0);
  const ids = new Set(giornaliere.map(r => r.id));
  const diTuttiIGiorni = A.movs.filter(m => m.data >= da && m.data < fine && ids.has(voceDi(m, elenco, chiavi)));
  const somma = l => Math.round(l.reduce((s, m) => s - m.importo, 0) * 100) / 100;
  const spesoG = Math.max(0, somma(diTuttiIGiorni));
  const lungo = Math.max(1, M.giorniTra(da, fine));
  const rimasti = Math.max(1, M.giorniTra(A.oggi, fine));
  const spesoOggi = Math.max(0, somma(diTuttiIGiorni.filter(m => m.data === A.oggi)));
  // quota di oggi: quello che restava stamattina diviso i giorni, meno quello già speso oggi
  const oggiResta = Math.max(0, Math.max(0, budgetG - (spesoG - spesoOggi)) / rimasti - spesoOggi);
  const settimane = [];
  for (let d = da, n = 1; d < fine; n++) {
    let dopo = M.piuGiorni(d, 7);
    // un avanzo di pochi giorni si unisce all'ultima settimana
    if (dopo > fine || M.giorniTra(dopo, fine) < 4) dopo = fine;
    const giorni = M.giorniTra(d, dopo);
    settimane.push({ n, da: d, a: M.piuGiorni(dopo, -1), budget: budgetG * giorni / lungo, speso: Math.max(0, somma(diTuttiIGiorni.filter(m => m.data >= d && m.data < dopo))), adesso: A.oggi >= d && A.oggi < dopo });
    d = dopo;
  }

  // riepilogo dell'ultimo periodo chiuso, in 3 righe
  let riepilogo = null;
  const u = periodi[periodi.length - 1];
  if (u) {
    const spese = righe.filter(r => r.tipo !== 'scelta');
    const tot = spese.reduce((s, r) => s + u.voci[r.id], 0);
    const oltre = spese.filter(r => u.voci[r.id] > r.budget + 0.5).sort((x, y) => (u.voci[y.id] - y.budget) - (u.voci[x.id] - x.budget)).slice(0, 3);
    const messi = righe.filter(r => r.tipo === 'scelta').reduce((s, r) => s + u.voci[r.id], 0);
    riepilogo = {
      nome: u.nome,
      righe: [
        `Hai speso ${M.euro(tot)}; i budget di spesa di adesso fanno ${M.euro(totSpese)}.`,
        oltre.length ? `Sopra il budget: ${oltre.map(r => `${r.nome} (+${M.euro(u.voci[r.id] - r.budget, true)})`).join(', ')}.` : 'Nessuna voce sopra il budget.',
        `Messi in investimenti e Revolut: ${M.euro(messi)}.${u.stipendio ? ` Stipendio del periodo: ${M.euro(u.stipendio)}.` : ''}`
      ]
    };
  }

  return { modo, mesi, righe, periodi, parziale, da, fine, stipendio, stimato, totale, totSpese, resta: stipendio == null ? null : Math.round((stipendio - totale) * 100) / 100,
    budgetG, spesoG, oggiResta, rimasti, settimane, riepilogo };
}
