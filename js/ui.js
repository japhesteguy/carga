// Shared interface pieces: text helpers, icons, bottom sheet, messages, pickers.
import { S, exs, eq, adopt, libraryName } from './store.js';
import { stackOf, cablePlate, fmt, setupHint, weightText, EQUIP_NAMES } from './equipment.js';
import { MUSCLES } from './stats.js';
import { isAndroid } from './native.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const kg = (n) => Math.round(n).toLocaleString('en');
export const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const duration = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}` : `${min} min`);

const dayStart = (t) => new Date(t).setHours(0, 0, 0, 0);
export const shortDate = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const longDate = (t) => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export function relDate(t) {
  const days = Math.round((dayStart(Date.now()) - dayStart(t)) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return new Date(t).toLocaleDateString('en-GB', { weekday: 'long' });
  return shortDate(t);
}

const P = {
  home: '<path d="M4 11.5 12 4l8 7.5V20h-5.5v-5.5h-5V20H4z"/>',
  history: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  progress: '<path d="M4 4v16h16"/><path d="m8 14 3.5-4 3 2.5L20 7"/>',
  routine: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.6"/>',
  gear: '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.8"/><circle cx="8" cy="16" r="2.8"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>', next: '<path d="m9.5 5 7 7-7 7"/>', down: '<path d="m5 9 7 7 7-7"/>',
  up2: '<path d="m6 14 6-6 6 6"/>', down2: '<path d="m6 10 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', list: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>', trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM12 14v4M8.5 20h7M7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3"/>',
  reload: '<path d="M19 12a7 7 0 1 1-2.2-5.1L19 9"/><path d="M19 4.5V9h-4.5"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
};
export const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name]}</svg>`;

/** Direction of the last weight change: always shape plus words, never colour alone. */
export function changeMark(change) {
  if (change === 'up') return '<span class="mark up" aria-label="Up">▲</span>';
  if (change === 'down') return '<span class="mark down" aria-label="Down">▼</span>';
  return '<span class="mark same" aria-label="Same">＝</span>';
}

// Bottom sheet
const dlg = () => document.getElementById('sheet');
let onClosed = null;
export function openSheet(html, { closed } = {}) {
  const d = dlg();
  closeSheet();
  document.body.append(document.getElementById('toast')); // it may be inside the previous sheet
  d.innerHTML = `<div class="sheet-body">${html}</div>`;
  onClosed = closed ?? null;
  d.showModal();
  d.scrollTop = 0;
}
/** Hands the result back at once: the browser's own close event can arrive after the next tap. */
export function closeSheet() {
  const d = dlg();
  if (!d.open) return;
  const cb = onClosed;
  onClosed = null;
  d.close();
  cb?.();
}
export function initSheet() {
  const d = dlg();
  d.addEventListener('click', (e) => { if (e.target === d) closeSheet(); });
  d.addEventListener('close', () => { if (d.open) return; const cb = onClosed; onClosed = null; cb?.(); });
}
export const sheetHead = (title, sub = '') => `<div class="sheet-head"><h2>${esc(title)}</h2><button class="round" data-act="close-sheet" aria-label="Close">${icon('close')}</button></div>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}`;

export function confirmSheet(title, text, yes, danger = false) {
  return new Promise((resolve) => {
    let answer = false;
    openSheet(`${sheetHead(title, text)}<button class="btn ${danger ? 'danger' : 'primary'}" id="yes">${esc(yes)}</button><button class="btn" data-act="close-sheet">Cancel</button>`, { closed: () => resolve(answer) });
    document.getElementById('yes').onclick = () => { answer = true; closeSheet(); };
  });
}

/** Ignores a second tap while the first one is still working. */
export function once(fn) {
  let busy = false;
  return async (...args) => {
    if (busy) return;
    busy = true;
    try { await fn(...args); } finally { busy = false; }
  };
}

