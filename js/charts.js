// Hand-drawn SVG charts: one series, thin marks, tap or drag to read a value.
const W = 340;
const round = (n) => Math.round(n * 10) / 10;

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 1.5, 2, 3, 4, 5, 8, 10].map((m) => m * p).find((m) => m >= v);
}
const short = (n) => (n >= 10000 ? `${round(n / 1000)}k` : n >= 1000 ? `${round(n / 1000)}k` : String(round(n)));

/** bars: [{label, value}]. selected: index drawn at full strength. */
export function barChart(bars, { selected = null, label }) {
  const H = 170, left = 34, bottom = 22, top = 8;
  const max = niceMax(Math.max(...bars.map((b) => b.value)));
  const slot = (W - left) / bars.length;
  const bw = Math.min(28, slot * 0.58);
  const y = (v) => top + (H - top - bottom) * (1 - v / max);
  const grid = [0, max / 2, max].map((v) => `<line x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('');
  const marks = bars.map((b, i) => {
    const cx = left + slot * (i + 0.5);
    const h = y(0) - y(b.value);
    const r = Math.min(4, h);
    const bar = b.value > 0
      ? `<path class="bar${selected != null && selected !== i ? ' dim' : ''}" d="M${cx - bw / 2} ${y(0)} V${y(b.value) + r} Q${cx - bw / 2} ${y(b.value)} ${cx - bw / 2 + r} ${y(b.value)} H${cx + bw / 2 - r} Q${cx + bw / 2} ${y(b.value)} ${cx + bw / 2} ${y(b.value) + r} V${y(0)} Z"/>` : '';
    return `<g data-act="pick-bar" data-i="${i}">${bar}<rect x="${left + slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/><text x="${cx}" y="${H - 5}" text-anchor="middle" class="${selected === i ? 'on' : ''}">${b.label}</text></g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid}${marks}</svg>`;
}

/** points: [{t, value}] in date order. */
export function lineChart(points, { selected, label, dateText }) {
  const H = 180, left = 34, right = 10, bottom = 22, top = 14;
  const values = points.map((p) => p.value);
  let lo = Math.min(...values), hi = Math.max(...values);
  const pad = Math.max((hi - lo) * 0.15, hi * 0.03, 1);
  lo = Math.max(0, lo - pad); hi += pad;
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = (t) => (t1 === t0 ? (left + W - right) / 2 : left + 6 + (W - left - right - 12) * ((t - t0) / (t1 - t0)));
  const y = (v) => top + (H - top - bottom) * (1 - (v - lo) / (hi - lo));
  const grid = [lo, (lo + hi) / 2, hi].map((v) => `<line x1="${left}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`).join('');
  const sel = points[selected];
  const dots = points.length <= 16 ? points.map((p) => `<circle cx="${x(p.t)}" cy="${y(p.value)}" r="3.5" class="dot"/>`).join('') : '';
  const ends = `<text x="${left}" y="${H - 5}">${dateText(t0)}</text>${t1 !== t0 ? `<text x="${W - 2}" y="${H - 5}" text-anchor="end">${dateText(t1)}</text>` : ''}`;
  return `<svg class="chart" data-drag="line" data-xs="${points.map((p) => round(x(p.t))).join(',')}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${grid}
    <line x1="${x(sel.t)}" x2="${x(sel.t)}" y1="${top}" y2="${H - bottom}" class="cross"/>
    <polyline class="line" points="${points.map((p) => `${round(x(p.t))},${round(y(p.value))}`).join(' ')}"/>${dots}
    <circle cx="${x(sel.t)}" cy="${y(sel.value)}" r="6" class="dot sel"/>${ends}</svg>`;
}
