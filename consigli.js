// Consigli sugli investimenti con Claude (facoltativo, solo quando Otto preme il pulsante).
// Esce dal telefono SOLO un riassunto di totali arrotondati: niente nomi di negozi, titoli, ISIN,
// date, descrizioni dei movimenti, nomi degli obiettivi o altri dati dell'estratto conto.
'use strict';
import { piuGiorni } from './motore.js';

export const MODELLO = 'claude-sonnet-5-5';
export const INDIRIZZO = 'https://api.anthropic.com/v1/messages';

const tondo = (v, passo = 10) => Math.round((Number(v) || 0) / passo) * passo;
const e = v => tondo(v).toLocaleString('it-IT') + ' €';
const pct = v => Math.round(v) + '%';

// Solo numeri arrotondati. Nessuna stringa che arriva dall'estratto conto finisce qui.
export function totaliPerConsigli(A, stato) {
  const pos = A.inv.posizioni;
  const versato = pos.reduce((s, p) => s + p.versato, 0);
  const anno = piuGiorni(A.oggi, -365);
  const interessi12 = A.movs.filter(m => m.cat === 'Interessi e dividendi' && m.data > anno).reduce((s, m) => s + m.importo, 0);
  const conValore = pos.filter(p => stato.valori && stato.valori[p.chiave] != null);
  const valore = conValore.reduce((s, p) => s + Number(stato.valori[p.chiave]), 0);
  const versatoConValore = conValore.reduce((s, p) => s + p.versato, 0);
  const obiettivi = (stato.obiettivi || []);
  return {
    mesiDiDati: A.mesiCompleti.length,
    entrateMese: A.stip ? tondo(A.stip.importo) : A.entrateNote ? tondo(A.entrateMedie) : null,
    speseMese: tondo(A.speseMedie),
    fisseMese: tondo(A.fisseMese),
    risparmioMese: tondo(A.risparmioMese),
    sulConto: A.saldo == null ? null : tondo(A.saldo, 50),
    versato: tondo(versato, 50),
    pianiMese: tondo(pos.reduce((s, p) => s + p.pianoMese, 0)),
    investitoMese: tondo(A.investMedio),
    interessi12: tondo(interessi12),
    quote: versato > 0 ? pos.filter(p => p.versato > 0).map(p => ({ pct: Math.round(p.versato / versato * 100), piano: p.pianoMese > 0 })) : [],
    andamento: versatoConValore > 0 ? Math.round((valore - versatoConValore) / versatoConValore * 100) : null,
    obiettivi: obiettivi.length,
    obiettiviCifra: tondo(obiettivi.reduce((s, o) => s + (Number(o.cifra) || 0), 0), 50),
    obiettiviMessi: tondo(obiettivi.reduce((s, o) => s + (Number(o.messi) || 0), 0), 50),
  };
}

// Il testo esatto che esce dal telefono (Otto lo può leggere prima di mandarlo).
export function testoDomanda(t) {
  const r = [];
  r.push(`Ho ${t.mesiDiDati} mesi di dati. Cifre arrotondate, al mese in media:`);
  r.push(`- entrate: ${t.entrateMese == null ? 'non ancora note (lo stipendio arrivava su un altro conto)' : e(t.entrateMese)}`);
  r.push(`- spese: ${e(t.speseMese)} (di cui fisse e abbonamenti: ${e(t.fisseMese)})`);
  r.push(`- metto negli investimenti: ${e(t.investitoMese)} (piani di accumulo automatici: ${e(t.pianiMese)})`);
  r.push(`- risparmio che mi sono dato come obiettivo: ${e(t.risparmioMese)}`);
  r.push(`Totali:`);
  if (t.sulConto != null) r.push(`- soldi sul conto corrente adesso: ${e(t.sulConto)}`);
  r.push(`- versato finora negli investimenti: ${e(t.versato)}`);
  if (t.quote.length) r.push(`- diviso in ${t.quote.length} ${t.quote.length === 1 ? 'titolo' : 'titoli'}: ${t.quote.map((q, i) => `titolo ${String.fromCharCode(65 + i)} ${pct(q.pct)}${q.piano ? ' (con piano di accumulo)' : ''}`).join(', ')}`);
  if (t.andamento != null) r.push(`- andamento dei titoli di cui conosco il valore: ${t.andamento >= 0 ? '+' : ''}${t.andamento}%`);
  r.push(`- interessi e dividendi ricevuti negli ultimi 12 mesi: ${e(t.interessi12)}`);
  if (t.obiettivi) r.push(`- obiettivi di risparmio: ${t.obiettivi}, per un totale di ${e(t.obiettiviCifra)}, messi da parte finora ${e(t.obiettiviMessi)}`);
  r.push('');
  r.push('Uso Trade Republic (conto e investimenti). Non conosci i nomi dei titoli: è voluto.');
  r.push('Guardando solo questi numeri, cosa mi conviene sapere o valutare sui miei investimenti e sul mio risparmio?');
  return r.join('\n');
}