let toastTimer;
export function toast(text, { action, onAction, ms = 3200 } = {}) {
  const el = document.getElementById('toast');
  (dlg().open ? dlg() : document.body).append(el); // an open sheet covers everything outside it
  el.innerHTML = `<span>${esc(text)}</span>${action ? `<button>${esc(action)}</button>` : ''}`;
  if (action) el.querySelector('button').onclick = () => { el.classList.remove('show'); onAction(); };
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export const parseNum = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };

/** Ask for a whole or decimal number. */
export function numberSheet(title, value, { unit = '', decimal = false, min = 0, max = 999 } = {}) {
  return new Promise((resolve) => {
    let out = null;
    openSheet(`${sheetHead(title)}<form id="num"><label class="big-input"><input inputmode="${decimal ? 'decimal' : 'numeric'}" autocomplete="off" value="${value ?? ''}" aria-label="${esc(title)}"><span>${unit}</span></label><button class="btn primary">Set</button></form>`, { closed: () => resolve(out) });
    const input = dlg().querySelector('input');
    input.focus(); input.select();
    document.getElementById('num').onsubmit = (e) => {
      e.preventDefault();
      const n = parseNum(input.value);
      if (n == null || n < min || n > max) { input.focus(); input.select(); return; }
      out = decimal ? Math.round(n * 100) / 100 : Math.round(n);
      closeSheet();
    };
  });
}

/** Pick a weight: the plate stack for cables, help or added weight for bodyweight lifts, a number for the rest. */
export function weightSheet(ex, w) {
  if (ex.equip === 'cable') {
    return new Promise((resolve) => {
      let out = null;
      const rows = stackOf(ex, eq()).map((v) => {
        const p = cablePlate(ex, v, eq());
        const on = w != null && Math.abs(v - w) < 0.05;
        return `<button class="plate ${on ? 'on' : ''}" data-w="${esc(v)}"><span class="pos">${p.position}</span><b>${fmt(v)} kg</b><span class="lab ${p.mismatch ? 'warn' : ''}">${p.mismatch ? `labelled ${fmt(p.label)}` : ''}</span></button>`;
      }).join('');
      openSheet(`${sheetHead('Where is the pin?', 'Plates from top to bottom, with the weight they really lift.')}<div class="plates">${rows}</div>`, { closed: () => resolve(out) });
      dlg().querySelectorAll('.plate').forEach((b) => { b.onclick = () => { out = +b.dataset.w; closeSheet(); }; });
      dlg().querySelector('.plate.on')?.scrollIntoView({ block: 'center' });
    });
  }
  if (ex.equip === 'bodyload') {
    return new Promise((resolve) => {
      let out = null;
      openSheet(`${sheetHead('Bodyweight, help or added weight')}<button class="btn" id="bw">Bodyweight only</button>
        <form id="num"><label class="big-input"><input inputmode="decimal" autocomplete="off" value="${w ? fmt(Math.abs(w)) : ''}" aria-label="Kilograms"><span>kg</span></label>
        <div class="two"><button class="btn" value="-1">Machine helps</button><button class="btn primary" value="1">Added weight</button></div></form>`, { closed: () => resolve(out) });
      document.getElementById('bw').onclick = () => { out = 0; closeSheet(); };
      document.getElementById('num').onsubmit = (e) => {
        e.preventDefault();
        const n = parseNum(dlg().querySelector('input').value);
        if (n == null || n < 0 || n > 300) return;
        out = n * +(e.submitter?.value ?? 1) || 0; closeSheet();
      };
    });
  }
  const title = ex.equip === 'dumbbell' ? 'Weight on the dumbbell' : ex.equip === 'legpress' ? 'Total plates on the press' : ex.equip === 'barbell' || ex.equip === 'ez' ? 'Total weight with the bar' : ex.equip === 'heels' ? 'Weight at your heels' : 'Weight';
  return numberSheet(title, w, { unit: 'kg', decimal: true, max: 600 });
}

