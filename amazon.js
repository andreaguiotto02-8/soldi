// Ordini Amazon: collega i pagamenti a quello che si è comprato (richiesta di Otto, 29/12/2026).
// Gli ordini arrivano dall'archivio PRIVATO di Otto (preparato da un programma senza IA che legge le mail di conferma) e restano sul telefono.
'use strict';

const cent = n => Math.round(n * 100);
const giorni = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const eAmazon = m => m.importo < 0 && /amazon|amzn/i.test((m.descr || '') + ' ' + (m.gemella ? m.gemella.descr : ''));

// Unisce gli ordini nuovi a quelli già sul telefono (le mail vecchie spariscono dal cestino, qui restano). true = qualcosa è cambiato.
export function unisci(stato, lista) {
  const prima = new Set((stato.ordiniAmazon || []).map(o => o.id)), nuovi = [];
  for (const o of Array.isArray(lista) ? lista : []) {
    if (!o || typeof o.id !== 'string' || prima.has(o.id) || !/^\d{4}-\d{2}-\d{2}$/.test(o.data) || !(o.totale > 0) || !Array.isArray(o.articoli)) continue;
    const articoli = o.articoli.filter(a => a && typeof a.nome === 'string').slice(0, 30).map(a => ({ nome: a.nome.slice(0, 90), n: Number(a.n) || 1, prezzo: Number(a.prezzo) || 0 }));
    if (!articoli.length) continue;
    prima.add(o.id); nuovi.push({ id: o.id.slice(0, 60), tipo: o.tipo === 'spedizione' ? 'spedizione' : 'ordine', data: o.data, ordine: String(o.ordine || '').slice(0, 20), totale: Number(o.totale), articoli });
  }
  if (!nuovi.length) return false;
  stato.ordiniAmazon = [...(stato.ordiniAmazon || []), ...nuovi].sort((a, b) => a.data < b.data ? -1 : 1).slice(-600);
  return true;
}

// Di che spesa si tratta, dal nome dei prodotti. Se non è chiaro resta «Acquisti».
const PAROLE = [
  ['Vizi', /svapo|sigarett|tabacc|filtrini|cartine|\biqos\b|accendin/i],
  ['Salute', /integrator|vitamin|cerott|termometr|medicin|collirio|magnesio|probiotic/i],
  ['Cura personale', /shampoo|deodorant|rasoi|dentifric|spazzolin|profum|crema (viso|mani|corpo)|bagnoschiuma|barba|capelli/i],
  ['Sport', /protein|creatina|manubri|palestra|fitness|tappetino yoga|bici|ciclism|calcetto|running/i],
  ['Abbigliamento', /\bscarp|sneaker|felpa|maglia|maglietta|t-?shirt|pantalon|jeans|giacc|giubb|calz(e|ini)|cintura|cappell|guanti|boxer|camicia/i],
  ['Spesa alimentare', /caff[eè]|capsule|cioccolat|biscott|\bpasta\b|snack|bevand|\bt[eè] /i],
  ['Trasporti', /olio motore|tergicristall|\bauto\b.*(caricabatter|copri|tappetin|kit)|candela auto|liquido (freni|radiatore)|adblue/i],
  ['Svago e viaggi', /gioc[oh]|sim ?racing|simulator|volante|pedal|lego|videogioc|\bps[45]\b|playstation|xbox|nintendo|\blibro\b|romanzo|manga|fumett|puzzle|carte da|valigia|trolley/i]
];
export function categoriaProdotti(articoli) {
  const peso = new Map(); let tot = 0;
  for (const a of articoli) {
    const v = (a.prezzo || 1) * (a.n || 1), t = PAROLE.find(([, rx]) => rx.test(a.nome)); tot += v;
    if (t) peso.set(t[0], (peso.get(t[0]) || 0) + v);
  }
  const p = [...peso].sort((a, b) => b[1] - a[1])[0];
  return p && p[1] >= tot * 0.6 ? p[0] : 'Acquisti';
}
export const nomeCorto = articoli => {
  const n = articoli[0].nome.split(/\s[-–|(]|,\s/)[0].trim(), s = n.length > 45 ? n.slice(0, 43).trim() + '…' : n;
  return s + (articoli.length > 1 ? ` e ${articoli.length === 2 ? 'un\'altra cosa' : 'altre ' + (articoli.length - 1) + ' cose'}` : '');
};

// Ritorna Map(idMovimento -> articoli). Il pagamento parte quando il pacco è spedito: la cifra è quella dell'ordine intero o di un pacco.
export function abbinaAmazon(movs, ordini) {
  const out = new Map(); if (!ordini || !ordini.length) return out;
  const pagati = movs.filter(eAmazon), usatiOrdini = new Set(), usatiPacchi = new Set(), coppie = [];
  for (const m of pagati) for (const o of ordini) {
    if (cent(o.totale) !== cent(-m.importo)) continue;
    const g = giorni(o.data, m.data); if (g < -1 || g > (o.tipo === 'ordine' ? 30 : 10)) continue;
    coppie.push({ m, o, d: Math.abs(g) });
  }
  coppie.sort((a, b) => a.d - b.d || (a.o.tipo === 'ordine' ? 0 : 1) - (b.o.tipo === 'ordine' ? 0 : 1) || (a.m.id < b.m.id ? -1 : 1));
  const conPacchi = new Set();
  for (const { m, o } of coppie) {
    if (out.has(m.id) || usatiPacchi.has(o.id) || usatiOrdini.has(o.ordine) || (o.tipo === 'ordine' && conPacchi.has(o.ordine))) continue;
    out.set(m.id, o.articoli);
    if (o.tipo === 'ordine') usatiOrdini.add(o.ordine);
    else { usatiPacchi.add(o.id); conPacchi.add(o.ordine); const intero = ordini.find(x => x.tipo === 'ordine' && x.ordine === o.ordine); if (intero && cent(intero.totale) === cent(o.totale)) usatiOrdini.add(o.ordine); }
  }
  // addebito di un solo prodotto dell'ordine (quando la mail del pacco manca)
  const presi = new Set();
  for (const m of pagati) if (!out.has(m.id)) for (const o of ordini) {
    if (o.tipo !== 'ordine' || usatiOrdini.has(o.ordine) || o.articoli.length < 2) continue;
    const g = giorni(o.data, m.data); if (g < -1 || g > 30) continue;
    const i = o.articoli.findIndex((a, i) => cent(a.prezzo * a.n) === cent(-m.importo) && !presi.has(o.id + i));
    if (i >= 0) { presi.add(o.id + i); out.set(m.id, [o.articoli[i]]); break; }
  }
  return out;
}
