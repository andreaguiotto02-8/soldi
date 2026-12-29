// Capisce quello che Otto scrive in «Scrivi tu». Tutto sul telefono, regole semplici, nessuna intelligenza artificiale.
// Se non è chiaro NON indovina: restituisce 2-3 scelte da toccare.
'use strict';
import * as M from './motore.js';

const piatto = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9&]+/g, ' ').trim();
const pulito = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const maiuscola = s => s.charAt(0).toUpperCase() + s.slice(1);

// parole che da sole vogliono dire con certezza quella categoria (pezzi del suo nome)
const PEZZI = {
  'Spesa alimentare': ['spesa alimentare', 'alimentari', 'alimentare'],
  'Ristoranti e bar': ['ristorante', 'ristoranti', 'bar'],
  'Trasporti': ['trasporto', 'trasporti'],
  'Casa e bollette': ['casa', 'bollette', 'bolletta'],
  'Abbonamenti e app': ['abbonamento', 'abbonamenti', 'app'],
  'Acquisti': ['acquisto', 'acquisti'],
  'Abbigliamento': ['abbigliamento', 'vestiti'],
  'Svago e viaggi': ['svago', 'viaggio', 'viaggi'],
  'Contanti': ['contante', 'contanti', 'prelievo'],
  'Bonifici inviati': ['bonifico inviato', 'bonifici inviati'],
  'Tasse e commissioni': ['tassa', 'tasse', 'commissione', 'commissioni'],
  [M.TRASFERIMENTO]: ['trasferimento', 'giroconto'],
  'Entrate varie': ['entrata', 'entrate', 'entrate varie'],
  'Rimborsi': ['rimborso', 'rimborsi'],
  'Interessi e dividendi': ['interessi', 'dividendi', 'dividendo']
};
// parole che fanno pensare a una categoria: dentro una frase la indicano, da sole si chiede conferma
const INDIZI = {
  'Spesa alimentare': ['supermercato', 'cibo'],
  'Ristoranti e bar': ['pizza', 'pizzeria', 'cena', 'pranzo', 'aperitivo', 'colazione', 'gelato', 'caffe'],
  'Carburante': ['benzina', 'carburante', 'gasolio', 'diesel'],
  'Vizi': ['tabacco', 'sigarette', 'svapo'],
  'Trasporti': ['treno', 'autobus', 'parcheggio', 'taxi', 'autostrada', 'aereo'],
  'Casa e bollette': ['affitto', 'luce', 'gas', 'internet', 'condominio'],
  'Abbigliamento': ['scarpe', 'maglietta', 'giacca'],
  'Salute': ['farmacia', 'medico', 'dottore', 'dentista', 'medicine', 'visita'],
  'Sport': ['palestra', 'piscina', 'calcetto'],
  'Svago e viaggi': ['cinema', 'concerto', 'vacanza', 'hotel', 'gita'],
  'Cura personale': ['parrucchiere', 'barbiere', 'estetista', 'profumo'],
  'Rimborsi': ['ridato', 'restituito', 'reso'],
  'Stipendio': ['paga', 'busta paga']
};
// se compare una di queste parole è una frase (una spiegazione), non il nome di una categoria
const DA_FRASE = new Set('e ma non un uno una per che ho mi ha sono era il lo la gli le l questo questa quello quella con da al ai alla fatto preso pagato soldi mio mia miei mie quando perche in su a ad'.split(' '));
const NON_SO = new Set(['boh', 'bo', 'non so', 'non lo so', 'niente', 'nulla', 'si', 'no', 'ok', 'bho', 'mah', 'chissa', 'non ricordo', 'cosa', 'dopo']);