/** Small drawing of the cable stack with the pin in place. */
export function stackDrawing(ex, w) {
  const p = cablePlate(ex, w, eq());
  if (!p) return '';
  const plates = stackOf(ex, eq()), step = 120 / plates.length;
  const bars = plates.map((_, i) => `<rect x="0" y="${i * step}" width="44" height="${step - 1.4}" rx="1" class="${i < p.position ? 'lift' : ''}"/>`).join('');
  const y = (p.position - 0.5) * step - 0.7;
  return `<button class="stack" data-act="pick-weight" aria-label="${esc(setupHint(ex, w, eq()))}"><svg viewBox="0 0 62 120">${bars}<line x1="38" x2="56" y1="${y}" y2="${y}"/><circle cx="57" cy="${y}" r="3.6"/></svg></button>`;
}

// GIFs stay at ExerciseDB. Its terms forbid keeping copies, so they need internet and the Android app, which has none, goes without.
const GIFS = 'https://static.exercisedb.dev/media/';
export const hasGif = (id) => !isAndroid && !!S.library[id]?.gif;
export const webLink = (text, url) => (isAndroid ? `${text} (${url.replace('https://', '')})` : `<a href="${url}" target="_blank" rel="noopener">${text}</a>`);
export function gifSheet(id) {
  const { gif, similar, en } = S.library[id];
  const name = exs()[id]?.name ?? libraryName(S.library[id]);
  openSheet(`${sheetHead(name, norm(en) === norm(name) ? '' : en)}<div class="gif"><img src="${GIFS}${gif}.gif" width="180" height="180" alt="${esc(en)}" referrerpolicy="no-referrer"></div>
    ${similar ? '<p class="muted small">This GIF shows a similar variation, not exactly this exercise.</p>' : ''}<p class="muted small credit">GIF: ${webLink('AscendAPI (ExerciseDB)', 'https://ascendapi.com')}</p>`);
  const img = dlg().querySelector('.gif img');
  img.onerror = () => { img.parentElement.innerHTML = '<p>The GIF could not load. It needs internet.</p>'; };
}

/** The GIF on the workout screen. The image starts empty: keepDemo decides whether to load it. */
export const demo = (id) => (hasGif(id) ? `<figure class="demo" data-id="${esc(id)}"><div><img width="180" height="180" alt="${esc(S.library[id].en)}" referrerpolicy="no-referrer"><button class="round" data-act="reload-gif" aria-label="No connection. Load the GIF again">${icon('reload')}</button></div>
  <figcaption class="credit">${S.library[id].similar ? 'Similar variation. ' : ''}GIF: ${webLink('AscendAPI (ExerciseDB)', 'https://ascendapi.com')}</figcaption></figure>` : '');
const GIF_WAIT = 12000; // with a weak signal nothing fails, it just never arrives
export function loadDemo(el = document.querySelector('.demo')) {
  if (!el) return;
  const img = el.querySelector('img');
  const failed = (on) => { clearTimeout(el.wait); el.classList.toggle('failed', on); };
  failed(false);
  el.wait = setTimeout(() => failed(true), GIF_WAIT);
  img.onload = () => failed(false);
  img.onerror = () => failed(true);
  img.src = `${GIFS}${S.library[el.dataset.id].gif}.gif`;
}
/** Every tap redraws the screen. The same exercise keeps its GIF, so it doesn't restart or load again. */
export function keepDemo(old) {
  const el = document.querySelector('.demo');
  if (el && old?.dataset.id === el.dataset.id) el.replaceWith(old); else loadDemo(el);
}

