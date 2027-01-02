// Turns the answer of an AI chat into a routine, and checks routines that come from outside.
// The rules are those of skills/carga-routine/scripts/routine.py. tests/drafts.json runs against both.
import { EQUIP_NAMES } from './equipment.js';
import { MUSCLES } from './stats.js';
import { WARM_UPS } from './progression.js';

const KINDS = ['load', 'time', 'distance', 'max'];
const PHASES = ['full', 'deload', 'calibration'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DEFAULT_DAYS = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 0] };
const ONE_NUMBER = { 8: 6, 10: 8, 12: 10, 15: 12, 20: 15 }; // a single rep count -> bottom of its range
const EXERCISE_KEYS = ['name', 'equip', 'kind', 'primary', 'secondary', 'compound', 'uni', 'mult', 'dial', 'cableShuffled', 'stack'];
const MAX_TEXT = 200000;
/** "constructor" already means something in every JavaScript object. */
export const ID = /^(?!constructor$)[a-z0-9]+(-[a-z0-9]+)*$/;

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const has = (o, k) => Object.hasOwn(o, k);
const byKind = (options, kind, other) => (has(options, String(kind)) ? options[kind] : other);
const copy = (x) => JSON.parse(JSON.stringify(x));
const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const capital = (s) => s[0].toUpperCase() + s.slice(1);

// ---------- finding the block ----------

/**
 * Copies the object that starts at i as strict JSON: straight quotes, no trailing commas, line breaks written as \n.
 * Returns { text, end }, or null if it never closes.
 */
function takeObject(s, i) {
  let text = '', depth = 0;
  for (; i < s.length; i++) {
    const c = s[i];
    if ('"“”„'.includes(c)) {
      const curly = c !== '"';
      text += '"';
      for (i++; ; i++) {
        if (i >= s.length) return null;
        const q = s[i];
        if (q === '\\') { text += q + (s[++i] ?? ''); continue; }
        // A curly quote only closes the text if the block goes on after it. Otherwise it belongs to the text.
        if (curly ? '"“”'.includes(q) && /^\s*[:,}\]]/.test(s.slice(i + 1, i + 40)) : q === '"') break;
        text += q === '\n' ? '\\n' : q === '\t' ? '\\t' : q === '\r' ? '' : q === '"' ? '\\"' : q;
      }
      text += '"';
    } else if (c === ',' && /^\s*[}\]]/.test(s.slice(i + 1, i + 200))) continue;
    else {
      text += c === '\u00a0' ? ' ' : c;
      if (c === '{' || c === '[') depth++;
      if ((c === '}' || c === ']') && --depth === 0) return { text, end: i + 1 };
    }
  }
  return null;
}