// distanza tra due parole (per riconoscere un errore di battitura)
function distanza(a, b) {
  let r = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const n = [i];
    for (let j = 1; j <= b.length; j++) n[j] = Math.min(r[j] + 1, n[j - 1] + 1, r[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    r = n;
  }
  return r[b.length];
}

// le categorie che si possono usare per quella domanda (quelle di Soldi + quelle create da Otto)
export function categoriePer(d, stato) {
  if (d.verso === 'spesa') return [...M.CATEGORIE, ...(stato.mieCategorie || []), M.TRASFERIMENTO];
  return [...(d.puoIntesa ? [M.DA_INTESA] : []), M.TRASFERIMENTO, ...(d.puoStipendio ? ['Stipendio'] : []), 'Entrate varie', 'Rimborsi', 'Interessi e dividendi', ...(stato.mieEntrate || [])];
}

// Ritorna { tipo: 'categoria' | 'nuova' | 'nota', cat, nota } oppure { tipo: 'chiedi', perche, nota, scelte: [{ cat, nuova }] }.
export function interpreta(scritto, d, stato) {
  const originale = pulito(scritto).slice(0, 120);
  const t = piatto(originale);
  const cats = categoriePer(d, stato);
  const generica = d.verso === 'spesa' ? 'Altro' : 'Entrate varie';
  const scelta = (cat, nuova = false) => ({ cat, nuova });
  const chiedi = (perche, scelte, nota = '') => {
    const viste = new Set();
    const l = [...scelte, scelta(generica), scelta(M.TRASFERIMENTO)].filter(s => s.nuova || cats.includes(s.cat)).filter(s => !viste.has(s.cat) && viste.add(s.cat));
    return { tipo: 'chiedi', perche, nota, scelte: l.slice(0, Math.max(2, Math.min(3, scelte.length))) };
  };
  if (!t) return chiedi('Non ho letto niente.', []);

  // 1. nome (o pezzo del nome) di una categoria che c'è già
  const senzaArticolo = t.replace(/^(e |sono )?(un |uno |una |il |lo |la |i |gli |le |l )?/, '');
  const esatta = cats.find(c => piatto(c) === t) || cats.find(c => piatto(c) === senzaArticolo)
    || cats.find(c => (PEZZI[c] || []).includes(senzaArticolo));
  if (esatta) return { tipo: 'categoria', cat: esatta, nota: '' };

  if (NON_SO.has(t) || !/[a-z]{2}/.test(t) || (t.length < 3)) return chiedi('Non ho capito.', []);

  const parole = t.split(' ');
  const ha = x => (' ' + t + ' ').includes(' ' + x + ' ');
  const frase = parole.length > 3 || parole.some(p => DA_FRASE.has(p)) || /\d|[?!.,;:]/.test(originale);

  // 2. spiegazione: diventa una nota di quel negozio
  if (frase) {
    const negato = ha('non');
    const spostati = /(^| )(trasferimento|giroconto|spostamento)( |$)|soldi (miei|spostati)|(tra|fra) i miei|(mio|altro mio) conto|non (e )?(una )?(spesa|entrata)( |$)/.test(t)
      && !/non (e )?(un |uno )?(trasferimento|giroconto)/.test(t);
    if (spostati && cats.includes(M.TRASFERIMENTO)) return { tipo: 'nota', cat: M.TRASFERIMENTO, nota: originale };
    if (ha('regalo') || ha('regali')) {
      const mia = cats.find(c => /^regal/.test(piatto(c)));
      if (mia && !negato) return { tipo: 'nota', cat: mia, nota: originale };
      return chiedi('È un regalo: dove lo metto?', [scelta('Regali', true), scelta(d.verso === 'spesa' ? 'Acquisti' : 'Entrate varie'), scelta(d.verso === 'spesa' ? 'Altro' : 'Rimborsi')], originale);
    }
    const trovate = cats.filter(c => ha(piatto(c)) || [...(PEZZI[c] || []).filter(p => p !== 'app' && p !== 'casa'), ...(INDIZI[c] || [])].some(ha));
    if (trovate.length === 1 && !negato) return { tipo: 'nota', cat: trovate[0], nota: originale };
    return chiedi('Tengo la tua nota, ma non so in che categoria metterlo.', trovate.length && !negato ? trovate.map(c => scelta(c)) : [], originale);
  }

  // 3. errore di battitura o parola che fa pensare a una categoria: si chiede
  const nuova = maiuscola(originale).slice(0, 30);
  const simile = cats.find(c => [piatto(c), ...(PEZZI[c] || [])].some(p => p.length >= 5 && distanza(p, senzaArticolo) <= (p.length >= 8 ? 2 : 1)))
    || cats.find(c => (INDIZI[c] || []).includes(senzaArticolo));
  if (simile) return chiedi(`Intendi «${simile}» o è una categoria nuova?`, [scelta(simile), scelta(nuova, true)]);
  if (!/[aeiouy]/.test(t) || originale.length > 30) return chiedi('Non ho capito.', []);

  // 4. categoria nuova
  return { tipo: 'nuova', cat: nuova, nota: '' };
}
