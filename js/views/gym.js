// The questions about the gym's weights, shared by Settings, the setup and the exercise sheet.
import { esc, icon, field, pick, toggle, parseNum } from '../ui.js';
import { OLD_GYM } from '../equipment.js';

const DECIMAL = 'inputmode="decimal"';
const PLATES = [0.5, 1, 1.25, 2.5, 5];
const between = (n, min, max) => n != null && n >= min && n <= max;
const two = (n) => Math.round(n * 100) / 100;

export const plateFields = (e) => `<div class="two">${field('Olympic bar, kg', 'barWeight', e.barWeight, DECIMAL)}${field('EZ bar, kg', 'ezWeight', e.ezWeight, DECIMAL)}</div>
  <div class="two">${pick('Smallest plate, kg', 'smallestPlate', PLATES.map((n) => [n, n]), e.smallestPlate)}${field('Heaviest dumbbell, kg', 'dumbbellMax', e.dumbbellMax, DECIMAL)}</div>`;
/** Null if a number is missing or can't be right. */
export function readPlates(f) {
  const [barWeight, ezWeight, smallestPlate, dumbbellMax] = ['barWeight', 'ezWeight', 'smallestPlate', 'dumbbellMax'].map((k) => parseNum(f.get(k)));
  const ok = between(barWeight, 1, 50) && between(ezWeight, 1, 50) && PLATES.includes(smallestPlate) && between(dumbbellMax, 10, 150);
  return ok ? { barWeight, ezWeight, smallestPlate, dumbbellMax } : null;
}

const STACKS = { machine: ['Lightest machine plate, kg', 'Each plate adds, kg'], cable: ['Lightest cable plate, kg', 'Each plate adds, kg'], stack: ['Lightest plate, kg', 'Each plate adds, kg'] };
/** parts: { first, step }, or nothing to show both empty. */
export const stackFields = (name, parts, note = '') => `<div><div class="two">${field(STACKS[name][0], `${name}First`, parts?.first ?? '', DECIMAL)}${field(STACKS[name][1], `${name}Step`, parts?.step ?? '', DECIMAL)}</div>${note ? `<p class="muted">${note}</p>` : ''}</div>`;
/** { first, step }, null if both are empty, or undefined if they can't be right. */
export function readStack(f, name) {
  const texts = [f.get(`${name}First`), f.get(`${name}Step`)];
  if (texts.every((t) => !t.trim())) return null;
  const [first, step] = texts.map(parseNum);
  return between(first, 0.5, 100) && between(step, 0.5, 50) ? { first: two(first), step: two(step) } : undefined;
}

const dialRow = (v) => `<div><input name="dialValue" autocomplete="off" value="${esc(v)}" ${DECIMAL} aria-label="What the dial adds, in kg"><button type="button" class="round small" data-act="dial-remove" aria-label="Remove this value">${icon('close')}</button></div>`;
export const dialFields = (dial) => `<div>${toggle('Small dial for extra weight', 'dial', dial.length > 0).replace('<input', '<input data-change="dial"')}
  <p class="muted">Only for weight machines: a knob that adds a little to the plates you choose.</p></div>
  <div class="dial-values" id="dial-values" ${dial.length ? '' : 'hidden'}><span class="muted">What it adds, in kg</span>${(dial.length ? dial : OLD_GYM.dial).map(dialRow).join('')}<button type="button" class="link" data-act="dial-add">Add a value</button></div>`;
/** The values in order, an empty list without a dial, or null if one can't be right. */
export function readDial(f) {
  if (!f.has('dial')) return [];
  const values = f.getAll('dialValue').map(parseNum);
  return values.every((v) => between(v, 0.1, 20)) ? [...new Set(values.map(two))].sort((a, b) => a - b) : null;
}

const rows = () => document.querySelectorAll('#dial-values [name="dialValue"]');
const limits = () => {
  for (const b of document.querySelectorAll('[data-act="dial-remove"]')) b.disabled = rows().length < 2;
  document.querySelector('[data-act="dial-add"]').hidden = rows().length >= 6;
};
export const gymActions = {
  'dial-remove'(_, el) { el.parentElement.remove(); limits(); },
  'dial-add'(_, el) { el.insertAdjacentHTML('beforebegin', dialRow('')); limits(); el.previousElementSibling.querySelector('input').focus(); },
};
export const gymChanges = { dial(_, el) { document.getElementById('dial-values').hidden = !el.checked; } };
