// Fisse e abbonamenti (v1.18.0): trova i pagamenti che tornano a cadenza regolare in TUTTO l'estratto.
// Solo fatti letti dai movimenti già sul telefono: niente rete, niente consigli, niente domande a Otto.
'use strict';
import * as M from './motore.js';

const mediana = v => { if (!v.length) return 0; const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const somma = v => v.reduce((a, b) => a + b, 0);

// cadenze riconosciute: intervallo tipico in giorni, quante volte l'anno, quante occorrenze servono per essere sicuri
const CADENZE = [
  { id: 'sett', nome: 'ogni settimana', da: 6, a: 8, anno: 52, giorni: 7, min: 5 },
  { id: '2sett', nome: 'ogni 2 settimane', da: 13, a: 15, anno: 26, giorni: 14, min: 4 },
  { id: 'mese', nome: 'ogni mese', da: 26, a: 35, anno: 12, mesi: 1, min: 3 },
  { id: '2mesi', nome: 'ogni 2 mesi', da: 55, a: 66, anno: 6, mesi: 2, min: 3 },
  { id: '3mesi', nome: 'ogni 3 mesi', da: 84, a: 100, anno: 4, mesi: 3, min: 3 },
  { id: '6mesi', nome: 'ogni 6 mesi', da: 170, a: 195, anno: 2, mesi: 6, min: 2 },
  { id: 'anno', nome: 'ogni anno', da: 350, a: 380, anno: 1, mesi: 12, min: 2 }
];

const QUOTIDIANE = new Set(['Spesa alimentare', 'Ristoranti e bar', 'Trasporti', 'Salute', 'Acquisti', 'Abbigliamento', 'Cura personale']);

// prossimo addebito stimato: il primo giorno della serie che non è prima di "da"
export function prossimoDopo(f, da) {
  let d = f.ultimo, giri = 0;
  const passo = () => f.giorni ? M.piuGiorni(d, f.giorni) : M.piuMesi(d, f.mesi, f.giorno);
  while (d < da && giri++ < 600) d = passo();
  if (d === f.ultimo) d = passo();
  return d;
}

// Restituisce { voci: [...] } con, per ogni voce: certa (true/false), fermo, aumento, ecc.
export function trovaRicorrenti(movs, fineDati) {
  const gruppi = new Map();
  for (const m of movs) {
    if (m.gruppo !== 'spesa' || m.fonte === 'manuale' || m.cat === 'Contanti') continue;
    const k = M.chiaveEsercente(m.descr); if (!k || k === '?') continue;
    if (!gruppi.has(k)) gruppi.set(k, []); gruppi.get(k).push(m);
  }
  const voci = [];
  for (const [k, l0] of gruppi) {
    if (l0.length < 2) continue;
    const lista = [...l0].sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
    // due addebiti nello stesso giorno contano come uno (somma): evita falsi intervalli di 0 giorni
    const giorni = [];
    for (const m of lista) { const u = giorni[giorni.length - 1]; if (u && u.data === m.data) u.importo += -m.importo; else giorni.push({ data: m.data, importo: -m.importo, m }); }
    if (giorni.length < 2) continue;
    const iv = []; for (let i = 1; i < giorni.length; i++) iv.push(M.giorniTra(giorni[i - 1].data, giorni[i].data));
    const med = mediana(iv);
    const cad = CADENZE.find(c => med >= c.da && med <= c.a);
    if (!cad) continue;
    // regolarità: quanti intervalli stanno vicini al tipico (±25%, almeno ±4 giorni)
    const vicini = iv.filter(x => Math.abs(x - med) <= Math.max(4, med * 0.25)).length;
    if (vicini / iv.length < 0.7) continue;
    // importo: confronto con gli ultimi 6
    const ult6 = giorni.slice(-6), imp6 = ult6.map(x => x.importo), med6 = mediana(imp6);
    const scarto = Math.max(...imp6.map(x => Math.abs(x - med6))) / (med6 || 1);
    const tolleranza = cad.anno >= 26 ? 0.1 : 0.2; // settimanale: solo importi quasi uguali, altrimenti è spesa casuale
    // spesa di tutti i giorni (supermercato, bar, benzina, farmacia...): è fissa solo se l'importo è identico ogni volta (es. abbonamento bus)
    if (QUOTIDIANE.has(giorni[giorni.length - 1].m.cat) && !(scarto <= 0.01 && giorni.length >= cad.min)) continue;
    let certa = giorni.length >= cad.min && scarto <= tolleranza;
    const comune = ult6.length >= 3 && scarto <= 0.6 && giorni.length >= Math.max(cad.min, 4);
    if (!certa && !(comune && cad.anno < 26)) continue; // importi troppo diversi: acquisti casuali
    if (!certa && giorni.length < cad.min && !(giorni.length >= 3)) continue;
    const ult = giorni[giorni.length - 1];
    const giorno = Math.round(mediana(ult6.map(x => M.dataDi(x.data).getDate())));
    const importo = ult.importo;
    // ultimo cambio di prezzo
    let prima = importo, dataCambio = null;
    for (let i = giorni.length - 2; i >= 0; i--) if (Math.abs(giorni[i].importo - importo) > 0.009) { prima = giorni[i].importo; dataCambio = giorni[i + 1].data; break; }
    const recente = dataCambio && fineDati && M.giorniTra(dataCambio, fineDati) <= 366;
    const aumento = recente && importo > prima * 1.03 + 0.009 ? importo - prima : 0;
    // fermo: nessun addebito da molto più del solito
    const sosta = fineDati ? M.giorniTra(ult.data, fineDati) : 0;
    const fermo = !!fineDati && sosta > Math.max(med * 1.6, med + 30);
    const base = { id: k, chiave: k, nome: M.nomeBello(ult.m.descr), cat: ult.m.cat, importo, cadenza: cad.id, freq: cad.nome, perAnno: cad.anno, giorni: cad.giorni || 0, mesi: cad.mesi || 0, giorno, ultimo: ult.data, dal: giorni[0].data, volte: giorni.length, certa, fermo, sosta, aumento, prima, dataCambio, nelMese: importo * cad.anno / 12 };
    base.prossimo = fermo ? null : prossimoDopo(base, ult.data);
    voci.push(base);
  }
  return voci.sort((a, b) => b.nelMese - a.nelMese);
}

// Calcola tutto quello che serve alla schermata e agli avvisi.
export function riepilogo(A, stato, oggi) {
  const nascoste = new Set(Object.keys(stato.fisseNascoste || {}));
  const tutte = trovaRicorrenti(A.tutti, A.fineDati).map(f => ({ ...f, nascosta: nascoste.has(f.id) }));
  // il prossimo addebito stimato non può essere nel passato: se i dati sono vecchi si va avanti nella serie
  for (const f of tutte) if (f.prossimo && f.prossimo < oggi) f.prossimo = prossimoDopo(f, oggi);
  const attive = tutte.filter(f => !f.nascosta);
  const sicure = attive.filter(f => f.certa && !f.fermo);
  const mensili = sicure.filter(f => f.cadenza === 'mese');
  const altre = sicure.filter(f => f.cadenza !== 'mese');
  const forse = attive.filter(f => !f.certa && !f.fermo);
  const ferme = attive.filter(f => f.fermo);
  const totaleMese = somma(sicure.map(f => f.nelMese));
  const stip = A.stip && A.stip.lista && A.stip.lista.length ? somma(A.stip.lista.map(x => x.importo)) / A.stip.lista.length : (A.stip && A.stip.importo) || null;
  return { tutte, mensili, altre, forse, ferme, nascoste: tutte.filter(f => f.nascosta), totaleMese, totaleMensili: somma(mensili.map(f => f.nelMese)), totaleAltre: somma(altre.map(f => f.nelMese)), stipendio: stip, resta: stip != null ? stip - totaleMese : null };
}

// Avvisi per «Oggi»: prossimo addebito entro 5 giorni (solo fatti; voci nascoste e ferme escluse).
export function avvisiFisse(R, oggi) {
  const limite = M.piuGiorni(oggi, 5);
  return [...R.mensili, ...R.altre].filter(f => f.prossimo && f.prossimo >= oggi && f.prossimo <= limite)
    .sort((a, b) => a.prossimo < b.prossimo ? -1 : 1).map(f => ({ ...f, tra: M.giorniTra(oggi, f.prossimo) }));
}