/** Searchable list of the routine's exercises and the rest of the library. first: ids shown at the top. */
export function exerciseSheet(title, { first = [], allowNew = false } = {}) {
  return new Promise((resolve) => {
    let out = null;
    const names = new Set(Object.values(exs()).map((e) => norm(e.name)));
    const others = Object.values(S.library).map((e) => ({ ...e, name: libraryName(e) })).filter((e) => !exs()[e.id] && !names.has(norm(e.name)));
    const all = [...Object.values(exs()), ...others].sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const translated = (e) => S.library[e.id]?.[S.settings.lang === 'en' ? 'name' : 'en'] ?? '';
    const row = (e) => `<button class="row" data-id="${esc(e.id)}"><span class="grow"><b>${esc(e.name)}</b><small>${translated(e) ? `${esc(translated(e))}<br>` : ''}${EQUIP_NAMES[e.equip]}${e.primary ? `, ${MUSCLES[e.primary].toLowerCase()}` : ''}</small></span></button>`;
    openSheet(`${sheetHead(title)}<input class="search" type="search" placeholder="Search exercises" aria-label="Search exercises"><div class="list" id="ex-list"></div>${allowNew ? '<button class="btn" id="ex-new">Create a new exercise</button>' : ''}`, { closed: () => resolve(out) });
    const list = document.getElementById('ex-list');
    const input = dlg().querySelector('input');
    const draw = () => {
      const q = norm(input.value), words = q.split(/\s+/);
      const top = q ? [] : first.map((id) => exs()[id]).filter(Boolean);
      const rest = all.filter((e) => !top.includes(e) && words.every((w) => norm(`${e.name} ${translated(e)}`).includes(w)));
      list.innerHTML = `${top.length ? `<h3>Suggested</h3>${top.map(row).join('')}<h3>All exercises</h3>` : ''}${rest.map(row).join('') || '<p class="muted">No exercise with that name.</p>'}`;
    };
    input.oninput = draw;
    draw();
    list.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) { out = b.dataset.id; adopt(out); closeSheet(); } };
    if (allowNew) document.getElementById('ex-new').onclick = () => { out = 'new'; closeSheet(); };
  });
}
export const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

export const warmText = (slot, ex) => (slot.warm?.length && ex.kind === 'load' ? ` + ${slot.warm.length} warm-up` : '');
export const rangeText = (e) => (e.kind === 'max' ? 'to failure' : e.kind === 'time' ? `${mmss(e.hi)}${e.uni === false ? '' : ' per side'}` : `${e.lo}–${e.hi}${e.kind === 'distance' ? ' m' : ' reps'}`);
export function rpeText(caps) {
  if (!caps?.length) return '';
  const first = caps[0], last = caps[caps.length - 1];
  return first === last ? `RPE ${first}` : `RPE ${first}, last set ${last}`;
}
export function targetText(ex, t) {
  if (!t.reps.length) return '';
  const lo = Math.min(...t.reps), hi = Math.max(...t.reps);
  const reps = lo === hi ? `${lo}` : `${lo}–${hi}`;
  if (ex.kind === 'max') return t.best ? `Beat ${t.best} reps` : 'As many as you can';
  if (ex.kind === 'time') return mmss(hi);
  return `${t.w == null ? 'Pick a weight' : weightText(ex, t.w)} × ${reps}${ex.kind === 'distance' ? ' m' : ''}`;
}
// Form pieces
export const field = (label, name, value, attrs = 'inputmode="numeric"') => `<label><span>${label}</span><input name="${name}" autocomplete="off" value="${esc(value)}" ${attrs}></label>`;
export const pick = (label, name, opts, cur) => `<label><span>${label}</span><select name="${name}">${opts.map(([v, t]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
export const toggle = (label, name, on, sub = '') => `<label class="toggle"><span>${label}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" name="${name}" ${on ? 'checked' : ''}></label>`;

/** "Day 1: Push". A day that is only called "Day 1" is not written twice. */
export const dayTitle = (d) => (/^(Day|Día) \d+$/.test(d.name) ? d.name : `${S.settings.lang === 'en' ? 'Day' : 'Día'} ${d.number}: ${d.name}`);
export const topBar = (title, { back = true, right = '' } = {}) => `<header class="top">${back ? `<button class="round" data-act="back" aria-label="Back">${icon('back')}</button>` : ''}<h1>${esc(title)}</h1>${right}</header>`;
export const stretchList = (items) => `<div class="checks">${items.map((s) => `<label><input type="checkbox"><span><b>${esc(s.name)}</b><small>${esc(s.dose)}</small></span></label>`).join('')}</div>`;
