// Grafici semplici in SVG, con valore al tocco (vedi attivaGrafici in app.js).
'use strict';

const W = 340, PAD_L = 8, PAD_R = 8, PAD_T = 14, PAD_B = 22;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function scala(min, max, h) {
  if (min === max) { max = min + 1; }
  return v => PAD_T + (h - PAD_T - PAD_B) * (1 - (v - min) / (max - min));
}
function righeGriglia(min, max, h, fmt) {
  const y = scala(min, max, h); const out = [];
  for (const v of [min, (min + max) / 2, max]) {
    out.push(`<line x1="${PAD_L}" x2="${W - PAD_R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" class="g-griglia"/>` +
      `<text x="${W - PAD_R}" y="${(y(v) - 3).toFixed(1)}" class="g-asse" text-anchor="end">${esc(fmt(v))}</text>`);
  }
  return out.join('');
}

// serie: [{nome, classe, punti:[{e: etichetta, v: valore}]}] — tutte con le stesse etichette.
export function linee(serie, { h = 170, fmt = v => v, zero = false, etichetteX = [] } = {}) {
  const tutti = serie.flatMap(s => s.punti.map(p => p.v));
  let min = Math.min(...tutti), max = Math.max(...tutti);
  if (zero) min = Math.min(0, min);
  const marg = (max - min) * 0.08 || 1; if (!zero) min -= marg; max += marg;
  const y = scala(min, max, h);
  const n = serie[0].punti.length;
  const x = i => PAD_L + (W - PAD_L - PAD_R) * (n === 1 ? 0.5 : i / (n - 1));
  let svg = righeGriglia(min, max, h, fmt);
  if (zero && min < 0) svg += `<line x1="${PAD_L}" x2="${W - PAD_R}" y1="${y(0)}" y2="${y(0)}" class="g-zero"/>`;
  for (const s of serie) {
    const d = s.punti.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p.v).toFixed(1)).join(' ');
    svg += `<path d="${d}" class="g-linea ${s.classe}"/>`;
  }
  for (const [i, e] of etichetteX) svg += `<text x="${x(i).toFixed(1)}" y="${h - 6}" class="g-asse" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(e)}</text>`;
  const punti = serie[0].punti.map((p, i) => ({ x: +x(i).toFixed(1), ys: serie.map(s => +y(s.punti[i].v).toFixed(1)), t: p.e + ': ' + serie.map(s => (serie.length > 1 ? s.nome + ' ' : '') + fmt(s.punti[i].v, true)).join(' · ') }));
  return contenitore(svg, h, punti, serie);
}

export function colonne(dati, { h = 160, fmt = v => v, classe = 's1', etichetteX = null } = {}) {
  const max = Math.max(1, ...dati.map(d => d.v)), min = Math.min(0, ...dati.map(d => d.v));
  const y = scala(min, max, h);
  const n = dati.length, passo = (W - PAD_L - PAD_R) / n, larg = Math.max(3, Math.min(28, passo - 2));
  let svg = righeGriglia(min, max, h, fmt);
  const punti = [];
  dati.forEach((d, i) => {
    const cx = PAD_L + passo * (i + 0.5), y0 = y(0), y1 = y(d.v);
    const top = Math.min(y0, y1), alto = Math.max(1, Math.abs(y0 - y1)), r = Math.min(4, larg / 2, alto);
    // estremo arrotondato solo dal lato del dato
    svg += d.v >= 0
      ? `<path class="g-barra ${d.classe || classe}" d="M${cx - larg / 2} ${y0} V${top + r} Q${cx - larg / 2} ${top} ${cx - larg / 2 + r} ${top} H${cx + larg / 2 - r} Q${cx + larg / 2} ${top} ${cx + larg / 2} ${top + r} V${y0} Z"/>`
      : `<rect class="g-barra ${d.classe || classe}" x="${cx - larg / 2}" y="${top}" width="${larg}" height="${alto}"/>`;
    punti.push({ x: +cx.toFixed(1), ys: [+y1.toFixed(1)], t: d.e + ': ' + fmt(d.v, true) });
  });
  const ex = etichetteX || dati.map((d, i) => [i, d.ec || '']).filter((_, i) => n <= 8 || i % Math.ceil(n / 6) === 0 || i === n - 1);
  for (const [i, e] of ex) svg += `<text x="${(PAD_L + passo * (i + 0.5)).toFixed(1)}" y="${h - 6}" class="g-asse" text-anchor="middle">${esc(e)}</text>`;
  return contenitore(svg, h, punti, null, true);
}

function contenitore(svg, h, punti, serie, barre) {
  const leggenda = serie && serie.length > 1
    ? `<div class="leggenda">${serie.map(s => `<span><i class="${s.classe}"></i>${esc(s.nome)}</span>`).join('')}</div>` : '';
  return `${leggenda}<div class="graf" data-punti='${esc(JSON.stringify(punti))}' data-barre="${barre ? 1 : 0}">` +
    `<svg viewBox="0 0 ${W} ${h}" role="img" preserveAspectRatio="none">${svg}<line class="g-cursore" y1="${PAD_T}" y2="${h - PAD_B}" x1="-10" x2="-10"/><g class="g-punti"></g></svg>` +
    `<div class="g-tip" hidden></div></div>`;
}

// Interazione: tocco o passaggio del dito mostra il valore più vicino.
export function attivaGrafici(radice) {
  for (const g of radice.querySelectorAll('.graf')) {
    const punti = JSON.parse(g.dataset.punti || '[]'); if (!punti.length) continue;
    const svg = g.querySelector('svg'), tip = g.querySelector('.g-tip'), cur = g.querySelector('.g-cursore'), gp = g.querySelector('.g-punti');
    const mostra = ev => {
      const r = svg.getBoundingClientRect();
      const vx = (ev.clientX - r.left) / r.width * W;
      let best = punti[0]; for (const p of punti) if (Math.abs(p.x - vx) < Math.abs(best.x - vx)) best = p;
      cur.setAttribute('x1', best.x); cur.setAttribute('x2', best.x);
      gp.innerHTML = g.dataset.barre === '1' ? '' : best.ys.map((y, i) => `<circle cx="${best.x}" cy="${y}" r="4" class="g-punto s${i + 1}"/>`).join('');
      tip.hidden = false; tip.textContent = best.t;
      const px = best.x / W * r.width;
      tip.style.left = Math.max(0, Math.min(r.width - tip.offsetWidth, px - tip.offsetWidth / 2)) + 'px';
    };
    const nascondi = () => { tip.hidden = true; cur.setAttribute('x1', -10); cur.setAttribute('x2', -10); gp.innerHTML = ''; };
    g.addEventListener('pointermove', mostra); g.addEventListener('pointerdown', mostra); g.addEventListener('pointerleave', nascondi);
  }
}