/** The draft or the routine inside an answer. With several, the last one that has days. */
export function readAnswer(text) {
  if (text.length > MAX_TEXT) throw new Error('This text is too long to be a routine.');
  const found = [];
  let broken = false, newestBroken = false;
  for (let i = text.indexOf('{'); i >= 0; i = text.indexOf('{', i)) {
    if (!/^\{\s*["“”„}]/.test(text.slice(i, i + 200))) { i++; continue; } // a brace in the words around it
    const part = takeObject(text, i);
    if (!part) throw new Error('The answer looks cut off. Ask the chat to write the whole block again.');
    try {
      const x = JSON.parse(part.text);
      found.push(x);
      if (has(x, 'days')) newestBroken = false;
    } catch { broken = true; newestBroken ||= /"days"/.test(part.text); }
    i = part.end;
  }
  const best = found.findLast((x) => has(x, 'days')) ?? (broken ? null : found.at(-1));
  if (best && !newestBroken) return best; // never an older routine in silence
  throw new Error(broken ? 'The block has a writing mistake. Ask the chat to write the whole block again.'
    : 'There is no routine in this text. Copy the whole answer, including the block at the end.');
}

// ---------- draft -> routine ----------

export class DraftErrors extends Error {
  constructor(list) { super(list[0]); this.list = list; }
}
const seconds = (text) => { const m = text.match(/^(\d+):([0-5]\d)$/); return m ? +m[1] * 60 + +m[2] : null; };

/** lo and hi in the unit of the exercise. Throws the problem as text, like the other parsers below. */
function parseReps(value, kind) {
  let t = String(value).trim().toLowerCase().replace(/[–—]/g, '-');
  if (kind === 'max') {
    if (!['max', 'amrap', 'failure', 'fallo'].includes(t)) throw `this exercise is done to failure, so its reps must be "max", not "${value}"`;
    return [null, null];
  }
  if (kind === 'time') {
    const last = t.replace(/\s*(seconds|segundos|secs?|segs?|s)$/, '').split('-').at(-1).trim();
    const sec = seconds(last) || (/^\d+$/.test(last) ? +last : 0);
    if (!sec) throw `this exercise is timed, so its reps must look like "45 s" or "1:00", not "${value}"`;
    return [sec, sec];
  }
  if (kind === 'distance') {
    if (!/\d\s*(m|metres|meters|metros)$/.test(t)) throw `this exercise is measured in metres, so its reps must look like "30-40 m", not "${value}"`;
    t = t.replace(/\s*(metres|meters|metros|m)$/, '');
  }
  const m = t.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
  if (!m) throw `the reps "${value}" are not clear. Write them like "8-10" or "12"`;
  const hi = +(m[2] ?? m[1]);
  if (m[2]) return [+m[1], hi];
  if (kind === 'distance') return [Math.max(1, hi - 10), hi];
  return [ONE_NUMBER[hi] ?? (hi <= 3 ? hi : hi <= 7 ? hi - 1 : hi <= 14 ? hi - 2 : hi - 3), hi];
}

function parsePair(value, what) {
  const m = String(value).trim().replaceAll(',', '.').match(/^(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?$/);
  if (!m) throw `the ${what} "${value}" is not clear. Write it like "8" or "8-9"`;
  const a = +m[1], b = +(m[2] ?? m[1]);
  return [Math.min(a, b), Math.max(a, b)];
}
/** Effort goes from 6 to 10 in whole numbers. 8.5 becomes 8-9. */
const wholeRpe = ([lo, hi]) => [Math.floor(lo), Math.ceil(hi)].map((n) => Math.max(6, Math.min(10, n)));

/** [rpe, rpeLast, whether it was assumed] */
function parseRpe(s, kind) {
  if (kind === 'time' || kind === 'max') return [null, null, false];
  if (has(s, 'rir') && has(s, 'rpe')) throw 'give RPE or RIR, not both';
  let rpe = [8, 9];
  const assumed = !has(s, 'rir') && !has(s, 'rpe');
  if (s.rir != null) { const [a, b] = parsePair(s.rir, 'RIR'); rpe = wholeRpe([10 - b, 10 - a]); }
  else if (s.rpe != null) rpe = wholeRpe(parsePair(s.rpe, 'RPE'));
  else if (!assumed) return [null, null, false];
  return [rpe, s.rpeLast == null ? rpe[1] : wholeRpe(parsePair(s.rpeLast, 'RPE of the last set'))[1], assumed];
}

function parseRest(value) {
  const sec = Number.isInteger(value) ? value : seconds(String(value).trim());
  if (sec == null) throw `the rest "${value}" is not clear. Write it like "1:30"`;
  return sec;
}

function parseWarm(value, kind) {
  if (!value || (Array.isArray(value) && !value.length)) return [];
  if (kind !== 'load') throw 'only exercises with weight and reps can have warm-up sets. Put it in the warm-up of the day';
  if (Number.isInteger(value)) {
    if (!WARM_UPS[value]) throw `there can be 0 to ${WARM_UPS.length - 1} warm-up sets`;
    return copy(WARM_UPS[value]);
  }
  if (!Array.isArray(value) || value.some((x) => !Array.isArray(x) || x.length !== 2)) throw 'the warm-up sets must be a number, or a list like [[50, 10], [70, 5]]';
  return value.map(([pct, reps]) => ({ pct, reps }));
}

function parseStart(start, reps) {
  if (!isObj(start) || !has(start, 'w')) throw 'the starting weight must look like {"w": 60}';
  let { w } = start;
  if (typeof w === 'string') {
    const m = w.trim().toLowerCase().match(/^(-?\d+(?:[.,]\d+)?)\s*(kg|lbs?)?$/);
    if (!m) throw `the starting weight "${w}" is not clear`;
    w = +m[1].replace(',', '.');
    if (m[2]?.startsWith('lb')) w = Math.round(w / 2.20462 * 10) / 10;
  }
  if (!isNum(w)) throw 'the starting weight must be a number';
  return { w, reps: start.reps ?? reps, ...(start.note ? { note: start.note } : {}) };
}

function parseItems(value) {
  if (value == null) return [];
  const pair = (x) => (typeof x === 'string' ? [x, ''] : isObj(x) ? [x.name, x.dose ?? ''] : x);
  if (!Array.isArray(value) || value.map(pair).some((x) => !Array.isArray(x) || x.length !== 2 || x.some((v) => typeof v !== 'string'))) throw 'the warm-up and the stretches must look like ["Name", "15 reps"]';
  return value.map(pair).map(([name, dose]) => ({ name, dose }));
}

function parseWeekday(value) {
  if (Number.isInteger(value) && value >= 0 && value <= 6) return value;
  const i = WEEKDAYS.indexOf(String(value).trim().toLowerCase());
  if (i < 0) throw `the weekday must be an English name like "monday", not "${value}"`;
  return i;
}

const iso = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** The next time this weekday comes round, as a Date. Today counts. */
export const nextWeekday = (weekday, today) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((weekday - today.getDay() + 7) % 7));
/** A day as text and as a number: 2027-01-04 and 20270104. */
export const dayText = iso;
export const dayNumber = (d) => +iso(d).replaceAll('-', '');

/**
 * Turns a draft into a routine. library: the exercises Carga knows. own: those only this phone has. lang: which names to use.
 * Throws DraftErrors with every problem it finds, each with its day and exercise.
 */
export function buildRoutine(draft, { library, own = {}, lang = 'en', today = new Date() }) {
  const list = [];
  /** Runs a parser. If it can't read the value, notes the problem and goes on with one that is fine. */
  const read = (where, parse, fallback) => {
    try { return parse(); } catch (e) { if (typeof e !== 'string') throw e; list.push(`${where}: ${e}.`); return fallback; }
  };
  const daysIn = draft?.days;
  if (!Array.isArray(daysIn) || !daysIn.length || daysIn.length > 7) throw new DraftErrors(['The routine: it needs 1 to 7 days.']);
  const names = draft.lang ?? lang;
  const changes = isObj(draft.exercises) ? draft.exercises : {};
  const gym = isObj(draft.gym) ? draft.gym : {};
  const exercises = {}, rested = {};
  let rated = 0;

  const exercise = (id) => {
    if (typeof id !== 'string' || !id) throw 'the exercise is missing';
    if (has(exercises, id)) return exercises[id];
    const known = has(library, id) ? { ...library[id], name: names === 'es' ? library[id].name : library[id].en } : has(own, id) ? own[id] : null;
    if (!known && !has(changes, id)) throw `"${id}" is not in Carga's list`;
    if (!ID.test(id)) throw `the id "${id}" may only have lowercase letters, numbers and hyphens`;
    const all = { kind: 'load', primary: null, secondary: [], compound: false, uni: false, ...known, ...(has(changes, id) && isObj(changes[id]) ? changes[id] : {}) };
    const e = copy(Object.fromEntries(EXERCISE_KEYS.filter((k) => all[k] !== undefined).map((k) => [k, all[k]])));
    // Without these it follows the gym's settings.
    if (e.equip === 'machine' && typeof gym.dial === 'boolean') e.dial ??= gym.dial;
    if (e.equip === 'cable' && typeof gym.cableShuffled === 'boolean') e.cableShuffled ??= gym.cableShuffled;
    exercises[id] = e;
    return e;
  };

  const readSlot = (s, where, id) => {
    if (!isObj(s)) { list.push(`${where}: it is not an exercise.`); return null; }
    const ex = read(where, () => exercise(s.ex), null);
    if (s.sets == null) list.push(`${where}: the sets are missing.`);
    if (s.reps == null) list.push(`${where}: the reps are missing.`);
    if (!ex) return null;
    const alts = read(where, () => {
      if (s.alts != null && !Array.isArray(s.alts)) throw 'the alternatives must be a list';
      return (s.alts ?? []).filter((a) => {
        if (exercise(a).kind !== ex.kind) throw `the alternative "${a}" is not counted the same way`;
        return true;
      });
    }, []);
    const fine = byKind({ max: [null, null], time: [30, 30], distance: [30, 40] }, ex.kind, [8, 10]);
    const [lo, hi] = s.reps == null ? fine : read(where, () => parseReps(s.reps, ex.kind), fine);
    const [rpe, rpeLast, assumed] = read(where, () => parseRpe(s, ex.kind), [null, null, false]);
    if (assumed) rated++;
    let rest;
    if (s.rest != null) rest = read(where, () => parseRest(s.rest), 90);
    else if (ex.kind === 'max' && s.sets === 1) rest = 0;
    else { rest = ex.compound ? 150 : 90; rested[rest] = (rested[rest] ?? 0) + 1; }
    const slot = {
      id, ex: s.ex, alts, sets: s.sets ?? 3, lo, hi, goal: `${s.sets} x ${s.reps}`, rpe, rpeLast, rest,
      note: s.note || '', optional: !!s.optional, warm: read(where, () => parseWarm(s.warm, ex.kind), []),
    };
    // "5 x 5 at 84 kg" aims for 5. A written range starts at its bottom.
    if (s.start != null) { const start = read(where, () => parseStart(s.start, /\d\s*[-–—]\s*\d/.test(String(s.reps)) ? lo : hi), null); if (start) slot.start = start; }
    return slot;
  };

  const given = daysIn.map((d) => d?.weekday != null);
  const all = given.every(Boolean);
  if (!all && given.some(Boolean)) list.push('The routine: give every day a weekday, or none of them.');
  const days = daysIn.map((d, n) => {
    const at = `Day ${n + 1}`, fallback = DEFAULT_DAYS[daysIn.length][n];
    if (!isObj(d)) { list.push(`${at}: it is not a day.`); d = {}; } else if (!Array.isArray(d.slots) || !d.slots.length) list.push(`${at}: it has no exercises.`);
    return {
      id: `d${n + 1}`, number: n + 1, name: d.name || (names === 'es' ? `Día ${n + 1}` : at), weekday: all ? read(at, () => parseWeekday(d.weekday), fallback) : fallback,
      slots: (Array.isArray(d.slots) ? d.slots : []).map((s, i) => readSlot(s, `${at}, exercise ${i + 1}`, `d${n + 1}-${i + 1}`)),
      warmup: read(at, () => parseItems(d.warmup), []), cooldown: read(at, () => parseItems(d.cooldown), []),
    };
  });
  for (const id of Object.keys(changes)) if (!has(exercises, id)) list.push(`Exercise "${id}": it is described but no day uses it.`);

  const first = nextWeekday(days[0].weekday, today);
  const routine = {
    version: dayNumber(today), name: draft.name || (names === 'es' ? 'Mi rutina' : 'My routine'),
    block: { start: draft.start || iso(first), phases: draft.phases?.length ? draft.phases : ['full', 'full', 'full', 'full'] }, exercises, days,
  };
  // Slots that could not be read are already in the list: the check leaves them out.
  const { errors, warnings } = checkFile(routine);
  const unread = new Set(days.flatMap((d, n) => [...(d.slots.length ? [] : [`Day ${n + 1}: it has no exercises.`]), ...d.slots.flatMap((s, i) => (s ? [] : [`Day ${n + 1}, exercise ${i + 1}: it is not an exercise.`]))]));
  list.push(...errors.filter((e) => !unread.has(e)));
  if (list.length) throw new DraftErrors(list);

  const assumed = [];
  if (!all) assumed.push(`Days: ${days.map((d) => capital(WEEKDAYS[d.weekday])).join(', ')}`);
  if (!draft.start) assumed.push(`It starts on ${first.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}`);
  if (!draft.phases?.length) assumed.push('4 normal weeks, none lighter');
  if (rated) assumed.push(`Effort up to RPE 9 on ${count(rated, 'exercise')}`);
  for (const [rest, n] of Object.entries(rested)) assumed.push(`Rest ${mmss(+rest)} on ${count(n, 'exercise')}`);
  return { routine, assumed, warnings };
}

// ---------- checks on a finished routine ----------

/** errors: Carga would break or mislead. warnings: probably a mistake. */
export function checkFile(r) {
  const errors = [], warnings = [];
  if (!isObj(r) || !isObj(r.exercises) || !Array.isArray(r.days) || !isObj(r.block)) return { errors: ['This is not a routine file.'], warnings };
  const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
  const bool = (v) => typeof v === 'boolean';

  if (!isNum(r.version)) errors.push('The routine: its version must be a number.');
  if (!isText(r.name)) errors.push('The routine: its name must be text.');
  const { start, phases } = r.block;
  if (!/^\d{4}-\d\d-\d\d$/.test(start) || Number.isNaN(Date.parse(start)) || new Date(start).toISOString().slice(0, 10) !== start) errors.push('The start date: it must be a real date, like 2027-01-04.');
  if (!Array.isArray(phases) || !phases.length || phases.some((p) => !PHASES.includes(p))) errors.push(`The weeks: each must be one of ${PHASES.join(', ')}.`);

  for (const [id, e] of Object.entries(r.exercises)) {
    const err = (text) => errors.push(`Exercise "${id}": ${text}.`);
    if (!ID.test(id)) err('the id may only have lowercase letters, numbers and hyphens');
    if (!isObj(e)) { err('it must have a name, equipment and muscles'); continue; }
    if (!isText(e.name)) err('the name is missing');
    if (!has(EQUIP_NAMES, String(e.equip))) err(`the equipment must be one of ${Object.keys(EQUIP_NAMES).join(', ')}`);
    if (!KINDS.includes(e.kind)) err(`the kind must be one of ${KINDS.join(', ')}`);
    const muscle = (m) => typeof m === 'string' && has(MUSCLES, m);
    if (e.primary != null && !muscle(e.primary)) err(`the muscle "${e.primary}" is not one Carga knows`);
    if (!Array.isArray(e.secondary) || !e.secondary.every(muscle)) err('the secondary muscles must be a list of muscles Carga knows');
    else if (e.secondary.includes(e.primary)) err('the main muscle is also a secondary one');
    if (!bool(e.compound) || !bool(e.uni)) err('compound and uni must be true or false');
    for (const k of ['dial', 'cableShuffled']) if (has(e, k) && !bool(e[k])) err(`${k} must be true or false`);
    if (has(e, 'stack') && !(isNum(e.stack?.first) && e.stack.first >= 0.5 && e.stack.first <= 100 && isNum(e.stack.step) && e.stack.step >= 0.5 && e.stack.step <= 50)) err('its own plates are not possible');
    if ((e.equip === 'bodyweight') !== ['time', 'max'].includes(e.kind)) err('bodyweight goes with kind time or max only. For bodyweight reps use bodyload');
    const allowed = byKind({ time: [0], distance: [0], max: [1] }, e.kind, e.uni === true ? [2, 4] : [1, 2]);
    if (!allowed.includes(e.mult)) err(`mult must be ${allowed.join(' or ')}`);
  }

  if (!r.days.length || r.days.length > 7) errors.push('The routine: it needs 1 to 7 days.');
  const dayIds = new Set(), slotIds = new Set(), weekdays = {}, used = new Set(), starts = {};
  const newId = (id, seen) => { const ok = typeof id === 'string' && ID.test(id) && !seen.has(id); seen.add(id); return ok; };
  r.days.forEach((d, n) => {
    const at = `Day ${n + 1}`, err = (text) => errors.push(`${at}: ${text}.`);
    if (!isObj(d)) { err('it is not a day'); return; }
    if (!newId(d.id, dayIds)) err('its id is missing, repeated or has characters that are not allowed');
    if (d.number !== n + 1) err(`its number must be ${n + 1}`);
    if (!isText(d.name)) err('the name is missing');
    if (!int(d.weekday, 0, 6)) err('the weekday must be a number from 0 (Sunday) to 6');
    else if (has(weekdays, d.weekday)) warnings.push(`${at}: same weekday as day ${weekdays[d.weekday]}. Carga will open on the first of the two.`);
    else weekdays[d.weekday] = n + 1;
    for (const [k, name] of [['warmup', 'warm-up'], ['cooldown', 'stretches']]) {
      if (!Array.isArray(d[k]) || d[k].some((x) => !isObj(x) || !isText(x.name) || typeof x.dose !== 'string')) err(`the ${name} must be a list of names and amounts`);
    }
    if (!Array.isArray(d.slots) || !d.slots.length) { err('it has no exercises'); return; }
    if (d.slots.every((s) => s?.optional === true)) warnings.push(`${at}: every exercise is optional.`);
    const tracks = new Set();
    d.slots.forEach((s, i) => checkSlot(s, `${at}, exercise ${i + 1}`, tracks));
  });

  function checkSlot(s, at, tracks) {
    const err = (text) => errors.push(`${at}: ${text}.`), warn = (text) => warnings.push(`${at}: ${text}`);
    if (!isObj(s)) { err('it is not an exercise'); return; }
    if (!newId(s.id, slotIds)) err('its id is missing, repeated or has characters that are not allowed');
    const e = typeof s.ex === 'string' && has(r.exercises, s.ex) ? r.exercises[s.ex] : null;
    if (!isObj(e)) { err(`"${s.ex}" is not described in the file`); return; }
    used.add(s.ex);
    if (!Array.isArray(s.alts) || s.alts.some((a) => typeof a !== 'string' || !has(r.exercises, a) || a === s.ex)) err('the alternatives must be other exercises');
    else s.alts.forEach((a) => used.add(a));
    if (!int(s.sets, 1, 12)) err('the sets must be a whole number from 1 to 12');
    if (!int(s.rest, 0, 900)) err('the rest must be 15 minutes at most');
    else if (s.rest > 300) warn(`the rest is ${mmss(s.rest)}. Is that right?`);
    if (typeof s.note !== 'string') err('the note must be text');
    if (!bool(s.optional)) err('optional must be true or false');

    const { lo, hi, rpe, rpeLast } = s, { kind, equip } = e;
    if (kind === 'max') { if (lo != null || hi != null) err('sets to failure have no number of reps'); }
    else if (!int(lo, 1, Infinity) || !int(hi, lo, Infinity)) err('the reps must be whole numbers, lowest first');
    else if (kind === 'time') { if (lo !== hi || hi < 5 || hi > 600) err('the time must be 5 seconds to 10 minutes. Put longer cardio in the warm-up or the stretches'); }
    else if (hi > 200) err(`${hi} is more than Carga allows, 200`);
    else if (kind === 'load' && hi > 30) warn(`${hi} reps. Is that right?`);

    if (rpe != null && ['time', 'max'].includes(kind)) err('timed sets and sets to failure have no RPE');
    if (rpe == null) { if (rpeLast != null) err('the last set has an RPE but the others don\'t'); }
    else if (!Array.isArray(rpe) || rpe.length !== 2 || !rpe.every((x) => int(x, 6, 10)) || rpe[0] > rpe[1] || !int(rpeLast, 6, 10)) err('the RPE must be whole numbers from 6 to 10');

    const warm = s.warm ?? [];
    if (!Array.isArray(warm) || warm.length > 4 || warm.some((x) => !isNum(x?.pct) || x.pct < 0 || x.pct > 100 || !int(x.reps, 1, 30))) err('there can be up to 4 warm-up sets, each from 0 to 100% and 1 to 30 reps');
    else if (warm.length && kind !== 'load') err('only exercises with weight and reps can have warm-up sets');
    else if (warm.some((x) => x.pct > 90)) warn('a warm-up set is above 90% of the working weight. Is it a real set?');

    const track = `${s.ex}|${lo}-${hi}`;
    if (tracks.has(track)) warn('it is twice on this day with the same reps. Carga would raise the weight too early.');
    tracks.add(track);
    const st = s.start;
    if (st == null) return;
    if (!isObj(st) || !isNum(st.w) || !int(st.reps, 1, Infinity) || (st.note !== undefined && typeof st.note !== 'string')) { err('the start needs a weight and a whole number of reps'); return; }
    if (!['load', 'distance'].includes(kind)) { err('it has no weight, so it can\'t have a starting one'); return; }
    if (st.w < 0 && equip !== 'bodyload') err('only assisted bodyweight exercises can have a negative weight');
    const bar = byKind({ barbell: 20, ez: 10 }, equip, 0);
    if (bar && st.w < bar) warn(`${st.w} kg is lighter than a usual bar (${bar} kg). The weight must include the bar.`);
    if (equip === 'dumbbell' && st.w > 60) warn(`${st.w} kg in each dumbbell. Is that the sum of both?`);
    if ((starts[track] ??= st.w) !== st.w) warn(`it starts at ${st.w} kg here and ${starts[track]} kg on another day. Only the first one you train counts.`);
  }
  for (const id of Object.keys(r.exercises)) if (!used.has(id)) warnings.push(`Exercise "${id}": no day uses it.`);
  return { errors, warnings };
}