export const ISTRUZIONI = `Sei un educatore finanziario che parla italiano semplicissimo, come a un amico che non conosce i termini tecnici.
Ricevi solo totali arrotondati sulle finanze personali di una persona in Italia. Rispondi con al massimo 6 punti brevi (2-3 frasi ciascuno), in elenco con "- ".
Parla di: fondo per le emergenze (circa 3-6 mesi di spese), quanto risparmia rispetto alle entrate, regolarità dei versamenti, diversificazione (se un solo titolo pesa molto), orizzonte di tempo, costi e rischi.
Regole: non nominare mai titoli, fondi, ETF, azioni o prodotti specifici da comprare o vendere; non promettere rendimenti; se una cosa dipende da dati che non hai (età, debiti, quando servono i soldi), dillo e suggerisci la domanda da farsi.
Ogni spiegazione deve essere concreta e usare i numeri ricevuti. Niente titoli, niente tabelle, niente markdown a parte il grassetto con **.
Chiudi con una riga: "Questi sono spunti educativi, non una consulenza finanziaria personalizzata."`;

// Chiamata diretta dal telefono a Claude, con la chiave di Otto (che resta solo su questo telefono).
export async function chiediAClaude(chiave, domanda, fetchFn = fetch) {
  let r;
  try {
    r = await fetchFn(INDIRIZZO, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': chiave,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: MODELLO, max_tokens: 1500, system: ISTRUZIONI, messages: [{ role: 'user', content: domanda }] }),
    });
  } catch { throw new Error('Non riesco a raggiungere Claude: controlla la connessione.'); }
  if (r.status === 401 || r.status === 403) throw new Error('La chiave di Claude non è valida: controllala o scrivine una nuova.');
  if (r.status === 402 || r.status === 400) {
    let msg = ''; try { msg = (await r.json()).error.message || ''; } catch {}
    if (/credit|billing|balance/i.test(msg)) throw new Error('Sul tuo account Claude non c\'è credito: va ricaricato su console.anthropic.com.');
    throw new Error('Claude non ha accettato la richiesta. Riprova più tardi.');
  }
  if (r.status === 429 || r.status >= 500) throw new Error('Claude è occupato in questo momento. Riprova tra qualche minuto.');
  if (!r.ok) throw new Error('Claude ha risposto con un errore (' + r.status + ').');
  const d = await r.json();
  const testo = (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  if (!testo) throw new Error('Claude non ha risposto niente. Riprova.');
  return testo;
}

// Testo della risposta → HTML sicuro (solo paragrafi, elenchi e grassetto).
export function rispostaInHtml(testo, esc) {
  const righe = String(testo).split(/\n+/).map(s => s.trim()).filter(Boolean);
  const grassetto = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  let html = '', inLista = false;
  for (const r of righe) {
    const m = r.match(/^(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (m) { if (!inLista) { html += '<ul class="punti">'; inLista = true; } html += `<li>${grassetto(m[1])}</li>`; }
    else { if (inLista) { html += '</ul>'; inLista = false; } html += `<p>${grassetto(r.replace(/^#+\s*/, ''))}</p>`; }
  }
  return html + (inLista ? '</ul>' : '');
}
